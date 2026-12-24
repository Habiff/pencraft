# P1-4 follow-up: persistent one-hour pause (candidate 2.2.0)

Date: 2026-12-24. Private candidate working tree on branch `candidate/2.2.0`.
Linux sandbox only. **Not tested in a real Windows or macOS app.** Labels:
**SOURCE FIX** (changed here; typecheck/build and Node checks pass),
**SYNTHETIC HARNESS** (Node checks with temporary settings folders),
**NOT TESTED** (needs the installed app).

## Problem

The bubble menu's **Turn off in &lt;app&gt; for 1 hour** action used an in-memory
`Map` (`tempPausedApps`) in `desktop/electron/main.ts`. A restart lost the
pause, the deadline was not in the saved settings or in app state, and
Settings/Home/tray could not show that an app was paused for a limited time.
The P1 source review recorded this as the main gap in P1-4.

## What changed

| File | Change |
| --- | --- |
| `desktop/electron/pause.ts` (new) | Pure helpers: `normalizePauseKey`, `sanitizePausedUntil`, `setTimedPause`, `clearTimedPause`, `pauseRemainingMs`, `isTimedPaused`, `activePausedUntil`, `formatPauseRemaining`, plus the `PAUSE_HOUR_MS` / `MAX_PAUSE_AHEAD_MS` / `MAX_PAUSED_UNTIL_ENTRIES` constants. |
| `desktop/shared/types.ts` | `Settings.pausedUntil: Record<string, number>` (app key -> epoch ms), optional `SettingsPatch.pausedUntil`, and `LiveInfo.pausedUntil` so renderer code can read active timed pauses from `state.live` (app state also carries them in `state.settings.pausedUntil`). |
| `desktop/electron/engine/store.ts` | Default `pausedUntil: {}`; sanitize on load, on update and when settings are returned; expired entries are dropped whenever settings are saved. `pausedApps` (permanent pauses) is unchanged and independent. |
| `desktop/electron/main.ts` | Removed `tempPausedApps`. `isTempPaused()` now reads `store.getSettings().pausedUntil` via `isTimedPaused`. `pauseBubbleApp(rawProc, true)` saves a deadline of `now + 1 hour` and arms an expiry timer; `pauseBubbleApp(rawProc, false)` still saves a permanent pause and clears any timed deadline for that app. Expiry timers are re-armed at startup (`armAllPauseExpiries()` in `whenReady`), clear expired entries, refresh live checking, and broadcast state/tray. The tray **Pause for &lt;app&gt;** item shows remaining time, e.g. `Pause for Notepad (58 min left)`, and toggles off both a permanent and a timed pause. Timers are cleared on `before-quit`. |
| `desktop/scripts/check-pause.ts` (new) | 14 checks for the helpers and Store persistence (below). |
| `desktop/scripts/check-adaptive-safety.ts` | Test-local `Settings` literal gained `pausedUntil: {}` (no behavior change). |

### Rules in `pause.ts`

- **Key:** trimmed, lowercased, control characters and repeated spaces
  collapsed, a trailing `.exe` removed and trimmed again; capped at 80
  characters. `"Notepad.exe"`, `"notepad"` and `" NOTEPAD "` are the same app.
- **Accepted deadline:** a finite number, strictly in the future and no more
  than 24 hours ahead of `now`; fractions are floored. Expired, non-numeric,
  over-far and empty-key entries are dropped.
- **Duplicates** that normalize to the same key merge and keep the later
  deadline. The result is sorted by key and capped at 100 entries, and is
  always a fresh object (no shared references with the input or the store).
- **Missing/expired** deadline: `isTimedPaused` is false and
  `pauseRemainingMs` is 0, so an expired pause can never block checking or
  re-enabling.
- **Permanent pauses** remain in `settings.pausedApps` and do not interact
  with `pausedUntil`. Re-enabling an app from the tray clears both lists for
  that app.

## Behaviour before and after

