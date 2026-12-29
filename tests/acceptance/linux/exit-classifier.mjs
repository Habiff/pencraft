// Pure exit classifier. No browser, filesystem or network side effects.
export const BASELINE_ALERT_FAILURES = Object.freeze([
  'PC-LX-ALERT-001',
  'PC-LX-ALERT-002',
  'PC-LX-ALERT-004',
  'PC-LX-ALERT-005',
])

export function baselineAlertDefectReproduced(failedIds) {
  const ids = [...new Set(failedIds)]
  return ids.length === BASELINE_ALERT_FAILURES.length &&
    BASELINE_ALERT_FAILURES.every((id) => ids.includes(id)) &&
    ids.every((id) => BASELINE_ALERT_FAILURES.includes(id))
}

export const EXIT = Object.freeze({
  PASS: 0,
  FAILURE: 1,
  NON_REPRODUCTION: 2,
  BASELINE_REPRODUCED: 3,
  NOT_RUN: 77,
})

/**
 * Baseline: 3 only for the exact four alert failures, 2 when no checks fail
 * (explicit NON_REPRODUCTION), 1 for any other failure or fatal error.
 * Fixed: 0 only when no checks fail, otherwise 1.
 */
export function classifyExit({ mode, failedIds, fatal = false }) {
  if (fatal) return EXIT.FAILURE
  const ids = [...new Set(failedIds)]
  if (mode === 'fixed') return ids.length === 0 ? EXIT.PASS : EXIT.FAILURE
  if (mode !== 'baseline') throw new Error(`Unknown mode: ${mode}`)
  if (ids.length === 0) return EXIT.NON_REPRODUCTION
  return baselineAlertDefectReproduced(ids) ? EXIT.BASELINE_REPRODUCED : EXIT.FAILURE
}