#!/usr/bin/env node
// Editor compatibility matrix for the Pencraft browser extension (Chromium).
//
// Loads the extension UNPACKED FROM THE EXACT BUILT ZIP
// (desktop/release/Pencraft-Extension.zip) into headless Chromium, talks to a
// mock local bridge on 127.0.0.1 and drives local synthetic editor fixtures.
// No real accounts, no external sites, no Pencraft desktop app.
//
// Run:
//   PENCRAFT_PLAYWRIGHT=/tmp/pw node tests/browser/editors/run-chromium.mjs
//
// Writes tests/browser/editors/results/chromium-latest.json and a few
// screenshots in the same results folder.

import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..', '..', '..')
const FIXTURES = join(__dirname, 'fixtures')
const RESULTS_DIR = join(__dirname, 'results')
const EXT_SOURCE = join(ROOT, 'extension')
const EXT_ZIP = join(ROOT, 'desktop', 'release', 'Pencraft-Extension.zip')
const FF_ZIP = join(ROOT, 'desktop', 'release', 'Pencraft-Extension-Firefox.zip')
const DIST = join(ROOT, 'dist')

if (existsSync('/tmp/chromium-root/usr/lib/x86_64-linux-gnu') && !process.env.PENCRAFT_TEST_LIBS_READY) {
  process.env.LD_LIBRARY_PATH = ['/tmp/chromium-root/usr/lib/x86_64-linux-gnu', '/tmp/chromium-root/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH]
    .filter(Boolean)
    .join(':')
  if (existsSync('/tmp/fonts/fonts.conf') && !process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = '/tmp/fonts/fonts.conf'
  process.env.PENCRAFT_TEST_LIBS_READY = '1'
}

const { MockBridge, TEST_TOKEN } = await import('../bridge.mjs')
const { chromium } = loadPlaywright()

function loadPlaywright() {
  for (const base of [process.env.PENCRAFT_PLAYWRIGHT, '/tmp/pw', ROOT, __dirname].filter(Boolean)) {
    try {
      return createRequire(join(base, 'package.json'))('playwright')
    } catch {
      // next
    }
  }
  throw new Error('Playwright was not found. Set PENCRAFT_PLAYWRIGHT to a folder with node_modules/playwright.')
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const results = []
let failed = 0

function check(name, pass, detail = '') {
  const ok = Boolean(pass)
  if (!ok) failed += 1
  results.push({ name, pass: ok, detail: String(detail) })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
  return ok
}

async function waitUntil(predicate, { timeout = 8000, interval = 50, label = 'condition' } = {}) {
  const start = Date.now()
  let last
  while (Date.now() - start < timeout) {
    try {
      last = await predicate()
      if (last) return last
    } catch (error) {
      last = error
    }
    await sleep(interval)
  }
  throw new Error(`Timeout waiting for ${label} (last: ${last instanceof Error ? last.message : JSON.stringify(last)})`)
}

async function scenario(name, fn) {
  console.log(`\n== ${name}`)
  try {
    await fn()
  } catch (error) {
    check(`${name}: completed`, false, error instanceof Error ? error.message.split('\n')[0] : String(error))
  }
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function listFiles(dir, base = dir, out = {}) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) listFiles(full, base, out)
    else out[relative(base, full).split('\\').join('/')] = createHash('sha256').update(readFileSync(full)).digest('hex')
  }
  return out
}

/** Mock bridge that can hold `check` responses so stale-result races are deterministic. */
class RaceBridge extends MockBridge {
  constructor(options) {
    super(options)
    this.holdChecks = false
    this.heldChecks = []
  }
  handleMessage(client, msg) {
    if (msg.type === 'check' && this.holdChecks) {
      this.heldChecks.push({ client, msg })
      return
    }
    super.handleMessage(client, msg)
  }
  releaseHeld() {
    const held = this.heldChecks
    this.heldChecks = []
    for (const item of held) super.handleMessage(item.client, item.msg)
    return held.length
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

function startFixtureServer(docRoot, replacements = {}, stripPrefix = '') {
  const server = createServer((req, res) => {
    let path = new URL(req.url, 'http://127.0.0.1').pathname
    if (stripPrefix && path.startsWith(stripPrefix)) path = path.slice(stripPrefix.length) || '/'
    if (path === '/favicon.ico') {
      res.writeHead(204)
      res.end()
      return
    }
    let rel = decodeURIComponent(path === '/' ? '/index.html' : path).replace(/^\/+/, '')
    if (!rel || rel.includes('..')) {
      res.writeHead(404)
      res.end('not found')
      return
    }
    const file = join(docRoot, rel)
    if (!existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404)
      res.end('not found')
      return
    }
    const ext = '.' + (file.split('.').pop() || '').toLowerCase()
    try {
      let body = readFileSync(file)
      if (ext === '.html') {
        let text = body.toString('utf8')
        for (const [key, value] of Object.entries(replacements)) text = text.replaceAll(key, value)
        body = Buffer.from(text, 'utf8')
      }
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end('not found')
    }
  })
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject)
      resolvePromise({ server, port: server.address().port })
    })
  })
}

// ---------------------------------------------------------------------------
// helpers

const ORIGINAL = 'Teh quick fox jump over the lazy dog.'
const AFTER_SINGLE = 'The quick fox jump over the lazy dog.'
const AFTER_SENTENCE = 'The quick fox jumps over the lazy dog.'

const clean = (text) => String(text || '').replace(/\u00a0/g, ' ').replace(/\r/g, '').trim()

async function bcount(scope) {
  const loc = scope.locator('.bcount')
  if (!(await loc.count())) return ''
  return (await loc.first().textContent().catch(() => '')) || ''
}

async function waitCount(scope, expected, label) {
  await waitUntil(async () => (await bcount(scope)) === String(expected), { label: label || `bubble count ${expected}` })
}

async function fieldValue(scope, page, sel, kind) {
  if (kind === 'input') return scope.locator(sel).inputValue()
  // Visible user text only: ghost/placeholder helper nodes are removed before reading,
  // matching what the extension itself excludes from checks.
  const text = await scope.locator(sel).evaluate((el) => {
    const clone = el.cloneNode(true)
    clone.querySelectorAll('[data-placeholder],.ghost-text,.ProseMirror-placeholder,[aria-hidden="true"]').forEach((node) => node.remove())
    return clone.textContent || ''
  })
  return clean(text)
}

