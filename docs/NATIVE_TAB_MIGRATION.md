# Foundation: native tab migration

## Verified evidence
PR CI run 49664213420 (0cfd8053): native WebContentsView control passed all six checks on Windows and Linux, including the actual cross-origin challenge/reply, same-session popup, cross-origin DOM access denial, no privileged page APIs, and explicit noopener. The production webview handshake still fails (window.opener is null, neither side receives messages). Windows 457/458 and Linux 455/456 overall. Another Windows run on 32d26361 had additional fingerprint inconsistencies; those need independent investigation. The evidence supports a native view migration, not a confirmed production fix.

Electron recommends alternatives to webview: https://www.electronjs.org/docs/latest/api/webview-tag. A historical upstream issue also describes opener loss: https://github.com/electron/electron/issues/18032 (not proof that the old bug is identical).

## Migration milestone 1
The experimental main-process native-tab host owns native page views per window, accepts only caller-selected sessions, fixes security preferences, defaults to denying popups and requires explicit page-policy setup before returning a guest. It supports switching, two nonoverlapping views and explicit teardown, including on host close. The real local native-popup test now uses it. No renderer IPC or production page creation is routed through it yet. The known production regression remains a failing release gate.

## Remaining integration
1. Introduce a narrowly scoped, owner-bound tab command/event protocol in preload and main IPC; do not expose arbitrary WebContents IDs or generic privileged JS execution. Keep web and extension origins denied.
2. Port navigation, reload/history, zoom, focus, bounds, split-view, overlay stacking, fullscreen, media and crash recovery behind the existing Oto renderer contract.
3. Use trusted profile/Space ownership to resolve session; wire actual Shield, worker/page protections, HTTPS fallback, permissions, downloads, extensions, password helper, private-window cleanup and dangerous-site handling before loading any remote page.
4. Test native normal and isolated tabs with the same production cross-origin fixture; assert sandbox and origin isolation, noopener and COOP, no privileged bridge, partition identity, extension boundaries and destruction. Preserve legacy tests until actual production routing is native.
5. Test the Oto UI on Windows and Linux, including GPU rendering and focus/overlays. Do not remove the old engine until parity is established. Use a separate development branch, not main or an automatic release.

This is not a new release, and the old engine is unchanged. The architecture choice is provisional until the security and UX parity gates pass.

## CI correction
Run 49668586230 rejected the native host's explicit `nodeIntegrationInSubFrames: true` preference. The experimental host now keeps it false and tests that explicitly; no existing security assertion is relaxed. Full frame-level Shield/preload parity must be independently designed and tested before production integration. This does not resolve the legacy webview popup release gate.
