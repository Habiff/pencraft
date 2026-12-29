// Timed-pause persistence checks (no Electron, no network, no real timers).
// Bundle and run from desktop/:
//   npx esbuild scripts/check-pause.ts --bundle --platform=node --format=esm --outfile=scripts/.check-pause.mjs
//   node scripts/.check-pause.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  MAX_PAUSED_UNTIL_ENTRIES,
  MAX_PAUSE_AHEAD_MS,
  PAUSE_HOUR_MS,
  activePausedUntil,
  clearTimedPause,
  formatPauseRemaining,
  isTimedPaused,
  normalizePauseKey,
  pauseRemainingMs,
  sanitizePausedUntil,
  setTimedPause,
} from '../electron/pause'
import { Store, type KeyCrypto } from '../electron/engine/store'

let passed = 0
let failed = 0

function test(name: string, fn: () => void): void {
  try {
    fn()
    passed += 1
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}: ${error instanceof Error ? error.stack || error.message : String(error)}`)
  }
}

const crypto: KeyCrypto = {
  encrypt: (value) => `b64:${Buffer.from(value).toString('base64')}`,
  decrypt: (value) => Buffer.from(value.replace(/^b64:/, ''), 'base64').toString('utf8'),
}

const T = 1_800_000_000_000

test('pause keys normalize case, .exe, whitespace and control characters', () => {
  assert.equal(normalizePauseKey('Notepad.exe'), 'notepad')
  assert.equal(normalizePauseKey('  NOTEPAD  '), 'notepad')
  assert.equal(normalizePauseKey('WinWord.EXE'), 'winword')
  assert.equal(normalizePauseKey('my\u0000app\n.exe'), 'my app')
  assert.equal(normalizePauseKey(''), '')
  assert.equal(normalizePauseKey('   '), '')
  assert.equal(normalizePauseKey(undefined), '')
  assert.equal(normalizePauseKey(42), '')
  assert.equal(normalizePauseKey('a'.repeat(200)).length, 80)
})

test('sanitizePausedUntil rejects non-objects and keeps only valid future deadlines', () => {
  assert.deepEqual(sanitizePausedUntil(undefined, T), {})
  assert.deepEqual(sanitizePausedUntil(null, T), {})
  assert.deepEqual(sanitizePausedUntil([], T), {})
  assert.deepEqual(sanitizePausedUntil('notepad', T), {})
  assert.deepEqual(
    sanitizePausedUntil(
      {
        'Notepad.exe': T + 60_000,
        ' word ': T + PAUSE_HOUR_MS,
        expired: T,
        'just-expired': T - 1,
        nan: Number.NaN,
        inf: Number.POSITIVE_INFINITY,
        text: 'soon',
        zero: 0,
        'too-far': T + MAX_PAUSE_AHEAD_MS + 1,
        'edge-future': T + MAX_PAUSE_AHEAD_MS,
        fractional: T + 1500.9,
      },
      T,
    ),
    {
      'edge-future': T + MAX_PAUSE_AHEAD_MS,
      fractional: T + 1500,
      notepad: T + 60_000,
      word: T + PAUSE_HOUR_MS,
    },
  )
})

test('sanitizePausedUntil merges duplicate app keys and keeps the later deadline', () => {
  const out = sanitizePausedUntil(
    {
      'Notepad.EXE': T + 60_000,
      ' notepad ': T + 120_000,
      notepad: T + 90_000,
    },
    T,
  )
  assert.deepEqual(out, { notepad: T + 120_000 })
})

test('sanitizePausedUntil caps entries, sorts keys and returns a fresh object', () => {
  const raw: Record<string, number> = {}
  for (let i = 0; i < 150; i += 1) raw[`app-${String(i).padStart(3, '0')}`] = T + PAUSE_HOUR_MS - i
  const out = sanitizePausedUntil(raw, T)
  const keys = Object.keys(out)
  assert.equal(keys.length, MAX_PAUSED_UNTIL_ENTRIES)
  assert.deepEqual(keys, [...keys].sort())
  assert.deepEqual(keys.slice(0, 3), ['app-000', 'app-001', 'app-002'])
  out['app-000'] = 1
  assert.notEqual(raw['app-000'], 1)
  assert.equal(Object.keys(raw).length, 150)
})

test('setTimedPause adds, overwrites and clears without mutating the input', () => {
  const base = { word: T + PAUSE_HOUR_MS }
  const added = setTimedPause(base, 'Notepad.exe', T + 30_000, T)
  assert.deepEqual(added, { notepad: T + 30_000, word: T + PAUSE_HOUR_MS })
  assert.deepEqual(base, { word: T + PAUSE_HOUR_MS })

  const replaced = setTimedPause(added, 'notepad', T + 90_000, T)
  assert.deepEqual(replaced, { notepad: T + 90_000, word: T + PAUSE_HOUR_MS })

  // An expired or over-long deadline clears the entry instead of persisting nonsense.
  assert.deepEqual(setTimedPause(added, 'notepad', T - 1, T), { word: T + PAUSE_HOUR_MS })
  assert.deepEqual(setTimedPause(added, 'notepad', T + MAX_PAUSE_AHEAD_MS + 1, T), { word: T + PAUSE_HOUR_MS })
  assert.deepEqual(setTimedPause(added, '', T + 10_000, T), added)
})

test('clearTimedPause removes only the named app and drops expired entries', () => {
  const base = { notepad: T + 60_000, word: T + 120_000, old: T - 5 }
  assert.deepEqual(clearTimedPause(base, 'NOTEPAD.exe', T), { word: T + 120_000 })
  assert.deepEqual(clearTimedPause(base, 'chrome', T), { notepad: T + 60_000, word: T + 120_000 })
  assert.deepEqual(clearTimedPause(base, '', T), { notepad: T + 60_000, word: T + 120_000 })
  assert.deepEqual(base, { notepad: T + 60_000, word: T + 120_000, old: T - 5 })
})

test('pauseRemainingMs and isTimedPaused are per app and expire at the deadline', () => {
  const paused = { notepad: T + 60_000, winword: T + PAUSE_HOUR_MS }
  assert.equal(pauseRemainingMs(paused, 'Notepad.exe', T), 60_000)
  assert.equal(pauseRemainingMs(paused, 'notepad', T + 59_999), 1)
  assert.equal(isTimedPaused(paused, 'notepad', T + 59_999), true)
  assert.equal(pauseRemainingMs(paused, 'notepad', T + 60_000), 0)
  assert.equal(isTimedPaused(paused, 'notepad', T + 60_000), false)
  assert.equal(isTimedPaused(paused, 'notepad', T + 600_000), false)
  assert.equal(isTimedPaused(paused, 'winword', T), true)
  assert.equal(isTimedPaused(paused, 'chrome', T), false)
  assert.equal(pauseRemainingMs(paused, '', T), 0)
  assert.equal(pauseRemainingMs(paused, 'notepad', T + 10_000_000), 0)
  assert.equal(isTimedPaused(undefined, 'notepad', T), false)
  assert.equal(isTimedPaused({ notepad: Number.NaN }, 'notepad', T), false)
})

test('activePausedUntil returns a sanitized copy of only active entries', () => {
  const paused = { notepad: T + 60_000, word: T + 120_000, old: T - 1 }
  const active = activePausedUntil(paused, T + 60_000)
  assert.deepEqual(active, { word: T + 120_000 })
  assert.equal(paused.notepad, T + 60_000)
})

test('formatPauseRemaining gives short labels', () => {
  assert.equal(formatPauseRemaining(0), '')
  assert.equal(formatPauseRemaining(-5), '')
  assert.equal(formatPauseRemaining(Number.NaN), '')
  assert.equal(formatPauseRemaining(1), '1 min left')
  assert.equal(formatPauseRemaining(59_000), '1 min left')
  assert.equal(formatPauseRemaining(59 * 60_000), '59 min left')
  assert.equal(formatPauseRemaining(PAUSE_HOUR_MS), '1 hr left')
  assert.equal(formatPauseRemaining(PAUSE_HOUR_MS + 5 * 60_000), '1 hr 5 min left')
  assert.equal(formatPauseRemaining(25 * 60 * 60_000), '1 day left')
  assert.equal(formatPauseRemaining(50 * 60 * 60_000), '2 days left')
})

function withStore(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'pencraft-pause-'))
  try {
    fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('store: pausedUntil defaults to empty and getSettings returns a copy', () => {
  withStore((dir) => {
    const store = new Store(dir, ['en'], crypto)
    assert.deepEqual(store.getSettings().pausedUntil, {})
    const settings = store.getSettings()
    settings.pausedUntil.notepad = Date.now() + 60_000
    assert.deepEqual(store.getSettings().pausedUntil, {})
    assert.deepEqual(store.getSettings().pausedApps, [])
  })
})

test('store: timed pause persists, survives a restart and stays through other updates', () => {
  withStore((dir) => {
    const store = new Store(dir, ['en'], crypto)
    const until = Date.now() + PAUSE_HOUR_MS
    const updated = store.updateSettings({ pausedUntil: { 'Notepad.exe': until } })
    assert.equal(updated.pausedUntil.notepad, until)

    const reloaded = new Store(dir, ['en'], crypto)
    assert.equal(reloaded.getSettings().pausedUntil.notepad, until)
    assert.equal(isTimedPaused(reloaded.getSettings().pausedUntil, 'NOTEPAD'), true)

    // An unrelated settings change must not drop the saved timed pause.
    reloaded.updateSettings({ liveCheckingEnabled: false })
    const again = new Store(dir, ['en'], crypto)
    assert.equal(again.getSettings().pausedUntil.notepad, until)
    assert.deepEqual(again.getSettings().pausedApps, [])
  })
})

test('store: expired, invalid and over-far deadlines are dropped on load and save', () => {
  withStore((dir) => {
    const store = new Store(dir, ['en'], crypto)
    const settingsFile = join(dir, 'settings.json')
    const raw = JSON.parse(readFileSync(settingsFile, 'utf8'))
    raw.settings.pausedUntil = {
      'Notepad.exe': Date.now() + PAUSE_HOUR_MS,
      expired: Date.now() - 1000,
      text: 'soon',
      'too-far': Date.now() + MAX_PAUSE_AHEAD_MS + 60_000,
      '': Date.now() + 1000,
    }
    writeFileSync(settingsFile, JSON.stringify(raw, null, 2))

    const loaded = new Store(dir, ['en'], crypto)
    const paused = loaded.getSettings().pausedUntil
    assert.deepEqual(Object.keys(paused), ['notepad'])
    assert.equal(isTimedPaused(paused, 'notepad'), true)

    const updated = loaded.updateSettings({ pausedUntil: { a: Date.now() + 60_000, b: Date.now() - 5 } as Record<string, number> })
    assert.deepEqual(Object.keys(updated.pausedUntil), ['a'])
    const afterSave = JSON.parse(readFileSync(settingsFile, 'utf8'))
    assert.deepEqual(Object.keys(afterSave.settings.pausedUntil), ['a'])

    // An entry that expires while saved is removed the next time settings are saved.
    const soon = Date.now() + 30
    loaded.updateSettings({ pausedUntil: { soon } })
    const wait = Date.now() + 60
    while (Date.now() < wait) {
      // busy-wait a few milliseconds so the saved deadline is in the past
    }
    loaded.updateSettings({ liveCheckingEnabled: true })
    const cleaned = JSON.parse(readFileSync(settingsFile, 'utf8'))
    assert.deepEqual(cleaned.settings.pausedUntil, {})
  })
})

test('store: permanent pausedApps and timed pausedUntil stay independent', () => {
  withStore((dir) => {
    const store = new Store(dir, ['en'], crypto)
    const until = Date.now() + PAUSE_HOUR_MS
    store.updateSettings({ pausedApps: ['Winword.exe'], pausedUntil: { 'notepad.exe': until } })
    let settings = new Store(dir, ['en'], crypto).getSettings()
    assert.deepEqual(settings.pausedApps, ['winword.exe'])
    assert.equal(settings.pausedUntil.notepad, until)

    // Re-enabling the permanently paused app does not clear a different app's timed pause.
    settings = store.updateSettings({ pausedApps: [] })
    assert.deepEqual(settings.pausedApps, [])
    assert.equal(settings.pausedUntil.notepad, until)

    // Clearing the timed pause does not touch permanent pauses.
    settings = store.updateSettings({ pausedApps: ['winword.exe'], pausedUntil: clearTimedPause(settings.pausedUntil, 'notepad') })
    assert.deepEqual(settings.pausedApps, ['winword.exe'])
    assert.deepEqual(settings.pausedUntil, {})
  })
})

test('store: one-hour pause seeded before quit is still active after a restart and then expires', () => {
  withStore((dir) => {
    // Simulates the persisted state main.ts writes when the bubble menu sets a pause.
    const now = Date.now()
    const until = now + PAUSE_HOUR_MS
    const store = new Store(dir, ['en'], crypto)
    store.updateSettings({ pausedUntil: setTimedPause({}, 'Notepad.exe', until, now) })

    // App "restart" 20 minutes later: the deadline comes from disk, not memory.
    const restarted = new Store(dir, ['en'], crypto)
    const paused = restarted.getSettings().pausedUntil
    const twentyMinutesLater = now + 20 * 60_000
    assert.equal(isTimedPaused(paused, 'notepad', twentyMinutesLater), true)
    assert.equal(pauseRemainingMs(paused, 'notepad', twentyMinutesLater), 40 * 60_000)
    assert.equal(formatPauseRemaining(pauseRemainingMs(paused, 'notepad', twentyMinutesLater)), '40 min left')

    // One hour and a second after the pause was set, it no longer applies.
    assert.equal(isTimedPaused(paused, 'notepad', until + 1000), false)
    assert.equal(pauseRemainingMs(paused, 'notepad', until + 1000), 0)
  })
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
