'use strict';
// A closed command vocabulary for the experimental native tab backend.
// No arbitrary WebContents lookup, JavaScript evaluation or page preferences.
const MAX_TABS = 128;
const idOK = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const keys = (v, names) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === names.length && names.every(k => Object.hasOwn(v, k));
function webURL(value) {
  if (typeof value !== 'string' || value.length > 8192) return null;
  if (value === 'about:blank') return value;
  try {
    const u = new URL(value);
    return /^(https?):$/.test(u.protocol) && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}
function validCommand(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return false;
  switch (c.op) {
    case 'create': return keys(c, ['op', 'id', 'partition']) && idOK(c.id) && typeof c.partition === 'string' && /^(persist:oto(?:-ws-[\w-]{1,40})?|avocado)$/.test(c.partition);
    case 'navigate': return keys(c, ['op', 'id', 'url']) && idOK(c.id) && !!webURL(c.url);
    case 'show': return keys(c, ['op', 'layout']) && Array.isArray(c.layout) && c.layout.length <= 2 && c.layout.every(e => keys(e, ['id', 'bounds']) && idOK(e.id) && keys(e.bounds, ['x', 'y', 'width', 'height']) && Object.values(e.bounds).every(Number.isSafeInteger));
    case 'mute': return keys(c, ['op', 'id', 'value']) && idOK(c.id) && typeof c.value === 'boolean';
    case 'zoom': return keys(c, ['op', 'id', 'value']) && idOK(c.id) && Number.isFinite(c.value) && c.value >= .25 && c.value <= 5;
    case 'state': case 'close': case 'back': case 'forward': case 'reload': case 'stop': case 'focus':
      return keys(c, ['op', 'id']) && idOK(c.id);
    default: return false;
  }
}
function createNativeCommands({ createHost, notify }) {
  const owners = new WeakMap();
  function entryFor(owner) {
    let entry = owners.get(owner);
    if (!entry) {
      entry = { host: createHost(owner), ids: new Set() };
      owners.set(owner, entry);
      owner.once('closed', () => { entry.host.dispose(); entry.ids.clear(); owners.delete(owner); });
    }
    return entry;
  }
  function snapshot(id, wc) {
    if (!wc || wc.isDestroyed()) throw new Error('native tab unavailable');
    const history = wc.navigationHistory;
    return { id, wcId: wc.id, url: wc.getURL(), title: wc.getTitle().slice(0, 2048), loading: wc.isLoading(), canBack: history.canGoBack(), canForward: history.canGoForward(), zoom: wc.getZoomFactor(), muted: wc.isAudioMuted() };
  }
  function dispatch(owner, command) {
    if (!owner || owner.isDestroyed() || !validCommand(command)) throw new Error('invalid native tab command');
    const { op, id } = command;
    const entry = op === 'create' ? entryFor(owner) : owners.get(owner);
    if (!entry) throw new Error('native tab host unavailable');
    const { host, ids } = entry;
    if (op === 'create') {
      if (ids.size >= MAX_TABS || ids.has(id)) throw new Error('native tab limit or duplicate');
      const wc = host.create(id, command.partition);
      ids.add(id);
      const publish = (event, details = {}) => {
        if (owner.isDestroyed() || wc.isDestroyed() || host.get(id) !== wc) return;
        try { notify(owner, { event, state: snapshot(id, wc), ...details }); } catch {}
      };
      for (const event of ['dom-ready', 'did-finish-load', 'did-start-loading', 'did-stop-loading', 'page-title-updated', 'media-started-playing', 'media-paused', 'focus', 'enter-html-full-screen', 'leave-html-full-screen']) wc.on(event, () => publish(event));
      wc.on('did-start-navigation', (e, url, inPlace, main) => {
        if ((e?.isMainFrame ?? main) === true) publish('did-start-navigation', { url: String(e?.url || url || '').slice(0, 8192), isMainFrame: true, isInPlace: !!(e?.isSameDocument ?? inPlace) });
      });
      wc.on('did-navigate', (_e, url, status) => publish('did-navigate', { url: String(url || '').slice(0, 8192), httpResponseCode: status }));
      wc.on('did-navigate-in-page', (_e, url, main) => { if (main) publish('did-navigate-in-page', { url: String(url || '').slice(0, 8192), isMainFrame: true }); });
      wc.on('page-favicon-updated', (_e, icons) => publish('page-favicon-updated', { favicons: Array.isArray(icons) ? icons.filter(x => typeof x === 'string').slice(0, 10).map(x => x.slice(0, 8192)) : [] }));
      wc.on('update-target-url', (_e, url) => publish('update-target-url', { url: String(url || '').slice(0, 8192) }));
      wc.on('did-fail-load', (_e, code, _desc, url, main) => {
        if (main) publish('did-fail-load', { errorCode: code, validatedURL: String(url || '').slice(0, 8192) });
      });
      wc.on('render-process-gone', (_e, details) => publish('render-process-gone', { reason: String(details?.reason || '').slice(0, 40) }));
      const wcId = wc.id;
      wc.once('destroyed', () => { ids.delete(id); if (!owner.isDestroyed()) { try { notify(owner, { event: 'destroyed', id, wcId }); } catch {} } });
      try { return snapshot(id, wc); }
      catch (error) { ids.delete(id); host.close(id); throw error; }
    }
    if (op === 'show') { host.show(command.layout); return true; }
    const wc = ids.has(id) && host.get(id);
    if (!wc || wc.isDestroyed()) throw new Error('native tab unavailable');
    const history = wc.navigationHistory;
    switch (op) {
      case 'state': return snapshot(id, wc);
      case 'close': return host.close(id);
      case 'navigate': {
        // Navigation completion is reported by the real Chromium events. A
        // rejected load promise (including HTTPS fallback) is not success.
        Promise.resolve(wc.loadURL(webURL(command.url))).catch(() => {});
        return { accepted: true };
      }
      case 'back': if (history.canGoBack()) history.goBack(); break;
      case 'forward': if (history.canGoForward()) history.goForward(); break;
      case 'reload': wc.reload(); break;
      case 'stop': wc.stop(); break;
      case 'focus': wc.focus(); break;
      case 'mute': wc.setAudioMuted(command.value); break;
      case 'zoom': wc.setZoomFactor(command.value); break;
      default: throw new Error('invalid native tab command');
    }
    return snapshot(id, wc);
  }
  return { dispatch };
}
module.exports = { createNativeCommands, validCommand, webURL };
