# Build21 browser-owned fields, collision-aware external badges, repeated corrections and keyboard undo

Date: 2026-12-27 UTC. Isolated Windows 11 QEMU VM (4 vCPU, 4 GB, 1280x800,
interactive user `tester`). Build20 is frozen (`78e8af99...7ad94c`), all
earlier installers under `preserved-installers/` are untouched, and both the
build20 and build21 installers are preserved there. This directory records the
build21 changes, every VM matrix run on the final build21 installer (including
failed/invalid attempts), the independent Chromium site check, and the VM
password-rotation evidence. Nothing was merged, pushed, released or deployed.

## Exact artifacts

All paths are relative to the workspace root. Build16 through build20 are
unchanged.

| Artifact | SHA-256 | Bytes |
| --- | --- | --- |
| **build21 installer (final, exact)** `preserved-installers/Pencraft-Setup-build21.exe` | `405c33ea0535b5a025642a2631d3be3a3245921168c7a94ffeca2d6308e86d2d` | 216,654,994 |
| installed `resources/pencraft-uia.exe` (sidecar 1.4.6) | `b386511d321781676f7564e546d38d56cd7981fe8353da4a112e36949aedf184` | 65,903,161 |
| installed `resources/app.asar` | `5224ab6d0f7ccdbc533eff7094d0424ecf7ab131a504e739ed08f870edefc5b` | 2,537,998 |
| installed `resources/extension/content.js` (inside asar) | `57270551e55787f721b5d8382045ed66634b6a2b92bbbc4c86c76fa0554a6dfb` | 102,482 |
| build20 installer (frozen, preserved, unchanged) | `78e8af99f21a8835949c055b4f1c6b7eef27970d27fb372146dcab9d477ad94c` | 216,651,266 |

- Base candidate commit: `5bfbf4114b2683da35c069c8edc75d291938888b` (HEAD of
  `candidate/2.2.0` before this work; ancestors keep the build20 source
  `5e751e3...`, redaction `88e7d05...`, evidence update `45ef7c2...` and docs
  seals).
- Build21 source + evidence commit: recorded in `MANIFEST.md` (`045e5aad80113dbe8e5d0b90120589ba623f777c`),
  followed by a docs-only seal commit that records that hash here and in
  `MANIFEST.md`. All local, nothing pushed.
- Build log: `build21-installer-build.log` (`EXIT=0`; code signing skipped, no
  certificate configured; the local NSIS macOS guard patch is the same as
  build19/build20). The installer was rebuilt after the final extension fixes;
  the embedded `content.js` hash equals the workspace source hash.
- Password rotation evidence: `pw-rotation-evidence.txt` (redacted, no
  credential value). The disposable VM user `tester` password was rotated; the
  old credential fails and the new one succeeds (verified without printing
  either value). `AutoAdminLogon=0` and `DefaultPassword` was removed.

## Source repairs

- **Browser UI is excluded from native capture.** Sidecar `Program.cs` 1.4.6
  adds `BrowserProcesses`/`IsBrowserProcessName`, records `browser-excluded`
  and `browser-excluded-focus` traces, rejects browser windows in
  `FindEditable`, and filters browser processes from the document fallback.
  The Electron live session also hard-excludes browser processes when the
  extension bridge is offline, so Chrome UI (omnibox, tabs, windows) never
  gets native overlays and browser web fields stay extension-owned.
- **Extension exclusively owns eligible web fields with external,
  collision-aware badges.** `extension/content.js` places one badge per field
  beside/above/below/left/right of the field, never inside the field or over
  its text, caret, send or voice controls; when no safe rectangle exists the
  badge is hidden. Obstacles include composer controls; placement is
  re-evaluated with `ResizeObserver` plus a debounced `MutationObserver`; drag
  placement is validated against the same free-space rules. ChatGPT's
  `data-placeholder` root is handled. `.bctls` CSS keeps controls outward.
