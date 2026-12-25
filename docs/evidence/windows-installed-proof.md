> **Latest (2026-12-25): final build `c2bfe15f...` results are in [`native-windows/final-build-results.md`](native-windows/final-build-results.md).** The text below describes the earlier 2026-12-24 build and is kept as history.\n\n# Installed Windows proof: native corrections, undo and restart (candidate 2.2.0)

Date: 2026-12-25. Branch `candidate/2.2.0`. Everything below was executed in an
isolated QEMU/KVM virtual machine; the host desktop of the owner was not
touched. Synthetic text only.

Labels: **VERIFIED** = observed on the VM with the listed artifact and
log/screenshot, **SYNTHETIC HARNESS** = Node test with stubs, **SOURCE ONLY**,
**PARTIAL** = some part observed and another part failed or was not exercised,
**NOT TESTED**, **BLOCKED**.

## Artifacts under test

| Build | Artifact | Size (bytes) | SHA-256 |
| --- | --- | ---: | --- |
| A (04:13 UTC) | `desktop/release/Pencraft-Setup.exe` | 216,638,719 | `85ed1c6e4f02b14c2d4e3b0dbe8f64ab13d12c3ccdd05340258c33343f801715` |
| A | `desktop/resources/pencraft-uia.exe` | 65,893,942 | `2815936d656e0c3fdb87db297cdd6cf91530eb6c462c38499d473b387f945c54` |
| B (05:23 UTC, final) | `desktop/release/Pencraft-Setup.exe` | 216,638,711 | `d00e496458f3d1d5ab355784a2acda324d668bc14945633f2efbc67b8af37e52` |
| B | `desktop/resources/pencraft-uia.exe` | 65,894,167 | `9824e35ab087aaf6134f5854d51af9dc91a1b873b9c12b9903f96addcf0f2a1c` |
| B | `desktop/release/Pencraft-Extension.zip` | 42,943 | `7fa6743ddefc21ddcc4ce038f757b6b90813a9f778937a826113f9453ba44e2e` |
| B | `desktop/release/Pencraft-Extension-Firefox.zip` | 43,059 | `ae591a26f60f429a8e6057f7a6ef910ee4fc3b55c9547c4af460e87ecee7673a` |

Both are unsigned (`BLOCKED`: no signing key). The sidecar is self-contained
win-x64, published with .NET SDK 8.0.428, protocol `Version = "1.4.2"`.

## VM and fixture

- QEMU 8.2.2 with KVM, Windows 11 Enterprise (build 26300), 1280x800 display,
  user `tester`, no personal accounts or data. Control over WinRM (NTLM) plus a
  scheduled task in the interactive desktop session; GUI input is real
  `SendInput`/`SetCursorPos`/`mouse_event` inside that session (QMP only for
  screenshots and boot typing). The hover card is opened with real absolute
  mouse movement and the card buttons are clicked at their real screen
  coordinates read from the card window's UIA bounding rectangle. No CDP
  shortcut and no floater click.
- Fixture (`C:\PencraftTest\editor.ps1`, WinForms window "Pencraft Editor
  Fixture"): `Editor A` = multiline `RichTextBox` (class
  `WindowsForms10.RichEdit20W…`, rect 68,115,990,195), `Editor B` = multiline
  `TextBox` (class `WindowsForms10.EDIT…`, rect 68,351,990,195), `Password` =
  multiline `TextBox` with `AccessibleName = "Password"` (rect 68,587,990,195;
  WinForms does not mask multiline text boxes, but Pencraft skips the field by
  label), and an "Overlay probe" button.

## What was changed after the first VM report

1. **`focus_field` in the sidecar.** The card action used to call the
   PowerShell helper `win-helper.ps1 focus` with a 5,000 ms timeout; on this VM
   a cold PowerShell helper takes about 9.4 s, so the action timed out and the
   card showed "Click the original field and try again." `main.ts`
   `focusOriginalField()` now asks the running sidecar first (2,500 ms) and
   keeps the PowerShell helper as a 9,000 ms fallback. Card-originated
   `live:accept` / `live:accept-sentence` requests are validated against the
   active field and card hold.
2. **`native_edit` in the sidecar.** Typed `SendInput` replacements merged into
   RichEdit's typing undo group, so one Ctrl+Z wiped the draft. For Win32
   Edit/RichEdit controls (`GetClassName` contains `edit`) the sidecar now
   selects the verified span and calls `EM_REPLACESEL(wParam = TRUE)` through
   `SendMessageTimeout(SMTO_ABORTIFHUNG, 1,500 ms)` after re-checking the live
   selection length with `EM_GETSEL`; result method `native_edit`. Other
   controls keep the `TextPattern`/`SendInput` path with focus checks.
3. **Card buttons.** `card.tsx` now calls `preventDefault()` on mouse down and
   acts on mouse down (button 0) with a keyboard-only `onClick`
   (`detail === 0`) for Accept, Fix sentence and Dismiss. Reason: on the
   non-activating card a plain `onClick` did not fire reliably after the first
   fix (see below).

## Observed results — Build A (04:13 UTC, sidecar `2815936d…`)

