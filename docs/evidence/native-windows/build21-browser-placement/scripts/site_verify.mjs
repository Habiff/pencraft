#!/usr/bin/env node
// Independent Chromium verification of the repaired static site built from
// public main de9198c (byte-identical to local gh-pages 973dd76).
// Usage: PENCRAFT_PLAYWRIGHT=/tmp/pw node site_verify.mjs <baseUrl> <outDir>

import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const baseUrl = process.argv[2] || 'http://127.0.0.1:4190/pencraft/'
const outDir = process.argv[3] || '.'
mkdirSync(outDir, { recursive: true })
const req = createRequire(join(process.env.PENCRAFT_PLAYWRIGHT || '/tmp/pw', 'package.json'))
const { chromium } = req('playwright')

const results = []
let failed = 0
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const pageErrors = []
const consoleErrors = []
const badResponses = []
const requested = new Set()
page.on('pageerror', (e) => pageErrors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
page.on('response', (r) => {
  const u = r.url()
  if (u.startsWith(baseUrl)) { requested.add(u); if (r.status() >= 400) badResponses.push(`${r.status()} ${u}`) }
})

const resp = await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 30000 })
await page.waitForTimeout(600)
check('S1 home page loads with HTTP 200', resp && resp.status() === 200, 'status=' + (resp && resp.status()))
check('S2 no uncaught page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))
check('S3 no failed local asset responses', badResponses.length === 0, badResponses.slice(0, 5).join(' | '))

const info = await page.evaluate(() => {
  const text = document.body.innerText
  const anchors = [...document.querySelectorAll('a[href]')].map((a) => ({
    href: a.href,
    raw: a.getAttribute('href'),
    text: (a.innerText || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim(),
    download: a.hasAttribute('download'),
  }))
  const buttons = [...document.querySelectorAll('button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim())
  const ids = new Set([...document.querySelectorAll('[id]')].map((e) => e.id))
  const localAssets = [...document.querySelectorAll('script[src],link[rel="stylesheet"][href],img[src],source[src],video[poster]')]
    .map((e) => e.src || e.href || e.poster).filter((u) => u && u.startsWith(location.origin))
  const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join('\n')
  return {
    text, title: document.title, anchors, buttons, ids: [...ids], localAssets,
    scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
    innerWidth: window.innerWidth, jsonLd,
    links: [...document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"],link[rel="manifest"]')].map((l) => l.href),
  }
})
const pageText = info.text
const allMacAnchors = info.anchors.filter((a) => /Pencraft-mac|mac-arm64|mac-x64|Pencraft-Mac/i.test(a.href) || /download for mac|mac.*\.zip/i.test(a.text))
check('S4 no Mac ZIP download anchors or Download for Mac controls', allMacAnchors.length === 0, allMacAnchors.map((a) => `${a.text} -> ${a.raw}`).join('; '))
const macControlButtons = info.buttons.filter((t) => /download.*mac|mac.*download/i.test(t))
check('S5 no Download for Mac buttons', macControlButtons.length === 0, macControlButtons.join('; '))
const zipLinks = info.anchors.filter((a) => /\.zip(?:$|\?)/i.test(a.href))
const badZip = zipLinks.filter((a) => !/Pencraft-Extension(?:-Firefox)?\.zip$/i.test(a.href))
check('S6 every ZIP link is a supported Windows/browser-extension asset', zipLinks.length >= 2 && badZip.length === 0, zipLinks.map((a) => `${a.text} -> ${a.raw}`).join('; '))
const winLinks = info.anchors.filter((a) => /Pencraft-Setup\.exe/i.test(a.href))
const badWin = winLinks.filter((a) => !/github\.com\/Habiff\/pencraft\/releases\/(latest\/download|download\/v2\.1\.3)\/Pencraft-Setup\.exe$/.test(a.href))
check('S7 Windows installer links point to the official release asset only', winLinks.length >= 2 && badWin.length === 0, winLinks.map((a) => a.raw).join('; '))
check('S8 version label is v2.1.3 and macOS unavailability is stated', /2\.1\.3/.test(pageText) && /no macOS build is published|macOS build is not published|no packaged macOS download/i.test(pageText), 'versionFound=' + /2\.1\.3/.test(pageText) + ' macNote=' + /no macOS build is published|macOS build is not published|no packaged macOS download/i.test(pageText))
check('S9 JSON-LD softwareVersion is 2.1.3 with no stale 2.1.0', /"softwareVersion"\s*:\s*"2\.1\.3"/.test(info.jsonLd) && !/2\.1\.0/.test(info.jsonLd), 'jsonLdLen=' + info.jsonLd.length)
const missingAnchors = info.anchors.filter((a) => {
  if (!a.raw) return false
  const raw = a.raw
  if (raw.startsWith('#') && raw.length > 1) return !info.ids.includes(raw.slice(1))
  if (raw.startsWith(baseUrl) && raw.includes('#')) {
    const [path, hash] = raw.split('#')
    if (hash && path === baseUrl) return !info.ids.includes(hash)
  }
  return false
})
check('S10 all same-page section links resolve to real section ids', missingAnchors.length === 0, missingAnchors.map((a) => a.raw).join('; '))
const missingLocal = []
for (const u of new Set([...info.localAssets, ...info.links])) {
  if (!u.startsWith(baseUrl.replace(/\/$/, ''))) continue
  const r = await context.request.get(u)
  if (r.status() >= 400) missingLocal.push(`${r.status()} ${u}`)
}
check('S11 all local scripts, styles, icons and media return 200', missingLocal.length === 0, missingLocal.slice(0, 5).join(' | '))
check('S12 desktop layout has no horizontal overflow at 1440px', info.scrollWidth <= info.innerWidth + 1, `scrollWidth=${info.scrollWidth} innerWidth=${info.innerWidth}`)
await page.screenshot({ path: join(outDir, 'site-home-1440.png'), fullPage: false })

for (const [name, width, height] of [['mobile-390', 390, 844], ['mobile-320', 320, 568]]) {
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(500)
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, iw: window.innerWidth }))
  check(`S13 ${name} layout has no horizontal overflow`, m.sw <= m.iw + 1, `scrollWidth=${m.sw} innerWidth=${m.iw}`)
  await page.screenshot({ path: join(outDir, `site-home-${name}.png`), fullPage: false })
}

// Interaction smoke: click a section nav link and verify scrolling/navigation works.
await page.setViewportSize({ width: 1440, height: 1000 })
await page.waitForTimeout(300)
const installHref = info.anchors.find((a) => /install/i.test(a.text) && /^(#|\/pencraft\/#|http:\/\/127\.0\.0\.1:4190\/pencraft\/#)/.test(a.raw || ''))
if (installHref) {
  await page.goto(new URL(installHref.raw, baseUrl).href, { waitUntil: 'networkidle' })
  const ok = await page.evaluate(() => document.body.innerText.length > 500)
  check('S14 in-page Install navigation loads the repaired page', ok)
} else {
  check('S14 in-page Install navigation link exists', false, 'no install section link found')
}
check('S15 no console errors during navigation', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))

const summary = { baseUrl, passed: results.filter((r) => r.ok).length, failed, results, requestedAssets: [...requested].sort() }
writeFileSync(join(outDir, 'site-results.json'), JSON.stringify(summary, null, 2))
console.log(`\n${summary.passed}/${results.length} site checks passed; ${failed} failed.`)
await browser.close()
process.exit(failed === 0 ? 0 : 1)
