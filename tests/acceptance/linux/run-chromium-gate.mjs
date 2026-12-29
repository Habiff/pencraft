#!/usr/bin/env node
// Managed Linux real-Chromium acceptance gate for Pencraft.
// Requires an isolated non-root managed lane, Node 24, Playwright/Chromium.
// No external sites/accounts, desktop app, Windows/macOS native claims.

import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { connect as netConnect } from 'node:net'
import { BASELINE_ALERT_FAILURES, classifyExit } from './exit-classifier.mjs'
import { assertFreshLoopbackNamespace } from './namespace-guard.mjs'

const BASELINE_COMMIT = '814349e77c3af6f5c4cbd368c18860a3058bac74'
const FIXTURE_TOKEN = 'pctest_a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6'
const args = process.argv.slice(2)
const arg = (name, fallback = '') => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const mode = (process.env.PENCRAFT_ALERT_MODE || arg('alert-mode', 'baseline')).toLowerCase()
if (!['baseline', 'fixed'].includes(mode)) {
  console.error('Usage: --alert-mode baseline|fixed')
  process.exit(2)
}
const repo = resolve(arg('repo', process.env.PENCRAFT_SOURCE || ''))
const out = resolve(arg('out', process.env.PENCRAFT_GATE_OUT || ''))
const playwrightDir = resolve(arg('playwright', process.env.PENCRAFT_PLAYWRIGHT || ''))
if (!arg('repo', process.env.PENCRAFT_SOURCE || '') || !arg('out', process.env.PENCRAFT_GATE_OUT || '') || !arg('playwright', process.env.PENCRAFT_PLAYWRIGHT || '')) {
  console.error('Usage: node run-chromium-gate.mjs --repo /managed/pencraft --playwright /opt/pencraft-pw --out /managed/gate-out')
  process.exit(2)
}
if (!existsSync(join(repo, '.git'))) throw new Error(`Not a source checkout: ${repo}`)
if (out === repo || out.startsWith(`${repo}/`) || out.startsWith(`${repo}\\`)) throw new Error('Output must be outside source')
mkdirSync(out, { recursive: true })
const screenshots = join(out, 'screenshots')
mkdirSync(screenshots, { recursive: true })

const actualCommit = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const actualTree = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim()
const dirtyBefore = execFileSync('git', ['-C', repo, 'status', '--porcelain'], { encoding: 'utf8' }).trim()
if (dirtyBefore) throw new Error(`Source is dirty before launch: ${dirtyBefore.slice(0, 500)}`)
execFileSync('git', ['-C', repo, 'merge-base', '--is-ancestor', BASELINE_COMMIT, 'HEAD'])
const changedPaths = execFileSync('git', ['-C', repo, 'diff', '--name-only', BASELINE_COMMIT, 'HEAD'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
const allowed = mode === 'baseline'
  ? changedPaths.every((p) => p.startsWith('tests/acceptance/linux/'))
  : changedPaths.every((p) => p.startsWith('tests/acceptance/linux/') || p === 'extension/content.js' || p === 'tests/extension-correction-actions.test.cjs')
if (!allowed) throw new Error(`Unexpected source delta for ${mode}: ${changedPaths.join(', ')}`)

if (process.platform !== 'linux') throw new Error(`Linux namespace gate cannot run on ${process.platform}`)
if (process.getuid && process.getuid() === 0) throw new Error('Refusing root; use non-root so chromiumSandbox:true can be enforced')

// Verify the actual fresh loopback-only namespace BEFORE requiring Playwright
// or launching any browser. Environment flags are not proof.
let namespaceProof
try {
  namespaceProof = assertFreshLoopbackNamespace()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(77)
}

const extension = join(repo, 'extension')
const fixturesDir = join(repo, 'tests', 'browser', 'fixtures')
const manifest = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8'))
const require = createRequire(join(playwrightDir, 'package.json'))
for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) delete process.env[key]
process.env.NO_PROXY = '127.0.0.1,localhost'
process.env.no_proxy = '127.0.0.1,localhost'
const { MockBridge, TEST_TOKEN } = await import(`file://${join(repo, 'tests', 'browser', 'bridge.mjs').replace(/\\/g, '/')}`)
if (TEST_TOKEN !== FIXTURE_TOKEN) throw new Error('Unexpected fixture token')
class GateBridge extends MockBridge {
  constructor(options) { super(options); this.holdChecks = false; this.heldChecks = [] }
  handleMessage(client, msg) {
    if (msg.type === 'check' && this.holdChecks) { this.heldChecks.push({ client, msg }); return }
    super.handleMessage(client, msg)
  }
  releaseHeld() {
    const held = this.heldChecks
    this.heldChecks = []
    for (const item of held) super.handleMessage(item.client, item.msg)
    return held.length
  }
}

const results = []
const failedIds = []
const notRun = []
const pageErrors = []
const externalRequests = []
let fatal = false
function check(id, pass, detail = '') {
  const row = { id, pass: Boolean(pass), detail: String(detail) }
  results.push(row)
  if (!pass) failedIds.push(id)
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id}${detail ? ` -- ${String(detail).slice(0, 500)}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitUntil(fn, label, timeout = 8000) {
  const start = Date.now()
  let last
  while (Date.now() - start < timeout) {
    try { last = await fn(); if (last) return last } catch (error) { last = error }
    await sleep(50)
  }
  throw new Error(`Timeout: ${label}; last=${last instanceof Error ? last.message : JSON.stringify(last)}`)
}
function walk(dir, base = dir, outFiles = {}) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) walk(full, base, outFiles)
    else if (!name.endsWith('.zip')) outFiles[relative(base, full).replace(/\\/g, '/')] = createHash('sha256').update(readFileSync(full)).digest('hex')
  }
  return outFiles
}
const clean = (v) => String(v || '').replace(/\u00a0/g, ' ').replace(/\r/g, '').trim()
const intersects = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
async function shot(page, label) {
  const name = label.replace(/[^a-z0-9-]/gi, '-')
  await page.screenshot({ path: join(screenshots, `${name}.png`), fullPage: false })
}
function watch(page) {
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/i.test(m.text())) pageErrors.push(`console: ${m.text()}`) })
}
async function protectNetwork(page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.protocol === 'data:' || url.protocol === 'blob:' || url.protocol === 'chrome-extension:') return route.continue()
    if ((url.protocol === 'http:' || url.protocol === 'https:') && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')) return route.continue()
    externalRequests.push(route.request().url())
    return route.abort('blockedbyclient')
  })
}

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  if (path === '/favicon.ico') { res.writeHead(204); res.end(); return }
  const name = path === '/' ? 'standard.html' : path.slice(1)
  if (!/^[a-z0-9-]+\.html$/i.test(name)) { res.writeHead(404); res.end('not found'); return }
  const file = join(fixturesDir, name)
  if (!existsSync(file)) { res.writeHead(404); res.end('not found'); return }
  let body = readFileSync(file, 'utf8')
  body = body.replaceAll('{{CROSS_ORIGIN}}', `http://localhost:${port}`)
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
})
await new Promise((resolveListen, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', resolveListen)
})
const port = server.address().port
const base = `http://127.0.0.1:${port}`
const bridge = new GateBridge({ port: 0 })
const bridgePort = await bridge.start()
let context
let userDir
let sw
let extensionId = ''
const extensionHashes = walk(extension)
const manifestSha = createHash('sha256').update(readFileSync(join(extension, 'manifest.json'))).digest('hex')
const { chromium } = require('playwright')
const playwrightVersion = require(join(playwrightDir, 'node_modules', 'playwright', 'package.json')).version

