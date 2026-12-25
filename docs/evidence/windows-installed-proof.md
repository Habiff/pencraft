# Installed Windows proof: native corrections, undo and restart (candidate 2.2.0)

Date: 2026-12-25. Branch `candidate/2.2.0`, parent commit `e42f5f7` plus the
working-tree changes recorded in this commit. Everything below was executed in
an isolated QEMU/KVM virtual machine; the host desktop of the owner was not
touched. Synthetic text only.

Labels used here: **VERIFIED** = observed on the VM with the listed artifact
and log/screenshot, **SYNTHETIC HARNESS** = Node test with stubs, **SOURCE
ONLY** = read in the source, **PARTIAL** = some part observed, the rest not,
**NOT TESTED**, **BLOCKED**.

## Artifacts under test (final build, 2026-12-25 04:13 UTC)

| Artifact | Size (bytes) | SHA-256 |
| --- | ---: | --- |
| `desktop/release/Pencraft-Setup.exe` | 216,638,719 | `85ed1c6e4f02b14c2d4e3b0dbe8f64ab13d12c3ccdd05340258c33343f801715` |
| `desktop/resources/pencraft-uia.exe` (packed as `resources\pencraft-uia.exe`) | 65,893,942 | `2815936d656e0c3fdb87db297cdd6cf91530eb6c462c38499d473b387f945c54` |
| `desktop/release/Pencraft-Extension.zip` | 42,943 | `9f1e9a58ecdbd6780db6648d6945612b38c20d3fb33e603fb626fd3ef596ec7b` |
| `desktop/release/Pencraft-Extension-Firefox.zip` | 43,059 | `2a7aeab33432359ff56649d1434ab2eb82220541fe3f32fa24acd7ec425f58b9` |

The installer was downloaded inside the VM from the host-only HTTP server; the
SHA-256 of the downloaded file in the VM was
`85ED1C6E4F02B14C2D4E3B0DBE8F64AB13D12C3CCDD05340258C33343F801715` (matches).
Silent install (`Pencraft-Setup.exe /S`) returned exit code 0. Installed
layout: per-user at `C:\Users\tester\AppData\Local\Programs\Pencraft`;
`resources\pencraft-uia.exe` SHA-256 `2815936D…F945C54` (matches);
`resources\app.asar` 2,507,082 bytes, 04:13:50 UTC; uninstall registry key
`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\7d777bae-4a23-53c8-b454-aaa02d45abdc`
= `Pencraft 2.2.0`.

The sidecar was published with .NET SDK 8.0.428:
`dotnet publish desktop/sidecar/PencraftUia/PencraftUia.csproj -c Release -r win-x64 --self-contained true -o /tmp/pencraft-uia-publish4`.
It reports protocol `Version = "1.4.2"` and now also serves the `focus_field`
command and the `native_edit` replacement path (see below).

## Root causes fixed for the hover-card report

1. **Direct "Fix sentence" from the hover card failed after editing a field.**
   The card action called the PowerShell helper `win-helper.ps1 focus` with a
   5,000 ms timeout. On this VM the helper needs about 9.4 s to start, so the
   call timed out and the card showed "Click the original field and try again."
   Fix: the sidecar answers a `focus_field` command (fast, already running),
   and `main.ts` `focusOriginalField()` asks the sidecar first and uses the
   PowerShell helper only as a 9,000 ms fallback. Card-originated
   `live:accept` / `live:accept-sentence` requests are also validated against
   the held card issue and field (`cardHolding`, `syncFieldHold`).
2. **One Ctrl+Z after a card correction erased the whole draft.** Replacement
   text was typed with `SendInput`; RichEdit merged that typing into the same
   undo group as the user's typing, so Ctrl+Z stepped back past the fix and
   past the user's edit. Fix: for Win32 `Edit`/`RichEdit` controls
   (`GetClassName` contains `edit`), the sidecar replaces the span with
   `EM_SETSEL` + `EM_REPLACESEL(wParam = TRUE)` as one native edit action
   (result method `native_edit`). One Ctrl+Z then restores the exact previous
   text. Controls that are not Win32 edit controls keep the existing
   `TextPattern`/`SendInput` path with focus checks.

Both fixes were first reproduced as failures on the 04:03 UTC build (helper
timeout; Ctrl+Z left `\r\n`), then fixed and re-proven on the 04:13 UTC build
whose SHA-256 values are in the table above.

## VM and input method

- QEMU 8.2.2 with KVM, Windows 11 Enterprise (build 26300), 1280x800 display,
  user `tester`, no personal accounts or data. The VM is a throwaway image
  under `.vm/` that is removed after this run.
