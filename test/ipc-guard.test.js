'use strict';
// Audit item 04: only Oto's own window can use Oto's message channels.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const { fakeIpcMain } = require('./_mock-electron.js');
const guardIPC = require('../main/ipc-guard.js');

const APP = path.join(__dirname, '..');
const UI = pathToFileURL(path.join(APP, 'src', 'index.html')).href;
const ev = (type, url, parent = null) => ({ sender: { isDestroyed: () => false, getType: () => type }, senderFrame: { url, parent } });

function setup() {
  const ipc = fakeIpcMain();
  const raw = { handle: ipc.handle, on: ipc.on };
  guardIPC(ipc, APP);
  let ran = 0;
  ipc.handle('pw:list', () => { ran++; return ['secret']; });
  ipc.on('shot:open', (e) => { ran++; e.returnValue = 'done'; });
  ipc.on('oto:page', (e) => { ran++; e.returnValue = { fp: 1 }; });
  ipc.handle('crx-msg', () => { ran++; return 'ext'; });
  return { ipc, raw, count: () => ran };
}

test("Oto's window (normal and private) is allowed", () => {
  const { ipc } = setup();
  assert.deepStrictEqual(ipc.invoke('pw:list', ev('window', UI)), ['secret']);
  assert.deepStrictEqual(ipc.invoke('pw:list', ev('window', `${UI}?avocado=1`)), ['secret']);
});

test('web pages, frames, app windows and extension pages are refused', () => {
  const { ipc, count } = setup();
  const silence = console.warn; console.warn = () => {};
  try {
    for (const e of [ev('webview', 'https://evil.example/'), ev('window', 'https://evil.example/'), ev('window', UI, {}), ev('window', 'chrome-extension://abc/popup.html'), ev('webview', UI)]) {
      assert.throws(() => ipc.invoke('pw:list', e), /Not allowed/);
      const sync = { ...e }; ipc.emit('shot:open', sync); assert.strictEqual(sync.returnValue, null);
    }
  } finally { console.warn = silence; }
  assert.strictEqual(count(), 0, 'no handler ran');
});

test('channels meant for pages and libraries stay open', () => {
  const { ipc } = setup();
  const e = ev('webview', 'https://site.example/');
  ipc.emit('oto:page', e);
  assert.deepStrictEqual(e.returnValue, { fp: 1 });
  assert.strictEqual(ipc.invoke('crx-msg', e), 'ext');
});

test('oversized messages are refused', () => {
  const { ipc } = setup();
  const silence = console.warn; console.warn = () => {};
  try { assert.throws(() => ipc.invoke('pw:list', ev('window', UI), 'x'.repeat(65 * 1024 * 1024)), /Not allowed/); } finally { console.warn = silence; }
});

test('the ad blocker can protect several sessions at once (shared handlers are counted)', () => {
  const ipc = fakeIpcMain();
  ipc.handle = function (ch, fn) { if (this.handlers.has(ch)) throw new Error(`Attempted to register a second handler for '${ch}'`); this.handlers.set(ch, fn); };
  ipc.removeHandler = function (ch) { this.handlers.delete(ch); };
  guardIPC(ipc, APP);
  const ch = '@ghostery/adblocker/inject-cosmetic-filters';
  assert.doesNotThrow(() => { ipc.handle(ch, () => 'a'); ipc.handle(ch, () => 'b'); ipc.handle(ch, () => 'c'); });
  ipc.removeHandler(ch); ipc.removeHandler(ch);
  assert.ok(ipc.handlers.has(ch), 'still there while one session uses it');
  ipc.removeHandler(ch);
  assert.ok(!ipc.handlers.has(ch), 'gone after the last session switches off');
});

test('size limits look inside nested messages, on every channel (P1-03)', () => {
  const { ipc } = setup();
  ipc.handle('state:save', () => 'ok'); ipc.handle('account:push', () => 'ok');
  const silence = console.warn; console.warn = () => {};
  try {
    const huge = 'x'.repeat(100 * 1024 * 1024);
    assert.throws(() => ipc.invoke('state:save', ev('window', UI), { a: huge }), /Not allowed/, 'one key, huge string');
    assert.throws(() => ipc.invoke('account:push', ev('window', UI), { a: { b: [[huge]] } }), /Not allowed/, 'deeply hidden');
    assert.throws(() => ipc.invoke('pw:list', ev('window', UI), { a: 'x'.repeat(3 * 1024 * 1024) }), /Not allowed/, 'normal channel, 3 MB');
    let deep = {}; const root = deep; for (let i = 0; i < 100; i++) { deep.a = {}; deep = deep.a; }
    assert.throws(() => ipc.invoke('pw:list', ev('window', UI), root), /Not allowed/, '100 levels deep');
    assert.strictEqual(ipc.invoke('state:save', ev('window', UI), { tabs: Array.from({ length: 2000 }, (_, i) => ({ url: `https://e.com/${i}`, title: 'Tab' })) }), 'ok', 'a normal big state still fits');
  } finally { console.warn = silence; }
});

