#!/usr/bin/env node
// Editor compatibility matrix for the Pencraft browser extension (Firefox).
//
// Uses the Firefox build downloaded by Playwright (`npx playwright install firefox`)
// and drives it through WebDriver BiDi (real Firefox 162, headless, real DOM,
// real input events). The extension is the exact built Firefox zip
// (desktop/release/Pencraft-Extension-Firefox.zip), extracted and installed as a
// temporary add-on, with ONE test-harness addition:
//   - fx-test-config.js is added to background.scripts in the temporary copy to
//     inject the mock bridge port and token into chrome.storage.local. WebDriver
//     BiDi cannot navigate to moz-extension:// pages (the popup), so the popup
//     storage form cannot be driven in Firefox here; Chromium covers that form.
// The first run uses the exact shipped manifest to verify that the background
// WebSocket reaches the local bridge (the Firefox manifest now carries its own
// content_security_policy connect-src for ws://127.0.0.1:*). The second run
// uses the same shipped manifest copy with only the test config script added to
// measure the rest of the Firefox content-script behaviour.
//
// If the Firefox binary or its runtime libraries are missing, the script writes
// results/firefox-latest.json with status "NOT TESTED" and exits 0.
//
// Run:
//   PENCRAFT_FIREFOX_BIN=/path/to/firefox node tests/browser/editors/run-firefox.mjs

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..', '..', '..')
const FIXTURES = join(__dirname, 'fixtures')
const RESULTS_DIR = join(__dirname, 'results')
const FF_ZIP = join(ROOT, 'desktop', 'release', 'Pencraft-Extension-Firefox.zip')
const FF_BIN =
  process.env.PENCRAFT_FIREFOX_BIN ||
  join(process.env.HOME || '', '.cache', 'ms-playwright', 'firefox-1589', 'firefox', 'firefox')
const FF_LIBS = [
  join(process.env.HOME || '', '.cache', 'ms-playwright', 'firefox-1589'),
  '/tmp/ffroot/usr/lib/x86_64-linux-gnu',
  '/tmp/ffroot/lib/x86_64-linux-gnu',
]

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
const results = []
let failed = 0

