#!/usr/bin/env node
'use strict'
/*
 * Pencraft brand kit card renderer.
 * Writes docs/assets/brand-kit.png (3200x2400, drawn at 2x for sharp text).
 *
 * Usage:
 *   node scripts/brand-kit.cjs
 *
 * External tooling (not committed to the repo):
 *   PENCRAFT_BRAND_TOOLS / PENCRAFT_VIDEO_TOOLS  default /tmp/video-tools/node_modules
 *   expects @napi-rs/canvas. Fonts are read from scripts/videos/fonts and the
 *   app icon from desktop/build/icon.png.
 */

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const TOOLS = process.env.PENCRAFT_BRAND_TOOLS || process.env.PENCRAFT_VIDEO_TOOLS || '/tmp/video-tools/node_modules'
const { createCanvas, loadImage, Path2D, GlobalFonts } = require(path.join(TOOLS, '@napi-rs/canvas'))

const fontDir = path.join(ROOT, 'scripts/videos/fonts')
GlobalFonts.registerFromPath(path.join(fontDir, 'Manrope.ttf'), 'Manrope')
GlobalFonts.registerFromPath(path.join(fontDir, 'InstrumentSerif-Italic.ttf'), 'Instrument Serif')
GlobalFonts.registerFromPath(path.join(fontDir, 'InstrumentSerif-Regular.ttf'), 'Instrument Serif R')
GlobalFonts.registerFromPath(path.join(fontDir, 'JetBrainsMono.ttf'), 'JetBrains Mono')

const OUT = path.join(ROOT, 'docs/assets/brand-kit.png')
const APP_ICON = path.join(ROOT, 'desktop/build/icon.png')

const W = 1600
const H = 1200
const SS = 2

const C = {
  paper: '#f7f8f5',
  paperDeep: '#eef0ea',
  surface: '#ffffff',
  ink: '#111413',
  inkSoft: '#1c211e',
  muted: '#5f6661',
  faint: '#8b918b',
  line: 'rgba(17,20,19,0.10)',
  lineStrong: 'rgba(17,20,19,0.16)',
  accent: '#17694f',
  accentInk: '#0f4b39',
  accentSoft: '#e7f1ec',
  lime: '#c8f169',
  spelling: '#c9453a',
  grammar: '#c27a1a',
  onInk: '#f7f8f5',
  onInkMuted: '#aab4ad',
}

const LEAF_PATH = new Path2D(
  'M5.2 18.8c.9-4.6 3.8-8.3 8.9-10.5l5-2.6-2.4 4.5c-2.1 5.1-5.7 8-10.6 9.1z M5.6 18.4 11.8 12',
)

const FONT = (weight, size, family = 'Manrope', italic = false) =>
  `${italic ? 'italic ' : ''}${weight} ${size}px ${family === 'Manrope' || family === 'JetBrains Mono' ? family : `"${family}"`}`

function rrPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

