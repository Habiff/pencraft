import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BASELINE_ALERT_FAILURES, baselineAlertDefectReproduced, classifyExit, EXIT } from './exit-classifier.mjs'

const expected = [...BASELINE_ALERT_FAILURES]

test('baseline exact four alert failures return REPRODUCTION exit 3', () => {
  assert.equal(classifyExit({ mode: 'baseline', failedIds: expected }), EXIT.BASELINE_REPRODUCED)
})
test('baseline no failures returns explicit NON_REPRODUCTION exit 2, never pass', () => {
  assert.equal(classifyExit({ mode: 'baseline', failedIds: [] }), EXIT.NON_REPRODUCTION)
})
test('baseline any unrelated failure returns 1 even with alert failures', () => {
  assert.equal(classifyExit({ mode: 'baseline', failedIds: [...expected, 'PC-LX-ACT-001'] }), EXIT.FAILURE)
})
test('baseline fatal error returns 1 even with exact alert IDs', () => {
  assert.equal(classifyExit({ mode: 'baseline', failedIds: expected, fatal: true }), EXIT.FAILURE)
})
test('baseline incomplete/extra alert set returns 1', () => {
  assert.equal(classifyExit({ mode: 'baseline', failedIds: expected.slice(1) }), EXIT.FAILURE)
  assert.equal(classifyExit({ mode: 'baseline', failedIds: [...expected, 'PC-LX-ALERT-003'] }), EXIT.FAILURE)
})
test('duplicates cannot manufacture exact reproduction', () => {
  assert.equal(classifyExit({ mode: 'baseline', failedIds: [...expected, ...expected] }), EXIT.BASELINE_REPRODUCED)
  assert.equal(classifyExit({ mode: 'baseline', failedIds: [...expected, 'PC-LX-ACT-001', 'PC-LX-ACT-001'] }), EXIT.FAILURE)
})
test('fixed mode requires all checks pass', () => {
  assert.equal(classifyExit({ mode: 'fixed', failedIds: [] }), EXIT.PASS)
  assert.equal(classifyExit({ mode: 'fixed', failedIds: ['PC-LX-ALERT-001'] }), EXIT.FAILURE)
  assert.equal(classifyExit({ mode: 'fixed', failedIds: [], fatal: true }), EXIT.FAILURE)
})
test('baseline expected set is exact and frozen', () => {
  assert.deepEqual(expected, ['PC-LX-ALERT-001', 'PC-LX-ALERT-002', 'PC-LX-ALERT-004', 'PC-LX-ALERT-005'])
  assert.equal(Object.isFrozen(BASELINE_ALERT_FAILURES), true)
  assert.equal(baselineAlertDefectReproduced(expected), true)
  assert.equal(baselineAlertDefectReproduced([]), false)
})