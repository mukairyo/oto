'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { guard, isGuarded } = require('../main/worker-guard.js');

function fixture() {
  const dbg = new EventEmitter();
  let attached = false;
  const calls = [];
  dbg.isAttached = () => attached;
  dbg.attach = () => { attached = true; };
  dbg.detach = () => { attached = false; dbg.emit('detach'); };
  dbg.sendCommand = async (method, params, sessionId) => { calls.push({ method, params, sessionId }); return {}; };
  return { dbg, calls, wc: { debugger: dbg, isDestroyed: () => false } };
}
const turn = () => new Promise(resolve => setImmediate(resolve));
test('worker guard removes its listeners on detach and can safely attach again', async () => {
  const { dbg, wc, calls } = fixture();
  assert.equal(guard(wc, () => 123), true);
  assert.equal(guard(wc, () => 123), false);
  assert.equal(dbg.listenerCount('message'), 1);
  dbg.detach();
  assert.equal(isGuarded(wc), false);
  assert.equal(dbg.listenerCount('message'), 0);
  assert.equal(dbg.listenerCount('detach'), 0);
  assert.equal(guard(wc, () => 123), true);
  dbg.emit('message', {}, 'Target.attachedToTarget', { sessionId: 'w', targetInfo: { type: 'worker', url: 'https://example.test/worker.js' }, waitingForDebugger: true });
  await turn();
  assert.equal(calls.filter(x => x.method === 'Runtime.evaluate').length, 1);
  assert.equal(calls.filter(x => x.method === 'Runtime.runIfWaitingForDebugger').length, 1);
  dbg.detach();
});
test('a failed debugger command does not prevent resuming a worker', async () => {
  const { dbg, wc, calls } = fixture();
  const original = dbg.sendCommand;
  dbg.sendCommand = (method, params, sid) => {
    if (method === 'Runtime.evaluate') throw new Error('test failure');
    return original(method, params, sid);
  };
  guard(wc, () => 123);
  dbg.emit('message', {}, 'Target.attachedToTarget', { sessionId: 'w', targetInfo: { type: 'worker' }, waitingForDebugger: true });
  await turn();
  assert.equal(calls.filter(x => x.method === 'Runtime.runIfWaitingForDebugger').length, 1);
  dbg.detach();
});
test('workers excluded from fingerprint changes still resume', async () => {
  const { dbg, wc, calls } = fixture();
  guard(wc, () => 0);
  dbg.emit('message', {}, 'Target.attachedToTarget', { sessionId: 'w', targetInfo: { type: 'worker' }, waitingForDebugger: true });
  await turn();
  assert.equal(calls.filter(x => x.method === 'Runtime.evaluate').length, 0);
  assert.equal(calls.filter(x => x.method === 'Runtime.runIfWaitingForDebugger').length, 1);
  dbg.detach();
});
