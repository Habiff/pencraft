#!/usr/bin/env node
'use strict'
/*
 * Pencraft demo video renderer.
 *
 * Draws light UI mockups with @napi-rs/canvas, syncs narration from edge-tts
 * audio + word timings, and encodes H.264/AAC MP4s with ffmpeg-static.
 *
 * Usage:
 *   node scripts/videos/render.cjs                     # render all videos
 *   node scripts/videos/render.cjs explainer install   # render selected videos
 *   node scripts/videos/render.cjs --still liveType 2.6 [out.jpg]
 *
 * External tooling (not committed to the repo):
 *   PENCRAFT_VIDEO_TOOLS  default /tmp/video-tools/node_modules  (expects @napi-rs/canvas, ffmpeg-static)
 *   PENCRAFT_VIDEO_AUDIO  default /tmp/pencraft-video/audio      (audio/<video>/<scene>.{mp3,json})
 *   PENCRAFT_VIDEO_BUILD  default /tmp/pencraft-video/build      (temp audio + stills)
 */

const fs = require('fs')
const path = require('path')
const cp = require('child_process')

const ROOT = path.resolve(__dirname, '../..')
const TOOLS = process.env.PENCRAFT_VIDEO_TOOLS || '/tmp/video-tools/node_modules'
const FFMPEG = process.env.PENCRAFT_FFMPEG || path.join(TOOLS, 'ffmpeg-static', 'ffmpeg')
const AUDIO_DIR = process.env.PENCRAFT_VIDEO_AUDIO || '/tmp/pencraft-video/audio'
const BUILD_DIR = process.env.PENCRAFT_VIDEO_BUILD || '/tmp/pencraft-video/build'
const CFG_PATH = path.join(__dirname, 'scenes.json')
const OUT_DIR = path.join(ROOT, 'public/videos')
const POSTER_DIR = path.join(OUT_DIR, 'posters')
const VIDEOS_JSON = path.join(OUT_DIR, 'videos.json')
const W = 1280
const H = 720
const FPS = 30
const SR = 44100

const { createCanvas, GlobalFonts } = require(path.join(TOOLS, '@napi-rs/canvas'))
const ffmpegOk = fs.existsSync(FFMPEG)
if (!ffmpegOk) throw new Error(`ffmpeg not found at ${FFMPEG}. Set PENCRAFT_FFMPEG or install ffmpeg-static under PENCRAFT_VIDEO_TOOLS.`)

const fontDir = path.join(__dirname, 'fonts')
GlobalFonts.registerFromPath(path.join(fontDir, 'Manrope.ttf'), 'Manrope')
GlobalFonts.registerFromPath(path.join(fontDir, 'InstrumentSerif-Italic.ttf'), 'Instrument Serif')
GlobalFonts.registerFromPath(path.join(fontDir, 'InstrumentSerif-Regular.ttf'), 'Instrument Serif R')
GlobalFonts.registerFromPath(path.join(fontDir, 'JetBrainsMono.ttf'), 'JetBrains Mono')

const C = {
  bg: '#f7f8f5',
  surface: '#ffffff',
  ink: '#111413',
  muted: '#5f6661',
  faint: '#8b918b',
  line: 'rgba(17,20,19,0.10)',
  lineStrong: 'rgba(17,20,19,0.18)',
  accent: '#17694f',
  accentDark: '#11503c',
  accentSoft: '#e2efe9',
  lime: '#c8f169',
  limeSoft: '#eef9d4',
  spelling: '#dc3d3d',
  grammar: '#e05a2b',
  clarity: '#1d4ed8',
  style: '#7c3aed',
  blue: '#0f6cbd',
  word: '#185abd',
  teams: '#5b5fc7',
  danger: '#c42b1c',
  panel: '#f4f6f2',
}
const FONT = (weight, size, family = 'Manrope', italic = false) =>
  `${italic ? 'italic ' : ''}${weight} ${size}px ${family === 'Manrope' || family === 'JetBrains Mono' ? family : `"${family}"`}`

/* ------------------------------ basic math ------------------------------ */

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a, b, p) => a + (b - a) * p
const ease = (t) => {
  const p = clamp01(t)
  return 1 - Math.pow(1 - p, 3)
}
const seg = (t, a, b) => clamp01((t - a) / (b - a))
const fade = (t, a, b) => ease(seg(t, a, b))
const inv = (t, a, b) => 1 - ease(seg(t, a, b))
const pulse = (t, at, len = 0.34) => (t < at || t > at + len ? 0 : 1 - (t - at) / len)
const round1 = (v) => Math.round(v * 10) / 10

/* ------------------------------ canvas helpers ------------------------------ */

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
  ctx.font = FONT(o.weight || 600, o.size || 24, o.family || 'Manrope', !!o.italic)
  ctx.fillStyle = o.color || C.ink
  ctx.textAlign = o.align || 'left'
  ctx.textBaseline = o.baseline || 'alphabetic'
  ctx.fillText(str, x, y)
  ctx.restore()
}
function txW(ctx, str, o = {}) {
  ctx.save()
  ctx.font = FONT(o.weight || 600, o.size || 24, o.family || 'Manrope', !!o.italic)
  const w = ctx.measureText(str).width
  ctx.restore()
  return w
}
function chip(ctx, x, y, label, o = {}) {
  const size = o.size || 12.5
  const weight = o.weight || 700
  const h = o.h || 26
  const padX = o.padX === undefined ? 11 : o.padX
  const w = o.w || txW(ctx, label, { weight, size, family: o.family }) + padX * 2
  fillRR(ctx, x, y, w, h, o.r === undefined ? h / 2 : o.r, o.bg || C.accentSoft)
  if (o.border) strokeRR(ctx, x + 0.5, y + 0.5, w - 1, h - 1, o.r === undefined ? h / 2 : o.r, o.border, 1)
  txt(ctx, label, o.left ? x + padX : x + w / 2, y + h / 2 + 1, {
    size,
    weight,
    family: o.family,
    color: o.color || C.accent,
    align: o.left ? 'left' : 'center',
    baseline: 'middle',
  })
  return w
}
function chipRight(ctx, rightX, y, label, o = {}) {
  const size = o.size || 12.5
  const weight = o.weight || 700
  const padX = o.padX === undefined ? 11 : o.padX
  const w = o.w || txW(ctx, label, { weight, size, family: o.family }) + padX * 2
  chip(ctx, rightX - w, y, label, { ...o, w })
  return w
}

/* ------------------------------ icons ------------------------------ */

function iconCheck(ctx, cx, cy, s, color, lw = 2.4) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.46, cy + s * 0.02)
  ctx.lineTo(cx - s * 0.12, cy + s * 0.36)
  ctx.lineTo(cx + s * 0.48, cy - s * 0.34)
  ctx.stroke()
  ctx.restore()
}
function iconX(ctx, cx, cy, s, color, lw = 2) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - s / 2, cy - s / 2)
  ctx.lineTo(cx + s / 2, cy + s / 2)
  ctx.moveTo(cx + s / 2, cy - s / 2)
  ctx.lineTo(cx - s / 2, cy + s / 2)
  ctx.stroke()
  ctx.restore()
}
function iconArrow(ctx, x1, y1, x2, y2, color, lw = 2.2) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.moveTo(x2 - 7, y2 - 6)
  ctx.lineTo(x2, y2)
  ctx.lineTo(x2 - 7, y2 + 6)
  ctx.stroke()
  ctx.restore()
}
function iconSpinner(ctx, cx, cy, r, angle, color, lw = 2.4) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(cx, cy, r, angle, angle + Math.PI * 1.35)
  ctx.stroke()
  ctx.restore()
}
function iconSearch(ctx, cx, cy, s, color, lw = 2) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(cx - s * 0.12, cy - s * 0.12, s * 0.34, 0, Math.PI * 2)
  ctx.moveTo(cx + s * 0.14, cy + s * 0.14)
  ctx.lineTo(cx + s * 0.46, cy + s * 0.46)
  ctx.stroke()
  ctx.restore()
}
function iconTrash(ctx, cx, cy, s, color, lw = 1.8) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const w = s * 0.56
  const h = s * 0.62
  ctx.strokeRect(cx - w / 2, cy - h / 2 + 2, w, h)
  ctx.beginPath()
  ctx.moveTo(cx - w / 2 - 2, cy - h / 2 + 2)
  ctx.lineTo(cx + w / 2 + 2, cy - h / 2 + 2)
  ctx.moveTo(cx - w * 0.18, cy - h / 2 - 1)
  ctx.lineTo(cx + w * 0.18, cy - h / 2 - 1)
  ctx.moveTo(cx - w * 0.2, cy - h * 0.18)
  ctx.lineTo(cx - w * 0.2, cy + h * 0.38)
  ctx.moveTo(cx + w * 0.2, cy - h * 0.18)
  ctx.lineTo(cx + w * 0.2, cy + h * 0.38)
  ctx.stroke()
  ctx.restore()
}
function iconFolder(ctx, cx, cy, s, color = '#e0a52e') {
  ctx.save()
  fillRR(ctx, cx - s * 0.5, cy - s * 0.36, s * 0.34, s * 0.2, 2, color)
  fillRR(ctx, cx - s * 0.5, cy - s * 0.28, s, s * 0.62, 3, color)
  ctx.restore()
}
function iconBook(ctx, cx, cy, s, color) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.7
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const w = s * 0.46
  ctx.beginPath()
  ctx.moveTo(cx, cy - s * 0.3)
  ctx.quadraticCurveTo(cx - w, cy - s * 0.44, cx - w * 1.7, cy - s * 0.28)
  ctx.lineTo(cx - w * 1.7, cy + s * 0.32)
  ctx.quadraticCurveTo(cx - w, cy + s * 0.18, cx, cy + s * 0.36)
  ctx.quadraticCurveTo(cx + w, cy + s * 0.18, cx + w * 1.7, cy + s * 0.32)
  ctx.lineTo(cx + w * 1.7, cy - s * 0.28)
  ctx.quadraticCurveTo(cx + w, cy - s * 0.44, cx, cy - s * 0.3)
  ctx.moveTo(cx, cy - s * 0.28)
  ctx.lineTo(cx, cy + s * 0.34)
  ctx.stroke()
  ctx.restore()
}
function iconShield(ctx, cx, cy, s, color) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(cx, cy - s * 0.5)
  ctx.lineTo(cx + s * 0.42, cy - s * 0.32)
  ctx.lineTo(cx + s * 0.42, cy + s * 0.04)
  ctx.quadraticCurveTo(cx + s * 0.38, cy + s * 0.36, cx, cy + s * 0.52)
  ctx.quadraticCurveTo(cx - s * 0.38, cy + s * 0.36, cx - s * 0.42, cy + s * 0.04)
  ctx.lineTo(cx - s * 0.42, cy - s * 0.32)
  ctx.closePath()
  ctx.stroke()
  iconCheck(ctx, cx, cy, s * 0.44, color, 2)
  ctx.restore()
}
function iconPower(ctx, cx, cy, s, color, lw = 2) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(cx, cy + s * 0.06, s * 0.4, Math.PI * -0.35, Math.PI * 1.35)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx, cy - s * 0.5)
  ctx.lineTo(cx, cy - s * 0.02)
  ctx.stroke()
  ctx.restore()
}
function iconWifi(ctx, cx, cy, s, color) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.8
  ctx.lineCap = 'round'
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath()
    ctx.arc(cx, cy + s * 0.4, s * (0.28 + i * 0.24), Math.PI * 1.25, Math.PI * 1.75)
    ctx.stroke()
  }
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(cx, cy + s * 0.4, 1.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
function iconSpeaker(ctx, cx, cy, s, color) {
  ctx.save()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.42, cy - s * 0.14)
  ctx.lineTo(cx - s * 0.18, cy - s * 0.14)
  ctx.lineTo(cx + s * 0.1, cy - s * 0.4)
  ctx.lineTo(cx + s * 0.1, cy + s * 0.4)
  ctx.lineTo(cx - s * 0.18, cy + s * 0.14)
  ctx.lineTo(cx - s * 0.42, cy + s * 0.14)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(cx + s * 0.12, cy, s * 0.28, -0.8, 0.8)
  ctx.stroke()
  ctx.restore()
}
function iconDownload(ctx, cx, cy, s, color, lw = 2.2) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(cx, cy - s * 0.44)
  ctx.lineTo(cx, cy + s * 0.12)
  ctx.moveTo(cx - s * 0.26, cy - s * 0.12)
  ctx.lineTo(cx, cy + s * 0.14)
  ctx.lineTo(cx + s * 0.26, cy - s * 0.12)
  ctx.moveTo(cx - s * 0.42, cy + s * 0.4)
  ctx.lineTo(cx + s * 0.42, cy + s * 0.4)
  ctx.stroke()
  ctx.restore()
}

/* ------------------------------ brand + layout primitives ------------------------------ */

