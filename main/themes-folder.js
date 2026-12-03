'use strict';
// Oto — the themes folder (1.9.22). People put their own theme files (*.css) in <profile>/themes and switch them on
// in Settings › Mods › Themes. Main only reads the folder: plain .css files, no links or sub-folders, size-capped,
// read as text. The renderer passes every theme through safeUserCss() before it touches the window, so a theme
// can't reach the network (no url() to web addresses, no @import), the same as QuickCSS.
//
// A theme can start with a comment block saying what it is (all optional):
//   /**
//    * @name My Theme
//    * @description What it changes
//    * @author Me
//    * @version 1.0
//    */
const fs = require('fs');
const path = require('path');

const MAX_FILES = 100;
const MAX_BYTES = 512 * 1024;
const META_KEYS = ['name', 'description', 'author', 'version'];

const clip = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

function readMeta(css) {
  const out = {};
  const m = /^﻿?\s*\/\*\*?([\s\S]*?)\*\//.exec(css);
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const k = /@(\w+)\s+(.+)$/.exec(line.replace(/^\s*\*\s?/, ''));
    if (k && META_KEYS.includes(k[1].toLowerCase()) && !out[k[1].toLowerCase()]) out[k[1].toLowerCase()] = clip(k[2], k[1].toLowerCase() === 'description' ? 300 : 80);
  }
  return out;
}

const EXAMPLE = `/**
 * @name Example theme
 * @description A starting point: copy this file, rename it, and change what you like. Switch it on in Settings › Mods › Themes.
 * @author Oto
 * @version 1.0
 */

/* Oto's colours live in variables. A few useful ones:
   --accent        the highlight colour
   --bg            the window background
   --fg, --fg-2    text colours
   --card          panels and cards
   Elements: #sidebar, #topstrip, .tab, .tab.active, .ess, #empty (the start page), #settings .sheet

   Themes can't load anything from the web (no url() to web addresses, no @import); pictures as data: URLs work. */

body .tab.active {
  box-shadow: inset 0 0 0 1px var(--accent);
}
`;

function createThemesFolder({ dir, shell, onChange }) {
  let made = false;
  const ensure = () => {
    if (made && fs.existsSync(dir)) return true;
    try {
      const fresh = !fs.existsSync(dir);
      fs.mkdirSync(dir, { recursive: true });
      if (fresh) fs.writeFileSync(path.join(dir, 'example.theme.css'), EXAMPLE);
      made = true;
      return true;
    } catch { return false; }
  };

  function list() {
    if (!ensure()) return [];
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return []; }
    const out = [];
    for (const file of names.filter((n) => /\.css$/i.test(n) && !n.startsWith('.')).sort((a, b) => a.localeCompare(b)).slice(0, MAX_FILES)) {
      const p = path.join(dir, file);
      try {
        const st = fs.lstatSync(p); // a link could point anywhere on the disk: only real files in the folder itself
        if (!st.isFile() || st.size > MAX_BYTES) { out.push({ file: clip(file, 200), name: clip(file.replace(/\.css$/i, ''), 80), error: st.isFile() ? 'too big (over 512 KB)' : 'not a plain file' }); continue; }
        const css = fs.readFileSync(p, 'utf8');
        const meta = readMeta(css);
        out.push({ file: clip(file, 200), name: meta.name || clip(file.replace(/(\.theme)?\.css$/i, ''), 80), description: meta.description || '', author: meta.author || '', version: meta.version || '', css });
      } catch { /* unreadable: skip */ }
    }
    return out;
  }

  function open() { if (ensure()) shell.openPath(dir); }

  // tell the window when a theme file changes, so edits show at once (one message per burst of changes)
  let watcher = null, timer = null;
  function watch() {
    if (watcher || !ensure()) return;
    try {
      watcher = fs.watch(dir, { persistent: false }, () => { clearTimeout(timer); timer = setTimeout(() => { try { onChange(); } catch {} }, 250); });
      watcher.on('error', () => { try { watcher.close(); } catch {} watcher = null; });
    } catch { watcher = null; }
  }

  return { list, open, watch, dir, readMeta };
}

module.exports = { createThemesFolder, readMeta, MAX_BYTES, MAX_FILES };