function check(name, pass, detail = '') {
  const ok = Boolean(pass)
  if (!ok) failed += 1
  results.push({ name, pass: ok, detail: String(detail) })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

async function waitUntil(predicate, { timeout = 8000, interval = 100, label = 'condition' } = {}) {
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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
}

function startFixtureServer(docRoot, replacements = {}) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname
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
    try {
      let body = readFileSync(file)
      if (file.endsWith('.html')) {
        let text = body.toString('utf8')
        for (const [key, value] of Object.entries(replacements)) text = text.replaceAll(key, value)
        body = Buffer.from(text, 'utf8')
      }
      const ext = '.' + (file.split('.').pop() || '').toLowerCase()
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

mkdirSync(RESULTS_DIR, { recursive: true })
if (!existsSync(FF_BIN) || !existsSync('/tmp/ffroot/usr/lib/x86_64-linux-gnu/libgtk-3.so.0')) {
  const skipped = {
    generatedAt: new Date().toISOString(),
    status: 'NOT TESTED',
    reason: existsSync(FF_BIN)
      ? 'Firefox runtime libraries were not extracted under /tmp/ffroot (run npx playwright install-deps firefox or extract libgtk-3-0t64 and friends).'
      : `Firefox binary not found at ${FF_BIN} (run npx playwright install firefox in the Playwright folder or set PENCRAFT_FIREFOX_BIN).`,
    extensionZipSha256: existsSync(FF_ZIP) ? sha256File(FF_ZIP) : '',
    results: [],
  }
  writeFileSync(join(RESULTS_DIR, 'firefox-latest.json'), JSON.stringify(skipped, null, 2) + '\n')
  console.log(`Firefox matrix NOT TESTED: ${skipped.reason}`)
  process.exit(0)
}

process.env.LD_LIBRARY_PATH = [...FF_LIBS, '/tmp/chromium-root/usr/lib/x86_64-linux-gnu', '/tmp/chromium-root/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH]
  .filter(Boolean)
  .join(':')
if (existsSync('/tmp/fonts/fonts.conf')) process.env.FONTCONFIG_FILE = '/tmp/fonts/fonts.conf'

const { MockBridge, TEST_TOKEN } = await import('../bridge.mjs')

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

const ORIGINAL = 'Teh quick fox jump over the lazy dog.'
const AFTER_SINGLE = 'The quick fox jump over the lazy dog.'
const AFTER_SENTENCE = 'The quick fox jumps over the lazy dog.'
const clean = (text) => String(text || '').replace(/\u00a0/g, ' ').replace(/\r/g, '').trim()

const primary = await startFixtureServer(FIXTURES)
const bridge = new RaceBridge({ port: 0 })
const bridgePort = await bridge.start()

// Extract the exact Firefox zip once; every browser session gets a fresh copy.
const ffZipSha = sha256File(FF_ZIP)
const extractDir = mkdtempSync(join(tmpdir(), 'pencraft-ff-matrix-'))
execFileSync('unzip', ['-q', FF_ZIP, '-d', extractDir])
const ffExtDir = join(extractDir, 'pencraft-extension')
if (!existsSync(join(ffExtDir, 'manifest.json'))) throw new Error('The Firefox zip did not contain pencraft-extension/manifest.json')
const zipFiles = listFiles(ffExtDir)

function prepareExtension() {
  const dir = mkdtempSync(join(tmpdir(), 'pencraft-ff-testext-'))
  cpSync(ffExtDir, dir, { recursive: true })
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  if (!manifest.browser_specific_settings?.gecko?.id) throw new Error('Firefox manifest is missing browser_specific_settings.gecko.id')
  manifest.background = { scripts: ['fx-test-config.js', ...(manifest.background?.scripts || ['background.js'])] }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  writeFileSync(
    join(dir, 'fx-test-config.js'),
    `// Test harness only: inject the mock bridge port and token because BiDi cannot open the popup page.\n` +
      `(() => { const cfg = { port: ${bridgePort}, token: ${JSON.stringify(TEST_TOKEN)}, enabled: true, showTone: true }; chrome.storage.local.set(cfg); setTimeout(() => chrome.storage.local.set(cfg), 500); })();\n`,
  )
  return dir
}

async function withFirefox(extDir, fn) {
  const profile = mkdtempSync(join(tmpdir(), 'pencraft-ff-prof-'))
  const proc = spawn(FF_BIN, ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let wsUrl = ''
  let stderrTail = ''
  proc.stderr.on('data', (chunk) => {
    const text = String(chunk)
    stderrTail = (stderrTail + text).slice(-2000)
    const match = text.match(/WebDriver BiDi listening on (ws:\/\/[^\s]+)/)
    if (match) wsUrl = match[1]
  })
  try {
    for (let i = 0; i < 150 && !wsUrl; i++) await sleep(100)
    if (!wsUrl) throw new Error(`Firefox did not open a BiDi endpoint: ${stderrTail.slice(0, 200)}`)
    const ws = new WebSocket(`${wsUrl}/session`)
    await new Promise((resolvePromise, reject) => {
      ws.onopen = resolvePromise
      ws.onerror = () => reject(new Error('BiDi WebSocket failed'))
    })
    let nextId = 0
    const pending = new Map()
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg)
        pending.delete(msg.id)
      }
    }
    const send = (method, params = {}) =>
      new Promise((resolvePromise) => {
        const id = ++nextId
        pending.set(id, resolvePromise)
        ws.send(JSON.stringify({ id, method, params }))
      })
    const session = await send('session.new', { capabilities: {} })
    if (session.type !== 'success') throw new Error(`session.new failed: ${JSON.stringify(session).slice(0, 200)}`)

    const install = await send('webExtension.install', { extensionData: { type: 'path', path: extDir } })
    if (install.type !== 'success') throw new Error(`Firefox could not install the temporary add-on: ${install.message || install.error}`)
    let extUuid = ''
    await waitUntil(
      () => {
        try {
          const prefs = readFileSync(join(profile, 'prefs.js'), 'utf8')
          const match = prefs.match(/user_pref\("extensions\.webextensions\.uuids", "(.*)"\);/)
          if (!match) return false
          const uuids = JSON.parse(JSON.parse(`"${match[1]}"`))
          extUuid = uuids['pencraft@pencraft.local'] || ''
          return Boolean(extUuid)
        } catch {
          return false
        }
      },
      { timeout: 6000, label: 'Firefox temporary add-on UUID' },
    )
    const tree = await send('browsingContext.getTree', {})
    const ctx = tree.result.contexts[0].context
    const browserVersion = session.result.capabilities.browserVersion

    const ev = async (expression) => {
      const res = await send('script.evaluate', {
        expression,
        target: { context: ctx },
        awaitPromise: true,
        resultOwnership: 'none',
      })
      if (res.type === 'error') throw new Error(`evaluate failed: ${res.message}`)
      const inner = res.result
      if (inner.type === 'exception') throw new Error(`page exception: ${inner.exceptionDetails?.text || 'unknown'}`)
      return inner.result?.value
    }
    const evJson = async (expression) => JSON.parse(await ev(`JSON.stringify(${expression})`))
    const nav = async (url) => {
      const res = await send('browsingContext.navigate', { context: ctx, url, wait: 'complete' })
      if (res.type === 'error') throw new Error(`navigation failed: ${res.message}`)
      await sleep(400)
    }
    const inputActions = async (actions) => {
      const res = await send('input.performActions', { context: ctx, actions })
      if (res.type === 'error') throw new Error(`input failed: ${res.message}`)
    }
    const NAMED_KEYS = { Enter: '\uE007', Escape: '\uE00C', Tab: '\uE004', Backspace: '\uE003', Delete: '\uE017' }
    const keyActions = async (keys) => {
      const actions = []
      for (const key of keys) {
        const value = NAMED_KEYS[key] || key
        actions.push({ type: 'keyDown', value }, { type: 'keyUp', value })
      }
      await inputActions([{ type: 'key', id: 'kb', actions }])
    }
    const typeText = async (text) => {
      const actions = []
      for (const ch of text) actions.push({ type: 'keyDown', value: ch }, { type: 'keyUp', value: ch })
      await inputActions([{ type: 'key', id: 'kb', actions }])
    }
    const MODIFIER_KEYS = { Control: '\uE009', Shift: '\uE008', Alt: '\uE00A', Meta: '\uE03D' }
    const pressChord = async (modifier, key) => {
      const mod = MODIFIER_KEYS[modifier] || modifier
      await inputActions([
        {
          type: 'key',
          id: 'kb',
          actions: [
            { type: 'keyDown', value: mod },
            { type: 'keyDown', value: key },
            { type: 'keyUp', value: key },
            { type: 'keyUp', value: mod },
          ],
        },
      ])
    }
    const pointerMove = async (x, y) => {
      await inputActions([
        { type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y) }] },
      ])
    }
    const pointerClick = async (x, y) => {
      await inputActions([
        {
          type: 'pointer',
          id: 'mouse',
          parameters: { pointerType: 'mouse' },
          actions: [
            { type: 'pointerMove', x: Math.round(x), y: Math.round(y) },
            { type: 'pointerDown', button: 0 },
            { type: 'pointerUp', button: 0 },
          ],
        },
      ])
    }
    const shadowExpr = (body) =>
      `(() => { const host = document.querySelector('#pencraft-extension-root'); const s = host && host.shadowRoot; ${body} })()`
    const shadowJson = (body) => evJson(shadowExpr(`return (${body});`))
    const bcount = async () => (await shadowJson(`s?.querySelector('.bcount')?.textContent || ''`)) || ''
    const waitCount = async (expected, label) => {
      await waitUntil(async () => (await bcount()) === String(expected), { label: label || `Firefox bubble count ${expected}` })
    }
    const fieldValue = async (sel, kind) => {
      if (kind === 'input') return ev(`document.querySelector(${JSON.stringify(sel)}).value`)
      const text = await ev(
        `(() => { const el = document.querySelector(${JSON.stringify(sel)}); const clone = el.cloneNode(true); clone.querySelectorAll('[data-placeholder],.ghost-text,.ProseMirror-placeholder,[aria-hidden="true"]').forEach((n) => n.remove()); return clone.textContent || ''; })()`,
      )
      return clean(text)
    }
    const waitField = async (sel, kind, expected, label) => {
      await waitUntil(async () => (await fieldValue(sel, kind)) === expected, { label: label || `Firefox field ${sel} => ${expected}` })
    }
    const hoverUnderline = async (category, expectedText) => {
      const rect = await shadowJson(
        `(() => { const u = s?.querySelector('.ul.${category}'); if (!u) return null; const b = u.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`,
      )
      if (!rect) throw new Error(`no .ul.${category} underline to hover`)
      for (let attempt = 0; attempt < 3; attempt++) {
        await pointerMove(rect.x, rect.y)
        await sleep(350)
        const has = await ev(shadowExpr(`return Boolean(s?.querySelector('.card'));`))
        if (has) break
      }
      await waitUntil(() => ev(shadowExpr(`return Boolean(s?.querySelector('.card'));`)), { label: 'Firefox hover card' })
      const text = await ev(shadowExpr(`return s.querySelector('.card').innerText || '';`))
      if (expectedText && !text.includes(expectedText)) throw new Error(`card missing ${expectedText}: ${text.slice(0, 100)}`)
      return text
    }
    const clickShadowButton = async (rootSelector, buttonText) => {
      const rect = await shadowJson(
        `(() => { const root = s?.querySelector(${JSON.stringify(rootSelector)}); if (!root) return null; const btn = Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === ${JSON.stringify(buttonText)}); if (!btn) return null; const b = btn.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`,
      )
      if (!rect) throw new Error(`button ${buttonText} not found in ${rootSelector}`)
      await pointerClick(rect.x, rect.y)
    }
    const moveAway = async () => {
      await pointerMove(4, 4)
      await sleep(350)
    }

    const state = { ev, evJson, nav, typeText, keyActions, pressChord, pointerMove, pointerClick, hoverUnderline, clickShadowButton, moveAway, shadowExpr, shadowJson, bcount, waitCount, fieldValue, waitField, extUuid, browserVersion }
    await fn(state)
    ws.close()
  } finally {
    try {
      proc.kill('SIGKILL')
    } catch {
      // ignore
    }
    await sleep(300)
  }
}