function logoMark(ctx, x, y, s = 34, o = {}) {
  const alpha = o.alpha === undefined ? 1 : o.alpha
  if (alpha <= 0.01) return
  ctx.save()
  ctx.globalAlpha *= alpha
  shadowed(ctx, 8, 2, 'rgba(17,20,19,0.18)', () => fillRR(ctx, x, y, s, s, s * 0.3, C.lime))
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(s / 24, s / 24)
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 2.3
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(5.2, 18.8)
  ctx.bezierCurveTo(6.1, 14.2, 9, 10.5, 14.1, 8.3)
  ctx.lineTo(19.1, 5.7)
  ctx.lineTo(16.7, 10.2)
  ctx.bezierCurveTo(14.6, 15.3, 11, 18.2, 6.1, 19.3)
  ctx.closePath()
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(5.6, 18.4)
  ctx.lineTo(11.8, 12)
  ctx.stroke()
  ctx.restore()
  ctx.restore()
}
function appIcon(ctx, x, y, s, color, label, o = {}) {
  ctx.save()
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha
  fillRR(ctx, x, y, s, s, s * 0.26, color)
  const size = label.length > 1 ? s * 0.4 : s * 0.56
  txt(ctx, label, x + s / 2, y + s / 2 + 1, { size, weight: 800, color: '#ffffff', align: 'center', baseline: 'middle' })
  ctx.restore()
}
function drawBg(ctx) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, W, H)
  const g1 = ctx.createRadialGradient(W - 120, 20, 0, W - 120, 20, 560)
  g1.addColorStop(0, 'rgba(200,241,105,0.24)')
  g1.addColorStop(1, 'rgba(200,241,105,0)')
  ctx.fillStyle = g1
  ctx.fillRect(0, 0, W, H)
  const g2 = ctx.createRadialGradient(20, H - 10, 0, 20, H - 10, 640)
  g2.addColorStop(0, 'rgba(23,105,79,0.10)')
  g2.addColorStop(1, 'rgba(23,105,79,0)')
  ctx.fillStyle = g2
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.strokeStyle = 'rgba(17,20,19,0.045)'
  ctx.lineWidth = 1.2
  for (let r = 130; r <= 400; r += 70) {
    ctx.beginPath()
    ctx.arc(W - 60, 10, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}
function desktopBg(ctx) {
  ctx.fillStyle = '#e9efe9'
  ctx.fillRect(0, 0, W, H)
  const g1 = ctx.createLinearGradient(0, 0, W, H)
  g1.addColorStop(0, '#e4eee6')
  g1.addColorStop(0.55, '#eff2e9')
  g1.addColorStop(1, '#e7ece4')
  ctx.fillStyle = g1
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.globalAlpha = 0.5
  ctx.fillStyle = 'rgba(200,241,105,0.45)'
  ctx.beginPath()
  ctx.arc(W - 210, 150, 230, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(23,105,79,0.10)'
  ctx.beginPath()
  ctx.arc(210, H - 120, 260, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
function drawTopBar(ctx, chapter) {
  logoMark(ctx, 52, 28, 34)
  txt(ctx, 'Pencraft', 98, 52, { size: 20, weight: 800, color: C.ink })
  const w = txW(ctx, 'Pencraft', { weight: 800, size: 20 })
  txt(ctx, 'writing assistant for Windows & macOS', 98 + w + 10, 52, { size: 12.5, weight: 600, color: C.faint })
  if (chapter) {
    chipRight(ctx, W - 48, 31, chapter.toUpperCase(), { size: 11.5, weight: 800, h: 28, padX: 12, bg: 'rgba(23,105,79,0.10)', color: C.accent })
  }
}
function drawProgress(ctx, frac) {
  ctx.fillStyle = 'rgba(17,20,19,0.07)'
  ctx.fillRect(0, H - 3, W, 3)
  ctx.fillStyle = C.accent
  ctx.fillRect(0, H - 3, W * clamp01(frac), 3)
}
function drawCaption(ctx, chunk, t) {
  if (!chunk) return
  const alpha = Math.min(fade(t, chunk.start - 0.06, chunk.start + 0.1), 1 - fade(t, chunk.end - 0.1, chunk.end + 0.06))
  if (alpha <= 0.01) return
  ctx.save()
  ctx.globalAlpha = alpha
  const size = 25
  const weight = 650
  const w = txW(ctx, chunk.text, { size, weight })
  const bw = Math.min(1120, w + 46)
  const bh = 46
  const x = (W - bw) / 2
  const y = 656 + (1 - ease(seg(t, chunk.start - 0.06, chunk.start + 0.14))) * 6
  shadowed(ctx, 18, 6, 'rgba(17,20,19,0.28)', () => fillRR(ctx, x, y, bw, bh, 14, 'rgba(17,20,19,0.93)'))
  txt(ctx, chunk.text, W / 2, y + bh / 2 + 1, { size, weight, color: '#ffffff', align: 'center', baseline: 'middle' })
  ctx.restore()
}

/* ------------------------------ rich text with underlines ------------------------------ */

const layoutCache = new Map()
function layout(ctx, line, font) {
  const key = `${font}|${line}`
  let hit = layoutCache.get(key)
  if (hit) return hit
  ctx.save()
  ctx.font = font
  const xs = new Array(line.length + 1)
  for (let i = 0; i <= line.length; i += 1) xs[i] = ctx.measureText(line.slice(0, i)).width
  ctx.restore()
  if (layoutCache.size > 6000) layoutCache.clear()
  layoutCache.set(key, xs)
  return xs
}
function wordSpan(line, word, occ = 0) {
  let from = 0
  let idx = -1
  for (let i = 0; i <= occ; i += 1) {
    idx = line.indexOf(word, from)
    if (idx === -1) throw new Error(`word "${word}" not found in "${line}"`)
    from = idx + word.length
  }
  return { start: idx, end: idx + word.length }
}
function rich(ctx, opt) {
  const {
    x,
    y,
    lines,
    size = 26,
    weight = 500,
    family = 'Manrope',
    color = C.ink,
    spans = [],
    lineHeight = Math.round(size * 1.62),
    typed = Infinity,
    caret = false,
    t = 0,
  } = opt
  const font = FONT(weight, size, family)
  ctx.save()
  ctx.font = font
  ctx.fillStyle = color
  ctx.textBaseline = 'alphabetic'
  let remaining = typed === Infinity ? Infinity : Math.max(0, Math.floor(typed))
  const offsets = []
  let caretPt = null
  if (typed !== Infinity && remaining === 0 && lines.length) caretPt = { x, y }
  lines.forEach((line, li) => {
    const shown = remaining === Infinity ? line.length : Math.min(line.length, remaining)
    remaining -= shown
    const baseY = y + li * lineHeight
    const xs = layout(ctx, line, font)
    if (shown > 0) ctx.fillText(line.slice(0, shown), x, baseY)
    offsets[li] = { xs, shown, baseY }
    if (typed !== Infinity && shown > 0 && remaining === 0) caretPt = { x: x + xs[shown], y: baseY }
  })
  if (typed === Infinity && lines.length) {
    const d = offsets[lines.length - 1]
    if (d) caretPt = { x: x + d.xs[lines[lines.length - 1].length], y: d.baseY }
  }
  for (const sp of spans) {
    const d = offsets[sp.line]
    if (!d) continue
    const start = sp.start
    const end = Math.min(sp.end, d.shown)
    if (end <= start) continue
    const p = clamp01(sp.progress === undefined ? 1 : sp.progress)
    if (p <= 0) continue
    const x0 = x + d.xs[start]
    const x1 = x + d.xs[end]
    const alpha = (sp.alpha === undefined ? 1 : sp.alpha) * p
    const col = sp.color || C.spelling
    if ((sp.kind || 'underline') === 'hl') {
      ctx.save()
      ctx.globalAlpha = alpha * 0.16
      fillRR(ctx, x0 - 4, d.baseY - size * 0.88, x1 - x0 + 8, size * 1.14, 6, col)
      ctx.restore()
    } else {
      const h = sp.active ? 4.6 : 3.6
      ctx.save()
      ctx.globalAlpha = alpha
      fillRR(ctx, x0 + 1, d.baseY + Math.round(size * 0.17), Math.max(0, (x1 - x0 - 2) * p), h, h, col)
      ctx.restore()
    }
  }
  if (caret && caretPt) {
    const on = Math.floor(t * 2.2) % 2 === 0
    if (on || typed !== Infinity) {
      ctx.fillStyle = C.ink
      ctx.fillRect(caretPt.x + 1, caretPt.y - size * 0.82, 2.2, size * 1.04)
    }
  }
  ctx.restore()
  return offsets
}
function spanBox(ctx, line, word, x, baseline, o = {}) {
  const size = o.size || 26
  const weight = o.weight || 500
  const font = FONT(weight, size, 'Manrope')
  const span = typeof word === 'string' ? wordSpan(line, word, o.occ || 0) : word
  const xs = layout(ctx, line, font)
  const x0 = x + xs[span.start]
  const x1 = x + xs[span.end]
  return { x0, x1, mid: (x0 + x1) / 2, start: span.start, end: span.end }
}

/* ------------------------------ buttons, pill, cursor, fix card ------------------------------ */

function drawBtn(ctx, x, y, w, h, label, o = {}) {
  const variant = o.variant || 'primary'
  const hover = !!o.hover
  const press = !!o.press
  const disabled = !!o.disabled
  let bg = C.accent
  let fg = '#ffffff'
  let border = null
  if (variant === 'primary') {
    bg = press ? C.accentDark : hover ? '#125a43' : C.accent
  } else if (variant === 'ghost') {
    bg = press ? 'rgba(17,20,19,0.10)' : hover ? 'rgba(17,20,19,0.06)' : 'transparent'
    fg = o.color || C.ink
  } else if (variant === 'outline') {
    bg = hover ? C.accentSoft : '#ffffff'
    fg = C.accent
    border = 'rgba(23,105,79,0.35)'
  } else if (variant === 'danger') {
    bg = press ? '#a52115' : hover ? '#b0261a' : C.danger
    fg = '#ffffff'
  } else if (variant === 'soft') {
    bg = o.bg || C.accentSoft
    fg = o.color || C.accent
  } else if (variant === 'blue') {
    bg = press ? '#005a9e' : hover ? '#0067b8' : '#0067b8'
    fg = '#ffffff'
  } else if (variant === 'ghostBorder') {
    bg = hover ? '#f3f5f2' : '#ffffff'
    fg = C.ink
    border = 'rgba(17,20,19,0.16)'
  }
  if (disabled) {
    bg = o.disabledBg || 'rgba(17,20,19,0.06)'
    fg = C.muted
    border = null
  }
  ctx.save()
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha
  if (variant === 'primary' || variant === 'danger' || variant === 'blue') {
    shadowed(ctx, hover ? 10 : 5, hover ? 3 : 1, 'rgba(17,20,19,0.18)', () => fillRR(ctx, x, y, w, h, o.r || 10, bg))
  } else {
    fillRR(ctx, x, y, w, h, o.r || 10, bg)
  }
  if (border) strokeRR(ctx, x + 0.5, y + 0.5, w - 1, h - 1, o.r || 10, border, 1)
  const size = o.size || 13.5
  const weight = o.weight || 700
  let textX = x + w / 2
  const lw = txW(ctx, label, { size, weight })
  let iconW = 0
  if (o.icon === 'check') iconW = 16
  else if (o.icon === 'book') iconW = 14
  else if (o.icon === 'download') iconW = 16
  const groupW = lw + (iconW ? iconW + 5 : 0)
  const startX = x + (w - groupW) / 2
  if (o.icon === 'check') {
    iconCheck(ctx, startX + 7, y + h / 2, 13, fg, 2.4)
    textX = startX + iconW + 5 + lw / 2
  } else if (o.icon === 'download') {
    iconDownload(ctx, startX + 7, y + h / 2, 14, fg, 2.2)
    textX = startX + iconW + 5 + lw / 2
  } else if (o.icon === 'book') {
    iconBook(ctx, startX + 7, y + h / 2, 9, fg)
    textX = startX + iconW + 6 + lw / 2
  }
  txt(ctx, label, textX, y + h / 2 + 1, { size, weight, color: fg, align: 'center', baseline: 'middle' })
  ctx.restore()
}

function drawPill(ctx, cx, cy, count, o = {}) {
  const alpha = o.alpha === undefined ? 1 : o.alpha
  if (alpha <= 0.01) return
  const scale = o.scale === undefined ? 1 : o.scale
  const color = count > 0 ? o.color || (count > 0 ? C.spelling : C.accent) : C.accent
  const textColor = count <= 0 ? C.ink : color === C.spelling ? '#b3261e' : color === C.grammar ? '#a63f15' : color === C.clarity ? '#1e40af' : C.ink
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.translate(cx, cy)
  ctx.scale(scale, scale)
  shadowed(ctx, 14, 4, 'rgba(17,20,19,0.24)', () => {
    ctx.beginPath()
    ctx.arc(0, 0, 20, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
  })
  ctx.beginPath()
  ctx.arc(0, 0, 19, 0, Math.PI * 2)
  ctx.strokeStyle = color
  ctx.lineWidth = 2.6
  ctx.stroke()
  if (o.spinner) {
    iconSpinner(ctx, 0, 0, 7, o.spin || 0, C.muted, 2.4)
  } else if (count > 0) {
    txt(ctx, String(count), 0, 1, { size: 17, weight: 800, color: textColor, align: 'center', baseline: 'middle' })
  } else {
    iconCheck(ctx, 0, 0, 16, C.accent, 3)
  }
  ctx.restore()
}

function drawCursor(ctx, x, y, o = {}) {
  const press = o.press || 0
  if (press > 0) {
    ctx.save()
    const p = 1 - press
    ctx.globalAlpha = press * 0.55
    ctx.strokeStyle = C.accent
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(x, y, 10 + 26 * (1 - press), 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
  ctx.save()
  ctx.translate(x, y)
  const s = o.scale || 1.18
  ctx.scale(s, s)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, 23)
  ctx.lineTo(6.1, 17.6)
  ctx.lineTo(10.4, 27)
  ctx.lineTo(14, 25.4)
  ctx.lineTo(9.7, 16.2)
  ctx.lineTo(17, 15.8)
  ctx.closePath()
  ctx.fillStyle = '#111413'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  shadowed(ctx, 6, 2, 'rgba(17,20,19,0.3)', () => ctx.fill())
  ctx.stroke()
  ctx.restore()
}
function moveCur(t, a, b, p0, p1, arc = 0) {
  const p = ease(seg(t, a, b))
  const x = lerp(p0.x, p1.x, p)
  const y = lerp(p0.y, p1.y, p) + Math.sin(p * Math.PI) * arc
  return { x, y, p }
}

const CARD_W = 372
const CARD_H = 204
const CARD_BTN = {
  accept: { x: 16, y: 150, w: 100, h: 40 },
  dismiss: { x: 124, y: 150, w: 88, h: 40 },
  dict: { x: 220, y: 150, w: 136, h: 40 },
}
function drawFixCard(ctx, x, y, o = {}) {
  const opacity = o.opacity === undefined ? 1 : o.opacity
  if (opacity <= 0.01) return
  const dy = o.dy || 0
  const scale = o.scale === undefined ? 1 : o.scale
  const category = o.category || 'Spelling'
  const catColor = category === 'Spelling' ? C.spelling : category === 'Grammar' ? C.grammar : category === 'Clarity' ? C.clarity : C.style
  const catBg =
    category === 'Spelling' ? 'rgba(220,61,61,0.10)' : category === 'Grammar' ? 'rgba(224,90,43,0.12)' : category === 'Clarity' ? 'rgba(29,78,216,0.10)' : 'rgba(124,58,237,0.10)'
  const original = o.original || 'Teh'
  const replacement = o.replacement || 'The'
  const note = o.note || 'Spelling mistake.'
  const hover = o.hover || ''
  const press = o.press || ''
  ctx.save()
  ctx.globalAlpha *= opacity
  ctx.translate(x + CARD_W / 2, y + CARD_H / 2 + dy)
  ctx.scale(scale, scale)
  ctx.translate(-CARD_W / 2, -CARD_H / 2)
  shadowed(ctx, 30, 10, 'rgba(17,20,19,0.24)', () => fillRR(ctx, 0, 0, CARD_W, CARD_H, 14, '#ffffff'))
  strokeRR(ctx, 0.5, 0.5, CARD_W - 1, CARD_H - 1, 14, 'rgba(17,20,19,0.14)', 1)
  chip(ctx, 16, 14, category, { size: 11, weight: 800, h: 22, padX: 8, bg: catBg, color: catColor, r: 6 })
  txt(ctx, o.source || 'Built-in', CARD_W - 16, 29, { size: 11.5, weight: 700, color: C.faint, align: 'right' })
  const oSize = 30
  const ow = txW(ctx, original, { size: oSize, weight: 800 })
  txt(ctx, original, 18, 86, { size: oSize, weight: 800, color: catColor })
  ctx.save()
  ctx.strokeStyle = catColor
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.moveTo(16, 78)
  ctx.lineTo(20 + ow, 78)
  ctx.stroke()
  ctx.restore()
  iconArrow(ctx, 34 + ow, 76, 34 + ow + 22, 76, C.faint, 2.2)
  txt(ctx, replacement, 18 + ow + 44, 86, { size: oSize, weight: 800, color: C.accent })
  txt(ctx, note, 18, 116, { size: 12.5, weight: 500, color: C.muted })
  const a = CARD_BTN.accept
  drawBtn(ctx, a.x, a.y, a.w, a.h, 'Accept', { icon: 'check', hover: hover === 'accept', press: press === 'accept', r: 9, size: 13 })
  const d = CARD_BTN.dismiss
  drawBtn(ctx, d.x, d.y, d.w, d.h, 'Dismiss', { variant: 'ghost', hover: hover === 'dismiss', press: press === 'dismiss', r: 9, size: 13 })
  if (o.dict !== false) {
    const b = CARD_BTN.dict
    drawBtn(ctx, b.x, b.y, b.w, b.h, 'Add to dictionary', { variant: 'ghost', icon: 'book', hover: hover === 'dict', press: press === 'dict', r: 9, size: 12 })
  }
  ctx.restore()
}
function cardPoint(x, y, which) {
  const b = CARD_BTN[which]
  return { x: x + b.x + b.w / 2, y: y + b.y + b.h / 2 }
}

/* ------------------------------ window frames ------------------------------ */

function windowFrame(ctx, x, y, w, h, o = {}) {
  const r = o.radius === undefined ? 16 : o.radius
  const titleH = o.titleH === undefined ? 44 : o.titleH
  const titleBg = o.titleBg || '#f1f3ef'
  ctx.save()
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha
  shadowed(ctx, 42, 18, 'rgba(17,20,19,0.16)', () => fillRR(ctx, x, y, w, h, r, o.bg || '#ffffff'))
  strokeRR(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r, 'rgba(17,20,19,0.10)', 1)
  ctx.save()
  rrPath(ctx, x, y, w, h, r)
  ctx.clip()
  ctx.fillStyle = titleBg
  ctx.fillRect(x, y, w, titleH)
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(x, y + titleH - 1, w, 1)
  ctx.restore()
  if (o.icon === 'P') logoMark(ctx, x + 16, y + (titleH - 24) / 2, 24)
  else if (o.icon) appIcon(ctx, x + 16, y + (titleH - 24) / 2, 24, o.iconColor || C.accent, o.icon)
  const tx = o.icon ? x + 48 : x + 20
  txt(ctx, o.title || '', tx, y + titleH / 2 + 1, { size: 13.5, weight: 700, color: o.titleColor || C.muted, baseline: 'middle' })
  if (o.controls !== false) {
    const cy = y + titleH / 2
    ctx.save()
    ctx.strokeStyle = 'rgba(17,20,19,0.38)'
    ctx.lineWidth = 1.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x + w - 96, cy)
    ctx.lineTo(x + w - 84, cy)
    ctx.stroke()
    ctx.strokeRect(x + w - 64, cy - 5.5, 11, 11)
    ctx.beginPath()
    ctx.moveTo(x + w - 32, cy - 6)
    ctx.lineTo(x + w - 20, cy + 6)
    ctx.moveTo(x + w - 20, cy - 6)
    ctx.lineTo(x + w - 32, cy + 6)
    ctx.stroke()
    ctx.restore()
  }
  if (o.liveChip) {
    chipRight(ctx, x + w - (o.controls === false ? 14 : 108), y + 11, o.liveChip, { size: 10.5, h: 22, padX: 9, bg: 'rgba(23,105,79,0.10)', color: C.accent })
  }
  ctx.restore()
  return { x, y, w, h, titleH, contentX: x, contentY: y + titleH, contentW: w, contentH: h - titleH }
}

function browserChrome(ctx, x, y, w, h, o = {}) {
  const r = 14
  const tabH = 38
  const barH = 46
  shadowed(ctx, 42, 18, 'rgba(17,20,19,0.16)', () => fillRR(ctx, x, y, w, h, r, '#ffffff'))
  strokeRR(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r, 'rgba(17,20,19,0.10)', 1)
  ctx.save()
  rrPath(ctx, x, y, w, h, r)
  ctx.clip()
  ctx.fillStyle = '#e6eae5'
  ctx.fillRect(x, y, w, tabH)
  // active tab
  fillRR(ctx, x + 14, y + 7, 236, tabH - 7, 9, '#ffffff')
  logoMark(ctx, x + 25, y + 14, 17)
  txt(ctx, o.tab || 'Pencraft', x + 50, y + 27, { size: 11.5, weight: 700, color: C.ink })
  iconX(ctx, x + 232, y + 20, 8, C.faint, 1.5)
  txt(ctx, '+', x + 264, y + 28, { size: 17, weight: 500, color: C.muted })
  // toolbar
  ctx.fillStyle = '#fbfcfa'
  ctx.fillRect(x, y + tabH, w, barH)
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(x, y + tabH + barH - 1, w, 1)
  iconArrow(ctx, x + 32, y + tabH + 24, x + 18, y + tabH + 24, C.muted, 1.8)
  iconArrow(ctx, x + 46, y + tabH + 24, x + 60, y + tabH + 24, C.faint, 1.8)
  fillRR(ctx, x + 78, y + tabH + 8, o.urlW || Math.min(520, w - 330), 30, 9, '#eef0ec')
  txt(ctx, o.url || 'pencraft.app', x + 94, y + tabH + 27, { size: 12, weight: 600, color: C.muted, family: 'JetBrains Mono' })
  // extension icons at right
  const iconY = y + tabH + 9
  const px = o.showExt === false ? -999 : x + w - 198
  if (o.showExt !== false) {
    logoMark(ctx, px, iconY, 28)
    if (o.extGlow) {
      strokeRR(ctx, px - 3, iconY - 3, 34, 34, 8, 'rgba(23,105,79,0.35)', 1.5)
    }
  }
  // puzzle + avatar
  ctx.save()
  ctx.strokeStyle = C.faint
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(x + w - 152, y + tabH + 23, 9, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
  ctx.beginPath()
  ctx.arc(x + w - 112, y + tabH + 23, 12, 0, Math.PI * 2)
  ctx.fillStyle = '#d9c7b2'
  ctx.fill()
  txt(ctx, 'Y', x + w - 112, y + tabH + 24, { size: 11, weight: 800, color: '#5b4630', align: 'center', baseline: 'middle' })
  ctx.restore()
  return { contentX: x, contentY: y + tabH + barH, contentW: w, contentH: h - tabH - barH, extIcon: { x: px, y: iconY, w: 28, h: 28 }, tabH, barH }
}

/* ------------------------------ dashboard shell ------------------------------ */

function navIcon(ctx, kind, cx, cy, color) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 1.7
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (kind === 'home') {
    ctx.beginPath()
    ctx.moveTo(cx - 7, cy - 1)
    ctx.lineTo(cx, cy - 7.5)
    ctx.lineTo(cx + 7, cy - 1)
    ctx.moveTo(cx - 5, cy - 1)
    ctx.lineTo(cx - 5, cy + 6)
    ctx.lineTo(cx + 5, cy + 6)
    ctx.lineTo(cx + 5, cy - 1)
    ctx.stroke()
  } else if (kind === 'lang') {
    ctx.beginPath()
    ctx.arc(cx, cy, 7.5, 0, Math.PI * 2)
    ctx.moveTo(cx - 7.5, cy)
    ctx.lineTo(cx + 7.5, cy)
    ctx.moveTo(cx, cy - 7.5)
    ctx.quadraticCurveTo(cx + 4.5, cy, cx, cy + 7.5)
    ctx.moveTo(cx, cy - 7.5)
    ctx.quadraticCurveTo(cx - 4.5, cy, cx, cy + 7.5)
    ctx.stroke()
  } else if (kind === 'write') {
    ctx.beginPath()
    ctx.moveTo(cx, cy - 5.5)
    ctx.quadraticCurveTo(cx - 4, cy - 8, cx - 8, cy - 6.5)
    ctx.lineTo(cx - 8, cy + 6)
    ctx.quadraticCurveTo(cx - 4, cy + 4.5, cx, cy + 7)
    ctx.quadraticCurveTo(cx + 4, cy + 4.5, cx + 8, cy + 6)
    ctx.lineTo(cx + 8, cy - 6.5)
    ctx.quadraticCurveTo(cx + 4, cy - 8, cx, cy - 5.5)
    ctx.moveTo(cx, cy - 5.5)
    ctx.lineTo(cx, cy + 7)
    ctx.stroke()
  } else if (kind === 'ai') {
    ctx.beginPath()
    ctx.moveTo(cx, cy - 8)
    ctx.quadraticCurveTo(cx + 1.5, cy - 1.5, cx + 8, cy)
    ctx.quadraticCurveTo(cx + 1.5, cy + 1.5, cx, cy + 8)
    ctx.quadraticCurveTo(cx - 1.5, cy + 1.5, cx - 8, cy)
    ctx.quadraticCurveTo(cx - 1.5, cy - 1.5, cx, cy - 8)
    ctx.fill()
  } else {
    ctx.beginPath()
    ctx.arc(cx, cy, 3, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI * 2 * i) / 8
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * 5, cy + Math.sin(a) * 5)
      ctx.lineTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8)
      ctx.stroke()
    }
  }
  ctx.restore()
}

function dashboard(ctx, activeTab, heading, subheading) {
  const geo = windowFrame(ctx, 120, 86, 1040, 500, { title: 'Pencraft', icon: 'P', iconColor: C.accent })
  const sx = geo.x
  const sy = geo.contentY
  const sh = geo.contentH
  ctx.save()
  rrPath(ctx, geo.x, geo.contentY, geo.w, geo.h, 16)
  ctx.clip()
  ctx.fillStyle = C.panel
  ctx.fillRect(sx, sy, 190, sh)
  ctx.fillStyle = 'rgba(17,20,19,0.07)'
  ctx.fillRect(sx + 189, sy, 1, sh)
  ctx.restore()
  logoMark(ctx, sx + 20, sy + 18, 26)
  txt(ctx, 'Pencraft', sx + 54, sy + 36, { size: 16.5, weight: 800, color: C.ink })
  const items = [
    { label: 'Home', icon: 'home' },
    { label: 'Write', icon: 'write' },
    { label: 'Languages', icon: 'lang' },
    { label: 'AI', icon: 'ai' },
    { label: 'Settings', icon: 'settings' },
  ]
  items.forEach((item, i) => {
    const y = sy + 66 + i * 42
    const active = item.label === activeTab
    if (active) fillRR(ctx, sx + 12, y, 166, 36, 9, C.ink)
    navIcon(ctx, item.icon, sx + 34, y + 18, active ? '#ffffff' : C.muted)
    txt(ctx, item.label, sx + 52, y + 23, { size: 13, weight: active ? 800 : 600, color: active ? '#ffffff' : C.muted })
  })
  // sidebar live status card
  const cyy = sy + sh - 82
  fillRR(ctx, sx + 14, cyy, 162, 62, 12, '#ffffff')
  strokeRR(ctx, sx + 14.5, cyy + 0.5, 161, 61, 12, 'rgba(17,20,19,0.08)', 1)
  ctx.beginPath()
  ctx.arc(sx + 30, cyy + 22, 4, 0, Math.PI * 2)
  ctx.fillStyle = C.accent
  ctx.fill()
  txt(ctx, 'Live checking', sx + 42, cyy + 26, { size: 12, weight: 700, color: C.ink })
  txt(ctx, 'On', sx + 160, cyy + 26, { size: 11.5, weight: 800, color: C.accent, align: 'right' })
  txt(ctx, 'Pause anytime from the tray', sx + 24, cyy + 46, { size: 10, weight: 500, color: C.faint })
  // main heading
  txt(ctx, heading, 338, 180, { size: 25, weight: 800, color: C.ink })
  if (subheading) txt(ctx, subheading, 338, 205, { size: 13.5, weight: 500, color: C.muted })
  return { ...geo, contentX: 338, contentY: 224, contentW: 794 }
}

/* ------------------------------ taskbar + tray panel ------------------------------ */

function drawTaskbar(ctx, o = {}) {
  const h = 52
  const top = H - h
  ctx.save()
  ctx.fillStyle = 'rgba(240,242,238,0.94)'
  ctx.fillRect(0, top, W, h)
  ctx.fillStyle = 'rgba(17,20,19,0.09)'
  ctx.fillRect(0, top, W, 1)
  // start button
  const cy = top + h / 2
  const sq = (x, y, s) => {
    fillRR(ctx, x, y, s, s, 2, C.accent)
  }
  sq(22, cy - 9, 8)
  sq(32, cy - 9, 8)
  sq(22, cy + 1, 8)
  sq(32, cy + 1, 8)
  // app icons (left cluster so captions do not cover them)
  iconFolder(ctx, 88, cy, 22)
  ctx.beginPath()
  ctx.arc(132, cy, 11, 0, Math.PI * 2)
  ctx.fillStyle = '#0f7b8a'
  ctx.fill()
  txt(ctx, 'e', 132, cy + 1, { size: 13, weight: 800, color: '#ffffff', align: 'center', baseline: 'middle' })
  appIcon(ctx, 154, cy - 11, 22, '#2d7ff9', 'N')
  if (o.pencraft !== false) {
    logoMark(ctx, 186, cy - 12, 24, { alpha: o.pencraftAlpha === undefined ? 1 : o.pencraftAlpha })
    fillRR(ctx, 190, top + h - 4, 16, 3, 2, C.accent)
  }
  // right tray
  const trayX = W - 200
  txt(ctx, '9:41', W - 24, cy + 4, { size: 12.5, weight: 600, color: C.ink, align: 'right' })
  iconWifi(ctx, W - 124, cy - 3, 14, C.muted)
  iconSpeaker(ctx, W - 152, cy, 13, C.muted)
  txt(ctx, '^', W - 228, cy + 4, { size: 13, weight: 700, color: C.muted })
  logoMark(ctx, trayX, cy - 12, 24, { alpha: o.trayAlpha === undefined ? 1 : o.trayAlpha })
  if (o.trayPulse) {
    ctx.save()
    ctx.globalAlpha = 1 - o.trayPulse
    ctx.strokeStyle = C.accent
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(trayX + 12, cy, 16 + 16 * o.trayPulse, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
  return { top, trayCx: trayX + 12, trayCy: cy }
}

function drawTrayPanel(ctx, x, y, w, o = {}) {
  const headerH = 58
  const itemStep = 40
  const itemH = 38
  const items = o.items || []
  const rowsTop = y + headerH + 6
  const footerH = o.footer ? 44 : 0
  const total = headerH + 6 + items.length * itemStep + (o.footer ? 10 + footerH : 6)
  ctx.save()
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha
  shadowed(ctx, 34, 12, 'rgba(17,20,19,0.24)', () => fillRR(ctx, x, y, w, total, 13, '#ffffff'))
  strokeRR(ctx, x + 0.5, y + 0.5, w - 1, total - 1, 13, 'rgba(17,20,19,0.14)', 1)
  logoMark(ctx, x + 14, y + 14, 24)
  txt(ctx, 'Pencraft', x + 46, y + 26, { size: 14.5, weight: 800, color: C.ink })
  const statusColor = o.statusKind === 'paused' ? C.grammar : o.statusKind === 'off' ? C.faint : C.accent
  ctx.beginPath()
  ctx.arc(x + 49, y + 40, 3.4, 0, Math.PI * 2)
  ctx.fillStyle = statusColor
  ctx.fill()
  txt(ctx, o.status || 'Live checking on', x + 58, y + 44, { size: 11.5, weight: 600, color: C.muted })
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(x, y + headerH, w, 1)
  items.forEach((item, i) => {
    const ry = rowsTop + i * itemStep
    if (item.separator) {
      ctx.fillStyle = 'rgba(17,20,19,0.08)'
      ctx.fillRect(x + 12, ry + itemStep / 2, w - 24, 1)
      return
    }
    const hover = !!item.hover
    const press = !!item.press
    if (hover || press) {
      fillRR(ctx, x + 6, ry, w - 12, itemH, 8, item.kind === 'quit' ? 'rgba(220,61,61,0.10)' : press ? 'rgba(17,20,19,0.08)' : 'rgba(17,20,19,0.055)')
    }
    const midY = ry + itemH / 2
    if (item.kind === 'quit') {
      iconPower(ctx, x + 26, midY, 15, C.danger, 1.9)
      txt(ctx, item.label, x + 46, midY + 1, { size: 13, weight: 700, color: C.danger, baseline: 'middle' })
    } else if (item.kind === 'open') {
      logoMark(ctx, x + 15, midY - 11, 22)
      txt(ctx, item.label, x + 46, midY + 1, { size: 13, weight: 700, color: C.ink, baseline: 'middle' })
    } else {
      const bx = x + 17
      const bs = 18
      fillRR(ctx, bx, midY - bs / 2, bs, bs, 5, item.checked ? C.accent : '#ffffff')
      if (!item.checked) strokeRR(ctx, bx + 0.8, midY - bs / 2 + 0.8, bs - 1.6, bs - 1.6, 5, 'rgba(17,20,19,0.30)', 1.4)
      if (item.checked) iconCheck(ctx, bx + bs / 2, midY, 11, '#ffffff', 2.4)
      if (item.app) {
        appIcon(ctx, x + 42, midY - 10, 20, item.app.color, item.app.letter)
        txt(ctx, item.label, x + 70, midY + 1, { size: 13, weight: 700, color: C.ink, baseline: 'middle' })
      } else {
        txt(ctx, item.label, x + 46, midY + 1, { size: 13, weight: 700, color: C.ink, baseline: 'middle' })
      }
    }
  })
  if (o.footer) {
    const fy = rowsTop + items.length * itemStep + 8
    fillRR(ctx, x + 10, fy, w - 20, footerH - 6, 9, '#f6f7f4')
    txt(ctx, o.footer.label || 'Shortcut fallback', x + 20, fy + 15, { size: 9.5, weight: 800, color: C.faint })
    // keycaps
    let kx = x + 20
    for (const key of o.footer.keys || ['Ctrl', 'Shift', 'Space']) {
      const kw = txW(ctx, key, { size: 10, weight: 700 }) + 12
      fillRR(ctx, kx, fy + 21, kw, 16, 4, '#ffffff')
      strokeRR(ctx, kx + 0.5, fy + 21.5, kw - 1, 15, 4, 'rgba(17,20,19,0.16)', 1)
      txt(ctx, key, kx + kw / 2, fy + 30, { size: 10, weight: 700, color: C.ink, align: 'center', baseline: 'middle' })
      kx += kw + 5
    }
  }
  ctx.restore()
  return { height: total, rowCenter: (i) => rowsTop + i * itemStep + itemH / 2 }
}

/* === SCENES === */

const SCENES = {}

function pop(t, start) {
  if (t < start) return { alpha: 0, scale: 0.7 }
  return { alpha: 1, scale: 1 + 0.24 * (1 - ease(seg(t, start, start + 0.26))) }
}
function panel(ctx, x, y, w, h, r = 14, bg = '#ffffff') {
  shadowed(ctx, 20, 8, 'rgba(17,20,19,0.10)', () => fillRR(ctx, x, y, w, h, r, bg))
  strokeRR(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r, 'rgba(17,20,19,0.10)', 1)
}
function bulletRow(ctx, x, y, label, o = {}) {
  const col = o.color || C.accent
  ctx.save()
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha
  ctx.beginPath()
  ctx.arc(x + 9, y - 4, 9, 0, Math.PI * 2)
  ctx.fillStyle = o.bg || 'rgba(23,105,79,0.12)'
  ctx.fill()
  iconCheck(ctx, x + 9, y - 4, 9, col, 2)
  txt(ctx, label, x + 28, y, { size: o.size || 14.5, weight: o.weight || 550, color: o.textColor || C.muted })
  ctx.restore()
}
const SLIDE = (t, start, len = 0.55) => ease(seg(t, start, start + len))

/* ------------------------------ explainer ------------------------------ */

SCENES.liveIntro = (ctx, t) => {
  chip(ctx, 80, 138, 'WINDOWS WRITING ASSISTANT', { size: 11.5, weight: 800, h: 28, padX: 12, bg: C.accentSoft, color: C.accent })
  txt(ctx, 'Write anywhere.', 80, 232, { size: 54, weight: 800, color: C.ink })
  const fixW = txW(ctx, 'Fix ', { size: 56, weight: 800 })
  txt(ctx, 'Fix ', 80, 306, { size: 56, weight: 800, color: C.ink })
  txt(ctx, 'as you type.', 80 + fixW, 308, { size: 66, weight: 500, family: 'Instrument Serif', italic: true, color: C.accent })
  txt(ctx, 'Pencraft checks your words while you type,', 80, 362, { size: 17.5, weight: 550, color: C.muted })
  txt(ctx, 'in every app on Windows. AI is optional.', 80, 388, { size: 17.5, weight: 550, color: C.muted })
  let cx = 80
  const startChips = 0.15
  ;['Notepad', 'Word', 'Outlook', 'Teams', 'Chrome'].forEach((name, i) => {
    const a = fade(t, startChips + i * 0.08, startChips + i * 0.08 + 0.35)
    ctx.save()
    ctx.globalAlpha *= a
    cx += chip(ctx, cx, 430 + (1 - a) * 6, name, { size: 12, weight: 700, h: 30, padX: 13, bg: '#ffffff', color: C.ink, border: 'rgba(17,20,19,0.14)' }) + 8
    ctx.restore()
  })
  const na = fade(t, 0.6, 0.95)
  ctx.save()
  ctx.globalAlpha *= na
  ctx.beginPath()
  ctx.arc(88, 492, 4.5, 0, Math.PI * 2)
  ctx.fillStyle = C.accent
  ctx.fill()
  txt(ctx, 'Free on Windows  ·  Public source, free for non-commercial use', 100, 497, { size: 13, weight: 600, color: C.muted })
  ctx.restore()

  const minis = [
    { icon: 'O', color: '#0f6cbd', title: 'New message · Outlook', line: 'Teh draft is ready for review.', spans: [{ w: 'Teh', c: C.spelling }], count: 1 },
    { icon: 'W', color: '#185abd', title: 'Proposal.docx · Word', line: 'The team jump over the fence.', spans: [{ w: 'jump', c: C.grammar }], count: 1 },
    { icon: 'T', color: '#5b5fc7', title: 'Launch updates · Teams', line: 'We recieve the files tomorow.', spans: [{ w: 'recieve', c: C.spelling }, { w: 'tomorow', c: C.spelling }], count: 2 },
  ]
  minis.forEach((m, i) => {
    const p = SLIDE(t, 0.18 + i * 0.28, 0.5)
    const x = 708 + (1 - p) * 46
    const y = 128 + i * 150
    const w = 486
    const h = 132
    ctx.save()
    ctx.globalAlpha *= p
    panel(ctx, x, y, w, h, 14)
    appIcon(ctx, x + 18, y + 18, 26, m.color, m.icon)
    txt(ctx, m.title, x + 54, y + 36, { size: 12.5, weight: 700, color: C.faint })
    const pU = ease(seg(t, 0.9 + i * 0.3, 1.35 + i * 0.3))
    const spans = m.spans.map((sp) => ({ ...wordSpan(m.line, sp.w), line: 0, color: sp.c, progress: pU }))
    rich(ctx, { x: x + 24, y: y + 86, lines: [m.line], size: 19.5, weight: 500, spans })
    const pp = pop(t, 1.15 + i * 0.3)
    drawPill(ctx, x + w - 38, y + 64, m.count, { alpha: pp.alpha, scale: pp.scale, color: m.spans.some((s) => s.c === C.spelling) ? C.spelling : C.grammar })
    ctx.restore()
  })
}

SCENES.liveType = (ctx, t) => {
  const win = windowFrame(ctx, 190, 112, 900, 440, { title: 'Untitled - Notepad', icon: 'N', iconColor: '#2d7ff9' })
  const line = 'Teh quick brown fox jump over the lazy dog.'
  const textX = 254
  const baseY = 292
  const typed = Math.floor(clamp01((t - 0.5) / 1.8) * line.length)
  const spans = [
    { ...wordSpan(line, 'Teh'), line: 0, color: C.spelling, progress: ease(seg(t, 2.55, 2.95)) },
    { ...wordSpan(line, 'jump'), line: 0, color: C.grammar, progress: ease(seg(t, 2.75, 3.15)) },
  ]
  rich(ctx, { x: textX, y: baseY, lines: [line], size: 30, weight: 500, typed, caret: true, t, spans })
  chipRight(ctx, win.x + win.w - 28, win.y + win.titleH + 20, 'English (US)', { size: 11, weight: 700, h: 24, bg: '#f1f3ef', color: C.muted })
  txt(ctx, `Ln 1, Col ${typed + 1}`, win.x + 24, win.y + win.h - 16, { size: 11.5, weight: 500, color: C.faint })
  txt(ctx, 'UTF-8', win.x + win.w - 70, win.y + win.h - 16, { size: 11.5, weight: 500, color: C.faint })
  const px = win.x + win.w - 58
  const py = win.y + win.titleH + 74
  if (t >= 2.05 && t < 2.55) drawPill(ctx, px, py, 0, { alpha: 1, spinner: true, spin: t * 7 })
  if (t >= 2.55) {
    const pp = pop(t, 2.55)
    drawPill(ctx, px, py, 2, { alpha: pp.alpha, scale: pp.scale, color: C.spelling })
  }
}

function demoWindow(ctx, o) {
  const win = windowFrame(ctx, 110, 104, 1060, 448, { title: 'Untitled - Notepad', icon: 'N', iconColor: '#2d7ff9' })
  const line = o.accepted ? 'The quick brown fox jump over the lazy dog.' : 'Teh quick brown fox jump over the lazy dog.'
  const textX = 178
  const baseY = 286
  const size = 34
  const spans = []
  if (!o.accepted) {
    spans.push({ ...wordSpan(line, 'Teh'), line: 0, color: C.spelling, progress: o.pSpell === undefined ? 1 : o.pSpell, active: !!o.hoverTeh, alpha: o.spellAlpha === undefined ? 1 : o.spellAlpha })
    if (o.hoverTeh) spans.push({ ...wordSpan(line, 'Teh'), line: 0, color: C.spelling, kind: 'hl', progress: 1 })
  }
  spans.push({ ...wordSpan(line, 'jump'), line: 0, color: C.grammar, progress: o.pGram === undefined ? 1 : o.pGram })
  rich(ctx, { x: textX, y: baseY, lines: [line], size, weight: 500, spans, caret: true, t: o.t })
  if (o.flash > 0) {
    const xs = layout(ctx, line, FONT(500, size))
    ctx.save()
    ctx.globalAlpha = o.flash * 0.2
    fillRR(ctx, textX + xs[0] - 4, baseY - size * 0.9, xs[3] - xs[0] + 8, size * 1.16, 6, C.accent)
    ctx.restore()
  }
  chipRight(ctx, win.x + win.w - 28, win.y + win.titleH + 20, 'English (US)', { size: 11, weight: 700, h: 24, bg: '#f1f3ef', color: C.muted })
  txt(ctx, 'Ln 1, Col 42', win.x + 24, win.y + win.h - 16, { size: 11.5, weight: 500, color: C.faint })
  txt(ctx, 'UTF-8', win.x + win.w - 70, win.y + win.h - 16, { size: 11.5, weight: 500, color: C.faint })
  if (o.pill) {
    const pp = pop(o.t, o.pill.at === undefined ? -10 : o.pill.at)
    drawPill(ctx, win.x + win.w - 58, win.y + win.titleH + 78, o.pill.count, {
      alpha: o.pill.alpha === undefined ? pp.alpha : o.pill.alpha,
      scale: o.pill.scale === undefined ? pp.scale : o.pill.scale,
      color: o.pill.color || C.spelling,
    })
  }
  const xs = layout(ctx, line, FONT(500, size))
  return { win, line, textX, baseY, size, xs }
}

const DEMO_CARD = { x: 178, y: 340 }

SCENES.liveHover = (ctx, t) => {
  const hovered = t >= 1.1
  const g = demoWindow(ctx, { t, hoverTeh: hovered, pill: { count: 2, color: C.spelling } })
  const cardA = fade(t, 1.12, 1.42)
  const hoverBtn = t >= 3.1 ? 'accept' : ''
  drawFixCard(ctx, DEMO_CARD.x, DEMO_CARD.y, {
    original: 'Teh',
    replacement: 'The',
    category: 'Spelling',
    note: 'Spelling mistake.',
    hover: hoverBtn,
    opacity: cardA,
    dy: (1 - cardA) * 10,
    scale: 0.97 + 0.03 * cardA,
  })
  const tehPt = { x: g.textX + g.xs[0] + 5, y: g.baseY - 12 }
  const acceptPt = cardPoint(DEMO_CARD.x, DEMO_CARD.y, 'accept')
  const start = { x: 1000, y: 520 }
  let cur
  if (t < 2.35) cur = moveCur(t, 0.35, 1.12, start, tehPt, -10)
  else cur = moveCur(t, 2.35, 3.05, tehPt, acceptPt, 8)
  if (t >= 2.35) drawCursor(ctx, cur.x, cur.y)
  else if (t >= 0.35) drawCursor(ctx, cur.x, cur.y)
}

SCENES.liveAccept = (ctx, t) => {
  const clickAt = 0.55
  const accepted = t >= 0.78
  const g = demoWindow(ctx, {
    t,
    accepted,
    flash: accepted ? inv(t, 0.9, 1.35) : 0,
    pill: {
      count: accepted ? 1 : 2,
      color: accepted ? C.grammar : C.spelling,
      alpha: 1,
      scale: accepted ? 1 + 0.26 * (1 - ease(seg(t, 0.84, 1.1))) : 1,
    },
  })
  const cardOut = ease(seg(t, 0.78, 1.02))
  drawFixCard(ctx, DEMO_CARD.x, DEMO_CARD.y, {
    original: 'Teh',
    replacement: 'The',
    category: 'Spelling',
    note: 'Spelling mistake.',
    hover: 'accept',
    press: t >= clickAt && t < clickAt + 0.2 ? 'accept' : '',
    opacity: 1 - cardOut,
    dy: cardOut * 10,
    scale: 1 - 0.02 * cardOut,
  })
  const acceptPt = cardPoint(DEMO_CARD.x, DEMO_CARD.y, 'accept')
  const restPt = moveCur(t, 1.15, 1.85, acceptPt, { x: 720, y: 424 }, 8)
  const curPos = t >= 1.15 ? restPt : acceptPt
  drawCursor(ctx, curPos.x, curPos.y, { press: pulse(t, clickAt, 0.36) })
  // confirmation toast
  const toastA = fade(t, 1.45, 1.8)
  if (toastA > 0.01) {
    const tw = 336
    const tx = g.win.x + g.win.w - tw - 40
    const ty = g.win.y + g.win.h - 72 + (1 - toastA) * 8
    ctx.save()
    ctx.globalAlpha *= toastA
    shadowed(ctx, 18, 6, 'rgba(17,20,19,0.18)', () => fillRR(ctx, tx, ty, tw, 44, 22, '#ffffff'))
    strokeRR(ctx, tx + 0.5, ty + 0.5, tw - 1, 43, 22, 'rgba(17,20,19,0.12)', 1)
    ctx.beginPath()
    ctx.arc(tx + 24, ty + 22, 11, 0, Math.PI * 2)
    ctx.fillStyle = C.accentSoft
    ctx.fill()
    iconCheck(ctx, tx + 24, ty + 22, 11, C.accent, 2.4)
    txt(ctx, 'Clipboard untouched  ·  Ctrl+Z still works', tx + 44, ty + 23, { size: 12.5, weight: 700, color: C.ink, baseline: 'middle' })
    ctx.restore()
  }
}

SCENES.liveAi = (ctx, t) => {
  dashboard(ctx, 'AI', 'AI', 'Optional help for grammar, clarity, and tone.')
  const lx = 338
  const ly = 224
  const lw = 360
  const lh = 312
  panel(ctx, lx, ly, lw, lh)
  txt(ctx, 'Light AI', lx + 22, ly + 38, { size: 22, weight: 800, color: C.ink })
  chip(ctx, lx + 22, ly + 50, 'Runs on your CPU', { size: 11, weight: 700, h: 22, padX: 9, bg: C.accentSoft, color: C.accent })
  ;['Works offline, no GPU needed', 'About 1 GB, downloaded once', 'Checks grammar, clarity, and tone'].forEach((b, i) => {
    ctx.beginPath()
    ctx.arc(lx + 28, ly + 96 + i * 22 - 4, 2.6, 0, Math.PI * 2)
    ctx.fillStyle = C.faint
    ctx.fill()
    txt(ctx, b, lx + 38, ly + 96 + i * 22, { size: 12.5, weight: 550, color: C.muted })
  })
  const dlStart = 1.05
  const p = clamp01((t - dlStart) / 2.5)
  const done = p >= 1
  const statusText = p <= 0 ? 'Free download, about 1 GB' : !done ? (p < 0.3 ? 'Downloading runtime...' : `Downloading model... ${Math.round(p * 100)}%`) : 'Installed. Ready on this CPU.'
  txt(ctx, statusText, lx + 22, ly + 182, { size: 11.5, weight: done ? 700 : 550, color: done ? C.accent : C.muted })
  fillRR(ctx, lx + 22, ly + 194, lw - 44, 8, 4, '#e6e9e4')
  if (p > 0) fillRR(ctx, lx + 22, ly + 194, Math.max(8, (lw - 44) * p), 8, 4, done ? C.lime : C.accent)
  if (p > 0 && !done) {
    // subtle sheen on the progress bar
    ctx.save()
    ctx.globalAlpha = 0.35
    fillRR(ctx, lx + 26, ly + 196, 10, 4, 2, '#ffffff')
    ctx.restore()
  }
  const dlBtn = { x: lx + 22, y: ly + 230, w: 184, h: 42 }
  const dlCenter = { x: dlBtn.x + dlBtn.w / 2, y: dlBtn.y + dlBtn.h / 2 }
  if (!done && p <= 0) {
    drawBtn(ctx, dlBtn.x, dlBtn.y, dlBtn.w, dlBtn.h, 'Download Light AI', { icon: 'download', hover: t > 0.6 && t < dlStart, press: t >= dlStart && t < dlStart + 0.2, r: 10 })
  } else if (!done) {
    drawBtn(ctx, dlBtn.x, dlBtn.y, dlBtn.w, dlBtn.h, 'Downloading...', { variant: 'soft', disabled: true, r: 10 })
  } else {
    drawBtn(ctx, dlBtn.x, dlBtn.y, dlBtn.w, dlBtn.h, 'Installed', { variant: 'soft', icon: 'check', r: 10, disabledBg: C.accentSoft, color: C.accent, disabled: true })
  }

  // right card: connectors
  const rx = 716
  const ry = 224
  const rw = 416
  const rh = 312
  panel(ctx, rx, ry, rw, rh)
  txt(ctx, 'Found on this PC', rx + 20, ry + 34, { size: 16.5, weight: 800, color: C.ink })
  txt(ctx, 'AI you already have or set up', rx + 20, ry + 52, { size: 11.5, weight: 550, color: C.muted })
  const rows = [
    { icon: 'O', color: '#2b2f2c', name: 'Ollama', sub: 'Local server · 127.0.0.1:11434' },
    { icon: 'Gp', color: '#10a37f', name: 'OpenAI GPT', sub: 'Key found · OPENAI_API_KEY' },
    { icon: 'Cl', color: '#d97757', name: 'Anthropic Claude', sub: 'Key found · ANTHROPIC_API_KEY' },
    { icon: 'Ge', color: '#4285f4', name: 'Google Gemini', sub: 'Key found · GEMINI_API_KEY' },
    { icon: 'x', color: '#111413', name: 'xAI Grok', sub: 'Key found · XAI_API_KEY' },
  ]
  const rowX = rx + 12
  const rowW = rw - 24
  const rowsY = ry + 64
  const rowStep = 44
  rows.forEach((r, i) => {
    const y = rowsY + i * rowStep
    const a = fade(t, 0.4 + i * 0.08, 0.75 + i * 0.08)
    const connected = i === 0 && t >= 4.55
    ctx.save()
    ctx.globalAlpha *= a
    fillRR(ctx, rowX, y, rowW, 38, 10, connected ? C.accentSoft : '#fafbf9')
    strokeRR(ctx, rowX + 0.5, y + 0.5, rowW - 1, 37, 10, connected ? 'rgba(23,105,79,0.35)' : 'rgba(17,20,19,0.07)', 1)
    appIcon(ctx, rowX + 8, y + 7, 24, r.color, r.icon)
    txt(ctx, r.name, rowX + 40, y + 17, { size: 13, weight: 700, color: C.ink })
    txt(ctx, r.sub, rowX + 40, y + 31, { size: 10, weight: 550, color: C.faint })
    if (i === 0) {
      const useHover = t > 4.05 && t < 4.55
      if (!connected) drawBtn(ctx, rowX + rowW - 10 - 58, y + 6, 58, 26, 'Use', { variant: 'outline', hover: useHover, press: t >= 4.55 && t < 4.75, r: 8, size: 11.5 })
      else chip(ctx, rowX + rowW - 10 - 82, y + 6, 'Connected', { w: 82, h: 26, size: 11, weight: 800, bg: C.accent, color: '#ffffff' })
    } else {
      drawBtn(ctx, rowX + rowW - 10 - 58, y + 6, 58, 26, 'Use', { variant: 'ghostBorder', r: 8, size: 11.5 })
    }
    ctx.restore()
  })

  const ollamaUse = { x: rowX + rowW - 10 - 29, y: rowsY + 19 }
  let cur
  if (t < 3.65) cur = moveCur(t, 0.35, 0.95, { x: 980, y: 548 }, dlCenter, 10)
  else cur = moveCur(t, 3.65, 4.35, dlCenter, ollamaUse, 16)
  if (t >= 0.35) drawCursor(ctx, cur.x, cur.y, { press: Math.max(pulse(t, dlStart, 0.36), pulse(t, 4.55, 0.34)) })
}

SCENES.livePrivate = (ctx, t) => {
  chip(ctx, 86, 140, 'PRIVATE BY DESIGN', { size: 11.5, weight: 800, h: 28, padX: 12 })
  txt(ctx, 'Your words stay', 86, 232, { size: 52, weight: 800, color: C.ink })
  txt(ctx, 'on your PC.', 86, 300, { size: 66, weight: 500, family: 'Instrument Serif', italic: true, color: C.accent })
  ;['No account to create', 'No telemetry or tracking', 'No server in the middle'].forEach((b, i) => {
    const a = fade(t, 0.3 + i * 0.22, 0.65 + i * 0.22)
    ctx.save()
    ctx.globalAlpha *= a
    bulletRow(ctx, 86, 366 + i * 42 + (1 - a) * 8, b, { size: 17, weight: 600, textColor: C.ink })
    ctx.restore()
  })
  // soft decorative circle
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.fillStyle = 'rgba(200,241,105,0.4)'
  ctx.beginPath()
  ctx.arc(1080, 540, 190, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  const ca = SLIDE(t, 0.25, 0.6)
  const cx = 700 + (1 - ca) * 30
  const cy = 136
  const cw = 474
  const ch = 386
  ctx.save()
  ctx.globalAlpha *= ca
  panel(ctx, cx, cy, cw, ch, 18)
  chip(ctx, cx + 30, cy + 28, 'PUBLIC SOURCE', { size: 11, weight: 800, h: 24, padX: 10 })
  txt(ctx, 'PolyForm Noncommercial', cx + 30, cy + 92, { size: 23, weight: 800, color: C.ink })
  txt(ctx, 'License 1.0.0', cx + 30, cy + 120, { size: 23, weight: 800, color: C.ink })
  txt(ctx, 'Free for non-commercial use.', cx + 30, cy + 154, { size: 14.5, weight: 550, color: C.muted })
  txt(ctx, 'Commercial license for business.', cx + 30, cy + 176, { size: 14.5, weight: 550, color: C.muted })
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(cx + 30, cy + 198, cw - 60, 1)
  bulletRow(ctx, cx + 30, cy + 234, 'Use it at home, school, or research', { size: 13.5 })
  bulletRow(ctx, cx + 30, cy + 266, 'Source code is public and readable', { size: 13.5 })
  logoMark(ctx, cx + 30, cy + 300, 36)
  txt(ctx, 'Pencraft', cx + 78, cy + 314, { size: 22, weight: 800, color: C.ink })
  chip(ctx, cx + 80, cy + 322, 'Free on Windows', { size: 11.5, weight: 800, h: 24, padX: 10, bg: C.lime, color: '#1f3a12' })
  txt(ctx, 'github.com/Habiff/pencraft', cx + 30, cy + 364, { size: 11.5, weight: 500, color: C.faint, family: 'JetBrains Mono' })
  ctx.restore()
}

/* ------------------------------ install ------------------------------ */

SCENES.installDownload = (ctx, t) => {
  const b = browserChrome(ctx, 130, 88, 1020, 520, { tab: 'Pencraft - Download', url: 'github.com/Habiff/pencraft/releases/latest', urlW: 430 })
  ctx.save()
  rrPath(ctx, b.contentX, b.contentY, b.contentW, b.contentH, 14)
  ctx.clip()
  ctx.fillStyle = '#f7f8f5'
  ctx.fillRect(b.contentX, b.contentY, b.contentW, b.contentH)
  const gx = b.contentX
  const gy = b.contentY
  chip(ctx, gx + 56, gy + 30, 'WINDOWS 10 & 11', { size: 11, weight: 800, h: 26, padX: 11 })
  txt(ctx, 'Pencraft for Windows', gx + 56, gy + 102, { size: 34, weight: 800, color: C.ink })
  txt(ctx, 'Live underlines, a small pill, and one-click fixes', gx + 56, gy + 134, { size: 14.5, weight: 550, color: C.muted })
  txt(ctx, 'in every app. AI is optional.', gx + 56, gy + 156, { size: 14.5, weight: 550, color: C.muted })
  const btn = { x: gx + 56, y: gy + 184, w: 256, h: 50 }
  const clicking = t >= 1.25 && t < 1.45
  drawBtn(ctx, btn.x, btn.y, btn.w, btn.h, 'Download for Windows', { icon: 'download', hover: t > 0.75 && t < 1.25, press: clicking, r: 11, size: 14 })
  txt(ctx, 'Pencraft-Setup.exe  ·  small installer  ·  AI model not bundled', gx + 56, gy + 262, { size: 12, weight: 550, color: C.muted })
  chip(ctx, gx + 56, gy + 282, 'Free for non-commercial use', { size: 11.5, weight: 700, h: 26, padX: 11, bg: C.accentSoft, color: C.accent })
  chip(ctx, gx + 262, gy + 282, 'Public source', { size: 11.5, weight: 700, h: 26, padX: 11, bg: '#f0f2ee', color: C.muted })
  // mini live demo card
  const mx = gx + 512
  const my = gy + 38
  const mw = 426
  const mh = 216
  panel(ctx, mx, my, mw, mh, 14)
  appIcon(ctx, mx + 18, my + 16, 24, '#2d7ff9', 'N')
  txt(ctx, 'Untitled - Notepad', mx + 50, my + 32, { size: 12, weight: 700, color: C.faint })
  const mlines = ['Teh quick brown fox jump over', 'the lazy dog.']
  const pU = ease(seg(t, 1.25, 1.65))
  rich(ctx, {
    x: mx + 24,
    y: my + 86,
    lines: mlines,
    size: 20,
    weight: 500,
    lineHeight: 32,
    spans: [
      { ...wordSpan(mlines[0], 'Teh'), line: 0, color: C.spelling, progress: pU },
      { ...wordSpan(mlines[0], 'jump'), line: 0, color: C.grammar, progress: pU },
    ],
  })
  const pp = pop(t, 1.35)
  drawPill(ctx, mx + mw - 38, my + 58, 2, { alpha: pp.alpha, scale: pp.scale, color: C.spelling })
  txt(ctx, 'Hover the underline to fix it in place.', mx + 24, my + 186, { size: 11, weight: 550, color: C.faint })
  // download shelf
  const sa = SLIDE(t, 1.55, 0.4)
  const shelfH = 58
  const shelfY = gy + b.contentH - shelfH - (1 - sa) * shelfH
  ctx.save()
  ctx.globalAlpha *= sa
  fillRR(ctx, gx, shelfY, b.contentW, shelfH, 0, '#ffffff')
  ctx.fillStyle = 'rgba(17,20,19,0.10)'
  ctx.fillRect(gx, shelfY, b.contentW, 1)
  fillRR(ctx, gx + 24, shelfY + 12, 34, 34, 9, '#e8f1fb')
  iconDownload(ctx, gx + 41, shelfY + 29, 18, '#0f6cbd', 2.2)
  txt(ctx, 'Pencraft-Setup.exe', gx + 72, shelfY + 25, { size: 13, weight: 700, color: C.ink })
  txt(ctx, 'Done · small installer, no AI model bundled', gx + 72, shelfY + 43, { size: 11, weight: 550, color: C.muted })
  const openBtn = { x: gx + b.contentW - 108, y: shelfY + 14, w: 76, h: 30 }
  drawBtn(ctx, openBtn.x, openBtn.y, openBtn.w, openBtn.h, 'Open', { variant: 'outline', hover: t > 2.9 && t < 3.4, press: t >= 3.4 && t < 3.6, r: 8, size: 12 })
  ctx.restore()
  const s = fade(t, 3.75, 4.05)
  if (s > 0.01) {
    ctx.save()
    ctx.globalAlpha *= s
    chip(ctx, gx + 56, gy + 336, 'Starting Pencraft-Setup.exe...', { size: 11.5, weight: 700, h: 30, padX: 12, bg: '#ffffff', color: C.ink, border: 'rgba(17,20,19,0.14)' })
    ctx.restore()
  }
  ctx.restore()
  // cursor
  const dlCenter = { x: btn.x + btn.w / 2, y: btn.y + btn.h / 2 }
  const openCenter = { x: gx + b.contentW - 70, y: gy + b.contentH - shelfH + 29 }
  let cur
  if (t < 1.9) cur = moveCur(t, 0.35, 1.05, { x: 760, y: 548 }, dlCenter, -10)
  else cur = moveCur(t, 2.15, 3.05, dlCenter, openCenter, 14)
  if (t >= 0.35) drawCursor(ctx, cur.x, cur.y, { press: Math.max(pulse(t, 1.25, 0.36), pulse(t, 3.4, 0.36)) })
}

SCENES.installSmartScreen = (ctx, t) => {
  ctx.fillStyle = '#dfe7f0'
  ctx.fillRect(0, 0, W, H)
  const g1 = ctx.createLinearGradient(0, 0, W, H)
  g1.addColorStop(0, '#d9e6f2')
  g1.addColorStop(1, '#e9eef2')
  ctx.fillStyle = g1
  ctx.fillRect(0, 0, W, H)
  // taskbar behind the modal
  drawTaskbar(ctx, { pencraft: false })
  ctx.fillStyle = 'rgba(17,20,19,0.28)'
  ctx.fillRect(0, 0, W, H)

  const expanded = ease(seg(t, 1.35, 1.75))
  const x = 390
  const y = 142
  const w = 500
  const h = 316 + 82 * expanded
  const closed = ease(seg(t, 3.35, 3.7))
  ctx.save()
  ctx.globalAlpha *= 1 - closed
  shadowed(ctx, 44, 18, 'rgba(17,20,19,0.32)', () => fillRR(ctx, x, y, w, h, 10, '#ffffff'))
  strokeRR(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 10, 'rgba(17,20,19,0.16)', 1)
  txt(ctx, 'Windows protected your PC', x + 36, y + 54, { size: 22, weight: 700, color: '#1b1b1b' })
  txt(ctx, 'Microsoft Defender SmartScreen prevented an unrecognized', x + 36, y + 88, { size: 13, weight: 500, color: '#3d3d3d' })
  txt(ctx, 'app from starting. Running this app might put your PC at risk.', x + 36, y + 108, { size: 13, weight: 500, color: '#3d3d3d' })
  if (expanded > 0.02) {
    ctx.save()
    ctx.globalAlpha *= expanded
    fillRR(ctx, x + 36, y + 130, w - 72, 58, 6, '#f4f5f3')
    txt(ctx, 'App: Pencraft-Setup.exe', x + 48, y + 154, { size: 12.5, weight: 600, color: '#2b2b2b' })
    txt(ctx, 'Publisher: Unknown publisher', x + 48, y + 174, { size: 12.5, weight: 600, color: '#2b2b2b' })
    ctx.restore()
  }
  const btnY = y + h - 56
  const moreA = 1 - expanded * 0.55
  ctx.save()
  ctx.globalAlpha *= moreA
  txt(ctx, 'More info', x + 36, btnY + 22, { size: 13.5, weight: 700, color: '#0067b8' })
  ctx.restore()
  const dont = { x: x + w - 36 - 98, y: btnY, w: 98, h: 38 }
  drawBtn(ctx, dont.x, dont.y, dont.w, dont.h, "Don't run", { variant: 'ghostBorder', r: 6, size: 13 })
  if (expanded > 0.05) {
    ctx.save()
    ctx.globalAlpha *= expanded
    const run = { x: dont.x - 10 - 114, y: btnY, w: 114, h: 38 }
    drawBtn(ctx, run.x, run.y, run.w, run.h, 'Run anyway', { variant: 'blue', hover: t > 2.75 && t < 3.05, press: t >= 3.05 && t < 3.25, r: 6, size: 13 })
    ctx.restore()
  }
  ctx.restore()

  const morePt = { x: x + 76, y: y + 316 - 34 }
  const runPt = { x: 636 + 57, y: 142 + 398 - 56 + 19 }
  let cur
  if (t < 1.9) cur = moveCur(t, 0.3, 0.85, { x: 1000, y: 566 }, morePt, -10)
  else cur = moveCur(t, 2.1, 2.85, morePt, runPt, 12)
  drawCursor(ctx, cur.x, cur.y, { press: Math.max(pulse(t, 1.05, 0.34), pulse(t, 3.05, 0.36)) })

  const ta = fade(t, 3.4, 3.75)
  if (ta > 0.01) {
    const tw = 318
    const tx = (W - tw) / 2
    const ty = 590 + (1 - ta) * 8
    ctx.save()
    ctx.globalAlpha *= ta
    shadowed(ctx, 18, 6, 'rgba(17,20,19,0.22)', () => fillRR(ctx, tx, ty, tw, 40, 20, '#ffffff'))
    ctx.beginPath()
    ctx.arc(tx + 24, ty + 20, 10, 0, Math.PI * 2)
    ctx.fillStyle = C.accentSoft
    ctx.fill()
    iconSpinner(ctx, tx + 24, ty + 20, 5, t * 7, C.accent, 2.2)
    txt(ctx, 'Running Pencraft-Setup.exe...', tx + 44, ty + 21, { size: 12.5, weight: 700, color: C.ink, baseline: 'middle' })
    ctx.restore()
  }
}

SCENES.installSteps = (ctx, t) => {
  const win = windowFrame(ctx, 250, 128, 780, 424, { title: 'Pencraft Setup', icon: 'P', iconColor: C.accent })
  const x = win.x
  const y = win.y
  const w = win.w
  const top = win.contentY
  const phaseA = inv(t, 2.85, 3.15)
  const phaseB = fade(t, 3.0, 3.35)

  if (phaseA > 0.01) {
    ctx.save()
    ctx.globalAlpha *= phaseA
    logoMark(ctx, x + 70, top + 40, 54)
    txt(ctx, 'Installing Pencraft', x + 70, top + 150, { size: 25, weight: 800, color: C.ink })
    txt(ctx, 'This takes a few seconds. No AI model is bundled.', x + 70, top + 178, { size: 14, weight: 550, color: C.muted })
    const p = clamp01((t - 0.35) / 2.4)
    fillRR(ctx, x + 70, top + 218, w - 140, 12, 6, '#e6e9e4')
    if (p > 0) fillRR(ctx, x + 70, top + 218, Math.max(10, (w - 140) * p), 12, 6, C.accent)
    const pct = Math.round(p * 100)
    const label = p < 0.22 ? 'Preparing files...' : p < 0.86 ? `Installing files... ${pct}%` : 'Finishing up...'
    txt(ctx, label, x + 70, top + 262, { size: 13, weight: 650, color: C.muted })
    txt(ctx, 'Live helper  ·  Tray app  ·  Browser extension files', x + 70, top + 286, { size: 11.5, weight: 550, color: C.faint })
    ctx.restore()
  }
  if (phaseB > 0.01) {
    ctx.save()
    ctx.globalAlpha *= phaseB
    ctx.beginPath()
    ctx.arc(x + 98, top + 80, 30, 0, Math.PI * 2)
    ctx.fillStyle = C.accentSoft
    ctx.fill()
    iconCheck(ctx, x + 98, top + 80, 28, C.accent, 3)
    txt(ctx, 'Pencraft is installed', x + 70, top + 150, { size: 25, weight: 800, color: C.ink })
    txt(ctx, 'Live checking starts now. Pencraft lives in your tray.', x + 70, top + 178, { size: 14, weight: 550, color: C.muted })
    const cx = x + 70
    const cy = top + 214
    const tick = t >= 3.25
    fillRR(ctx, cx, cy, 22, 22, 6, tick ? C.accent : '#ffffff')
    if (!tick) strokeRR(ctx, cx + 0.8, cy + 0.8, 20.4, 20.4, 6, 'rgba(17,20,19,0.3)', 1.4)
    else iconCheck(ctx, cx + 11, cy + 11, 12, '#ffffff', 2.4)
    txt(ctx, 'Run Pencraft', cx + 34, cy + 17, { size: 15, weight: 650, color: C.ink })
    const fin = { x: x + w - 70 - 126, y: y + win.h - 70 - 42, w: 126, h: 42 }
    const done = t >= 3.85
    drawBtn(ctx, fin.x, fin.y, fin.w, fin.h, done ? 'Finished' : 'Finish', { icon: done ? 'check' : '', hover: t > 3.5 && t < 3.85, press: t >= 3.85 && t < 4.05, r: 10, size: 14 })
    const ta = fade(t, 4.15, 4.45)
    if (ta > 0.01) {
      ctx.save()
      ctx.globalAlpha *= ta
      fillRR(ctx, x + 70, y + win.h - 70, 264, 34, 17, C.accentSoft)
      ctx.beginPath()
      ctx.arc(x + 90, y + win.h - 53, 4, 0, Math.PI * 2)
      ctx.fillStyle = C.accent
      ctx.fill()
      txt(ctx, 'Pencraft is running in your tray', x + 102, y + win.h - 52, { size: 12, weight: 700, color: C.accent, baseline: 'middle' })
      ctx.restore()
    }
    ctx.restore()
  }
  const finCenter = { x: x + w - 70 - 63, y: y + win.h - 70 - 21 }
  const cur = moveCur(t, 2.95, 3.55, { x: 1010, y: 590 }, finCenter, -8)
  if (t >= 2.95) {
    ctx.save()
    ctx.globalAlpha *= fade(t, 2.95, 3.25)
    drawCursor(ctx, cur.x, cur.y, { press: pulse(t, 3.85, 0.36) })
    ctx.restore()
  }
}

SCENES.installTray = (ctx, t) => {
  desktopBg(ctx)
  // background Notepad with live results
  const nw = windowFrame(ctx, 138, 112, 760, 392, { title: 'Untitled - Notepad', icon: 'N', iconColor: '#2d7ff9' })
  const line = 'Teh quick brown fox jump over the lazy dog.'
  rich(ctx, {
    x: 190,
    y: 258,
    lines: [line],
    size: 26,
    weight: 500,
    spans: [
      { ...wordSpan(line, 'Teh'), line: 0, color: C.spelling, progress: 1 },
      { ...wordSpan(line, 'jump'), line: 0, color: C.grammar, progress: 1 },
    ],
  })
  drawPill(ctx, nw.x + nw.w - 58, nw.y + nw.titleH + 70, 2, { color: C.spelling })

  const ring = t > 0.45 && t < 1.15 ? (t - 0.45) / 0.7 : 0
  const tb = drawTaskbar(ctx, { trayPulse: ring })
  const opened = t >= 1.35
  const items = [
    { kind: 'open', label: 'Open Pencraft', hover: !opened && t > 1.0 },
    { kind: 'pause', label: 'Pause live checking' },
    { kind: 'pause', label: 'Pause for Notepad', app: { letter: 'N', color: '#2d7ff9' } },
    { separator: true },
    { kind: 'quit', label: 'Quit Pencraft' },
  ]
  const panelA = fade(t, 0.25, 0.55) * inv(t, 1.25, 1.5)
  const px = W - 16 - 310
  const py = H - 52 - 12 - 270 + (1 - fade(t, 0.25, 0.55)) * 10
  const pr = drawTrayPanel(ctx, px, py, 310, { items, alpha: panelA, status: 'Live checking on', statusKind: 'on' })
  const openRow = { x: px + 150, y: py + pr.rowCenter(0) }

  // tour modal
  const ta = SLIDE(t, 1.55, 0.5)
  const tx = 340
  const ty = 148 + (1 - ta) * 16
  const tw = 600
  const th = 378
  const step = t >= 4.05 ? 1 : 0
  const steps = [
    {
      title: 'Pencraft checks as you type',
      sub: 'Built-in spelling and grammar work in every app, offline.',
      bullets: ['Red and amber underlines mark fixes under your words', 'Hover a fix to see the card, then click Accept', 'Optional AI lives in the AI tab'],
    },
    {
      title: 'Review fixes without losing focus',
      sub: 'The pill shows how many fixes are waiting.',
      bullets: ['Click the pill to open the review panel', 'Pause from the tray whenever you want', 'Your clipboard is never touched'],
    },
  ]
  ctx.save()
  ctx.globalAlpha *= ta
  shadowed(ctx, 44, 18, 'rgba(17,20,19,0.26)', () => fillRR(ctx, tx, ty, tw, th, 18, '#ffffff'))
  strokeRR(ctx, tx + 0.5, ty + 0.5, tw - 1, th - 1, 18, 'rgba(17,20,19,0.12)', 1)
  chip(ctx, tx + 32, ty + 28, 'FIRST-RUN TOUR', { size: 11, weight: 800, h: 24, padX: 10 })
  txt(ctx, `Step ${step + 1} of 4`, tx + tw - 32, ty + 45, { size: 12, weight: 650, color: C.faint, align: 'right' })
  txt(ctx, steps[step].title, tx + 32, ty + 102, { size: 26, weight: 800, color: C.ink })
  txt(ctx, steps[step].sub, tx + 32, ty + 130, { size: 13.5, weight: 550, color: C.muted })
  steps[step].bullets.forEach((b, i) => {
    bulletRow(ctx, tx + 32, ty + 178 + i * 38, b, { size: 14, textColor: C.ink })
  })
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath()
    ctx.arc(tx + 44 + i * 18, ty + th - 42, i === step ? 5 : 4, 0, Math.PI * 2)
    ctx.fillStyle = i === step ? C.accent : 'rgba(17,20,19,0.16)'
    ctx.fill()
  }
  const next = { x: tx + tw - 32 - 108, y: ty + th - 64, w: 108, h: 42 }
  drawBtn(ctx, next.x, next.y, next.w, next.h, step === 0 ? 'Next' : 'Done', { hover: t > 3.5 && t < 3.9, press: t >= 3.9 && t < 4.08, r: 10, size: 13.5 })
  txt(ctx, 'Skip tour', tx + tw - 32 - 108 - 88, next.y + 27, { size: 12.5, weight: 650, color: C.faint })
  ctx.restore()
  const nextCenter = { x: next.x + next.w / 2, y: next.y + next.h / 2 }
  let cur
  if (t < 1.6) cur = moveCur(t, 0.35, 0.95, { x: 900, y: 600 }, openRow, -8)
  else cur = moveCur(t, 2.55, 3.3, openRow, nextCenter, 14)
  if (t >= 0.35) drawCursor(ctx, cur.x, cur.y, { press: Math.max(pulse(t, 1.15, 0.34), pulse(t, 3.9, 0.36)) })
}

/* ------------------------------ languages and AI ------------------------------ */

function drawToggle(ctx, x, y, w, h, p) {
  const on = clamp01(p)
  fillRR(ctx, x, y, w, h, h / 2, on > 0.5 ? C.accent : '#cfd4cf')
  const r = h / 2 - 3
  const cx = lerp(x + h / 2, x + w - h / 2, ease(on))
  shadowed(ctx, 4, 1, 'rgba(17,20,19,0.28)', () => {
    ctx.beginPath()
    ctx.arc(cx, y + h / 2, r, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
  })
}

SCENES.langDetect = (ctx, t) => {
  const win = windowFrame(ctx, 170, 100, 940, 470, { title: 'Untitled - Notepad', icon: 'N', iconColor: '#2d7ff9' })
  const fx = 210
  const fw = 780
  const fh = 150
  const faY = win.contentY + 26
  const fbY = faY + fh + 18
  const activeB = t >= 2.5
  const drawField = (y, active, label) => {
    fillRR(ctx, fx, y, fw, fh, 12, '#fbfcfa')
    strokeRR(ctx, fx + 1, y + 1, fw - 2, fh - 2, 12, active ? 'rgba(23,105,79,0.55)' : 'rgba(17,20,19,0.10)', active ? 1.6 : 1)
    if (active) fillRR(ctx, fx, y + 24, 3, fh - 48, 2, C.accent)
    chipRight(ctx, fx + fw - 16, y + 14, label, { size: 10.5, weight: 700, h: 22, padX: 9, bg: active ? C.accentSoft : '#f0f2ee', color: active ? C.accent : C.muted })
  }
  // English field
  drawField(faY, !activeB, 'English · detected')
  const lineA = 'Teh quick brown fox jump over the lazy dog.'
  const typedA = Math.floor(clamp01((t - 0.35) / 1.45) * lineA.length)
  rich(ctx, {
    x: fx + 26,
    y: faY + 92,
    lines: [lineA],
    size: 25,
    weight: 500,
    typed: activeB ? Infinity : typedA,
    caret: !activeB,
    t,
    spans: [
      { ...wordSpan(lineA, 'Teh'), line: 0, color: C.spelling, progress: ease(seg(t, 2.0, 2.3)), alpha: activeB ? 0.35 : 1 },
      { ...wordSpan(lineA, 'jump'), line: 0, color: C.grammar, progress: ease(seg(t, 2.1, 2.4)), alpha: activeB ? 0.35 : 1 },
    ],
  })
  const pa = t >= 2.0 ? 1 - fade(t, 2.45, 2.62) : 0
  if (pa > 0.01) drawPill(ctx, 1032, faY + 84, 2, { alpha: pa, scale: pop(t, 2.0).scale, color: C.spelling })
  // French field
  drawField(fbY, activeB, 'French · detected')
  const linesB = ["Je suis aller au magasin hier et j'ai acheter des pommes.", "C'est tres bon."]
  const totalB = linesB.join('').length
  const typedB = Math.floor(clamp01((t - 2.55) / 2.25) * totalB)
  rich(ctx, {
    x: fx + 26,
    y: fbY + 90,
    lines: linesB,
    size: 22,
    weight: 500,
    lineHeight: 34,
    typed: activeB ? typedB : 0,
    caret: activeB,
    t,
    spans: [
      { ...wordSpan(linesB[0], 'aller'), line: 0, color: C.grammar, progress: ease(seg(t, 4.8, 5.05)) },
      { ...wordSpan(linesB[0], 'acheter'), line: 0, color: C.grammar, progress: ease(seg(t, 4.9, 5.15)) },
      { ...wordSpan(linesB[1], 'tres'), line: 1, color: C.spelling, progress: ease(seg(t, 5.0, 5.25)) },
    ],
  })
  if (t >= 4.85) drawPill(ctx, 1032, fbY + 84, 3, { alpha: 1, scale: pop(t, 4.85).scale, color: C.spelling })
  txt(ctx, 'Language is detected from the text you type. Change it in Languages.', win.x + 40, win.y + win.h - 18, { size: 11.5, weight: 550, color: C.faint })
  txt(ctx, 'UTF-8', win.x + win.w - 70, win.y + win.h - 18, { size: 11.5, weight: 550, color: C.faint })
}

SCENES.langPacks = (ctx, t) => {
  dashboard(ctx, 'Languages', 'Languages', '45 languages. Six are included; the rest download in one click.')
  const langs = [
    { name: 'English (US)', sub: 'Included · grammar + spelling', toggle: true },
    { name: 'English (UK)', sub: 'Included · grammar + spelling', toggle: true },
    { name: 'Spanish', sub: 'Included · spelling + rules', toggle: true },
    { name: 'French', sub: 'Included · spelling + rules', toggle: true },
    { name: 'German', sub: 'Included · spelling + rules', toggle: true },
    { name: 'Portuguese', sub: 'Included · spelling + rules', toggle: true },
    { name: 'Italian', sub: 'Download · 1.2 MB', dl: true },
    { name: 'Dutch', sub: 'Download · 0.9 MB', dl: true },
    { name: 'Russian', sub: 'Download · 2.4 MB', dl: true },
  ]
  const x0 = 338
  const y0 = 228
  const cw = 254
  const ch = 92
  const dlClicked = 1.45
  const p = clamp01((t - 1.52) / 1.25)
  const installed = p >= 1
  langs.forEach((l, i) => {
    const col = i % 3
    const row = Math.floor(i / 3)
    const cx = x0 + col * (cw + 16)
    const cy = y0 + row * (ch + 14)
    panel(ctx, cx, cy, cw, ch, 12)
    txt(ctx, l.name, cx + 16, cy + 30, { size: 14.5, weight: 800, color: C.ink })
    let sub = l.sub
    if (l.toggle) {
      drawToggle(ctx, cx + cw - 56, cy + 14, 40, 22, 1)
    } else if (l.dl) {
      if (i === 6 && (t >= 1.52)) {
        if (!installed) {
          sub = `Downloading... ${Math.round(p * 100)}%`
          fillRR(ctx, cx + 16, cy + 72, cw - 32, 6, 3, '#e6e9e4')
          fillRR(ctx, cx + 16, cy + 72, Math.max(6, (cw - 32) * p), 6, 3, C.accent)
        } else {
          sub = 'Downloaded · spelling + rules'
          chip(ctx, cx + cw - 16 - 86, cy + 46, 'Installed', { w: 86, h: 26, size: 10.5, weight: 800, bg: C.accentSoft, color: C.accent, icon: '' })
        }
      } else {
        drawBtn(ctx, cx + cw - 16 - 84, cy + 46, 84, 28, 'Download', {
          variant: 'outline',
          hover: i === 6 && t > 1.0 && t < dlClicked,
          press: i === 6 && t >= dlClicked && t < dlClicked + 0.18,
          r: 8,
          size: 11.5,
        })
      }
    }
    txt(ctx, sub, cx + 16, cy + 68, { size: 11, weight: 550, color: i === 6 && installed ? C.accent : C.muted })
  })
  txt(ctx, 'Language packs are stored on this PC. Remove one at any time.', 338, 560, { size: 11.5, weight: 550, color: C.faint })
  const btnCenter = { x: 338 + cw - 16 - 42, y: y0 + 2 * (ch + 14) + 60 }
  const cur = t < 2.9 ? moveCur(t, 0.45, 1.05, { x: 700, y: 575 }, btnCenter, -8) : moveCur(t, 2.9, 3.4, btnCenter, { x: 610, y: 570 }, 10)
  if (t >= 0.45) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, dlClicked, 0.34) })
}

SCENES.aiLight = (ctx, t) => {
  dashboard(ctx, 'AI', 'AI', 'AI is optional. Pencraft works without it.')
  const lx = 338
  const ly = 228
  const lw = 380
  const lh = 318
  panel(ctx, lx, ly, lw, lh)
  txt(ctx, 'Light AI', lx + 22, ly + 40, { size: 23, weight: 800, color: C.ink })
  chip(ctx, lx + 22, ly + 52, 'Recommended', { size: 11, weight: 800, h: 22, padX: 9, bg: C.lime, color: '#1f3a12' })
  ;['Runs on your CPU, no graphics card', 'About 1 GB download, once', 'Checks grammar, clarity, and tone offline'].forEach((b, i) => {
    ctx.beginPath()
    ctx.arc(lx + 28, ly + 102 + i * 22 - 4, 2.6, 0, Math.PI * 2)
    ctx.fillStyle = C.faint
    ctx.fill()
    txt(ctx, b, lx + 38, ly + 102 + i * 22, { size: 12.5, weight: 550, color: C.muted })
  })
  const dlStart = 1.05
  const p = clamp01((t - dlStart) / 2.55)
  const done = p >= 1
  const statusText = p <= 0 ? 'Free download, about 1 GB' : !done ? (p < 0.32 ? 'Downloading runtime...' : `Downloading model... ${Math.round(p * 100)}%`) : 'Installed · ready on this CPU'
  txt(ctx, statusText, lx + 22, ly + 202, { size: 11.5, weight: done ? 700 : 550, color: done ? C.accent : C.muted })
  fillRR(ctx, lx + 22, ly + 214, lw - 44, 9, 4.5, '#e6e9e4')
  if (p > 0) fillRR(ctx, lx + 22, ly + 214, Math.max(9, (lw - 44) * p), 9, 4.5, done ? C.lime : C.accent)
  const dlBtn = { x: lx + 22, y: ly + 246, w: 192, h: 42 }
  const dlCenter = { x: dlBtn.x + dlBtn.w / 2, y: dlBtn.y + dlBtn.h / 2 }
  if (p <= 0) {
    drawBtn(ctx, dlBtn.x, dlBtn.y, dlBtn.w, dlBtn.h, 'Download Light AI', { icon: 'download', hover: t > 0.55 && t < dlStart, press: t >= dlStart && t < dlStart + 0.2, r: 10 })
  } else if (!done) {
    drawBtn(ctx, dlBtn.x, dlBtn.y, dlBtn.w, dlBtn.h, 'Downloading...', { variant: 'soft', disabled: true, r: 10 })
  } else {
    drawBtn(ctx, dlBtn.x, dlBtn.y, dlBtn.w, dlBtn.h, 'Installed', { variant: 'soft', icon: 'check', r: 10, disabledBg: C.accentSoft, color: C.accent, disabled: true })
  }
  // Offline card
  const ox = 734
  const oy = 228
  const ow = 398
  const oh = 318
  panel(ctx, ox, oy, ow, oh)
  txt(ctx, 'Offline mode', ox + 22, oy + 40, { size: 21, weight: 800, color: C.ink })
  drawToggle(ctx, ox + ow - 22 - 52, oy + 22, 52, 28, 0)
  txt(ctx, 'Turn on to stop all AI checks.', ox + 22, oy + 78, { size: 13, weight: 550, color: C.muted })
  txt(ctx, 'Your text never leaves this PC.', ox + 22, oy + 99, { size: 13, weight: 550, color: C.muted })
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(ox + 22, oy + 120, ow - 44, 1)
  ;['Built-in spelling and grammar stay on', 'Light AI and connectors pause', 'Settings are saved on this PC'].forEach((b, i) => {
    bulletRow(ctx, ox + 22, oy + 158 + i * 36, b, { size: 13.5, textColor: C.ink })
  })
  txt(ctx, 'Your choice. Change it at any time.', ox + 22, oy + 288, { size: 11.5, weight: 550, color: C.faint })
  const cur = t < 3.9 ? moveCur(t, 0.3, 0.85, { x: 780, y: 552 }, dlCenter, -10) : moveCur(t, 3.9, 4.5, dlCenter, { x: 660, y: 552 }, 10)
  if (t >= 0.3) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, dlStart, 0.36) })
}

