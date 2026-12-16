# Oto Foundation — engine reliability

Development branch only; no release version bump until validation. Oto keeps its own interface, Spaces, Shield, sync and themes.

## First changes
- A renderer crash marks the affected tab as recoverable using Oto's existing error surface. Explicit navigation creates a new guest in the same partition.
- Debugger commands clean up timeout handles on completion; debugger detach removes old guard listeners to prevent duplicate work after reattachment.
- The worker fingerprint policy is unchanged.

## Validation gates
- Linux/Windows unit tests, lint, dependency audit, end-to-end checks and Windows packaging.
- Real-app crash recovery smoke test: crash one test tab, check another remains usable, retry the crashed tab, and verify private and Space session separation.
- Compare the same Chrome and Oto runs on the same machine (same Chromium generation where possible): Speedometer, JetStream, MotionMark, cold/warm startup, idle and active RAM/CPU, video dropped frames and battery drain. Record hardware, driver, Shield mode and raw measurements; no claims before results.
- Real-site matrix: video playback, WebRTC, WebAuthn, login popups, file downloads, extensions, service workers, offline recovery and GPU rendering. Do not weaken sandboxing or bypass authentication provider policies.

## Subsequent work
Audit existing GPU and video settings, tab lifecycle, extension API gaps and networking. Test Windows and Linux first. Consider a separate WebContentsView migration prototype because Electron documents webview stability limitations; do not replace the production architecture without parity tests. Do not merge unrelated security patches or publish a release from this branch until its dependencies and CI are verified.

## Phase 2 — resource management
- Serialize freeze/thaw per guest to prevent an outstanding freeze from overtaking a user-triggered thaw.
- Battery saver uses the normal active-Space, split-view and media exclusions, also preserving pinned, essential, loading and crashed tabs. Removed forced script-based video pauses.
- Memory housekeeping skips loading/unready/crashed views and only redraws the sidebar if it actually unloaded a view.
- Added tests for lifecycle request ordering, independent guest queues and battery saver exclusions.

### Phase 1 baseline (CI run 49603553943, commit 7c05c195)
| Metric | Linux runner | Windows runner |
| --- | ---: | ---: |
| Local page open, median of five | 116 ms | 488 ms |
| Async profile save main-thread cost, median | 1.1 ms | 1.1 ms |
| IPC round-trip median | 0.6 ms | 0.9 ms |
| Five-tab process working sets | 2089 MB | 1419 MB |
| End-to-end checks | 439/439 | 441/441 |

These are CI measurements, not controlled Chrome comparisons. Working sets may include shared memory. GPU utilization, real video frame pacing and battery drain are not yet measured. Existing hardware acceleration defaults are unchanged; no speculative Chromium switches were added.

## Phase 3 — graphics reliability and diagnostics
- Keep Chromium's default GPU acceleration on Windows and preserve the existing user-controlled Linux video decode option. Remove the opt-in VA-API driver-check bypass; respect explicitly disabled Chromium features and preserve existing feature switches.
- Graphics status reports canvas/raster, compositing, video decode/encode and WebGL status using Chromium's feature values; distinguishes software, disabled, unavailable and reduced performance. Records abnormal GPU process exits in memory for the current session only.
- Improve local page benchmark to wait for the exact expected navigation and fail if any page does not finish. CI reports GPU capability without requiring physical hardware.
- No new forced GPU flags, no automatic changes to Shield or fingerprint protection, no external GPU telemetry. Actual acceleration, frame pacing, dropped frames and power draw still require physical GPU tests (Windows and Linux, NVIDIA/AMD/Intel where possible). Driver-check removal can reduce acceleration on previously unsupported Linux drivers; this is intentional.

## Phase 4 — extension session compatibility (first milestone)
- Explicitly constrain extension tab registration, selection, context menus and creation acknowledgments to normal browsing guests. Private and isolated Space sessions remain separate.
- Extension-created tabs go to a normal Space even if an isolated Space is currently selected; background requests do not switch the user's active Space. If no normal Space exists, the request fails rather than mixing cookie jars.
- Clean up extension tab creation timers on completion and add regression coverage for session ownership and the real Chrome tabs.create API.
- No new Chrome APIs or authentication-provider bypasses are claimed. Login popup, passkey, cookie and wider site compatibility checks remain outstanding. Electron's partial extension API coverage remains a limit.

