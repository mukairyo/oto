'use strict';
// HTTPS fallback is already authorized by Shield's failed-upgrade policy.
// A superseding navigation or a closed guest must not be interrupted by it.
// Electron reports navigation failures via did-fail-load; loadURL also rejects
// asynchronously (including ERR_ABORTED), so handle that promise explicitly.
function scheduleFallback(wc, url, stillCurrent, schedule = setImmediate) {
  schedule(() => {
    try {
      if (wc.isDestroyed() || !stillCurrent()) return;
      Promise.resolve(wc.loadURL(url)).catch(() => {});
    } catch {}
  });
}
module.exports = { scheduleFallback };