test('large screenshots, images and saved state still get through (1.3.2 regression)', () => {
  const { ipc } = setup();
  for (const ch of ['shot:save', 'clipboard:image', 'app:install', 'state:save']) ipc.handle(ch, () => 'ok');
  const png = 'data:image/png;base64,' + 'A'.repeat(20 * 1024 * 1024); // a very long full-page screenshot
  assert.strictEqual(ipc.invoke('shot:save', ev('window', UI), png), 'ok');
  assert.strictEqual(ipc.invoke('clipboard:image', ev('window', UI), png), 'ok');
  assert.strictEqual(ipc.invoke('app:install', ev('window', UI), 'https://e.com/', 'App', 'data:image/png;base64,' + 'A'.repeat(2e6)), 'ok');
});

test('sensitive channels only accept the expected kinds of values (Aegis 2.2)', () => {
  const { ipc } = setup();
  const ran = [];
  ipc.handle('pw:get', (_e, ...a) => { ran.push(a); return 'ok'; });
  ipc.handle('perm:set', () => 'ok'); ipc.handle('owner:unlock', () => 'ok'); ipc.handle('site:clear', () => 'ok');
  const silence = console.warn; console.warn = () => {};
  try {
    assert.strictEqual(ipc.invoke('pw:get', ev('window', UI), 'pw123', 'reveal'), 'ok', 'normal call works');
    assert.throws(() => ipc.invoke('pw:get', ev('window', UI), { id: 'pw123' }, 'reveal'), /Not allowed/, 'object instead of id');
    assert.throws(() => ipc.invoke('pw:get', ev('window', UI), 'pw123', 'reveal', 'extra'), /Not allowed/, 'extra argument');
    assert.throws(() => ipc.invoke('site:clear', ev('window', UI), 42), /Not allowed/, 'number instead of address');
    assert.throws(() => ipc.invoke('owner:unlock', ev('window', UI), 'x'.repeat(65)), /Not allowed/, 'too long');
    assert.throws(() => ipc.invoke('perm:set', ev('window', UI), 'https://a.example|camera', { allow: true }), /Not allowed/, 'object where a flag belongs');
    assert.strictEqual(ipc.invoke('perm:set', ev('window', UI), 'https://a.example|camera', false), 'ok');
    assert.strictEqual(ipc.invoke('perm:set', ev('window', UI), 'https://a.example|cookies', 'session'), 'ok');
  } finally { console.warn = silence; }
  assert.strictEqual(ran.length, 1, 'handler only ran for the valid call');
});

test('prototype pollution keys are refused on every channel', () => {
  const { ipc } = setup();
  ipc.handle('pw:update', () => 'ok'); ipc.handle('ui:anything', () => 'ok');
  const silence = console.warn; console.warn = () => {};
  try {
    for (const bad of [JSON.parse('{"__proto__":{"admin":true}}'), { constructor: { prototype: { x: 1 } } }, { a: [{ b: JSON.parse('{"__proto__":{}}') }] }]) {
      assert.throws(() => ipc.invoke('pw:update', ev('window', UI), 'pw1', bad), /Not allowed/);
      assert.throws(() => ipc.invoke('ui:anything', ev('window', UI), bad), /Not allowed/, 'also on channels without a schema');
    }
    assert.strictEqual(ipc.invoke('pw:update', ev('window', UI), 'pw1', { username: 'me', url: 'https://a.example' }), 'ok');
  } finally { console.warn = silence; }
  assert.strictEqual({}.admin, undefined, 'nothing polluted');
});

test('every channel with rules exists in the preload with a matching number of arguments', () => {
  const { SCHEMAS } = require('../main/ipc-schema.js');
  const pre = require('fs').readFileSync(require('path').join(__dirname, '..', 'preload.js'), 'utf8');
  for (const [ch, schema] of Object.entries(SCHEMAS)) {
    const m = pre.match(new RegExp(`ipcRenderer\\.(invoke|send|sendSync)\\('${ch}'((?:, \\w+)*)\\)`));
    assert.ok(m, `${ch} is used by the preload`);
    const n = m[2] ? m[2].split(',').filter((x) => x.trim()).length : 0;
    assert.strictEqual(n, schema.length, `${ch}: preload sends ${n}, rules expect ${schema.length}`);
  }
});

