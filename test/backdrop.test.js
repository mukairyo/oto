'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/renderer.js'), 'utf8');
const start = source.indexOf('function pageBackdrop(el) {');
const end = source.indexOf('\nfunction destroyView(', start);
assert.ok(start >= 0 && end > start);
// Exercise the actual renderer handler, with controllable promise ordering.
const pageBackdrop = vm.runInNewContext(source.slice(start, end) + '\npageBackdrop;', { PAGE_BG_CHECK: 'probe' });
function fixture() {
  const listeners = new Map(), pending = [], classes = new Set();
  const el = { dataset: {}, classList: {
    remove: k => classes.delete(k),
    toggle: (k, on) => on ? classes.add(k) : classes.delete(k),
  }, addEventListener: (event, fn) => listeners.set(event, fn),
  executeJavaScript: () => new Promise((resolve, reject) => pending.push({ resolve, reject })) };
  pageBackdrop(el);
  return { el, pending, plain: () => classes.has('plain'), fire: (e, data) => listeners.get(e)(data) };
}
const turn = () => new Promise(resolve => setImmediate(resolve));
test('late preliminary result cannot overwrite the final dark backdrop', async () => {
  const f = fixture();
  f.fire('dom-ready'); f.fire('did-finish-load');
  f.pending[1].resolve(true); await turn();
  f.pending[0].resolve(false); await turn();
  assert.equal(f.plain(), false);
  assert.equal(f.el.dataset.backdropProbe, 'complete');
});
test('late rejection cannot make a dark page white', async () => {
  const f = fixture();
  f.fire('dom-ready'); f.fire('did-finish-load');
  f.pending[1].resolve(true); await turn();
  f.pending[0].reject(new Error('old document')); await turn();
  assert.equal(f.plain(), false);
  assert.equal(f.el.dataset.backdropProbe, 'complete');
});
test('a failed final probe preserves the last successful classification', async () => {
  for (const own of [true, false]) {
    const f = fixture();
    f.fire('dom-ready'); f.pending[0].resolve(own); await turn();
    f.fire('did-finish-load'); f.pending[1].reject(new Error('temporary failure')); await turn();
    assert.equal(f.plain(), !own);
    assert.equal(f.el.dataset.backdropProbe, 'failed');
  }
});
test('a new main-frame document resets the backdrop and invalidates pending checks', async () => {
  const f = fixture();
  f.fire('dom-ready'); f.pending[0].resolve(false); await turn();
  assert.equal(f.plain(), true);
  f.fire('did-finish-load');
  f.fire('did-start-navigation', { isMainFrame: true, isInPlace: false });
  f.pending[1].resolve(false); await turn();
  assert.equal(f.plain(), false);
  assert.equal(f.el.dataset.backdropProbe, 'loading');
  f.fire('did-finish-load'); f.pending[2].resolve(false); await turn();
  assert.equal(f.plain(), true);
  assert.equal(f.el.dataset.backdropProbe, 'complete');
});
test('in-page and subframe navigation do not reset an already classified backdrop', async () => {
  const f = fixture();
  f.fire('did-finish-load'); f.pending[0].resolve(false); await turn();
  f.fire('did-start-navigation', { isMainFrame: false, isInPlace: false });
  f.fire('did-start-navigation', { isMainFrame: true, isInPlace: true });
  assert.equal(f.plain(), true);
  assert.equal(f.el.dataset.backdropProbe, 'complete');
});
test('synchronous execution failure or invalid result cannot force white', async () => {
  const f = fixture();
  f.fire('did-finish-load'); f.pending[0].resolve(undefined); await turn();
  assert.equal(f.plain(), false); assert.equal(f.el.dataset.backdropProbe, 'failed');
  f.el.executeJavaScript = () => { throw new Error('guest unavailable'); };
  f.fire('did-finish-load');
  assert.equal(f.plain(), false); assert.equal(f.el.dataset.backdropProbe, 'failed');
});
