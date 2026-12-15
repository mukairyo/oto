'use strict';
// Experimental main-process ownership of native page views. No renderer IPC,
// profile selection or arbitrary page preferences are exposed by this module.
// The caller must provide an already prepared browsing Session and install
// the complete page policy synchronously before any navigation is possible.
function createNativeTabHost({ host, WebContentsView, prepare }) {
  if (!host || typeof WebContentsView !== 'function' || typeof prepare !== 'function') throw new TypeError('native host requires a page policy');
  const tabs = new Map(), visible = new Set();
  let disposed = false;
  function detach(id) {
    if (!visible.delete(id)) return;
    const entry = tabs.get(id);
    if (entry && !host.isDestroyed()) host.contentView.removeChildView(entry.view);
  }
  function forget(id, entry) {
    if (tabs.get(id) !== entry) return;
    try { detach(id); } finally { tabs.delete(id); }
  }
  function create(id, ses) {
    if (disposed || host.isDestroyed()) throw new Error('native host closed');
    if (typeof id !== 'string' || !id || tabs.has(id) || !ses) throw new Error('invalid or duplicate native tab');
    const view = new WebContentsView({ webPreferences: {
      session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false,
      webviewTag: false, nodeIntegrationInSubFrames: false,
    } });
    const wc = view.webContents, entry = { view, wc };
    try {
      if (wc.session !== ses) throw new Error('native tab session mismatch');
      // Block all new windows until the caller explicitly installs its policy.
      wc.setWindowOpenHandler(() => ({ action: 'deny' }));
      const result = prepare(wc, { id, session: ses });
      if (result !== true) throw new Error('native tab policy not installed');
      tabs.set(id, entry);
      wc.once('destroyed', () => forget(id, entry));
      return wc;
    } catch (error) {
      if (!wc.isDestroyed()) wc.close();
      throw error;
    }
  }
  function show(layout) {
    if (disposed || host.isDestroyed()) throw new Error('native host closed');
    if (!Array.isArray(layout) || layout.length > 2) throw new Error('invalid native tab layout');
    const size = host.getContentBounds(), next = new Map();
    for (const { id, bounds } of layout) {
      const entry = tabs.get(id);
      if (!entry || entry.wc.isDestroyed() || next.has(id) || !bounds) throw new Error('invalid native tab');
      const { x, y, width, height } = bounds;
      if (![x, y, width, height].every(Number.isSafeInteger) || x < 0 || y < 0 || width < 1 || height < 1 || x + width > size.width || y + height > size.height) throw new Error('invalid native bounds');
      const rect = { x, y, width, height };
      for (const other of next.values()) if (x < other.x + other.width && x + width > other.x && y < other.y + other.height && y + height > other.y) throw new Error('overlapping native tabs');
      next.set(id, rect);
    }
    try {
      for (const id of [...visible]) if (!next.has(id)) detach(id);
      for (const [id, bounds] of next) {
        const { view } = tabs.get(id);
        view.setBounds(bounds);
        if (!visible.has(id)) { host.contentView.addChildView(view); visible.add(id); }
      }
    } catch (error) {
      for (const id of [...visible]) { try { detach(id); } catch {} }
      throw error;
    }
  }
  function close(id) {
    const entry = tabs.get(id);
    if (!entry) return false;
    try { forget(id, entry); }
    finally { if (!entry.wc.isDestroyed()) entry.wc.close(); }
    return true;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    host.removeListener('closed', dispose);
    for (const id of [...tabs.keys()]) { try { close(id); } catch {} }
  }
  host.once('closed', dispose);
  return { create, show, close, dispose, get: id => tabs.get(id)?.wc || null };
}
module.exports = { createNativeTabHost };
