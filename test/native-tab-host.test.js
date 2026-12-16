'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createNativeTabHost } = require('../main/native-tab-host.js');
function fixture(prepare = () => true) {
  const host = new EventEmitter(), attached = new Set(), made = [];
  let dead = false;
  host.isDestroyed = () => dead;
  host.getContentBounds = () => ({ width: 800, height: 600 });
  host.contentView = { addChildView: view => attached.add(view), removeChildView: view => attached.delete(view) };
  host.destroy = () => { dead = true; host.emit('closed'); };
  class View {
    constructor(options) {
      this.options = options;
      const wc = this.webContents = new EventEmitter();
      wc.session = options.webPreferences.session;
      let closed = false;
      wc.isDestroyed = () => closed;
      wc.close = () => { if (!closed) { closed = true; wc.emit('destroyed'); } };
      wc.setWindowOpenHandler = fn => { wc.popup = fn; };
      made.push(this);
    }
    setBounds(rect) { this.rect = rect; }
  }
  return { host, attached, made, manager: createNativeTabHost({ host, WebContentsView: View, prepare }) };
}
const box = (id, x = 0, width = 400) => ({ id, bounds: { x, y: 0, width, height: 600 } });
test('native tabs have fixed secure preferences and retain their assigned session', () => {
  const calls = [], a = {}, b = {};
  const f = fixture((wc, data) => { calls.push([wc, data]); return true; });
  const one = f.manager.create('one', a), two = f.manager.create('two', b);
  assert.equal(one.session, a); assert.equal(two.session, b);
  assert.equal(calls.length, 2);
  assert.equal(calls[0][1].id, 'one');
  const prefs = f.made[0].options.webPreferences;
  assert.equal(prefs.sandbox, true); assert.equal(prefs.contextIsolation, true);
  assert.equal(prefs.nodeIntegration, false); assert.equal(prefs.nodeIntegrationInSubFrames, false); assert.equal(prefs.webviewTag, false);
  assert.deepEqual(one.popup(), { action: 'deny' });
  assert.throws(() => f.manager.create('one', b));
  f.manager.dispose();
});
test('native host rejects a missing policy and closes unprepared pages', () => {
  const f = fixture(() => false);
  assert.throws(() => f.manager.create('one', {}));
  assert.equal(f.made[0].webContents.isDestroyed(), true);
  assert.equal(f.manager.get('one'), null);
});
test('switching and split view preserve hidden guests without exposing another window', () => {
  const f = fixture(), other = fixture();
  const a = f.manager.create('a', {}), b = f.manager.create('b', {});
  other.manager.create('c', {});
  f.manager.show([box('a')]);
  assert.equal(f.attached.size, 1);
  assert.throws(() => f.manager.show([box('c')]));
  assert.throws(() => f.manager.show([box('a'), box('b')]));
  assert.throws(() => f.manager.show([box('a', 500)]));
  assert.equal(f.attached.size, 1);
  f.manager.show([box('a'), box('b', 400)]);
  assert.equal(f.attached.size, 2);
  f.manager.show([box('b')]);
  assert.equal(f.attached.size, 1); assert.equal(a.isDestroyed(), false);
  a.close(); assert.equal(f.manager.get('a'), null);
  f.manager.close('b'); assert.equal(b.isDestroyed(), true); assert.equal(f.attached.size, 0);
  f.host.destroy(); assert.throws(() => f.manager.create('new', {}));
  other.manager.dispose();
});
test('closing the host destroys all visible and hidden web contents', () => {
  const f = fixture();
  const a = f.manager.create('a', {}), b = f.manager.create('b', {});
  f.manager.show([box('a')]); f.host.destroy();
  assert.equal(a.isDestroyed(), true); assert.equal(b.isDestroyed(), true);
  assert.equal(f.manager.get('a'), null); assert.equal(f.manager.get('b'), null);
});
