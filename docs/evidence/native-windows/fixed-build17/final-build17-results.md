# Final candidate 2.2.0 Windows results — build17 high-DPI fix (2026-12-25)

Label: VERIFIED on the isolated Windows 11 VM (QEMU, user `tester`) unless a line says otherwise. No production change, merge, publish, release, push, or spend was done. Build16 logs and report are unchanged.

## Scope of build17 verification

Build17 is a focused re-verification of the high-DPI fix, not a full rerun of every build16 suite.

- **Build17 exact artifact checks:** installer hash/install, 125% Notepad compatibility, 100% compatibility, 100% Notepad, specials S1–S6, restart 2/2, uninstall/reinstall plus post action, `tsc`, host `npm test` 18/18 suites, native 28/0, heldout/version/security checks.
- **Build16-only evidence (NOT rerun on build17):** 105/105 independent mixed GUI actions, 28/28 UIA stress suite, browser extension 76/76 checks, build16 h2check and post-reboot checks. Build17's native 28/0 is the live-native test suite, not the build16 28-action UIA stress suite. Build16 report and raw logs remain unchanged for those results.

## Build16 compatibility pass found one reproducible high-DPI defect

Build16 (`5dabade`) passed 100% tests but failed at 125% DPI (recorded during the defect run; the raw build16 125% log was overwritten and not retained; build16 logs are unchanged):

- Notepad document rect: `136,221,944x393`, DPI 120.
- Pencraft underline window: `109,178,757x315`, DPI 120. This matches the document rect scaled by 1/1.25 with underline overlay padding/rounding (`944×393 -> 757×315`; `136,221 -> 109,178`): DIP values were used as physical pixels.
- Hovering the real word did not open the card. The card opened at a shifted point near `136,202`, with a wrong anchor.
- Root cause: the UIA sidecar already divides physical UIA rectangles by `dpi / 96` in `BuildRects` and `HandleSpanRects` and returns DIPs. Build16 `desktop/electron/main.ts` then called `physicalToDipRect` / `displayState` and divided the same rectangles again via `screen.screenToDipRect`. At 100% the scale is 1 so the tests could not see it; at 125% all overlay geometry was 0.8x and shifted.
- Fix (only this defect): remove the second conversion in `main.ts` and consume the sidecar DIP rectangles unchanged; update the matching native-source assertions in `tests/native/check-live-native.ts` to require sidecar DIP output and no main-side double conversion.

## Fixed artifact (build17)

- Installer `desktop/release/Pencraft-Setup.exe`: sha256 `eeba2280821b04b55f10cddd54b0e2a95fd7f31d67fa9e0b6d3ea5ec8cc24a00`, 216,645,581 bytes.
- This exact installer was downloaded to the VM, hash-checked, installed silently, uninstalled, and reinstalled (`install-fixed.log`, `reinstall-100.log`).
- Installed sidecar `resources/pencraft-uia.exe`: sha256 `9f07c64f6699d42b33209e82c6185ad3edd9221946a907a28a04811fde553051`, 65,898,275 bytes (unchanged; sidecar source was not modified).
- Installed `resources/app.asar`: sha256 `e395318954268c28cc59791b28fa7f86eca342a58033a462bca6c3227f3e810d`, 2,532,248 bytes.
- Build16 installer preserved unchanged at `/tmp/share-http/Pencraft-Setup-build16.exe` and `/tmp/Pencraft-Setup-build16.exe` (sha256 `6b3700cc7279ea5523a8a502a09e24fa91fc9738e0b3fb94deeac83c88002851`). Build16 report and logs were not overwritten.

## 125% DPI results (fixed artifact, Windows 11 Notepad RichEditD2DPT)

Raw log: `compat-125-notepad.log`

- Screen `1280x800`; doc DPI 120; Notepad DPI 120.
- Raw log geometry: doc `136,221,944x393`; underline `136,221,944x393` (exact match); card `10,275,420x248` DPI 120. Hover point `156,243` is on the real word and opens the card; hoverMiss=0.
- Earlier fixed-build run at 125% (before final reinstall) showed the same exact scale: doc/underline `48,133,1184x538`, hover `68,155`, card `10,188,420x248`. That VM log was overwritten by the 100% restore; the raw log saved here is the post-reinstall run.
- Card scale: 336x198 DIP × 1.25 = 420x248 physical. Card stays inside the 1280x800 screen. Second card at `461,275,420x248`; physical Accept button center `534,488` matches the card button rect `483,469,102x37`.
- D1 mouse Accept (physical UIA button center): exact text, card closed, Ctrl+Z undo exact. PASS.
- D3 UIA `Fix sentence (2)`: exact text, card closed, Ctrl+Z undo exact. PASS.
- D4 repeated correction: UIA Fix sentence, then hover second `teh` and mouse Accept; exact text, closed, undo1 and undo2 exact. PASS.
- Summary: `pass=3 fail=0 notSupported=1 hoverMiss=0`.
- D2 keyboard attempt: card extended style `0x8200008` includes `WS_EX_NOACTIVATE` (`cardNoActivate=True`); UIA SetFocus + Enter did not activate the button; text stayed unchanged. Card buttons are **NOT SUPPORTED by keyboard** by design (`focusable:false` overlays; mouse and UIA InvokePattern are the verified activation paths). No keyboard feature was added.

