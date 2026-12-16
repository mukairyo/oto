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

## Integration milestone 2 — existing page policy
Run 49669551271: security/unit checks passed; the six native prototype checks passed on both platforms. The legacy webview handshake alone failed (Windows 457/458, Linux 455/456). The subframe preference correction is verified.
Added a main-process-only native browsing host that accepts an actual Oto window and existing permitted session, maps native guests and their popups to that owner, and uses the existing guardWebContent policy rather than the prototype's fixed-URL popup policy. A new real Electron suite exercises this boundary using the normal session, checks rejection of the private partition, native opener messaging, privileged API absence, cross-origin DOM denial and blocked local/data popups.
No new renderer-facing IPC, no switch to native production tabs, and no removal of the failing legacy test. This is a staged integration step; full frame protection, all tab commands and UI layering remain outstanding. Fresh CI must verify this code before further integration.

## Integration test runner failure (49673504761)
Both Windows and Linux exited early in the parent Node runner, before native-policy or later suites ran. The suite imported main.js at module scope while run.js was reading seed metadata. Under Node, require('electron') is a binary path, not Electron's live main-process API; ipcMain was undefined and the gatekeeper threw while reading removeHandler. This was a test harness defect, not evidence of a failed native security policy or a new browser authentication result.

Move Electron imports into the suite body and pass the already-loaded main instance from the actual Electron harness. Preflight suite imports before launching any browser tests; a malformed suite remains a hard failure. Add regression tests for Node-safe loading and use of the correct main instance. All native and legacy authentication/security checks are unchanged. The legacy webview failure remains open and blocks release until production routing is migrated.

## HTTPS fallback in the integrated native host (49675593757)
Both systems now run the complete suite. Windows 458/460 and Linux 456/458 passed. The native-policy suite aborts its first load at main.js:312, the Shield HTTPS-upgrade fallback's scheduled loadURL call. The original WebView opener assertion independently fails; the standalone native prototype still passes all six checks. This evidence does not establish that the integrated host's popup is broken or fixed.

The fallback now handles asynchronous loadURL rejection and refuses to replace a newer navigation or a destroyed guest. The integrated fixture explicitly exercises HTTPS upgrade and waits for the exact expected HTTP page and its actual script, requiring a measured TLS attempt. Only the expected cancellation is tolerated, never an unsuccessful final load. Then it uses the ordinary setting to disable upgrades in the disposable HTTP-only fixture profile for the separate sign-in handshake. No TLS certificate validation, sandbox, popup origin/source checks, or production HTTPS setting is relaxed. Three focused regression tests cover queued fallback behavior. Production tabs remain on WebView and the existing authentication gate still fails until migrated.

## Integration milestone 3 — owner-bound UI commands
Run 49783498159 verified native-policy 8/8 and popup-native 6/6 on both systems, including actual Oto policy, HTTPS fallback and strict origin/source messaging. The only remaining failure in each full run was the legacy WebView opener assertion (Windows 465/466, Linux 463/464).

Added a production-side, explicitly opt-in command boundary (`--oto-native-tabs`) from Oto's existing trusted preload through the IPC gatekeeper to the native host. It handles create, validated HTTP(S) navigation, state, split bounds, history, reload/stop, focus, mute, zoom and close; sends selected Chromium events only to the actual owner. IDs are local to each owner, session choices are validated by the main process, creation is capped, and there is no arbitrary script execution, arbitrary WebContents lookup, or preference override. Normal browsing still does not select this backend. The test exercises the real UI-to-main route; the existing legacy failure is not hidden.

Next integration boundary is a renderer-side adapter with cached synchronous state and overlay-aware layout, followed by page protection, extension, password, media and private-mode parity. Do not enable the native backend for ordinary browsing or merge until those tests pass. No claim that all CI is green.

## Integration milestone 4 — real Oto tab routing (experimental)
Run 49790269284 verified 11/11 native bridge checks on each platform; full runs Windows 476/477 and Linux 474/475, with the original legacy opener failure as the only failed assertion. The prior local mock claim was not a completed Node run; the real CI is the authoritative verification.

Oto's ordinary tab creation now selects a native adapter for normal-session HTTP(S) pages only when started with `--oto-native-tabs`. It reuses existing tab/history/navigation handlers, maps native IDs and events, sends fixed commands, and destroys native guests on close. It conservatively hides native content for overlapping HTML chrome. A dedicated real UI suite starts with the flag and requires the complete popup handshake, navigation, history, overlay hiding and cleanup. Unsupported page helpers reject rather than expose arbitrary code execution. Legacy tests remain unchanged.

This is not full parity: isolated Spaces, Avocado, file/extension pages, password helper, CSS boosts, page scripts, fingerprint subframes, extension registration, screenshots, find, and media features require further porting/validation. Overlay stacking and focus are experimental and not a security certification; do not use with sensitive accounts or enable by default. CI is pending; normal release remains blocked.

## Independent HTTPS popup fallback review
Claude reported that same-site popups which do not need an HTTPS fallback keep their opener, and that renderer-initiated replacement fixes the failed cross-origin handshake on fresh profiles. Claude's local commit was not accessible on GitHub, so this is an independent, narrower implementation for review, not a cherry-pick or verified reproduction of Claude's patch.

Only actual guarded popups use the isolated-world navigation operation; ordinary tab fallback retains the existing loadURL path. The original HTTP target must match the failed HTTPS URL after scheme conversion (ignoring the fragment), with no credentials or other schemes. The exact fixed call is allowed once in main/navigation-fallback.js; all other isolated-world calls outside the preexisting passwords exception remain prohibited. The operation checks the current document URL, uses JSON serialization, does not request user activation, and has no renderer IPC entry point. The navigation epoch is checked before scheduling, after loading stops, and before any legacy fallback following a rejected evaluation. This reduces races but actual Electron ordering still requires CI verification. No change to certificate checks, sandbox, context isolation or COOP. The preexisting policy of automatically returning to HTTP after a failed upgrade is unchanged.

Both legacy and integrated native popup tests now explicitly require an actual TLS attempt and the existing full origin/source/challenge handshake, with HTTPS upgrades enabled. The native migration remains experimental; if the legacy fix passes, a full engine replacement is not required merely to address this regression. Review branch only, no release or merge. Local tests and full CI status must be reported separately.
