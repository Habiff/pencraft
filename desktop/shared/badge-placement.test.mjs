import assert from 'node:assert/strict'
import test from 'node:test'
import { placeBadgeAt, placeBadgeOutsideField } from './badge-placement.js'

const viewport = { x: 0, y: 0, width: 1000, height: 700 }
const field = { x: 100, y: 100, width: 500, height: 90 }
const badge = { width: 32, height: 32 }
const intersects = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

test('badge anchors beside the field by default, never inside it', () => {
  const p = placeBadgeOutsideField(field, badge, { viewport, gap: 8, edge: 6 })
  assert.ok(p)
  assert.equal(p.side, 'right')
  assert.equal(p.x, field.x + field.width + 8)
  assert.ok(!intersects(p.window, field), 'window must stay outside the field')
  assert.ok(p.window.x >= 6 && p.window.x + p.window.width <= viewport.width - 6)
})

test('badge moves left when there is no room on the right', () => {
  const rightField = { x: 640, y: 120, width: 340, height: 80 }
  const p = placeBadgeOutsideField(rightField, badge, { viewport, gap: 8, edge: 6 })
  assert.ok(p)
  assert.equal(p.side, 'left')
  assert.ok(p.x + p.width <= rightField.x - 8)
  assert.ok(!intersects(p.window, rightField))
})

test('badge uses above or below when both sides are blocked', () => {
  const wideField = { x: 20, y: 180, width: 960, height: 90 }
  const p = placeBadgeOutsideField(wideField, badge, { viewport, gap: 8, edge: 6 })
  assert.ok(p)
  assert.ok(p.side === 'below' || p.side === 'above')
  assert.ok(!intersects(p.window, wideField))
  assert.ok(p.y + p.height <= wideField.y - 8 || p.y >= wideField.y + wideField.height + 8)
})

test('badge avoids send and voice controls and picks a clear side', () => {
  const composer = { x: 100, y: 500, width: 800, height: 80 }
  const send = { x: 838, y: 546, width: 34, height: 34 }
  const voice = { x: 796, y: 546, width: 34, height: 34 }
  const p = placeBadgeOutsideField(composer, badge, {
    viewport,
    gap: 8,
    edge: 6,
    obstacles: [send, voice],
    obstaclePad: 4,
  })
  assert.ok(p)
  assert.ok(!intersects(p.window, composer))
  assert.ok(!intersects(p.window, send))
  assert.ok(!intersects(p.window, voice))
})

test('badge goes above a full-width bottom composer with a toolbar', () => {
  const composer = { x: 40, y: 520, width: 920, height: 76 }
  const toolbar = [
    { x: 48, y: 588, width: 34, height: 34 },
    { x: 90, y: 588, width: 34, height: 34 },
    { x: 880, y: 588, width: 34, height: 34 },
    { x: 838, y: 588, width: 34, height: 34 },
  ]
  const p = placeBadgeOutsideField(composer, badge, {
    viewport,
    gap: 8,
    edge: 6,
    obstacles: toolbar,
    obstaclePad: 4,
  })
  assert.ok(p)
  assert.ok(p.side === 'above' || p.side === 'below', String(p.side))
  assert.ok(!intersects(p.window, composer))
  for (const control of toolbar) assert.ok(!intersects(p.window, control))
})

test('hover controls are reserved and must also clear the field', () => {
  const normalPad = { left: 74, top: 6, right: 6, bottom: 6 }
  const flipPad = { left: 6, top: 6, right: 74, bottom: 6 }
  const f = { x: 100, y: 100, width: 300, height: 40 }
  // Normal (controls on the left) would cover the field when placed on the right.
  const auto = placeBadgeOutsideField(f, badge, {
    viewport,
    gap: 8,
    edge: 4,
    hoverPads: { right: [normalPad, flipPad], left: [normalPad], above: [normalPad], below: [normalPad] },
  })
  assert.ok(auto)
  assert.equal(auto.side, 'right')
  assert.deepEqual(auto.pad, flipPad)
  assert.ok(!intersects(auto.window, f))
  assert.equal(auto.window.width, 112)
  assert.equal(auto.window.height, 44)
})

test('badge hides when no safe space exists', () => {
  const huge = { x: 0, y: 0, width: 1000, height: 700 }
  assert.equal(placeBadgeOutsideField(huge, badge, { viewport, gap: 8, edge: 6 }), null)
  const tinyViewport = { x: 0, y: 0, width: 60, height: 60 }
  assert.equal(placeBadgeOutsideField({ x: 10, y: 10, width: 40, height: 40 }, badge, { viewport: tinyViewport, gap: 8, edge: 6 }), null)
})

test('placeBadgeAt rejects a dragged position over the field or an obstacle', () => {
  const options = { viewport, gap: 8, edge: 6, obstacles: [{ x: 650, y: 120, width: 40, height: 40 }], obstaclePad: 2 }
  assert.equal(placeBadgeAt(field, badge, 200, 120, {}, options), null, 'inside the field must be rejected')
  assert.equal(placeBadgeAt(field, badge, 650, 130, {}, options), null, 'over an obstacle must be rejected')
  const ok = placeBadgeAt(field, badge, 610, 120, {}, options)
  assert.ok(ok)
  assert.ok(!intersects(ok.window, field))
})

test('badge stays inside the viewport for fields near every edge', () => {
  for (const f of [
    { x: 6, y: 6, width: 120, height: 32 },
    { x: 860, y: 6, width: 120, height: 32 },
    { x: 6, y: 650, width: 120, height: 32 },
    { x: 860, y: 650, width: 120, height: 32 },
  ]) {
    const p = placeBadgeOutsideField(f, badge, { viewport, gap: 8, edge: 6 })
    assert.ok(p, JSON.stringify(f))
    assert.ok(!intersects(p.window, f))
    assert.ok(p.window.x >= 6 && p.window.y >= 6)
    assert.ok(p.window.x + p.window.width <= viewport.width - 6)
    assert.ok(p.window.y + p.window.height <= viewport.height - 6)
  }
})
