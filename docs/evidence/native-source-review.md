# P1 native writing loop: source review and compile evidence (candidate 2.2.0)

Date: 2026-12-24. Private candidate working tree on branch `candidate/2.2.0`
(baseline `463ddd7`). Linux sandbox only. **Pencraft was not installed or run on
Windows or macOS.** Nothing in this file is installed-app evidence.

> **Update 2026-12-25.** The final candidate was installed and run on an
> isolated Windows 11 VM; see [`windows-installed-proof.md`](windows-installed-proof.md)
> and [`checklist-evidence-matrix.md`](checklist-evidence-matrix.md). The body
> below stays as the 2026-12-24 source review and as the source record for
> macOS and for items not exercised on the VM.
>
> Final sidecar (win-x64, self-contained, 65,893,942 bytes, SHA-256
> `2815936d656e0c3fdb87db297cdd6cf91530eb6c462c38499d473b387f945c54`, protocol
> `Version = "1.4.2"`) adds two paths on top of the review below:
> `focus_field` (sidecar-side focus restore, asked first by `main.ts`
> `focusOriginalField()`, with the PowerShell helper as a 9,000 ms fallback)
> and `native_edit` (`EM_SETSEL` + `EM_REPLACESEL(TRUE)` for Win32
> Edit/RichEdit controls so one Ctrl+Z restores the prior text; other controls
> keep the `TextPattern`/`SendInput` path). `tests/native/check-live-native.ts`
> now has 16 stub/static checks, including these two paths.
>
> Status on the VM relative to the checklist below: P1-1 **PARTIAL**
> (installer exit 0, upgrade over existing install, uninstall/reinstall on the
> same profile; clean new-profile first run of the final build not repeated);
> P1-2 **PARTIAL** (two WinForms controls and a label-named Password field;
> other editors not tested); P1-3 **PARTIAL** (direct Fix sentence and Accept
> plus one-step Ctrl+Z verified; AI insertion, IME, other apps not tested);
> P1-4 **PARTIAL** (restart verified; pause and sidecar backoff synthetic
> only); P1-5 **NOT TESTED**; P1-6 macOS **NOT TESTED**.

Evidence labels: **SOURCE-CONFIRMED** (read in the source at the cited lines),
**SOURCE FIX** (changed in this lane; compile and/or sandbox checks below),
**SYNTHETIC HARNESS** (Node check with stubs on Linux), **NOT TESTED**, and
**BLOCKED** (needs Windows/macOS hardware or signing keys).

## What was checked here

| Check | Command | Result |
| --- | --- | --- |
| .NET sidecar compile + publish | `dotnet publish PencraftUia.csproj -c Release -r win-x64 --self-contained true -o /tmp/pencraft-uia-publish` with .NET SDK **8.0.428** installed under `/tmp/pencraft-dotnet` (source copied to `/tmp/pencraft-uia-src` so the repo has no build output) | **exit 0, no warnings**; `pencraft-uia.exe` 65,892,765 bytes, SHA-256 `e34acfe790652703332d967781e423728cedcf96818af9b89dd4c51f0db2be3d` (compile evidence only; not launched) |
| Native safety checks (updater + macOS JXA replace logic) | `npx esbuild scripts/check-native-safety.ts --bundle --platform=node --format=esm --outfile=/tmp/pcn.mjs && node /tmp/pcn.mjs` (from `desktop/` or repo root) | **10 passed, 0 failed** |
| JXA syntax | `node --check electron/mac-watch.js`, `node --check electron/mac-command.js` | pass (exit 0) |
| Desktop typecheck + build | `npm run typecheck`, `npm run build` in `desktop/` | pass (exit 0) |
| Installed Windows / macOS behavior | — | **NOT TESTED / BLOCKED** (no Windows, macOS, Wine or screen reader here) |

