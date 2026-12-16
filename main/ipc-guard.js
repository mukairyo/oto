'use strict';
// Oto — one gatekeeper for every message channel between Oto's window and its main process (audit item 04).
// Every handler Oto registers only answers messages from Oto's own window UI: the top frame of a window that is
// showing Oto's src/index.html (normal or private window). Messages from web pages, frames inside pages,
// extension pages or Oto-app windows are refused before the handler runs.
// A few channels are meant for pages and libraries and stay open; each validates its own input:
//   oto:page        page-preload.js asks once per frame what protection applies (returns flags only)
//   oto:yt-wall     page-preload.js on YouTube: its ad-blocker wall is still up (no data; main.js checks the sender
//                   is a YouTube tab's top frame and only shows an offer in Oto's window)
//   crx-*           electron-chrome-extensions (extension APIs, checks its own senders)
//   @ghostery/*     the ad blocker's cosmetic filters
//   chromeWebstore.* / chrome.*   electron-chrome-web-store: Oto lets through only the exact Chrome Web Store origin
// Reviewed for 1.3.2: oto:page returns only flags about the asking frame; the web-store library checks
// event.senderFrame.origin; crx-* calls are routed to the extension they name; @ghostery/* only returns
// cosmetic filters for the URL of the frame that asks. None of them read or change Oto's own data.
const path = require('path');
const { pathToFileURL } = require('url');
const { checkArgs } = require('./ipc-schema.js');

const OPEN = /^(oto:page$|oto:yt-wall$|crx-|@ghostery\/|chromeWebstore\.|chrome\.)/;
const WEBSTORE_CH = /^(chromeWebstore\.|chrome\.)/;
const WEBSTORE_ORIGIN = 'https://chromewebstore.google.com';
// Size limits per message (counted like memory: 2 bytes per character): 1 MB normally; only the channels that carry
// Oto's whole saved state (or an image) may send more.
const LIMIT = 2 * 1024 * 1024;
const BIG = { 'state:save': 128, 'state:save-sync': 128, 'backup:save': 128, 'account:push': 64, 'settings:sync': 16, 'clipboard:image': 64, 'shot:save': 128, 'app:icon': 16, 'app:install': 16, 'diag:save': 16, 'shield:filters': 16, 'devices:beat': 8 };

