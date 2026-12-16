'use strict';
// A separate, sandboxed WebContentsView prototype to isolate the missing
// native opener relationship. This is not a production tab migration.
const { BaseWindow, WebContentsView, session } = require('electron');
module.exports = async (t) => {
  const wait = async (fn, ms = 10000) => {
    const until = Date.now() + ms;
    do { try { const result = await fn(); if (result) return result; } catch {} await t.sleep(200); } while (Date.now() < until);
    return null;
  };
  const OPEN = 'http://fine.site/recovery-auth-opener';
  const CHILD = 'http://login.site/recovery-auth-popup';
  const ses = session.fromPartition('e2e-popup-native');
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  const prefs = { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false };
  const host = new BaseWindow({ width: 800, height: 600, show: true, title: 'Local popup architecture test' });
  const children = new Set();
  const guard = (contents, url) => {
    const deny = (e, target) => { if (target !== url) e.preventDefault(); };
    contents.on('will-navigate', deny);
    contents.on('will-redirect', deny);
  };
  const manager = require('../../../main/native-tab-host.js').createNativeTabHost({
    host, WebContentsView,
    prepare(wc) {
      guard(wc, OPEN);
      wc.setWindowOpenHandler(({ url, disposition }) => url === CHILD && disposition === 'new-window'
        ? { action: 'allow', overrideBrowserWindowOptions: { width: 560, height: 720, webPreferences: prefs } }
        : { action: 'deny' });
      wc.on('did-create-window', child => {
        children.add(child);
        guard(child.webContents, CHILD);
        child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      });
      return true;
    },
  });
  const wc = manager.create('auth', ses);
  const { width, height } = host.getContentBounds();
  manager.show([{ id: 'auth', bounds: { x: 0, y: 0, width, height } }]);
  const findChild = () => [...children].find(w => !w.isDestroyed() && w.webContents.getURL() === CHILD);
  const closeChildren = () => { for (const w of children) if (!w.isDestroyed()) w.destroy(); children.clear(); };
  try {
    await wc.loadURL(OPEN);
    const ready = await wait(() => wc.executeJavaScript('!!window.authProbe'));
    t.check('native view loads the same local authentication fixture', !!ready);
    if (!ready) return;
    await wc.executeJavaScript("document.getElementById('sign-in').click(); 1", true);
    const popup = await wait(findChild);
    t.check('native view popup opens in its own initiating session', !!popup && popup.webContents.session === ses);
    if (!popup) return;
    const receiver = await wait(() => popup.webContents.executeJavaScript('!!(window.authProbe && window.authProbe.ready)'));
    if (receiver) await wc.executeJavaScript('window.sendAuthChallenge()');
    const received = receiver && await wait(() => wc.executeJavaScript('!!window.authProbe.result'));
    const a = await wc.executeJavaScript('window.authProbe'), b = await popup.webContents.executeJavaScript('window.authProbe');
    t.check('native view preserves browser-managed cross-origin opener messaging', !!(received && a.opened && a.sourceMatches && a.origin === 'http://login.site' && b.opener && b.sourceMatches && b.origin === 'http://fine.site' && b.replied), JSON.stringify({ opener: a, popup: b }));
    const inaccessible = await popup.webContents.executeJavaScript("(() => { if (!window.opener) return false; try { void window.opener.document; return false; } catch(e) { return e.name === 'SecurityError'; } })()");
    t.check('native cross-origin opener cannot read the other origin DOM', inaccessible === true);
    const noNode = await popup.webContents.executeJavaScript("typeof require === 'undefined' && typeof process === 'undefined' && typeof window.oto === 'undefined'");
    t.check('native popup has no Node or Oto bridge', noNode === true);
    closeChildren();
    await wc.executeJavaScript("window.open('http://login.site/recovery-auth-popup','_blank','popup,noopener,width=560,height=720'); 1", true);
    const isolated = await wait(findChild);
    const noOpener = isolated && await isolated.webContents.executeJavaScript('window.opener === null');
    t.check('native view honors explicit noopener isolation', noOpener === true);
  } finally {
    closeChildren();
    manager.dispose();
    if (!host.isDestroyed()) host.destroy();
  }
};