SCENES.aiScan = (ctx, t) => {
  dashboard(ctx, 'AI', 'AI', 'Use AI you already have, or download Light AI.')
  const cx = 338
  const cy = 228
  const cw = 794
  const ch = 318
  panel(ctx, cx, cy, cw, ch)
  txt(ctx, 'Found on this PC', cx + 24, cy + 36, { size: 18, weight: 800, color: C.ink })
  chipRight(ctx, cx + cw - 24, cy + 18, 'Scan complete', { size: 11, weight: 800, h: 26, padX: 10 })
  txt(ctx, 'Scanned just now', cx + cw - 24, cy + 62, { size: 11, weight: 550, color: C.faint, align: 'right' })
  const rows = [
    { icon: 'O', color: '#2b2f2c', name: 'Ollama', sub: 'Local server · 127.0.0.1:11434' },
    { icon: 'Gp', color: '#10a37f', name: 'OpenAI GPT', sub: 'Key found · OPENAI_API_KEY' },
    { icon: 'Cl', color: '#d97757', name: 'Anthropic Claude', sub: 'Key found · ANTHROPIC_API_KEY' },
    { icon: 'Ge', color: '#4285f4', name: 'Google Gemini', sub: 'Key found · GEMINI_API_KEY' },
    { icon: 'x', color: '#111413', name: 'xAI Grok', sub: 'Key found · XAI_API_KEY' },
    { icon: 'Gq', color: '#f55036', name: 'Groq', sub: 'Key found · GROQ_API_KEY' },
  ]
  const rowX = cx + 12
  const rowW = cw - 24
  const rowsY = 300
  const step = 39
  const connected = t >= 2.2
  rows.forEach((r, i) => {
    const y = rowsY + i * step
    const a = fade(t, 0.35 + i * 0.07, 0.7 + i * 0.07)
    const sel = i === 2 && connected
    ctx.save()
    ctx.globalAlpha *= a
    fillRR(ctx, rowX, y, rowW, 34, 9, sel ? C.accentSoft : '#fafbf9')
    strokeRR(ctx, rowX + 0.5, y + 0.5, rowW - 1, 33, 9, sel ? 'rgba(23,105,79,0.35)' : 'rgba(17,20,19,0.07)', 1)
    appIcon(ctx, rowX + 8, y + 5, 24, r.color, r.icon)
    txt(ctx, r.name, rowX + 40, y + 15, { size: 12.5, weight: 700, color: C.ink })
    txt(ctx, r.sub, rowX + 40, y + 28, { size: 9.5, weight: 550, color: C.faint })
    if (i === 2 && connected) {
      chip(ctx, rowX + rowW - 10 - 90, y + 4, 'Connected', { w: 90, h: 26, size: 10.5, weight: 800, bg: C.accent, color: '#ffffff' })
    } else {
      drawBtn(ctx, rowX + rowW - 10 - 62, y + 4, 62, 26, 'Use', {
        variant: 'outline',
        hover: i === 2 && t > 1.75 && t < 2.15,
        press: i === 2 && t >= 2.15 && t < 2.34,
        r: 8,
        size: 11,
      })
    }
    ctx.restore()
  })
  const useCenter = { x: rowX + rowW - 10 - 31, y: rowsY + 2 * step + 17 }
  const cur = t < 3.1 ? moveCur(t, 0.9, 1.8, { x: 920, y: 562 }, useCenter, -8) : moveCur(t, 3.1, 3.7, useCenter, { x: 900, y: 566 }, 8)
  if (t >= 0.9) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, 2.15, 0.34) })
}

