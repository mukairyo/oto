'use strict';
// One audited navigation-only exception. The original password exception
// stays in lint.js. Any variation or extra isolated-world call is rejected.
const NAVIGATION_LINE = "await wc.executeJavaScriptInIsolatedWorld(1078, [{ code: `(() => { if (![${JSON.stringify(current)}, ${JSON.stringify(failedURL)}, \"chrome-error://chromewebdata/\"].includes(location.href)) return false; location.replace(${JSON.stringify(target)}); return true; })()` }]);";
function isNavigationException(file, line) {
  return typeof file === 'string' && file.replace(/\\/g, '/') === 'main/navigation-fallback.js' &&
    typeof line === 'string' && line.trim() === NAVIGATION_LINE;
}
module.exports = { isNavigationException };
