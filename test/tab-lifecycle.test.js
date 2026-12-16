'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setLifecycle } = require('../main/tab-lifecycle.js');
function fixture() {
  let attached = true, destroyed = false;
  const calls = [];
  const wc = { isDestroyed: () => destroyed, debugger: {
    isAttached: () => attached, attach: () => { attached = true; }, detach: () => { attached = false; },
    sendCommand: async (method, args) => { calls.push([method, args]); },
  } };
  return { wc, calls, destroy: () => { destroyed = true; } };
}
const turn = () => new Promise(resolve => setImmediate(resolve));
test('rapid thaw waits for the previous freeze and leaves the guest active', async () => {
  const { wc, calls } = fixture();
  let release;
  const original = wc.debugger.sendCommand;
  wc.debugger.sendCommand = async (method, args) => {
    await original(method, args);
    if (args && args.state === 'frozen') await new Promise(resolve => { release = resolve; });
  };
  const freeze = setLifecycle(wc, true), thaw = setLifecycle(wc, false, () => true);
  await turn();
  assert.deepEqual(calls.filter(x => x[1]).map(x => x[1].state), ['frozen']);
  release();
  assert.deepEqual(await Promise.all([freeze, thaw]), [true, true]);
  assert.deepEqual(calls.filter(x => x[1]).map(x => x[1].state), ['frozen', 'active']);
  assert.equal(wc.debugger.isAttached(), true, 'worker guard retains its debugger');
});
test('a failed lifecycle command does not block the next request', async () => {
  const { wc } = fixture();
  const original = wc.debugger.sendCommand;
  wc.debugger.sendCommand = (method, args) => {
    if (args && args.state === 'frozen') throw new Error('test failure');
    return original(method, args);
  };
  assert.deepEqual(await Promise.all([setLifecycle(wc, true), setLifecycle(wc, false)]), [false, true]);
  assert.equal(wc.debugger.isAttached(), false);
});
test('different guests have independent queues; destroyed guests are ignored', async () => {
  const a = fixture(), b = fixture();
  let release;
  a.wc.debugger.sendCommand = () => new Promise(resolve => { release = resolve; });
  const first = setLifecycle(a.wc, true);
  await turn();
  assert.equal(await setLifecycle(b.wc, true), true);
  a.destroy(); release();
  assert.equal(await first, false);
  assert.equal(await setLifecycle(a.wc, false), false);
});
