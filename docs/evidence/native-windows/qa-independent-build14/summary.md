# Independent final-artifact QA — build14

- Date: 2026-12-25, 15:26–15:58 UTC.
- Artifact: `/tmp/share-http/Pencraft-Setup.exe`
  - SHA256: `0DA547920D9C74D7601B9C07277ECE8939C0D87B0CF3D75DC00946B468098C45`
  - Size: 216647270 bytes
- Installed sidecar (verified before reinstall, after reinstall, and in post-reboot check):
  - `%LOCALAPPDATA%\Programs\Pencraft\resources\pencraft-uia.exe`
  - SHA256: `AD5F9231A42097A37ECF7144535A5DD8B879A761606AF64A190C8B50055E7F03`
  - Size: 65898499 bytes
- Environment: isolated Windows 11 test VM, fixture `Pencraft Editor Fixture` (Editor A RichEdit, Editor B Edit, Password protected field), installed app started from the exact build14 artifact.
- Scripts are independent of the main agent's `stress.ps1`, `hover.ps1`, and `specials3.ps1`. `qa1.ps1`..`qa4.ps1`, `qa_common.ps1`, `qa_extra.ps1`, `qa_restart.ps1`, `qa_reinstall.ps1` were run against build14; `qa_reinstall.ps1` expects installer hash `0DA547920D9C74D7601B9C07277ECE8939C0D87B0CF3D75DC00946B468098C45` and sidecar hash `AD5F9231A42097A37ECF7144535A5DD8B879A761606AF64A190C8B50055E7F03`.
- Note: the cloud runner restarted at 15:46 UTC during the prior QA pass. The mixed-action, edge and restart logs were already complete on the VM and were copied to this folder. The interrupted reinstall log was replaced by a full reinstall run completed at 15:57 UTC, followed by a post-reboot check.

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

Raw logs: `qa_extra-run1.log` (15:37:19 UTC), `qa_extra-run2.log` (15:40:14 UTC); `qa_extra.log` is the same 8/8 result.

Both runs passed all eight checks:
- E1 stale typing while a card is open: PASS.
- E2 field switch A to B (card closes on switch, A unchanged, B exact, undo exact): PASS.
- E3 protected password field (no underline, no card, no edit): PASS.
- E4 repeated corrections, mouse (two exact actions, two exact undos): PASS.
- E5 repeated corrections, UIA InvokePattern (`Fix sentence (2)` then `Accept`, two exact undos): PASS.
- E6 fast click as soon as the card opens: PASS.
- E7 delayed click after 2 s with the card open: PASS.
- E8 delayed stale typing: PASS.

### 3. Restart — 2/2 cycles PASS

Raw log: `qa_restart.log` (15:43:09 UTC).

- Cycle 1: remaining Pencraft processes before start = 0, processes after start = 4, card action exact, card closed, undo exact. PASS.
- Cycle 2: remaining = 0, processes after start = 6, card action exact, card closed, undo exact. PASS.

### 4. Uninstall / reinstall with exact artifact — PASS

Raw log: `qa_reinstall.log` (15:54:24–15:57 UTC). Transcript: `runner-qa-reinstall.log` on the VM.

- Downloaded installer hash matched `0DA547920D9C74D7601B9C07277ECE8939C0D87B0CF3D75DC00946B468098C45`, size 216647270.
- Before uninstall: app exe present; installed sidecar hash matched `AD5F9231A42097A37ECF7144535A5DD8B879A761606AF64A190C8B50055E7F03`.
- Uninstaller exists, exit 0; app exe gone, sidecar gone, install directory gone.
- Reinstall exit 0; app exe present; sidecar hash matched `AD5F9231A42097A37ECF7144535A5DD8B879A761606AF64A190C8B50055E7F03`.
- Post-reinstall app started (4 processes); card mouse Accept exact, card closed, undo exact. PASS.
- Summary line: `QA-REINSTALL SUMMARY result=PASS setupMatch=True appGone=True uiaGone=True installExit=0 uiaMatch=True action=True`.

### 5. Post-reboot check — 3/3 mixed actions PASS

Raw log: `post-reboot-check.log` (15:57:22 UTC); script: `post-reboot-check.ps1`.

After the runner restart/VM reboot, the reinstalled app was started (7 Pencraft processes observed) with the fixture present:
- Mouse Accept: exact, card closed, undo exact. PASS.
- UIA InvokePattern Fix sentence (`Fix sentence (2)`): exact, card closed, undo exact. PASS.
- Repeated correction (UIA `Fix sentence (2)` then UIA `Accept` without retyping): both exact, card closed after each, both undos exact. PASS.
- Summary line: `POSTREBOOT SUMMARY result=PASS actions=3 pass=3 fail=0`.

## Files

- Scripts: `qa_common.ps1`, `qa1.ps1`, `qa2.ps1`, `qa3.ps1`, `qa4.ps1`, `qa_extra.ps1`, `qa_restart.ps1`, `qa_reinstall.ps1`, `post-reboot-check.ps1`, `e2probe*.ps1` (legacy probes from build13 copied for reference; not used in build14 results).
- Raw logs: `qa1.log`, `qa2.log`, `qa3.log`, `qa4.log`, `qa_extra-run1.log`, `qa_extra-run2.log`, `qa_extra.log`, `qa_restart.log`, `qa_reinstall.log`, `post-reboot-check.log`.
- No application source was modified. No application text mismatch, wrong-field write, undo error, or hash mismatch was observed.