module.exports = function guardIPC(ipcMain, appDir) {
  const UI = pathToFileURL(path.join(appDir, 'src', 'index.html')).href;
  const refused = new Set();
  function trusted(e) {
    try {
      const wc = e.sender;
      if (!wc || wc.isDestroyed() || wc.getType() !== 'window') return false;
      const f = e.senderFrame;
      if (!f || f.parent) return false; // only the window's own top frame
      return String(f.url || '').split(/[?#]/)[0] === UI;
    } catch { return false; }
  }
  // Measures the whole message, however deeply nested, without re-serializing it, and stops as soon as it is over the
  // limit (so a huge message costs no more to refuse than a small one). Also refuses very deep nesting and odd types.
  function tooBig(channel, args) {
    const max = (Object.hasOwn(BIG, channel) ? BIG[channel] : 0) * 1024 * 1024 || LIMIT;
    let n = 0, seen = 0;
    if (args.length > 2e6) return true;
    const stack = args.map((v) => [v, 0]);
    // Bound the pending work as well as processed nodes; never queue an unbounded collection.
    const push = (v, depth) => {
      if (seen + stack.length >= 2e6) return false;
      stack.push([v, depth]);
      return true;
    };
    while (stack.length) {
      const [v, depth] = stack.pop();
      if (++seen > 2e6 || depth > 64) return true;
      if (v == null || typeof v === 'boolean') n += 4;
      else if (typeof v === 'number') n += 8;
      else if (typeof v === 'string') n += v.length * 2;
      else if (Buffer.isBuffer(v) || ArrayBuffer.isView(v)) n += v.buffer.byteLength;
      else if (v instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && v instanceof SharedArrayBuffer)) n += v.byteLength;
      else if (v instanceof Map) {
        n += 8 + v.size * 16;
        if (n > max || v.size * 2 > 2e6 - seen - stack.length) return true;
        for (const [k, item] of v) if (!push(k, depth + 1) || !push(item, depth + 1)) return true;
      }
      else if (v instanceof Set) {
        n += 8 + v.size * 8;
        if (n > max || v.size > 2e6 - seen - stack.length) return true;
        for (const item of v) if (!push(item, depth + 1)) return true;
      }
      else if (Array.isArray(v)) {
        n += 8 + v.length * 4;
        if (n > max || v.length > 2e6 - seen - stack.length) return true;
        for (let i = v.length - 1; i >= 0; i--) if (!push(v[i], depth + 1)) return true;
      }
      else if (v instanceof Date) n += 8;
      else if (v instanceof RegExp) n += 8 + v.source.length * 2;
      else if (typeof v === 'object') {
        n += 8;
        for (const k of Object.keys(v)) {
          n += k.length * 2 + 4;
          if (n > max || !push(v[k], depth + 1)) return true;
        }
      }
      else return true; // functions, symbols, bigints never come from Oto's window
      if (n > max) return true;
    }
    return false;
  }
  const refuse = (ch, e) => {
    if (!refused.has(ch)) { refused.add(ch); console.warn(`[oto] refused "${ch}" from ${(() => { try { return `${e.sender.getType()} ${new URL(e.senderFrame.url).origin}`; } catch { return 'unknown'; } })()}`); } // origin only: full addresses can hold tokens
  };
  // The ad blocker registers the same two handlers once per session it protects. Electron allows only one
  // handler per channel, so the second session's setup threw halfway (that session got no network blocking),
  // and switching one session off removed them for all. Shared here with a count instead.
  const SHARED = /^@ghostery\//;
  const sharedCount = new Map();
  const origRemove = ipcMain.removeHandler.bind(ipcMain);
  ipcMain.removeHandler = function (channel) {
    if (SHARED.test(channel) && sharedCount.has(channel)) {
      const n = sharedCount.get(channel) - 1;
      if (n > 0) { sharedCount.set(channel, n); return; }
      sharedCount.delete(channel);
    }
    return origRemove(channel);
  };
  const wrap = (kind, orig) => function (channel, fn) {
    if (kind === 'handle' && SHARED.test(channel) && typeof fn === 'function') {
      const n = sharedCount.get(channel) || 0;
      if (n > 0) origRemove(channel); // newest wins (all of them call the same blocker)
      sharedCount.set(channel, n + 1);
      return orig.call(ipcMain, channel, (e, ...args) => { if (tooBig(channel, args)) { refuse(channel, e); throw new Error('Not allowed'); } return fn(e, ...args); }); // (1.9.21) size limit too
    }
    // The Web Store library's channels (chromeWebstore.*, and the chrome.* ones it adds for the store page) only
    // answer the Chrome Web Store itself. The library checks this with "starts with", which a look-alike address such
    // as chromewebstore.google.com.example.net also passes, so Oto checks the exact origin first.
    if (WEBSTORE_CH.test(channel) && typeof fn === 'function') {
      const fromStore = (e) => { try { return !!e.senderFrame && e.senderFrame.origin === WEBSTORE_ORIGIN; } catch { return false; } };
      const guardedStore = kind === 'handle'
        ? (e, ...args) => { if (!fromStore(e) || tooBig(channel, args)) { refuse(channel, e); return undefined; } return fn(e, ...args); }
        : (e, ...args) => { if (!fromStore(e) || tooBig(channel, args)) { refuse(channel, e); e.returnValue = null; return; } return fn(e, ...args); };
      return orig.call(ipcMain, channel, guardedStore);
    }
    if (typeof fn !== 'function') return orig.call(ipcMain, channel, fn);
    // (1.9.21) the open channels (pages, extensions, the blocker) get the same size and depth limit as Oto's own: they
    // answer web content, so a page whose renderer was taken over mustn't be able to choke the main process with one
    // huge or endlessly nested message
    if (OPEN.test(channel)) {
      const sized = kind === 'handle'
        ? (e, ...args) => { if (tooBig(channel, args)) { refuse(channel, e); throw new Error('Not allowed'); } return fn(e, ...args); }
        : (e, ...args) => { if (tooBig(channel, args)) { refuse(channel, e); e.returnValue = null; return; } return fn(e, ...args); };
      return orig.call(ipcMain, channel, sized);
    }
    // sender -> size -> shape (main/ipc-schema.js: per-channel argument rules + no prototype keys)
    const ok = (e, args) => trusted(e) && !tooBig(channel, args) && !checkArgs(channel, args);
    const guarded = kind === 'handle'
      ? (e, ...args) => { if (!ok(e, args)) { refuse(channel, e); throw new Error('Not allowed'); } return fn(e, ...args); }
      : (e, ...args) => { if (!ok(e, args)) { refuse(channel, e); e.returnValue = null; return; } return fn(e, ...args); };
    return orig.call(ipcMain, channel, guarded);
  };
  ipcMain.handle = wrap('handle', ipcMain.handle);
  ipcMain.handleOnce = wrap('handle', ipcMain.handleOnce);
  ipcMain.on = wrap('on', ipcMain.on);
  ipcMain.once = wrap('on', ipcMain.once);
  // (1.7.13) the other ways of adding a listener go through the same gate (on and addListener are the same function in
  // Node, but replacing ipcMain.on doesn't replace addListener: a library using it would have skipped the checks)
  for (const name of ['addListener', 'prependListener', 'prependOnceListener']) if (typeof ipcMain[name] === 'function') ipcMain[name] = wrap('on', ipcMain[name]);
  return { trusted };
};
