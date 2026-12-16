'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createReservations } = require('../main/download-name.js');
const dir = path.resolve('downloads');
test('simultaneous downloads reserve different destinations even before files exist', () => {
  const r = createReservations({ exists: () => false });
  const a = r.reserve(dir, 'report.pdf'), b = r.reserve(dir, 'report.pdf');
  assert.equal(path.basename(a.file), 'report.pdf');
  assert.equal(path.basename(b.file), 'report (1).pdf');
  a.release();
  const c = r.reserve(dir, 'report.pdf');
  assert.equal(c.file, a.file);
  a.release();
  assert.equal(path.basename(r.reserve(dir, 'report.pdf').file), 'report (2).pdf');
});
test('existing files remain protected after a reservation is released', () => {
  const written = new Set();
  const r = createReservations({ exists: f => written.has(f) });
  const a = r.reserve(dir, '../report.pdf');
  written.add(a.file); a.release();
  assert.equal(path.basename(r.reserve(dir, 'report.pdf').file), 'report (1).pdf');
});
test('Windows and macOS reservations conservatively handle case-insensitive names', () => {
  for (const platform of ['win32', 'darwin']) {
    const r = createReservations({ platform, exists: () => false });
    r.reserve(dir, 'Report.pdf');
    assert.equal(path.basename(r.reserve(dir, 'report.pdf').file), 'report (1).pdf');
  }
});
