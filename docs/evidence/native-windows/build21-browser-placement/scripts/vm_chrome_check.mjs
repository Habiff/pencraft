#!/usr/bin/env node
// Acceptance check against the real installed build21 Chrome + extension on the VM.
// Connects over CDP through a host forward on 127.0.0.1:9222. No tokens are read,
// logged, or persisted by this script.

import { createRequire } from 'node:module'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const base = process.env.PENCRAFT_PLAYWRIGHT || '/tmp/pw'
const req = createRequire(join(base, 'package.json'))
const { chromium } = req('playwright')

const outDir = process.env.VM_CHROME_OUT || '.'
const results = []
let failed = 0
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const context = browser.contexts()[0]
let page = context.pages().find((p) => p.url().includes('chatgpt.html'))
if (!page) {
  await sleep(1000)
  page = context.pages().find((p) => p.url().includes('chatgpt.html'))
}
if (!page) throw new Error('fixture page not found: ' + context.pages().map((p) => p.url()).join(','))
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForSelector('#prompt', { timeout: 10000 })
await sleep(800)

const geometry = () => page.evaluate(() => {
  const shadow = document.querySelector('#pencraft-extension-root')?.shadowRoot
  const rect = (selector) => {
    const el = shadow?.querySelector(selector) || document.querySelector(selector)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left, y: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom }
  }
  const wrap = shadow?.querySelector('.bwrap') || document.querySelector('.bwrap')
  const decoy = document.querySelector('#decoy')
  return {
    prompt: rect('#prompt'),
    send: rect('#send'),
    voice: rect('#voice'),
    attach: rect('#attach'),
    wrap: rect('.bwrap'),
    wrapClass: wrap ? wrap.className : '',
    wraps: shadow ? shadow.querySelectorAll('.bwrap').length : 0,
    hosts: document.querySelectorAll('#pencraft-extension-root').length,
    tiles: shadow ? shadow.querySelectorAll('.btile').length : 0,
    count: shadow?.querySelector('.bcount')?.textContent || '',
    promptText: document.querySelector('#prompt')?.innerText?.trim() || '',
    decoy: decoy ? decoy.value : null,
  }
})
const intersects = (a, b) => Boolean(a && b) && a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y
const outside = (g) => Boolean(g.prompt && g.wrap) && !intersects(g.wrap, g.prompt)
const clearControls = (g) => Boolean(g.wrap && g.send && g.voice && g.attach) &&
  !intersects(g.wrap, g.send) && !intersects(g.wrap, g.voice) && !intersects(g.wrap, g.attach)

// 1. ChatGPT-style multiline composer, connected to the installed desktop app.
await page.click('#prompt')
await page.keyboard.type('Teh quick brown fox jump over the lazy dog.')
let count = ''
for (let i = 0; i < 80; i++) {
  count = (await geometry()).count
  if (count === '2') break
  await sleep(200)
}
let g = await geometry()
check('VM-C1 connected bubble shows two issues in Chrome composer', count === '2' && g.wraps === 1 && g.hosts === 1 && g.tiles === 1, JSON.stringify({ count, wraps: g.wraps, hosts: g.hosts, tiles: g.tiles }))
check('VM-C2 badge is outside the composer and clear of send/voice/attach', outside(g) && clearControls(g), JSON.stringify({ prompt: g.prompt, wrap: g.wrap, cls: g.wrapClass }))
await page.locator('.bwrap').hover()
await sleep(350)
const controls = await page.evaluate(() => {
  const shadow = document.querySelector('#pencraft-extension-root')?.shadowRoot
  const el = shadow?.querySelector('.bctls')
  if (!el) return null
  const r = el.getBoundingClientRect()
  const cs = getComputedStyle(el)
  return { x: r.left, y: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom, visibility: cs.visibility, opacity: cs.opacity }
})
check('VM-C3 hover controls avoid all composer controls', Boolean(controls) && controls.visibility === 'visible' && controls.opacity === '1' && !intersects(controls, g.prompt) && !intersects(controls, g.send) && !intersects(controls, g.voice) && !intersects(controls, g.attach), JSON.stringify(controls))
await page.screenshot({ path: join(outDir, 'vm-chatgpt-badge.png') })

// 2. Multiline growth re-anchors the single badge outside the grown field.
await page.click('#prompt')
await page.keyboard.press('Control+End')
await page.keyboard.type('\nSecond line\nThird line\nFourth line')
for (let i = 0; i < 40; i++) {
  g = await geometry()
  if (g.prompt && g.prompt.height > 100) break
  await sleep(150)
}
await sleep(350)
g = await geometry()
check('VM-C4 multiline growth keeps one outside badge clear of controls', g.wraps === 1 && g.tiles === 1 && outside(g) && clearControls(g) && g.prompt.height > 100, JSON.stringify({ promptH: g.prompt?.height, wrap: g.wrap, cls: g.wrapClass, wraps: g.wraps }))
await page.screenshot({ path: join(outDir, 'vm-chatgpt-multiline.png') })

// 3. Apply a correction through the extension and prove a decoy field is untouched.
await page.evaluate(() => {
  const t = document.createElement('textarea')
  t.id = 'decoy'
  t.value = 'decoy must not change'
  t.style.cssText = 'position:fixed;left:10px;bottom:10px;width:260px;height:40px;z-index:1'
  document.body.appendChild(t)
})
await page.locator('.btile').click()
await page.waitForSelector('.assist .row', { timeout: 6000 })
const rows = page.locator('.assist .row')
check('VM-C5 assist lists issues for the focused composer', (await rows.count()) >= 2, 'rows=' + (await rows.count()))
await rows.first().getByRole('button', { name: 'Accept', exact: true }).click()
for (let i = 0; i < 50; i++) {
  g = await geometry()
  if (g.promptText.startsWith('The quick brown fox')) break
  await sleep(150)
}
g = await geometry()
check('VM-C6 extension corrects only the target composer and edits the intended word', g.promptText.startsWith('The quick brown fox') && g.decoy === 'decoy must not change' && g.wraps === 1 && g.hosts === 1, JSON.stringify({ promptStart: g.promptText.slice(0, 40), decoy: g.decoy, wraps: g.wraps, hosts: g.hosts }))
await page.locator('.assist .x').click().catch(() => {})
await page.evaluate(() => document.querySelector('#decoy')?.remove())

// 4. Badge state after layout changes with the assist closed.
await page.click('#prompt')
await page.keyboard.press('Control+A')
await page.keyboard.press('Backspace')
await sleep(400)
await page.keyboard.type('Teh quick brown fox jump over the lazy dog.')
for (let i = 0; i < 60; i++) {
  g = await geometry()
  if (g.count === '2' && g.wraps === 1) break
  await sleep(200)
}
g = await geometry()
check('VM-C7 editing after closing assist keeps exactly one badge', g.wraps === 1 && g.hosts === 1 && g.tiles === 1, JSON.stringify({ wraps: g.wraps, hosts: g.hosts, tiles: g.tiles, count: g.count }))
check('VM-C8 no uncaught page errors in real Chrome fixture', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))

const summary = { passed: results.filter((r) => r.ok).length, failed, results }
mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'vm-chrome-results.json'), JSON.stringify(summary, null, 2))
console.log(`\n${summary.passed}/${results.length} checks passed; ${failed} failed.`)
await browser.close().catch(() => {})
process.exit(failed === 0 ? 0 : 1)