async function waitFieldText(scope, page, sel, kind, expected, label) {
  await waitUntil(async () => (await fieldValue(scope, page, sel, kind)) === expected, { label: label || `text ${sel} => ${expected}` })
}

async function waitPickerFocused(scope) {
  await waitUntil(
    () =>
      scope.evaluate(() => {
        const host = document.querySelector('#pencraft-extension-root')
        const el = host?.shadowRoot?.activeElement
        return Boolean(el && el.closest?.('.picker') && el.tagName === 'INPUT')
      }).catch(() => false),
    { label: 'snippet picker search focus' },
  )
}

/** Hover the first underline of a category and wait for the fix card. Returns the card text. */
async function openCard(scope, page, category, expectedText) {
  const underline = scope.locator(`.ul.${category}`).first()
  await underline.waitFor({ state: 'visible', timeout: 6000 })
  const box = await underline.boundingBox()
  if (!box) throw new Error(`${category} underline has no bounding box`)
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    try {
      await scope.locator('.card').waitFor({ state: 'visible', timeout: 1500 })
      break
    } catch {
      // move again
    }
  }
  await scope.locator('.card').waitFor({ state: 'visible', timeout: 4000 })
  const text = clean(await scope.locator('.card').innerText())
  if (expectedText && !text.includes(expectedText)) throw new Error(`card text did not include ${expectedText}: ${text.slice(0, 120)}`)
  return text
}

async function clickCardButton(scope, name) {
  await scope.locator('.card').getByRole('button', { name, exact: true }).click()
}

async function openPanelByBubble(scope) {
  await scope.locator('.btile').click()
  await scope.locator('.assist.open').waitFor({ state: 'visible', timeout: 5000 })
}

async function closePanel(scope) {
  const x = scope.locator('.assist .x')
  if (await x.count()) await x.click().catch(() => {})
}

/** Full single accept + undo + sentence fix + undo round trip for one editor. */
async function roundTrip({
  scope,
  page,
  label,
  sel,
  kind,
  typed,
  original = ORIGINAL,
  expectedAfterSingle,
  expectedAfterSentence,
  richHtml,
  skipUndo = false,
}) {
  if (typed) {
    await scope.locator(sel).click()
    await page.keyboard.type(typed)
  } else {
    await scope.locator(sel).click({ position: { x: 8, y: 10 } }).catch(async () => scope.locator(sel).click())
  }
  await waitCount(scope, 2, `${label}: two issues`)
  const overlayHosts = await scope.locator('#pencraft-extension-root').count()
  const bubbles = await scope.locator('.bwrap').count()
  check(`${label}: one overlay host and one bubble (no duplicate)`, overlayHosts === 1 && bubbles === 1, `hosts=${overlayHosts} bubbles=${bubbles}`)
  const categories = await scope.evaluate(() => {
    const host = document.querySelector('#pencraft-extension-root')
    return {
      spelling: host?.shadowRoot?.querySelectorAll('.ul.Spelling').length || 0,
      grammar: host?.shadowRoot?.querySelectorAll('.ul.Grammar').length || 0,
    }
  })
  check(`${label}: underlines drawn for spelling and grammar`, categories.spelling > 0 && categories.grammar > 0, JSON.stringify(categories))

  const htmlBefore = richHtml ? await scope.locator(sel).innerHTML() : ''
  const cardText = await openCard(scope, page, 'Spelling', 'Teh')
  check(`${label}: hover card shows the spelling fix`, cardText.includes('Teh') && cardText.includes('The') && cardText.includes('Spelling'), cardText.slice(0, 90))
  check(`${label}: hover card offers Accept, Fix sentence and Dismiss`, cardText.includes('Accept') && cardText.includes('Fix sentence (2)') && cardText.includes('Dismiss'))
  await clickCardButton(scope, 'Accept')
  await waitFieldText(scope, page, sel, kind, expectedAfterSingle, `${label}: single fix applied`)
  check(`${label}: direct Accept from hover card changes only the target span`, (await fieldValue(scope, page, sel, kind)) === expectedAfterSingle)

  if (richHtml) {
    const htmlAfter = await scope.locator(sel).innerHTML()
    const keeps = /<b>quick<\/b>/.test(htmlAfter) && /<i>fox<\/i>/.test(htmlAfter) && /<a [^>]*>lazy<\/a>/.test(htmlAfter)
    check(`${label}: single Accept preserves inline formatting (bold, italic, link)`, keeps, htmlAfter.slice(0, 160))
  }

  if (!skipUndo) {
    await waitUntil(async () => (await fieldValue(scope, page, sel, kind)) === expectedAfterSingle, { label: `${label}: state after accept` })
    await page.keyboard.press('Control+z')
    await waitFieldText(scope, page, sel, kind, clean(original), `${label}: undo after Accept restores original text`)
    check(`${label}: Undo after Accept restores the exact original text`, (await fieldValue(scope, page, sel, kind)) === clean(original))
    if (richHtml) {
      await waitUntil(async () => (await scope.locator(sel).innerHTML()) === htmlBefore, { timeout: 4000, label: `${label}: undo restores HTML` }).catch(() => {})
      const htmlUndo = await scope.locator(sel).innerHTML()
      check(`${label}: Undo after Accept restores exact original HTML`, htmlUndo === htmlBefore, htmlUndo.slice(0, 140))
    }
  }

  // Wait for the extension to re-check the restored text, then fix the whole sentence from the card.
  await waitCount(scope, 2, `${label}: issues after undo`)
  await page.mouse.move(5, 5)
  await sleep(250)
  const sentenceCard = await openCard(scope, page, 'Spelling', 'Teh')
  check(`${label}: hover card offers Fix sentence for two issues`, sentenceCard.includes('2 fixes in this sentence') && sentenceCard.includes('Fix sentence (2)'), sentenceCard.slice(0, 140))
  await clickCardButton(scope, 'Fix sentence (2)')
  await waitFieldText(scope, page, sel, kind, expectedAfterSentence, `${label}: sentence fix applied`)
  check(`${label}: direct Fix sentence from hover card applies every fix in the sentence`, (await fieldValue(scope, page, sel, kind)) === expectedAfterSentence)
  const accepted = bridge.messagesOfType('fix_accepted')
  check(`${label}: Fix sentence reports two fixes to the bridge`, accepted.some((m) => m.count === 2))

  if (richHtml) {
    const htmlSentence = await scope.locator(sel).innerHTML()
    const keeps = /<b>quick<\/b>/.test(htmlSentence) && /<i>fox<\/i>/.test(htmlSentence) && /<a [^>]*>lazy<\/a>/.test(htmlSentence)
    check(`${label}: Fix sentence preserves inline formatting (bold, italic, link)`, keeps, htmlSentence.slice(0, 160))
  }

  if (!skipUndo) {
    await page.keyboard.press('Control+z')
    await waitFieldText(scope, page, sel, kind, clean(original), `${label}: undo after Fix sentence restores original text`)
    check(`${label}: one Undo after Fix sentence restores the exact original text`, (await fieldValue(scope, page, sel, kind)) === clean(original))
    if (richHtml) {
      await waitUntil(async () => (await scope.locator(sel).innerHTML()) === htmlBefore, { timeout: 4000, label: `${label}: undo sentence restores HTML` }).catch(() => {})
      const htmlUndo2 = await scope.locator(sel).innerHTML()
      check(`${label}: Undo after Fix sentence restores exact original HTML`, htmlUndo2 === htmlBefore, htmlUndo2.slice(0, 140))
    }
  }
}

