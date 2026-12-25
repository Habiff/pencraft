# Independent final-artifact QA — build16

- Date: 2026-12-25, 17:03–17:45 UTC.
- Artifact: `/tmp/share-http/Pencraft-Setup.exe`
  - SHA256: `6B3700CC7279EA5523A8A502A09E24FA91FC9738E0B3FB94DEEAC83C88002851`
  - Size: 216645606 bytes
- Installed sidecar (verified before reinstall, after reinstall, and in post-reboot startup):
  - `%LOCALAPPDATA%\Programs\Pencraft\resources\pencraft-uia.exe`
  - SHA256: `9F07C64F6699D42B33209E82C6185AD3EDD9221946A907A28A04811FDE553051`
  - Size: 65898275 bytes
- Environment: isolated Windows 11 test VM, fixture `Pencraft Editor Fixture` (Editor A RichEdit, Editor B Edit, Password protected field), installed app started from the exact build16 artifact.
- Scripts are independent of the main agent's `stress.ps1`, `hover.ps1`, and `specials3.ps1`. `qa_common.ps1`, `qa1.ps1`..`qa4.ps1`, `qa_extra.ps1`, `qa_restart.ps1`, `qa_reinstall.ps1`, and `post-reboot-check.ps1` were copied from the build14 independent QA set into this folder and run fresh on build16; `qa_reinstall.ps1` expected hashes were updated to build16. `post-reboot-start.ps1` is a small startup helper added for the post-reboot check. All result logs in this folder are newly produced on build16.

## Result: PASS

### 1. Mixed real GUI actions — 105/105 PASS

Raw logs: `qa1.log`, `qa2.log`, `qa3.log`, `qa4.log`.
Independent count check: 105 action lines, 105 with `exact=True closed=True undo=True result=PASS`, 0 failures, 0 hover misses.

| Log | Actions | Pass | Fail | Hover misses | Accept mouse | Accept UIA | Fix sentence mouse | Fix sentence UIA |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| qa1.log | 30 | 30 | 0 | 0 | 8 | 7 | 7 | 8 |
| qa2.log | 25 | 25 | 0 | 0 | 7 | 6 | 6 | 6 |
| qa3.log | 25 | 25 | 0 | 0 | 7 | 6 | 6 | 6 |
| qa4.log | 25 | 25 | 0 | 0 | 7 | 6 | 6 | 6 |
| **Total** | **105** | **105** | **0** | **0** | **29** | **25** | **25** | **26** |

Every action used real mouse input or UIAutomation `InvokePattern` on the live card, exact text readback, card-closed verification, and Ctrl+Z undo readback. UIA button names observed included `Accept` and `Fix sentence (2)`.

### 2. Edge interactions — 8/8 PASS in two runs

Raw logs: `qa_extra-run1.log` (17:17:48 UTC), `qa_extra-run2.log` (17:20:41 UTC).

Both runs passed all eight checks (each log has 8 `CHECK ... result=PASS` lines, 0 failed):
- E1 stale typing while a card is open: PASS.
- E2 field switch A to B (card closes on switch, A unchanged, B exact, undo exact): PASS.
- E3 protected password field (no underline, no card, no edit): PASS.
- E4 repeated corrections, mouse (two exact actions, two exact undos): PASS.
- E5 repeated corrections, UIA InvokePattern (`Fix sentence (2)` then `Accept`, two exact undos): PASS.
- E6 fast click as soon as the card opens: PASS.
- E7 delayed click after 2 s with the card open: PASS.
- E8 delayed stale typing: PASS.

### 3. Restart — 2/2 cycles PASS

Raw log: `qa_restart.log` (17:23:36 UTC).

- Cycle 1: remaining Pencraft processes before start = 0, processes after start = 4, card action exact, card closed, undo exact. PASS.
- Cycle 2: remaining = 0, processes after start = 6, card action exact, card closed, undo exact. PASS.

### 4. Uninstall / reinstall with exact artifact — PASS

Raw log: `qa_reinstall.log` (17:25:19 UTC).

- Downloaded installer hash matched `6B3700CC7279EA5523A8A502A09E24FA91FC9738E0B3FB94DEEAC83C88002851`, size 216645606.
- Before uninstall: app exe present; installed sidecar hash matched `9F07C64F6699D42B33209E82C6185AD3EDD9221946A907A28A04811FDE553051`.
- Uninstaller exists, exit 0; app exe gone, sidecar gone, install directory gone.
- Reinstall exit 0; app exe present; sidecar hash matched `9F07C64F6699D42B33209E82C6185AD3EDD9221946A907A28A04811FDE553051`.
- Post-reinstall app started (4 processes); card mouse Accept exact, card closed, undo exact. PASS.
- Summary line: `QA-REINSTALL SUMMARY result=PASS setupMatch=True appGone=True uiaGone=True installExit=0 uiaMatch=True action=True`.

### 5. Post-reboot check — 3/3 mixed actions PASS

Raw logs: `post-reboot-start.log` (17:43:45 UTC), `post-reboot-check.log` (17:44:44 UTC); scripts: `post-reboot-start.ps1`, `post-reboot-check.ps1`.

- Reboot note: `Restart-Computer -Force` was issued at 17:28 UTC. The VM stayed at the TianoCore boot splash with WinRM unavailable for over 9 minutes. A QMP `system_reset` hard reset was issued at 17:38 UTC; Windows booted (LastBootUpTime 17:38:14 UTC). This was a VM firmware/boot stall, not an application failure. The tester console session was signed in, the `PencraftFixture` task was started, and the installed app was started from `%LOCALAPPDATA%\Programs\Pencraft\Pencraft.exe`.
- `post-reboot-start.log`: `appExe=True`, `uiaExists=True`, sidecar hash `9F07C64F6699D42B33209E82C6185AD3EDD9221946A907A28A04811FDE553051`, size 65898275, `fixtureBefore=True`, `procs=4`, `uiaProcs=1`, `fixture=True`, runner session 1.
- `post-reboot-check.log` (5 Pencraft processes observed, fixture present):
  - Mouse Accept: exact, card closed, undo exact. PASS.
  - UIA InvokePattern Fix sentence (`Fix sentence (2)`): exact, card closed, undo exact. PASS.
  - Repeated correction (UIA `Fix sentence (2)` then UIA `Accept` without retyping): both exact, card closed after each, both undos exact. PASS.
  - Summary line: `POSTREBOOT SUMMARY result=PASS actions=3 pass=3 fail=0`.

## Files

- Scripts: `qa_common.ps1`, `qa1.ps1`, `qa2.ps1`, `qa3.ps1`, `qa4.ps1`, `qa_extra.ps1`, `qa_restart.ps1`, `qa_reinstall.ps1`, `post-reboot-start.ps1`, `post-reboot-check.ps1`.
- Raw logs: `qa1.log`, `qa2.log`, `qa3.log`, `qa4.log`, `qa_extra-run1.log`, `qa_extra-run2.log`, `qa_restart.log`, `qa_reinstall.log`, `post-reboot-start.log`, `post-reboot-check.log`.
- No application source was modified. No application text mismatch, wrong-field write, undo error, or hash mismatch was observed.