SCENES.offlineMode = (ctx, t) => {
  dashboard(ctx, 'AI', 'AI', 'Turn AI off and keep every word on this PC.')
  const cx = 370
  const cy = 224
  const cw = 730
  const ch = 312
  panel(ctx, cx, cy, cw, ch)
  const on = t >= 0.8
  const p = ease(seg(t, 0.8, 1.05))
  txt(ctx, 'Offline mode', cx + 28, cy + 50, { size: 24, weight: 800, color: C.ink })
  txt(ctx, 'No AI requests. No connectors. Built-in spelling', cx + 28, cy + 80, { size: 13, weight: 550, color: C.muted })
  txt(ctx, 'and grammar keep working.', cx + 28, cy + 100, { size: 13, weight: 550, color: C.muted })
  drawToggle(ctx, cx + cw - 28 - 76, cy + 30, 76, 38, p)
  const rows = [
    { label: 'Light AI', sub: 'Downloaded · about 1 GB', chipOn: 'Paused', chipOff: 'Installed' },
    { label: 'Connectors', sub: 'OpenAI, Claude, Gemini, Ollama', chipOn: 'Off', chipOff: '2 connected' },
    { label: 'Built-in checks', sub: 'English, French, Spanish, and more', chipOn: 'On', chipOff: 'On', always: true },
  ]
  rows.forEach((r, i) => {
    const y = cy + 126 + i * 48
    fillRR(ctx, cx + 28, y, cw - 56, 42, 10, '#fafbf9')
    strokeRR(ctx, cx + 28.5, y + 0.5, cw - 57, 41, 10, 'rgba(17,20,19,0.07)', 1)
    txt(ctx, r.label, cx + 48, y + 19, { size: 13, weight: 700, color: C.ink })
    txt(ctx, r.sub, cx + 48, y + 33, { size: 9.5, weight: 550, color: C.faint })
    let label = r.chipOff
    let bg = C.accentSoft
    let fg = C.accent
    if (!r.always && on) {
      label = r.chipOn
      bg = '#f0f2ee'
      fg = C.muted
    }
    chip(ctx, cx + cw - 28 - 14 - Math.max(58, txW(ctx, label, { size: 10.5, weight: 800 }) + 18), y + 8, label, { size: 10.5, weight: 800, h: 26, padX: 9, bg, color: fg })
  })
  const sa = fade(t, 1.05, 1.4)
  ctx.save()
  ctx.globalAlpha *= sa
  iconShield(ctx, cx + 44, cy + 282, 20, C.accent)
  txt(ctx, 'No text leaves this PC', cx + 64, cy + 287, { size: 12.5, weight: 700, color: C.accent, baseline: 'middle' })
  ctx.restore()
  const toggleCenter = { x: cx + cw - 28 - 38, y: cy + 49 }
  const cur = t < 1.4 ? moveCur(t, 0.2, 0.55, { x: 880, y: 560 }, toggleCenter, -6) : moveCur(t, 1.4, 1.9, toggleCenter, { x: 860, y: 552 }, 8)
  if (t >= 0.2) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, 0.8, 0.34) })
}

