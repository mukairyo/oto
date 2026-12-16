'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/v1b.js'), 'utf8');
const start = source.indexOf('function v1SaverTick() {');
const end = source.indexOf('function v1Board9()', start);
const tick = source.slice(start, end);
test('battery saver only unloads eligible idle background tabs', () => {
  const now = Date.now();
  const ids = ['idle', 'active', 'split', 'media', 'loading', 'crashed', 'not-ready', 'pinned', 'essential', 'recent'];
  const tabs = ids.map(id => ({ id, lastActive: now - 600000, pinned: id === 'pinned', essential: id === 'essential' }));
  const V = new Map(ids.map(id => [id, { ready: id !== 'not-ready', loading: id === 'loading', crashed: id === 'crashed', hiddenAt: id === 'recent' ? now : now - 600000 }]));
  const unloaded = [];
  vm.runInNewContext(tick + '\nv1SaverTick();', {
    V1H: { saver: true }, S: { tabs }, V,
    isActiveAnywhere: id => id === 'active' || id === 'split',
    mediaBusy: id => id === 'media',
    unloadTab: id => unloaded.push(id),
  });
  assert.deepEqual(unloaded, ['idle']);
});