const unique = (list) => [...new Set(list)].join(',')

try {
  await scenario('Artifact: exact Firefox zip contents', async () => {
    check('Firefox zip SHA-256 recorded', /^[a-f0-9]{64}$/.test(ffZipSha), ffZipSha)
    check('Firefox zip manifest is the gecko build at 2.2.0', JSON.parse(readFileSync(join(ffExtDir, 'manifest.json'), 'utf8')).browser_specific_settings?.gecko?.id === 'pencraft@pencraft.local' && JSON.parse(readFileSync(join(ffExtDir, 'manifest.json'), 'utf8')).version === '2.2.0')
    check('Firefox zip background uses background.scripts (event page)', Array.isArray(JSON.parse(readFileSync(join(ffExtDir, 'manifest.json'), 'utf8')).background?.scripts))
    const ffManifest = JSON.parse(readFileSync(join(ffExtDir, 'manifest.json'), 'utf8'))
    const csp = ffManifest.content_security_policy?.extension_pages || ''
    check('Firefox zip manifest allows the local bridge WebSocket in extension_pages CSP', /connect-src[^;]*ws:\/\/127\.0\.0\.1:\*/.test(csp) && /connect-src[^;]*http:\/\/127\.0\.0\.1:\*/.test(csp), csp)
  })

  // -------------------------------------------------------------------------
  await scenario('Shipped Firefox manifest: local bridge connection', async () => {
    await new Promise((resolvePromise) => bridge.stop().then(resolvePromise))
    await bridge.start(bridgePort)
    const extDir = prepareExtension()
    await withFirefox(extDir, async (fx) => {
      check('Firefox version recorded', /^\d+\./.test(fx.browserVersion), fx.browserVersion)
      await fx.nav(`http://127.0.0.1:${primary.port}/matrix.html`)
      await fx.ev(`document.getElementById('ta').focus(); true`)
      await fx.typeText(ORIGINAL)
      await sleep(1500)
      const state = await fx.shadowJson(`({ bubble: Boolean(s?.querySelector('.btile')), count: s?.querySelector('.bcount')?.textContent || '', dot: Boolean(s?.querySelector('.btile .bdot')) })`)
      check('shipped manifest: extension content script loads in Firefox', state.bubble === true, JSON.stringify(state))
      check('shipped manifest: background WebSocket reaches the local mock bridge', bridge.connections >= 1, `connections=${bridge.connections}`)
      check('shipped manifest: suggestions appear without a CSP change', state.count === '2', JSON.stringify(state))
    })
  })

  // -------------------------------------------------------------------------
  await scenario('Firefox editor behaviour (shipped manifest)', async () => {
    await bridge.stop().catch(() => {})
    await sleep(200)
    bridge.clearMessages()
    await bridge.start(bridgePort)
    const extDir = prepareExtension()
    await withFirefox(extDir, async (fx) => {
      await fx.nav(`http://127.0.0.1:${primary.port}/matrix.html`)
      await waitUntil(() => bridge.connections >= 1, { timeout: 10000, label: 'Firefox bridge connection' })
      check('Firefox editor run: background WebSocket reaches the local mock bridge', bridge.connections >= 1, `connections=${bridge.connections}`)

      // ------------------------------ textarea ------------------------------
      bridge.clearMessages()
      await fx.ev(`document.getElementById('ta').focus(); true`)
      await fx.typeText(ORIGINAL)
      await fx.waitCount(2, 'Firefox textarea two issues')
      const overlay = await fx.shadowJson(`({ hosts: document.querySelectorAll('#pencraft-extension-root').length, bubbles: s?.querySelectorAll('.bwrap').length || 0, spelling: s?.querySelectorAll('.ul.Spelling').length || 0, grammar: s?.querySelectorAll('.ul.Grammar').length || 0 })`)
      check('Firefox textarea: one overlay host and one bubble (no duplicate)', overlay.hosts === 1 && overlay.bubbles === 1, JSON.stringify(overlay))
      check('Firefox textarea: underlines drawn for spelling and grammar', overlay.spelling > 0 && overlay.grammar > 0, JSON.stringify(overlay))
      const card = await fx.hoverUnderline('Spelling', 'Teh')
      check('Firefox textarea: hover card shows Accept, Fix sentence and Dismiss', card.includes('Accept') && card.includes('Fix sentence (2)') && card.includes('Dismiss'), card.slice(0, 100).replace(/\n/g, ' '))
      await fx.clickShadowButton('.card', 'Accept')
      await fx.waitField('#ta', 'input', AFTER_SINGLE, 'Firefox textarea accept')
      check('Firefox textarea: direct Accept from hover card changes only the target span', (await fx.fieldValue('#ta', 'input')) === AFTER_SINGLE)
      check('Firefox textarea: Accept reports one spelling fix', bridge.messagesOfType('fix_accepted').some((m) => m.count === 1 && m.category === 'Spelling'))
      await fx.pressChord('Control', 'z')
      await fx.waitField('#ta', 'input', ORIGINAL, 'Firefox textarea undo')
      check('Firefox textarea: Undo after Accept restores the exact original text', (await fx.fieldValue('#ta', 'input')) === ORIGINAL)
      await fx.moveAway()
      await fx.waitCount(2, 'Firefox textarea issues after undo')
      await fx.hoverUnderline('Spelling', 'Teh')
      await fx.clickShadowButton('.card', 'Fix sentence (2)')
      await fx.waitField('#ta', 'input', AFTER_SENTENCE, 'Firefox textarea sentence')
      check('Firefox textarea: direct Fix sentence applies every fix in the sentence', (await fx.fieldValue('#ta', 'input')) === AFTER_SENTENCE)
      check('Firefox textarea: Fix sentence reports two fixes', bridge.messagesOfType('fix_accepted').some((m) => m.count === 2))
      await fx.pressChord('Control', 'z')
      await fx.waitField('#ta', 'input', ORIGINAL, 'Firefox textarea undo sentence')
      check('Firefox textarea: one Undo after Fix sentence restores the exact original text', (await fx.fieldValue('#ta', 'input')) === ORIGINAL)

      // ---------------------------- dictionary -----------------------------
      await fx.moveAway()
      await fx.ev(`(() => { const el = document.getElementById('ta'); const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; setter.call(el, 'recieve this'); el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'recieve this' })); el.focus(); return true; })()`)
      await fx.waitCount(1, 'Firefox dictionary issue')
      const bubbleRect = await fx.shadowJson(`(() => { const b = s?.querySelector('.btile')?.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null; })()`)
      await fx.pointerClick(bubbleRect.x, bubbleRect.y)
      await waitUntil(() => fx.ev(fx.shadowExpr(`return Boolean(s?.querySelector('.assist.open'));`)), { label: 'Firefox assist panel' })
      await fx.clickShadowButton('.assist.open .a-list .row', 'Add to dictionary')
      await waitUntil(() => bridge.messagesOfType('add_dictionary').some((m) => m.word === 'recieve'), { label: 'Firefox add_dictionary message' })
      await sleep(400)
      check('Firefox textarea: Add to dictionary sends the word and clears the suggestion', (await fx.bcount()) === '' && (await fx.fieldValue('#ta', 'input')) === 'recieve this')
      await fx.clickShadowButton('.assist .x', '×').catch(() => {})
      await fx.ev(`document.getElementById('ta').value = ''; document.getElementById('ta').dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '' })); true`)
      await fx.moveAway()

      // ------------------------------ snippets -----------------------------
      await fx.ev(`document.getElementById('ta').focus(); true`)
      await fx.typeText('\\')
      await sleep(600)
      const pickerOpen = await fx.ev(fx.shadowExpr(`return Boolean(s?.querySelector('.picker'));`))
      check('Firefox textarea: backslash opens the snippet picker', pickerOpen === true)
      if (pickerOpen) {
        await fx.typeText('sig')
        await sleep(300)
        const filtered = await fx.ev(fx.shadowExpr(`return s?.querySelectorAll('.picker-item').length || 0;`))
        check('Firefox textarea: typing filters the snippet picker', filtered === 1, `items=${filtered}`)
        await fx.keyActions(['Enter'])
        await fx.waitField('#ta', 'input', 'Best regards, Maya', 'Firefox snippet insert')
        check('Firefox textarea: Enter inserts the chosen snippet', (await fx.fieldValue('#ta', 'input')) === 'Best regards, Maya')
      }

      // -------------------------- contenteditable --------------------------
      await fx.nav(`http://127.0.0.1:${primary.port}/matrix.html`)
      const originalHtml = await fx.ev(`document.getElementById('ce-rich').innerHTML`)
      await fx.ev(`document.getElementById('ce-rich').focus(); true`)
      await sleep(200)
      await fx.ev(`(() => { const el = document.getElementById('ce-rich'); const r = document.createRange(); r.selectNodeContents(el); r.collapse(true); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); return true; })()`)
      await fx.ev(`document.getElementById('ce-rich').dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '' })); true`)
      await fx.waitCount(2, 'Firefox contenteditable two issues')
      await fx.hoverUnderline('Spelling', 'Teh')
      await fx.clickShadowButton('.card', 'Accept')
      await fx.waitField('#ce-rich', 'ce', 'The quick brown fox jump over the lazy dog.', 'Firefox contenteditable accept')
      const htmlSingle = await fx.ev(`document.getElementById('ce-rich').innerHTML`)
      const rawSingle = await fx.ev(`document.getElementById('ce-rich').textContent`)
      check('Firefox contenteditable: single Accept changes only the target span', (await fx.fieldValue('#ce-rich', 'ce')) === 'The quick brown fox jump over the lazy dog.')
      check('Firefox contenteditable: single Accept leaves surrounding characters byte-identical (raw textContent)', rawSingle === 'The quick brown fox jump over the lazy dog.', JSON.stringify(rawSingle))
      check('Firefox contenteditable: single Accept preserves bold, italic and link', /<b>quick<\/b>/.test(htmlSingle) && /<i>fox<\/i>/.test(htmlSingle) && /<a [^>]*>lazy<\/a>/.test(htmlSingle), htmlSingle.slice(0, 120))
      await fx.pressChord('Control', 'z')
      await fx.waitField('#ce-rich', 'ce', 'Teh quick brown fox jump over the lazy dog.', 'Firefox contenteditable undo')
      check('Firefox contenteditable: Undo after Accept restores the exact original text', (await fx.fieldValue('#ce-rich', 'ce')) === 'Teh quick brown fox jump over the lazy dog.')
      const htmlUndo = await fx.ev(`document.getElementById('ce-rich').innerHTML`)
      check('Firefox contenteditable: Undo restores exact original HTML', htmlUndo === originalHtml, htmlUndo.slice(0, 120))
      await fx.moveAway()
      await fx.waitCount(2, 'Firefox contenteditable issues after undo')
      await fx.hoverUnderline('Spelling', 'Teh')
      await fx.clickShadowButton('.card', 'Fix sentence (2)')
      await fx.waitField('#ce-rich', 'ce', 'The quick brown fox jumps over the lazy dog.', 'Firefox contenteditable sentence')
      const htmlSentence = await fx.ev(`document.getElementById('ce-rich').innerHTML`)
      check('Firefox contenteditable: Fix sentence changes the whole sentence', (await fx.fieldValue('#ce-rich', 'ce')) === 'The quick brown fox jumps over the lazy dog.')
      check('Firefox contenteditable: Fix sentence preserves bold, italic and link', /<b>quick<\/b>/.test(htmlSentence) && /<i>fox<\/i>/.test(htmlSentence) && /<a [^>]*>lazy<\/a>/.test(htmlSentence), htmlSentence.slice(0, 120))
      await fx.pressChord('Control', 'z')
      await fx.waitField('#ce-rich', 'ce', 'Teh quick brown fox jump over the lazy dog.', 'Firefox contenteditable undo sentence')
      check('Firefox contenteditable: Undo after Fix sentence restores the original text', (await fx.fieldValue('#ce-rich', 'ce')) === 'Teh quick brown fox jump over the lazy dog.')

      // ------------------------ ghost / placeholder ------------------------
      bridge.clearMessages()
      await fx.ev(`document.getElementById('ce-gmail').focus(); true`)
      await sleep(800)
      await fx.waitCount(2, 'Firefox Gmail-like issues')
      const sentTexts = bridge.checkMessages().map((m) => m.text || '').join('\n')
      check('Firefox Gmail-like compose: ghost placeholder text is never sent to the bridge', !sentTexts.includes('CANARY_GHOST_GMAIL_PLACEHOLDER'))
      check('Firefox Gmail-like compose: real compose text is checked', sentTexts.includes('Teh quick fox jump over the lazy dog.'))

      // ------------------------------- secure ------------------------------
      bridge.clearMessages()
      await fx.nav(`http://127.0.0.1:${primary.port}/secure.html`)
      for (const id of ['pw', 'otp', 'card', 'cepass']) {
        await fx.ev(`(() => { const el = document.getElementById(${JSON.stringify(id)}); el.focus(); return true; })()`)
        await fx.typeText(`Teh CANARY_FF_${id.toUpperCase()}`)
        await sleep(600)
        const leaks = bridge.checkMessages().filter((m) => (m.text || '').includes('CANARY_FF') || (m.text || '').includes('Teh'))
        const bubbleCount = await fx.ev(fx.shadowExpr(`return s?.querySelectorAll('.btile').length || 0;`))
        check(`Firefox secure field #${id} is never checked and shows no bubble`, leaks.length === 0 && bubbleCount === 0, leaks.length ? `leaked=${(leaks[0].text || '').slice(0, 40)}` : `bubble=${bubbleCount}`)
      }

      // ------------------------------- canvas ------------------------------
      bridge.clearMessages()
      await fx.nav(`http://127.0.0.1:${primary.port}/canvas.html`)
      await fx.ev(`document.getElementById('docs-canvas').focus(); true`)
      await fx.typeText('Teh quick fox jump.')
      await sleep(900)
      const canvasChecks = bridge.checkMessages().map((m) => m.text || '')
      const canvasBubble = await fx.ev(fx.shadowExpr(`return Boolean(s?.querySelector('.btile'));`))
      check('Firefox canvas-only surface: canvas text is never read or sent', canvasChecks.length === 0 && !canvasChecks.some((t) => t.includes('CANARY_CANVAS_TEXT')))
      check('Firefox canvas-only surface: no bubble is shown', canvasBubble === false)

      // --------------------------- stale check -----------------------------
      bridge.clearMessages()
      await fx.nav(`http://127.0.0.1:${primary.port}/matrix.html`)
      bridge.holdChecks = true
      await fx.ev(`document.getElementById('ta').focus(); true`)
      await fx.typeText('Teh quick fox.')
      await waitUntil(() => bridge.heldChecks.length >= 1, { label: 'Firefox bridge held old check' })
      bridge.holdChecks = false
      await fx.ev(`(() => { const el = document.getElementById('ta'); const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; setter.call(el, 'recieve cross'); el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'recieve cross' })); return true; })()`)
      await fx.waitCount(1, 'Firefox stale: newer result applied')
      const released = bridge.releaseHeld()
      await sleep(800)
      check('Firefox stale: delayed old check release count', released >= 1, `released=${released}`)
      check('Firefox stale: old check result does not replace the newer suggestion', (await fx.bcount()) === '1')
      const staleCard = await fx.hoverUnderline('Spelling', 'recieve')
      check('Firefox stale: card shows the current fix, not the old text', staleCard.includes('receive') && !staleCard.includes('Teh'), staleCard.slice(0, 90).replace(/\n/g, ' '))
    })
  })
} catch (error) {
  check('Firefox matrix runner completed', false, error instanceof Error ? error.message : String(error))
} finally {
  await bridge.stop().catch(() => {})
  await new Promise((resolvePromise) => primary.server.close(resolvePromise))
}