/* ------------------------------ use in any app ------------------------------ */

SCENES.appsLive = (ctx, t) => {
  chip(ctx, 70, 112, 'WINDOWS APPS', { size: 11.5, weight: 800, h: 26, padX: 11 })
  txt(ctx, 'Works where you write.', 70, 174, { size: 40, weight: 800, color: C.ink })
  txt(ctx, 'No copy, no paste. Pencraft reads the field you are typing in.', 70, 204, { size: 15, weight: 550, color: C.muted })
  let cxp = 70
  ;['Notepad', 'Word', 'Outlook', 'Teams', 'Slack'].forEach((name) => {
    cxp += chip(ctx, cxp, 222, name, { size: 11.5, weight: 700, h: 28, padX: 12, bg: '#ffffff', color: C.ink, border: 'rgba(17,20,19,0.14)' }) + 8
  })
  const cards = [
    { icon: 'N', color: '#2d7ff9', title: 'Untitled - Notepad', lines: ['The quarterly report is', 'redy for your review.'], spans: [{ line: 1, word: 'redy', color: C.spelling }], count: 1 },
    { icon: 'W', color: '#185abd', title: 'Proposal.docx - Word', lines: ['The new plan make our', 'costs lower this year.'], spans: [{ line: 0, word: 'make', color: C.grammar }], count: 1 },
    { icon: 'T', color: '#5b5fc7', title: 'Launch updates - Teams', lines: ['We recieve the files', 'tomorow morning.'], spans: [{ line: 0, word: 'recieve', color: C.spelling }, { line: 1, word: 'tomorow', color: C.spelling }], count: 2 },
  ]
  cards.forEach((c, i) => {
    const p = SLIDE(t, 0.12 + i * 0.16, 0.5)
    const x = 70 + i * 392
    const y = 286 + (1 - p) * 18
    const w = 356
    const h = 288
    ctx.save()
    ctx.globalAlpha *= p
    windowFrame(ctx, x, y, w, h, { title: c.title, icon: c.icon, iconColor: c.color, titleH: 40, controls: false, radius: 14 })
    const pU = ease(seg(t, 0.72 + i * 0.42, 1.12 + i * 0.42))
    const spans = c.spans.map((sp) => ({ ...wordSpan(c.lines[sp.line], sp.word), line: sp.line, color: sp.color, progress: pU }))
    rich(ctx, { x: x + 24, y: y + 40 + 62, lines: c.lines, size: 22, weight: 500, lineHeight: 36, spans })
    const pp = pop(t, 0.92 + i * 0.42)
    drawPill(ctx, x + w - 42, y + 40 + 48, c.count, { alpha: pp.alpha, scale: pp.scale, color: c.spans.some((s) => s.color === C.spelling) ? C.spelling : C.grammar })
    txt(ctx, 'Pencraft live', x + 24, y + h - 22, { size: 10.5, weight: 700, color: C.faint })
    ctx.beginPath()
    ctx.arc(x + w - 78, y + h - 26, 3.5, 0, Math.PI * 2)
    ctx.fillStyle = C.accent
    ctx.fill()
    txt(ctx, 'checking', x + w - 70, y + h - 22, { size: 10.5, weight: 600, color: C.faint })
    ctx.restore()
  })
}

