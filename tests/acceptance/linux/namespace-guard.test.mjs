import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verifyLoopbackNamespace } from './namespace-guard.mjs'

const clean = {
  current: 'net:[2]', host: 'net:[1]',
  interfaces: [{ name: 'lo', address: '00:00:00:00:00:00', flags: '0x9', operstate: 'up' }],
  routes4: [], routes6: [],
}

test('accepts only up loopback and empty IPv4/IPv6 route tables', () => {
  assert.equal(verifyLoopbackNamespace(clean).ok, true)
})
test('rejects host namespace match', () => {
  assert.equal(verifyLoopbackNamespace({ ...clean, host: clean.current }).ok, false)
})
test('rejects missing host namespace evidence', () => {
  assert.equal(verifyLoopbackNamespace({ ...clean, host: '' }).ok, false)
})
test('rejects additional interface', () => {
  assert.equal(verifyLoopbackNamespace({ ...clean, interfaces: [...clean.interfaces, { name: 'eth0', flags: '0x1003', operstate: 'up' }] }).ok, false)
})
test('rejects loopback down', () => {
  assert.equal(verifyLoopbackNamespace({ ...clean, interfaces: [{ name: 'lo', flags: '0x8', operstate: 'down' }] }).ok, false)
})
test('accepts loopback-local routes but rejects non-loopback routes', () => {
  const withLo4 = { ...clean, routes4: [['lo', '00000000', '00000000', '0001', '0', '0', '0', '00000000', '0', '0', '0']] }
  assert.equal(verifyLoopbackNamespace(withLo4).ok, true)
  const withLo6 = { ...clean, routes6: [['00000000000000000000000000000001', '80', '00000000000000000000000000000000', '00', '00000000000000000000000000000000', '00000000', '00000000', '00000000', '00000001', 'lo']] }
  assert.equal(verifyLoopbackNamespace(withLo6).ok, true)
  assert.equal(verifyLoopbackNamespace({ ...clean, routes4: [['eth0', '00000000']] }).ok, false)
  assert.equal(verifyLoopbackNamespace({ ...clean, routes6: [['00000000000000000000000000000000', '00', '0', '0', '0', '0', '0', '0', '1', 'eth0']] }).ok, false)
})