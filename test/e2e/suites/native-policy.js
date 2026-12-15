'use strict';
// Exercise the native view with Oto's real page guard and normal Space session.
// No renderer RPC or test-only security bypass; production tabs still use webview.
// run.js imports suites in plain Node to read their seed metadata.
// Load Electron only when the suite runs inside the real Electron harness.
module.exports = async (t) => {
  const { BrowserWindow, session } = require('electron');
  const { createNativeBrowsingHost } = t.main;
  const wait = async (fn, ms = 10000) => {
    const until = Date.now() + ms;
    do { try { const result = await fn(); if (result) return result; } catch {} await t.sleep(200); } while (Date.now() < until);
    return null;
  };
  const OPEN = 'http://fine.site/recovery-auth-opener', CHILD = 'http://login.site/recovery-auth-popup';
  const manager = createNativeBrowsingHost(t.win);
  const before = new Set(BrowserWindow.getAllWindows().map(w => w.id));
  const created = () => BrowserWindow.getAllWindows().filter(w => !before.has(w.id));
  try {
    let refused = false;
    try { manager.create('wrong', 'avocado'); } catch { refused = true; }
    t.check('native normal host refuses the private partition', refused);
    const wc = manager.create('native-policy', 'persist:oto');
    const { width, height } = t.win.getContentBounds();
    manager.show([{ id: 'native-policy', bounds: { x: 0, y: 0, width, height } }]);
    await wc.loadURL(OPEN);
    const ready = await wait(() => wc.executeJavaScript('!!window.authProbe'));
    t.check('native tab uses the real normal browsing session', !!ready && wc.session === session.fromPartition('persist:oto'));
    t.check('native tab has no privileged JavaScript API', await wc.executeJavaScript("typeof require === 'undefined' && typeof process === 'undefined' && typeof window.oto === 'undefined'"));
    if (!ready) return;
    await wc.executeJavaScript("document.getElementById('sign-in').click(); 1", true);
    const popup = await wait(() => created().find(w => w.webContents.getURL() === CHILD));
    t.check('real Oto popup guard preserves the native tab session', !!popup && popup.webContents.session === wc.session);
    if (!popup) return;
    const receiver = await wait(() => popup.webContents.executeJavaScript('!!(window.authProbe && window.authProbe.ready)'));
    if (receiver) await wc.executeJavaScript('window.sendAuthChallenge()');
    const received = receiver && await wait(() => wc.executeJavaScript('!!window.authProbe.result'));
    const a = await wc.executeJavaScript('window.authProbe'), b = await popup.webContents.executeJavaScript('window.authProbe');
    t.check('native tab with actual Oto policy preserves authenticated-origin popup messaging', !!(received && a.opened && a.sourceMatches && a.origin === 'http://login.site' && b.opener && b.sourceMatches && b.origin === 'http://fine.site' && b.replied), JSON.stringify({ opener: a, popup: b }));
    t.check('actual Oto native popup cannot access cross-origin DOM or privileged APIs', await popup.webContents.executeJavaScript("(() => { if (!window.opener || typeof require !== 'undefined' || typeof process !== 'undefined' || typeof window.oto !== 'undefined') return false; try { void window.opener.document; return false; } catch(e) { return e.name === 'SecurityError'; } })()"));
    const count = created().length;
    await wc.executeJavaScript("window.open('file:///etc/hostname','_blank','popup'); window.open('data:text/html,blocked','_blank','popup'); 1", true);
    await t.sleep(700);
    t.check('actual Oto native policy denies local-file and data popups', created().length === count);
  } finally {
    for (const w of created()) if (!w.isDestroyed()) w.destroy();
    manager.dispose();
  }
};