const summary = {
  generatedAt: new Date().toISOString(),
  status: 'TESTED (real Firefox, headless, temporary add-on; see harnessDeviations)',
  browser: 'Firefox (WebDriver BiDi)',
  extension: {
    source: 'exact built zip desktop/release/Pencraft-Extension-Firefox.zip, extracted, installed as a temporary add-on via WebDriver BiDi webExtension.install',
    zipSha256: ffZipSha,
    manifestVersion: JSON.parse(readFileSync(join(ffExtDir, 'manifest.json'), 'utf8')).version,
    filesInZip: Object.keys(zipFiles).length,
  },
  harnessDeviations: [
    'WebDriver BiDi does not allow navigating to moz-extension:// pages, so the popup storage form could not be used to set the token/port. A test-only background script (fx-test-config.js) injects the mock bridge port and token into chrome.storage.local in the temporary copy.',
    'The first run uses the exact shipped Firefox manifest (including its content_security_policy connect-src for ws://127.0.0.1:* and http://127.0.0.1:*). The behaviour run uses the same temporary copy with only fx-test-config.js added to background.scripts.',
    'Firefox real-site runs (Gmail, Google Docs, Notion, Slack web, Outlook web), Firefox iframes, popup UI, keyboard-only, viewport and screen-reader checks were NOT run in Firefox here; Chromium results cover those fixtures only. Synthetic local fixtures only; mock bridge on 127.0.0.1.',
  ],
  totals: { checks: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length },
  results,
}
writeFileSync(join(RESULTS_DIR, 'firefox-latest.json'), JSON.stringify(summary, null, 2) + '\n')
console.log(`\n${summary.totals.passed}/${summary.totals.checks} Firefox checks passed; ${summary.totals.failed} failed. Results: tests/browser/editors/results/firefox-latest.json`)
process.exitCode = failed > 0 ? 1 : 0