- **Shared placement and live-card state.** New
  `desktop/shared/badge-placement.js` / `.d.ts` / `.test.mjs` provide the
  tested placement primitives. `main.ts`, `live-session.ts`, `types.ts`,
  `pill.tsx` and `live.css` use them for external card placement, refresh
  state for repeated corrections, and single-step Ctrl+Z undo behavior.
- Tests/docs: `tests/native/check-live-native.ts` (42 tests), new browser
  fixtures (`chatgpt.html`, `nospace.html`, `iframe-host.html`) and placement
  checks in `tests/browser/run.mjs` (88 checks), `tests/native/README.md`,
  `tests/browser/README.md`, held-out result snapshots and browser evidence
  images.

## Local tests (final source, before VM install)

| Check | Result | Log |
| --- | --- | --- |
| `node scripts/run-tests.mjs` | **18 of 18 suites passed**, exit 0 | `full-suite.log` |
| `desktop`: `npx tsc --noEmit` | exit 0 (non-empty transcript with command, UTC time and `EXIT=0`) | `typecheck.log` |
| Native suite | **42 passed, 0 failed** | inside `full-suite.log` |
| Shared suite (`badge-placement` etc.) | **18 passed, 0 failed** | `shared-tests.log` |
| Badge placement unit tests | **9/9 passed** | inside `shared-tests.log` |
| Browser extension suite (Playwright, final `content.js`) | **88/88 checks passed, 0 failed** | `browser-run.log` |

## VM results on the final exact artifact (build21)

Installed setup sha `405c33ea...e86d2d`, size 216,654,994; installed sidecar
sha `b386511d...aedf184`, size 65,903,161; installed asar sha
`5224ab6d...edefc5b`; installed `content.js` sha `57270551...54a6dfb`. The
artifact hashes were verified again at the end of the matrix (`final-state-b21.log`).

