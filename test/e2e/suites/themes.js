'use strict';
// (1.9.22) Settings › Mods: theme files from the themes folder, and the QuickCSS editor
const fs = require('fs');
const path = require('path');

module.exports = async (t) => {
  const J = async (code) => JSON.parse(await t.js(`JSON.stringify((() => { ${code} })())`));
  const dir = path.join(process.env.OTO_E2E_PROFILE, 'themes');
  const wait = async (code, ms = 4000) => { const end = Date.now() + ms; let a; while (Date.now() < end) { a = await J(code); if (a.ok) return a; await t.sleep(150); } return a; };

  await t.js("(openSettings('mods'), 1)");
  let a = await wait("return { ok: [...document.querySelectorAll('#settings .th-file b')].some((b) => b.textContent === 'Example theme'), folder: true };");
  t.check('Mods › Themes lists the example theme from a new themes folder', a.ok && fs.existsSync(path.join(dir, 'example.theme.css')), JSON.stringify(a));

  // a new file shows up by itself, with its name and author
  fs.writeFileSync(path.join(dir, 'outline.css'), '/**\n * @name Outline Test\n * @author Tester\n */\n#empty { outline: 7px solid rgb(1, 2, 3) !important; }\n');
  a = await wait("const f = [...document.querySelectorAll('#settings .th-file')].find((e) => e.querySelector('b').textContent === 'Outline Test'); return { ok: !!f, sub: f && f.querySelector('small').textContent };");
  t.check('a theme file added to the folder shows up by itself, with its name and author', a.ok && /by Tester/.test(a.sub), JSON.stringify(a));
  a = await J("return { w: getComputedStyle(document.getElementById('empty')).outlineWidth };");
  t.check('…and does nothing until it is switched on', a.w !== '7px', JSON.stringify(a));

  await t.js("([...document.querySelectorAll('#settings .th-file')].find((e) => e.querySelector('b').textContent === 'Outline Test').querySelector('.switch').click(), 1)"); await t.sleep(300);
  a = await J("const s = getComputedStyle(document.getElementById('empty')); return { w: s.outlineWidth, c: s.outlineColor, saved: S.settings.themeFiles && S.settings.themeFiles['outline.css'] };");
  t.check('switching it on applies it (and remembers it)', a.w === '7px' && a.c === 'rgb(1, 2, 3)' && a.saved === true, JSON.stringify(a));

  fs.writeFileSync(path.join(dir, 'outline.css'), '/** @name Outline Test */\n#empty { outline: 9px solid rgb(1, 2, 3) !important; background-image: url(https://example.test/leak.png) !important; }\n@import url("https://example.test/x.css");\n');
  a = await wait("const s = getComputedStyle(document.getElementById('empty')); return { ok: s.outlineWidth === '9px', w: s.outlineWidth, bg: s.backgroundImage, css: document.getElementById('otoMods').textContent };");
  t.check('editing the file shows at once', a.ok, JSON.stringify({ w: a.w }));
  t.check('a theme can\'t load anything from the web (url() to a web address and @import are blocked)', !/leak\.png/.test(a.bg) && /url-blocked\(https:\/\/example\.test\/leak/.test(a.css) && /@import-blocked/.test(a.css) && !/@import url/.test(a.css), JSON.stringify({ bg: a.bg }));

  if (process.platform !== 'win32') {
    fs.writeFileSync(path.join(process.env.OTO_E2E_PROFILE, 'outside.css'), '#empty { outline: 3px dashed rgb(9, 9, 9) !important; }');
    fs.symlinkSync(path.join(process.env.OTO_E2E_PROFILE, 'outside.css'), path.join(dir, 'link.css'));
    a = await wait("const f = [...document.querySelectorAll('#settings .th-file')].find((e) => e.title === 'link.css'); return { ok: !!f, sub: f && f.querySelector('small').textContent, sw: !!(f && f.querySelector('.switch')) };");
    t.check('a link in the themes folder is shown as unusable and can\'t be switched on', a.ok && /Can’t use/.test(a.sub) && !a.sw, JSON.stringify(a));
  }

  // QuickCSS
  await t.js("([...document.querySelectorAll('#settings button')].find((b) => b.textContent === 'Edit QuickCSS').click(), 1)"); await t.sleep(300);
  a = await J("const ta = document.querySelector('#quickCss textarea'); return { open: !!ta, focused: document.activeElement === ta, mono: ta && /Cascadia|JetBrains|monospace/i.test(getComputedStyle(ta).fontFamily) };");
  t.check('Edit QuickCSS opens the editor, focused, in a code font', a.open && a.focused && a.mono, JSON.stringify(a));
  await t.js("(() => { const ta = document.querySelector('#quickCss textarea'); ta.value = '#empty { border-top: 5px solid rgb(4, 5, 6) !important; }'; ta.dispatchEvent(new Event('input')); return 1; })()"); await t.sleep(600);
  a = await J("return { b: getComputedStyle(document.getElementById('empty')).borderTopWidth, saved: S.settings.userCss };");
  t.check('what you type in QuickCSS shows and is kept as you go', a.b === '5px' && /rgb\(4, 5, 6\)/.test(a.saved), JSON.stringify(a));
  await t.js("(document.querySelector('#quickCss textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1)"); await t.sleep(300);
  a = await J("return { gone: !document.getElementById('quickCss'), settings: !document.getElementById('settings').hidden, sum: [...document.querySelectorAll('#settings .qc-sum')].map((e) => e.textContent).join() };");
  t.check('Esc closes the editor and leaves Settings open, showing the CSS is there', a.gone && a.settings && /1 line/.test(a.sum), JSON.stringify(a));
  await t.js('(closeSettings(), 1)');
};
