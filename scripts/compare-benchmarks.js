'use strict';
const fs = require('node:fs');
const { compare } = require('./benchmark/bench.js');
try {
  if (process.argv.length !== 4) throw new Error('Usage: node scripts/compare-benchmarks.js chrome.json oto.json');
  const [first, second] = process.argv.slice(2).map(p => JSON.parse(fs.readFileSync(p, 'utf8')));
  if (JSON.stringify(first.viewport) !== JSON.stringify(second.viewport)) throw new Error('Use identical viewport dimensions and display scaling');
  console.log(JSON.stringify({ first: first.browser, second: second.browser, firstConfig: first.config, secondConfig: second.config, lowerIsBetter: true, comparison: compare(first, second) }, null, 2));
} catch (e) { console.error(e.message); process.exitCode = 1; }