## Phase 5 — download reliability (first milestone)
- Share one download ID sequence across normal and separate-login Space sessions to prevent pause/cancel/resume commands targeting the wrong item.
- Reserve automatically chosen destination names while transfers are pending, avoiding same-name collisions within the browser even before the file appears on disk. Existing-file checks remain in place; this is not an OS-level exclusive file lock.
- Avoid retaining rejected downloads in the active item map; capture completion metadata before asynchronous icon lookup because Electron can destroy the item after the done event.
- Add unit coverage for simultaneous names and a real-browser parallel-download test across two Space sessions.
- No changes to proxy routing, TLS, download permissions, private downloads, caching policy, or WebRTC privacy. Streaming, screen sharing and network recovery remain to be tested separately.

Phase 5 CI correction: the first run failed a source-level Mark of the Web assertion and the new parallel-download fixture used over-escaped filename regexes. Preserve the existing synchronous Mark of the Web call, fix the fixture matchers and require a completed event and full-size file for each distinct transfer. All original security assertions remain enabled.

## Phase 6 — comparison tooling and measured CI baseline

Run `node scripts/benchmark.js` from the repository. Open the printed loopback address in installed Chrome and Oto, one at a time. Enter exact browser version and configuration. Run five trials per browser in alternating order; save the JSON from each run. Keep both windows at the same viewport and scaling, on AC power, same driver/refresh rate, no other tabs or background load. Disable extensions for the clean baseline; repeat with normal Oto Shield settings. Compare corresponding runs with `node scripts/compare-benchmarks.js chrome.json oto.json`. Negative second-vs-first percentages mean lower latency. Compare the median of five trial medians, not the fastest trial. This synthetic test measures JS arithmetic, DOM layout, animation-frame intervals and loopback transfers; it is not a full browsing or GPU benchmark.

For broader parity, run Speedometer 3, JetStream and MotionMark using the same versions and test conditions in both browsers. Record cold/warm startup separately, five-tab and 20-tab process-tree memory (same OS metric), video dropped frames, GPU decode status and battery drain. Use fresh test profiles; do not use personal browsing data. Run a separate real-site compatibility matrix for login, passkeys, extensions, streaming, WebRTC and downloads. Do not weaken security to improve scores.

| CI metric (PR run 49636136077, commit 747da2ad) | Windows | Linux |
| --- | ---: | ---: |
| Local page open median | 134 ms | 119 ms |
| Async save main-thread median | 1.0 ms | 0.9 ms |
| IPC median | 0.8 ms | 0.6 ms |
| Five-tab process working sets | 1544 MB | 2066 MB |
| End-to-end | 444/444 | 442/442 |

CI uses virtual graphics and does not establish Chrome parity. Results vary between runners, and the navigation benchmark changed in Phase 3. No real Chrome or physical GPU results yet. Authentication, screen sharing, streaming and network recovery remain release gates. This branch is still a draft, not a released version.

## Release validation checkpoint

Phase 6 CI at `9068d636` (PR run 49643021063): 303 unit tests (302 passed, one skipped, zero failed), lint passed, production dependency audit reported zero vulnerabilities, 444/444 Windows and 442/442 Linux end-to-end checks passed. The installation-time audit also reported 12 vulnerabilities including dev dependencies (11 moderate, 1 high); investigate separately before release, do not claim zero vulnerabilities across all dependencies. The virtual CI environments reported software rendering; physical GPU performance is unverified.

- Integrated the separate, previously green security hardening patch `a0b5f4bf` into Foundation. Its backend access workflow (49582332682) reported 90/90, including anonymous and two-account checks in both directions. The combined branch requires a fresh CI run.
- Added real Chromium crash-recovery and simulated sign-in popup regression coverage in the disposable e2e profile. These tests are not a real provider login or passkey certification. A Chromium process may host multiple guests, so crash recovery does not guarantee every unrelated tab survives a shared-process failure.
- Before release: rerun CI; review dependency audit including development tooling; test real login and passkeys, screen sharing/calls, streaming and physical GPU behavior; compare Oto and Chrome on the same machine. No version bump, merge or publication is authorized by this checkpoint.

