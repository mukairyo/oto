# Oto 1.9.21 security test run

What was done: dependency audit, a code review of the places web pages and other apps can reach Oto, and a new
end-to-end suite (`test/e2e/suites/hostile.js`) in which a hostile page attacks Oto. This is not an independent audit,
and it doesn't show Oto is free of security problems.

## Found and fixed (each has a test that fails on 1.9.20)

| What | Risk | Fix |
| --- | --- | --- |
| App links remembered per site, not per link kind | One Allow (e.g. `flstudio:`) let the site open any app link later, including risky Windows ones, with no question | Asked and saved per kind (`origin|openExternal:<scheme>`); old site-wide Block still honoured |
| Risky app link kinds could be offered | `ms-msdt`, `search-ms`, `ms-officecmd`, `ms-appinstaller`, `file`/`smb` links were a click away | Always refused, no question |
| Permission bar clickable instantly | A page could ask right under the user's second click | Allow ignored for 700 ms after a question shows |
| Risky download types missing | Some attack file types opened without a warning | Warning list extended (Office add-ins, `.diagcab`, `.search-ms`, `.library-ms`, `.rdp`, `.mht`, Linux launchers…) |
| Local file pages could open `chrome:`/`devtools:`/`view-source:` | A saved web page is still web code | From `file:`, only other `file:` pages |
| `oto:page` used the origin the page claimed | A taken-over renderer could ask for another site's settings | Uses Electron's `senderFrame.origin` |
| Window glow didn't check every field from the page | Malformed values from a YouTube page | All fields checked |
| cross-spawn (critical, build-time only) | Build tool | Updated via `npm audit fix` (no `--force`) |
| Electron fuses unset | `ELECTRON_RUN_AS_NODE`, `NODE_OPTIONS`, `--inspect` could turn the installed app into a Node runner; app files not integrity-checked; cookies unencrypted | `electronFuses` in the build; CI reads them back from `Oto.exe` and starts it |
| Glance opened any scheme a page asked for | A page's console message opened `file:`, `view-source:` or `data:` in a Glance (bypassing the local-file rule) | Glance: `http(s)` only |
| `data:` tabs from `window.open` / links | Oto opened them as tabs, bypassing Chromium's top-level `data:` block (phishing) | Window-open handler refuses `data:` and `javascript:` |
| No full-screen notice | A full-screen page could fake Oto's UI or a sign-in window | Top-layer notice with the real site and "Press Esc to exit" |
| `window-management` always granted | Screen layout exposed, windows placed on other screens | Asked like other permissions |
| Page-triggered video screenshot | Any page could copy an image of itself to the clipboard at will | Front tab, focused window, rate-limited, size-checked |
| Open IPC channels had no size limit | A taken-over renderer could flood the main process | Size and depth limits on `oto:page`, `crx-*`, `@ghostery/*` too |
| Custom UI CSS could load web URLs | CSS attribute selectors + `url()` could leak values shown in Oto's window; CSS can arrive by backup or sync | `url()` (except `data:`), `@import`, `image-set()` neutralised |
| No HTTPS upgrade | Plain `http://` links loaded in the clear (readable and changeable on the network) | HTTPS-first for main-frame GET navigations, per-site fallback to `http://` on TLS/connection errors for the session; local, home-network, `.onion` and non-default ports skipped |
| Right-click / app-window links opened as tabs without scheme checks | A page's `file:`, `data:` or `chrome:` link opened as a tab via the context menu or an Oto App window (browser-initiated, so past the navigation guards) | `pageLinkOk()` for menu actions; app windows pass on `http(s)` only |
| Test-only environment switches live in production | `OTO_SUPABASE_URL`, `OTO_TOR_*`, `OTO_FEEDBACK_URL`, `OTO_UBOL_TESTS` honoured by the installed app | `main/dev-env.js`: ignored when `app.isPackaged` |
| Unlimited automatic downloads | A page could drop any number of files into Downloads without interaction | More than 3 in 10 s per site: paused and asked (`automaticDownloads`), answer saved |
| Account secrets under Linux `basic_text` | Sync key and tokens written with a fixed, public key | Real lock required (`main/keyring.js`), otherwise memory only; weak copies moved off disk |

## Still open

- **Sync key and account password (T-002):** Supabase Auth still receives the account password, and the sync key is
  derived from the same password. Fixing it means sending a derived sign-in secret instead and upgrading existing
  accounts, which has to ship together with Oto for Android (it signs in to the same accounts).
- **Build tools:** `tar` and `minimatch` advisories remain in electron-builder's dependency tree (build-time only; the
  only offered fix downgrades electron-builder).
- **Independent verification:** no outside audit and no code signing yet. The OpenSSF Scorecard (`.github/workflows/scorecard.yml`) now gives a weekly public score of how the repository is run.
- Items from earlier reviews still listed in `docs/SECURITY_REVIEW_1.7.12.md`.
