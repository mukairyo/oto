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