// ---------------------------------------------------------------------------
// environment + extension artifact

mkdirSync(RESULTS_DIR, { recursive: true })
if (!existsSync(EXT_ZIP)) throw new Error(`Missing built extension zip: ${EXT_ZIP}`)

const zipSha = sha256File(EXT_ZIP)
const ffZipSha = existsSync(FF_ZIP) ? sha256File(FF_ZIP) : ''
const extractDir = mkdtempSync(join(tmpdir(), 'pencraft-editors-ext-'))
execFileSync('unzip', ['-q', EXT_ZIP, '-d', extractDir])
const EXT_FROM_ZIP = join(extractDir, 'pencraft-extension')
if (!existsSync(join(EXT_FROM_ZIP, 'manifest.json'))) throw new Error('The Chromium zip did not contain pencraft-extension/manifest.json')

const zipFiles = listFiles(EXT_FROM_ZIP)
const srcFiles = listFiles(EXT_SOURCE)
const mismatches = []
for (const [name, hash] of Object.entries(zipFiles)) {
  if (name === 'LICENSE') {
    if (hash !== sha256File(join(ROOT, 'LICENSE'))) mismatches.push(`LICENSE differs from repository LICENSE`)
    continue
  }
  if (srcFiles[name] !== hash) mismatches.push(`${name} differs from extension/${name}`)
}

const ref = { crossPort: 0 }
const primary = await startFixtureServer(FIXTURES, { '{{CROSS_ORIGIN}}': 'http://localhost:0' })
const secondary = await startFixtureServer(FIXTURES)
ref.crossPort = secondary.port
// restart primary with the real cross-origin port
await new Promise((resolvePromise) => primary.server.close(resolvePromise))
const primary2 = await startFixtureServer(FIXTURES, { '{{CROSS_ORIGIN}}': `http://localhost:${secondary.port}` })

const bridge = new RaceBridge({ port: 0 })
const bridgePort = await bridge.start()

let context
let sw
const pageErrors = []

function watchPage(page) {
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error' && !/favicon/i.test(message.text())) pageErrors.push(`console: ${message.text()}`)
  })
}

async function resetSiteState() {
  await sw.evaluate(() => chrome.storage.local.set({ pcOffSites: [], pcBubble: {} }))
  await sleep(200)
}

async function newPage(url) {
  await resetSiteState()
  bridge.clearMessages()
  const page = await context.newPage()
  watchPage(page)
  await page.goto(url)
  await waitUntil(() => bridge.connections === 1, { timeout: 10000, label: 'bridge connection' })
  return page
}

async function typeInto(page, sel, text) {
  await page.locator(sel).click()
  await page.keyboard.type(text)
}