### Authentication test failure and investigation
At `de2bca3c`, all four Windows/Linux end-to-end jobs failed the new popup messaging assertion (Windows 450/451; Linux 448/449). Unit/lint checks and real tab-crash recovery passed. The popup did open in the correct cookie jar. The original test did not distinguish a missing WindowProxy, a missing opener, a wrong origin/source, or an undelivered message.
The follow-up uses an actual page-script challenge/reply handshake, waits for the receiver, and logs both sides' boolean/origin diagnostics. Origin, source, challenge and session checks remain mandatory; no production browser security policy or website headers are changed. This is a diagnostic/test correction, not a confirmed browser fix. If native communication still fails, investigate Electron webview popup behavior and a sandboxed WebContentsView prototype before claiming compatibility. Keep release blocked until resolved.

### Native popup architecture investigation
Run 49660416060 confirmed that the webview popup lacks a native opener, even though the initiating window receives a WindowProxy and both pages load in the same session. Neither side receives a message. The unchanged recovery test remains a release gate; this is not a timeout or a missing assertion. The push run also reproduced an intermittent serial-picker failure.
Added an isolated, sandboxed WebContentsView prototype to exercise the exact same real local handshake, cross-origin DOM denial, no privileged page APIs and explicit noopener behavior. It uses a separate in-memory session, denies permissions and restricts navigation to fixed local test pages. The prototype does not replace Oto's tab engine or modify production permissions. If the native view passes while the webview fails, plan a staged migration with equivalent Shield, download, extension, Space and IPC protections. Do not synthesize opener references or postMessage events, disable sandboxing, strip COOP headers, or mark the existing failure as passing.

## Authentication regression resolved on the review branch
Independent investigation by Claude identified the HTTPS upgrade fallback's main-process loadURL as the trigger for lost popup opener relationships. Review commit `c4c22e3d` passed all three jobs in run 49804651001 (490/490 Windows, 488/488 Linux; 324 unit tests passed, one skipped). Both production WebView and experimental native views completed the full origin/source/challenge handshake after measured TLS failures, with HTTPS upgrades enabled. These are local simulated logins, not certification of third-party authentication providers.

This Foundation integration deliberately ports only the verified popup correction, its narrowly constrained isolated-world lint exception, asynchronous fallback cancellation protection, and regression tests. The experimental native tab backend and UI command bridge stay on their separate development branches; ordinary Oto browsing retains the existing WebView, all current features and session protections. The standalone native test remains a comparison control. No version bump or merge to main is included.

Security review: the single isolated-world navigation call is fixed and receives only a validated HTTP target corresponding to Shield's failed HTTPS request; the original fallback policy remains in effect. There is no new renderer IPC or generic code-injection API. URL and navigation epoch checks reduce stale fallback races; real Electron behavior and the unchanged security suite must pass on this exact integrated commit. Existing certificate checks, sandboxing and origin isolation remain unchanged. The exception is source-line constrained, not a general authorization for isolated-world scripts. Re-run the final dependency review, real-provider login/passkey and multimedia checks, and physical GPU/Chrome benchmarks before treating the release as fully validated.

## Release candidate preparation — 2026-12-16

Integrated Foundation commit `e9f72cde`: both push and PR checks passed (6/6 jobs), Windows 459/459, Linux 457/457, 315 unit tests passed with one skip and zero failures, security lint passed. Legacy popup messaging passed after measured HTTPS fallback on both platforms. This supersedes earlier failing results for the same feature. No experimental native tab backend is included.

The latest production audit was not vulnerability-free: two moderate findings (semver and its dependent electron-updater), GHSA-rfgr-cjwv-66j6, and the installation audit reported 14 findings overall (13 moderate, one high). The existing high-severity production gate passed. The lockfile already contained the patched semver 7.8.6, 6.3.2 and 5.7.3 releases. Two remaining 7.7.4 instances under electron-updater and app-builder-lib are replaced with the existing 7.8.6 metadata/integrity and narrow overrides. Their original ~7.7.3 ranges do not admit 7.8.6; this is a deliberate same-major override requiring npm ci, audit, updater and packaging regression checks. Do not use npm audit fix --force or downgrade electron-updater blindly. Added a full build-tool audit report in CI without relaxing the production gate. This is not a claim that other advisories are fixed.

