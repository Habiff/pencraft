# Final candidate 2.2.0 Windows installed-build results (2026-12-25)

Label: VERIFIED on the isolated Windows 11 VM (QEMU, user `tester`) unless a line says otherwise. Host suites were run on the final source worktree. No production change, merge, publish, or release was done.

This report covers **build16 only**, the final artifact. Results for `c2bfe15f`, `d75b2b43`, build9, build11, build12, build13, build14, and build15 are not carried forward as final-artifact evidence.

## Final artifact (build16)
- Installer `desktop/release/Pencraft-Setup.exe`: sha256 `6b3700cc7279ea5523a8a502a09e24fa91fc9738e0b3fb94deeac83c88002851`, 216,645,606 bytes. One final installer was built from this worktree; this exact file was installed, uninstalled, reinstalled, and boot-checked on the VM.
- Installed sidecar `resources/pencraft-uia.exe`: sha256 `9f07c64f6699d42b33209e82c6185ad3edd9221946a907a28a04811fde553051`, 65,898,275 bytes.
- Trace stays opt-in (`PENCRAFT_TRACE=1` / `PENCRAFT_UIA_TRACE`), off in normal use.

## Defects fixed in this pass (from a6a9687)
1. **Consecutive corrections in the same unchanged field**: read-back and stale invalidation, revision refresh, stable field identity, remaining-issue update, and next correction without retyping (`live-session.ts`, sidecar). Accept and Fix-sentence share exact read-back verification.
2. **Intermittent UIA `InvokePattern` activation**: during an Invoke transition `GetForegroundWindow()` can be 0 briefly while the tracked edit still owns keyboard focus. One bounded guard (`FieldFocusOkForEdit` with 1000 ms empty-foreground grace and same-control/Win32-or-UIA keyboard-focus checks) is now used consistently in both replace guards, the focus-restore check, the post-Select check, and every typing-chunk check. Real foreground loss, focus on another control, expired grace, password fields, and target mismatch are rejected with an actionable error. Failed native verification returns an error and never retries a blind replacement.
3. **Latent sidecar request loss**: the stdin reader queued work items that captured the mutable loop variable `line`. Under load one request could be skipped and another run twice (observed as a 7 s timeout on a second correction in Notepad during build15 testing). The reader now captures each line in a local before queueing. Verified on build16 (Notepad N4 and independent QA repeated corrections pass).
4. **Text read safety**: `ReadText` canonicalizes the trailing RichEdit `\r`, falls back to that same element's ValuePattern when TextPattern is empty, excludes selection layers, and never substitutes `AutomationElement.FocusedElement` from another control. This removed a cross-field read risk found in review. Exact `VerifyReplaced` checks remain.
5. **Hover miss and overlay geometry**: underline/card geometry, DPI, and hit-testing were inspected; the overlay can appear under a still pointer so no pointer-move event reaches it. Main now reconciles hover from the real cursor every 80 ms, prioritizes the visible card, and only synthesizes underline hover when the cursor is inside the visible underline window bounds. The card keeps the default `backgroundThrottling` and re-asserts topmost after show. Real editor geometry was checked on build16 (below). High-DPI scaling above 100% was not tested.

## Results on the exact build16 artifact (fresh runs)

### Host suites (final source worktree)
Raw transcript: `final-build16-host-suites.log`; raw browser/held-out logs: `final-build16-browser.log`, `final-build16-heldout.log`.
- `npx tsc --noEmit`: exit 0.
- `tests/native/check-live-native.ts`: 28 passed, 0 failed.
- `node scripts/run-tests.mjs`: 18 of 18 suites passed.
- `node scripts/check-versions.mjs`: 33 pass, 0 fail.
- Browser extension matrix (`PENCRAFT_PLAYWRIGHT=/tmp/pw node tests/browser/run.mjs`): 76/76 checks passed, 0 failed.
- Held-out corpus and security canaries (`sh tests/heldout/run.sh`): exit 0; English P=1.00, R=1.00, F1=1.00, FP=0, missed=0, clean=64/64; security canaries 26/26 passed.

### Independent QA on the installed build16 (VERIFIED)
Evidence folder: `qa-independent-build16/`; raw logs `qa1.log`..`qa4.log`, `qa_extra-run1.log`, `qa_extra-run2.log`, `qa_restart.log`, `qa_reinstall.log`, `post-reboot-start.log`, `post-reboot-check.log`; summary in `summary.md`. These scripts are independent of the main agent's `stress.ps1`, `hover.ps1`, and `specials3.ps1`; all result logs are fresh on build16.

