# Final candidate 2.2.0 Windows installed-build results (2026-12-25)

Label: VERIFIED on the isolated Windows 11 VM (QEMU, user `tester`) unless a line says otherwise. No production change, merge, publish, or release was done.

This report covers build14 only. Earlier results for `c2bfe15f`, `d75b2b43`, build9, build11, build12, and build13 are not carried forward as final-artifact evidence.

## Final artifact
- Installer `desktop/release/Pencraft-Setup.exe`: sha256 `0da547920d9c74d7601b9c07277ece8939c0d87b0cf3d75dc00946b468098c45`, 216,647,270 bytes. One final installer was built from the worktree; this exact file was installed, uninstalled, and reinstalled on the VM.
- Installed sidecar `resources/pencraft-uia.exe`: sha256 `ad5f9231a42097a37ecf7144535a5dd8b879a761606af64a190c8b50055e7f03`, 65,898,499 bytes.
- Trace stays opt-in (`PENCRAFT_TRACE=1`), off in normal use.

## Defects fixed in this pass (from a6a9687)
1. Consecutive corrections in the same unchanged field: stale-span/identity/supports-TextPattern refresh, stable field identity, and read-back/revision handling in `live-session.ts` and the sidecar. Repeated corrections without retyping now pass by mouse and by UIA.
2. Intermittent UIA `InvokePattern` activation: during activation `GetForegroundWindow()` can return 0 briefly. The sidecar now keeps a held field through a 1000 ms empty-foreground grace and accepts the tracked field in the replacement guard only when the Win32 focus control or UIA keyboard focus is still on that same field (`InvokeTransitionKeepsField`). Any real foreground loss is still rejected. Failed native verification returns an actionable error instead of retrying a blind replacement.
3. Hover miss: geometry/DPI/hit-testing showed the underline overlay can appear after the pointer arrived and then remain under a still pointer, so no pointer-move event reached the new window. Main now reconciles underline/card hover from the real cursor position every 80 ms, prioritizes the visible card over the underline under the pointer, and re-asserts the card topmost level after every show. The card still uses the default `backgroundThrottling` (the earlier Electron 45 bug fix is kept).
4. Text read/verification: canonical TextPattern trailing-`\r` handling, ValuePattern fallback for controls whose TextPattern is empty, selection-layer exclusion, and exact `VerifyReplaced` checks. Verified Windows 11 Notepad RichEdit content and WinForms RichEdit/Edit fixture text.

## Results on the exact build14 artifact (all freshly executed)

### Host suites (source checks, final worktree)
Raw summary: `final-build14-host-suites.log`; raw browser/held-out logs: `final-build14-browser.log`, `final-build14-heldout.log`.
- `npx tsc --noEmit`: exit 0.
- `tests/native/check-live-native.ts`: 28 passed, 0 failed.
- `node scripts/run-tests.mjs`: 18 of 18 suites passed.
- `node scripts/check-versions.mjs`: 33 pass, 0 fail.
- Browser extension matrix (`PENCRAFT_PLAYWRIGHT=/tmp/pw node tests/browser/run.mjs`): 76/76 checks passed, 0 failed.
- Held-out corpus and security canaries (`sh tests/heldout/run.sh`): exit 0; English P=1.00, R=1.00, F1=1.00, FP=0, missed=0, clean=64/64; security canaries 26/26 passed.

### Independent QA on the installed build14 (VERIFIED)
Evidence folder: `qa-independent-build14/`; raw logs `qa1.log`..`qa4.log`, `qa_extra-run1.log`, `qa_extra-run2.log`, `qa_restart.log`, `qa_reinstall.log`, `post-reboot-check.log`; summary in `summary.md`. These scripts are independent of the main agent's `stress.ps1`, `hover.ps1`, and `specials3.ps1`. The prior QA pass was interrupted by a cloud runner restart during reinstall; an independent QA agent verified the completed raw logs, finished the reinstall, and ran the post-reboot check.

