# Build17 VM driver scripts

These are the PowerShell scripts used in the isolated Windows 11 VM to produce the raw logs in `../`. They are archived for reproducibility; paths assume `C:\PencraftTest\ui.ps1` and the standard VM layout (`C:\PencraftTest\logs`, `C:\PencraftTest\state.txt`).

| Script | Log it produces / role |
| --- | --- |
| `ui.ps1` | Shared UIA/input helpers, dot-sourced by the other scripts. |
| `installfix.ps1` | Downloads the fixed installer, checks SHA256, silent install, hash verification (`install-fixed.log`). |
| `compatfix125.ps1` | 125% Notepad compatibility: geometry, D1 mouse Accept, D2 keyboard noactivate, D3 UIA Fix sentence, D4 repeated correction (`compat-125-notepad.log`). |
| `compatdpi.ps1` | Same compatibility script at 100% (`compat-100-notepad.log`). |
| `notepad.ps1` | 100% real Notepad suite, 7 actions with undo (`notepad-100.log`). |
| `specials3.ps1` | 100% S1–S6 safety checks (`specials-100.log`). |
| `qa16-qa_restart.ps1` | 100% restart, 2 mouse Accept cycles with undo (`restart-100.log`). |
| `qafix-qareinstall.ps1` | Exact installer hash, uninstall, reinstall, post-install action (`reinstall-100.log`). |
| `restartappfix.ps1` | Restarts the installed Pencraft app/sidecar between runs (`restartappfix.log`). |
| `dpirun.ps1`, `dpiops.ps1` | Interactive-session scheduled-task wrapper for DisplayConfig DPI info/set commands (`dpi.log`). |
| `wr.py` | Host-side WinRM PowerShell runner used to launch scripts/poll state and read logs. |

Note: `compatfix125.ps1` / `compatdpi.ps1` capture the UIA button name before Invoke; the first 125% run showed `Fixing…` because the earlier helper read the name after Invoke. That was a probe timing label only; exact text, close, and undo already passed. The archived raw 125% log is from the rerun with the corrected probe (`pass=3 fail=0 notSupported=1 hoverMiss=0`).
