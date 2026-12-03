'use strict';
// (1.9.21) an installed Oto ignores the test switches (fake Tor, other account server, local feedback server…)
const test = require('node:test');
const assert = require('node:assert');
const { install } = require('./_mock-electron.js');

test('test-only switches work from source and are ignored once installed', () => {
  process.env.OTO_SUPABASE_URL = 'http://evil.example';
  const m = install();
  try {
    delete require.cache[require.resolve('../main/dev-env.js')];
    const { devEnv } = require('../main/dev-env.js');
    m.electron.app.isPackaged = false;
    assert.strictEqual(devEnv('OTO_SUPABASE_URL'), 'http://evil.example');
    m.electron.app.isPackaged = true;
    assert.strictEqual(devEnv('OTO_SUPABASE_URL'), undefined);
  } finally { m.restore(); delete process.env.OTO_SUPABASE_URL; }
});