- Control channel: WinRM (NTLM) for file upload and starting a scheduled task
  in the interactive desktop session (`PencraftGui`); GUI input inside that
  session uses real `SendInput`/`SetCursorPos`/`mouse_event` calls (and QMP
  only for screenshots and boot typing). The hover card was opened with real
  absolute mouse movement; buttons were clicked at their real screen
  coordinates read from the card window's UIA bounding rectangle. No CDP,
  script call or "click the floater instead" shortcut was used for the fix
  actions.
- Fixture (`C:\PencraftTest\editor.ps1`, WinForms window "Pencraft Editor
  Fixture"): `Editor A` = multiline `RichTextBox` (class
  `WindowsForms10.RichEdit20W…`, rect 68,115,990,195), `Editor B` = multiline
  `TextBox` (class `WindowsForms10.EDIT…`, rect 68,351,990,195), `Password` =
  multiline `TextBox` with `AccessibleName = "Password"` (rect 68,587,990,195;
  WinForms ignores `UseSystemPasswordChar` on multiline text boxes, so its
  text is visible, but Pencraft skips it by label/name), and an "Overlay
  probe" button.

## Observed results

Each item is a separate runner execution on the final build. Logs and
screenshots in [`native-windows/`](native-windows/).

| # | Scenario | Observed result | Label | Evidence |
| --- | --- | --- | --- | --- |
| A | Edit `Editor A` (type first sentence, wait 2.5 s, append second sentence " Then teh cat sleep."), wait 3.5 s, hover "Teh", click **Fix sentence (2)** directly on the card | Card opened after the field edit at rect `8,150,336x198`; moved onto the card stayed open; one direct click on the card button (no floater click) applied `The quick brown fox jumps over the lazy dog. Then teh cat sleep.`; card closed; foreground window stayed the fixture; **one** Ctrl+Z restored exactly `Teh quick brown fox jump over the lazy dog. Then teh cat sleep.`; foreground stayed the fixture | **VERIFIED** | `test-a-fix-sentence-after-edit.log`, `01-card-open-after-edit.png`, `02-fix-clicked-text-fixed.png`, `03-after-ctrl-z-restored.png` |
| B | Focus `Editor B` (Win32 `Edit` control), type `Teh quick brown fox jump over the lazy dog.`, 4 rapid focus switches A↔B, wait 3 s, hover the first word, click **Accept** directly on the card | Card opened at hover point (82,368), rect `8,145,336x198`, fg = fixture; click Accept changed only `Teh` → `The` (`The quick brown fox jump over the lazy dog.`); `Editor A` untouched; fg stayed the fixture; one Ctrl+Z restored `Teh quick brown fox jump over the lazy dog.` | **VERIFIED** (also `test-b-accept-in-edit-control.log`; the trailing "State" error in that early ad-hoc log is a bug in the runner script after all test lines) | `test-b-accept-in-edit-control.log` |
| C1 | Focus the field named `Password` and type `Teh quick brown fox jump over the lazy dog.` | No "Pencraft status" pill window and no "Pencraft underlines" window while that field was focused (`password_pill=False password_underlines=False`); the text stayed untouched | **VERIFIED** for a label-protected field in this fixture; masked single-line password, unlabelled fields and real apps **NOT TESTED** | Test B/C runner output recorded in this file (`password_pill=False password_underlines=False t=26601ms`); no screenshot file was kept for this state |
| C2 | Open the hover card over `Editor A`, then type `x` with the card still open | `x` was typed into the editor (`…dog.x`), so the card did not take keyboard focus; the card closed on the text change; no replacement was applied. The following Ctrl+Z removed all `SendInput`-typed text of that run (RichEdit typing group), which is the pre-existing typing-undo behaviour, not a card fix | **VERIFIED** (card keeps focus in field, card closes on text change) | Test B/C log output (`after_type_x=[Teh quick brown fox jump over the lazy dog.x] card=False`) |
| D | Kill Pencraft (0 processes left), start `Pencraft.exe` again, wait 13 s, edit `Editor A`, hover, click **Fix sentence** directly, then Ctrl+Z | Pencraft restarted; card opened at `8,150,336x198`; fix applied `The quick brown fox jumps over the lazy dog.`; Ctrl+Z restored `Teh quick brown fox jump over the lazy dog.`; `settings.json` history grew 2 → 3 and total fixes 3 → 5 across the restart | **VERIFIED** | `test-d-restart.log` |
| E1 | Uninstall silently (`"Uninstall Pencraft.exe" /S`) then reinstall the same installer `/S` | Uninstaller exit 0; `Pencraft.exe` gone (`app_exe_exists=False`); `settings.json` kept; immediately after the exe disappeared the folder and HKCU uninstall key were still present (asynchronous cleanup; not re-checked afterwards). Reinstall exit 0; `Pencraft.exe` present; `pencraft-uia.exe` SHA-256 `2815936D…F945C54`; `app.asar` 2,507,082 bytes 04:13:50; registry `Pencraft 2.2.0`; history kept (3) | **VERIFIED** on the same user profile; a clean new-profile first run of the final installer and a downgrade to a real v2.1.x build **NOT TESTED** | lines recorded in the section below |
| E2 | After the reinstall, focus `Editor B`, append a space to `Teh quick brown fox jump over the lazy dog.`, hover (82,368), click **Accept** directly, then Ctrl+Z | Card opened at `8,145,336x198`; Accept changed only `Teh` → `The` (`The quick brown fox jump over the lazy dog. `); fg stayed fixture; Ctrl+Z restored `Teh quick brown fox jump over the lazy dog. `; history = 4 | **VERIFIED** | `test-e-reinstall-verify.log`, `04-after-reinstall-card-editor-b.png`, `05-after-reinstall-accepted.png` |

