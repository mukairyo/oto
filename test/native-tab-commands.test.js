'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createNativeCommands, validCommand } = require('../main/native-tab-commands.js');
function fixture() {
  const events = [], views = new Map();
  let next = 1;
  const owner = () => Object.assign(new EventEmitter(), { isDestroyed: () => false });
  const commands = createNativeCommands({ notify: (w, e) => events.push([w, e]), createHost(w) {
    const tabs = new Map(); views.set(w, tabs);
    return {
      create(id, partition) {
        if (partition !== 'persist:oto') throw new Error('wrong partition');
        const wc = new EventEmitter();
        let url = 'about:blank', destroyed = false, zoom = 1, muted = false;
        Object.assign(wc, { id: next++, isDestroyed: () => destroyed, getURL: () => url, getTitle: () => '', isLoading: () => false, getZoomFactor: () => zoom, isAudioMuted: () => muted,
          navigationHistory: { canGoBack: () => false, canGoForward: () => false },
          loadURL: async u => { url = u; wc.emit('did-navigate'); },
          setAudioMuted: v => { muted = v; }, setZoomFactor: v => { zoom = v; },
          close: () => { destroyed = true; wc.emit('destroyed'); } });
        tabs.set(id, wc); return wc;
      },
      get: id => tabs.get(id), show: layout => { if (layout.some(e => !tabs.has(e.id))) throw Error('foreign tab'); },
      close: id => { const wc = tabs.get(id); tabs.delete(id); wc.close(); return true; },
      dispose: () => { for (const wc of tabs.values()) wc.close(); tabs.clear(); },
    };
  } });
  return { commands, owner, events, views };
}
test('native protocol refuses arbitrary operations, executable URLs and unbounded values', () => {
  for (const input of [
    { op: 'executeJavaScript', id: 'a', code: '1' },
    { op: 'navigate', id: 'a', url: 'javascript:1' },
    { op: 'navigate', id: 'a', url: 'file:///etc/hostname' },
    { op: 'navigate', id: 'a', url: 'data:text/html,test' },
    { op: 'navigate', id: 'a', url: 'https://name:secret@example.com/' },
    { op: 'state', id: 'a', wcId: 99 }, { op: 'zoom', id: 'a', value: Infinity },
    { op: 'create', id: 'a', partition: 'persist:other' },
    { op: 'show', layout: Array(3).fill({}) },
  ]) assert.equal(validCommand(input), false, JSON.stringify(input));
  assert.equal(validCommand({ op: 'navigate', id: 'a', url: 'https://example.com/' }), true);
});
test('native commands resolve IDs only within the originating owner', () => {
  const { commands, owner, events } = fixture(), a = owner(), b = owner();
  const x = commands.dispatch(a, { op: 'create', id: 'a', partition: 'persist:oto' });
  assert.throws(() => commands.dispatch(b, { op: 'state', id: 'a' }));
  assert.throws(() => commands.dispatch(b, { op: 'create', id: 'a', partition: 'avocado' }));
  const y = commands.dispatch(b, { op: 'create', id: 'a', partition: 'persist:oto' });
  assert.notEqual(x.wcId, y.wcId);
  commands.dispatch(a, { op: 'navigate', id: 'a', url: 'https://example.com/' });
  assert.equal(commands.dispatch(a, { op: 'state', id: 'a' }).url, 'https://example.com/');
  assert.equal(commands.dispatch(b, { op: 'state', id: 'a' }).url, 'about:blank');
  assert.equal(events.at(-1)[0], a);
  commands.dispatch(a, { op: 'close', id: 'a' });
  assert.throws(() => commands.dispatch(a, { op: 'state', id: 'a' }));
  assert.equal(commands.dispatch(b, { op: 'state', id: 'a' }).wcId, y.wcId);
});
test('closed owners dispose native tabs and cannot leak a previous tab handle', () => {
  const { commands, owner, views } = fixture(), a = owner();
  commands.dispatch(a, { op: 'create', id: 'a', partition: 'persist:oto' });
  const wc = views.get(a).get('a');
  a.isDestroyed = () => true; a.emit('closed');
  assert.equal(wc.isDestroyed(), true);
  assert.throws(() => commands.dispatch(a, { op: 'state', id: 'a' }));
});