function fillRR(ctx, x, y, w, h, r, fill) {
  rrPath(ctx, x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
}

function strokeRR(ctx, x, y, w, h, r, stroke, lw = 1) {
  rrPath(ctx, x, y, w, h, r)
  ctx.strokeStyle = stroke
  ctx.lineWidth = lw
  ctx.stroke()
}

function shadowed(ctx, blur, oy, color, fn) {
  ctx.save()
  ctx.shadowColor = color
  ctx.shadowBlur = blur
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = oy
  fn()
  ctx.restore()
}

function txt(ctx, str, x, y, o = {}) {
  ctx.save()
  ctx.font = FONT(o.weight || 600, o.size || 16, o.family || 'Manrope', !!o.italic)
  ctx.fillStyle = o.color || C.ink
  ctx.textAlign = o.align || 'left'
  ctx.textBaseline = o.baseline || 'alphabetic'
  ctx.fillText(str, x, y)
  ctx.restore()
}

function txW(ctx, str, o = {}) {
  ctx.save()
  ctx.font = FONT(o.weight || 600, o.size || 16, o.family || 'Manrope', !!o.italic)
  const w = ctx.measureText(str).width
  ctx.restore()
  return w
}

/** Letter-spaced text. Returns the drawn width. */
function tracked(ctx, str, x, y, o = {}) {
  const spacing = o.spacing === undefined ? 1.8 : o.spacing
  ctx.save()
  ctx.font = FONT(o.weight || 600, o.size || 11, o.family || 'JetBrains Mono')
  ctx.fillStyle = o.color || C.muted
  ctx.textBaseline = o.baseline || 'alphabetic'
  const chars = [...str]
  const widths = chars.map((ch) => ctx.measureText(ch).width)
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1)
  let cx = o.align === 'right' ? x - total : o.align === 'center' ? x - total / 2 : x
  chars.forEach((ch, i) => {
    ctx.fillText(ch, cx, y)
    cx += widths[i] + spacing
  })
  ctx.restore()
  return total
}

/** The Pencraft leaf pen on a lime tile (the app sidebar and site mark). */
function leafMark(ctx, x, y, s, o = {}) {
  const radius = (o.radius === undefined ? 0.28125 : o.radius) * s
  const leaf = (o.leaf === undefined ? 0.66 : o.leaf) * s
  shadowed(ctx, o.shadowBlur === undefined ? 12 : o.shadowBlur, o.shadowY === undefined ? 3 : o.shadowY, o.shadow || 'rgba(17,20,19,0.22)', () => {
    fillRR(ctx, x, y, s, s, radius, C.lime)
  })
  if (o.ring !== false) {
    ctx.save()
    rrPath(ctx, x, y, s, s, radius)
    ctx.clip()
    strokeRR(ctx, x + 0.5, y + 0.5, s - 1, s - 1, Math.max(0, radius - 0.5), 'rgba(17,20,19,0.10)', 1)
    ctx.restore()
  }
  ctx.save()
  ctx.translate(x + (s - leaf) / 2, y + (s - leaf) / 2)
  ctx.scale(leaf / 24, leaf / 24)
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 2.3
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke(LEAF_PATH)
  ctx.restore()
}

function sectionLabel(ctx, num, label, y, note) {
  const numW = txW(ctx, num, { weight: 700, size: 10.5, family: 'JetBrains Mono' })
  fillRR(ctx, 56, y - 15, numW + 18, 22, 7, C.accentSoft)
  tracked(ctx, num, 65, y, { size: 10.5, spacing: 0.4, color: C.accentInk })
  tracked(ctx, label, 56 + numW + 30, y, { family: 'Manrope', weight: 800, size: 12.5, spacing: 1.9, color: C.ink })
  if (note) tracked(ctx, note, W - 56, y, { size: 10.5, spacing: 1.5, color: C.faint, align: 'right' })
}

function divider(ctx, y, x0 = 56, x1 = W - 56, color = C.line) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x0, y + 0.5)
  ctx.lineTo(x1, y + 0.5)
  ctx.stroke()
  ctx.restore()
}

function swatch(ctx, x, y, w, hex, name, role, o = {}) {
  const chipH = 92
  const light = o.light
  ctx.save()
  shadowed(ctx, 10, 2, 'rgba(17,20,19,0.08)', () => {
    fillRR(ctx, x, y, w, chipH, 16, hex)
  })
  if (light) {
    strokeRR(ctx, x + 0.5, y + 0.5, w - 1, chipH - 1, 15.5, 'rgba(17,20,19,0.12)', 1)
  }
  ctx.restore()
  tracked(ctx, hex, x + 12, y + chipH - 12, { size: 10.5, spacing: 0.3, color: o.hexColor || C.ink })
  txt(ctx, name, x + 1, y + chipH + 28, { weight: 800, size: 14.5, color: C.ink })
  txt(ctx, role, x + 1, y + chipH + 46, { weight: 500, size: 11.5, color: C.muted })
}