| Check | Result | Evidence |
| --- | --- | --- |
| Reinstall build20 -> build21 | **PASS**: setup hash/size match, uninstall exit 0 and app/sidecar gone, install exit 0, sidecar/asar hashes match, post-install action exact/closed/undo | `reinstall-b21.log`, `runner-reinstall-b21.log` |
| Real installed Chrome + unpacked extension | **READY**: extension id `jdgacmnikahcaojbkcfpjihmalccljof`, bridge port 47631 connected, `content.js` hash matches, local ChatGPT-style multiline fixture loaded | `chrome-setup-b21.log`, `runner-chrome-setup-b21.log` |
| Chrome fixture checks (real Chrome 159, local fixture) | **8/8 PASS**: one external badge, clear of all composer controls, multiline growth stays outside, assist lists target issues, correction edits only target composer, editing after close keeps exactly one badge, no page errors | `vm-chrome-results.json`, `vm-chatgpt-badge.png`, `vm-chatgpt-multiline.png`, `scripts/vm_chrome_check.mjs` |
| Chrome UI / browser exclusion / disconnect | **14/14 PASS** (U1-U14): Chrome focus has zero native overlays and one badge; omnibox typing zero overlays; new tab/navigation excluded; tab and window switches keep overlays hidden and one badge; real zoom DPR 0.8/1.1 keeps one outside badge; extension disconnect leaves one badge with offline label and zero native takeover; reconnect resumes checks with one badge (`countBefore=2 countAfter=3`); Notepad native overlay works while Chrome is excluded; switching Notepad -> Chrome hides all native overlays; `browser-excluded` trace evidence recorded | `chrome-ui-b21.log`, `runner-chrome-ui-b21.log`, `screenshots/chrome-*.png` (also copied as `chrome-*.png` in `C:\PencraftTest\logs\b21`), `scripts/b21_chrome_setup.ps1`, `scripts/b21_chrome_ui.ps1` |
| No-HWND ambiguity (two WPF controls) and single-control fallback | **2/2 PASS** on rerun: N1 two controls refused (`count=2 hwnds=[0,0] setActive=0 cardA=False cardB=False`); N2 fallback tracked, card at `102,145`, exact/closed/undo. Attempt 1 is preserved: N1 PASS, N2 **FAIL** (`write-budget-exhausted stage=before_select elapsed=5657`, slow WPF UIA under host load, text unchanged); no threshold changed. | `nohwnd-ambiguous-b21.log`, `nohwnd-ambiguous-b21-attempt1.log`, `runner-nohwnd-ambiguous-b21.log`, `scripts/b21_nohwnd_ambiguous.ps1`, `scripts/b21_norid_fixture.ps1` |
| Abandoned worker gate (test-only focus gate) | **2/2 PASS**: G1 gate entered 703 ms, worker abandoned 4041 ms, focus failed 10 ms, `writesDuring=0`, no restore after abandon, `lateWrites=0`, text unchanged; G2 recovery exact/closed/undo, `fastReadbackTrace=1` | `worker-gate-b21.log`, `runner-worker-gate-b21.log`, `scripts/b21_worker_gate.ps1` |
| Typing and exact undo | **3 pass, 0 fail, 1 NOT_SUPPORTED by design**: Editor B/A typing cleared by one Ctrl+Z (typed 1872/1873 ms, undo 56/4 ms); card Accept via UIA `InvokePattern` exact/closed/undo; direct Enter on the no-activate card `NOT_SUPPORTED` (`cardExStyle=8200008`) | `keyboard-b21.log`, `runner-keyboard-b21.log`, `scripts/b21_keyboard.ps1` |
| Repeated corrections and draft undo | **6/6 PASS**: clean-baseline typing + one Ctrl+Z; Pencraft draft fix + one Ctrl+Z restores draft; Editor A two consecutive corrections + double Ctrl+Z; Editor B two fix/undo cycles; every card `closed900=True` | `keyboard-undo-b21.log`, `runner-keyboard-undo-b21.log`, `scripts/b21_keyboard_undo.ps1` |
| Late card close (24 mixed Accept/Fix, mouse/UIA) | **24/24 PASS**, every action `exact=True closed900=True undo=True` | `late-b21.log`, `scripts/b21_late_close.ps1` |
| Edge8 runtime suite | **8/8 PASS**, artifact line matches build21 sidecar/asar | `edge8-b21.log`, `runner-edge8-b21.log`, `scripts/b21_edge8.ps1` |
| Hardening suite (session 1) | **6/6 PASS** on final run: B0 warm baseline; B1 WPF no-HWND (`controlHwnd=0 rect=88,131,944x200 hover=102,145 exact/closed/undo`); B2 foreign foreground refused (`elapsedMs=3580 cardClosed=True edAUnchanged=True decoyUnchanged=True rejectTraced=True`); B3 hung target bounded (`resumeMs=9716 uiaMs=555 uiaOk=[false] restoreElapsed=500`, text unchanged); B3b late edit refused (`replaceTimeout=True mainFail=True lateWrite=False`); B3 recovery exact/closed/undo. Attempt 1: **5/6**, B1 FAIL (`write-budget-exhausted stage=before_select elapsed=6875`, preview focus 3813 ms — slow WPF UIA; threshold unchanged). Attempt 2: invalid harness orientation after the DPI reset moved the standard fixture window, so the hardcoded hover `88,137` missed (B0/B2/B3/B3b/recovery `card=False`; B1 PASS); restarting the `PencraftFixture` task restored its layout. | `hardening-b21.log`, `hardening-b21-attempt1.log`, `hardening-b21-attempt2.log`, `runner-hardening-b21.log`, `hardening-attempt3-trace*.log`, `hardening-all-trace*.log`, `b2-trace*.log`, `b3hung-trace*.log`, `b3late-trace*.log`, `b3-trace*.log`, `scripts/b21_hardening.ps1` |
| Mixed 112 actions (56 per editor, Accept/Fix, mouse/UIA, strict 900 ms) | **112/112 PASS, 0 FAIL, hoverMiss=0**, acceptMouse=28 acceptUia=28 fixMouse=28 fixUia=28; Editor A 56/56, Editor B 56/56. Build20 failed 2 late-close observations on the same script; build21 fixes them with no threshold change. | `mixed112-b21.log`, `matrix-run-trace.log`, `matrix-run-trace-uia.log`, `scripts/b21_mixed112.ps1` |
| DPI 125% + Notepad | **3 pass, 0 fail, 1 NOT_SUPPORTED by design, hoverMiss=0**: `dpiDoc=120 dpiNotepad=120`, underline seen `dpi=120`; D1 mouse Accept exact/closed/undo; D2 card keyboard Enter NOT_SUPPORTED by design (`cardExStyle=8200008`); D3 UIA Fix sentence exact/closed/undo; D4 repeated Fix then Accept exact/closed/undo1/undo2. DPI set 100->125 (`cur=1`) and restored 125->100 (`cur=0`). | `notepad-125-b21.log`, `dpi-set1.log`, `dpi-set0.log`, `runner-notepad-125-b21.log`, `scripts/b21_notepad125.ps1`, `scripts/b21_dpi_set1.ps1`, `scripts/b21_dpi_set0.ps1` |
| Cold first launch after reboot | **PASS**: reboot logged in at boot `04:44:22Z`; fixture started; first Pencraft launch `04:48:15Z` (`fixtureBefore=True`, boot 04:44:22, session 1, app/sidecar hashes match, `procs=4 uiaProcs=1 fixture=True traceMain=255 traceUia=190`); check `04:49:04Z`: mouse-accept, UIA Fix sentence, repeated Fix+Accept, all exact/closed/undo (**3/3**) | `cold-b21-start.log`, `cold-b21-check.log`, `cold-b21-trace.log`, `cold-b21-trace-uia.log`, `runner-cold-b21-start.log`, `runner-cold-b21-check.log`, `scripts/b21_cold_start.ps1`, `scripts/b21_cold_check.ps1` |
| Warmed check | **3/3 PASS** at `04:51:12Z`, `procs=7 fixture=True`, same three actions exact/closed/undo | `warm-b21-check.log`, `warm-b21-trace.log`, `warm-b21-trace-uia.log` |
| Final state | Setup/asar/sidecar hashes match on disk; `autologonRestored=True`; direct registry check `AutoAdminLogon=0`, `DefaultPassword` absent. (`dpiScriptMissing=True`: the optional DPI helper is not at the root path; DPI logs above were captured separately.) | `final-state-b21.log`, `scripts/b21_final_state.ps1` |

