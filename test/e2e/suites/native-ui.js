'use strict';
// Exercise a real Oto tab opened by the existing UI, with experimental native
// routing selected before boot. The legacy recovery suite remains unchanged.
module.exports = async t => {
  const { BrowserWindow, webContents } = require('electron');
  const wait = async (fn, ms = 15000) => {
    const until = Date.now() + ms;
    do { try { const r = await fn(); if (r) return r; } catch {} await t.sleep(200); } while (Date.now() < until);
    return null;
  };
  const OPEN = 'http://fine.site/recovery-auth-opener', CHILD = 'http://login.site/recovery-auth-popup';
  await t.js("(setPref('httpsUpgrade', false), 1)");
  await t.sleep(300);
  await t.open(OPEN);
  const id = await wait(() => t.js("(() => { const v = V.get(activeTab().id); return v && v.ready && !v.loading && v.wv.isNativeTab && v.wcId; })()"));
  const wc = id && webContents.fromId(id);
  t.check('opening a normal Oto tab selects a real native guest', !!wc && wc.getType() !== 'webview' && wc.getURL() === OPEN);
  if (!wc) return;
  t.check('native Oto tab keeps the UI address synchronized', await t.js('activeTab().url') === OPEN);
  const before = new Set(BrowserWindow.getAllWindows().map(w => w.id));
  const created = () => BrowserWindow.getAllWindows().filter(w => !before.has(w.id));
  try {
    await wc.executeJavaScript("document.getElementById('sign-in').click(); 1", true);
    const popup = await wait(() => created().find(w => w.webContents.getURL() === CHILD));
    t.check('real native Oto tab opens same-session sign-in popup', !!popup && popup.webContents.session === wc.session);
    if (!popup) return;
    const ready = await wait(() => popup.webContents.executeJavaScript('!!window.authProbe?.ready'));
    if (ready) await wc.executeJavaScript('window.sendAuthChallenge()');
    const received = ready && await wait(() => wc.executeJavaScript('!!window.authProbe.result'));
    const a = await wc.executeJavaScript('window.authProbe'), b = await popup.webContents.executeJavaScript('window.authProbe');
    t.check('normal Oto tab using native routing preserves the full sign-in reply', !!(received && a.opened && a.sourceMatches && a.origin === 'http://login.site' && b.opener && b.sourceMatches && b.origin === 'http://fine.site' && b.replied), JSON.stringify({ opener: a, popup: b }));
    t.check('native Oto tab and popup have no privileged page APIs', await wc.executeJavaScript("typeof window.oto === 'undefined' && typeof require === 'undefined'") && await popup.webContents.executeJavaScript("typeof window.oto === 'undefined' && typeof require === 'undefined'"));
  } finally { for (const w of created()) if (!w.isDestroyed()) w.destroy(); }
  await t.js("(loadIn(activeTab(), 'http://fine.site/?native-ui=next'), 1)");
  const next = await wait(() => wc.getURL() === 'http://fine.site/?native-ui=next' && !wc.isLoading());
  t.check('Oto address navigation reuses the native guest', !!next);
  await t.js("(CMDS.back(), 1)");
  const back = await wait(() => wc.getURL() === OPEN && !wc.isLoading());
  t.check('Oto back command navigates native history', !!back);
  const visible = await wait(() => t.js("NT.last !== '' && NT.last !== '[]'"));
  t.check('native tab layout reaches the window', !!visible);
  await t.js("(openSettings(), 1)");
  t.check('native view is hidden for HTML settings overlay', !!await wait(() => t.js("NT.last === '[]'")));
  await t.js("($('#settingsClose').click(), 1)");
  t.check('native view returns after the overlay closes', !!await wait(() => t.js("NT.last !== '' && NT.last !== '[]'")));
  await t.js("(closeTab(activeTab().id), 1)");
  t.check('closing actual Oto tab destroys its native guest', !!await wait(() => wc.isDestroyed()));
};