| Situation | Before | After |
| --- | --- | --- |
| Turn off in Word for 1 hour, then quit and reopen Pencraft within the hour | Word was checked again after restart | Word stays paused until the saved deadline (`settings.json` -> `settings.pausedUntil.word`), and the expiry timer is re-armed at startup |
| The deadline passes while Pencraft is running | Timer removed the in-memory entry and refreshed live checking/tray | Same, plus the expired entry is removed from saved settings |
| The deadline passes while Pencraft is closed | n/a (nothing was saved) | Load sanitizer drops the expired entry; the app is not paused |
| Open the tray menu while the app is timed-paused | Checkbox label `Pause for &lt;app&gt;`, checked state compared a name without `.exe` | Checkbox is checked and the label shows the remaining time, e.g. `Pause for Notepad (58 min left)` |
| Uncheck **Pause for &lt;app&gt;** while timed-paused | Removed only a permanent pause entry | Clears the timed deadline and any permanent entry for that app, cancels its timer and resumes checking |
| Another settings change (e.g. turning live checking off/on) | n/a | The saved timed pause is kept (still active, still expires on time) |
| Read state from the renderer | Timed pause was invisible | `state.settings.pausedUntil` and `state.live.pausedUntil` list the active deadlines |

Settings and Home renderer views still show only the permanent `pausedApps`
list; they do not yet display the timed-pause remaining time. The tray menu
and app state do. That small UI addition was left out of this focused change.

## Checks run

From `desktop/` on Linux (Node 24.22.1):

| Check | Command | Result |
| --- | --- | --- |
| Timed-pause helpers and Store persistence | `npx esbuild scripts/check-pause.ts --bundle --platform=node --format=esm --outfile=scripts/.check-pause.mjs && node scripts/.check-pause.mjs` | **14 passed, 0 failed** |
| Adaptive/safety harness (unchanged behavior) | `npx esbuild scripts/check-adaptive-safety.ts --bundle --platform=node --format=esm --outfile=scripts/.check-adaptive-safety.mjs --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff && node scripts/.check-adaptive-safety.mjs` | **27 passed, 0 failed** |
| Native safety checks (unchanged behavior) | `npx esbuild scripts/check-native-safety.ts --bundle --platform=node --format=esm --outfile=/tmp/pcn.mjs && node /tmp/pcn.mjs` | **10 passed, 0 failed** |
| TypeScript | `npm run typecheck` | **pass** (exit 0) |
| Build (main, preload, renderer) | `npm run build` | **pass** (exit 0) |
| Existing writing harness | `scripts/v2-check.ts` (bundled) | **30 passed, 2 failed** — the same two pre-existing stale Codex `version` assertions (`2.1.1` vs `2.1.3`) recorded in the baseline manifest; no new failure |

What the 14 pause checks cover: key normalization (case, `.exe`,
whitespace, control characters, length cap, invalid input); sanitizer
rejection of non-objects and invalid/expired/over-far entries; duplicate-key
merge keeping the later deadline; the 100-entry cap, key ordering and fresh
objects; set/overwrite/clear without mutating the input; expired or over-far
set clearing the entry; per-app remaining time and expiry exactly at the
deadline; active-pause copy; label formatting; Store defaults and copies;
persisting a deadline and reading it from a new `Store` (restart); keeping it
through unrelated updates; dropping expired/invalid/over-far entries on load
and on save; independence from permanent `pausedApps`; and a simulated
one-hour pause seeded before quit that is still active 20 minutes after a
restart (`40 min left`) and inactive one second after the deadline.

## What is not tested / next steps

- **Real Windows 10/11 and macOS app:** the tray label, bubble menu action,
  expiry timer after a real quit/reopen, clock changes and sleep/wake have not
  been exercised. Verify on disposable hardware: turn off an app for an hour,
  quit, reopen before the hour, confirm the tray label/state and that the app
  stays unchecked; wait for expiry or change the saved deadline and confirm
  checking resumes and the entry is removed from `settings.json`.
- **Renderer display:** optionally show the remaining time in Settings
  ("Paused apps") and Home using `state.live.pausedUntil` with the same
  `formatPauseRemaining` rule; not done here because those renderer files
  were outside this lane.
- **Existing unrelated naming gap:** `SettingsTab` stores permanent paused
  names without `.exe` while live-session compares lowercased process names
  that may include `.exe`; the tray toggle now clears both spellings, but the
  permanent-pause key format itself was not changed here.
- **Helper restart backoff:** after 8 consecutive helper restart attempts
  there is still no later automatic retry (reported in
  [`native-source-review.md`](native-source-review.md)); not changed here.

## Files changed

- `desktop/electron/pause.ts` (new)
- `desktop/shared/types.ts`
- `desktop/electron/engine/store.ts`
- `desktop/electron/main.ts` (pause, tray and bubble functions; startup and quit hooks)
- `desktop/scripts/check-pause.ts` (new)
- `desktop/scripts/check-adaptive-safety.ts` (test `Settings` literal only)
- `docs/evidence/pause-persistence.md` (this file)
- `docs/evidence/native-source-review.md` (P1-4 row and one-hour pause note)