- Mixed real GUI actions: 105/105 PASS, 0 fail, 0 hover misses. Breakdown: Accept mouse 29, Accept UIA InvokePattern 25, Fix sentence mouse 25, Fix sentence UIA InvokePattern 26. Every action checked exact text readback, card closed, and exact Ctrl+Z undo.
- Edge interactions: 8/8 PASS in two runs (E1 stale typing, E2 field switch A to B, E3 protected password field with no underline/card/edit, E4 repeated mouse corrections, E5 repeated UIA corrections, E6 fast click, E7 delayed click, E8 delayed stale typing).
- Restart: 2/2 cycles PASS, each with exact action and exact undo after restart. Process counts after start: 4 (cycle 1), 6 (cycle 2), 0 remaining before start.
- Uninstall/reinstall with the exact installer: setup hash matched `0DA54792...098C45`, uninstaller exit 0 and app/sidecar/install folder removed; reinstall exit 0; installed sidecar hash matched `AD5F9231...E7F03`; post-reinstall mouse Accept exact with card closed and exact undo.
- Post-reboot check: 3/3 PASS (mouse Accept, UIA Fix sentence, repeated correction with UIA Fix sentence then UIA Accept without retyping; all exact and undo exact).

### Main-agent VM suites on build14 (VERIFIED)
- UIA stress (`final-build14-stress.log`): 28/28 PASS, 0 fail, hoverMiss=0. 24 alternating mouse/UIA Accept and Fix sentence actions plus 4 repeated-correction sequences, each with exact readback and undo.
- Special checks (`final-build14-specials.log`): S1 stale typing PASS, S2 protected password PASS, S3 repeated corrections PASS, S4 focus switch PASS, S5 cross-field PASS, S6 UIA Accept PASS.
- Multiple errors in one field (`final-build14-h2check.log`): two sequential Accept actions in Editor A without retyping, both exact text and card closed; card geometry 336x198; hover card at 8,150 and second card at 408,150.
- Real Windows editor matrix, Windows 11 Notepad (`final-build14-notepad.log`): 7/7 PASS, 0 fail, hoverMiss=0. Document class `RichEditD2DPT`, dpi 96, doc rect 162,231,948x430, underline rect matched; N1 mouse Accept exact+undo, N2 mouse Fix sentence exact+undo, N3 UIA Fix sentence exact+undo, N4 repeated corrections (UIA Fix sentence then hover `teh`, UIA/mouse Accept) exact+undo2.

### Geometry, DPI, and hit-testing (VERIFIED)
- Fixture: screen 1280x800, DPI 96; Editor A rect 68,115,990x195; hit-test at hover point returns RichEdit child HWND; card 336x198; underline window rect matches editor. Notepad: DPI 96, doc rect 162,231,948x430; hover point hits the document HWND; card 336x198; hover scan opens the card.
- Default `backgroundThrottling` is kept for the card window. No 1 px resize workaround is used.
- Stationary-pointer hover could fail before build14 (QA build13 E2 failed twice and E8 once). Build14 cursor reconciliation fixed it: QA build14 E2 and E8 passed in both edge runs, and all 105 mixed actions had 0 hover misses. One early-click miss occurred in the build13 independent run; build14 adds card topmost re-assert after show and QA build14 had 0 click misses, including fast click E6.

## Real-editor limitation (explicit)
- Windows PowerShell ISE 5.1 script pane: NOT SUPPORTED on this build. Probe on build12 showed the editor is an `Edit` class `WpfTextView` with hwnd 0; setup text pasted exactly and a .NET Framework UIA client read 63 characters via TextPattern, ValuePattern, and `FocusedElement`, but the installed .NET 8 sidecar read `textLen=0` from both patterns even on a fresh focused element (same element compare=True; the console `WpfTextView` was readable). No underline or card opened in ISE (I1-I3 0/3). The read path was not changed after that probe, so ISE was not re-run on build14. Notepad remains the verified representative real Windows editor; ISE is a documented gap, not a pass.

## Remaining gaps / blocked items
- NuLL commit `26657fd388c19fe22c75a971394315abcd457af5`: BLOCKED. The private Gitea is unreachable from this environment and no host/credentials are available. It was not integrated, cherry-picked, or reviewed; the private Gitea gap stays explicit.
- Windows PowerShell ISE script pane: NOT SUPPORTED (evidence above).
- No merge, publish, release, push, or production change was done.
