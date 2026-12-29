import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { focusBrowserExtensionSetup } from '../desktop/src/renderer/lib/extensionSetup.ts'

const settingsSource = readFileSync(
  process.env.PENCRAFT_SETTINGS_SOURCE || new URL('../desktop/src/renderer/SettingsTab.tsx', import.meta.url),
  'utf8',
)

test('browser setup shortcut appears before the live checking settings', () => {
  const shortcut = settingsSource.indexOf('Set up browser extension')
  const live = settingsSource.indexOf('<h3>Live checking</h3>')
  assert.ok(shortcut >= 0 && live > shortcut)
  assert.match(settingsSource, /focusBrowserExtensionSetup\(browserTokenCopyRef\.current\)/)
})

test('shortcut targets the existing uniquely labeled Copy button, not a new token flow', () => {
  assert.equal((settingsSource.match(/ref=\{browserTokenCopyRef\}/g) || []).length, 1)
  assert.match(settingsSource, /ref=\{browserTokenCopyRef\}[\s\S]{0,250}aria-label="Copy local bridge token"[\s\S]{0,100}onClick=\{\(\) => void copyToken\(\)\}/)
  assert.match(settingsSource, /navigator\.clipboard\.writeText\(state\.extension\.token\)/)
})

test('token label belongs to a labeled group instead of a non-labelable span', () => {
  assert.doesNotMatch(settingsSource, /<label htmlFor="extension-token">/)
  assert.match(settingsSource, /id="extension-token-label"/)
  assert.match(settingsSource, /role="group" aria-labelledby="extension-token-label"/)
  assert.match(settingsSource, /aria-label=\{tokenVisible \? 'Hide local bridge token' : 'Show local bridge token'\}/)
})

test('activation scrolls then focuses the exact supplied control without triggering a copy', () => {
  const events = []
  const target = {
    scrollIntoView(options) { events.push(['scroll', options]) },
    focus(options) { events.push(['focus', options]) },
    click() { throw new Error('must not invoke copy') },
  }
  assert.equal(focusBrowserExtensionSetup(target), true)
  assert.deepEqual(events, [
    ['scroll', { block: 'nearest', inline: 'nearest', behavior: 'auto' }],
    ['focus', { preventScroll: true }],
  ])
})

test('missing control fails closed and leaves manual setup available', () => {
  assert.equal(focusBrowserExtensionSetup(null), false)
})

test('failed scroll never invokes focus or copies a token', () => {
  let focused = false
  assert.equal(focusBrowserExtensionSetup({
    scrollIntoView() { throw new Error('not available') },
    focus() { focused = true },
  }), false)
  assert.equal(focused, false)
})

test('failed focus is reported without copying or changing bridge configuration', () => {
  assert.equal(focusBrowserExtensionSetup({
    scrollIntoView() {},
    focus() { throw new Error('not available') },
  }), false)
})
