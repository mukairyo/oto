'use strict';
// Downloads: kept in Downloads, never overwritten, tagged as from the internet (Windows), risky files ask first.
const { app, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
module.exports = async (t) => {
  const dir = app.getPath('downloads'); // the harness points this inside the throwaway profile
  await t.open('http://fine.site/');
  const ui = t.ui;
  for (let i = 0; i < 2; i++) { await ui.executeJavaScript("V.get(activeTab().id).wv.downloadURL('http://fine.site/report.pdf?n=' + Date.now())"); await t.sleep(2500); }
  const got = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => /^report( \(\d+\))?\.pdf$/.test(f));
  t.check('downloads land in the Downloads folder', got.length >= 2, got.join(', '));
  t.check('a second download never overwrites the first', got.includes('report.pdf') && got.some((f) => /^report \(\d+\)\.pdf$/.test(f)), got.join(', '));
  // A link that opens a new tab and turns out to be a file: Oto doesn't leave a white, empty tab behind (Chrome-style),
  // you're back on the tab with the link, and the download still finishes after its tab is gone.
  const tabs0 = await ui.executeJavaScript('S.tabs.length');
  const from = await ui.executeJavaScript('activeTab().id');
  // count the tabs Oto opens (looking at the tab list from outside can miss a tab that opens and closes quickly)
  await ui.executeJavaScript('(window.__opened = 0, window.__newTab = newTab, newTab = (...a) => { window.__opened++; return window.__newTab(...a); }, 1)');
  await ui.executeJavaScript(`V.get(activeTab().id).wv.executeJavaScript("document.getElementById('nt').click()", true)`);
  await t.sleep(6000);
  const peak = tabs0 + await ui.executeJavaScript('window.__opened');
  await ui.executeJavaScript('(newTab = window.__newTab, 1)');
  const tabs1 = await ui.executeJavaScript('S.tabs.length');
  const back = await ui.executeJavaScript('activeTab() && activeTab().id');
  t.check('a download link that opens a new tab opens one', peak === tabs0 + 1, `tabs ${tabs0} → ${peak} at most`);
  t.check('…and that empty tab closes on its own (no white page left)', tabs1 === tabs0, `tabs ${tabs0} → ${tabs1}`);
  t.check('…and you are back on the tab with the link', back === from, `${from} / ${back}`);
  const closedList = await ui.executeJavaScript('closedStack.length ? closedStack[closedStack.length - 1].tab.url : ""');
  t.check('…and it is not offered in "reopen closed tab"', !/slow\.bin/.test(closedList), closedList);
  let slow = 0; try { slow = fs.statSync(path.join(dir, 'slow.bin')).size; } catch {}
  t.check('the download still finishes after its tab closed', slow === 8 * 64 * 1024, `${slow} bytes`);
  // a normal download link on a page that's already showing never closes that page
  const tabs2 = await ui.executeJavaScript('S.tabs.length');
  await ui.executeJavaScript(`V.get(activeTab().id).wv.executeJavaScript("document.getElementById('dl').click()", true)`);
  await t.sleep(2000);
  t.check('a normal download link leaves its page open', (await ui.executeJavaScript('S.tabs.length')) === tabs2 && (await ui.executeJavaScript('activeTab().id')) === from);
  if (process.platform === 'win32') {
    let motw = '';
    try { motw = fs.readFileSync(path.join(dir, 'report.pdf') + ':Zone.Identifier', 'utf8'); } catch (e) { motw = `missing (${e.code})`; }
    t.check('Windows Mark of the Web is set on downloads (ZoneId=3)', /ZoneId=3/.test(motw) && /HostUrl=http:\/\/fine\.site\/report\.pdf/.test(motw), motw.replace(/\r?\n/g, ' | '));
  }
  // Two independent cookie jars share the download manager, not download IDs.
  // Keep the existing download protections enabled; use the local fixture only.
  const normalId = await t.js('V.get(activeTab().id).wcId');
  await t.js("(() => { S.workspaces.push({ id: 'dl-e2e', name: 'Downloads test', emoji: '', image: '', color: '#888888', colors: ['#888888'], intensity: .8, grain: .1, v1Own: true }); save(); switchWorkspace('dl-e2e'); return 1; })()");
  await t.open('http://fine.site/?download-space=1', 3000);
  const ownId = await t.js('V.get(activeTab().id).wcId');
  const { webContents } = require('electron');
  // Wait out the previous download burst window without changing the permission policy.
  await t.sleep(10500);
  const normal = webContents.fromId(normalId), own = webContents.fromId(ownId);
  const records = [];
  const listener = (_event, item) => {
    const url = new URL(item.getURL());
    if (url.pathname !== '/slow.bin' || !url.searchParams.has('parallel')) return;
    const record = { file: item.getSavePath(), state: 'pending', source: url.searchParams.get('parallel') };
    records.push(record);
    item.once('done', (_ev, state) => { record.state = state; });
  };
  normal.session.on('will-download', listener); own.session.on('will-download', listener);
  try {
    normal.downloadURL('http://fine.site/slow.bin?parallel=normal');
    own.downloadURL('http://fine.site/slow.bin?parallel=own');
    const deadline = Date.now() + 12000;
    let complete = [];
    do {
      complete = fs.readdirSync(dir).filter(f => /^slow(?: \(\d+\))?\.bin$/.test(f) && fs.statSync(path.join(dir, f)).size === 8 * 64 * 1024);
      if (complete.length >= 3 && records.length === 2 && records.every(r => r.state === 'completed')) break;
      await t.sleep(200);
    } while (Date.now() < deadline);
    t.check('parallel downloads in separate Spaces use distinct paths and both finish', records.length === 2 && new Set(records.map(r => r.source)).size === 2 && records.every(r => r.file && r.state === 'completed' && complete.includes(path.basename(r.file))) && new Set(records.map(r => r.file)).size === 2 && complete.length >= 3, JSON.stringify({ records: records.map(r => ({ ...r, file: path.basename(r.file || '') })), complete }));
  } finally { normal.session.removeListener('will-download', listener); own.session.removeListener('will-download', listener); }
  // opening a program asks first; Cancel opens nothing
  const exe = path.join(dir, 'e2e-setup.exe'); fs.writeFileSync(exe, 'MZ');
  const asked = [], opened = [];
  const origBox = dialog.showMessageBox, origOpen = shell.openPath;
  dialog.showMessageBox = async (_w, o) => { asked.push(o.message); return { response: 0 }; };
  shell.openPath = async (p) => { opened.push(p); return ''; };
  try {
    const r = await ui.executeJavaScript(`oto.dlOpen(${JSON.stringify(exe)})`);
    t.check('opening a program from Oto asks first', asked.length === 1 && /can run programs/.test(asked[0]), asked.join(' | '));
    t.check('Cancel opens nothing', r === 'cancelled' && opened.length === 0, `${r} / opened ${opened.length}`);
  } finally { dialog.showMessageBox = origBox; shell.openPath = origOpen; try { fs.unlinkSync(exe); } catch {} }
};