try {
  userDir = mkdtempSync(join(tmpdir(), 'pencraft-frozen-chromium-'))
  context = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium',
    executablePath: process.env.PENCRAFT_CHROMIUM_EXECUTABLE || undefined,
    chromiumSandbox: true,
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--no-first-run', '--no-default-browser-check'],
    viewport: { width: 1200, height: 860 },
    deviceScaleFactor: 1,
  })
  sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 15000 })
  extensionId = new URL(sw.url()).host
  const browserVersion = await (async () => {
    const probe = await context.newPage()
    const ua = await probe.evaluate(() => navigator.userAgent)
    await probe.close()
    return ua
  })()
  await sw.evaluate(({ token, port }) => chrome.storage.local.set({ token, port, showTone: true, pcOffSites: [], pcBubble: {} }), { token: TEST_TOKEN, port: bridgePort })
  const workerProbe = await context.newPage()
  const workerCdp = await context.newCDPSession(workerProbe)
  await workerCdp.send('Target.setDiscoverTargets', { discover: true })
  const targetList = await workerCdp.send('Target.getTargets')
  const extensionTargets = targetList.targetInfos.filter((t) => t.url.startsWith(`chrome-extension://${extensionId}/`))
  const workerInfo = extensionTargets.find((t) => t.type === 'service_worker') || extensionTargets[0]
  const workerUrl = workerInfo?.url || sw.url()
  await workerProbe.close()
  const loadedSource = workerUrl.replace(`chrome-extension://${extensionId}/`, '')
  check('PC-LX-EXT-006', workerUrl.startsWith(`chrome-extension://${extensionId}/`) && loadedSource === 'background.js', `worker=${workerUrl}; loadedSource=${loadedSource}`)
  check('PC-LX-EXT-007', extensionId.length > 0 && workerInfo?.type === 'service_worker', JSON.stringify(workerInfo || {}))

  // page.route cannot constrain the service worker. The bridge transport is
  // loopback-only in the independently verified fresh namespace. No external
  // probe is used.
  const loopbackProbe = await new Promise((resolveProbe) => {
    const req = netConnect({ host: '127.0.0.1', port: bridgePort })
    req.once('connect', () => { req.destroy(); resolveProbe(true) })
    req.once('error', () => resolveProbe(false))
    setTimeout(() => { req.destroy(); resolveProbe(false) }, 2000).unref()
  })
  check('PC-LX-ENV-004', loopbackProbe, 'loopback bridge reachable inside fresh namespace')
  check('PC-LX-ENV-005', loopbackProbe && bridge.connections >= 1, 'service-worker uses loopback fixture transport; no external route')

  async function newPage(file) {
    const page = await context.newPage()
    watch(page)
    await protectNetwork(page)
    await page.goto(`${base}/${file}`, { waitUntil: 'domcontentloaded' })
    return page
  }
  async function connectPage(page) {
    await waitUntil(() => bridge.connections >= 1, 'bridge connection')
    await page.bringToFront()
  }
  async function waitCount(page, count, label) {
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === String(count), label)
  }
  async function openCard(page, category, expected) {
    const underline = page.locator(`.ul.${category}`).first()
    await underline.waitFor({ state: 'visible', timeout: 6000 })
    const box = await underline.boundingBox()
    if (!box) throw new Error('missing underline box')
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      try { await page.locator('.card').waitFor({ state: 'visible', timeout: 1500 }); break } catch {}
    }
    await page.locator('.card').waitFor({ state: 'visible', timeout: 4000 })
    const text = clean(await page.locator('.card').innerText())
    if (expected && !text.includes(expected)) throw new Error(`card missing ${expected}: ${text}`)
    return text
  }
  async function clickCard(page, name) {
    await page.locator('.card').getByRole('button', { name, exact: true }).click()
  }
  async function inputText(page, sel) { return clean(await page.inputValue(sel)) }
  async function geometry(page) {
    return page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      const shadow = host?.shadowRoot
      const rect = (el) => {
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { x: r.left, y: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom }
      }
      return {
        hosts: document.querySelectorAll('#pencraft-extension-root').length,
        wraps: shadow?.querySelectorAll('.bwrap').length || 0,
        tiles: shadow?.querySelectorAll('.btile').length || 0,
        cards: shadow?.querySelectorAll('.card').length || 0,
        panels: shadow?.querySelectorAll('.assist.open').length || 0,
        toneBadges: shadow?.querySelectorAll('.tone-badge').length || 0,
        field: rect(document.querySelector('#prompt')),
        send: rect(document.querySelector('#send')),
        voice: rect(document.querySelector('#voice')),
        attach: rect(document.querySelector('#attach')),
        wrap: rect(shadow?.querySelector('.bwrap')),
        wrapClass: shadow?.querySelector('.bwrap')?.className || '',
        bubble: rect(shadow?.querySelector('.btile')),
        hoverControls: rect(shadow?.querySelector('.bctls')),
        alert: rect(shadow?.querySelector('[role="status"]')),
        alertText: shadow?.querySelector('[role="status"]')?.textContent || '',
      }
    })
  }
  const outside = (g) => g.field && g.wrap && !intersects(g.wrap, g.field)
  const clearOfControls = (g) => g.wrap && g.send && g.voice && g.attach &&
    !intersects(g.wrap, g.send) && !intersects(g.wrap, g.voice) && !intersects(g.wrap, g.attach)

  // A/B. Manifest and native/page boundary.
  const aPass = manifest.manifest_version === 3 && manifest.version === '2.2.0' && Array.isArray(manifest.content_scripts)
  check('PC-LX-EXT-001', aPass, `manifest v${manifest.version}; MV${manifest.manifest_version}`)
  const manifestFiles = manifest.content_scripts.flatMap((cs) => cs.js || [])
  check('PC-LX-EXT-002', manifestFiles.includes('content.js') && manifest.host_permissions?.includes('http://127.0.0.1/*'), JSON.stringify({ js: manifestFiles, hosts: manifest.host_permissions }))
  check('PC-LX-EXT-003', manifest.content_scripts.some((cs) => cs.all_frames === true), 'all_frames=true')
  check('PC-LX-EXT-004', browserVersion.includes('Chrome') || browserVersion.includes('Chromium'), browserVersion)
  check('PC-LX-EXT-005', Object.keys(extensionHashes).length > 0 && !Object.keys(extensionHashes).some((n) => n.includes('results') || n.endsWith('.log')), `${Object.keys(extensionHashes).length} source files`)
  const program = readFileSync(join(repo, 'desktop', 'sidecar', 'PencraftUia', 'Program.cs'), 'utf8')
  const live = readFileSync(join(repo, 'desktop', 'electron', 'live-session.ts'), 'utf8')
  check('PC-LX-OMNI-001', ['chrome.exe', 'msedge.exe', 'brave.exe', 'firefox.exe', 'opera.exe', 'vivaldi.exe', 'arc.exe', 'chromium.exe', 'thorium.exe', 'iexplore.exe'].every((p) => program.includes(`"${p}"`) && live.includes(`'${p}'`)), 'native browser process set')
  check('PC-LX-OMNI-002', program.includes('if (IsBrowserProcessName(fgProc))') && program.includes('if (IsBrowserProcessName(focusProc))'), 'foreground/focused browser exclusion')
  check('PC-LX-OMNI-003', program.includes('if (IsBrowserProcess(focused)) return null;'), 'FindEditable rejects browser elements')
  check('PC-LX-OMNI-004', ['HandleReplaceSpan', 'HandlePasteAtField', 'HandleFocusField'].every((fn) => {
    const start = program.indexOf(`private static Dictionary<string, object?> ${fn}`)
    if (start < 0) return false
    const end = program.indexOf('\n    private static ', start + 20)
    return program.slice(start, end < 0 ? undefined : end).includes('browser_excluded')
  }), 'replace/paste/focus operations refuse browsers')
  const page = await newPage('standard.html')
  await connectPage(page)
  await page.locator('#notes').click()
  await page.keyboard.type('Teh quick fox jump.')
  await waitCount(page, 2, 'standard issue count')
  const checkBefore = bridge.checkMessages().length
  check('PC-LX-OMNI-005', await page.evaluate(() => document.querySelector('#pencraft-extension-root')?.getRootNode() === document), 'extension root is in page DOM')
  check('PC-LX-OMNI-006', checkBefore >= 1 && bridge.checkMessages().some((m) => m.text === 'Teh quick fox jump.'), `check messages=${checkBefore}`)
  await page.close()

  // C. Eligible and protected fields.
  const eligiblePage = await newPage('standard.html')
  await connectPage(eligiblePage)
  await eligiblePage.locator('#notes').click()
  await eligiblePage.keyboard.type('Teh quick fox jump.')
  await waitCount(eligiblePage, 2, 'eligible textarea')
  check('PC-LX-ELIG-001', (bridge.checkMessages().at(-1)?.text || '') === 'Teh quick fox jump.', bridge.checkMessages().at(-1)?.text || '')
  await eligiblePage.locator('#subject').click()
  await eligiblePage.keyboard.type('Teh subject jump.')
  await waitUntil(() => bridge.checkMessages().some((m) => m.text === 'Teh subject jump.'), 'eligible input')
  const subjectCheck = bridge.checkMessages().filter((m) => m.text === 'Teh subject jump.').at(-1)?.text || ''
  check('PC-LX-ELIG-002', subjectCheck === 'Teh subject jump.', subjectCheck)
  await eligiblePage.locator('#search').click()
  await eligiblePage.keyboard.type('Teh search jump.')
  await waitUntil(() => bridge.checkMessages().some((m) => m.text === 'Teh search jump.'), 'eligible search')
  const searchCheck = bridge.checkMessages().filter((m) => m.text === 'Teh search jump.').at(-1)?.text || ''
  check('PC-LX-ELIG-003', searchCheck === 'Teh search jump.', searchCheck)
  await eligiblePage.close()

  const secure = await newPage('secure.html')
  await connectPage(secure)
  const sensitive = ['pw', 'otp', 'card', 'cardname', 'cardplain', 'cvvplain', 'otpplain', 'passplain', 'ro', 'dis', 'rota', 'ariaro', 'ariadis']
  let leakedFields = 0
  for (const [index, id] of sensitive.entries()) {
    bridge.clearMessages()
    const locator = secure.locator(`#${id}`)
    await locator.click({ force: true }).catch(() => {})
    await locator.focus().catch(() => {})
    await secure.keyboard.type(`CANARY_SECURE_${id.toUpperCase()}_7Q2Z`, { delay: 1 }).catch(() => {})
    await secure.waitForTimeout(360)
    const leaked = bridge.checkMessages().filter((m) => (m.text || '').includes('CANARY_SECURE'))
    if (leaked.length) leakedFields += 1
    const bubble = await secure.locator('.btile').count()
    check(`PC-LX-ELIG-${String(index + 10).padStart(3, '0')}`, leaked.length === 0 && bubble === 0, `field=${id}; leaks=${leaked.length}; bubble=${bubble}`)
  }
  check('PC-LX-ELIG-023', leakedFields === 0, `protected fields leaked=${leakedFields}`)
  await secure.close()

  const ce = await newPage('contenteditable.html')
  await connectPage(ce)
  await ce.locator('#editor').click()
  await waitCount(ce, 2, 'contenteditable eligible')
  const ceCheck = bridge.checkMessages().at(-1)?.text || ''
  check('PC-LX-ELIG-024', ceCheck === 'Teh quick brown fox jump over the lazy dog.', ceCheck.slice(0, 100))
  await ce.locator('#ghost-real').click()
  await ce.keyboard.press('End')
  await ce.keyboard.type(' Teh')
  await waitUntil(() => bridge.checkMessages().some((m) => (m.text || '').includes('Write here. Teh')), 'ghost fixture check')
  const ghostCheck = bridge.checkMessages().at(-1)?.text || ''
  check('PC-LX-ELIG-025', !ghostCheck.includes('CANARY_GHOST') && ghostCheck.includes('Write here. Teh'), ghostCheck)
  await ce.close()

  // D. Badge geometry.
  const composer = await newPage('chatgpt.html')
  await connectPage(composer)
  await composer.locator('#prompt').click()
  await composer.keyboard.type('Teh quick fox jump.')
  await waitCount(composer, 2, 'composer issues')
  let g = await geometry(composer)
  check('PC-LX-BADGE-001', g.hosts === 1 && g.wraps === 1 && g.tiles === 1, JSON.stringify({ hosts: g.hosts, wraps: g.wraps, tiles: g.tiles }))
  check('PC-LX-BADGE-002', outside(g), JSON.stringify({ field: g.field, wrap: g.wrap }))
  check('PC-LX-BADGE-003', clearOfControls(g), JSON.stringify({ wrap: g.wrap, send: g.send, voice: g.voice, attach: g.attach }))
  check('PC-LX-BADGE-004', !g.alertText || (g.alert && !intersects(g.alert, g.field) && !intersects(g.alert, g.send) && !intersects(g.alert, g.voice) && !intersects(g.alert, g.attach)), JSON.stringify({ alert: g.alert, text: g.alertText }))
  check('PC-LX-BADGE-005', g.toneBadges <= 1, `tone badges=${g.toneBadges}`)
  await composer.locator('.bwrap').hover()
  await composer.waitForTimeout(200)
  const hover = await composer.locator('.bctls').evaluate((el) => ({ visibility: getComputedStyle(el).visibility, opacity: getComputedStyle(el).opacity }))
  g = await geometry(composer)
  check('PC-LX-BADGE-006', hover.visibility === 'visible' && hover.opacity === '1' && g.hoverControls && !intersects(g.hoverControls, g.field) && !intersects(g.hoverControls, g.send) && !intersects(g.hoverControls, g.voice) && !intersects(g.hoverControls, g.attach), JSON.stringify({ hover, controls: g.hoverControls }))
  await shot(composer, 'composer-outside-badge')
  await composer.locator('#prompt').click()
  await composer.keyboard.press('Control+End')
  await composer.keyboard.type('\nsecond line\nthird line\nfourth line')
  await waitUntil(async () => ((await composer.locator('#prompt').boundingBox())?.height || 0) > 100, 'composer growth')
  g = await geometry(composer)
  check('PC-LX-BADGE-007', outside(g) && clearOfControls(g) && g.wraps === 1 && g.tiles === 1 && g.field.height > 100, JSON.stringify({ field: g.field, wrap: g.wrap, cls: g.wrapClass }))
  await composer.evaluate(() => { document.querySelector('.tools').style.display = 'none' })
  await waitUntil(async () => (await geometry(composer)).wrapClass.includes('ctls-right'), 'badge right re-anchor')
  g = await geometry(composer)
  check('PC-LX-BADGE-008', outside(g) && g.wraps === 1 && g.wrap.x > g.field.right, JSON.stringify({ field: g.field, wrap: g.wrap }))
  await composer.evaluate(() => { document.querySelector('.tools').style.display = '' })
  await composer.evaluate(() => document.body.classList.add('full'))
  await waitUntil(async () => (await geometry(composer)).wrapClass.includes('ctls-below'), 'badge below re-anchor')
  g = await geometry(composer)
  check('PC-LX-BADGE-009', outside(g) && clearOfControls(g) && g.wrap.y >= g.field.bottom, JSON.stringify({ field: g.field, wrap: g.wrap }))
  await composer.evaluate(() => document.body.classList.add('low'))
  await waitUntil(async () => (await geometry(composer)).wrapClass.includes('ctls-above'), 'badge above re-anchor')
  g = await geometry(composer)
  check('PC-LX-BADGE-010', outside(g) && clearOfControls(g) && g.wrap.y + g.wrap.height <= g.field.y, JSON.stringify({ field: g.field, wrap: g.wrap }))
  await composer.evaluate(() => document.body.classList.remove('full', 'low'))
  const cdp = await context.newCDPSession(composer)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 608, deviceScaleFactor: 1.25, mobile: false })
  await composer.waitForTimeout(700)
  g = await geometry(composer)
  let dpr = await composer.evaluate(() => devicePixelRatio)
  check('PC-LX-BADGE-011', outside(g) && clearOfControls(g) && g.wraps === 1 && dpr === 1.25, JSON.stringify({ dpr, field: g.field, wrap: g.wrap }))
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 667, height: 506, deviceScaleFactor: 1.5, mobile: false })
  await composer.waitForTimeout(700)
  g = await geometry(composer)
  dpr = await composer.evaluate(() => devicePixelRatio)
  check('PC-LX-BADGE-012', outside(g) && clearOfControls(g) && g.wraps === 1 && dpr === 1.5, JSON.stringify({ dpr, field: g.field, wrap: g.wrap }))
  await cdp.send('Emulation.clearDeviceMetricsOverride')
  await composer.close()

  const tight = await newPage('nospace.html')
  await connectPage(tight)
  await tight.locator('#prompt').click()
  await tight.keyboard.type('Teh quick fox')
  await waitUntil(() => bridge.checkMessages().some((m) => (m.text || '').includes('Teh quick')), 'nospace check')
  await tight.waitForTimeout(600)
  let tg = await geometry(tight)
  check('PC-LX-BADGE-013', tg.wraps === 0 && tg.tiles === 0, JSON.stringify(tg))
  await tight.evaluate(() => document.body.classList.add('roomy'))
  await waitUntil(async () => (await tight.locator('.bwrap').count()) === 1, 'badge returns')
  tg = await geometry(tight)
  check('PC-LX-BADGE-014', outside(tg) && tg.hosts === 1 && tg.wraps === 1, JSON.stringify({ field: tg.field, wrap: tg.wrap }))
  await shot(tight, 'nospace-then-roomy')
  await tight.close()

  // E. Correction, exact undo, repeat, stale and duplicate suppression.
  const repeat = await newPage('standard.html')
  await connectPage(repeat)
  await repeat.locator('#notes').click()
  await repeat.keyboard.type('Teh quick fox jump.')
  await waitCount(repeat, 2, 'repeat initial issues')
  bridge.clearMessages()
  await openCard(repeat, 'Spelling', 'Teh')
  await clickCard(repeat, 'Accept')
  await waitUntil(async () => (await inputText(repeat, '#notes')) === 'The quick fox jump.', 'accept #1')
  check('PC-LX-ACT-001', (await inputText(repeat, '#notes')) === 'The quick fox jump.', await inputText(repeat, '#notes'))
  check('PC-LX-ACT-002', bridge.messagesOfType('fix_accepted').length === 1 && bridge.messagesOfType('fix_accepted')[0].count === 1, JSON.stringify(bridge.messagesOfType('fix_accepted')))
  await repeat.keyboard.press('Control+z')
  await waitUntil(async () => (await inputText(repeat, '#notes')) === 'Teh quick fox jump.', 'undo #1')
  check('PC-LX-ACT-003', (await inputText(repeat, '#notes')) === 'Teh quick fox jump.', 'one undo after accept')
  await waitCount(repeat, 2, 'issues after undo #1')
  await openCard(repeat, 'Spelling', 'Teh')
  await clickCard(repeat, 'Accept')
  await waitUntil(async () => (await inputText(repeat, '#notes')) === 'The quick fox jump.', 'accept #2')
  const accepted2 = bridge.messagesOfType('fix_accepted').length
  check('PC-LX-ACT-004', accepted2 === 2, `fix_accepted count=${accepted2}`)
  await repeat.keyboard.press('Control+z')
  await waitUntil(async () => (await inputText(repeat, '#notes')) === 'Teh quick fox jump.', 'undo #2')
  await waitCount(repeat, 2, 'issues after undo #2')
  const beforeSentence = bridge.messagesOfType('fix_accepted').length
  await openCard(repeat, 'Spelling', 'Teh')
  const sentenceCard = await repeat.locator('.card').innerText()
  check('PC-LX-ACT-005', sentenceCard.includes('Fix sentence (2)'), clean(sentenceCard))
  await clickCard(repeat, 'Fix sentence (2)')
  await waitUntil(async () => (await inputText(repeat, '#notes')) === 'The quick fox jumps.', 'sentence applied')
  const sentMessages = bridge.messagesOfType('fix_accepted')
  check('PC-LX-ACT-006', sentMessages.length === beforeSentence + 1 && sentMessages.at(-1).count === 2, JSON.stringify(sentMessages.slice(-2)))
  await repeat.keyboard.press('Control+z')
  await waitUntil(async () => (await inputText(repeat, '#notes')) === 'Teh quick fox jump.', 'undo sentence')
  check('PC-LX-ACT-007', (await inputText(repeat, '#notes')) === 'Teh quick fox jump.', 'one undo after Fix sentence')
  await waitCount(repeat, 2, 'issues after sentence undo')

  await openCard(repeat, 'Spelling', 'Teh')
  const staleCardId = await repeat.evaluate(() => {
    const host = document.querySelector('#pencraft-extension-root')
    const btn = Array.from(host?.shadowRoot?.querySelectorAll('.card button') || []).find((b) => (b.textContent || '').trim() === 'Accept')
    return btn ? btn.dataset.staleProbe = 'yes' : 'no-button'
  })
  await repeat.evaluate(() => {
    const el = document.querySelector('#notes')
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
    setter.call(el, 'External edit Teh quick fox jump.')
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'External edit ' }))
  })
  await repeat.waitForTimeout(120)
  const beforeStale = bridge.messagesOfType('fix_accepted').length
  const staleInvoked = await repeat.evaluate(() => {
    const host = document.querySelector('#pencraft-extension-root')
    const btn = host?.shadowRoot?.querySelector('.card button[data-stale-probe="yes"]')
    if (!btn) return 'card-removed'
    btn.click()
    return 'invoked'
  })
  await repeat.waitForTimeout(200)
  check('PC-LX-STALE-001', staleCardId === 'yes' && (staleInvoked === 'invoked' || staleInvoked === 'card-removed'), `button=${staleCardId}; click=${staleInvoked}`)
  check('PC-LX-STALE-002', (await inputText(repeat, '#notes')) === 'External edit Teh quick fox jump.', await inputText(repeat, '#notes'))
  check('PC-LX-STALE-003', bridge.messagesOfType('fix_accepted').length === beforeStale, `fix_accepted before=${beforeStale}`)
  check('PC-LX-STALE-004', await repeat.locator('.bwrap').count() === 1 && await repeat.locator('#pencraft-extension-root').count() === 1, 'no duplicate UI after stale')
  await shot(repeat, 'repeat-and-stale')
  await repeat.close()

  const staleResponse = await newPage('standard.html')
  await connectPage(staleResponse)
  bridge.holdChecks = true
  await staleResponse.locator('#notes').click()
  await staleResponse.keyboard.type('Teh quick fox.')
  await waitUntil(() => bridge.heldChecks.length >= 1, 'held old check')
  bridge.holdChecks = false
  await staleResponse.locator('#notes').click()
  await staleResponse.keyboard.press('Control+A')
  await staleResponse.keyboard.type('recieve this')
  await waitCount(staleResponse, 1, 'newer check applied')
  const released = bridge.releaseHeld()
  await staleResponse.waitForTimeout(650)
  check('PC-LX-STALE-009', released >= 1 && (await staleResponse.locator('.bcount').textContent().catch(() => '')) === '1', `released=${released}`)
  const staleCard = await openCard(staleResponse, 'Spelling', 'recieve')
  check('PC-LX-STALE-010', staleCard.includes('recieve') && staleCard.includes('receive') && !staleCard.includes('Teh'), clean(staleCard))
  await staleResponse.close()

  const focus = await newPage('standard.html')
  await connectPage(focus)
  await focus.locator('#subject').click()
  await focus.keyboard.type('Teh quick fox jump.')
  await waitCount(focus, 2, 'focus field A')
  await focus.locator('.btile').click()
  await focus.locator('.assist.open').waitFor({ state: 'visible', timeout: 5000 })
  await focus.locator('#notes').click()
  await focus.keyboard.type('recieve in notes.')
  await waitUntil(async () => (await focus.locator('.bcount').textContent().catch(() => '')) === '1', 'focus field B')
  check('PC-LX-STALE-005', (await inputText(focus, '#subject')) === 'Teh quick fox jump.', await inputText(focus, '#subject'))
  check('PC-LX-STALE-006', (await inputText(focus, '#notes')) === 'recieve in notes.', await inputText(focus, '#notes'))
  check('PC-LX-STALE-007', (await focus.locator('.assist.open').count()) === 0, `open panels=${await focus.locator('.assist.open').count()}`)
  await focus.close()

  // F. Failure alert visibility. Baseline must fail exactly these four IDs;
  // fixed must pass. The 003 control must pass in both.
  const alert = await newPage('standard.html')
  await connectPage(alert)
  await alert.locator('#subject').click()
  await alert.keyboard.type('Teh quick fox jump.')
  await waitCount(alert, 2, 'alert failure setup')
  await openCard(alert, 'Spelling', 'Teh')
  bridge.clearMessages()
  await alert.evaluate(() => {
    const el = document.querySelector('#subject')
    const accept = Array.from(document.querySelector('#pencraft-extension-root')?.shadowRoot?.querySelectorAll('.card button') || [])
      .find((b) => (b.textContent || '').trim() === 'Accept')
    if (!el || !accept) throw new Error('alert fixture missing field or Accept button')
    el.value += ' External edit.'
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' External edit.' }))
    accept.click()
  })
  await alert.waitForTimeout(500)
  const alertText = await inputText(alert, '#subject')
  const alertReceipts = bridge.messagesOfType('fix_accepted').length
  const alertState = await alert.evaluate(() => {
    const host = document.querySelector('#pencraft-extension-root')
    const shadow = host?.shadowRoot
    const node = shadow?.querySelector('[role="status"]')
    const rect = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.left, y: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom }
    }
    const intersects = (a, b) => a && b && a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
    const ar = rect(node)
    const field = rect(document.querySelector('#subject'))
    const controls = ['send', 'voice', 'attach'].map((id) => rect(document.getElementById(id)))
    return {
      attached: Boolean(node),
      connected: Boolean(node?.isConnected),
      hidden: node ? node.hidden : true,
      visible: Boolean(node && node.isConnected && !node.hidden && ar && ar.width > 0 && ar.height > 0),
      text: node?.textContent || '',
      field,
      alert: ar,
      overlaps: Boolean(ar && (intersects(ar, field) || controls.some((r) => intersects(ar, r)))),
    }
  })
  const alertAssertions = [
    ['PC-LX-ALERT-001', alertState.attached === true],
    ['PC-LX-ALERT-002', alertState.visible === true],
    ['PC-LX-ALERT-003', alertText === 'Teh quick fox jump. External edit.' && alertReceipts === 0],
    ['PC-LX-ALERT-004', alertState.attached === true && alertState.visible === true && !alertState.overlaps],
    ['PC-LX-ALERT-005', alertState.text.includes('This suggestion changed')],
  ]
  for (const [id, pass] of alertAssertions) check(id, pass, JSON.stringify(alertState))
  await shot(alert, 'failure-alert-state')
  await alert.close()

  check('PC-LX-ENV-001', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))
  check('PC-LX-ENV-002', externalRequests.length === 0, `page route blocked attempts=${externalRequests.length}; service-worker egress is separate ENV-004/005`)
  const dirtyAfter = execFileSync('git', ['-C', repo, 'status', '--porcelain'], { encoding: 'utf8' }).trim()
  check('PC-LX-ENV-003', dirtyAfter.length === 0, dirtyAfter.slice(0, 500))
  // Build the required gate count. Any missing mandatory check is a hard
  // failure before the summary and final exit classification.
  const REQUIRED_CHECK_IDS = [
    ...Array.from({ length: 7 }, (_, i) => `PC-LX-EXT-${String(i + 1).padStart(3, '0')}`),
    ...Array.from({ length: 6 }, (_, i) => `PC-LX-OMNI-${String(i + 1).padStart(3, '0')}`),
    'PC-LX-ELIG-001', 'PC-LX-ELIG-002', 'PC-LX-ELIG-003',
    ...Array.from({ length: 13 }, (_, i) => `PC-LX-ELIG-${String(i + 10).padStart(3, '0')}`),
    'PC-LX-ELIG-023', 'PC-LX-ELIG-024', 'PC-LX-ELIG-025',
    ...Array.from({ length: 14 }, (_, i) => `PC-LX-BADGE-${String(i + 1).padStart(3, '0')}`),
    ...Array.from({ length: 7 }, (_, i) => `PC-LX-ACT-${String(i + 1).padStart(3, '0')}`),
    ...Array.from({ length: 7 }, (_, i) => `PC-LX-STALE-${String(i + 1).padStart(3, '0')}`),
    'PC-LX-STALE-009', 'PC-LX-STALE-010',
    ...Array.from({ length: 3 }, (_, i) => `PC-LX-DUP-${String(i + 1).padStart(3, '0')}`),
    ...Array.from({ length: 5 }, (_, i) => `PC-LX-ALERT-${String(i + 1).padStart(3, '0')}`),
    ...Array.from({ length: 5 }, (_, i) => `PC-LX-ENV-${String(i + 1).padStart(3, '0')}`),
  ]
  const missingIds = REQUIRED_CHECK_IDS.filter((id) => !results.some((row) => row.id === id))
  for (const id of missingIds) {
    results.push({ id, pass: false, detail: 'required check did not execute' })
    failedIds.push(id)
  }
  const checkedExit = classifyExit({ mode, failedIds, fatal })
  const baselineReproduced = mode === 'baseline' && checkedExit === 3
  const baselineOutcome = mode !== 'baseline' ? 'FIXED_RUN' : checkedExit === 3 ? 'REPRODUCED' : checkedExit === 2 ? 'NON_REPRODUCTION' : 'FAILED'
  const env = {
    generatedAt: new Date().toISOString(),
    gate: 'Pencraft managed Linux real Chromium acceptance',
    source: { commit: actualCommit, tree: actualTree, baseline: BASELINE_COMMIT, path: 'extension/' },
    extensionManifest: { version: manifest.version, sha256: manifestSha, files: extensionHashes },
    browser: browserVersion,
    browserExecutable: process.env.PENCRAFT_CHROMIUM_EXECUTABLE || '(Playwright bundled Chromium)',
    playwrightPackage: playwrightVersion,
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    alertMode: mode,
    baselineReproduced,
    baselineOutcome,
    requiredCheckCount: REQUIRED_CHECK_IDS.length,
    missingCheckIds: missingIds,
    failedIds,
    baselineRequiredFailures: [...BASELINE_ALERT_FAILURES],
    notRun,
    chromiumSandbox: true,
    networkNamespace: namespaceProof.ok,
    networkNamespaceProof: namespaceProof,
    namespaceVerifiedBeforeLaunch: true,
    fixtures: 'loopback only; existing synthetic pages; mock local bridge; no real accounts/sites',
    notRunScopes: [
      'Windows desktop/native browser process and omnibox on real Windows',
      'macOS build/install/notarization/Gatekeeper/Accessibility/native acceptance',
      'genuine authenticated ChatGPT or any third-party web app',
      'desktop bridge + extension integration',
      'native installer, Windows VM acceptance, production/release',
    ],
    totals: { checks: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, notRun: notRun.length },
    exitCode: checkedExit,
    results,
  }
  writeFileSync(join(out, 'summary.json'), JSON.stringify(env, null, 2) + '\n')
  writeFileSync(join(out, 'failures.json'), JSON.stringify(results.filter((r) => !r.pass), null, 2) + '\n')
  console.log(`SUMMARY ${env.totals.passed}/${env.totals.checks} passed; ${env.totals.failed} failed; mode=${mode}; exit=${checkedExit}`)
} catch (error) {
  fatal = true
  const payload = { fatal: true, message: error instanceof Error ? error.stack || error.message : String(error), results, notRun }
  writeFileSync(join(out, 'fatal.json'), JSON.stringify(payload, null, 2) + '\n')
  console.error('FATAL GATE ERROR', error)
} finally {
  try { await context?.close() } catch {}
  await bridge.stop().catch(() => {})
  await new Promise((resolveClose) => server.close(resolveClose))
  console.log(`OUTPUT=${out}`)
  process.exitCode = classifyExit({ mode, failedIds, fatal })
}