- Mixed real GUI actions: **105/105 PASS**, 0 fail, 0 hover misses. Breakdown: Accept mouse 29, Accept UIA InvokePattern 25, Fix sentence mouse 25, Fix sentence UIA InvokePattern 26. Every action checked exact text readback, card closed, and exact Ctrl+Z undo.
- Edge interactions: **8/8 PASS in two runs** (E1 stale typing, E2 field switch A to B, E3 protected password field with no underline/card/edit, E4 repeated mouse corrections, E5 repeated UIA corrections, E6 fast click, E7 delayed click, E8 delayed stale typing).
- Restart: **2/2 cycles PASS**, each with exact action and exact undo after restart. Process counts after start: 4 (cycle 1), 6 (cycle 2), 0 remaining before start.
- Uninstall/reinstall with the exact installer: setup hash matched `6b3700cc...02851`, uninstaller exit 0 and app/sidecar/install folder removed; reinstall exit 0; installed sidecar hash matched `9f07c64f...553051`; post-reinstall mouse Accept exact with card closed and exact undo.
- Post-reboot check after runner restart/VM reboot: **3/3 PASS** (mouse Accept, UIA Fix sentence, repeated correction with UIA Fix sentence then UIA Accept without retyping; all exact and undo exact). Caveat: the soft Windows restart stalled at the TianoCore boot splash for over 9 minutes; a QMP `system_reset` hard reset recovered the VM (Windows booted, LastBootUpTime 17:38:14 UTC), then the fixture and installed app (hash-verified) were started before the check. This was a VM firmware/boot stall, not an application failure.

### Main-agent VM suites on build16 (VERIFIED)
- UIA stress (`final-build16-stress.log`): **28/28 PASS, 0 fail, hoverMiss=0**. 24 UIA InvokePattern actions alternating pointer over underline vs card button (`Accept`/`Fix sentence`), plus 4 repeated-correction sequences (UIA Fix sentence then hover `teh`, UIA/mouse Accept), each with exact readback and undo. Mouse coverage is in the independent QA logs above.
- Special checks (`final-build16-specials.log`): S1 stale typing PASS, S2 protected password PASS, S3 repeated corrections PASS, S4 focus switch PASS, S5 cross-field PASS, S6 UIA Accept PASS.
- Multiple errors in one field (`final-build16-h2check.log`): two sequential Accept actions in Editor A without retyping, both exact text and card closed; first card rect 8,150,336x198, second card rect 408,150,336x198.
- Real Windows editor matrix, Windows 11 Notepad (`final-build16-notepad.log`): **7/7 PASS, 0 fail, hoverMiss=0**. Document class `RichEditD2DPT`, dpi 96, underline/doc rect 162,231,948x430, card 336x198; hover scan opens the card at word points (for example 175,241) and hits doc HWND 132132; N1 mouse Accept exact+undo, N2 mouse Fix sentence exact+undo, N3 UIA Fix sentence exact+undo, N4 repeated corrections (UIA Fix sentence then hover `teh`, UIA Accept) exact+undo2.

### Geometry, DPI, and hit-testing (VERIFIED on build16, 96 DPI only)
- Fixture: screen 1280x800, DPI 96; fixture window 40,40,1040x760; Editor A rect 68,115,990x195; underline window rect matches editor (68,115,990x195); hover point WindowFromPoint returns the RichEdit child HWND; card 336x198; hover scan opens the card.
- Notepad: DPI 96, doc rect 162,231,948x430; hover point hits the RichEdit document HWND; underline rect matches doc; card 336x198.
- Hover misses observed on build13 (stationary-pointer E2/E8 and one early click) are covered on build16: cursor reconciliation only runs over the visible underline bounds or visible card, card hover has priority, and all 105 QA actions plus 28 stress and 7 Notepad actions completed with 0 hover misses and 0 early-click failures.

## Explicit limitations (not passes)
- **Windows PowerShell ISE 5.1 script pane: NOT SUPPORTED.** Probe on build12 showed the editor is an `Edit` class `WpfTextView` with hwnd 0; setup text pasted exactly and a .NET Framework UIA client read 63 characters, but the installed .NET 8 sidecar read empty text from that same element's TextPattern and ValuePattern (fresh element compare=True), and no underline or card opened (I1-I3 0/3). The cross-field fallback removal does not change that: the empty text came from the tracked element itself. ISE was not re-run on build16. Notepad is the verified real Windows editor; ISE remains an explicit gap.
- **High-DPI scaling above 100% and multi-monitor layouts: NOT TESTED.** All build16 VM evidence is at 96 DPI on a single 1280x800 display. DIP conversion uses `screen.screenToDipRect`; only the 100% path is exercised by the VM evidence.
- Only one real Windows editor (Windows 11 Notepad) is verified; fixture editors are WinForms RichEdit/Edit controls.

## Blocked items
- NuLL commit `26657fd388c19fe22c75a971394315abcd457af5`: **BLOCKED**. The private Gitea is unreachable from this environment and no host/credentials are available. It was not integrated, cherry-picked, or reviewed; the private Gitea gap stays explicit.
- No merge, publish, release, push, or production change was done.