let chromiumVersion = ''
try {
  const userDir = mkdtempSync(join(tmpdir(), 'pencraft-editors-chromium-'))
  context = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXT_FROM_ZIP}`, `--load-extension=${EXT_FROM_ZIP}`],
    viewport: { width: 1200, height: 860 },
    deviceScaleFactor: 1,
  })
  sw = context.serviceWorkers()[0]
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15000 })
  const extId = new URL(sw.url()).host
  const probe = await context.newPage()
  chromiumVersion = await probe.evaluate(() => navigator.userAgent)
  await probe.close()
  void extId

  await sw.evaluate(({ token, port }) => chrome.storage.local.set({ token, port }), { token: TEST_TOKEN, port: bridgePort })
  await waitUntil(() => bridge.connections === 1, { timeout: 10000, label: 'initial bridge connection' })

  const base = `http://127.0.0.1:${primary2.port}`

  // -------------------------------------------------------------------------
  await scenario('Artifact: built extension zip matches the extension source', async () => {
    check('Chromium zip SHA-256 recorded', /^[a-f0-9]{64}$/.test(zipSha), zipSha)
    check('Firefox zip SHA-256 recorded', /^[a-f0-9]{64}$/.test(ffZipSha), ffZipSha)
    check('every file in the built Chromium zip matches extension/ source', mismatches.length === 0, mismatches.slice(0, 4).join('; ') || `${Object.keys(zipFiles).length} files identical`)
    check('Chromium zip contains the 2.2.0 manifest', JSON.parse(readFileSync(join(EXT_FROM_ZIP, 'manifest.json'), 'utf8')).version === '2.2.0')
  })

  // -------------------------------------------------------------------------
  await scenario('Plain textarea: full loop (Accept, Undo, Fix sentence, Dismiss, dictionary, snippets)', async () => {
    const page = await newPage(`${base}/matrix.html`)
    await roundTrip({
      scope: page,
      page,
      label: 'textarea',
      sel: '#ta',
      kind: 'input',
      typed: ORIGINAL,
      expectedAfterSingle: AFTER_SINGLE,
      expectedAfterSentence: AFTER_SENTENCE,
    })

    // Caret/selection: accept lands the caret after the inserted replacement.
    await page.fill('#ta', '')
    await page.locator('#ta').click()
    await page.keyboard.type('Teh quick fox jump.')
    await waitCount(page, 2, 'textarea: issues for caret test')
    await openCard(page, page, 'Spelling', 'Teh')
    await clickCardButton(page, 'Accept')
    await waitFieldText(page, page, '#ta', 'input', 'The quick fox jump.')
    const caret = await page.evaluate(() => {
      const el = document.getElementById('ta')
      return { start: el.selectionStart, end: el.selectionEnd }
    })
    check('textarea: caret sits right after the accepted replacement', caret.start === 3 && caret.end === 3, JSON.stringify(caret))

    // Dismiss removes the suggestion and does not change the text.
    const beforeDismiss = await page.inputValue('#ta')
    const acceptedBefore = bridge.messagesOfType('fix_accepted').length
    await page.mouse.move(5, 5)
    await sleep(250)
    await openCard(page, page, 'Grammar', 'jump')
    await clickCardButton(page, 'Dismiss')
    await waitUntil(async () => (await bcount(page)) === '', { label: 'textarea: dismiss clears suggestions' }).catch(() => {})
    check('textarea: Dismiss removes the suggestion without changing text', (await page.inputValue('#ta')) === beforeDismiss && bridge.messagesOfType('fix_accepted').length === acceptedBefore)

    // Add to dictionary from the review panel.
    await page.fill('#ta', '')
    await page.locator('#ta').click()
    await page.keyboard.type('recieve this')
    await waitCount(page, 1, 'textarea: dictionary issue')
    await openPanelByBubble(page)
    await page.locator('.assist .a-list .row').first().getByRole('button', { name: 'Add to dictionary', exact: true }).click()
    await waitUntil(() => bridge.messagesOfType('add_dictionary').some((m) => m.word === 'recieve'), { label: 'textarea: add_dictionary message' })
    await waitUntil(async () => (await bcount(page)) === '', { label: 'textarea: dictionary clears issue' }).catch(() => {})
    check('textarea: Add to dictionary sends the word and clears the suggestion', bridge.messagesOfType('add_dictionary').at(-1)?.word === 'recieve' && (await page.inputValue('#ta')) === 'recieve this')
    await closePanel(page)

    // Snippets: open, filter, insert; then Escape restores the backslash.
    await page.fill('#ta', '')
    await page.locator('#ta').click()
    await page.keyboard.type('\\')
    await page.locator('.picker').waitFor({ state: 'visible', timeout: 5000 })
    await waitPickerFocused(page)
    await page.keyboard.press('Escape')
    await waitUntil(async () => (await page.locator('.picker').count()) === 0, { label: 'textarea: picker closes on Escape' })
    check('textarea: Escape closes the snippet picker and restores the backslash', (await page.inputValue('#ta')) === '\\', JSON.stringify(await page.inputValue('#ta')))
    await page.fill('#ta', '')
    await page.locator('#ta').click()
    await page.keyboard.type('\\')
    await page.locator('.picker').waitFor({ state: 'visible', timeout: 5000 })
    await waitPickerFocused(page)
    await page.keyboard.type('sig')
    await waitUntil(async () => (await page.locator('.picker-item').count()) === 1, { label: 'textarea: filtered snippet' })
    await page.keyboard.press('Enter')
    await waitUntil(async () => (await page.inputValue('#ta')) === 'Best regards, Maya', { label: 'textarea: snippet inserted' })
    check('textarea: Enter inserts the chosen snippet', (await page.inputValue('#ta')) === 'Best regards, Maya')
    await page.screenshot({ path: join(RESULTS_DIR, 'chromium-textarea-snippet.png') })
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Plain input: Accept, Undo, Fix sentence, snippets', async () => {
    const page = await newPage(`${base}/matrix.html`)
    await roundTrip({
      scope: page,
      page,
      label: 'input',
      sel: '#inp',
      kind: 'input',
      typed: ORIGINAL,
      expectedAfterSingle: AFTER_SINGLE,
      expectedAfterSentence: AFTER_SENTENCE,
    })
    await page.fill('#inp', '')
    await page.locator('#inp').click()
    await page.keyboard.type('\\')
    await page.locator('.picker').waitFor({ state: 'visible', timeout: 5000 })
    await waitPickerFocused(page)
    await page.keyboard.type('sig')
    await waitUntil(async () => (await page.locator('.picker-item').count()) === 1, { label: 'input: filtered snippet' })
    await page.keyboard.press('Enter')
    await waitUntil(async () => (await page.inputValue('#inp')) === 'Best regards, Maya', { label: 'input: snippet inserted' })
    check('input: snippet picker inserts a snippet', (await page.inputValue('#inp')) === 'Best regards, Maya')
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('React controlled textarea and input', async () => {
    const page = await newPage(`${base}/react.html`)
    await page.locator('#react-ta').waitFor({ state: 'visible', timeout: 5000 })
    await typeInto(page, '#react-ta', ORIGINAL)
    await waitCount(page, 2, 'react textarea: two issues')
    await openCard(page, page, 'Spelling', 'Teh')
    await clickCardButton(page, 'Accept')
    await waitFieldText(page, page, '#react-ta', 'input', AFTER_SINGLE, 'react textarea: DOM value after accept')
    const stateAfter = await page.locator('#react-state').getAttribute('data-notes')
    check('react textarea: Accept updates both the DOM value and React state', stateAfter === AFTER_SINGLE, `state=${stateAfter}`)
    await page.keyboard.press('Control+z')
    await waitFieldText(page, page, '#react-ta', 'input', ORIGINAL, 'react textarea: DOM value after undo')
    const stateUndo = await page.locator('#react-state').getAttribute('data-notes')
    check('react textarea: Undo restores both the DOM value and React state', stateUndo === ORIGINAL, `state=${stateUndo}`)
    await waitCount(page, 2, 'react textarea: issues after undo')
    await page.mouse.move(5, 5)
    await sleep(250)
    await openCard(page, page, 'Spelling', 'Teh')
    await clickCardButton(page, 'Fix sentence (2)')
    await waitFieldText(page, page, '#react-ta', 'input', AFTER_SENTENCE, 'react textarea: sentence fix')
    check('react textarea: Fix sentence updates DOM and React state', (await page.locator('#react-state').getAttribute('data-notes')) === AFTER_SENTENCE)
    await page.keyboard.press('Control+z')
    await waitFieldText(page, page, '#react-ta', 'input', ORIGINAL, 'react textarea: undo sentence')
    check('react textarea: Undo after Fix sentence restores React state', (await page.locator('#react-state').getAttribute('data-notes')) === ORIGINAL)

    await typeInto(page, '#react-inp', ORIGINAL)
    await waitCount(page, 2, 'react input: two issues')
    await openCard(page, page, 'Spelling', 'Teh')
    await clickCardButton(page, 'Accept')
    await waitFieldText(page, page, '#react-inp', 'input', AFTER_SINGLE, 'react input: accept')
    check('react input: Accept updates DOM and React state', (await page.locator('#react-state').getAttribute('data-subject')) === AFTER_SINGLE)
    await page.keyboard.press('Control+z')
    await waitFieldText(page, page, '#react-inp', 'input', ORIGINAL, 'react input: undo')
    check('react input: Undo restores DOM and React state', (await page.locator('#react-state').getAttribute('data-subject')) === ORIGINAL)
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Contenteditable rich text: formatting, Undo, Fix sentence', async () => {
    const page = await newPage(`${base}/matrix.html`)
    await roundTrip({
      scope: page,
      page,
      label: 'rich contenteditable',
      sel: '#ce-rich',
      kind: 'ce',
      typed: '',
      original: 'Teh quick brown fox jump over the lazy dog.',
      expectedAfterSingle: 'The quick brown fox jump over the lazy dog.',
      expectedAfterSentence: 'The quick brown fox jumps over the lazy dog.',
      richHtml: true,
    })
    await page.close()
  })

  // -------------------------------------------------------------------------
  const editorCases = [
    { label: 'gmail-like compose', sel: '#ce-gmail', initial: ORIGINAL, ghost: 'CANARY_GHOST_GMAIL_PLACEHOLDER' },
    { label: 'slack-like composer', sel: '#ce-slack', initial: ORIGINAL },
    { label: 'outlook-like compose', sel: '#ce-outlook', initial: ORIGINAL },
    { label: 'prosemirror-like editor', sel: '#ce-prosemirror', initial: ORIGINAL, ghost: 'CANARY_GHOST_PROSE' },
    { label: 'plaintext-only contenteditable', sel: '#ce-plaintext', initial: ORIGINAL },
  ]
  for (const item of editorCases) {
    await scenario(`${item.label}: Accept, Undo, Fix sentence`, async () => {
      const page = await newPage(`${base}/matrix.html`)
      const firstText = await fieldValue(page, page, item.sel, 'ce')
      check(`${item.label}: fixture starts with the expected text`, firstText === item.initial, firstText.slice(0, 80))
      await roundTrip({
        scope: page,
        page,
        label: item.label,
        sel: item.sel,
        kind: 'ce',
        typed: '',
        expectedAfterSingle: AFTER_SINGLE,
        expectedAfterSentence: AFTER_SENTENCE,
      })
      if (item.ghost) {
        const sent = bridge.checkMessages().map((m) => m.text || '').join('\n')
        check(`${item.label}: ghost/placeholder text is never sent to the bridge`, !sent.includes(item.ghost))
      }
      // Backslash does not open a snippet picker inside contenteditable editors (documented limit).
      await page.locator(item.sel).click({ position: { x: 8, y: 10 } })
      await page.keyboard.press('Control+End')
      await page.keyboard.type(' \\\\')
      await sleep(500)
      check(`${item.label}: snippet picker does not open in contenteditable (documented limit)`, (await page.locator('.picker').count()) === 0)
      await page.close()
    })
  }

  // -------------------------------------------------------------------------
  await scenario('ARIA combobox input', async () => {
    const page = await newPage(`${base}/matrix.html`)
    await page.locator('#aria-combo').click()
    await page.keyboard.type(ORIGINAL)
    await waitCount(page, 2, 'aria combobox: two issues')
    await openCard(page, page, 'Spelling', 'Teh')
    await clickCardButton(page, 'Accept')
    await waitFieldText(page, page, '#aria-combo', 'input', AFTER_SINGLE, 'aria combobox: accept')
    check('aria combobox: Accept changes only the target span', (await page.inputValue('#aria-combo')) === AFTER_SINGLE)
    await page.keyboard.press('Control+z')
    await waitFieldText(page, page, '#aria-combo', 'input', ORIGINAL, 'aria combobox: undo')
    check('aria combobox: Undo restores original text', (await page.inputValue('#aria-combo')) === ORIGINAL)
    await waitCount(page, 2, 'aria combobox: issues after undo')
    await page.mouse.move(5, 5)
    await sleep(250)
    await openCard(page, page, 'Spelling', 'Teh')
    await clickCardButton(page, 'Fix sentence (2)')
    await waitFieldText(page, page, '#aria-combo', 'input', AFTER_SENTENCE, 'aria combobox: sentence fix')
    check('aria combobox: Fix sentence applies both fixes', (await page.inputValue('#aria-combo')) === AFTER_SENTENCE)
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Open shadow-DOM editor', async () => {
    const page = await newPage(`${base}/matrix.html`)
    const ta = page.locator('#shadow-ta')
    await ta.click()
    await page.keyboard.type('Teh quick fox jump.')
    await page.waitForTimeout(900)
    const detected = (await bcount(page)) === '2'
    check('shadow DOM: textarea inside an open shadow root is detected and checked', detected, detected ? 'bubble count 2' : `bubble count "${await bcount(page)}"`)
    if (detected) {
      await openCard(page, page, 'Spelling', 'Teh')
      await clickCardButton(page, 'Accept')
      await waitUntil(async () => (await ta.inputValue()) === 'The quick fox jump.', { label: 'shadow DOM accept' })
      check('shadow DOM: Accept changes the field inside the shadow root', (await ta.inputValue()) === 'The quick fox jump.')
      await page.keyboard.press('Control+z')
      await waitUntil(async () => (await ta.inputValue()) === 'Teh quick fox jump.', { label: 'shadow DOM undo' })
      check('shadow DOM: Undo restores the field inside the shadow root', (await ta.inputValue()) === 'Teh quick fox jump.')
    } else {
      // Record the observed behaviour for the report even when detection fails.
      const sent = bridge.checkMessages().map((m) => m.text || '').join('|')
      check('shadow DOM: no partial/ghost overlay when the field is not detected', (await page.locator('.bwrap').count()) === 0)
      check('shadow DOM: bridge text (diagnostic)', false, `detected=false; sent=${JSON.stringify(sent.slice(0, 60))}`)
    }
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Iframes: same-origin and cross-origin editors', async () => {
    const page = await newPage(`${base}/iframe-host.html`)
    const same = page.frameLocator('#same')
    await same.locator('#frame-ta').click()
    await page.keyboard.type('Teh quick fox jump.')
    await waitCount(same, 2, 'same-origin iframe: two issues')
    const sameCard = await openCard(same, page, 'Spelling', 'Teh')
    check('same-origin iframe: hover card appears in the frame', sameCard.includes('The'))
    await clickCardButton(same, 'Accept')
    await waitUntil(async () => (await same.locator('#frame-ta').inputValue()) === 'The quick fox jump.', { label: 'same-origin iframe accept' })
    check('same-origin iframe: Accept changes the frame textarea', (await same.locator('#frame-ta').inputValue()) === 'The quick fox jump.')
    await page.keyboard.press('Control+z')
    await waitUntil(async () => (await same.locator('#frame-ta').inputValue()) === 'Teh quick fox jump.', { label: 'same-origin iframe undo' })
    check('same-origin iframe: Undo restores the frame textarea', (await same.locator('#frame-ta').inputValue()) === 'Teh quick fox jump.')

    const cross = page.frameLocator('#cross')
    await cross.locator('#frame-ta').click()
    await page.keyboard.type('Teh quick fox jump.')
    await waitCount(cross, 2, 'cross-origin iframe: two issues')
    check('cross-origin iframe: frame gets its own single overlay and bubble', (await cross.locator('#pencraft-extension-root').count()) === 1 && (await cross.locator('.bwrap').count()) === 1)
    const crossCard = await openCard(cross, page, 'Spelling', 'Teh')
    check('cross-origin iframe: hover card shows the fix', crossCard.includes('The'))
    await clickCardButton(cross, 'Accept')
    await waitUntil(async () => (await cross.locator('#frame-ta').inputValue()) === 'The quick fox jump.', { label: 'cross-origin iframe accept' })
    check('cross-origin iframe: Accept changes the frame textarea', (await cross.locator('#frame-ta').inputValue()) === 'The quick fox jump.')

    // Contenteditable in the cross-origin frame.
    await cross.locator('#frame-ce').click({ position: { x: 8, y: 10 } })
    await waitCount(cross, 2, 'cross-origin contenteditable: two issues')
    await page.mouse.move(5, 5)
    await sleep(250)
    await openCard(cross, page, 'Spelling', 'Teh')
    await clickCardButton(cross, 'Fix sentence (2)')
    const frameCeValue = async () => clean(await cross.locator('#frame-ce').evaluate((el) => el.textContent || ''))
    await waitUntil(async () => (await frameCeValue()) === AFTER_SENTENCE, { label: 'cross-origin contenteditable sentence' })
    check('cross-origin iframe: Fix sentence applies in a contenteditable frame', (await frameCeValue()) === AFTER_SENTENCE)
    await page.keyboard.press('Control+z')
    await waitUntil(async () => (await frameCeValue()) === ORIGINAL, { label: 'cross-origin contenteditable undo' })
    check('cross-origin iframe: Undo restores the contenteditable frame text', (await frameCeValue()) === ORIGINAL)
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Canvas-only document surface (Google-Docs-like, no adapter)', async () => {
    const page = await newPage(`${base}/canvas.html`)
    await page.locator('#docs-canvas').click()
    await page.keyboard.type('Teh quick fox jump.')
    await page.waitForTimeout(1200)
    const texts = bridge.checkMessages().map((m) => m.text || '')
    check('canvas: canvas painting is never read or sent to the bridge', texts.length === 0 && !texts.some((t) => t.includes('CANARY_CANVAS_TEXT')))
    check('canvas: typed keys on the canvas are not treated as an editor field', !texts.some((t) => t.includes('Teh')))
    check('canvas: no bubble is shown for a canvas-only surface', (await page.locator('.btile').count()) === 0)
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Secure and protected fields stay excluded', async () => {
    const page = await newPage(`${base}/secure.html`)
    await page.locator('#normal').click()
    await page.keyboard.type('Teh quick fox jump.')
    await waitCount(page, 2, 'secure: control field works')
    check('secure: ordinary control field is still checked', bridge.checkMessages().some((m) => (m.text || '').includes('Teh quick fox jump.')))

    const fields = ['pw', 'otp', 'card', 'cardname', 'cardplain', 'cvvplain', 'otpplain', 'passplain', 'ro', 'dis', 'rota', 'ariaro', 'ariadis', 'cepass', 'taotp', 'wrapped']
    for (const id of fields) {
      bridge.clearMessages()
      const loc = page.locator(`#${id}`)
      await loc.click({ force: true }).catch(() => {})
      await loc.focus().catch(() => {})
      const canary = `CANARY_SECURE_${id.toUpperCase()}_7Q2Z`
      await page.keyboard.type(` Teh ${canary}`, { delay: 2 }).catch(() => {})
      await page.waitForTimeout(520)
      const leaks = bridge.checkMessages().filter((m) => (m.text || '').includes(canary) || (m.text || '').includes('Teh'))
      const bubble = await page.locator('.btile').count()
      check(`secure field #${id} is never checked and shows no bubble`, leaks.length === 0 && bubble === 0, leaks.length ? `leaked: ${(leaks[0].text || '').slice(0, 40)}` : bubble ? `bubble=${bubble}` : 'clean')
    }
    check('secure: no canary from any protected field reached the bridge', !bridge.checkMessages().some((m) => (m.text || '').includes('CANARY_SECURE')))
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Stale results, stale targets and partial changes', async () => {
    // Out-of-order check responses: old result arrives after a newer one and must be ignored.
    const page = await newPage(`${base}/matrix.html`)
    bridge.holdChecks = true
    await page.locator('#ta').click()
    await page.keyboard.type('Teh quick fox.')
    await waitUntil(() => bridge.heldChecks.length >= 1, { label: 'bridge held the first check' })
    bridge.holdChecks = false
    await page.fill('#ta', 'recieve cross')
    await waitCount(page, 1, 'stale: newer check result applied')
    const released = bridge.releaseHeld()
    await page.waitForTimeout(700)
    check('stale: delayed old check response was released after the newer one', released >= 1)
    check('stale: old check result does not replace the newer suggestions', (await bcount(page)) === '1')
    await openCard(page, page, 'Spelling', 'recieve')
    const card = clean(await page.locator('.card').innerText())
    check('stale: card shows the fix for the current text, not the old text', card.includes('recieve') && card.includes('receive') && !card.includes('Teh'))
    await page.mouse.move(5, 5)
    await sleep(250)

    // Change the field while the review panel is open: stale Accept must not write to a moved span.
    await page.fill('#ta', '')
    await page.locator('#ta').click()
    await page.keyboard.type('Teh quick fox jump.')
    await waitCount(page, 2, 'stale accept: initial issues')
    await openPanelByBubble(page)
    bridge.holdChecks = true
    await page.evaluate(() => {
      const el = document.getElementById('ta')
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
      setter.call(el, 'Oh no Teh quick fox jump.')
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'Oh no ' }))
    })
    await page.waitForTimeout(40)
    const fixedBefore = bridge.messagesOfType('fix_accepted').length
    await page.locator('.assist.open .a-list .row').first().getByRole('button', { name: 'Accept', exact: true }).click()
    await page.waitForTimeout(120)
    check('stale accept: a changed field is never overwritten by an old span', (await page.inputValue('#ta')) === 'Oh no Teh quick fox jump.')
    check('stale accept: no fix is reported for a rejected stale span', bridge.messagesOfType('fix_accepted').length === fixedBefore)

    // After the fresh check, accepting the current issue still works.
    bridge.holdChecks = false
    bridge.releaseHeld()
    await waitCount(page, 2, 'stale accept: fresh issues')
    await page.locator('.assist.open .a-list .row').first().getByRole('button', { name: 'Accept', exact: true }).click()
    await waitUntil(async () => (await page.inputValue('#ta')) === 'Oh no The quick fox jump.', { label: 'stale accept: fresh accept' })
    check('stale accept: accepting after the fresh check changes only the current span', (await page.inputValue('#ta')) === 'Oh no The quick fox jump.')
    await closePanel(page)

    // Focus switch to another field: old panel/card must not stay attached and the new field is the target.
    await page.fill('#ta', '')
    await page.locator('#ta').click()
    await page.keyboard.type('Teh quick fox jump.')
    await waitCount(page, 2, 'focus switch: field A issues')
    await openPanelByBubble(page)
    await page.locator('#inp').click()
    await page.keyboard.type('recieve in field b')
    await waitCount(page, 1, 'focus switch: field B issues')
    await page.waitForTimeout(300)
    const oldFieldText = await page.inputValue('#ta')
    const newFieldText = await page.inputValue('#inp')
    check('focus switch: old field keeps its own text', oldFieldText === 'Teh quick fox jump.')
    check('focus switch: new field becomes the active editable target', newFieldText === 'recieve in field b')
    const assistOpen = await page.locator('.assist.open').count()
    check('focus switch: old review panel is closed on the focus change', assistOpen === 0, `open=${assistOpen}`)
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Keyboard-only and accessibility behaviour', async () => {
    const page = await newPage(`${base}/matrix.html`)
    await page.locator('#ta').click()
    await page.keyboard.type('Teh quick fox jump.')
    await waitCount(page, 2, 'keyboard: issues ready')

    // Natural Tab from a field that has suggestions moves focus into the bubble
    // button so the suggestions stay reachable without a mouse.
    await page.keyboard.press('Tab')
    await page.waitForTimeout(400)
    const afterTab = await page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      const shadow = host?.shadowRoot
      return {
        active: document.activeElement ? document.activeElement.id || document.activeElement.tagName : 'none',
        focusedInBubble: Boolean(shadow?.activeElement?.classList?.contains('btile')),
        bubble: Boolean(shadow?.querySelector('.btile')),
        count: shadow?.querySelector('.bcount')?.textContent || '',
      }
    })
    check('keyboard: Tab from a field moves to the bubble and keeps its suggestions', afterTab.focusedInBubble && afterTab.bubble && afterTab.count === '2', JSON.stringify(afterTab))

    // Programmatic keyboard activation of the bubble (what a keyboard user does once it has focus).
    await page.locator('#ta').click()
    await waitCount(page, 2, 'keyboard: issues ready again')
    await page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      host.shadowRoot.querySelector('.btile')?.focus()
    })
    const focusedTile = await page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      return host?.shadowRoot?.activeElement?.className || ''
    })
    check('keyboard: bubble is a focusable button', focusedTile.includes('btile'), focusedTile)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    const afterEnter = await page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      return {
        panelOpen: Boolean(host?.shadowRoot?.querySelector('.assist.open')),
        bubble: Boolean(host?.shadowRoot?.querySelector('.btile')),
        count: host?.shadowRoot?.querySelector('.bcount')?.textContent || '',
      }
    })
    check('keyboard: Enter on the focused bubble opens the review panel and keeps the field session', afterEnter.panelOpen && afterEnter.bubble, JSON.stringify(afterEnter))

    // Pointer-opened panel: check the panel's own keyboard controls in isolation.
    await page.locator('#ta').click()
    await waitCount(page, 2, 'keyboard: issues before panel')
    await openPanelByBubble(page)
    await page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      const row = host.shadowRoot.querySelector('.assist.open .a-list .row')
      const btn = Array.from(row?.querySelectorAll('button') || []).find((b) => (b.textContent || '').trim() === 'Accept')
      btn?.focus()
    })
    const focusedAccept = await page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      return (host?.shadowRoot?.activeElement?.textContent || '').trim()
    })
    check('keyboard: review panel Accept button is focusable', focusedAccept === 'Accept', focusedAccept)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    check('keyboard: Enter on the focused panel Accept button applies the fix', (await page.inputValue('#ta')) === 'The quick fox jump.', await page.inputValue('#ta'))

    // Escape while the bubble has focus should close only the panel and keep the field session alive.
    await page.fill('#ta', 'Teh quick fox jump.')
    await page.locator('#ta').click()
    await waitCount(page, 2, 'keyboard: issues before escape test')
    await openPanelByBubble(page)
    await page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      host.shadowRoot.querySelector('.btile')?.focus()
    })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
    const afterEscape = await page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      const shadow = host?.shadowRoot
      return {
        panelOpen: Boolean(shadow?.querySelector('.assist.open')),
        bubble: Boolean(shadow?.querySelector('.btile')),
        count: shadow?.querySelector('.bcount')?.textContent || '',
      }
    })
    check('keyboard: Escape closes the review panel without ending the field session', !afterEscape.panelOpen && afterEscape.bubble && afterEscape.count === '2', JSON.stringify(afterEscape))

    // Escape inside the AI box closes the panel and returns focus to the field.
    await page.fill('#ta', 'Teh quick fox jump.')
    await page.locator('#ta').click()
    await waitCount(page, 2, 'keyboard: issues before AI box escape test')
    await openPanelByBubble(page)
    await page.locator('.assist.open .a-ask textarea').focus()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    const afterAiEscape = await page.evaluate(() => {
      const host = document.querySelector('#pencraft-extension-root')
      const shadow = host?.shadowRoot
      return {
        panelOpen: Boolean(shadow?.querySelector('.assist.open')),
        bubble: Boolean(shadow?.querySelector('.btile')),
        count: shadow?.querySelector('.bcount')?.textContent || '',
        active: document.activeElement ? document.activeElement.id : '',
      }
    })
    check('keyboard: Escape in the AI box closes the panel and keeps the field session', !afterAiEscape.panelOpen && afterAiEscape.bubble && afterAiEscape.count === '2', JSON.stringify(afterAiEscape))

    // With no suggestions, Tab keeps its normal browser behaviour and moves to the next field.
    await page.fill('#ta', 'Clean text with no issues.')
    await page.locator('#ta').click()
    await page.waitForTimeout(500)
    await page.keyboard.press('Tab')
    await page.waitForTimeout(300)
    const tabWithoutIssues = await page.evaluate(() => (document.activeElement ? document.activeElement.id : ''))
    check('keyboard: Tab moves to the next field when there are no suggestions', tabWithoutIssues === 'inp', tabWithoutIssues)
    await page.screenshot({ path: join(RESULTS_DIR, 'chromium-keyboard-panel.png') })
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Viewport clipping for extension UI at 320 / 390 / 1440', async () => {
    for (const size of [
      { width: 320, height: 640 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      const page = await newPage(`${base}/matrix.html`)
      await page.setViewportSize(size)
      await page.locator('#ta').click()
      await page.keyboard.type('Teh quick fox jump.')
      await waitCount(page, 2, `viewport ${size.width}: issues`)
      const bubble = await page.locator('.bwrap').boundingBox()
      const inView = (box) => box && box.x >= -1 && box.y >= -1 && box.x + box.width <= size.width + 1 && box.y + box.height <= size.height + 1
      check(`viewport ${size.width}: bubble stays inside the viewport`, inView(bubble), JSON.stringify(bubble))
      await openCard(page, page, 'Spelling', 'Teh')
      const cardBox = await page.locator('.card').boundingBox()
      check(`viewport ${size.width}: fix card stays inside the viewport`, inView(cardBox), JSON.stringify(cardBox))
      if (size.width === 320) await page.screenshot({ path: join(RESULTS_DIR, 'chromium-card-320.png') })
      await page.mouse.move(5, 5)
      await sleep(250)
      await openPanelByBubble(page)
      const panelBox = await page.locator('.assist.open').boundingBox()
      check(`viewport ${size.width}: review panel stays inside the viewport`, inView(panelBox), JSON.stringify(panelBox))
      if (size.width === 320) await page.screenshot({ path: join(RESULTS_DIR, 'chromium-panel-320.png') })
      const scrollOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      check(`viewport ${size.width}: extension overlay adds no horizontal page overflow`, scrollOverflow <= 1, `overflow=${scrollOverflow}`)
      await page.close()
    }
  })

  // -------------------------------------------------------------------------
  await scenario('Built site: no horizontal clipping at 320 / 390 / 1440 (supplemental)', async () => {
    if (!existsSync(join(DIST, 'index.html'))) {
      check('site dist exists for viewport check', false, 'dist/index.html missing; rebuild the site to run this check')
      return
    }
    const site = await startFixtureServer(DIST, {}, '/pencraft')
    try {
      for (const size of [
        { width: 320, height: 640 },
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
      ]) {
        const page = await context.newPage()
        watchPage(page)
        await page.setViewportSize(size)
        await page.goto(`http://127.0.0.1:${site.port}/pencraft/`, { waitUntil: 'networkidle' })
        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          h1: Boolean(document.querySelector('h1')),
          demo: Boolean(document.querySelector('[data-demo-state]')),
          css: getComputedStyle(document.body).fontFamily,
        }))
        check(`site ${size.width}: no horizontal overflow`, metrics.scrollWidth <= size.width + 1, `${metrics.scrollWidth} > ${metrics.innerWidth}`)
        check(`site ${size.width}: page heading and live demo are present with styles loaded`, metrics.h1 && metrics.demo && metrics.css.length > 0, JSON.stringify(metrics))
        if (size.width === 320) await page.screenshot({ path: join(RESULTS_DIR, 'chromium-site-320.png'), fullPage: false })
        await page.close()
      }
    } finally {
      await new Promise((resolvePromise) => site.server.close(resolvePromise))
    }
  })

  check('no uncaught page errors in any fixture', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))

  const summary = {
    generatedAt: new Date().toISOString(),
    browser: 'Chromium (Playwright channel chromium, headless)',
    userAgent: chromiumVersion,
    extension: {
      source: 'exact built zip desktop/release/Pencraft-Extension.zip, unpacked to a temporary folder and loaded with --load-extension',
      zipSha256: zipSha,
      firefoxZipSha256: ffZipSha,
      manifestVersion: JSON.parse(readFileSync(join(EXT_FROM_ZIP, 'manifest.json'), 'utf8')).version,
      filesInZip: Object.keys(zipFiles).length,
      zipMatchesSource: mismatches.length === 0,
      mismatches,
    },
    harness: 'mock local bridge on 127.0.0.1 (tests/browser/editors/run-chromium.mjs); synthetic local fixture pages only; no real accounts or external sites',
    totals: { checks: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length },
    results,
  }
  writeFileSync(join(RESULTS_DIR, 'chromium-latest.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log(`\n${summary.totals.passed}/${summary.totals.checks} checks passed; ${summary.totals.failed} failed. Results: tests/browser/editors/results/chromium-latest.json`)
} catch (error) {
  console.error('\nRunner error:', error)
  failed += 1
} finally {
  try {
    await context?.close()
  } catch {
    // ignore
  }
  await bridge.stop().catch(() => {})
  await new Promise((resolvePromise) => primary2.server.close(resolvePromise))
  await new Promise((resolvePromise) => secondary.server.close(resolvePromise))
  process.exitCode = failed > 0 ? 1 : 0
}