Extra VM notes:

- The cloud runner restarted mid-matrix and killed QEMU/host servers. The VM
  was relaunched from the same qcow2; Windows booted to the lock screen and the
  interactive session was signed in through QMP key injection (credential read
  from the mode-600 file, never printed). The installed build21 artifact was
  unchanged (hashes verified before and after).
- Because `AutoAdminLogon` is intentionally disabled after the password
  rotation, the cold-reboot test requires that manual QMP key injection at the
  console; this is the only reason a separate login step appears in the cold
  run.
- A chain wrapper using `Start-Process -Wait` hung waiting on the Electron
  process tree; `b21_chain3.ps1` runs each child with PowerShell redirection
  and reached `CHAIN3_COMPLETE`. Earlier wrapper logs (`chain-attempt1.log`,
  `chain2.log`, `chain3.log`) are kept. The mixed112, DPI and Notepad entries
  above are from the completed `chain3` run.
- Host load (QEMU 260-340% CPU) caused two slow-WPF-UIA first attempts
  (N2 and B1). Both were rerun unchanged and passed; both failed attempts are
  kept raw above. Hardening attempt 2 was invalid because the fixture window
  geometry shifted after the DPI reset; attempt 3 ran after restarting the
  fixture task and passed 6/6.
- Test-only hooks remain in the release sidecar (inactive unless their
  environment variables are set), as in build20; they were kept so the tested
  artifact matches its source.

## Independent Chromium site check (not modified)

Evidence: `../site/build21/` (`site-results.json`, `site-home-1440.png`,
`site-home-mobile-390.png`, `site-home-mobile-320.png`, `site-verify.log`,
`site-byte-identical.log`) and `scripts/site_verify.mjs`.

