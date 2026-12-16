'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('native policy suite can be loaded by Node without starting Oto or loading Electron', () => {
  const file = path.join(__dirname, 'e2e/suites/native-policy.js');
  const module = { exports: {} };
  const require = id => { throw new Error('unexpected top-level import: ' + id); };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module, require }, { filename: file });
  assert.equal(typeof module.exports, 'function');
});
test('native policy suite uses the main instance already loaded by the Electron harness', () => {
  const suite = fs.readFileSync(path.join(__dirname, 'e2e/suites/native-policy.js'), 'utf8');
  const harness = fs.readFileSync(path.join(__dirname, 'e2e/harness.js'), 'utf8');
  assert.match(suite, /const \{ createNativeBrowsingHost \} = t\.main;/);
  assert.doesNotMatch(suite, /require\(['"][^'"]*main\.js['"]\)/);
  assert.match(harness, /const main = require\(process\.env\.OTO_E2E_MAIN \|\| '\.\.\/\.\.\/main\.js'\);/);
  assert.match(harness, /win, ui, sleep, main, platform:/);
});
