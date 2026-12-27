// Collision-aware placement for the Pencraft floating badge.
//
// The badge is always anchored OUTSIDE the tracked field: beside it (right or
// left), below it or above it. It never overlaps the field (text and caret)
// and never overlaps caller-provided obstacles (for example send and voice
// buttons in a web composer). When no safe spot exists, placement returns
// null and the caller hides the badge.
//
// The browser extension keeps a matching copy in extension/content.js. Keep
// both implementations in sync.

const DEFAULT_SIDES = ['right', 'left', 'below', 'above']

function intersects(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

function expand(rect, pad) {
  const left = pad && pad.left ? pad.left : 0
  const top = pad && pad.top ? pad.top : 0
  const right = pad && pad.right ? pad.right : 0
  const bottom = pad && pad.bottom ? pad.bottom : 0
  return {
    x: rect.x - left,
    y: rect.y - top,
    width: rect.width + left + right,
    height: rect.height + top + bottom,
  }
}

function insideViewport(rect, viewport, edge) {
  return (
    rect.x >= viewport.x + edge &&
    rect.y >= viewport.y + edge &&
    rect.x + rect.width <= viewport.x + viewport.width - edge &&
    rect.y + rect.height <= viewport.y + viewport.height - edge
  )
}

function isBlocked(rect, field, obstacles, obstaclePad) {
  if (intersects(rect, field)) return true
  const pad = { left: obstaclePad, top: obstaclePad, right: obstaclePad, bottom: obstaclePad }
  for (const obstacle of obstacles) {
    if (intersects(rect, expand(obstacle, pad))) return true
  }
  return false
}

function scan(start, end, step) {
  const out = []
  if (start === end) return [start]
  if (start < end) {
    for (let value = start; value < end; value += step) out.push(value)
    out.push(end)
  } else {
    for (let value = start; value > end; value -= step) out.push(value)
    out.push(end)
  }
  return [...new Set(out)]
}

function* sidePositions(side, field, badge, gap, step) {
  if (side === 'right' || side === 'left') {
    const x = side === 'right' ? field.x + field.width + gap : field.x - gap - badge.width
    const bottomAligned = field.y + field.height - badge.height
    for (const y of scan(bottomAligned, field.y, step)) yield { x, y }
  } else {
    const y = side === 'below' ? field.y + field.height + gap : field.y - gap - badge.height
    const rightAligned = field.x + field.width - badge.width
    for (const x of scan(field.x, rightAligned, step)) yield { x, y }
  }
}

/**
 * Validate a badge tile at an exact position. The hover pad reserves space for
 * hover controls (the controls must also stay outside the field and obstacles).
 * Returns the placement with its reserved window, or null when unsafe.
 */
export function placeBadgeAt(field, badge, x, y, pad, options = {}) {
  const viewport = options.viewport
  if (!viewport) return null
  const edge = options.edge ?? 6
  const obstacles = options.obstacles ?? []
  const obstaclePad = options.obstaclePad ?? 0
  const tile = { x, y, width: badge.width, height: badge.height }
  const windowRect = expand(tile, pad ?? {})
  if (!insideViewport(windowRect, viewport, edge)) return null
  if (isBlocked(windowRect, field, obstacles, obstaclePad)) return null
  return { x, y, width: badge.width, height: badge.height, window: windowRect, pad: pad ?? {} }
}

/**
 * Pick the first safe anchor around the field.
 *
 * options:
 *   viewport     {x,y,width,height} available area (screen work area or the page viewport)
 *   obstacles    rects to avoid besides the field (controls, buttons, etc.)
 *   obstaclePad  extra clearance around each obstacle (default 0)
 *   gap          distance between field edge and badge (default 8)
 *   edge         viewport edge margin (default 6)
 *   step         scan step along a side (default 8)
 *   sides        side preference order (default right, left, below, above)
 *   hoverPads    map side -> pad object or array of pad objects. Each pad is
 *                added around the badge to reserve room for hover controls.
 */
export function placeBadgeOutsideField(field, badge, options = {}) {
  const viewport = options.viewport
  if (!viewport) return null
  const gap = options.gap ?? 8
  const edge = options.edge ?? 6
  const step = options.step ?? 8
  const sides = options.sides ?? DEFAULT_SIDES
  const hoverPads = options.hoverPads ?? {}
  const obstacles = options.obstacles ?? []
  for (const side of sides) {
    const raw = hoverPads[side]
    const pads = raw == null ? [{}] : Array.isArray(raw) ? raw : [raw]
    for (const pos of sidePositions(side, field, badge, gap, step)) {
      for (const pad of pads) {
        const placed = placeBadgeAt(field, badge, pos.x, pos.y, pad, options)
        if (placed) return { ...placed, side }
      }
    }
  }
  return null
}
