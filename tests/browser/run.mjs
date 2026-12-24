#!/usr/bin/env node
// Real Chromium end-to-end checks for the Pencraft browser extension.
//
// Requirements:
//   - Playwright with Chromium installed (set PENCRAFT_PLAYWRIGHT to a folder
//     that has node_modules/playwright, or install playwright in the repo).
//   - In sandboxed Linux without system libraries, export LD_LIBRARY_PATH and
//     FONTCONFIG_FILE for the extracted libraries/fonts (see README.md).
//
// Run: node tests/browser/run.mjs
// Writes: tests/browser/results/latest.json and screenshots in docs/evidence/browser/.

import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..', '..')
const EXTENSION = join(ROOT, 'extension')
const FIXTURES = join(__dirname, 'fixtures')
const RESULTS_DIR = join(__dirname, 'results')
const EVIDENCE_DIR = join(ROOT, 'docs', 'evidence', 'browser')

// Helpers so this runs in a bare Linux sandbox with extracted libraries/fonts.
if (existsSync('/tmp/chromium-root/usr/lib/x86_64-linux-gnu') && !process.env.PENCRAFT_TEST_LIBS_READY) {
  process.env.LD_LIBRARY_PATH = ['/tmp/chromium-root/usr/lib/x86_64-linux-gnu', '/tmp/chromium-root/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH]
    .filter(Boolean)
    .join(':')
  if (existsSync('/tmp/fonts/fonts.conf') && !process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = '/tmp/fonts/fonts.conf'
  process.env.PENCRAFT_TEST_LIBS_READY = '1'
}

const { MockBridge, TEST_TOKEN, TEST_SNIPPETS } = await import('./bridge.mjs')
const { chromium } = loadPlaywright()

function loadPlaywright() {
  const candidates = [
    process.env.PENCRAFT_PLAYWRIGHT,
    '/tmp/pw',
    ROOT,
    __dirname,
  ].filter(Boolean)
  for (const base of candidates) {
    try {
      const pkg = base.endsWith('.json') ? base : join(base, 'package.json')
      const req = createRequire(pkg)
      return req('playwright')
    } catch {
      // Try the next location.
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

async function waitUntil(predicate, { timeout = 7000, interval = 50, label = 'condition' } = {}) {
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
  const seen = last instanceof Error ? last.message : JSON.stringify(last)
  throw new Error(`Timeout waiting for ${label} (last: ${seen})`)
}

async function scenario(name, fn) {
  console.log(`\n== ${name}`)
  try {
    await fn()
  } catch (error) {
    check(`${name}: completed`, false, error instanceof Error ? error.message.split('\n')[0] : String(error))
  }
}

function startFixtureServer(ref) {
  const mime = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' }
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname
    if (path === '/favicon.ico') {
      res.writeHead(204)
      res.end()
      return
    }
    const file = path === '/' ? 'standard.html' : path.slice(1)
    if (!/^[a-z0-9-]+\.html$/i.test(file)) {
      res.writeHead(404)
      res.end('not found')
      return
    }
    try {
      let body = readFileSync(join(FIXTURES, file), 'utf8')
      body = body.replaceAll('{{CROSS_ORIGIN}}', `http://localhost:${ref.crossPort}`)
      res.writeHead(200, { 'Content-Type': mime.html, 'Cache-Control': 'no-store' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end('not found')
    }
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject)
      resolve({ server, port: server.address().port })
    })
  })
}

function watchPage(page, errors) {
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error' && !/favicon/i.test(message.text())) errors.push(`console: ${message.text()}`)
  })
}

async function connectViaPopup(popupPage, sw, token, port) {
  const status = await sw.evaluate(({ token: t, port: p }) => chrome.storage.local.set({ token: t, port: p }), { token, port })
  void status
  await popupPage.waitForTimeout(400)
}

async function resetSiteState() {
  await sw.evaluate(() => chrome.storage.local.set({ pcOffSites: [], pcBubble: {} }))
  await sleep(300)
}