Target display version 1.9.22 / updater version 1.9.2200 is staged on the Foundation PR branch only. The latest published version at preparation time was 1.9.21.1. The release workflow automatically publishes when a new version reaches main, so do not merge until release approval and remaining gates are resolved.

### Remaining release gates
- Fresh CI on the exact candidate (including npm ci, production audit and full build-tool audit; review any remaining high finding).
- Review the isolated navigation exception, including stale navigation behavior, direct HTTPS and explicit noopener/COOP policies. Existing tests do not constitute an independent penetration test.
- On actual Windows/Linux machines, verify sign-in providers/passkeys, extension use, streaming/DRM, WebRTC calls/screen sharing, downloads, GPU status and recovery, normal/private/isolated Spaces.
- Compare Chrome on the same hardware using the documented local benchmark and standard suites. Record startup, memory, frame pacing and dropped video frames.
- User approves the merge and auto-publication. No tag or published release is created by this preparation commit.

### Candidate CI follow-up
Run 49813759874 (commit `ab84ed48`) installed the dependencies successfully and reported 12 full-tree vulnerabilities (11 moderate and one high), down from 14. The full audit no longer listed the semver advisory; the production-only audit still needs to execute on a fresh successful checks run. The four early failures were the existing workflow invariant in test/workflows.test.js, which rejects continue-on-error: true anywhere in CI, not a recurrence of authentication failure. Removed the offending option and retained the full audit as an explicit high-severity gate. No test or production security check was weakened.

Remaining high finding: build-only tar 7.5.24, pulled by app-builder-lib 26.18.1 and node-gyp 12.4.0. The full report also lists glob and minimatch advisories and their dependent build packages. The tar 8 API is a breaking major upgrade; electron-builder's upstream issue #10683 reports tar 8 support in 27.0.0-alpha.17. Do not blindly override tar 7 with 8 or downgrade the builder. Evaluate a compatible supported toolchain in a separate branch, regenerate the lockfile with npm against the registry, then test installer extraction and packaging on Windows and Linux. The build supply-chain high finding is an actual release blocker, not an acceptable ignored CI result.

## Build-toolchain integration checkpoint

The separate compatibility workflow run 49817640329 passed all 3 jobs on commit `eb33acde`. The real npm resolver installed electron-builder 27.0.0-alpha.17, node-gyp 13.2.0 and tar 8.1.9, with electron-updater still 6.8.11 and its compatibility range >=6.8. Both full and production audits reported zero vulnerabilities. Windows and Linux each passed 315 unit tests with one skip and security lint; all 459 Windows and 457 Linux end-to-end checks passed. The Windows unpacked archive contents, six security fuses and app startup passed, and the Linux unpacked app smoke test passed.

Integrated the exact two npm-generated manifests from artifact 17008853265 of that successful run, not a fresh resolution. ZIP SHA-256 verified against the resolver log: 274b1640c5ca790ed52aec15bb8c6bb8a0ac3df52f401a9f64cdc6ed9a9933f8. Verified exact Git blob IDs after upload: package.json 7ea40ab43ab01b7aede274aecdf9d6b57a23fed4; package-lock.json f6f0b826f9f4acc5a85cd21a130a6e113bb2448f. Also integrated the tested schema-aware packaging assertions. The release build now explicitly requires the full dependency high-severity audit, in addition to the existing production gate, with a matching workflow invariant test. No audit exemptions.

Added a separate read-only candidate-package workflow for the actual Windows NSIS installer and Linux AppImage/pacman packages, not just unpacked builds. It checks release artifact metadata, JSON blockmap compatibility, hashes and bundled Tor, without publishing or using signing secrets. This is necessary because the builder remains a prerelease and the prior green test only built unpacked packages. The exact combined Foundation branch must pass fresh CI and these package checks before a release. Actual Widevine production signing, third-party provider sign-in/passkeys, real hardware performance and user release approval remain outstanding. No main merge, tag or published release.