SCENES.wordDemo = (ctx, t) => {
  const win = windowFrame(ctx, 150, 92, 980, 500, { title: 'Proposal.docx - Word', icon: 'W', iconColor: '#185abd' })
  const tabsY = win.contentY
  ctx.save()
  rrPath(ctx, win.x, win.contentY, win.w, win.h, 16)
  ctx.clip()
  ctx.fillStyle = '#fafbf9'
  ctx.fillRect(win.x, tabsY, win.w, 40)
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(win.x, tabsY + 39, win.w, 1)
  ctx.restore()
  let tabX = win.x + 22
  ;['File', 'Home', 'Insert', 'Review', 'View'].forEach((name, i) => {
    txt(ctx, name, tabX, tabsY + 25, { size: 12, weight: i === 1 ? 800 : 600, color: i === 1 ? C.word : C.muted })
    if (i === 1) fillRR(ctx, tabX, tabsY + 36, txW(ctx, name, { size: 12, weight: 800 }), 2.5, 1.2, C.word)
    tabX += txW(ctx, name, { size: 12, weight: 700 }) + 24
  })
  const pageX = 270
  const pageY = 190
  const pageW = 740
  const pageH = 356
  shadowed(ctx, 16, 6, 'rgba(17,20,19,0.10)', () => fillRR(ctx, pageX, pageY, pageW, pageH, 6, '#ffffff'))
  strokeRR(ctx, pageX + 0.5, pageY + 0.5, pageW - 1, pageH - 1, 6, 'rgba(17,20,19,0.08)', 1)
  const accepted = t >= 3.2
  const origLines = ['Hi Maya,', 'Thanks for the launch plan. We recieve the final', 'assets tomorow, and its going to be a big week.']
  const fixedLines = ['Hi Maya,', 'Thanks for the launch plan. We receive the final', 'assets tomorow, and its going to be a big week.']
  const lines = accepted ? fixedLines : origLines
  const textX = pageX + 48
  const bodyTop = pageY + 64
  const size = 25
  const lineHeight = 38
  const spans = [
    { ...wordSpan(lines[2], 'tomorow'), line: 2, color: C.spelling, progress: ease(seg(t, 0.75, 1.05)) },
    { ...wordSpan(lines[2], 'its'), line: 2, color: C.grammar, progress: ease(seg(t, 0.95, 1.25)) },
  ]
  if (!accepted) spans.unshift({ ...wordSpan(lines[1], 'recieve'), line: 1, color: C.spelling, progress: ease(seg(t, 0.55, 0.85)) })
  ctx.save()
  ctx.globalAlpha *= fade(t, 0.08, 0.32)
  rich(ctx, { x: textX, y: bodyTop, lines, size, weight: 500, lineHeight, spans })
  ctx.restore()
  // pill
  const pillPop = accepted ? 1 + 0.24 * (1 - ease(seg(t, 3.2, 3.46))) : 1
  const pa = t >= 0.95 ? 1 : 0
  drawPill(ctx, win.x + win.w - 58, win.y + win.titleH + 70, accepted ? 2 : 3, { alpha: pa, scale: pillPop, color: C.spelling })
  // hover target on "recieve"
  const sb = spanBox(ctx, origLines[1], 'recieve', textX, bodyTop + lineHeight, { size, weight: 500 })
  const recievePt = { x: sb.x0 + 5, y: bodyTop + lineHeight - 10 }
  const cardX = Math.min(Math.max(sb.mid - 186, pageX + 24), pageX + pageW - CARD_W - 24)
  const cardY = bodyTop + lineHeight + 30
  const hovered = t >= 2.0 && !accepted
  const cardA = fade(t, 2.0, 2.3) * inv(t, 3.2, 3.44)
  drawFixCard(ctx, cardX, cardY, {
    original: 'recieve',
    replacement: 'receive',
    category: 'Spelling',
    note: 'Spelling mistake.',
    hover: t >= 2.9 ? 'accept' : '',
    press: t >= 3.05 && t < 3.23 ? 'accept' : '',
    opacity: cardA,
    dy: (1 - fade(t, 2.0, 2.3)) * 10 + ease(seg(t, 3.2, 3.44)) * 10,
    scale: 0.97 + 0.03 * fade(t, 2.0, 2.3),
  })
  const acceptPt = cardPoint(cardX, cardY, 'accept')
  let cur
  if (t < 2.45) cur = moveCur(t, 1.4, 2.0, { x: 1000, y: 545 }, recievePt, -10)
  else cur = moveCur(t, 2.45, 2.95, recievePt, acceptPt, 10)
  if (t >= 1.4) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, 3.05, 0.34) })
  if (hovered) {
    // highlight under cursor is rendered via the underline emphasis; nothing else needed
  }
}

SCENES.browserExt = (ctx, t) => {
  const b = browserChrome(ctx, 120, 84, 1040, 520, { tab: 'Inbox (3) - Gmail', url: 'mail.google.com/mail/u/0/#inbox', urlW: 420, showExt: true, extGlow: t > 0.45 })
  ctx.save()
  rrPath(ctx, b.contentX, b.contentY, b.contentW, b.contentH, 14)
  ctx.clip()
  ctx.fillStyle = '#f1f3ee'
  ctx.fillRect(b.contentX, b.contentY, b.contentW, b.contentH)
  ;['Inbox', 'Starred', 'Sent', 'Drafts'].forEach((name, i) => {
    const yy = b.contentY + 48 + i * 40
    fillRR(ctx, b.contentX + 26, yy - 12, 10, 10, 3, i === 0 ? C.accent : 'rgba(17,20,19,0.16)')
    txt(ctx, name, b.contentX + 46, yy - 2, { size: 12.5, weight: i === 0 ? 700 : 550, color: i === 0 ? C.accent : C.muted })
  })
  // compose card
  const cx = 222
  const cy = 176
  const cw = 586
  const ch = 408
  shadowed(ctx, 20, 8, 'rgba(17,20,19,0.12)', () => fillRR(ctx, cx, cy, cw, ch, 12, '#ffffff'))
  strokeRR(ctx, cx + 0.5, cy + 0.5, cw - 1, ch - 1, 12, 'rgba(17,20,19,0.10)', 1)
  txt(ctx, 'New message', cx + 24, cy + 34, { size: 15, weight: 700, color: C.ink })
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(cx, cy + 50, cw, 1)
  txt(ctx, 'To', cx + 24, cy + 76, { size: 11.5, weight: 600, color: C.faint })
  chip(ctx, cx + 58, cy + 60, 'priya@example.com', { size: 11.5, weight: 600, h: 24, padX: 10, bg: '#f1f3ef', color: C.ink })
  txt(ctx, 'Subject', cx + 24, cy + 112, { size: 11.5, weight: 600, color: C.faint })
  txt(ctx, 'Budget sheet', cx + 82, cy + 112, { size: 12.5, weight: 650, color: C.ink })
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(cx, cy + 128, cw, 1)
  const accepted = t >= 6.7
  const origLines = ['Hi Priya,', 'Teh budget sheet is ready. Please review it', 'before Friday and share your notes.']
  const fixedLines = ['Hi Priya,', 'The budget sheet is ready. Please review it', 'before Friday and share your notes.']
  const lines = accepted ? fixedLines : origLines
  const totalLen = origLines.join('').length
  const typed = accepted ? Infinity : Math.floor(clamp01((t - 1.0) / 3.2) * totalLen)
  const textX = cx + 24
  const bodyTop = cy + 160
  const size = 20
  const lineHeight = 30
  const hovered = t >= 5.1 && !accepted
  const spans = []
  if (!accepted) {
    spans.push({ ...wordSpan(lines[1], 'Teh'), line: 1, color: C.spelling, progress: ease(seg(t, 4.35, 4.7)) })
    if (hovered) spans.push({ ...wordSpan(lines[1], 'Teh'), line: 1, color: C.spelling, kind: 'hl', progress: 1 })
  }
  rich(ctx, { x: textX, y: bodyTop, lines, size, weight: 500, lineHeight, typed, caret: !accepted, t, spans })
  // pill inside compose
  if (t >= 4.35) {
    if (!accepted) drawPill(ctx, cx + cw - 30, cy + 26, 1, { alpha: 1, scale: pop(t, 4.35).scale, color: C.spelling })
    else drawPill(ctx, cx + cw - 30, cy + 26, 0, { alpha: 1, scale: 1 + 0.26 * (1 - ease(seg(t, 6.7, 6.96))) })
  }
  // fix card
  const cardX = 740
  const cardY = 392
  const sb = spanBox(ctx, origLines[1], 'Teh', textX, bodyTop + lineHeight, { size, weight: 500 })
  const tehPt = { x: sb.x0 + 5, y: bodyTop + lineHeight - 9 }
  const hoverCard = hovered && t >= 5.12
  const cardA = fade(t, 5.12, 5.42) * inv(t, 6.7, 6.94)
  drawFixCard(ctx, cardX, cardY, {
    original: 'Teh',
    replacement: 'The',
    category: 'Spelling',
    note: 'Spelling mistake.',
    hover: t >= 6.3 && t < 6.7 ? 'accept' : '',
    press: t >= 6.55 && t < 6.73 ? 'accept' : '',
    opacity: cardA,
    dy: (1 - fade(t, 5.12, 5.42)) * 10 + ease(seg(t, 6.7, 6.94)) * 10,
    scale: 0.97 + 0.03 * fade(t, 5.12, 5.42),
  })
  if (tehPt && hoverCard && !accepted) {
    // subtle highlight under the hovered word
    const xs = layout(ctx, origLines[1], FONT(500, size))
    ctx.save()
    ctx.globalAlpha *= 0.16
    fillRR(ctx, textX + xs[0] - 4, bodyTop + lineHeight - size * 0.9, xs[3] - xs[0] + 8, size * 1.14, 5, C.spelling)
    ctx.restore()
  }
  const toastA = fade(t, 6.85, 7.15)
  if (toastA > 0.01) {
    ctx.save()
    ctx.globalAlpha *= toastA
    fillRR(ctx, cx + 24, cy + ch - 52, 318, 34, 17, C.accentSoft)
    iconCheck(ctx, cx + 42, cy + ch - 35, 11, C.accent, 2.4)
    txt(ctx, 'Fixed in page  ·  clipboard untouched', cx + 56, cy + ch - 34, { size: 11.5, weight: 700, color: C.accent, baseline: 'middle' })
    ctx.restore()
  }
  // extension popup
  const px = 830
  const py = 176
  const pw = 300
  const ph = 148
  const pa = SLIDE(t, 0.35, 0.35)
  ctx.save()
  ctx.globalAlpha *= pa
  const ppy = py - (1 - pa) * 10
  panel(ctx, px, ppy, pw, ph, 13)
  logoMark(ctx, px + 16, ppy + 12, 22)
  txt(ctx, 'Pencraft', px + 46, ppy + 28, { size: 14.5, weight: 800, color: C.ink })
  chipRight(ctx, px + pw - 14, ppy + 12, 'Connected', { size: 10.5, weight: 800, h: 22, padX: 8 })
  ctx.beginPath()
  ctx.arc(px + 20, ppy + 56, 3.4, 0, Math.PI * 2)
  ctx.fillStyle = C.accent
  ctx.fill()
  txt(ctx, 'Live checking on this page', px + 30, ppy + 60, { size: 12.5, weight: 700, color: C.ink })
  drawToggle(ctx, px + pw - 14 - 40, ppy + 42, 40, 22, 1)
  txt(ctx, 'Chrome extension · underlines, pill, fix card', px + 16, ppy + 92, { size: 11, weight: 550, color: C.muted })
  txt(ctx, 'Works in Chrome, Edge, Brave, Arc, Opera', px + 16, ppy + 112, { size: 10.5, weight: 550, color: C.faint })
  txt(ctx, 'Desktop overlay stays off in this tab', px + 16, ppy + 130, { size: 10.5, weight: 550, color: C.faint })
  ctx.restore()
  ctx.restore()
  // cursor
  const acceptPt = cardPoint(cardX, cardY, 'accept')
  let cur
  if (t < 5.6) cur = moveCur(t, 4.55, 5.1, { x: 1070, y: 566 }, tehPt, -10)
  else if (t < 7.2) cur = moveCur(t, 5.9, 6.35, tehPt, acceptPt, 10)
  else cur = moveCur(t, 7.2, 8.0, acceptPt, { x: 1050, y: 562 }, 10)
  if (t >= 4.55) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, 6.55, 0.34) })
}

SCENES.pauseTray = (ctx, t) => {
  desktopBg(ctx)
  const nw = windowFrame(ctx, 140, 108, 820, 420, { title: 'Untitled - Notepad', icon: 'N', iconColor: '#2d7ff9' })
  const line = 'Teh quick brown fox jump over the lazy dog.'
  const paused = t >= 1.0
  const fadeOut = inv(t, 1.0, 1.35)
  const spans = [
    { ...wordSpan(line, 'Teh'), line: 0, color: C.spelling, progress: 1, alpha: fadeOut },
    { ...wordSpan(line, 'jump'), line: 0, color: C.grammar, progress: 1, alpha: fadeOut },
  ]
  rich(ctx, { x: 196, y: 256, lines: [line], size: 28, weight: 500, spans })
  drawPill(ctx, nw.x + nw.w - 58, nw.y + nw.titleH + 74, 2, { color: C.spelling, alpha: fadeOut, scale: 0.86 + 0.14 * fadeOut })
  const tb = drawTaskbar(ctx, { trayPulse: pulse(t, 0.15, 0.6) })
  const items = [
    { kind: 'open', label: 'Open Pencraft' },
    { kind: 'pause', label: 'Pause live checking', hover: t > 2.55 },
    { kind: 'pause', label: 'Pause for Notepad', app: { letter: 'N', color: '#2d7ff9' }, checked: paused },
    { separator: true },
    { kind: 'quit', label: 'Quit Pencraft' },
  ]
  const px = W - 16 - 310
  const panelH = 58 + 6 + items.length * 40 + 54
  const py = H - 52 - 12 - panelH + (1 - fade(t, 0.15, 0.45)) * 10
  const pr = drawTrayPanel(ctx, px, py, 310, {
    items,
    alpha: fade(t, 0.15, 0.45),
    status: paused ? 'Paused for Notepad' : 'Live checking on',
    statusKind: paused ? 'paused' : 'on',
    footer: { label: 'Shortcut fallback', keys: ['Ctrl', 'Shift', 'Space'] },
  })
  const row2 = { x: px + 155, y: py + pr.rowCenter(2) }
  const row1 = { x: px + 155, y: py + pr.rowCenter(1) }
  let cur
  if (t < 1.7) cur = moveCur(t, 0.35, 0.85, { x: 880, y: 600 }, row2, -10)
  else cur = moveCur(t, 1.9, 2.5, row2, row1, 8)
  if (t >= 0.35) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, 1.0, 0.36) })
}

/* ------------------------------ use cases ------------------------------ */

function caseLeft(ctx, t, cfg) {
  chip(ctx, 72, 128, cfg.kicker, { size: 11.5, weight: 800, h: 26, padX: 11 })
  txt(ctx, cfg.title, 72, 198, { size: 36, weight: 800, color: C.ink })
  txt(ctx, cfg.italic, 72, 250, { size: 46, family: 'Instrument Serif', italic: true, weight: 500, color: C.accent })
  cfg.bullets.forEach((b, i) => {
    const a = fade(t, 0.25 + i * 0.16, 0.6 + i * 0.16)
    ctx.save()
    ctx.globalAlpha *= a
    bulletRow(ctx, 72, 322 + i * 44 + (1 - a) * 8, b, { size: 14, textColor: C.ink })
    ctx.restore()
  })
  if (cfg.note) {
    const a = fade(t, 0.6, 0.95)
    ctx.save()
    ctx.globalAlpha *= a
    chip(ctx, 72, 422, cfg.note, { size: 11.5, weight: 700, h: 28, padX: 11, bg: '#ffffff', color: C.muted, border: 'rgba(17,20,19,0.14)' })
    ctx.restore()
  }
}

SCENES.caseEmail = (ctx, t) => {
  caseLeft(ctx, t, { kicker: 'OUTLOOK & GMAIL', title: 'Send email without', italic: 'small slips.', bullets: ['Fix typos and verbs before you press Send.', 'Works in Outlook, Gmail, and web mail.'], note: 'Built-in checks + optional AI' })
  const win = windowFrame(ctx, 520, 92, 690, 518, { title: 'New message - Outlook', icon: 'O', iconColor: '#0f6cbd' })
  const cx = win.x
  const cy = win.contentY
  const cw = win.w
  txt(ctx, 'New message', cx + 28, cy + 32, { size: 15, weight: 700, color: C.ink })
  drawBtn(ctx, cx + cw - 142, cy + 13, 62, 28, 'Send', { r: 8, size: 12 })
  fillRR(ctx, cx + 28, cy + 52, cw - 56, 34, 8, '#fafbf9')
  strokeRR(ctx, cx + 28.5, cy + 52.5, cw - 57, 33, 8, 'rgba(17,20,19,0.08)', 1)
  txt(ctx, 'To', cx + 42, cy + 74, { size: 11.5, weight: 600, color: C.faint })
  txt(ctx, 'priya@example.com', cx + 76, cy + 74, { size: 12, weight: 650, color: C.ink })
  fillRR(ctx, cx + 28, cy + 94, cw - 56, 34, 8, '#fafbf9')
  strokeRR(ctx, cx + 28.5, cy + 94.5, cw - 57, 33, 8, 'rgba(17,20,19,0.08)', 1)
  txt(ctx, 'Subject', cx + 42, cy + 116, { size: 11.5, weight: 600, color: C.faint })
  txt(ctx, 'Draft for review', cx + 104, cy + 116, { size: 12, weight: 650, color: C.ink })
  const accepted = t >= 3.6
  const origLines = ['Hi Priya,', 'Teh draft is ready', 'for your review.', 'Meet tomorow at ten?']
  const fixedLines = ['Hi Priya,', 'The draft is ready', 'for your review.', 'Meet tomorow at ten?']
  const lines = accepted ? fixedLines : origLines
  const textX = cx + 32
  const bodyTop = cy + 162
  const size = 22
  const lineHeight = 32
  const totalLen = origLines.join('').length
  const typed = accepted ? Infinity : Math.floor(clamp01((t - 0.35) / 1.6) * totalLen)
  const hovered = t >= 2.6 && !accepted
  const spans = []
  if (!accepted) {
    spans.push({ ...wordSpan(lines[1], 'Teh'), line: 1, color: C.spelling, progress: ease(seg(t, 2.0, 2.3)) })
    if (hovered) spans.push({ ...wordSpan(lines[1], 'Teh'), line: 1, color: C.spelling, kind: 'hl', progress: 1 })
  }
  spans.push({ ...wordSpan(lines[3], 'tomorow'), line: 3, color: C.spelling, progress: ease(seg(t, 2.1, 2.4)) })
  rich(ctx, { x: textX, y: bodyTop, lines, size, weight: 500, lineHeight, typed, caret: !accepted, t, spans })
  if (t >= 2.0) {
    if (!accepted) drawPill(ctx, win.x + win.w - 42, cy + 30, 2, { alpha: 1, scale: pop(t, 2.0).scale, color: C.spelling })
    else drawPill(ctx, win.x + win.w - 42, cy + 30, 1, { alpha: 1, scale: 1 + 0.24 * (1 - ease(seg(t, 3.6, 3.86))), color: C.spelling })
  }
  const cardX = win.x + win.w - CARD_W - 18
  const cardY = cy + 68
  const cardA = fade(t, 2.6, 2.9) * inv(t, 3.6, 3.84)
  drawFixCard(ctx, cardX, cardY, {
    original: 'Teh',
    replacement: 'The',
    category: 'Spelling',
    note: 'Spelling mistake.',
    hover: t >= 3.35 && t < 3.6 ? 'accept' : '',
    press: t >= 3.45 && t < 3.63 ? 'accept' : '',
    opacity: cardA,
    dy: (1 - fade(t, 2.6, 2.9)) * 10 + ease(seg(t, 3.6, 3.84)) * 10,
    scale: 0.97 + 0.03 * fade(t, 2.6, 2.9),
  })
  const sb = spanBox(ctx, origLines[1], 'Teh', textX, bodyTop + lineHeight, { size, weight: 500 })
  const tehPt = { x: sb.x0 + 5, y: bodyTop + lineHeight - 9 }
  const acceptPt = cardPoint(cardX, cardY, 'accept')
  let cur
  if (t < 2.95) cur = moveCur(t, 2.05, 2.5, { x: 1040, y: 570 }, tehPt, -10)
  else cur = moveCur(t, 2.95, 3.35, tehPt, acceptPt, 10)
  if (t >= 2.05) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, 3.45, 0.34) })
}

SCENES.caseReport = (ctx, t) => {
  caseLeft(ctx, t, { kicker: 'WORD & DOCS', title: 'Reports that read', italic: 'clear and sure.', bullets: ['Accept a built-in fix or an AI suggestion.', 'Keep your voice: you choose every change.'], note: 'AI adds clarity, only if you turn it on' })
  const win = windowFrame(ctx, 520, 104, 690, 486, { title: 'Q4 Report.docx - Word', icon: 'W', iconColor: '#185abd' })
  const tabsY = win.contentY
  ctx.save()
  rrPath(ctx, win.x, win.contentY, win.w, win.h, 16)
  ctx.clip()
  ctx.fillStyle = '#fafbf9'
  ctx.fillRect(win.x, tabsY, win.w, 36)
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(win.x, tabsY + 35, win.w, 1)
  ctx.restore()
  let tabX = win.x + 22
  ;['File', 'Home', 'Insert', 'Review', 'View'].forEach((name, i) => {
    txt(ctx, name, tabX, tabsY + 23, { size: 11.5, weight: i === 1 ? 800 : 600, color: i === 1 ? C.word : C.muted })
    if (i === 1) fillRR(ctx, tabX, tabsY + 32, txW(ctx, name, { size: 11.5, weight: 800 }), 2.5, 1.2, C.word)
    tabX += txW(ctx, name, { size: 11.5, weight: 700 }) + 22
  })
  const pageX = win.x + 52
  const pageY = tabsY + 36 + 22
  const pageW = 586
  const pageH = 360
  shadowed(ctx, 14, 5, 'rgba(17,20,19,0.10)', () => fillRR(ctx, pageX, pageY, pageW, pageH, 6, '#ffffff'))
  strokeRR(ctx, pageX + 0.5, pageY + 0.5, pageW - 1, pageH - 1, 6, 'rgba(17,20,19,0.08)', 1)
  const accepted = t >= 3.25
  const origLines = ['The launch was very good and the', 'team is ready for the next step.']
  const fixedLines = ['The launch was strong and the', 'team is ready for the next step.']
  const lines = accepted ? fixedLines : origLines
  const textX = pageX + 38
  const bodyTop = pageY + 74
  const size = 23
  const lineHeight = 38
  const spans = []
  if (!accepted) spans.push({ ...wordSpan(lines[0], 'very good'), line: 0, color: C.clarity, progress: ease(seg(t, 0.55, 0.9)) })
  rich(ctx, { x: textX, y: bodyTop, lines, size, weight: 500, lineHeight, spans })
  if (t >= 0.75) {
    if (!accepted) drawPill(ctx, win.x + win.w - 42, win.contentY + 64, 1, { alpha: 1, scale: pop(t, 0.75).scale, color: C.clarity })
    else drawPill(ctx, win.x + win.w - 42, win.contentY + 64, 0, { alpha: 1, scale: 1 + 0.24 * (1 - ease(seg(t, 3.25, 3.5))) })
  }
  const cardX = win.x + win.w - CARD_W - 18
  const cardY = pageY + 128
  const cardA = fade(t, 1.6, 1.95) * inv(t, 3.25, 3.5)
  drawFixCard(ctx, cardX, cardY, {
    original: 'very good',
    replacement: 'strong',
    category: 'Clarity',
    source: 'AI',
    note: 'Suggested by Light AI. Clearer and more confident.',
    dict: false,
    hover: t >= 2.85 && t < 3.25 ? 'accept' : '',
    press: t >= 3.05 && t < 3.23 ? 'accept' : '',
    opacity: cardA,
    dy: (1 - fade(t, 1.6, 1.95)) * 10 + ease(seg(t, 3.25, 3.5)) * 10,
    scale: 0.97 + 0.03 * fade(t, 1.6, 1.95),
  })
  const sb = spanBox(ctx, origLines[0], 'very good', textX, bodyTop, { size, weight: 500 })
  const wordPt = { x: sb.x0 + 6, y: bodyTop - 9 }
  const acceptPt = cardPoint(cardX, cardY, 'accept')
  let cur
  if (t < 2.2) cur = moveCur(t, 1.0, 1.55, { x: 1040, y: 560 }, wordPt, -10)
  else cur = moveCur(t, 2.2, 2.8, wordPt, acceptPt, 10)
  if (t >= 1.0) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, 3.05, 0.34) })
}