Note on Test B first attempt: a click into `Editor B` followed only by hover
(no typing, no text change) did not refresh the card within 0.9 s after the
fresh install; once a character was typed, the card appeared and the direct
Accept worked. This is a refresh-trigger limitation, not a failed write.

Note on `after_fix.png`: the saved screenshot named "AFTER_FIX" raced with the
following Ctrl+Z and shows the restored selected sentence; the authoritative
result is the log text values above and the screenshots 01–03.

### Test E1 uninstall/reinstall lines (runner output, VM clock)

```
uninstall registry before=[7d777bae-4a23-53c8-b454-aaa02d45abdc=Pencraft 2.2.0 @ ] t=2441ms
settings before=True t=2454ms
after uninstall app_exe_exists=False dir_exists=True registry=[7d777bae-4a23-53c8-b454-aaa02d45abdc=Pencraft 2.2.0 @ ] settings=True uninstaller_exit=0 t=17946ms
reinstall exit=0 exe=True registry=[7d777bae-4a23-53c8-b454-aaa02d45abdc=Pencraft 2.2.0 @ ] t=81792ms
uia sha=2815936D656E0C3FDB87DB297CDD6CF91530EB6C462C38499D473B387F945C54 t=86812ms
asar size=2507082 time=12/25/2026 04:13:50 t=86848ms
```

Upgrade over an existing per-user install was exercised several times while
iterating: silent `/S` installs of the 04:03 UTC build (`f6779d02…`) and then
the final 04:13 UTC build (`85ed1c6e…`) over the installed copy each returned
exit 0 and replaced `pencraft-uia.exe`, `app.asar` and `Pencraft.exe`.

An earlier experiment on the same VM (outside the app) confirmed the undo
mechanism: `EM_SETSEL` + `EM_REPLACESEL(TRUE)` on the fixture `RichEdit` then
one Ctrl+Z restored the exact prior text.

## Not covered on the VM (honest limits)

- Only two WinForms controls were exercised (`RichEdit20W` and multiline
  `Edit`). Real Word, Outlook, Teams, Slack, VS Code, browsers, Notepad++,
  Electron apps, contenteditable documents and IME/emoji input were **NOT
  TESTED** on Windows.
- **Partial writes / focus loss in the middle of a replacement** were not
  triggered on the VM. They are covered only by the synthetic LiveSession and
  static source checks in `tests/native/check-live-native.ts` (16 checks,
  **SYNTHETIC HARNESS**) and the source guards (`stillMatches`,
  `expireStale`, focus check before each `SendInput` chunk).
- **Stale targets**: on the VM the card closed as soon as the text changed and
  no replacement ran (C2); a mid-flight stale click race was not reproduced on
  the VM. Stale-span guards are **SYNTHETIC HARNESS**.
- **Repeated focus switches**: four rapid A↔B clicks before a fix were
  exercised (B); a long random stress loop was not run on the VM.
- **Keyboard/accessibility**: the card does not take keyboard focus (C2) and
  the hover card is a non-focusable window, so keyboard-only activation of the
  card buttons was **NOT TESTED** here; the Chromium card UIA tree only
  exposes panes unless the app is launched with
  `--force-renderer-accessibility`. Screen readers (NVDA), high-DPI (125–200
  %), reduced motion and keyboard-only end-to-end flows are **NOT TESTED**.
- **Protected fields**: only a field named "Password" was tested (C1). Real
  password boxes, card/CVV/OTP fields, unlabelled fields and Document-based
  editors are **NOT TESTED** on Windows.
- **Clean-profile first run** of the final installer: the first-run tour was
  seen and dismissed on the earlier 04:03 UTC build; the final installer was
  installed over an existing install and after an uninstall on the same
  profile (settings kept).
- The installer is unsigned (no signing key); SmartScreen warning behaviour was
  not evaluated.
- Measurements: CPU/RAM, latency and performance on Windows were not
  measured.
