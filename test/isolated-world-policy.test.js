'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isNavigationException } = require('../scripts/isolated-world-policy.js');
test('lint allows exactly the fixed navigation line in its audited file', () => {
  const lines = fs.readFileSync(path.join(__dirname, '../main/navigation-fallback.js'), 'utf8').split('\n').filter(l => l.includes('executeJavaScriptInIsolatedWorld'));
  assert.equal(lines.length, 1);
  const line = lines[0];
  assert.equal(isNavigationException('main/navigation-fallback.js', line), true);
  assert.equal(isNavigationException('main\\navigation-fallback.js', line), true);
  assert.equal(isNavigationException('main/other.js', line), false);
  assert.equal(isNavigationException('main/navigation-fallback.js', line.replace('location.replace', 'eval')), false);
  assert.equal(isNavigationException('main/navigation-fallback.js', 'wc.executeJavaScriptInIsolatedWorld(1078, [{ code: input }]);'), false);
  assert.equal(isNavigationException('main/navigation-fallback.js', line + ' extra()'), false);
});