async function main() {
  const canvas = createCanvas(W * SS, H * SS)
  const ctx = canvas.getContext('2d')
  ctx.scale(SS, SS)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  const appIcon = await loadImage(fs.readFileSync(APP_ICON))

  // ---------- background ----------
  ctx.fillStyle = C.paper
  ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(W - 120, -40, 0, W - 120, -40, 620)
  glow.addColorStop(0, 'rgba(200,241,105,0.26)')
  glow.addColorStop(0.55, 'rgba(200,241,105,0.08)')
  glow.addColorStop(1, 'rgba(200,241,105,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)
  const glow2 = ctx.createRadialGradient(-80, H - 60, 0, -80, H - 60, 560)
  glow2.addColorStop(0, 'rgba(23,105,79,0.10)')
  glow2.addColorStop(1, 'rgba(23,105,79,0)')
  ctx.fillStyle = glow2
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.strokeStyle = 'rgba(17,20,19,0.045)'
  ctx.lineWidth = 1.2
  for (let r = 150; r <= 430; r += 70) {
    ctx.beginPath()
    ctx.arc(W - 40, -10, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()

  // ---------- header ----------
  leafMark(ctx, 56, 64, 52, { radius: 9 / 32, shadowBlur: 14, shadowY: 4 })
  txt(ctx, 'Pencraft', 122, 102, { weight: 800, size: 42, color: C.ink })
  {
    const label = 'BRAND KIT · V2.0'
    ctx.save()
    ctx.font = FONT(700, 11, 'JetBrains Mono')
    const chars = [...label]
    const spacing = 1.9
    const tw = chars.reduce((a, c) => a + ctx.measureText(c).width, 0) + spacing * (chars.length - 1)
    ctx.restore()
    const pillW = tw + 38
    const px = W - 56 - pillW
    fillRR(ctx, px, 66, pillW, 36, 18, C.ink)
    tracked(ctx, label, px + 19, 88.5, { size: 11, spacing, color: C.lime })
    txt(ctx, 'Free and source-available Grammarly alternative', W - 56, 130, { weight: 500, size: 13, color: C.muted, align: 'right' })
  }
  divider(ctx, 156)

  // ---------- 01 the mark ----------
  sectionLabel(ctx, '01', 'THE MARK', 200)

  // Left: primary lockup on ink
  {
    const x = 56
    const y = 220
    const w = 700
    const h = 264
    ctx.save()
    shadowed(ctx, 30, 14, 'rgba(17,20,19,0.18)', () => fillRR(ctx, x, y, w, h, 26, C.ink))
    rrPath(ctx, x, y, w, h, 26)
    ctx.clip()
    const g1 = ctx.createRadialGradient(x + 80, y + 10, 0, x + 80, y + 10, 430)
    g1.addColorStop(0, 'rgba(23,105,79,0.62)')
    g1.addColorStop(1, 'rgba(23,105,79,0)')
    ctx.fillStyle = g1
    ctx.fillRect(x, y, w, h)
    const g2 = ctx.createRadialGradient(x + w - 30, y + h, 0, x + w - 30, y + h, 380)
    g2.addColorStop(0, 'rgba(200,241,105,0.24)')
    g2.addColorStop(1, 'rgba(200,241,105,0)')
    ctx.fillStyle = g2
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = 'rgba(247,248,245,0.07)'
    ctx.lineWidth = 1.2
    for (let r = 110; r <= 350; r += 60) {
      ctx.beginPath()
      ctx.arc(x + w - 30, y + 10, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()

    tracked(ctx, 'PRIMARY LOGO', x + 40, y + 44, { size: 10.5, spacing: 1.9, color: C.lime })
    leafMark(ctx, x + 40, y + 64, 86, { radius: 0.28, leaf: 0.64, shadowBlur: 18, shadowY: 6, shadow: 'rgba(0,0,0,0.45)' })
    txt(ctx, 'Pencraft', x + 146, y + 126, { weight: 800, size: 52, color: C.onInk })

    const lead = 'Write your best, '
    txt(ctx, lead, x + 40, y + 212, { weight: 600, size: 20, color: '#d6ddd8' })
    const lw = txW(ctx, lead, { weight: 600, size: 20 })
    txt(ctx, 'everywhere you type.', x + 40 + lw, y + 212, { weight: 400, size: 30, family: 'Instrument Serif', italic: true, color: C.lime })
  }

  // Right: app icon and usage
  {
    const x = 788
    const y = 220
    const w = 756
    const h = 264
    ctx.save()
    shadowed(ctx, 26, 10, 'rgba(17,20,19,0.07)', () => fillRR(ctx, x, y, w, h, 26, C.surface))
    strokeRR(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 25.5, C.line, 1)
    ctx.restore()

    const icon = 148
    const ix = x + 38
    const iy = y + (h - icon) / 2
    shadowed(ctx, 22, 12, 'rgba(17,20,19,0.22)', () => {
      ctx.drawImage(appIcon, ix, iy, icon, icon)
    })

    const tx = ix + icon + 38
    tracked(ctx, 'APP ICON', tx, y + 52, { size: 10.5, spacing: 1.9, color: C.accentInk })
    txt(ctx, 'Solid black pen, lime tile.', tx, y + 96, { weight: 800, size: 27, color: C.ink })
    const lines = [
      'The desktop app, browser favicon, touch icon and',
      'extension all use this icon. Inside the app and on',
      'the site, the leaf pen is drawn as a line on flat #c8f169.',
    ]
    lines.forEach((line, i) => {
      txt(ctx, line, tx, y + 132 + i * 23, { weight: 500, size: 14.5, color: C.muted })
    })
  }

  // ---------- 02 palette ----------
  sectionLabel(ctx, '02', 'PALETTE', 532, 'SITE + APP · CORE TOKENS')

  const swatches = [
    { hex: '#f7f8f5', name: 'Paper', role: 'Background', light: true, hexColor: C.ink },
    { hex: '#ffffff', name: 'Surface', role: 'Cards', light: true, hexColor: C.ink },
    { hex: '#111413', name: 'Ink', role: 'Primary text', hexColor: C.onInk },
    { hex: '#5f6661', name: 'Muted', role: 'Secondary text', hexColor: '#ffffff' },
    { hex: '#17694f', name: 'Forest', role: 'Brand accent', hexColor: '#ffffff' },
    { hex: '#0f4b39', name: 'Forest Deep', role: 'Deep accent', hexColor: '#ffffff' },
    { hex: '#e7f1ec', name: 'Accent Soft', role: 'Soft tint', light: true, hexColor: C.accentInk },
    { hex: '#c8f169', name: 'Lime', role: 'Highlighter', hexColor: C.ink },
    { hex: '#c9453a', name: 'Spelling', role: 'Spelling mark', hexColor: '#ffffff' },
    { hex: '#c27a1a', name: 'Grammar', role: 'Grammar mark', hexColor: '#ffffff' },
  ]
  const gap = 12
  const sw = (W - 56 * 2 - gap * (swatches.length - 1)) / swatches.length
  swatches.forEach((s, i) => swatch(ctx, 56 + i * (sw + gap), 554, sw, s.hex, s.name, s.role, s))

  // ---------- 03 typography ----------
  sectionLabel(ctx, '03', 'TYPOGRAPHY', 742, 'MANROPE · INSTRUMENT SERIF · JETBRAINS MONO · SIL OFL')

  const typeCards = [
    {
      family: 'Manrope',
      name: 'Manrope',
      tag: 'SANS · 200–800',
      aaSize: 64,
      aaWeight: 800,
      specimen: 'Write your best, everywhere you type.',
      specimenSize: 19,
      specimenWeight: 700,
      usage: 'Headlines, interface and body text.',
    },
    {
      family: 'Instrument Serif',
      name: 'Instrument Serif',
      tag: 'ITALIC · 400',
      aaSize: 78,
      aaWeight: 400,
      aaItalic: true,
      aaColor: C.accentInk,
      specimen: 'everywhere you type.',
      specimenSize: 31,
      specimenWeight: 400,
      specimenItalic: true,
      usage: 'Emphasis and editorial flourishes.',
    },
    {
      family: 'JetBrains Mono',
      name: 'JetBrains Mono',
      tag: 'MONO · 400–800',
      aaSize: 56,
      aaWeight: 500,
      specimen: 'Teh → The · Ctrl + Z',
      specimenSize: 17,
      specimenWeight: 500,
      usage: 'Labels, shortcuts and code.',
    },
  ]
  const cardW = (W - 56 * 2 - 18 * 2) / 3
  const cardY = 764
  const cardH = 246
  typeCards.forEach((c, i) => {
    const x = 56 + i * (cardW + 18)
    ctx.save()
    shadowed(ctx, 24, 8, 'rgba(17,20,19,0.06)', () => fillRR(ctx, x, cardY, cardW, cardH, 22, C.surface))
    strokeRR(ctx, x + 0.5, cardY + 0.5, cardW - 1, cardH - 1, 21.5, C.line, 1)
    ctx.restore()

    txt(ctx, 'Aa', x + 28, cardY + 94, {
      weight: c.aaWeight,
      size: c.aaSize,
      family: c.family,
      italic: !!c.aaItalic,
      color: c.aaColor || C.ink,
    })
    txt(ctx, c.name, x + cardW - 28, cardY + 50, { weight: 800, size: 16.5, color: C.ink, align: 'right' })
    tracked(ctx, c.tag, x + cardW - 28, cardY + 70, { size: 10, spacing: 1.4, color: C.muted, align: 'right' })
    divider(ctx, cardY + 120, x + 28, x + cardW - 28, 'rgba(17,20,19,0.08)')
    txt(ctx, c.specimen, x + 28, cardY + 164, {
      weight: c.specimenWeight,
      size: c.specimenSize,
      family: c.family,
      italic: !!c.specimenItalic,
      color: C.ink,
    })
    txt(ctx, c.usage, x + 28, cardY + 208, { weight: 500, size: 13, color: C.muted })
  })

  // ---------- footer ----------
  divider(ctx, 1066)
  leafMark(ctx, 56, 1088, 26, { radius: 0.28, leaf: 0.64, shadowBlur: 6, shadowY: 2 })
  txt(ctx, 'Pencraft by Habiff', 94, 1103, { weight: 800, size: 14.5, color: C.ink })
  const link1W = tracked(ctx, 'habiff.github.io/pencraft', 94, 1122, { size: 10.5, spacing: 0.6, color: C.muted })
  tracked(ctx, '·', 94 + link1W + 22, 1122, { size: 10.5, spacing: 0.6, color: C.faint })
  tracked(ctx, 'github.com/Habiff/pencraft', 94 + link1W + 46, 1122, { size: 10.5, spacing: 0.6, color: C.muted })
  txt(ctx, 'Free and source-available', W - 56, 1103, { weight: 700, size: 13.5, color: C.ink, align: 'right' })
  tracked(ctx, 'POLYFORM NONCOMMERCIAL 1.0.0 · V2.0 · DECEMBER 2026', W - 56, 1122, {
    size: 10.5,
    spacing: 1.1,
    color: C.muted,
    align: 'right',
  })

  // ---------- save ----------
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, canvas.toBuffer('image/png'))
  console.log(`wrote ${path.relative(ROOT, OUT)} (${W * SS}x${H * SS}, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
