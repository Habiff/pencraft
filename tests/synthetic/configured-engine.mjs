import assert from 'node:assert/strict'
import { liveProofreadAllowed, configuredEngineFallback, proofreadWithConfiguredEngine } from '../../desktop/shared/configured-engine.mjs'

const calls = []
const custom = { label: 'Custom test', baseUrl: 'http://127.0.0.1:9', model: 'double' }
const selected = await proofreadWithConfiguredEngine(
  'teh cat',
  'custom',
  async () => custom,
  async (text, endpoint) => {
    calls.push({ text, endpoint })
    return { issues: [{ id: 'c1', original: 'teh', replacement: 'the', start: 0, end: 3 }] }
  },
)
assert.equal(selected.requested, true)
assert.equal(selected.label, 'Custom test')
assert.equal(selected.issues[0].replacement, 'the')
assert.equal(calls.length, 1)
assert.equal(calls[0].endpoint, custom)

const unavailable = await proofreadWithConfiguredEngine('teh cat', 'custom', async () => null, async () => {
  throw new Error('must not call')
})
assert.equal(unavailable.requested, false)
assert.match(unavailable.fallback, /not connected/)
assert.match(unavailable.fallback, /No text was sent/)

const offline = await proofreadWithConfiguredEngine('teh cat', 'offline', async () => {
  throw new Error('must not resolve')
}, async () => {
  throw new Error('must not call')
})
assert.equal(offline.requested, false)
assert.equal(offline.fallback, '')
assert.equal(liveProofreadAllowed('light'), true)
assert.equal(configuredEngineFallback('light', null), 'Light AI is not available. Built-in checks still run. No text was sent.')
console.log('PASS configured engine: selected custom correction, unavailable fallback, no hidden request')
