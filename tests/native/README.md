# Native live-card harness

**Status: SYNTHETIC HARNESS.** This lane runs on Linux without Windows, UI
Automation, Electron or the installer. It does not prove real Windows
behaviour.

`check-live-native.ts` covers two things:

- `LiveSession` with a stub UiaClient: exact single accept, fresh sentence
  accept, stale single and sentence spans rejected without a `replaceSpan`
  call, `handleText` dropping moved or changed issues while keeping valid
  ones, and `setActiveIssue` rejecting stale ids.
- Static source checks for the Windows focus fix: `Program.cs` restores field
  focus before typing through a bounded 4,200 ms Win32 attach/readiness/retry
  path (foreground activation, exact control-handle focus, fail closed; UIA
  `SetFocus` is only a bounded background fallback for controls without an HWND)
  instead of the old unbounded UIA call that blocked 7,985 ms on a cold start.
  Build19 adds the bounded single-flight focus worker: Win32 `SetFocus` and UIA
  `SetFocus` run on one background worker with cancellation checks before the
  call, the abandoned worker is never reported as success and its event is not
  disposed, a hung target cannot hold the command thread or `replace_span` gate,
  `focus_field` is dispatched on its own thread outside the shared pool, and
  poll/read/rect/focus refresh callbacks do not stack behind a hung provider.
  Before foreground activation, `TrySetForeground` probes the target with a
  bounded 150 ms `WM_NULL` `SendMessageTimeout`, so a hung window is failed
  fast instead of blocking the focus command thread inside
  `SetForegroundWindow`. Foreground activation and its auto-focus wait also run
  inside the bounded single-flight worker, so a busy foreground thread cannot
  stretch the 4.2 s restore budget and a late activation is never reported as
  success. `replace_span` carries its stdin arrival time into a
  5,000 ms write budget: a replace that waits on a hung target (in the queue,
  the gate, UIA reads or range selection) returns `timeout` without selecting,
  typing, calling `EM_REPLACESEL` or `ValuePattern.SetValue`, so no late edit
  lands after main's 7 s replace timeout.
  Build20 closes the no-HWND identity gap: when a provider returns no RuntimeId,
  the sidecar counts same-type enabled no-HWND controls in the window
  (`CountNoHwndCandidates`) and fails closed unless exactly one exists; a field
  identified only by the control-type fallback also requires `SameElement` (not
  just the shared key). A test-only hook (`PENCRAFT_UIA_TEST_EMPTY_RUNTIME_ID`)
  simulates a provider without RuntimeId on real WPF controls. A second test-only
  hook (`PENCRAFT_UIA_TEST_FOCUS_GATE`) holds a focus worker like a hung native
  call so the suite can prove abandonment and cancellation: the cancelled worker
  skips its focus call, never reports success and frees the single-flight slot
  only when it actually returns. Native edits now emit the verified text on a
  bounded Win32 read-back (`WM_GETTEXTLENGTH`/`WM_GETTEXT`) immediately after
  `EM_REPLACESEL` instead of waiting for a fixed 110 ms sleep plus UIA read, so
  the card closes without a timer; controls whose Win32 text differs from the
  canonical UIA text keep the UIA read-back fallback.
  Controls without their own HWND (WPF, WinUI) prove focus through UIA, not
  through the top window handle, and keep a UIA runtime field identity so two
  fields in one window are not merged,
  checks real field focus (never overlay focus) before each `SendInput` chunk and
  native write, replaces spans in Win32 Edit/RichEdit controls through one
  undoable `EM_REPLACESEL` after re-checking the live selection (`EM_GETSEL`) and
  with a 1,500 ms `SendMessageTimeout` so a hung target cannot block the sidecar
  (so one Ctrl+Z restores the prior text), and answers `focus_field` without
  holding the field gate across UIA focus calls (holding it stalled the sidecar
  on the VM); `main.ts` keeps the card hold, validates `live:accept-sentence`
  for the hover card and restores focus through the sidecar first with its
  unchanged 6,000 ms deadline (the PowerShell helper is only a slower fallback);
  `card.tsx` keeps focus off the Fix sentence and Dismiss buttons;
  `live-session.ts` keeps the stale span guards. Run the cold-start regression
  against the old source with `PENCRAFT_PROGRAM_CS=/path/to/old/Program.cs` to
  prove it fails before the fix and passes with the fixed source. With the
  version line of the build19r4 source normalised to the new version,   the build20 suite gives **38 passed, 0 failed** on the fixed source and **34
  passed, 4 failed** on the build19r4 source (the four new invariants fail).
  Build21 excludes browser processes (including browser UI such as the Chrome
  omnibox) from native tracking in both `Program.cs` and `live-session.ts` so
  the extension owns browser fields exclusively, replaces the inside-field
  native badge with the shared collision-aware external placement module, and
  checks that the extension places its badge outside the field and clear of
  composer controls (hiding it when no safe space exists).
  The build21 suite gives **42 passed, 0 failed**.

## Run

From `desktop/`:

```sh
npx esbuild ../tests/native/check-live-native.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.check-live-native.mjs \
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.check-live-native.mjs
```

Or from the repository root, register this one line in
`scripts/run-tests.mjs` next to the other `bundleAndRun` calls:

```js
bundleAndRun('tests/native/live-native', '../tests/native/check-live-native.ts')
```

Real Windows proof (installer, native Accept/Fix sentence/undo, focus, stale
targets, partial writes, protected fields, keyboard and restart) needs the
isolated Windows VM lane and is not part of this harness.