test('listeners added with addListener / prependListener are guarded too (1.7.13)', () => {
  const ipc = fakeIpcMain();
  guardIPC(ipc, APP);
  let ran = 0;
  ipc.addListener('pw:list', (e) => { ran++; e.returnValue = 'secret'; });
  ipc.prependListener('state:load', (e) => { ran++; e.returnValue = 'state'; });
  const silence = console.warn; console.warn = () => {};
  try {
    for (const ch of ['pw:list', 'state:load']) { const e = ev('webview', 'https://evil.example/'); ipc.emit(ch, e); assert.strictEqual(e.returnValue, null, ch); }
  } finally { console.warn = silence; }
  assert.strictEqual(ran, 0);
  const ok = ev('window', UI); ipc.emit('pw:list', ok); assert.strictEqual(ok.returnValue, 'secret');
});

test('(1.9.21) the open channels pages and extensions use still refuse huge or deeply nested messages', () => {
  const { ipc, count } = setup();
  const silence = console.warn; console.warn = () => {};
  try {
    const page = ev('webview', 'https://evil.example/');
    const before = count();
    const big = { ...page }; ipc.emit('oto:page', big, 'x'.repeat(3 * 1024 * 1024)); assert.strictEqual(big.returnValue, null);
    let deep = {}; for (let i = 0; i < 200; i++) deep = { d: deep };
    assert.throws(() => ipc.invoke('crx-msg', page, deep), /Not allowed/);
    assert.strictEqual(count(), before, 'the handlers never ran');
    const ok = { ...page }; ipc.emit('oto:page', ok, 'https://evil.example'); assert.deepStrictEqual(ok.returnValue, { fp: 1 });
    assert.strictEqual(ipc.invoke('crx-msg', page, { a: 1 }), 'ext');
  } finally { console.warn = silence; }
});

test('Web Store channels enforce exact origin, size and depth for invokes and synchronous messages', () => {
  const { ipc } = setup();
  const origin = 'https://chromewebstore.google.com';
  const event = { ...ev('webview', origin + '/'), senderFrame: { url: origin + '/', origin } };
  const wrong = { ...event, senderFrame: { url: origin + '.example/', origin: origin + '.example' } };
  let ran = 0;
  ipc.handle('chromeWebstore.test', () => { ran++; return 'ok'; });
  ipc.on('chrome.test', (e) => { ran++; e.returnValue = 'ok'; });
  const silence = console.warn; console.warn = () => {};
  try {
    let deep = {}; for (let i = 0; i < 70; i++) deep = { d: deep };
    const huge = 'x'.repeat(2 * 1024 * 1024);
    for (const [e, value] of [[wrong, 'small'], [event, huge], [event, deep]]) {
      assert.strictEqual(ipc.invoke('chromeWebstore.test', e, value), undefined);
      const sync = { ...e }; ipc.emit('chrome.test', sync, value); assert.strictEqual(sync.returnValue, null);
    }
    assert.strictEqual(ran, 0);
    assert.strictEqual(ipc.invoke('chromeWebstore.test', event, { a: 1 }), 'ok');
    const sync = { ...event }; ipc.emit('chrome.test', sync, 'small'); assert.strictEqual(sync.returnValue, 'ok');
    assert.strictEqual(ran, 2);
  } finally { console.warn = silence; }
});

test('open channels count binary backing storage, Maps, Sets and nested collection depth', () => {
  const { ipc } = setup();
  const e = ev('webview', 'https://example.test/');
  const silence = console.warn; console.warn = () => {};
  try {
    const large = new ArrayBuffer(3 * 1024 * 1024);
    const huge = 'x'.repeat(2 * 1024 * 1024);
    let deep = new Set(); for (let i = 0; i < 70; i++) deep = new Set([deep]);
    for (const bad of [large, new Uint8Array(large, 0, 1), new Map([[huge, 1]]), new Set([huge]), deep]) {
      assert.throws(() => ipc.invoke('crx-msg', e, bad), /Not allowed/);
    }
    assert.strictEqual(ipc.invoke('crx-msg', e, new Map([['a', new Set([1, 2])]])), 'ext');
    assert.strictEqual(ipc.invoke('crx-msg', e, new ArrayBuffer(16)), 'ext');
  } finally { console.warn = silence; }
});