### Real installer candidate — Windows signing blocker
Run 49823361901: the Linux AppImage and pacman packages passed the actual artifact, updater metadata, SHA-512, package content and checksum checks. Both platform jobs had zero reported npm vulnerabilities. The Windows job downloaded and verified the signed Tor bundle and successfully reached NSIS packaging, then failed on all three attempts because Electron Builder 27 requires a resolvable publisherName when producing app-update.yml, and no Windows code-signing certificate was configured. It also warned that no Ed25519 update-manifest key was configured. This is a signing/configuration blocker, not a tar or authentication regression.

Added a candidate-only Windows script that creates a disposable self-signed code-signing certificate and an ephemeral Ed25519 update-manifest key, outside the checkout, for a no-publish GitHub-hosted job. It uses no existing signing credentials, checks the expected signer and publisher name, retains signature verification, never imports a trusted root, and deletes the keys after the step. The actual installer and legacy blockmap checks remain in the job. The generated installer is NOT for distribution: a self-signed CI certificate is not a trusted publisher and the ephemeral manifest key cannot be a stable production trust anchor. No package is uploaded or published by this job.

Production remains blocked until a real signing strategy is approved and configured (trusted Authenticode publisher and persistent Ed25519 signing key, or a separately reviewed compatible builder solution). Do not merge this candidate to main, where the release workflow runs automatically. Do not disable verifyUpdateCodeSignature, set a fabricated production publisherName, or opt out of updateManifest signing merely to obtain a green build. Oto's existing Sigstore installer verification in main/attest.js and stable updater 6.8.11 remain unchanged. The new builder's signed manifest verification in updater 7 is not claimed to be supported by updater 6. See https://www.electron.build/docs/migration/v27-build-changes/ for the signing requirements. The ephemeral candidate approach must still pass real CI; actual release signing, cross-version updater testing and physical hardware checks remain outstanding.

### Candidate signature verification follow-up
Run 49825612630 built and signed the actual Windows NSIS installer and generated a version-2 blockmap compatible with updater 6; the Windows candidate then failed at the Authenticode status assertion (UnknownError). Linux candidate packages passed, and both normal Checks runs 49825635296 and 49825612769 passed all six jobs. Claude independently identified Windows' untrusted-root status mapping. The candidate check now accepts UnknownError only with the explicit untrusted-root diagnostic and independently verifies a single-element chain containing exactly the generated code-signing certificate, with no chain status other than NoError or UntrustedRoot. The existing expected signer check, rejection of HashMismatch/NotSigned, and cleanup remain. No certificate is installed into Trusted Root or Trusted Publishers, and no production trust or signature policy is modified. Fresh Windows CI is required to validate the revised guard and remaining metadata checks.

The logs also show that Builder signs the packaged tor.exe and tor-gencert.exe. The original bundle is verified by Tor's pinned OpenPGP signing key before packaging; Authenticode signing changes the executable bytes, so their pre-signing hashes should not be represented as post-signing hashes. Before production, review how to exclude third-party Tor executables from Oto signing without excluding Oto's own binaries, and verify packaged Tor bytes against the authenticated input. This follow-up does not change Tor signing policy or production signing requirements. A real release certificate and persistent manifest key remain unresolved.

## Dark backdrop regression follow-up
On personal-build run 49835570599, Windows passed 458/459 checks; the dark page's chrome backdrop was incorrectly white. The separate personal-download workflow 49835570891 passed on both platforms. Claude reproduced passing tests locally but identified an asynchronous classification race. This patch invalidates old probes on new main-frame navigation, accepts only the latest Boolean result, preserves the existing classification on errors, and adds six deterministic regression tests. The E2E retains its pixel and color checks and now waits for the expected document and completed final probe (not a desired color); failure or timeout still fails. Both branches receive the same code. Syntax and the six mocked JS cases passed; real Node/Electron CI is outstanding. A separate Foundation Windows run 49835552483 failed in fingerprint readings; that unrelated failure is not claimed fixed here. No production signing changes.
