'use strict';
// Deliberately crash a disposable guest in its own session, never the main
// browser process or a user's profile. Validate recovery with actual Chromium.
const { webContents, BrowserWindow } = require('electron');
module.exports = async (t) => {
  const wait = async (fn, ms = 10000) => {
    const until = Date.now() + ms;
    do { try { const result = await fn(); if (result) return result; } catch {} await t.sleep(200); } while (Date.now() < until);
    return null;
  };
  const id = () => t.js('V.get(activeTab().id).wcId');
  await t.open('http://fine.site/?recovery=normal');
  const normal = webContents.fromId(await id());
  await normal.executeJavaScript("document.cookie = 'recovery=normal; path=/'; 1");
  await t.js("(() => { S.workspaces.push({ id: 'recovery-own', name: 'Recovery test', emoji: '', image: '', color: '#888888', colors: ['#888888'], intensity: .8, grain: .1, v1Own: true }); save(); switchWorkspace('recovery-own'); return 1; })()");
  await t.open('http://fine.site/?recovery=own');
  const old = webContents.fromId(await id()), oldId = old.id;
  const tabId = await t.js('activeTab().id');
  await old.executeJavaScript("document.cookie = 'recovery=own; path=/'; localStorage.setItem('recovery', 'own'); 1");
  // Use real page scripts for the auth handshake rather than a message sent
  // from a privileged test evaluation. Keep origin and source checks strict.
  const before = new Set(BrowserWindow.getAllWindows().map(w => w.id));
  const tlsTries = () => new Promise((resolve, reject) => {
    require('node:http').get('http://127.0.0.1:' + t.ports.http + '/__tls-tries', res => {
      let data = ''; res.on('data', chunk => { data += chunk; }); res.on('end', () => resolve(Number(data))); res.on('error', reject);
    }).on('error', reject);
  });
  await t.js("(setPref('httpsUpgrade', true), 1)");
  await t.sleep(300);
  await old.loadURL('http://fine.site/recovery-auth-opener');
  const openerReady = await wait(() => old.executeJavaScript("!!window.authProbe"));
  t.check('local authentication opener fixture is ready', !!openerReady);
  const tlsBefore = await tlsTries();
  if (openerReady) await old.executeJavaScript("document.getElementById('sign-in').click(); 1", true);
  const popup = await wait(() => BrowserWindow.getAllWindows().find(w => !before.has(w.id) && w.webContents.getURL() === 'http://login.site/recovery-auth-popup'));
  t.check('cross-origin sign-in style popup opens in the initiating session', !!popup && popup.webContents.session === old.session);
  const tlsAfter = await tlsTries();
  t.check('legacy sign-in popup actually attempted HTTPS before falling back', tlsAfter > tlsBefore, JSON.stringify({ tlsBefore, tlsAfter }));
  if (popup) {
    try {
      const ready = await wait(() => popup.webContents.executeJavaScript("!!(window.authProbe && window.authProbe.ready)"));
      if (ready) await old.executeJavaScript("window.sendAuthChallenge()");
      const received = await wait(() => old.executeJavaScript("!!window.authProbe.result"));
      const a = await old.executeJavaScript("window.authProbe");
      const b = await popup.webContents.executeJavaScript("window.authProbe");
      t.check('sign-in style popup retains opener and can return a cross-origin message', !!(ready && received && a.opened && a.sourceMatches && a.origin === 'http://login.site' && b.opener && b.sourceMatches && b.origin === 'http://fine.site' && b.replied), JSON.stringify({ opener: a, popup: b }));
    } finally { if (!popup.isDestroyed()) popup.destroy(); }
  }
  await old.loadURL('http://fine.site/?recovery=own');
  // Chromium can share renderers. Only force a crash after verifying separate
  // processes, so the control is meaningful and the browser UI is not targeted.
  const separate = old.getOSProcessId() > 0 && normal.getOSProcessId() > 0 && old.getOSProcessId() !== normal.getOSProcessId() && old.getOSProcessId() !== t.ui.getOSProcessId();
  t.check('recovery fixture uses a distinct guest process', separate);
  if (!separate) return;
  const partition = old.session;
  old.forcefullyCrashRenderer();
  const shown = await wait(() => t.js("(() => { const v = V.get(activeTab().id); return !!(v && v.crashed && v.error && v.error.code === 'crash' && !document.getElementById('error').hidden); })()"));
  t.check('a real renderer crash displays a recoverable error in the affected tab', !!shown);
  const other = await normal.executeJavaScript("document.cookie.includes('recovery=normal')").catch(() => false);
  t.check('the other Space stays responsive with its own cookies', other === true);
  if (!shown) return;
  await t.js("($('#errRetry').click(), 1)");
  const freshId = await wait(() => t.js(`(() => { const v = V.get(${JSON.stringify(tabId)}); return v && v.ready && !v.loading && !v.crashed && v.wcId && v.wcId !== ${oldId} ? v.wcId : null; })()`));
  const fresh = freshId && webContents.fromId(freshId);
  t.check('Retry recreates the guest in the same Space and session', !!fresh && fresh.session === partition && fresh.getURL() === 'http://fine.site/?recovery=own');
  if (fresh) {
    const state = await fresh.executeJavaScript("({ cookie: document.cookie, stored: localStorage.getItem('recovery') })");
    t.check('recovery retains its own login storage, not another Space’s', state.cookie.includes('recovery=own') && !state.cookie.includes('recovery=normal') && state.stored === 'own', JSON.stringify(state));
  }
};
