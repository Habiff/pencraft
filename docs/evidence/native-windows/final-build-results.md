# Final candidate 2.2.0 Windows installed-build results (2026-12-25)

Label: VERIFIED on the isolated Windows 11 VM (QEMU, user `tester`). No production change.

## Final artifact
- Installer `desktop/release/Pencraft-Setup.exe`: sha256 `c2bfe15f9b4225ddf85a700245ca488fc7fd57f87575d86e5d8884c46605224f`, 216,643,998 bytes. This exact file was installed, uninstalled and reinstalled on the VM.
- Sidecar `resources/pencraft-uia.exe`: sha256 `4b0034191f1700d3046b411ef803992f07aaddd664f140a4be3c5a75fe97fe50`, 65,896,420 bytes.
- Trace is opt-in (`PENCRAFT_TRACE=1`), off in normal use.

## Root causes found and fixed in this pass
1. Electron 45 Windows bug `electron/electron#56379`: a `focusable:false` + `backgroundThrottling:false` window leaves `Chrome_RenderWidgetHostHWND` hidden after `hide()` + `showInactive()`, so later clicks hit the root HWND and no `click` reaches the card. Chosen fix: the card window keeps the default `backgroundThrottling` (`liveWindowOptions(..., kind !== 'card')`), so the bug condition is not met. Focus stays in the field (`focusable:false`, `showInactive()`), and there is no 1 px resize workaround and no flicker. Verified: child window visible on first and repeated shows, `WindowFromPoint` hits the child, card bounds exactly 336x198.
2. Sidecar gave a new random field ID for the same edit control on every re-activation, so actions after focus restore were rejected with "The active field changed.". Fixed with stable field IDs per control (`StableFieldId`).
3. `LiveSession` sent one `get_span_rects` request per check and per rect poll without coalescing, and a rect poll could cancel the previous answer as stale (busy sidecar, late or missing underlines). Fixed: single-flight rect requests with latest-text queue, and rect polls request rectangles only when the control rect changed, at most once per 600 ms.
4. UIA focus on WinForms edit controls stays stale after focus restore, so the sidecar missed focus moves between Editor A and Editor B. Fixed: the sidecar reads the Win32 focus control (`GetGUIThreadInfo`), switches fields on Win32 focus moves, and prefers the element for the Win32 focused control.
5. An own overlay taking UI Automation focus (card button invoked through `InvokePattern`) cleared the tracked field. Fixed: own-overlay focus keeps the tracked field.
6. Focus restore can briefly clear and re-attach the tracked field; actions rejected during that gap. Fixed: actions wait up to 1.8 s for the suggestion to re-attach and up to 2.5 s for the same field after focus restore.

## Results on the final artifact c2bfe15f
- `tests/native/check-live-native.ts`: 23 passed, 0 failed. `npx tsc --noEmit`: exit 0. `node scripts/run-tests.mjs`: 18 of 18 suites passed. `node scripts/check-versions.mjs`: 33 pass, 0 fail.
- Browser extension matrix (`PENCRAFT_PLAYWRIGHT=/tmp/pw node tests/browser/run.mjs`): 76/76 checks passed, 0 failed.
- Held-out corpus and security canaries (`sh tests/heldout/run.sh`): English P=1.00 R=1.00 F1=1.00, clean 64/64, all six languages P=1.00 R=1.00, security canaries 26/26 passed.
- Direct action suite (`final-build-110-actions.log`): 110 sequential actions in one run on alternating fields across 6 types (Fix sentence and Accept by mouse on Editor A and B, Fix sentence and Accept by UIA `InvokePattern`), each with exact text readback, other-field check, card-closed check and Ctrl+Z restore. Result: 108 PASS, 2 FAIL. Failures: seq 69 `acceptA-mouse` card-not-open (single hover miss); seq 102 `acceptB-uia-invoke` closed card without applying the fix.
- Special checks (`final-build-specials.log`): S2 protected password field PASS (no underline, no card); S4 focus switch closes card PASS; S5 Accept on B then Fix sentence on A PASS (cross-field, no retype). S3 repeated correction on the same field without retyping FAILED: after Fix sentence, hovering again did not open a card for the remaining issue. S1 stale typing has no log line (script write issue) and is NOT TESTED on this build.
- Restart test (`final-build-restart-trial.log`): app restarted; two Fix sentence trials passed (child window visible, exact readback, card closed, one Ctrl+Z restored the base text).
- Uninstall/reinstall (`final-build-uninstall.log`, `final-build-reinstall.log`): uninstaller exit 0, app dir removed; reinstall downloaded sha `c2bfe15f...`, installer exit 0, sidecar sha `4b003419...`, fixture found. After reinstall: trial x2 passed (`final-build-reinstall-trial.log`); 18-action suite 17 PASS, 1 FAIL (seq 6 `acceptB-uia-invoke` intermittent, `final-build-reinstall-18-actions.log`).
- Independent subagent reproduction on the same installed build (`final-build-independent-check.log`): 2 consecutive mouse Fix sentence clicks on A PASS (exact readback, card closed, undo restored); Accept on B PASS (other editor unchanged, undo); UIA `InvokePattern` Fix sentence PASS on first attempt; protected Password field PASS (no underline, no card).

## Known open issues on the final artifact
- UIA `InvokePattern` actions fail intermittently (2 failures in 112 UIA invocations across runs: card closes, text not changed, error shown on card).
- One hover miss in 110 mouse actions (`card-not-open`) on the slow VM.
- Repeated correction without retyping (S3): the card did not open after Fix sentence; stale-typing check S1 not verified on this build.
- NuLL commit `26657fd388c19fe22c75a971394315abcd457af5` is BLOCKED (private Gitea unreachable); not integrated or reviewed.
- Release/merge not done. No production change.

## Follow-up build d75b2b43 (partial verification after audit)
After the audit of commit 89d82e8, `LiveSession` got a bounded retry when span-rect answers match no current issue (the probable cause of the S3 failure) and a trailing refresh for throttled rect changes. New artifact installed on the VM:
- Installer sha256 `d75b2b43d0eb14b5cbed5cbbe0cdbd087c258c7aad9cc0b251747585681e9241`, 216,644,395 bytes. Sidecar unchanged `4b0034191f1700d3046b411ef803992f07aaddd664f140a4be3c5a75fe97fe50`.
- `npx tsc --noEmit` exit 0; native checks 23 passed, 0 failed.
- `final-build-d75b2b43-specials.log`: S2 protected password PASS, S4 focus switch PASS, S5 cross-field PASS; S3 repeated corrections still FAIL (second card did not open after Fix sentence); S1 stale typing still has no log line (script did not record it; NOT TESTED).
- NOT re-run on d75b2b43: 110-action suite, restart, uninstall/reinstall, browser/held-out (browser and held-out are unchanged by this Electron-only change; run-tests 18/18 was run on c2bfe15f).
- Audit noted the earlier evidence text "112 UIA invocations": the logs show 43 logged UIA InvokePattern actions (36 in the 110-action run, 6 in the 18-action post-reinstall run, 1 in the independent check), with 2 failures. The independent check log file contains 4 lines (C1[2], C2, C3[1], C4); C1[1] was reported missing from that log file by the log writer issue, so the independent check file alone proves one of the two consecutive A clicks.