async function waitPickerFocused(page) {
  await waitUntil(
    () =>
      page.evaluate(() => {
        const host = document.querySelector('#pencraft-extension-root')
        const el = host?.shadowRoot?.activeElement
        return Boolean(el && el.closest?.('.picker') && el.tagName === 'INPUT')
      }),
    { label: 'snippet picker search focus' },
  )
}

const ref = { crossPort: 0 }
const primary = await startFixtureServer(ref)
const secondary = await startFixtureServer(ref)
ref.crossPort = secondary.port

mkdirSync(EVIDENCE_DIR, { recursive: true })
mkdirSync(RESULTS_DIR, { recursive: true })
const extManifest = JSON.parse(readFileSync(join(EXTENSION, 'manifest.json'), 'utf8'))
const bridge = new MockBridge({ port: 0 })
const bridgePort = await bridge.start()

let context
let userDir
let popupPage
let sw
let extensionId
const pageErrors = []

try {
  userDir = mkdtempSync(join(tmpdir(), 'pencraft-extension-test-'))
  context = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    viewport: { width: 1000, height: 760 },
  })
  sw = context.serviceWorkers()[0]
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15000 })
  extensionId = new URL(sw.url()).host
  const chromiumVersion = await (async () => {
    const probe = await context.newPage()
    const version = await probe.evaluate(() => navigator.userAgent)
    await probe.close()
    return version
  })()

  // -------------------------------------------------------------------------
  await scenario('Popup onboarding, token rejection and diagnostics', async () => {
    popupPage = await context.newPage()
    await popupPage.addInitScript(() => {
      window.__copied = []
      try {
        navigator.clipboard.writeText = async (text) => {
          window.__copied.push(String(text))
        }
      } catch {
        // The popup still reports a copy failure if this is read-only.
      }
    })
    watchPage(popupPage, pageErrors)
    await popupPage.goto(`chrome-extension://${extensionId}/popup.html`)
    await popupPage.waitForSelector('#token')
    await waitUntil(async () => (await popupPage.textContent('#statusText'))?.includes('Add the token'), { label: 'initial popup status' })
    check('popup shows the extension version', (await popupPage.textContent('#version')) === extManifest.version, await popupPage.textContent('#version'))
    check('popup starts without a saved token', (await popupPage.inputValue('#token')) === '')
    check('popup says the token is needed', (await popupPage.textContent('#statusText'))?.includes('Add the token'))

    // Wrong token: the bridge rejects the upgrade; the popup should say the token was rejected.
    const wrongToken = 'pctest_wrong_0000000000000000000000000000000000'
    await popupPage.fill('#token', wrongToken)
    await popupPage.fill('#port', String(bridgePort))
    await popupPage.click('#save')
    await waitUntil(() => bridge.authRejects >= 1, { label: 'rejected websocket upgrade' })
    await waitUntil(async () => /token was rejected/i.test((await popupPage.textContent('#statusText')) || ''), { label: 'rejected-token status' })
    check('wrong token is rejected by the bridge', bridge.authRejects >= 1 && bridge.totalConnections === 0, `rejects=${bridge.authRejects}`)
    check('popup explains a rejected token', /token was rejected/i.test((await popupPage.textContent('#statusText')) || ''), await popupPage.textContent('#statusText'))

    // Correct token.
    await popupPage.fill('#token', TEST_TOKEN)
    await popupPage.fill('#port', String(bridgePort))
    await popupPage.click('#save')
    await waitUntil(() => bridge.connections === 1, { label: 'bridge connection' })
    await waitUntil(async () => (await popupPage.textContent('#statusText'))?.includes(`Connected to Pencraft on port ${bridgePort}`), { label: 'connected popup status' })
    check('correct token connects through the popup form', bridge.connections === 1)
    check('popup shows the connected port', (await popupPage.textContent('#statusText'))?.includes(String(bridgePort)), await popupPage.textContent('#statusText'))

    // Diagnostics copy never includes the token.
    await popupPage.click('#diagnostics')
    await popupPage.waitForTimeout(150)
    const copied = await popupPage.evaluate(() => window.__copied || [])
    const diag = copied[0] || ''
    check('diagnostics copy produces a report', diag.length > 0, `${copied.length} clipboard write(s)`)
    check('diagnostics includes version and port', diag.includes(`Pencraft browser extension ${extManifest.version}`) && diag.includes(`Bridge port: ${bridgePort}`))
    check('diagnostics never includes the bridge token', !diag.includes(TEST_TOKEN) && !diag.includes('pctest_'))
    check('popup reports diagnostics copied', (await popupPage.textContent('#message'))?.includes('Diagnostics copied'), await popupPage.textContent('#message'))
    await popupPage.screenshot({ path: join(EVIDENCE_DIR, 'popup.png') })
  })

  // -------------------------------------------------------------------------
  await scenario('Standard inputs: underlines, hover card, accept, dismiss, dictionary, snippets and AI preview', async () => {
    await resetSiteState()
    const page = await context.newPage()
    watchPage(page, pageErrors)
    await page.goto(`http://127.0.0.1:${primary.port}/standard.html`)
    await waitUntil(() => bridge.connections === 1, { label: 'bridge connection' })
    await page.click('#notes')
    await page.keyboard.type('Teh quick brown fox jump over the lazy dog.')
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '2', { label: 'bubble count 2' })
    const firstCheck = bridge.checkMessages().at(-1)
    check('textarea text is sent to the local bridge', firstCheck?.text === 'Teh quick brown fox jump over the lazy dog.')
    check('bubble shows both suggestions', (await page.locator('.bcount').textContent()) === '2')
    check('underlines are drawn for spelling and grammar', (await page.locator('.ul.Spelling').count()) === 1 && (await page.locator('.ul.Grammar').count()) === 1)
    check('tone badge appears for the mock tone', (await page.locator('.tone-badge').count()) === 1 && ((await page.locator('.tone-badge').innerText()) || '').includes('Friendly'))
    check('one overlay host and one bubble (no duplicate overlay)', (await page.locator('#pencraft-extension-root').count()) === 1 && (await page.locator('.bwrap').count()) === 1)

    // Hover the first underline to open the fix card.
    const underline = page.locator('.ul.Spelling').first()
    const box = await underline.boundingBox()
    if (!box) throw new Error('Spelling underline has no bounding box')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForSelector('.card', { timeout: 5000 })
    const cardText = (await page.locator('.card').innerText()).replace(/\s+/g, ' ')
    check('hover card shows the spelling fix', cardText.includes('Teh') && cardText.includes('The') && cardText.includes('Spelling'), cardText.slice(0, 90))
    check('hover card has Accept, Dismiss and Add to dictionary', cardText.includes('Accept') && cardText.includes('Dismiss') && cardText.includes('Add to dictionary'))
    await page.screenshot({ path: join(EVIDENCE_DIR, 'fix-card.png') })
    await page.locator('.card').getByRole('button', { name: 'Accept', exact: true }).click()
    await waitUntil(async () => (await page.inputValue('#notes')) === 'The quick brown fox jump over the lazy dog.', { label: 'accepted fix in textarea' })
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '1', { label: 'bubble count 1' })
    await waitUntil(() => bridge.messagesOfType('fix_accepted').length === 1, { label: 'fix_accepted message' })
    check('Accept replaces only the target span', (await page.inputValue('#notes')) === 'The quick brown fox jump over the lazy dog.')
    check('Accept reports one spelling fix to the bridge', bridge.messagesOfType('fix_accepted')[0]?.count === 1 && bridge.messagesOfType('fix_accepted')[0]?.category === 'Spelling')
    await waitUntil(async () => (await page.locator('.card').count()) === 0, { label: 'card closes after accept' })

    // Hover the second underline and dismiss.
    const grammar = page.locator('.ul.Grammar').first()
    const gbox = await grammar.boundingBox()
    if (!gbox) throw new Error('Grammar underline has no bounding box')
    await page.mouse.move(gbox.x + gbox.width / 2, gbox.y + gbox.height / 2)
    await page.waitForSelector('.card', { timeout: 5000 })
    const grammarCard = (await page.locator('.card').innerText()).replace(/\s+/g, ' ')
    check('hover card shows the grammar fix', grammarCard.includes('jump') && grammarCard.includes('jumps'), grammarCard.slice(0, 90))
    await page.locator('.card').getByRole('button', { name: 'Dismiss', exact: true }).click()
    await waitUntil(async () => (await page.locator('.bcount').count()) === 0, { label: 'bubble count cleared after dismiss' })
    check('Dismiss hides the suggestion without changing text', (await page.inputValue('#notes')) === 'The quick brown fox jump over the lazy dog.')
    check('Dismiss does not report a fix', bridge.messagesOfType('fix_accepted').length === 1)

    // Type again, then use the bubble review panel and add a word to the dictionary.
    await page.keyboard.type(' recieve')
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '1', { label: 'spelling suggestion after typing' })
    await page.locator('.btile').click()
    await waitUntil(async () => (await page.locator('.assist.open').count()) === 1, { label: 'assist panel opens' })
    const assistText = (await page.locator('.assist').innerText()).replace(/\s+/g, ' ')
    check('bubble opens the review panel with suggestions', assistText.includes('Review suggestions') && assistText.includes('recieve') && assistText.includes('receive'), assistText.slice(0, 120))
    await page.screenshot({ path: join(EVIDENCE_DIR, 'assist-panel.png') })
    await page.locator('.assist .a-list .row').first().getByRole('button', { name: 'Add to dictionary', exact: true }).click()
    await waitUntil(() => bridge.messagesOfType('add_dictionary').some((m) => m.word === 'recieve'), { label: 'add_dictionary message' })
    await waitUntil(async () => (await page.locator('.bcount').count()) === 0, { label: 'dictionary word removes suggestion' })
    check('Add to dictionary sends the word and clears the suggestion', bridge.messagesOfType('add_dictionary').at(-1)?.word === 'recieve')
    await page.locator('.assist .x').click().catch(() => {})

    // Sentence fix-all in an input.
    await page.fill('#subject', '')
    await page.click('#subject')
    await page.keyboard.type('Teh quick fox jump.')
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '2', { label: 'two issues in subject input' })
    await page.locator('.btile').click()
    await waitUntil(async () => (await page.locator('.assist.open').count()) === 1, { label: 'assist opens for subject' })
    const subjectAssist = (await page.locator('.assist').innerText()).replace(/\s+/g, ' ')
    check('review panel groups fixes in one sentence', subjectAssist.includes('2 fixes in this sentence') && subjectAssist.includes('Fix sentence (2)'), subjectAssist.slice(0, 160))
    await page.locator('.assist .a-list .row').first().getByRole('button', { name: 'Fix sentence (2)', exact: true }).click()
    await waitUntil(async () => (await page.inputValue('#subject')) === 'The quick fox jumps.', { label: 'sentence fixes applied' })
    await waitUntil(() => bridge.messagesOfType('fix_accepted').some((m) => m.count === 2), { label: 'two-fix report' })
    check('Fix sentence applies both fixes in one step', (await page.inputValue('#subject')) === 'The quick fox jumps.')
    check('Fix sentence reports two fixes', bridge.messagesOfType('fix_accepted').some((m) => m.count === 2))

    // AI draft preview before replacing the field.
    await waitUntil(async () => (await page.locator('.assist.open').count()) === 1, { label: 'assist stays open' })
    await page.locator('.assist .a-ask textarea').fill('Make it shorter')
    await page.locator('.assist .a-send').click()
    await waitUntil(() => bridge.messagesOfType('write').length === 1, { label: 'write request' })
    await waitUntil(async () => (await page.locator('.assist .a-draft').isVisible().catch(() => false)), { label: 'AI draft preview' })
    const draftText = await page.locator('.assist .a-draft-text').innerText()
    check('AI draft is previewed before it replaces text', draftText === bridge.writeReply && (await page.inputValue('#subject')) === 'The quick fox jumps.', draftText)
    await page.locator('.assist').getByRole('button', { name: 'Replace text', exact: true }).click()
    await waitUntil(async () => (await page.inputValue('#subject')) === bridge.writeReply, { label: 'AI draft replaces field' })
    check('AI draft replaces the field only after confirming', (await page.inputValue('#subject')) === bridge.writeReply)

    // Snippet picker and symbol auto-expand.
    await page.click('#search')
    await page.keyboard.type('\\')
    await waitUntil(async () => (await page.locator('.picker').count()) === 1, { label: 'snippet picker' })
    check('backslash opens the snippet picker', (await page.locator('.picker-item').count()) === TEST_SNIPPETS.length)
    await waitPickerFocused(page)
    await page.keyboard.press('Escape')
    await waitUntil(async () => (await page.locator('.picker').count()) === 0, { label: 'snippet picker closes' })
    check('Escape closes the picker and restores the backslash', (await page.inputValue('#search')) === '\\', JSON.stringify(await page.inputValue('#search')))
    await page.fill('#search', '')
    await page.keyboard.type('\\')
    await waitUntil(async () => (await page.locator('.picker').count()) === 1, { label: 'snippet picker again' })
    await waitPickerFocused(page)
    await page.keyboard.type('sig')
    await waitUntil(async () => (await page.locator('.picker-item').count()) === 1, { label: 'filtered snippet' })
    check('typing filters the snippet picker', ((await page.locator('.picker-item').innerText()) || '').includes('sig'))
    await page.keyboard.press('Enter')
    await waitUntil(async () => (await page.inputValue('#search')) === 'Best regards, Maya', { label: 'snippet inserted' })
    check('Enter inserts the chosen snippet', (await page.inputValue('#search')) === 'Best regards, Maya')

    await page.fill('#subject', '')
    await page.click('#subject')
    await page.keyboard.type('Hello ;shrug')
    await waitUntil(async () => (await page.inputValue('#subject')) === 'Hello Noted, thank you.', { label: 'symbol snippet expansion' })
    check('symbol snippets expand as you type', (await page.inputValue('#subject')) === 'Hello Noted, thank you.')

    // Tone preference toggle from the popup (the badge shows beside the taller textarea).
    await page.click('#notes')
    await waitUntil(async () => (await page.locator('.tone-badge').count()) === 1, { label: 'tone badge visible' })
    await popupPage.uncheck('#showTone')
    await popupPage.click('#save')
    await waitUntil(async () => (await page.locator('.tone-badge').count()) === 0, { label: 'tone badge hidden' })
    check('tone indicator can be turned off from the popup', (await page.locator('.tone-badge').count()) === 0)
    await popupPage.check('#showTone')
    await popupPage.click('#save')
    await waitUntil(async () => (await page.locator('.tone-badge').count()) === 1, { label: 'tone badge restored' })
    check('tone indicator can be turned back on', (await page.locator('.tone-badge').count()) === 1)

    // Turn off on this site, then re-enable from the popup.
    await page.locator('.bwrap').hover()
    await page.locator('.bctl').first().click()
    await waitUntil(async () => (await page.locator('.btile').count()) === 0, { label: 'site turned off' })
    const offSites = await sw.evaluate(() => chrome.storage.local.get(['pcOffSites']))
    check('turning off a site hides the bubble and saves the site', Array.isArray(offSites.pcOffSites) && offSites.pcOffSites.includes('127.0.0.1'), JSON.stringify(offSites.pcOffSites))
    await waitUntil(async () => (await popupPage.locator('#offSites').isVisible().catch(() => false)), { label: 'popup lists off site' })
    check('popup lists the site that was turned off', ((await popupPage.locator('#offList').innerText()) || '').includes('127.0.0.1'))
    await popupPage.locator('#offList').getByRole('button', { name: 'Turn on', exact: true }).click()
    await waitUntil(async () => {
      const data = await sw.evaluate(() => chrome.storage.local.get(['pcOffSites']))
      return Array.isArray(data.pcOffSites) && !data.pcOffSites.includes('127.0.0.1')
    }, { label: 'site re-enabled' })
    await page.click('#subject')
    await waitUntil(async () => (await page.locator('.btile').count()) === 1, { label: 'bubble returns after re-enable' })
    check('turning the site back on restores the bubble', (await page.locator('.btile').count()) === 1)

    // Drag the bubble: position is saved per site.
    await page.waitForTimeout(350)
    const tbox = await waitUntil(
      async () => {
        const box = await page.locator('.btile').boundingBox().catch(() => null)
        return box && box.width > 10 && box.height > 10 ? box : null
      },
      { label: 'bubble box for drag' },
    )
    await page.mouse.move(tbox.x + tbox.width / 2, tbox.y + tbox.height / 2)
    await page.mouse.down()
    await page.mouse.move(tbox.x + tbox.width / 2 + 50, tbox.y + tbox.height / 2 + 28, { steps: 5 })
    await page.mouse.up()
    await waitUntil(async () => {
      const data = await sw.evaluate(() => chrome.storage.local.get(['pcBubble']))
      return data.pcBubble && data.pcBubble['127.0.0.1']
    }, { label: 'saved bubble position' })
    const pos = await sw.evaluate(() => chrome.storage.local.get(['pcBubble']))
    check('dragging the bubble saves its position for the site', Boolean(pos.pcBubble?.['127.0.0.1']), JSON.stringify(pos.pcBubble?.['127.0.0.1']))
    await sw.evaluate(() => chrome.storage.local.set({ pcBubble: {} }))
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Contenteditable: apply, sentence grouping, ghost text and snippets', async () => {
    await resetSiteState()
    const page = await context.newPage()
    watchPage(page, pageErrors)
    await page.goto(`http://127.0.0.1:${primary.port}/contenteditable.html`)
    await page.click('#editor')
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '2', { label: 'contenteditable count 2' })
    await page.locator('.btile').click()
    await waitUntil(async () => (await page.locator('.assist.open').count()) === 1, { label: 'contenteditable assist' })
    const row = page.locator('.assist .a-list .row').first()
    await row.getByRole('button', { name: 'Accept', exact: true }).click()
    await waitUntil(async () => (await page.locator('#editor').innerText()) === 'The quick brown fox jump over the lazy dog.', { label: 'first contenteditable fix' })
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '1', { label: 'contenteditable count 1' })
    check('contenteditable accept changes only the first span', (await page.locator('#editor').innerText()) === 'The quick brown fox jump over the lazy dog.')
    await page.locator('.assist .a-list .row').first().getByRole('button', { name: 'Accept', exact: true }).click()
    await waitUntil(async () => (await page.locator('#editor').innerText()) === 'The quick brown fox jumps over the lazy dog.', { label: 'second contenteditable fix' })
    check('contenteditable accept applies the remaining fix', (await page.locator('#editor').innerText()) === 'The quick brown fox jumps over the lazy dog.')
    check('contenteditable fixes reported to the bridge', bridge.messagesOfType('fix_accepted').filter((m) => m.count === 1).length >= 3)

    // Backslash does not open the snippet picker in contenteditable.
    await page.click('#editor')
    await page.keyboard.press('End')
    await page.keyboard.type(' \\')
    await page.waitForTimeout(500)
    check('snippets do not expand in contenteditable', (await page.locator('.picker').count()) === 0)

    // Ghost/placeholder text is excluded from the checked text.
    bridge.clearMessages()
    await page.click('#ghost-real')
    await page.keyboard.press('End')
    await page.keyboard.type(' Teh')
    await waitUntil(() => bridge.checkMessages().some((m) => (m.text || '').includes('Teh')), { label: 'ghost composer check' })
    const ghostCheck = bridge.checkMessages().at(-1)?.text || ''
    check('ghost/placeholder text is not read or sent', !ghostCheck.includes('CANARY_GHOST') && ghostCheck.includes('Write here. Teh'), JSON.stringify(ghostCheck))
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '1', { label: 'ghost composer issue' })
    check('real text in the ghost composer is still checked', (await page.locator('.bcount').textContent()) === '1')
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Secure and protected fields never reach the bridge', async () => {
    await resetSiteState()
    const page = await context.newPage()
    watchPage(page, pageErrors)
    await page.goto(`http://127.0.0.1:${primary.port}/secure.html`)
    await page.click('#normal')
    await page.keyboard.type('Teh quick fox jump')
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '2', { label: 'control field check' })
    check('control text field is still checked', bridge.checkMessages().some((m) => (m.text || '').includes('Teh quick fox jump')))

    const sensitive = ['pw', 'otp', 'card', 'cardname', 'cardplain', 'cvvplain', 'otpplain', 'passplain', 'ro', 'dis', 'rota', 'ariaro', 'ariadis']
    for (const id of sensitive) {
      bridge.clearMessages()
      const locator = page.locator(`#${id}`)
      await locator.click({ force: true }).catch(() => {})
      await locator.focus().catch(() => {})
      const canary = `CANARY_SECURE_${id.toUpperCase()}_7Q2Z`
      await page.keyboard.type(` Teh ${canary}`, { delay: 5 }).catch(() => {})
      await page.waitForTimeout(620)
      const leaks = bridge.checkMessages().filter((m) => (m.text || '').includes(canary) || (m.text || '').includes('Teh'))
      const bubble = await page.locator('.btile').count()
      check(`protected field #${id} is not checked`, leaks.length === 0 && bubble === 0, leaks.length ? `leaked: ${leaks[0].text?.slice(0, 40)}` : bubble ? `bubble=${bubble}` : 'no bridge message, no bubble')
    }
    const allChecks = bridge.checkMessages().filter((m) => (m.text || '').includes('CANARY_SECURE'))
    check('no canary from protected fields reached the bridge', allChecks.length === 0, `${allChecks.length} message(s)`)
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Hostile page cannot forge suggestions or read the token', async () => {
    await resetSiteState()
    const page = await context.newPage()
    watchPage(page, pageErrors)
    await page.goto(`http://127.0.0.1:${primary.port}/hostile.html`)
    await page.waitForTimeout(400)
    const hostile = await page.evaluate(() => window.__hostile || null)
    check('page cannot reach chrome.runtime', !hostile?.hasRuntime || hostile?.statusReply == null, JSON.stringify(hostile))
    check('page storage has no token', !JSON.stringify(hostile).includes(TEST_TOKEN))
    const shadowHtml = await page.evaluate(() => document.querySelector('#pencraft-extension-root')?.shadowRoot?.innerHTML || '')
    check('overlay DOM does not contain the token', !shadowHtml.includes(TEST_TOKEN) && !shadowHtml.includes('pctest_'))
    await page.click('#notes')
    await page.keyboard.type('SAFE Teh text')
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '1', { label: 'real suggestion count' })
    await page.locator('.btile').click()
    await waitUntil(async () => (await page.locator('.assist.open').count()) === 1, { label: 'assist opens on hostile page' })
    const assistText = (await page.locator('.assist').innerText()).replace(/\s+/g, ' ')
    check('forged page messages do not create suggestions', assistText.includes('Teh') && assistText.includes('The') && !assistText.includes('PWNED'), assistText.slice(0, 140))
    await page.locator('.assist .a-list .row').first().getByRole('button', { name: 'Accept', exact: true }).click()
    await waitUntil(async () => (await page.inputValue('#notes')) === 'SAFE The text', { label: 'real fix applied' })
    await page.waitForTimeout(500)
    check('forged messages do not change the applied fix', (await page.inputValue('#notes')) === 'SAFE The text' && (await page.locator('.bcount').count()) === 0)
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Iframes: same-origin and cross-origin editable fields', async () => {
    await resetSiteState()
    const page = await context.newPage()
    watchPage(page, pageErrors)
    await page.goto(`http://127.0.0.1:${primary.port}/iframe-host.html`)
    await page.click('#hostnotes')
    await page.keyboard.type('Teh host')
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '1', { label: 'host frame check' })

    const same = page.frameLocator('#same')
    await same.locator('#frame-notes').click()
    await page.keyboard.type('Teh jump frame')
    await waitUntil(async () => (await same.locator('.bcount').textContent().catch(() => '')) === '2', { label: 'same-origin iframe count' })
    check('same-origin iframe field is checked', bridge.checkMessages().some((m) => (m.text || '').includes('Teh jump frame')))
    await same.locator('.btile').click()
    await waitUntil(async () => (await same.locator('.assist.open').count()) === 1, { label: 'same-origin iframe assist' })
    await same.locator('.assist .a-list .row').first().getByRole('button', { name: 'Accept', exact: true }).click()
    await waitUntil(async () => (await same.locator('#frame-notes').inputValue()) === 'The jump frame', { label: 'same-origin iframe fix' })
    check('same-origin iframe fixes apply in place', (await same.locator('#frame-notes').inputValue()) === 'The jump frame')
    await same.locator('.assist .x').click().catch(() => {})

    const cross = page.frameLocator('#cross')
    await cross.locator('#frame-notes').click()
    await page.keyboard.type('recieve cross')
    await waitUntil(async () => (await cross.locator('.bcount').textContent().catch(() => '')) === '1', { label: 'cross-origin iframe count' })
    check('cross-origin iframe field is checked', bridge.checkMessages().some((m) => (m.text || '').includes('recieve cross')))
    check('cross-origin iframe gets its own bubble', (await cross.locator('.btile').count()) === 1)
    await page.close()
  })

  // -------------------------------------------------------------------------
  await scenario('Bridge restart and reconnect', async () => {
    await resetSiteState()
    const initialConnections = bridge.totalConnections
    await bridge.stop()
    await waitUntil(async () => /not reachable|Is the app open/i.test((await popupPage.textContent('#statusText')) || ''), { timeout: 7000, label: 'popup shows bridge offline' })
    check('popup reports the bridge as unreachable when the app closes', /not reachable|Is the app open/i.test((await popupPage.textContent('#statusText')) || ''), await popupPage.textContent('#statusText'))
    await sleep(600)
    await bridge.start(bridgePort)
    await waitUntil(() => bridge.connections === 1, { timeout: 9000, label: 'reconnect to restarted bridge' })
    await waitUntil(async () => (await popupPage.textContent('#statusText'))?.includes(`Connected to Pencraft on port ${bridgePort}`), { timeout: 7000, label: 'popup shows reconnected' })
    check('extension reconnects after the bridge restarts', bridge.connections === 1 && bridge.totalConnections > initialConnections, `connections=${bridge.totalConnections}`)
    const page = await context.newPage()
    watchPage(page, pageErrors)
    await page.goto(`http://127.0.0.1:${primary.port}/standard.html`)
    await page.click('#notes')
    await page.keyboard.type('Teh again')
    await waitUntil(async () => (await page.locator('.bcount').textContent().catch(() => '')) === '1', { label: 'checks resume after reconnect' })
    check('checks resume after reconnect', (await page.locator('.bcount').textContent()) === '1')
    check('still one overlay after reconnect', (await page.locator('#pencraft-extension-root').count()) === 1 && (await page.locator('.bwrap').count()) === 1)
    await page.close()
  })

  check('no uncaught page errors in any fixture', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))

  mkdirSync(EVIDENCE_DIR, { recursive: true })
  mkdirSync(RESULTS_DIR, { recursive: true })
  const summary = {
    generatedAt: new Date().toISOString(),
    environment: {
      chromium: chromiumVersion,
      extensionVersion: extManifest.version,
      playwright: 'see tests/browser/README.md',
      platform: process.platform,
      note: 'Headless Chromium loaded the unpacked extension with --load-extension. Mock local bridge on 127.0.0.1. Synthetic text only.',
    },
    totals: { checks: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length },
    results,
  }
  writeFileSync(join(RESULTS_DIR, 'latest.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log(`\n${summary.totals.passed}/${summary.totals.checks} checks passed; ${summary.totals.failed} failed. Results: tests/browser/results/latest.json`)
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
  await new Promise((resolve) => primary.server.close(resolve))
  await new Promise((resolve) => secondary.server.close(resolve))
  process.exitCode = failed > 0 ? 1 : 0
}