SCENES.caseChat = (ctx, t) => {
  caseLeft(ctx, t, { kicker: 'TEAMS & SLACK', title: 'Fast chat,', italic: 'fewer typos.', bullets: ['Underlines in Teams, Slack, and chat fields.', 'The pill stays small and out of your way.'], note: 'No tab switching, no copy and paste' })
  const win = windowFrame(ctx, 520, 104, 690, 486, { title: 'Launch updates - Teams', icon: 'T', iconColor: '#5b5fc7' })
  const cy = win.contentY
  ctx.save()
  rrPath(ctx, win.x, win.contentY, win.w, win.h, 16)
  ctx.clip()
  ctx.fillStyle = '#f6f7f5'
  ctx.fillRect(win.x, cy, win.w, win.h)
  ctx.restore()
  txt(ctx, '# launch-updates', win.x + 26, cy + 34, { size: 16, weight: 800, color: C.ink })
  txt(ctx, '3 members', win.x + 172, cy + 34, { size: 11, weight: 550, color: C.faint })
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(win.x, cy + 52, win.w, 1)
  // message 1
  ctx.beginPath()
  ctx.arc(win.x + 36, cy + 94, 17, 0, Math.PI * 2)
  ctx.fillStyle = '#e8a33d'
  ctx.fill()
  txt(ctx, 'M', win.x + 36, cy + 99, { size: 14, weight: 800, color: '#ffffff', align: 'center' })
  txt(ctx, 'Maya Chen', win.x + 66, cy + 88, { size: 12.5, weight: 700, color: C.ink })
  txt(ctx, '9:38', win.x + 140, cy + 88, { size: 11, weight: 550, color: C.faint })
  panel(ctx, win.x + 64, cy + 98, 540, 46, 12)
  txt(ctx, 'Quick update: the build is ready to test.', win.x + 82, cy + 127, { size: 17.5, weight: 500, color: C.ink })
  // message 2
  ctx.beginPath()
  ctx.arc(win.x + 36, cy + 188, 17, 0, Math.PI * 2)
  ctx.fillStyle = C.accent
  ctx.fill()
  txt(ctx, 'Y', win.x + 36, cy + 193, { size: 14, weight: 800, color: '#ffffff', align: 'center' })
  txt(ctx, 'You', win.x + 66, cy + 182, { size: 12.5, weight: 700, color: C.ink })
  txt(ctx, '9:40', win.x + 98, cy + 182, { size: 11, weight: 550, color: C.faint })
  fillRR(ctx, win.x + 64, cy + 192, 420, 54, 12, C.accentSoft)
  strokeRR(ctx, win.x + 64.5, cy + 192.5, 419, 53, 12, 'rgba(23,105,79,0.25)', 1)
  const line2 = 'Teh demo starts in five minuts.'
  rich(ctx, {
    x: win.x + 82,
    y: cy + 225,
    lines: [line2],
    size: 18,
    weight: 500,
    spans: [
      { ...wordSpan(line2, 'Teh'), line: 0, color: C.spelling, progress: ease(seg(t, 0.7, 1.05)) },
      { ...wordSpan(line2, 'minuts'), line: 0, color: C.spelling, progress: ease(seg(t, 0.85, 1.2)) },
    ],
  })
  drawPill(ctx, win.x + win.w - 44, cy + 40, 2, { alpha: t >= 0.75 ? 1 : 0, scale: pop(t, 0.75).scale, color: C.spelling })
  txt(ctx, 'Pencraft checks every field you type in, including chat.', win.x + 26, cy + win.h - 22, { size: 11, weight: 550, color: C.faint })
}

SCENES.caseApplications = (ctx, t) => {
  caseLeft(ctx, t, { kicker: 'COVER LETTERS', title: 'Make the right', italic: 'first impression.', bullets: ['Catch errors a quick read misses.', 'Works in Docs, Word, and web forms.'], note: 'Cover letters, resumes, and forms' })
  const win = windowFrame(ctx, 520, 104, 690, 486, { title: 'Cover letter - Google Docs', icon: 'D', iconColor: '#1a73e8' })
  const tabsY = win.contentY
  ctx.save()
  rrPath(ctx, win.x, win.contentY, win.w, win.h, 16)
  ctx.clip()
  ctx.fillStyle = '#fafbf9'
  ctx.fillRect(win.x, tabsY, win.w, 34)
  ctx.fillStyle = 'rgba(17,20,19,0.08)'
  ctx.fillRect(win.x, tabsY + 33, win.w, 1)
  ctx.restore()
  let tabX = win.x + 22
  ;['File', 'Edit', 'View', 'Insert', 'Format', 'Tools'].forEach((name) => {
    txt(ctx, name, tabX, tabsY + 22, { size: 11.5, weight: 600, color: C.muted })
    tabX += txW(ctx, name, { size: 11.5, weight: 700 }) + 22
  })
  const pageX = win.x + 56
  const pageY = tabsY + 34 + 22
  const pageW = 580
  const pageH = 368
  shadowed(ctx, 14, 5, 'rgba(17,20,19,0.10)', () => fillRR(ctx, pageX, pageY, pageW, pageH, 6, '#ffffff'))
  strokeRR(ctx, pageX + 0.5, pageY + 0.5, pageW - 1, pageH - 1, 6, 'rgba(17,20,19,0.08)', 1)
  const lines = ['Dear Hiring Team,', 'I am very interesting in this role and', 'I beleive my skills fit your team.']
  const textX = pageX + 38
  const bodyTop = pageY + 72
  const size = 22
  const lineHeight = 36
  const totalLen = lines.join('').length
  const typed = Math.floor(clamp01((t - 0.3) / 2.0) * totalLen)
  rich(ctx, {
    x: textX,
    y: bodyTop,
    lines,
    size,
    weight: 500,
    lineHeight,
    typed,
    caret: true,
    t,
    spans: [
      { ...wordSpan(lines[1], 'interesting'), line: 1, color: C.grammar, progress: ease(seg(t, 2.45, 2.75)) },
      { ...wordSpan(lines[2], 'beleive'), line: 2, color: C.spelling, progress: ease(seg(t, 2.6, 2.9)) },
    ],
  })
  drawPill(ctx, win.x + win.w - 44, win.contentY + 108, 2, { alpha: t >= 2.5 ? 1 : 0, scale: pop(t, 2.5).scale, color: C.spelling })
  txt(ctx, 'Cover letter  ·  saved', win.x + 26, win.contentY + win.h - 22, { size: 11, weight: 550, color: C.faint })
  const pillPt = { x: win.x + win.w - 44, y: win.contentY + 108 }
  const cur = moveCur(t, 3.0, 3.7, { x: 1040, y: 566 }, { x: pillPt.x - 8, y: pillPt.y + 10 }, -10)
  if (t >= 3.0) drawCursor(ctx, cur.x, cur.y)
}

SCENES.caseForms = (ctx, t) => {
  caseLeft(ctx, t, { kicker: 'BROWSER EXTENSION', title: 'Even quick forms', italic: 'get a clean check.', bullets: ['Browser extension for comments and forms.', 'Same underlines, pill, and fix card.'], note: 'Chrome, Edge, Brave, Arc, Opera' })
  const b = browserChrome(ctx, 520, 104, 690, 490, { tab: 'Support - Contact us', url: 'support.example.com/contact', urlW: 430, showExt: true, extGlow: t > 0.45 })
  ctx.save()
  rrPath(ctx, b.contentX, b.contentY, b.contentW, b.contentH, 14)
  ctx.clip()
  ctx.fillStyle = '#f4f5f2'
  ctx.fillRect(b.contentX, b.contentY, b.contentW, b.contentH)
  const fx = b.contentX + 62
  const fy = b.contentY + 20
  const fw = 550
  const fh = 360
  panel(ctx, fx, fy, fw, fh, 12)
  txt(ctx, 'Contact support', fx + 28, fy + 40, { size: 18, weight: 800, color: C.ink })
  txt(ctx, 'Name', fx + 28, fy + 74, { size: 11.5, weight: 700, color: C.muted })
  fillRR(ctx, fx + 28, fy + 84, fw - 56, 36, 8, '#f7f8f5')
  strokeRR(ctx, fx + 28.5, fy + 84.5, fw - 57, 35, 8, 'rgba(17,20,19,0.10)', 1)
  txt(ctx, 'Sam Rivera', fx + 42, fy + 107, { size: 13, weight: 600, color: C.ink })
  txt(ctx, 'Comment', fx + 28, fy + 146, { size: 11.5, weight: 700, color: C.muted })
  fillRR(ctx, fx + 28, fy + 156, fw - 56, 128, 8, '#f7f8f5')
  strokeRR(ctx, fx + 28.5, fy + 156.5, fw - 57, 127, 8, 'rgba(17,20,19,0.10)', 1)
  const lines = ['The delivery was fast, but the box', 'was damage when it arrived.']
  rich(ctx, {
    x: fx + 42,
    y: fy + 188,
    lines,
    size: 18,
    weight: 500,
    lineHeight: 30,
    spans: [{ ...wordSpan(lines[1], 'damage'), line: 1, color: C.grammar, progress: ease(seg(t, 0.8, 1.15)) }],
  })
  drawBtn(ctx, fx + 28, fy + 306, 140, 36, 'Send message', { r: 9, size: 12.5 })
  drawPill(ctx, b.contentX + b.contentW - 44, b.contentY + 40, 1, { alpha: t >= 0.85 ? 1 : 0, scale: pop(t, 0.85).scale, color: C.grammar })
  const sb = spanBox(ctx, lines[1], 'damage', fx + 42, fy + 218, { size: 18, weight: 500 })
  const wordPt = { x: sb.x0 + 5, y: fy + 218 + 8 }
  const cur = moveCur(t, 1.4, 2.0, { x: 1040, y: 566 }, wordPt, -10)
  if (t >= 1.4) drawCursor(ctx, cur.x, cur.y)
  ctx.restore()
}

/* ------------------------------ uninstall ------------------------------ */

SCENES.uninstallQuit = (ctx, t) => {
  desktopBg(ctx)
  const nw = windowFrame(ctx, 140, 108, 820, 420, { title: 'Untitled - Notepad', icon: 'N', iconColor: '#2d7ff9' })
  const line = 'Teh quick brown fox jump over the lazy dog.'
  const stopped = t >= 1.35
  const fadeOut = inv(t, 1.35, 1.7)
  rich(ctx, {
    x: 196,
    y: 256,
    lines: [line],
    size: 28,
    weight: 500,
    spans: [
      { ...wordSpan(line, 'Teh'), line: 0, color: C.spelling, progress: 1, alpha: fadeOut },
      { ...wordSpan(line, 'jump'), line: 0, color: C.grammar, progress: 1, alpha: fadeOut },
    ],
  })
  drawPill(ctx, nw.x + nw.w - 58, nw.y + nw.titleH + 74, 2, { color: C.spelling, alpha: fadeOut, scale: 0.86 + 0.14 * fadeOut })
  drawTaskbar(ctx, {
    trayPulse: pulse(t, 0.12, 0.6),
    trayAlpha: stopped ? fadeOut : 1,
    pencraftAlpha: stopped ? fadeOut : 1,
    pencraft: true,
  })
  const items = [
    { kind: 'open', label: 'Open Pencraft' },
    { kind: 'pause', label: 'Pause live checking' },
    { kind: 'pause', label: 'Pause for Notepad', app: { letter: 'N', color: '#2d7ff9' } },
    { separator: true },
    { kind: 'quit', label: 'Quit Pencraft', hover: !stopped && t > 0.8 },
  ]
  const px = W - 16 - 310
  const py = H - 52 - 12 - 270 + (1 - fade(t, 0.15, 0.45)) * 10
  const pr = drawTrayPanel(ctx, px, py, 310, {
    items,
    alpha: fade(t, 0.15, 0.45) * inv(t, 1.35, 1.62),
    status: stopped ? 'Pencraft stopped' : 'Live checking on',
    statusKind: stopped ? 'off' : 'on',
  })
  const quitPt = { x: px + 155, y: py + pr.rowCenter(4) }
  const cur = moveCur(t, 0.35, 0.85, { x: 890, y: 600 }, quitPt, -10)
  if (t >= 0.35) drawCursor(ctx, cur.x, cur.y, { press: pulse(t, 1.2, 0.36) })
  const ta = fade(t, 1.65, 1.95)
  if (ta > 0.01) {
    const tw = 214
    const tx = 64
    const ty = 606 + (1 - ta) * 8
    ctx.save()
    ctx.globalAlpha *= ta
    shadowed(ctx, 16, 6, 'rgba(17,20,19,0.20)', () => fillRR(ctx, tx, ty, tw, 36, 18, '#ffffff'))
    strokeRR(ctx, tx + 0.5, ty + 0.5, tw - 1, 35, 18, 'rgba(17,20,19,0.12)', 1)
    ctx.beginPath()
    ctx.arc(tx + 22, ty + 18, 9, 0, Math.PI * 2)
    ctx.fillStyle = C.accentSoft
    ctx.fill()
    iconCheck(ctx, tx + 22, ty + 18, 9, C.accent, 2.2)
    txt(ctx, 'Pencraft stopped', tx + 38, ty + 19, { size: 12, weight: 700, color: C.ink, baseline: 'middle' })
    ctx.restore()
  }
}

SCENES.uninstallApps = (ctx, t) => {
  const win = windowFrame(ctx, 140, 82, 1000, 514, { title: 'Settings', icon: 'S', iconColor: '#0f6cbd' })
  const top = win.contentY
  ctx.save()
  rrPath(ctx, win.x, win.contentY, win.w, win.h, 16)
  ctx.clip()
  ctx.fillStyle = '#f3f5f2'
  ctx.fillRect(win.x, top, win.w, win.h)
  ctx.fillStyle = '#f7f8f6'
  ctx.fillRect(win.x, top, 214, win.h)
  ctx.fillStyle = 'rgba(17,20,19,0.07)'
  ctx.fillRect(win.x + 213, top, 1, win.h)
  ctx.restore()
  const navs = ['System', 'Bluetooth & devices', 'Network & internet', 'Personalization', 'Apps', 'Accounts', 'Time & language', 'Windows Update']
  navs.forEach((name, i) => {
    const y = top + 30 + i * 36
    const active = name === 'Apps'
    if (active) {
      fillRR(ctx, win.x + 10, y - 4, 194, 30, 8, C.accentSoft)
      fillRR(ctx, win.x + 10, y + 4, 3, 14, 2, C.accent)
    }
    txt(ctx, name, win.x + 26, y + 16, { size: 12.5, weight: active ? 800 : 600, color: active ? C.accent : C.muted })
  })
  const x0 = win.x + 244
  const mainW = 706
  txt(ctx, 'Installed apps', x0, top + 46, { size: 22, weight: 800, color: C.ink })
  fillRR(ctx, x0, top + 64, 420, 34, 9, '#ffffff')
  strokeRR(ctx, x0 + 0.5, top + 64.5, 419, 33, 9, 'rgba(17,20,19,0.12)', 1)
  iconSearch(ctx, x0 + 20, top + 81, 14, C.faint, 1.8)
  txt(ctx, 'Search apps', x0 + 36, top + 86, { size: 12, weight: 550, color: C.faint })

  const rowY = top + 118
  const rowH = 64
  const menuClick = 1.0
  const uninstallClick = 1.9
  const confirmAt = 2.05
  const yesClick = 3.05
  const removed = t >= 4.5
  const removing = t >= 3.2 && !removed
  const dialogA = fade(t, confirmAt, confirmAt + 0.22) * inv(t, 3.22, 3.42)
  const menuOpen = t >= menuClick && t < confirmAt

  if (!removed) {
    // Pencraft row
    panel(ctx, x0, rowY, mainW, rowH, 10)
    logoMark(ctx, x0 + 16, rowY + 15, 34)
    txt(ctx, 'Pencraft', x0 + 62, rowY + 28, { size: 15, weight: 800, color: C.ink })
    if (removing) {
      const p = clamp01((t - 3.2) / 1.25)
      txt(ctx, `Uninstalling Pencraft... ${Math.round(p * 100)}%`, x0 + 62, rowY + 47, { size: 11.5, weight: 650, color: C.muted })
      fillRR(ctx, x0 + 300, rowY + 40, 230, 7, 3.5, '#e6e9e4')
      fillRR(ctx, x0 + 300, rowY + 40, Math.max(7, 230 * p), 7, 3.5, C.accent)
    } else {
      txt(ctx, '1.1.0  ·  Desktop app  ·  Live checking', x0 + 62, rowY + 47, { size: 11.5, weight: 550, color: C.muted })
      const mb = { x: x0 + mainW - 14 - 36, y: rowY + 16, w: 36, h: 32 }
      fillRR(ctx, mb.x, mb.y, mb.w, mb.h, 8, t >= menuClick && t < menuClick + 0.18 ? 'rgba(17,20,19,0.10)' : t > 0.6 && t < menuClick ? 'rgba(17,20,19,0.06)' : 'transparent')
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath()
        ctx.arc(mb.x + 12 + i * 6, mb.y + 16, 1.8, 0, Math.PI * 2)
        ctx.fillStyle = C.muted
        ctx.fill()
      }
    }
  }
  // other rows
  const others = ['Microsoft Edge', 'Notepad', 'Photos']
  others.forEach((name, i) => {
    const y = (removed ? rowY + 56 : rowY + 78) + i * 58
    fillRR(ctx, x0, y, mainW, 50, 10, 'rgba(255,255,255,0.65)')
    strokeRR(ctx, x0 + 0.5, y + 0.5, mainW - 1, 49, 10, 'rgba(17,20,19,0.06)', 1)
    fillRR(ctx, x0 + 18, y + 15, 20, 20, 5, 'rgba(17,20,19,0.12)')
    txt(ctx, name, x0 + 62, y + 31, { size: 13, weight: 650, color: C.faint })
  })
  if (removed) {
    const ta = fade(t, 4.5, 4.78)
    ctx.save()
    ctx.globalAlpha *= ta
    fillRR(ctx, x0, rowY, 280, 38, 19, C.accentSoft)
    iconCheck(ctx, x0 + 22, rowY + 19, 11, C.accent, 2.4)
    txt(ctx, 'Pencraft was uninstalled', x0 + 38, rowY + 20, { size: 12, weight: 700, color: C.accent, baseline: 'middle' })
    ctx.restore()
  }
  // overflow menu
  if (menuOpen) {
    const mx = x0 + mainW - 14 - 150
    const my = rowY + 52
    const mw = 150
    const mh = 76
    const ma = fade(t, menuClick, menuClick + 0.18)
    ctx.save()
    ctx.globalAlpha *= ma
    shadowed(ctx, 20, 8, 'rgba(17,20,19,0.22)', () => fillRR(ctx, mx, my, mw, mh, 10, '#ffffff'))
    strokeRR(ctx, mx + 0.5, my + 0.5, mw - 1, mh - 1, 10, 'rgba(17,20,19,0.14)', 1)
    txt(ctx, 'Modify', mx + 16, my + 26, { size: 12.5, weight: 600, color: C.faint })
    if (t > 1.25 && t < uninstallClick) fillRR(ctx, mx + 5, my + 36, mw - 10, 32, 7, 'rgba(220,61,61,0.10)')
    txt(ctx, 'Uninstall', mx + 16, my + 57, { size: 12.5, weight: 700, color: C.danger })
    ctx.restore()
  }
  // confirm dialog
  const dx = win.x + (win.w - 420) / 2
  const dy = win.y + (win.h - 196) / 2
  if (dialogA > 0.01) {
    ctx.save()
    ctx.globalAlpha *= dialogA
    ctx.fillStyle = 'rgba(17,20,19,0.26)'
    ctx.fillRect(win.x, win.y, win.w, win.h)
    shadowed(ctx, 36, 14, 'rgba(17,20,19,0.30)', () => fillRR(ctx, dx, dy, 420, 196, 12, '#ffffff'))
    strokeRR(ctx, dx + 0.5, dy + 0.5, 419, 195, 12, 'rgba(17,20,19,0.14)', 1)
    txt(ctx, 'Uninstall Pencraft?', dx + 28, dy + 46, { size: 17.5, weight: 800, color: C.ink })
    txt(ctx, 'This removes Pencraft from this PC.', dx + 28, dy + 80, { size: 12.5, weight: 550, color: C.muted })
    txt(ctx, 'Your documents and files are not affected.', dx + 28, dy + 100, { size: 12.5, weight: 550, color: C.muted })
    drawBtn(ctx, dx + 420 - 28 - 84 - 10 - 100, dy + 196 - 28 - 36, 100, 36, 'Uninstall', { variant: 'danger', hover: t > 2.9 && t < yesClick, press: t >= yesClick && t < yesClick + 0.18, r: 8, size: 12.5 })
    drawBtn(ctx, dx + 420 - 28 - 84, dy + 196 - 28 - 36, 84, 36, 'Cancel', { variant: 'ghostBorder', r: 8, size: 12.5 })
    ctx.restore()
  }
  // cursor
  const menuBtn = { x: x0 + mainW - 14 - 18, y: rowY + 32 }
  const menuItem = { x: x0 + mainW - 14 - 75, y: rowY + 52 + 45 }
  const yesBtn = { x: dx + 420 - 28 - 84 - 10 - 50, y: dy + 196 - 28 - 18 }
  let cur
  if (t < 1.1) cur = moveCur(t, 0.3, 0.82, { x: 1010, y: 575 }, menuBtn, -8)
  else if (t < 2.0) cur = moveCur(t, 1.15, 1.62, menuBtn, menuItem, 6)
  else if (t < 3.6) cur = moveCur(t, 2.15, 2.75, menuItem, yesBtn, 10)
  else cur = moveCur(t, 3.6, 4.1, yesBtn, { x: 880, y: 490 }, -8)
  drawCursor(ctx, cur.x, cur.y, { press: Math.max(pulse(t, menuClick, 0.32), pulse(t, uninstallClick, 0.32), pulse(t, yesClick, 0.34)) })
}

