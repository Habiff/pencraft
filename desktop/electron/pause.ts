// Timed per-app pauses (for example "Turn off in Word for 1 hour").
//
// Deadlines are stored in settings as app key -> epoch milliseconds, so a
// timed pause survives a restart. Only one-hour pauses exist in the UI; the
// sanitizer drops expired values and caps how far ahead a stored deadline may
// be, so an old or corrupt file can never pause an app indefinitely.
// Permanent pauses stay in settings.pausedApps and are not handled here.

export const PAUSE_HOUR_MS = 60 * 60 * 1000
export const MAX_PAUSE_AHEAD_MS = 24 * 60 * 60 * 1000
export const MAX_PAUSED_UNTIL_ENTRIES = 100
export const MAX_PAUSE_KEY_LENGTH = 80

/**
 * Canonical key for a process or app name: trimmed, lowercased, control
 * characters removed and a trailing `.exe` dropped, so "Notepad.exe",
 * "notepad" and " NOTEPAD " all map to the same app.
 */
export function normalizePauseKey(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/\.exe$/, '')
    .trim()
  return cleaned.slice(0, MAX_PAUSE_KEY_LENGTH)
}

/**
 * Return a clean copy of a pausedUntil map. Entries that are not finite
 * numbers, are already expired, or are more than a day in the future are
 * dropped. Duplicate keys (for example "Notepad" and "notepad.exe") merge,
 * keeping the later deadline. The result is capped at 100 entries in a
 * deterministic (key-sorted) order and never shares objects with the input.
 */
export function sanitizePausedUntil(raw: unknown, now = Date.now()): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const kept = new Map<string, number>()
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const name = normalizePauseKey(key)
    if (!name) continue
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const until = Math.floor(value)
    if (until <= now) continue
    if (until > now + MAX_PAUSE_AHEAD_MS) continue
    const previous = kept.get(name)
    if (previous === undefined || until > previous) kept.set(name, until)
  }
  return Object.fromEntries(
    [...kept.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(0, MAX_PAUSED_UNTIL_ENTRIES),
  )
}

/** Set one timed pause. Returns a sanitized copy; an expired `until` clears the entry. */
export function setTimedPause(
  current: Record<string, number> | undefined,
  processName: string,
  until: number,
  now = Date.now(),
): Record<string, number> {
  const base = sanitizePausedUntil(current, now)
  const key = normalizePauseKey(processName)
  if (!key) return base
  const { [key]: _previous, ...rest } = base
  return sanitizePausedUntil({ ...rest, [key]: until }, now)
}

/** Remove one timed pause. Returns a sanitized copy. */
export function clearTimedPause(
  current: Record<string, number> | undefined,
  processName: string,
  now = Date.now(),
): Record<string, number> {
  const base = sanitizePausedUntil(current, now)
  const key = normalizePauseKey(processName)
  if (!key) return base
  const { [key]: _removed, ...rest } = base
  return rest
}

/** Milliseconds left on an active timed pause for this app; 0 when none or expired. */
export function pauseRemainingMs(
  pausedUntil: Record<string, number> | undefined,
  processName: string,
  now = Date.now(),
): number {
  if (!pausedUntil || typeof pausedUntil !== 'object') return 0
  const key = normalizePauseKey(processName)
  if (!key) return 0
  const until = pausedUntil[key]
  if (typeof until !== 'number' || !Number.isFinite(until)) return 0
  return Math.max(0, Math.floor(until) - now)
}

/** True while a valid timed pause is active for this app. */
export function isTimedPaused(
  pausedUntil: Record<string, number> | undefined,
  processName: string,
  now = Date.now(),
): boolean {
  return pauseRemainingMs(pausedUntil, processName, now) > 0
}

/** Copy of only the active timed pauses at this moment. */
export function activePausedUntil(
  pausedUntil: Record<string, number> | undefined,
  now = Date.now(),
): Record<string, number> {
  return sanitizePausedUntil(pausedUntil, now)
}

/** Short label for the tray menu, for example "59 min left" or "1 hr left". */
export function formatPauseRemaining(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const minutes = Math.max(1, Math.ceil(ms / 60_000))
  if (minutes < 60) return `${minutes} min left`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours >= 24) {
    const days = Math.floor(hours / 24)
    return `${days} day${days === 1 ? '' : 's'} left`
  }
  return rest > 0 ? `${hours} hr ${rest} min left` : `${hours} hr left`
}