- Built `dist/` of local `main` `de9198c0cf89dc80d7715acccde15cd520d203e8`
  and local `gh-pages` `973dd7692e7188e886fa4b91db2f49622d928086` are
  byte-identical: **32/32 files**.
- Independent Chromium: **15/16 checks pass, 1 FAIL**. **S9 fails**: the root
  `index.html` JSON-LD still has `"softwareVersion": "2.0.0"` while the
  visible site label is v2.1.3. S8 confirms visible version 2.1.3.
- Site branches were not altered, committed, pushed or deployed for this run.
  The private candidate `b125a64` (unmerged, undeployed) contains the S9 fix.

## Residual limits and unverified paths

- **DPI 150%: unverified on Windows.** The VM exposes one display path and
  scale indexes 0..1 (1280x800); only 100% and 125% are available. DPR 1.5
  was simulated in local Chromium only.
- **Multi-monitor: unverified.** VM has a single display path (`paths=1`).
- **PowerShell ISE: unverified** (not available in the harness); tests ran as
  Windows PowerShell 5.1 in interactive scheduled tasks (session 1) and WinRM.
- **Real ChatGPT login: unverified.** The VM used a faithful local
  ChatGPT-style multiline fixture served over HTTP; real authenticated
  ChatGPT, Google Docs/Gmail and other web apps were not tested.
- **Other browsers: unverified.** Real Chrome 159 was tested (plus local
  Chromium fixtures); Firefox/Edge/Safari web-extension behavior was not run
  on the VM (Edge8 is the existing runtime suite, not a browser test).
- **Site S9 fails** on the current local site `index.html` JSON-LD
  `softwareVersion` (stale `2.0.0`); not edited because the site was outside
  this run's allowed changes. Site remains unpublished in these local commits.
- **Two transient first-attempt failures** (N2 `before_select` 5657 ms and B1
  `before_select` 6875 ms) occurred under slow WPF UIA; unchanged reruns
  passed (N2 2/2, hardening attempt 3 6/6). Hardening attempt 2 was invalid
  harness geometry, not an app failure. No thresholds were loosened.
- **Card direct Enter activation is NOT_SUPPORTED by design** (card is
  `WS_EX_NOACTIVATE`; accessible activation is the UIA `InvokePattern` on its
  buttons). Two of the core keyboard/Notepad rows are this expected
  `NOT_SUPPORTED`, not failures.
- **Cold logon is manual** after reboot because `AutoAdminLogon=0`; automatic
  logon is not verified and is not intended while the password stays rotated.

## Evidence manifest

- `SHA256SUMS` lists SHA-256 for every file in this directory except
  `README.md`, `SHA256SUMS` and `MANIFEST.md`. Verify with
  `sha256sum -c SHA256SUMS`.
- `MANIFEST.md` pins artifact hashes, changed source-file hashes, the evidence
  commits and key evidence logs.
- Evidence hygiene: all build21 logs and screenshots contain synthetic fixture
  text only. The new and old VM passwords are not present in any build21 or
  site evidence file (binary scan, values never printed here). The old
  hard-coded password remains only in earlier git history and is documented in
  the build20 manifest; it is not reused by the rotated VM.

## Reproduce

- Local tests: `node scripts/run-tests.mjs` (root); `npx tsc --noEmit` in
  `desktop/`; `PENCRAFT_PLAYWRIGHT=<playwright dir> node tests/browser/run.mjs`.
- Installer: build sidecar with `npm run build:sidecar`, then
  `npm run build` in `desktop/` with the local NSIS macOS guard patch described
  in build20, restoring the patched dependency afterwards.
- VM: QEMU Windows 11 VM with WinRM; run scripts through the
  `PencraftStressRun` scheduled task (session 1) via
  `C:\PencraftTest\b17stress\current.ps1`; fixture via the `PencraftFixture`
  task (`C:\PencraftTest\editor.ps1`, 100% DPI, 1280x800). VM logs are
  `C:\PencraftTest\logs\b21\`; traces are `%APPDATA%\Pencraft\trace.log` and
  `trace-uia.log`. All scripts used are copied under `scripts/`.