SCENES.uninstallData = (ctx, t) => {
  const win = windowFrame(ctx, 140, 82, 1000, 514, { title: 'Pencraft - File Explorer', icon: 'F', iconColor: '#e0a52e' })
  const top = win.contentY
  ctx.save()
  rrPath(ctx, win.x, win.contentY, win.w, win.h, 16)
  ctx.clip()
  ctx.fillStyle = '#f6f7f5'
  ctx.fillRect(win.x, top, win.w, win.h)
  ctx.fillStyle = '#fbfcfa'
  ctx.fillRect(win.x, top, win.w, 42)
  ctx.fillStyle = '#f9faf8'
  ctx.fillRect(win.x, top, 170, win.h)
  ctx.fillStyle = 'rgba(17,20,19,0.07)'
  ctx.fillRect(win.x + 169, top, 1, win.h)
  ctx.fillRect(win.x, top + 41, win.w, 1)
  ctx.restore()
  // breadcrumb
  let bx = win.x + 18
  const crumbs = ['This PC', 'Local Disk (C:)', 'Users', 'You', 'AppData', 'Roaming', 'Pencraft']
  crumbs.forEach((c, i) => {
    const w = txW(ctx, c, { size: 11.5, weight: i === crumbs.length - 1 ? 800 : 600 })
    txt(ctx, c, bx, top + 26, { size: 11.5, weight: i === crumbs.length - 1 ? 800 : 600, color: i === crumbs.length - 1 ? C.ink : C.muted })
    bx += w + 7
    if (i < crumbs.length - 1) {
      txt(ctx, '›', bx, top + 26, { size: 13, weight: 600, color: C.faint })
      bx += 12
    }
  })
  fillRR(ctx, win.x + win.w - 196, top + 8, 178, 26, 7, '#ffffff')
  strokeRR(ctx, win.x + win.w - 195.5, top + 8.5, 177, 25, 7, 'rgba(17,20,19,0.12)', 1)
  iconSearch(ctx, win.x + win.w - 182, top + 21, 12, C.faint, 1.6)
  txt(ctx, 'Search Pencraft', win.x + win.w - 170, top + 25, { size: 10.5, weight: 550, color: C.faint })
  // left nav
  ;['Desktop', 'Downloads', 'Documents', 'Pictures', 'AppData'].forEach((name, i) => {
    const y = top + 66 + i * 34
    const active = name === 'AppData'
    if (active) fillRR(ctx, win.x + 8, y - 18, 154, 28, 7, C.accentSoft)
    txt(ctx, name, win.x + 22, y, { size: 12, weight: active ? 750 : 550, color: active ? C.accent : C.muted })
  })
  const x0 = win.x + 190
  const mainW = 760
  // command bar
  ;['New', 'Cut', 'Copy', 'Rename'].forEach((name, i) => {
    txt(ctx, name, x0 + i * 52, top + 70, { size: 11.5, weight: 600, color: C.faint })
  })
  const delBtn = { x: x0 + mainW - 100, y: top + 50, w: 92, h: 30 }
  const delHover = t > 1.25 && t < 1.9
  if (delHover) fillRR(ctx, delBtn.x, delBtn.y, delBtn.w, delBtn.h, 8, 'rgba(17,20,19,0.06)')
  iconTrash(ctx, delBtn.x + 18, delBtn.y + 15, 14, delHover ? C.danger : C.muted, 1.7)
  txt(ctx, 'Delete', delBtn.x + 34, delBtn.y + 19, { size: 11.5, weight: 700, color: delHover ? C.danger : C.muted })
  // column headers
  const headY = top + 104
  const listTop = top + 114
  txt(ctx, 'Name', x0 + 48, headY, { size: 10.5, weight: 700, color: C.faint })
  txt(ctx, 'Date modified', x0 + 386, headY, { size: 10.5, weight: 700, color: C.faint })
  txt(ctx, 'Type', x0 + 556, headY, { size: 10.5, weight: 700, color: C.faint })
  ctx.fillStyle = 'rgba(17,20,19,0.07)'
  ctx.fillRect(x0, headY + 8, mainW, 1)
  const files = [
    { name: 'models', date: '12/23/2026  9:14 AM', type: 'File folder', folder: true },
    { name: 'settings.json', date: '12/23/2026  9:14 AM', type: 'JSON File', folder: false },
    { name: 'dictionary.txt', date: '12/21/2026  6:02 PM', type: 'Text Document', folder: false },
    { name: 'logs', date: '12/23/2026  9:10 AM', type: 'File folder', folder: true },
  ]
  const deleted = t >= 3.0
  const selectedAmt = ease(seg(t, 0.95, 1.2)) * (deleted ? 0 : 1)
  if (!deleted) {
    files.forEach((f, i) => {
      const y = listTop + 6 + i * 40
      if (selectedAmt > 0.01) {
        ctx.save()
        ctx.globalAlpha = selectedAmt
        fillRR(ctx, x0, y, mainW, 36, 6, C.accentSoft)
        ctx.restore()
      }
      if (f.folder) iconFolder(ctx, x0 + 26, y + 18, 20)
      else {
        fillRR(ctx, x0 + 17, y + 8, 17, 21, 3, '#ffffff')
        strokeRR(ctx, x0 + 17.5, y + 8.5, 16, 20, 3, 'rgba(17,20,19,0.25)', 1)
        ctx.fillStyle = 'rgba(17,20,19,0.22)'
        ctx.fillRect(x0 + 21, y + 14, 9, 1.5)
        ctx.fillRect(x0 + 21, y + 18, 9, 1.5)
      }
      txt(ctx, f.name, x0 + 48, y + 22, { size: 12, weight: 600, color: C.ink })
      txt(ctx, f.date, x0 + 386, y + 22, { size: 11, weight: 550, color: C.muted })
      txt(ctx, f.type, x0 + 556, y + 22, { size: 11, weight: 550, color: C.muted })
    })
  } else {
    const ea = fade(t, 3.0, 3.3)
    ctx.save()
    ctx.globalAlpha *= ea
    iconFolder(ctx, x0 + mainW / 2, listTop + 122, 54, '#cfd5cd')
    txt(ctx, 'This folder is empty', x0 + mainW / 2, listTop + 184, { size: 16, weight: 700, color: C.muted, align: 'center' })
    txt(ctx, 'Settings, dictionary, and Light AI files are removed.', x0 + mainW / 2, listTop + 206, { size: 11.5, weight: 550, color: C.faint, align: 'center' })
    ctx.restore()
  }
  // Ctrl+A keycap hint
  const ka = fade(t, 0.5, 0.72) * inv(t, 1.25, 1.45)
  if (ka > 0.01) {
    ctx.save()
    ctx.globalAlpha *= ka
    const kx = win.x + 24
    const ky = win.y + win.h - 56
    fillRR(ctx, kx, ky, 176, 40, 10, '#ffffff')
    strokeRR(ctx, kx + 0.5, ky + 0.5, 175, 39, 10, 'rgba(17,20,19,0.12)', 1)
    for (const [i, key] of ['Ctrl', 'A'].entries()) {
      const kw = txW(ctx, key, { size: 10.5, weight: 700 }) + 14
      fillRR(ctx, kx + 10 + i * 4 + (i === 1 ? 34 : 0), ky + 9, kw, 22, 5, '#f3f5f2')
      strokeRR(ctx, kx + 10.5 + i * 4 + (i === 1 ? 34 : 0), ky + 9.5, kw - 1, 21, 5, 'rgba(17,20,19,0.16)', 1)
      txt(ctx, key, kx + 10 + i * 4 + (i === 1 ? 34 : 0) + kw / 2, ky + 21, { size: 10.5, weight: 700, color: C.ink, align: 'center', baseline: 'middle' })
    }
    txt(ctx, 'Select all', kx + 88, ky + 21, { size: 11, weight: 600, color: C.muted, baseline: 'middle' })
    ctx.restore()
  }
  // confirm dialog
  const dx = win.x + (win.w - 420) / 2
  const dy = win.y + (win.h - 190) / 2
  const dialogA = fade(t, 2.0, 2.22) * inv(t, 3.02, 3.22)
  if (dialogA > 0.01) {
    ctx.save()
    ctx.globalAlpha *= dialogA
    ctx.fillStyle = 'rgba(17,20,19,0.26)'
    ctx.fillRect(win.x, win.y, win.w, win.h)
    shadowed(ctx, 36, 14, 'rgba(17,20,19,0.30)', () => fillRR(ctx, dx, dy, 420, 190, 12, '#ffffff'))
    strokeRR(ctx, dx + 0.5, dy + 0.5, 419, 189, 12, 'rgba(17,20,19,0.14)', 1)
    txt(ctx, 'Delete 4 items?', dx + 28, dy + 44, { size: 17.5, weight: 800, color: C.ink })
    txt(ctx, 'Are you sure you want to move these 4 items to the', dx + 28, dy + 78, { size: 12.5, weight: 550, color: C.muted })
    txt(ctx, 'Recycle Bin?', dx + 28, dy + 98, { size: 12.5, weight: 550, color: C.muted })
    drawBtn(ctx, dx + 420 - 28 - 80 - 10 - 88, dy + 190 - 28 - 36, 88, 36, 'Yes', { variant: 'danger', hover: t > 2.7 && t < 2.85, press: t >= 2.85 && t < 3.02, r: 8, size: 12.5 })
    drawBtn(ctx, dx + 420 - 28 - 80, dy + 190 - 28 - 36, 80, 36, 'No', { variant: 'ghostBorder', r: 8, size: 12.5 })
    ctx.restore()
  }
  const ta = fade(t, 3.25, 3.55)
  if (ta > 0.01) {
    ctx.save()
    ctx.globalAlpha *= ta
    fillRR(ctx, win.x + win.w - 368, win.y + win.h - 58, 336, 34, 17, C.accentSoft)
    iconCheck(ctx, win.x + win.w - 348, win.y + win.h - 41, 11, C.accent, 2.4)
    txt(ctx, 'Your documents are untouched.', win.x + win.w - 332, win.y + win.h - 40, { size: 12, weight: 700, color: C.accent, baseline: 'middle' })
    ctx.restore()
  }
  // cursor
  const delPt = { x: delBtn.x + 48, y: delBtn.y + 15 }
  const yesPt = { x: dx + 420 - 28 - 80 - 10 - 44, y: dy + 190 - 28 - 18 }
  let cur
  if (t < 2.1) cur = moveCur(t, 0.35, 1.25, { x: 1040, y: 575 }, delPt, -8)
  else if (t < 3.4) cur = moveCur(t, 2.15, 2.7, delPt, yesPt, 10)
  else cur = moveCur(t, 3.4, 3.9, yesPt, { x: 900, y: 500 }, -8)
  if (t >= 0.35) drawCursor(ctx, cur.x, cur.y, { press: Math.max(pulse(t, 1.9, 0.34), pulse(t, 2.85, 0.34)) })
}

SCENES.uninstallEnd = (ctx, t) => {
  const a1 = fade(t, 0.12, 0.5)
  const a2 = fade(t, 0.32, 0.72)
  const a3 = fade(t, 0.52, 0.92)
  const a4 = fade(t, 0.72, 1.12)
  ctx.save()
  ctx.globalAlpha = 0.5
  ctx.fillStyle = 'rgba(200,241,105,0.42)'
  ctx.beginPath()
  ctx.arc(W / 2, 250, 150, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.globalAlpha *= a1
  logoMark(ctx, W / 2 - 32, 168 + (1 - a1) * 10, 64)
  ctx.restore()
  ctx.save()
  ctx.globalAlpha *= a2
  txt(ctx, 'Thanks for trying Pencraft.', W / 2, 318, { size: 44, weight: 800, color: C.ink, align: 'center' })
  ctx.restore()
  ctx.save()
  ctx.globalAlpha *= a3
  txt(ctx, 'Your documents are untouched.', W / 2, 378, { size: 42, weight: 500, family: 'Instrument Serif', italic: true, color: C.accent, align: 'center' })
  ctx.restore()
  ctx.save()
  ctx.globalAlpha *= a4
  const chips = ['Free on Windows', 'Public source', 'Non-commercial use']
  let total = 0
  const widths = chips.map((c) => {
    const w = txW(ctx, c, { size: 12, weight: 700 }) + 24
    total += w + 10
    return w
  })
  let cxp = (W - (total - 10)) / 2
  chips.forEach((c, i) => {
    chip(ctx, cxp, 424, c, { size: 12, weight: 700, h: 30, padX: 12, bg: '#ffffff', color: C.ink, border: 'rgba(17,20,19,0.14)' })
    cxp += widths[i] + 10
  })
  txt(ctx, 'github.com/Habiff/pencraft', W / 2, 494, { size: 12, weight: 500, color: C.faint, family: 'JetBrains Mono', align: 'center' })
  ctx.restore()
}

/* ------------------------------ render pipeline ------------------------------ */

function decodePcm(mp3) {
  return cp.execFileSync(FFMPEG, ['-v', 'error', '-i', mp3, '-f', 's16le', '-ac', '2', '-ar', String(SR), '-'], { maxBuffer: 1024 * 1024 * 400 })
}
function silence(sec) {
  return Buffer.alloc(Math.round(sec * SR) * 4)
}
function buildChunks(meta, narration, audioDur) {
  const words = meta.words || []
  const display = String(narration || '').trim().split(/\s+/)
  const useDisplay = display.length === words.length
  const raw = []
  let cur = null
  words.forEach((w, i) => {
    if (cur && (cur.words.length >= 5 || w.t + w.d - cur.start > 2.9)) {
      raw.push(cur)
      cur = null
    }
    if (!cur) cur = { start: w.t, end: w.t + w.d, words: [{ text: useDisplay ? display[i] : w.text }] }
    else {
      cur.words.push({ text: useDisplay ? display[i] : w.text })
      cur.end = w.t + w.d
    }
  })
  if (cur) raw.push(cur)
  return raw.map((c, i) => {
    const next = raw[i + 1]
    return {
      start: Math.max(0, c.start - 0.06),
      end: next ? Math.max(c.end, next.start - 0.04) : Math.min(audioDur + 0.22, c.end + 0.4),
      text: c.words.map((w) => w.text).join(' '),
    }
  })
}
function captionAt(chunks, t) {
  for (const c of chunks) {
    if (t >= c.start - 0.06 && t <= c.end + 0.06) return c
  }
  return null
}
function drawFrame(ctx, video, sceneIndex, tLocal, opts = {}) {
  const scene = video.scenes[sceneIndex]
  drawBg(ctx)
  const fn = SCENES[scene.visual]
  if (!fn) throw new Error(`No renderer for visual "${scene.visual}"`)
  fn(ctx, tLocal, opts.dur || 10, { chapter: scene.chapter, video })
  drawTopBar(ctx, scene.chapter)
  if (opts.caption) drawCaption(ctx, opts.caption, tLocal)
  if (!opts.poster) drawProgress(ctx, opts.progress || 0)
}

async function renderVideo(video) {
  const folder = path.join(AUDIO_DIR, video.id)
  const scenes = video.scenes
  const pcms = []
  const durs = []
  const metas = []
  for (const s of scenes) {
    const mp3 = path.join(folder, `${s.id}.mp3`)
    const metaPath = path.join(folder, `${s.id}.json`)
    if (!fs.existsSync(mp3) || !fs.existsSync(metaPath)) throw new Error(`Missing audio for ${video.id}/${s.id}. Run scripts/videos/narrate.py first.`)
    const pcm = decodePcm(mp3)
    pcms.push(pcm)
    durs.push(pcm.length / (SR * 4))
    metas.push(JSON.parse(fs.readFileSync(metaPath, 'utf8')))
  }
  const lead = video.lead === undefined ? 0.35 : video.lead
  const gap = video.gap === undefined ? 0.55 : video.gap
  const tail = video.tail === undefined ? 0.8 : video.tail
  const starts = []
  let cursor = lead
  for (let i = 0; i < scenes.length; i += 1) {
    starts.push(cursor)
    cursor += durs[i] + gap
  }
  const total = cursor - gap + tail
  const parts = [silence(lead)]
  scenes.forEach((s, i) => {
    parts.push(pcms[i])
    parts.push(silence(i === scenes.length - 1 ? tail : gap))
  })
  const audioBuf = Buffer.concat(parts)
  fs.mkdirSync(BUILD_DIR, { recursive: true })
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.mkdirSync(POSTER_DIR, { recursive: true })
  const audioPath = path.join(BUILD_DIR, `${video.id}.s16le`)
  fs.writeFileSync(audioPath, audioBuf)
  const captions = scenes.map((s, i) => buildChunks(metas[i], s.narration, durs[i]))
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  const outPath = path.join(OUT_DIR, `${video.id}.mp4`)
  const frames = Math.ceil(total * FPS)
  const ff = cp.spawn(
    FFMPEG,
    [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
      '-f', 's16le', '-ar', String(SR), '-ac', '2', '-i', audioPath,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-shortest', outPath,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  )
  let err = ''
  ff.stderr.on('data', (d) => {
    err += d.toString()
  })
  const done = new Promise((resolve, reject) => {
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err.slice(-600)}`))))
    ff.on('error', reject)
  })
  let si = 0
  for (let f = 0; f < frames; f += 1) {
    const tg = f / FPS
    while (si < scenes.length - 1 && tg >= starts[si + 1]) si += 1
    const tLocal = tg - starts[si]
    const sceneDur = durs[si] + (si === scenes.length - 1 ? tail : gap)
    const cap = captionAt(captions[si], tLocal)
    drawFrame(ctx, video, si, tLocal, { dur: sceneDur, caption: cap, progress: tg / total })
    const buf = canvas.data()
    if (!ff.stdin.write(buf)) await new Promise((resolve) => ff.stdin.once('drain', resolve))
  }
  ff.stdin.end()
  await done
  // poster frame
  const p = video.poster || { scene: 0, at: 1 }
  const psi = Math.min(scenes.length - 1, Math.max(0, p.scene || 0))
  const pcanvas = createCanvas(W, H)
  const pctx = pcanvas.getContext('2d')
  drawFrame(pctx, video, psi, p.at || 1, { dur: durs[psi] + gap, poster: true })
  const posterPath = path.join(POSTER_DIR, `${video.id}.jpg`)
  fs.writeFileSync(posterPath, pcanvas.toBuffer('image/jpeg', 88))
  return {
    id: video.id,
    duration: round1(total),
    chapters: scenes.map((s, i) => ({ title: s.chapter, at: round1(starts[i]) })),
    size: fs.statSync(outPath).size,
    frames,
  }
}

function updateVideosJson(results) {
  let doc = { generatedAt: '', videos: [] }
  if (fs.existsSync(VIDEOS_JSON)) doc = JSON.parse(fs.readFileSync(VIDEOS_JSON, 'utf8'))
  const byId = new Map((doc.videos || []).map((v) => [v.id, v]))
  for (const r of results) {
    const prev = byId.get(r.id) || { id: r.id, title: r.id, summary: '' }
    byId.set(r.id, { ...prev, id: r.id, duration: r.duration, chapters: r.chapters })
  }
  const cfg = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'))
  const videos = cfg.videos
    .map((v) => byId.get(v.id))
    .filter(Boolean)
    .map((v) => ({ ...v, file: `/videos/${v.id}.mp4`, poster: `/videos/posters/${v.id}.jpg` }))
  doc.videos = videos
  doc.generatedAt = new Date().toISOString()
  fs.writeFileSync(VIDEOS_JSON, `${JSON.stringify(doc, null, 2)}\n`)
}

async function still(visual, tArg, outArg) {
  const cfg = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'))
  let found = null
  for (const v of cfg.videos) {
    const si = v.scenes.findIndex((s) => s.visual === visual || s.id === visual)
    if (si >= 0) {
      found = { v, si }
      break
    }
  }
  if (!found) throw new Error(`Unknown visual: ${visual}`)
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  drawFrame(ctx, found.v, found.si, parseFloat(tArg || '2'), { dur: 12, poster: true })
  const out = outArg || path.join(BUILD_DIR, `still-${visual}.jpg`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, canvas.toBuffer('image/jpeg', 88))
  console.log(out)
}

async function main() {
  const args = process.argv.slice(2)
  if (args[0] === '--still') return still(args[1], args[2], args[3])
  const cfg = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'))
  const ids = args.filter((a) => !a.startsWith('--'))
  const selected = cfg.videos.filter((v) => ids.length === 0 || ids.includes(v.id))
  if (selected.length === 0) throw new Error(`No such video: ${ids.join(', ')}`)
  const results = []
  for (const video of selected) {
    const t0 = Date.now()
    console.log(`render ${video.id}...`)
    const r = await renderVideo(video)
    results.push(r)
    console.log(`  ${video.id}: ${r.duration.toFixed(1)}s, ${(r.size / 1048576).toFixed(2)} MB, ${r.frames} frames (${((Date.now() - t0) / 1000).toFixed(1)}s)`)
  }
  updateVideosJson(results)
  console.log('videos.json updated')
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.stack || error.message : error)
    process.exit(1)
  })
}

module.exports = { C, W, H, FPS, SR, SCENES }
