'use strict';
// Use Oto's real renderer preload -> IPC guard -> native tab backend. This is
// the production command path, not a bypass around the gatekeeper.
module.exports = async (t) => {
  const { app, webContents } = require('electron');
  const cmd = value => t.js('oto.nativeTab(' + JSON.stringify(value) + ')');
  const denied = async value => { try { await cmd(value); return false; } catch { return true; } };
  const id = 'bridge-test';
  t.check('native command backend is disabled by default', await denied({ op: 'create', id, partition: 'persist:oto' }));
  app.commandLine.appendSwitch('oto-native-tabs');
  t.check('native command backend rejects an unowned session', await denied({ op: 'create', id, partition: 'avocado' }));
  t.check('native command backend rejects executable URLs and arbitrary evaluation', await denied({ op: 'navigate', id, url: 'javascript:1' }) && await denied({ op: 'executeJavaScript', id, code: '1' }));
  const created = await cmd({ op: 'create', id, partition: 'persist:oto' });
  try {
    t.check('trusted Oto UI creates a native tab through the real IPC guard', !!created && Number.isInteger(created.wcId) && created.id === id);
    const wc = webContents.fromId(created.wcId);
    await t.js("window.__nativeEvents = []; oto.on('native-tab-state', e => window.__nativeEvents.push(e)); 1");
    await t.js("(setPref('httpsUpgrade', false), 1)");
    await t.sleep(300);
    await cmd({ op: 'navigate', id, url: 'http://fine.site/?native-bridge=1' });
    const deadline = Date.now() + 15000;
    let state;
    do {
      state = await cmd({ op: 'state', id });
      if (state.url === 'http://fine.site/?native-bridge=1' && !state.loading) break;
      await t.sleep(200);
    } while (Date.now() < deadline);
    t.check('native navigation command reaches the actual page', state.url === 'http://fine.site/?native-bridge=1' && !state.loading, JSON.stringify(state));
    t.check('native page cannot see privileged Oto APIs', await wc.executeJavaScript("typeof window.oto === 'undefined' && typeof require === 'undefined' && typeof process === 'undefined'"));
    const events = await t.js("window.__nativeEvents.some(e => e.event === 'did-navigate' && e.state && e.state.id === 'bridge-test')");
    t.check('real Chromium navigation events arrive at the owning UI', events === true);
    const muted = await cmd({ op: 'mute', id, value: true });
    const zoomed = await cmd({ op: 'zoom', id, value: 1.25 });
    t.check('native tab mute and zoom use real WebContents commands', muted.muted && zoomed.zoom === 1.25);
    t.check('native command rejects an unknown tab ID', await denied({ op: 'state', id: 'not-owned' }));
    t.check('native backend closes the tab through Oto IPC', await cmd({ op: 'close', id }) === true);
    t.check('closed native tab cannot be addressed again', await denied({ op: 'state', id }));
  } finally { try { await cmd({ op: 'close', id }); } catch {} }
};