## 100% DPI regression results (fixed artifact)

Raw logs: `compat-100-notepad.log`, `notepad-100.log`, `specials-100.log`, `restart-100.log`, `reinstall-100.log`, `dpi-100-restored.log`.

- DPI restored to 96 (`cur=0`); VM left at 100% with the fixed build installed and running.
- Compatibility script: doc `38,107,948x430`, underline `38,107,948x430` (exact), card `8,151,336x198`; D1/D3/D4 PASS; hoverMiss=0; `pass=3 fail=0 notSupported=1 hoverMiss=0`.
- Existing Notepad suite: **7 pass, 0 fail**, hoverMiss=0; doc `108,177,756x314`, underline matches exactly, card `8,221,336x198`.
- Specials: **S1–S6 all PASS** — S1 stale typing, S2 protected password, S3 repeated corrections, S4 focus switch, S5 cross-field/no-wrong-field, S6 UIA Accept.
- Restart: **2/2 cycles PASS** (mouse Accept exact + closed + undo after each fresh app start).
- Reinstall: **PASS** — installer hash match, uninstall exit 0 and files/dir removed, reinstall exit 0, sidecar hash match, post-install mouse Accept exact/closed/undo.
- Final VM state after restore: DPI 96, fixed `app.asar`/sidecar hashes match, app and sidecar running (`final-vm-state.txt`).

## Host suites (fixed source)

Raw log: `host-suites.log` and `typecheck.log`.

- `npx tsc --noEmit`: exit 0.
- `npm test`: **18/18 suites passed** (exit 0).
- Native tests: **28 passed, 0 failed**.
- Versions: **33 pass, 0 fail**; heldout English **P=1.00 R=1.00 F1=1.00 clean 64/64**; security canaries **26/26**.

## Remaining gaps and blocked items

- **150% DPI: NOT SUPPORTED by this VM display.** Display modes list only `1280x800`; DisplayConfig GET_DPI_SCALE is `min=0 cur=0 max=1` (max 125%); requesting relative=2 stayed at effective DPI 120. Not tested beyond the environment limit (`dpi-capability.txt`).
- **Multi-monitor: NOT SUPPORTED by this VM.** One video controller, one monitor, one DisplayConfig path. Not tested.
- **Windows PowerShell ISE script pane: NOT SUPPORTED.** Prior build12 probe showed `WpfTextView` / .NET 8 sidecar empty TextPattern+ValuePattern and 0/3 opens. The sidecar and engine were not modified in this pass; documented as an unsupported editor, not rewritten.
- **Keyboard activation of suggestion-card buttons: NOT SUPPORTED by design.** Card overlay windows are `focusable:false` / `WS_EX_NOACTIVATE`; mouse and UIA InvokePattern activation pass. Keyboard typing and Ctrl+Z undo pass.
- **NuLL commit `26657fd388c19fe22c75a971394315abcd457af5`: BLOCKED.** Authorized GitHub origin `https://github.com/Habiff/pencraft` API returned HTTP 422 `No commit found for SHA: 26657fd...` (`null-github-422.json`). The private Gitea source was not retried.
- Fixture at 125%: the WinForms fixture is DPI-unaware (reports 96 DPI); 125% high-DPI verification used Windows 11 Notepad (120 DPI) as the real editor.

## Private handoff

- Branch `candidate/2.2.0`; local fix commit only; no push, merge, release, or public action.
- Exact installers preserved outside Git in `/workspace/chats/8842a9275d2b1914c4804c83/preserved-installers/`: `Pencraft-Setup-build16.exe` (sha256 `6b3700cc...`, 216,645,606 bytes) and `Pencraft-Setup-build17.exe` (sha256 `eeba2280...`, 216,645,581 bytes). Copies also remain at `/tmp/share-http/Pencraft-Setup-build16.exe`, `/tmp/share-http/Pencraft-Setup-fixed.exe`, and `desktop/release/Pencraft-Setup.exe`.
- VM stays restored at 100% DPI, fixed build installed (sidecar `9f07...`, asar `e395...`), app sidecar running. All build16 logs preserved; new raw logs and the VM driver scripts (`scripts/`) are in this folder.
