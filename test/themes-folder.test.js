'use strict';
// (1.9.22) the themes folder: only plain .css files in the folder itself, size-capped, with their header read safely
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createThemesFolder, readMeta, MAX_BYTES } = require('../main/themes-folder.js');

const fresh = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oto-themes-'));
  const opened = [];
  const m = createThemesFolder({ dir: path.join(root, 'themes'), shell: { openPath: (p) => opened.push(p) }, onChange: () => {} });
  return { root, dir: path.join(root, 'themes'), m, opened };
};

test('the folder is made on first use, with an example theme that reads its own header', () => {
  const { dir, m } = fresh();
  const list = m.list();
  assert.ok(fs.existsSync(path.join(dir, 'example.theme.css')));
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].name, 'Example theme');
  assert.strictEqual(list[0].author, 'Oto');
});

test('the example is only written once: deleting it keeps it deleted', () => {
  const { dir, m } = fresh();
  m.list();
  fs.unlinkSync(path.join(dir, 'example.theme.css'));
  assert.deepStrictEqual(m.list(), []);
});

test('only .css files; links, folders and big files are not read', { skip: process.platform === 'win32' }, () => {
  const { root, dir, m } = fresh();
  m.list();
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'x');
  fs.mkdirSync(path.join(dir, 'sub.css'));
  const secret = path.join(root, 'secret.css');
  fs.writeFileSync(secret, 'body { --secret: 1 }');
  fs.symlinkSync(secret, path.join(dir, 'link.css'));
  fs.writeFileSync(path.join(dir, 'big.css'), 'a'.repeat(MAX_BYTES + 1));
  fs.writeFileSync(path.join(dir, 'mine.css'), '/** @name Mine */ body{}');
  const list = m.list();
  const by = Object.fromEntries(list.map((t) => [t.file, t]));
  assert.ok(!by['notes.txt']);
  assert.ok(by['link.css'].error && !by['link.css'].css, 'a link is listed as unusable and not read');
  assert.ok(by['sub.css'].error && !by['sub.css'].css);
  assert.ok(by['big.css'].error && !by['big.css'].css);
  assert.strictEqual(by['mine.css'].name, 'Mine');
});

test('the header: known keys only, control characters removed, lengths capped', () => {
  const meta = readMeta(`/**\n * @name Night\u0007 Owl\n * @description ${'d'.repeat(500)}\n * @author A\n * @evil x\n * @version 2\n */\nbody{}`);
  assert.strictEqual(meta.name, 'Night  Owl');
  assert.strictEqual(meta.description.length, 300);
  assert.strictEqual(meta.author, 'A');
  assert.strictEqual(meta.version, '2');
  assert.ok(!('evil' in meta));
  assert.deepStrictEqual(readMeta('body { color: red }'), {});
});

test('Open themes folder opens the themes folder and nothing else', () => {
  const { dir, m, opened } = fresh();
  m.open();
  assert.deepStrictEqual(opened, [dir]);
});