| # | Scenario | Observed result | Label | Evidence |
| --- | --- | --- | --- | --- |
| A | Edit `Editor A` (type, wait, append " Then teh cat sleep."), hover, click **Fix sentence (2)** directly on the card | Card opened at `8,150,336x198`; one direct card click applied `The quick brown fox jumps over the lazy dog. Then teh cat sleep.`; card closed; foreground stayed the fixture; one Ctrl+Z restored the exact prior text | **VERIFIED** | `01-card-open-after-edit.png`, `02-fix-clicked-text-fixed.png`, `03-after-ctrl-z-restored.png`; runner lines quoted in commit `ca71478` message (log not kept) |
| B | Type in `Editor B`, hover, click **Accept** directly | Fixed only `Teh` → `The`; `Editor A` untouched; foreground stayed the fixture; one Ctrl+Z restored the original | **VERIFIED** | runner output quoted in commit `ca71478` message (log not kept) |
| C1 | Type in the field named `Password` | No pill window and no underline window (`password_pill=False password_underlines=False`); text untouched | **VERIFIED** for a label-protected field in this fixture | runner output quoted in commit `ca71478`; no log file kept |
| C2 | Card open, type `x` | `x` landed in the editor (`…dog.x`), card closed, no replacement; the following Ctrl+Z removed the typed group | **VERIFIED** | same runner output |
| D | Kill and restart Pencraft, then Fix sentence and Ctrl+Z | Restart worked; card opened; fix applied; Ctrl+Z restored; `settings.json` history 2 → 3, fixes 3 → 5 | **VERIFIED** | runner output quoted in commit `ca71478` message (log not kept) |
| E | Uninstall `/S`, reinstall `/S`, then Accept and undo in `Editor B` | Uninstaller exit 0, `Pencraft.exe` removed, settings kept, folder/registry key still present immediately after exe removal (async cleanup, not re-checked); reinstall exit 0, hashes matched, history kept; Accept fixed only `Teh` → `The`; Ctrl+Z restored | **VERIFIED** on the same profile | `04-after-reinstall-card-editor-b.png`, `05-after-reinstall-accepted.png`; runner lines quoted in commit `ca71478` |

## Observed results — Build B (05:23 UTC, final, sidecar `9824e35a…`)

The final build adds the selection guard and timeout to `native_edit` and the
mouse-down handlers on the card. It was installed over Build A (download hash
`D00E4964…F37E52` matched, installer exit 0, installed `pencraft-uia.exe`
`9824E35A…F0F2A1C` 65,894,167 bytes, `app.asar` 2,507,129 bytes 05:23:16,
process started, fixture found). Logs:
`final-build-install.log`, `final-build-repeat-fix-test.log`.

| Scenario | Observed result | Label |
| --- | --- | --- |
| Five repeats of: edit `Editor A` → hover → direct **Fix sentence (2)** → Ctrl+Z | Repeat 1 applied `The quick brown fox jumps over the lazy dog. Then teh cat sleep.` and one Ctrl+Z restored the exact prior text, focus stayed in the fixture. **Repeats 2–5 did not apply**: the card stayed open, the text was unchanged 5–6 s later, and the Ctrl+Z of each repeat removed the typed text. | **PARTIAL / OPEN DEFECT**: direct Fix sentence works on first use, not reliably on repeat in this VM run |
| A single retry after that (type, hover, click Fix sentence, wait 15 s) | Card stayed open; text unchanged after 15 s; a screenshot at that time showed the normal card with no error text and no busy state (so the click handler did not run) | **PARTIAL / OPEN DEFECT** |
| Focus switches A↔B ×4, then hover `Editor B` and direct **Accept** | Card opened at `8,145,336x198`; click left the text unchanged in this run (the same scenario passed on Build A and on the 05:10 UTC build `3c3a5589…`). Not re-tested on Build B. | **PARTIAL** |
| Field named `Password` | `pill=False underlines=False` | **VERIFIED** |
| Card open, type `x` | `x` landed in the editor (`…dog.x`), card closed, no replacement | **VERIFIED** |

Earlier observations on Build A and on the 05:10 UTC build (not final):
direct Fix sentence and Accept sometimes worked repeatedly and sometimes were
ignored after the first successful fix; plain `onClick` failed more often than
`onMouseUp`. The final build uses mouse-down handlers, which fixed repeat 1
but did not remove the repeat failure on this VM. The exact cause (click
delivery on the non-activating Chromium card window after hide/show, or an
IPC/UIA delay) was not identified. Treat repeated card-button clicks on
Windows as an open defect until a real-mouse test on a physical machine
confirms or clears it.

## Not covered on the VM (limits)

- Only two WinForms controls were exercised (`RichEdit20W`, multiline `Edit`).
  Real Word, Outlook, Teams, Slack, VS Code, browsers, Notepad++, Electron
  apps, contenteditable documents and IME/emoji input were **NOT TESTED** on
  Windows.
- **Partial writes / focus loss mid-replacement**, **stale-span races** and
  **card-origin validation** are covered only by the synthetic LiveSession and
  static checks in `tests/native/check-live-native.ts` (17 checks,
  **SYNTHETIC HARNESS**) and source guards.
- **Protected fields**: only a field named "Password" was tested (C1). Masked
  single-line password boxes, card/CVV/OTP fields, unlabelled fields and
  Document-based editors were **NOT TESTED** on Windows.
- **Keyboard/accessibility**: the card does not take keyboard focus (C2); the
  buttons have a keyboard `onClick` (`detail === 0`) path but keyboard-only
  activation, screen readers (NVDA), high-DPI (125–200 %) and reduced motion
  were **NOT TESTED**.
- **Clean-profile first run** of the final installer was not repeated (the
  first-run tour was seen on the 04:03 UTC build; Build A and Build B were
  installed over an existing install / after an uninstall on the same
  profile).
- Uninstaller cleanup (folder and registry key) was not re-checked after
  asynchronous completion; a downgrade to a real v2.1.x build was **NOT
  TESTED**.
- Windows performance (CPU, RAM, latency) was not measured. SmartScreen
  behaviour of the unsigned installer was not evaluated.
- **NuLL commit `26657fd388c19fe22c75a971394315abcd457af5` via the private
  Gitea route is BLOCKED** (host and credentials not reachable from the
  sandbox). The fixes above are an equivalent local implementation, not a
  reviewed diff of that commit.
