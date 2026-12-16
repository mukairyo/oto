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

const { popupTarget } = require('../main/navigation-fallback.js');
const { EventEmitter } = require('node:events');
const vm = require('node:vm');
test('popup fallback accepts only the corresponding original HTTP navigation', () => {
  assert.equal(popupTarget('http://login.site/a?x=1#return', 'https://login.site/a?x=1'), 'http://login.site/a?x=1#return');
  for (const [url, failed] of [
    ['file:///etc/hostname', 'https://login.site/'], ['javascript:1', 'https://login.site/'],
    ['https://login.site/', 'https://login.site/'], ['http://name:secret@login.site/', 'https://login.site/'],
    ['http://evil.site/', 'https://login.site/'], ['http://login.site/a', 'https://login.site/b'],
    ['http://login.site/a?x=1', 'https://login.site/a?x=2'],
  ]) assert.equal(popupTarget(url, failed), null);
});
function popupFixture(href = 'chrome-error://chromewebdata/') {
  const wc = new EventEmitter(), calls = [], loads = [];
  let loading = false;
  Object.assign(wc, {
    isDestroyed: () => false, isLoadingMainFrame: () => loading, getURL: () => 'https://login.site/a',
    loadURL: async url => { loads.push(url); },
    executeJavaScriptInIsolatedWorld: async (world, scripts, gesture) => {
      assert.equal(world, 1078); assert.equal(gesture, undefined); assert.equal(scripts.length, 1);
      return vm.runInNewContext(scripts[0].code, { location: { href, replace: url => calls.push(url) } });
    },
  });
  return { wc, calls, loads, setLoading: value => { loading = value; } };
}
test('popup fallback uses isolated location.replace instead of loadURL', async () => {
  const { wc, calls, loads } = popupFixture();
  scheduleFallback(wc, 'http://login.site/a', () => true, setImmediate, 'https://login.site/a');
  await turn(); await turn();
  assert.deepEqual(calls, ['http://login.site/a']);
  assert.deepEqual(loads, []);
});
test('popup fallback does not redirect an unrelated document', async () => {
  const { wc, calls, loads } = popupFixture('https://elsewhere.site/');
  scheduleFallback(wc, 'http://login.site/a', () => true, setImmediate, 'https://login.site/a');
  await turn(); await turn();
  assert.deepEqual(calls, []); assert.deepEqual(loads, []);
});
test('popup fallback rechecks navigation after loading stops and after a rejected evaluation', async () => {
  const a = popupFixture(); let current = true;
  a.setLoading(true);
  scheduleFallback(a.wc, 'http://login.site/a', () => current, setImmediate, 'https://login.site/a');
  await turn(); current = false; a.setLoading(false); a.wc.emit('did-stop-loading');
  await turn(); await turn(); assert.deepEqual(a.calls, []); assert.deepEqual(a.loads, []);
  const b = popupFixture(); current = true;
  b.wc.executeJavaScriptInIsolatedWorld = async () => { current = false; throw Error('navigation changed'); };
  scheduleFallback(b.wc, 'http://login.site/a', () => current, setImmediate, 'https://login.site/a');
  await turn(); await turn(); assert.deepEqual(b.loads, []);
});
test('unavailable isolated navigation uses only the validated original URL', async () => {
  const { wc, loads } = popupFixture();
  wc.executeJavaScriptInIsolatedWorld = async () => { throw Error('unavailable'); };
  scheduleFallback(wc, 'http://login.site/a', () => true, setImmediate, 'https://login.site/a');
  await turn(); await turn(); assert.deepEqual(loads, ['http://login.site/a']);
});