The baseline sidecar (before this lane's edits) also compiled and published
with the same command; the only difference was one `CS0162` unreachable-code
warning at the trailing `return true` in the `Document` branch of `IsEditable`,
removed in this lane.

## Checklist status

| Plan item | Status | Evidence and limits |
| --- | --- | --- |
| **P1-1** Clean native install and first run | **SOURCE-CONFIRMED packaging; NOT TESTED installed** | `desktop/electron-builder.yml:74-86` NSIS `oneClick: false`, `perMachine: false` (per-user install, optional folder and shortcuts); `:41-46` packs `win-helper.ps1`, `pencraft-uia.exe` and `icon.ico` as extra resources; `:55-71` macOS zip packs `mac-watch.js` and `mac-command.js`; `desktop/sidecar/PencraftUia/PencraftUia.csproj:10-22` is self-contained `win-x64` with `UseWPF` so no .NET install is needed. The sidecar publishes cleanly to a single 65.9 MB exe (above). First-run tour, tray start, no-account offline restart and upgrade/uninstall are **NOT TESTED**. Note: the public v2.1.3 release has no macOS ZIPs (see `manifest-2026-12-24.md`). |
| **P1-2** Exact editable field tracking | **SOURCE-CONFIRMED guards + SOURCE FIX (protected fields); NOT TESTED in real editors** | `Program.cs:708-781` `IsEditable`: enabled, not password, must have keyboard focus, writable `ValuePattern`, writable `TextPattern` document with a caret; `:809-834` `FindEditable` never promotes a password, disabled, sensitive or read-only Edit to its parent; `:836-849` `StripPlaceholder` drops provider placeholder/Name text; `:23,862` reads at most 20,000 characters; `:288-296` clears on password, disabled or sensitive fields; `:971-974` ignores Pencraft processes; `:948-963` recognises own overlay focus; `:409-496` checks foreground window, process ancestry and child-of-foreground for embedded renderers; `:796` `IsBrowserProcess` is unused (see gaps). New: `Program.cs:675-706` `IsSensitiveField` excludes `Edit`/`ComboBox` fields whose accessible wording names a credential or card field (applied at `:288,714,813,824,855,1260,1305,1371`); `mac-watch.js:24-30,77-93` skips `AXReadOnly` and single-line credential labels (not whole text areas by title). Field-by-field behavior in Notepad, Word, Outlook, Slack/Teams, VS Code, multiple windows, nested UIA and focus switches is **NOT TESTED**. |
| **P1-3** Correction, sentence, AI insertion and undo | **SOURCE-CONFIRMED safety checks + SOURCE FIX (macOS target/result check); NOT TESTED in real editors** | `live-session.ts:519-571` `accept` sends `start/end/expectedText/replacement` and updates state only on `ok`; `:574-621` `acceptSentence` replaces the whole sentence as one span; `:624-638` `dismiss` keys by text and issue; `:333-343` filters dictionary/dismissed/learning and drops out-of-range spans. Windows `Program.cs:1290-1394` `HandleReplaceSpan` re-reads the field, checks foreground/focused element (or own overlay), password/sensitive flags, bounds and `current.Substring(start, end - start) == expected`; the `TextPattern` path selects only after `range.GetText(-1)` equals the expected text, sends keys only while the original field still has focus, and never runs the `ValuePattern` fallback after an unexpected change; `:1396-1410` `VerifyReplaced` checks the replacement landed; `:1412-1444` types replacements with `SendInput` (newline as Enter, Unicode code units otherwise). macOS `mac-command.js:135-190` now rejects a secure field or a field whose role/position/size no longer matches the watcher key (`mac.ts:37,177-186,258-261`), checks the span text, and requires the read-back to match exactly or after CRLF/CR normalisation — same-length different text and empty reads now fail (`verify_failed`). AI insertion: `main.ts:1460-1510` hides the card, refocuses the target window (`:1408-1419`), checks `target.fieldId` and `assistTarget` identity, snapshots/restores the clipboard, and `Program.cs:1252-1273` checks `FieldId`, sensitive/password flags, focus and re-checks focus after Ctrl+A before Ctrl+V. Gaps: undo after `ValuePattern` or macOS AX value writes is not guaranteed; AI insertion has no post-paste read-back verification; macOS caret/selection is left to the app; exact-byte undo, IME/emoji, formatting and preview flows in real editors are **NOT TESTED**. |
| **P1-4** Per-app control and resilient runtime | **SOURCE-CONFIRMED + SOURCE FIX (persistent timed pause); NOT TESTED installed** | Bubble positions are per-app and persisted in `bubble-positions.json` (`main.ts:1118-1145`); reset position in the bubble menu (`:1276-1296`); per-app off is saved in `settings.pausedApps` (`:1301-1320`); global pause (`:411-416`); drag handled in `:1209-1274`; own overlay focus and `hold` keep the field tracked (`main.ts:1338-1352,1460,1465,1535,1570`; `Program.cs:453-466`); sidecar clients restart with exponential backoff up to 8 attempts (`uia.ts:153-167`, `mac.ts:142-154`), resetting on `ready` (`uia.ts:191-193`). **One-hour pause now persists** in `settings.pausedUntil` (`pause.ts`; `main.ts:1075-1116,1157-1159,1301-1320`; `store.ts:309,384,421-425`); expiry timers are re-armed at startup (`main.ts:2803`), the tray item shows the remaining time (`main.ts:352-375`), and state exposes `live.pausedUntil` (`main.ts:262-271`). See [`pause-persistence.md`](pause-persistence.md). **Gaps:** the Settings and Home renderer views do not yet show the remaining time; after 8 consecutive helper restarts no later automatic retry is scheduled; installed behavior is **NOT TESTED**. |
| **P1-5** Native performance and accessibility | **NOT TESTED / BLOCKED** | No Windows/macOS runtime here, so CPU/RAM, cold/warm p50/p95 latency, focus order, keyboard-only use, NVDA/VoiceOver, high-DPI, reduced motion and overlap cannot be measured. Source facts only: 150 ms foreground/read polling and 450 ms recheck (`Program.cs:102-104,231-267`), 280 ms/30 ms debounce and 1050 ms AI debounce (`live-session.ts:41-43`), per-monitor DPI awareness v2 (`Program.cs:95-102`), DIP-scaled rectangles (`Program.cs:989-1010`). |
| **P1-6** Cross-platform behavior | **SOURCE-CONFIRMED + SOURCE FIX (field key, verification, protected fields); NOT TESTED on macOS** | `mac-watch.js:21-22,69-110` reads only focused `AXTextArea`/`AXTextField`/`AXComboBox`/`AXSearchField`/`AXEditable`, skips disabled, `AXSecureTextField`, `AXReadOnly` and credential-named single-line fields, skips Pencraft/own pids (`:190`), and emits `focus_changed`/`text_changed`/`blur`/`permission`; `mac-command.js:69-118` captures selection through `AXSelectedText` or Cmd+C, `:120-133` pastes back after refocus, `:135-190` replaces by setting `AXValue` with target key, span and result verification; `mac.ts:79-139` adds permission/start timeout and backoff restart; `discover`/Accessibility permission prompt is in `main.ts:679-702`; macOS builds are ad-hoc signed only (`electron-builder.yml:55-71`, `entitlements.mac.plist`). No inline underlines on macOS (badge and list only). Accessibility write does not preserve caret/selection/undo. Real macOS permission, secure-field, read-only and JXA write behavior is **NOT TESTED**. |

## Defects found and fixed in this lane

1. **Windows sidecar read card/OTP/passcode fields (privacy gap).**
   `Program.cs` only excluded UIA `IsPassword`. A field identified only by its
   accessible name, label, help text, automation id or class (for example
   `name="cardnumber"`, `cvv`, `otp`, `passcode`, `PIN`) was read, checked and
   could be sent to an external AI pass.
   *Fix:* `IsSensitiveField` (`Program.cs:675-706`) matches `Edit` and
   `ComboBox` controls only (a `Document` titled “Password policy” is still
   checked) and is enforced in tracking, polling, focus promotion, reading,
   replacement and paste (`:288,714,813,824,855,1260,1305,1371`). Disabled
   fields are also cleared during polling. Compiled for `win-x64` (above).
   *Residual risk:* a provider that mirrors typed text into an Edit's
   `Name`/`HelpText` could hide checking when that text contains a matched word
   (for example “card number”); this is fail-safe (no read, no overlay) but
   needs real Windows validation. UIA contenteditable/`Document` fields are not
   covered by this heuristic.
2. **macOS watcher did not exclude read-only or credential-labelled fields.**
   *Fix:* `mac-watch.js:24-30` adds a credential pattern for single-line roles
   and `:79-93` skips `AXReadOnly` fields and fields whose title, description,
   placeholder, identifier or name matches. Whole `AXTextArea` documents are
   not matched by title. Not run on macOS; attribute availability is handled
   defensively (`attr` returns `undefined` when absent).
3. **macOS `replace_span` could write to a different field or accept a wrong
   result.** It previously checked only the span text at the offsets after
   refocusing the app; verification accepted any read-back with the expected
   length and treated an empty read as success.
   *Fix:* the watcher already emits a per-field key (`controlHwnd` =
   `pid|role|x,y,w,h`); `MacClient` stores it from `focus_changed`, clears it on
   `blur`/`window_hidden`/exit/dispose, and sends it as `fieldKey`
   (`mac.ts:37,115-116,177-186,258-261,270-271`). `mac-command.js:135-160`
   refuses `AXSecureTextField` and any key mismatch, and `:182-190` requires the
   read-back to match the new text exactly or after normalising CRLF/CR; a
   non-empty read of an empty string or same-length different text fails.
   *Verified in a stubbed Node `vm` harness* (6 checks); not run on macOS.
   A missing/incompatible `fieldKey` keeps the previous span check working.
4. **Updater followed redirects without re-checking the final host.**
   *Fix:* `updater.ts:94-104` exports `isGitHubDownload` and rejects URLs with
   embedded credentials; `:300-323` checks `response.url` after redirects
   before content-length, download or checksum work and cancels the body on a
   non-GitHub host. The existing SHA-256 check (`:406-410`) and 450 MB size cap
   are unchanged.
5. **Stale sidecar metadata version.** `PencraftUia.csproj:17` now reads
   `2.2.0`. The helper-internal protocol versions (`Program.cs:22` `1.4.1`,
   `mac-watch.js:23` / `mac-command.js:16` `1.3.0`) are independent and were
   left as they are.

## Issues outside this lane's files (for the lead)

- **One-hour pause persistence (resolved in the integration lane, see
  [`pause-persistence.md`](pause-persistence.md)):** the in-memory
  `tempPausedApps` map was replaced by `settings.pausedUntil` with
  sanitizers, startup timer re-arm and a remaining-time tray label. Still
  **NOT TESTED** on real Windows/macOS, and the Settings/Home renderer views
  do not yet display the remaining time.
- **Bounded helper recovery** (`uia.ts:153-167`, `mac.ts:142-154`): after 8
  failed restarts there is no later retry. Consider resetting the counter on a
  user action or a slow retry, while keeping the no-spin cap when the binary is
  missing.
- **Whole-page Document risk** (`Program.cs:745-760,796`): the
  `IsBrowserProcess` helper is defined but unused; Document controls in browser
  processes can pass `IsEditable` when the provider returns `IsReadOnly = false`
  and a caret. Needs a real Chromium/Edge/Firefox run before changing, because
  native checking of web contenteditables now runs alongside the extension.
- **Accept while the assist panel holds keyboard focus** (`Program.cs:1331-1349`
  + `:1232-1249`): the `TextPattern` path sends replacement keys only when
  `HasCurrentFieldFocus` is true, so a control that exposes `TextPattern` but
  no writable `ValuePattern` could fail while the panel has focus. Verify with
  real contenteditable/Electron editors before changing.
- **No post-insert read-back after AI paste** (`Program.cs:1252-1273` for
  Windows, `mac-command.js:120-133` for macOS, `main.ts:1460-1510`): insertion
  verifies target identity before pasting but not the final text. Consider a
  read-back and a safe failure message.
- **macOS AX reads are limited**: `text_changed`/`rect_changed` events emitted
  by `mac-watch.js` do not include `pid` (the client reuses the last focus pid,
  which is correct while the field stays active); `mac.ts:98-104` emits `ready`
  before Accessibility is granted; `MacClient.getSpanRects` always reports
  `active: true` with no rectangles. Inline underlines are Windows-only by
  design.
- The existing `verify_failed` path in `Program.cs:1396-1410` falls back to a
  looser length/presence check when newline normalisation changes the length;
  tighten only with real editor evidence.

## What must be tested on real hardware (unblocking steps)

**Windows 10/11 x64 (clean VM or spare PC)**

1. Build the sidecar with `npm run build:sidecar` (needs .NET 8 SDK; a local
   SDK 8.0.428 was downloaded here) and `npm run dist:win` (needs Wine for NSIS
   on Linux, or build on Windows). Confirm the per-user installer, shortcuts,
   Start-menu entry, tray icon, no admin prompt, and that
   `resources\\pencraft-uia.exe` is present and starts with no .NET install.
2. Clean install, first run without an account and offline; restart; check the
   tray, tour, Settings → Software updates and uninstall (settings kept).
3. Field matrix, with synthetic text only: Notepad (classic and Windows 11),
   Word, Outlook, Teams/Slack, VS Code, Chrome/Edge fallback; empty and filled
   fields; placeholders, message history, read-only/disabled, password,
   one-time-code, credit-card, CVV, passcode and `PIN`-labelled fields (assert
   no overlay and no check); nested UIA, child windows and focus switches.
4. Accept, Dismiss, Add to dictionary, sentence fix-all; verify only the target
   span changes, caret/selection survive, Ctrl+Z restores the exact original
   bytes, IME/emoji/paste work, stale offsets fail safely, and another window
   or field is never changed. Repeat with the assist card open and focused.
5. Drag and reset the bubble; turn off per app; **one-hour pause across a
   restart** (after the lead's persistence fix); re-enable; tray/global pause;
   kill and restart the sidecar to confirm backoff/recovery.
6. Measure CPU/RAM, cold/warm p50/p95 correction latency; run NVDA, keyboard-only
   navigation, 125–200% DPI and reduced motion; capture screenshots/video.

**macOS 13+ (Apple Silicon and Intel)**

1. Build or unpack from a notarized/ad-hoc zip; first launch and Accessibility
   prompt; trust in System Settings; confirm the watcher emits `ready` and
   permission events and the app shows the fix list.
2. Verify `AXSecureTextField`, read-only fields and credential-labelled
   single-line fields are skipped; check the new `fieldKey` mismatch produces
   `field_changed` rather than a write; verify a normal replacement reports
   `verify_failed` if the app returns different text; check caret/undo limits;
   test Pages, Notes, Mail, Word, Slack and VS Code; run VoiceOver and keyboard
   checks.
3. Confirm macOS ZIP artifacts exist for the candidate release before any
   macOS download link is advertised (v2.1.3 has none).

## Files changed in this lane

- `desktop/sidecar/PencraftUia/Program.cs` — credential-field exclusion,
  disabled-field clear, dead `return true` removed.
- `desktop/sidecar/PencraftUia/PencraftUia.csproj` — `Version` 2.2.0.
- `desktop/electron/mac-watch.js` — credential labels and `AXReadOnly` skipped.
- `desktop/electron/mac-command.js` — secure-field check, field-key check,
  stricter read-back verification.
- `desktop/electron/mac.ts` — track/send field key, clear it on blur/exit.
- `desktop/electron/updater.ts` — final response host pinning, credential-free
  GitHub URLs, exported helpers for checks.
- `desktop/scripts/check-native-safety.ts` (new) — 10 checks (updater and JXA
  logic).
- `docs/evidence/native-source-review.md` (this file).
