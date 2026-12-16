'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../scripts/benchmark.js');
const { percentile, summarize, compare, compute } = require('../scripts/benchmark/bench.js');
test('benchmark summary is deterministic and rejects invalid samples', () => {
  assert.equal(percentile([3, 1, 2, 4], .5), 2);
  assert.equal(percentile([3, 1, 2, 4], .95), 4);
  assert.throws(() => summarize([NaN]));
  assert.throws(() => summarize([]));
  assert.equal(compute(), compute());
});
test('comparison reports signed deltas and checks benchmark versions/sample counts', () => {
  const report = values => ({ version: 1, metrics: Object.fromEntries(['js', 'dom', 'frame', 'fetch'].map(k => [k, summarize(values)])) });
  assert.equal(compare(report([10, 10]), report([8, 8])).js.secondVsFirstPercent, (8 / 10 - 1) * 100);
  assert.throws(() => compare(report([1]), report([1, 2])));
  assert.throws(() => compare({ version: 2 }, report([1])));
});
test('local benchmark serves only fixed assets and payload', async () => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await fetch(url + '/bench.js')).status, 200);
    assert.equal((await (await fetch(url + '/payload')).arrayBuffer()).byteLength, 262144);
    assert.equal((await fetch(url + '/package.json')).status, 404);
    assert.equal((await fetch(url + '/', { method: 'POST' })).status, 405);
    assert.match((await fetch(url)).headers.get('content-security-policy'), /frame-ancestors 'none'/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
