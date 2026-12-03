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

## Still open

- **Sync key and account password (T-002):** Supabase Auth still receives the account password, and the sync key is
  derived from the same password. Fixing it means sending a derived sign-in secret instead and upgrading existing
  accounts, which has to ship together with Oto for Android (it signs in to the same accounts).
- **Build tools:** `tar` and `minimatch` advisories remain in electron-builder's dependency tree (build-time only; the
  only offered fix downgrades electron-builder).
- **Independent verification:** no outside audit, no code signing yet, no OpenSSF Scorecard.
- Items from earlier reviews still listed in `docs/SECURITY_REVIEW_1.7.12.md`.
