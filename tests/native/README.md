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
  instead of the old unbounded UIA call that blocked 7,985 ms on a cold start,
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
  prove it fails before the fix and passes with the fixed source.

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
