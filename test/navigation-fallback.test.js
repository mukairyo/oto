'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { scheduleFallback } = require('../main/navigation-fallback.js');
const turn = () => new Promise(resolve => setImmediate(resolve));
test('HTTPS fallback navigates once and handles asynchronous cancellation', async () => {
  const calls = [];
  const wc = { isDestroyed: () => false, loadURL: url => {
    calls.push(url);
    return Promise.reject(Object.assign(new Error('ERR_ABORTED'), { errno: -3 }));
  } };
  scheduleFallback(wc, 'http://fine.site/', () => true);
  await turn();
  await turn();
  assert.deepEqual(calls, ['http://fine.site/']);
});
test('a later navigation prevents a queued fallback from replacing the new page', async () => {
  let current = true, count = 0;
  const wc = { isDestroyed: () => false, loadURL: () => { count++; } };
  scheduleFallback(wc, 'http://fine.site/', () => current);
  current = false;
  await turn();
  assert.equal(count, 0);
});
test('destroyed guests never receive a fallback', async () => {
  let count = 0;
  const wc = { isDestroyed: () => true, loadURL: () => { count++; } };
  scheduleFallback(wc, 'http://fine.site/', () => true);
  await turn();
  assert.equal(count, 0);
});
