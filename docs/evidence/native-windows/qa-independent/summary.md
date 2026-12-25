# Independent final-artifact QA — build12

- Date: 2026-12-25, 12:24–12:50 UTC.
- Artifact: `/tmp/share-http/Pencraft-Setup.exe`
  - SHA256: `0205a5e7d73bdbcb061587599155208ddfa8cc00a9fdfa995b759f9b58f3d7ec`
  - Size: 216647325 bytes
- Installed sidecar verified before and after reinstall:
  - `%LOCALAPPDATA%\Programs\Pencraft\resources\pencraft-uia.exe`
  - SHA256: `B51BCC4A5BA864147C90F65B1379BCDDFB779E3C849ACAB1C9C0B99672BC84DE`
- Environment: isolated Windows 11 test VM, fixture `Pencraft Editor Fixture` (Editor A RichEdit, Editor B Edit, Password protected field), installed app started from the exact artifact. QA scripts are independent of the main agent's `stress.ps1`, `hover.ps1`, and `specials3.ps1`.

## Result: PASS

### 1. Mixed real GUI actions (105 recorded actions, all PASS)

Each action used real mouse input or UIAutomation `InvokePattern` on the live card, exact text readback, card-closed check, and Ctrl+Z undo readback.

| Log | Actions | Pass | Fail | Hover misses | Accept mouse | Accept UIA | Fix sentence mouse | Fix sentence UIA |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| qa1.log | 30 | 30 | 0 | 0 | 8 | 7 | 7 | 8 |
| qa2.log | 25 | 25 | 0 | 0 | 7 | 6 | 6 | 6 |
| qa3.log | 25 | 25 | 0 | 0 | 7 | 6 | 6 | 6 |
| qa4.log | 25 | 25 | 0 | 0 | 7 | 6 | 6 | 6 |
| **Total** | **105** | **105** | **0** | **0** | **29** | **25** | **25** | **26** |

UIA InvokePattern button names observed included `Accept` and `Fix sentence (2)`; every invocation changed the expected text, closed the card, and undid exactly.

### 2. Edge interactions (8 checks, all PASS)

Log: `qa_extra.log`

- E1 stale typing while a card is open: PASS. Card closed; text exact `X Teh ...`.
- E2 field switch A to B: PASS. Card A closed on focus switch; A unchanged; card B opened; Accept changed B exactly; undo restored B.
- E3 protected password field: PASS. No underline over the password field and no card opened; no edit.
- E4 repeated corrections, mouse: PASS. Fix sentence then Accept on the same field without retyping; two exact undos.
- E5 repeated corrections, UIA InvokePattern: PASS. `Fix sentence (2)` then `Accept`; two exact undos.
- E6 fast click as soon as the card opens: PASS. Exact text, closed card, exact undo.
- E7 delayed click after 2 s with card open: PASS. Exact text, closed card, exact undo.
- E8 delayed stale typing (1.5 s after card opens): PASS. Card closed; text exact `X Teh ...`.

### 3. Restart (2 cycles, PASS)

Log: `qa_restart.log`

- Cycle 1: stopped all Pencraft/pencraft-uia processes (remaining=0), started app (4 processes), setup text exact, card Accept exact, card closed, undo exact. PASS.
- Cycle 2: same checks. PASS.

### 4. Uninstall / reinstall with exact artifact (PASS)

Log: `qa_reinstall.log`

- Downloaded installer hash matched `0205A5E7...7EC`; size 216647325.
- Before uninstall: app exe present; installed sidecar hash matched `B51BCC4A...84DE`.
- Uninstaller exit 0; app exe gone, sidecar gone, install directory removed.
- Reinstall exit 0; app exe present; sidecar hash matched `B51BCC4A...84DE`.
- Post-reinstall app started (4 processes); card Accept exact, card closed, undo exact. PASS.

### Totals

- 105 recorded mixed card actions: 105 pass, 0 fail, 0 hover misses.
- 7 additional card actions in edge checks (field switch, two mouse repeated corrections, two UIA repeated corrections, fast, delayed): all pass.
- 2 restart card actions and 1 post-reinstall card action: all pass.
- Total real card actions in this independent run: 115, with exact readback and correct undo for every card action; zero unexplained failures.
- Raw logs and the exact PowerShell scripts used are in this directory.
