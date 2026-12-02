'use strict';
// The sidebar's modes: in the icon strip everything fits inside the strip, also after Ctrl+B hides and shows it again.
module.exports = async (t) => {
  await t.open('http://fine.site/');
  await t.sleep(800);
  const look = () => t.js(`JSON.stringify((() => {
    const sb = document.querySelector('#sidebar').getBoundingClientRect(), ess = document.querySelector('.essentials');
    const tiles = [...ess.querySelectorAll('.ess')].map((e) => e.getBoundingClientRect());
    const col = document.querySelector('#column').getBoundingClientRect();
    return { mode: sidebarMode(), sbRight: Math.round(sb.right), colLeft: Math.round(col.left),
      tilesInside: tiles.length > 0 && tiles.every((r) => r.right <= sb.right + 0.5 && r.left >= sb.left - 0.5),
      heading: getComputedStyle(ess, '::before').display, skin: document.body.classList.contains('skin-rt') };
  })())`);
  await t.js('setSidebarMode("expanded"), 1'); await t.sleep(700);
  await t.js('toggleCollapsed(), 1'); await t.sleep(900);
  let a = JSON.parse(await look());
  t.check('icon strip: every essential fits inside the strip', a.mode === 'collapsed' && a.tilesInside, JSON.stringify(a));
  t.check('icon strip: the section heading is hidden (no room for it)', !a.skin || a.heading === 'none', JSON.stringify(a));
  t.check('icon strip: the page starts where the strip ends', a.colLeft >= a.sbRight - 1, JSON.stringify(a));
  await t.js('toggleCompact(), 1'); await t.sleep(900);
  t.check('Ctrl+B hides the sidebar', JSON.parse(await look()).mode === 'hidden');
  await t.js('toggleCompact(), 1'); await t.sleep(1100);
  a = JSON.parse(await look());
  t.check('Ctrl+B again brings the icon strip back with everything inside it', a.mode === 'collapsed' && a.tilesInside && (!a.skin || a.heading === 'none') && a.colLeft >= a.sbRight - 1, JSON.stringify(a));
  await t.js('setSidebarMode("expanded"), 1'); await t.sleep(900);
  a = JSON.parse(await look());
  t.check('expanded again: the heading is back', a.mode === 'expanded' && (!a.skin || a.heading === 'block') && a.tilesInside, JSON.stringify(a));
  // (1.9.8) slid out of sight, the top bar and the sidebar's head aren't window-drag areas over the page any more
  a = JSON.parse(await t.js(`(() => { const b = document.body, had = [...b.classList]; const reg = (e) => getComputedStyle(e).getPropertyValue('-webkit-app-region') || getComputedStyle(e).webkitAppRegion;
    b.classList.add('autohide-top'); b.classList.remove('peek-top'); const hidden = reg(document.getElementById('topstrip'));
    b.classList.add('peek-top'); const shown = reg(document.getElementById('topstrip'));
    b.className = had.join(' '); return JSON.stringify({ hidden, shown }); })()`));
  t.check('the top bar, slid away, is no longer an invisible drag strip over the top of the page (shown, it still drags the window)', a.hidden === 'no-drag' && a.shown === 'drag', JSON.stringify(a));
  // (1.9.8) Ctrl+Shift+W closes the window (Linux has no close button of Oto's own)
  {
    const { BrowserWindow } = require('electron');
    await t.js('(oto.openAvocado(), 1)'); await t.sleep(4000);
    const avo = BrowserWindow.getAllWindows().find((w) => /avocado=1/.test(w.webContents.getURL()));
    if (avo) { avo.focus(); avo.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'W', modifiers: ['control', 'shift'] }); avo.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'W', modifiers: ['control', 'shift'] }); await t.sleep(1500); }
    t.check('Ctrl+Shift+W closes the window it was pressed in', !!avo && avo.isDestroyed(), avo ? `destroyed: ${avo.isDestroyed()}` : 'no window');
  }
  // (1.9.8) a tab drag that never got its "dragend" (dropping a tab on the page to split re-draws the sidebar; on Linux
  // its dragend then didn't come) no longer leaves the pages deaf to clicks: the mouse moving again ends it
  await t.open('http://fine.site/', 1200); await t.open('http://nav.site/', 1200);
  await t.js("(() => { const other = S.tabs.find((x) => /fine\\.site/.test(x.url)); dragId = other.id; document.body.classList.add('dragging'); startSplit(other.id); render(); return 1; })()"); await t.sleep(400);
  const stuck = await t.js("getComputedStyle(document.querySelector('#views webview.split-l, #views webview.split-r')).pointerEvents");
  t.ui.sendInputEvent({ type: 'mouseMove', x: 700, y: 400 }); await t.sleep(300);
  a = JSON.parse(await t.js("JSON.stringify({ dragging: document.body.classList.contains('dragging'), drag: dragId, pe: [...document.querySelectorAll('#views webview.split-l, #views webview.split-r')].map((w) => getComputedStyle(w).pointerEvents) })"));
  t.check('after splitting by dragging a tab onto the page, both sides take clicks again even if the drag never reported its end', stuck === 'none' && !a.dragging && a.drag === null && a.pe.length === 2 && a.pe.every((x) => x === 'auto'), JSON.stringify({ stuck, a }));
  await t.js('(endSplit(), 1)');

  // (1.9.20) narrow sidebar: the footer is one centred column; the footer buttons used to be squeezed into a 4 px sliver
  // beside the downloads button (a stray line and dots at the edge)
  const foot = JSON.parse(await t.js(`(S.settings.collapsed = true, S.settings.compact = false, applyLayout(), dlBtn.recentAt = Date.now(), renderDlButton(),
    JSON.stringify({ rail: document.getElementById('sidebar').getBoundingClientRect().width, dl: document.getElementById('btnDownloads').getBoundingClientRect().toJSON(), fb: [...document.querySelectorAll('#v1Foot .v1-fb')].map((b) => b.getBoundingClientRect().toJSON()) }))`));
  const mid = (r) => r.left + r.width / 2;
  t.check('narrow sidebar: downloads and footer buttons stack in one centred column, none squeezed', foot.fb.length > 0 && foot.fb.every((r) => r.width >= 24 && Math.abs(mid(r) - foot.rail / 2) <= 3) && Math.abs(mid(foot.dl) - foot.rail / 2) <= 3, JSON.stringify(foot));
  await t.js('(S.settings.collapsed = false, applyLayout(), 1)');

  // (1.9.20) Windows: round Mac-style window buttons in the top-left corner (Settings → Appearance → Window buttons)
  const dots = async () => JSON.parse(await t.js(`JSON.stringify((() => { const g = document.getElementById('winDots'); return { n: g ? g.querySelectorAll('.wd').length : 0, host: g ? g.parentNode.id : null, x: g ? Math.round(g.getBoundingClientRect().left) : null, sq: getComputedStyle(document.getElementById('winctl')).display }; })())`));
  await t.js("(document.body.classList.remove('os-linux'), S.settings.winButtons = undefined, applyLayout(), 1)");
  const dExp = await dots();
  await t.js('(S.settings.compact = true, applyLayout(), 1)'); await t.sleep(800); const dHid = await dots();
  await t.js("(S.settings.compact = false, S.settings.winButtons = 'mac-right', applyLayout(), 1)"); await t.sleep(800); const dRight = await dots();
  const winW = await t.js('innerWidth');
  await t.js("(S.settings.compact = false, S.settings.winButtons = 'windows', applyLayout(), 1)"); const dWin = await dots();
  await t.js("(document.body.classList.add('os-linux'), S.settings.winButtons = undefined, applyLayout(), 1)"); const dLin = await dots();
  t.check('Windows: three round window buttons top-left (sidebar head, or the top bar with the sidebar hidden) or top-right; Windows style brings the square ones back; none on Linux',
    dExp.n === 3 && dExp.host === 'sbHead' && dExp.x < 20 && dExp.sq === 'none' && dHid.n === 3 && dHid.host === 'topstrip' && dHid.x < 20 && dRight.n === 3 && dRight.host === 'topstrip' && dRight.x > winW - 120 && dRight.sq === 'none' && dWin.n === 0 && dWin.sq !== 'none' && dLin.n === 0, JSON.stringify({ dExp, dHid, dRight, winW, dWin, dLin }));

  // (1.9.20) no space colours in Oto's looks: Edit space has the name and icon only, no colour dot in the space header
  const ed = JSON.parse(await t.js(`(openWsDialog(currentWs()), JSON.stringify({ colours: !$('#wsPicker').closest('.field').hidden, wheel: !!document.querySelector('#wsPicker *'), name: !$('#wsNameInput').closest('.field').hidden, dot: getComputedStyle($('#wsDot')).display }))`));
  await t.js("($('#wsCancel').click(), 1)");
  t.check('Edit space has no colours section (name and icon only), and no colour dot in the space header', !ed.colours && !ed.wheel && ed.name && ed.dot === 'none', JSON.stringify(ed));
  // (1.9.20) the site permission bar can sit over the top bar (which drags the window): its buttons must not drag
  const pr = await t.js("(() => { const b = document.getElementById('permAllow'); return getComputedStyle(b).webkitAppRegion + ',' + getComputedStyle(document.getElementById('permBar')).webkitAppRegion; })()");
  t.check('the site permission bar and its Allow / Block buttons are clickable over the top bar (no window drag)', pr === 'no-drag,no-drag', pr);
};
