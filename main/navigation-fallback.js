'use strict';
// HTTPS fallback is already authorized by Shield's failed-upgrade policy.
// Keep the original URL, and never retry an unrelated or superseded navigation.
function popupTarget(url, failedURL) {
  if (typeof url !== 'string' || typeof failedURL !== 'string' || url.length > 8192 || failedURL.length > 8192) return null;
  try {
    const target = new URL(url), failed = new URL(failedURL);
    if (target.protocol !== 'http:' || failed.protocol !== 'https:' || target.username || target.password || failed.username || failed.password) return null;
    const upgraded = new URL(target.href);
    upgraded.protocol = 'https:';
    // Network request URLs need not include the document fragment.
    upgraded.hash = ''; failed.hash = '';
    if (upgraded.href !== failed.href) return null;
    return target.href;
  } catch { return null; }
}
function scheduleFallback(wc, url, stillCurrent, schedule = setImmediate, popupFailure = null) {
  const target = popupFailure === null ? url : popupTarget(url, popupFailure);
  if (!target) return;
  const alive = () => !wc.isDestroyed() && stillCurrent();
  const load = () => {
    try { if (alive()) Promise.resolve(wc.loadURL(target)).catch(() => {}); } catch {}
  };
  const retryPopup = async () => {
    try {
      if (!alive()) return;
      // Electron defers evaluation while loading. Wait outside the evaluation,
      // and recheck the navigation epoch before sending the fixed operation.
      if (wc.isLoadingMainFrame()) {
        wc.once('did-stop-loading', () => schedule(() => { retryPopup().catch(() => {}); }));
        return;
      }
      const current = wc.getURL() || 'about:blank';
      const failedURL = new URL(popupFailure).href;
      // Navigation only, in a dedicated isolated world, without a user gesture.
      // No page-supplied code, no IPC entry point, no changes to TLS or COOP.
      await wc.executeJavaScriptInIsolatedWorld(1078, [{ code: `(() => { if (![${JSON.stringify(current)}, ${JSON.stringify(failedURL)}, "chrome-error://chromewebdata/"].includes(location.href)) return false; location.replace(${JSON.stringify(target)}); return true; })()` }]);
      // A false guard result means the document changed; do not retry it.
    } catch {
      // If the isolated operation is unavailable, preserve the old fallback.
      // Do not race a navigation the operation (or the user) already started.
      try { if (alive() && !wc.isLoadingMainFrame()) load(); } catch {}
    }
  };
  schedule(() => {
    if (popupFailure === null) load();
    else retryPopup().catch(() => {});
  });
}
module.exports = { scheduleFallback, popupTarget };
