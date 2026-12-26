#!/usr/bin/env node
// Real Chromium regression checks for the Pencraft static site candidate.
//
// Run after `npm run build`:
//   PENCRAFT_PLAYWRIGHT=/tmp/pw node tests/site/run.mjs
//
// By default results, logs and screenshots go to /tmp/pencraft-site-results,
// so a normal run does not dirty tracked evidence. To refresh the committed
// evidence, set PENCRAFT_SAVE_EVIDENCE=1 (writes screenshots,
// passing-after.json and passing-after.log to docs/evidence/site-candidate).
//
// The checks fail on the public 0e46879 site source (broken latest Mac links,
// false demo "clean" after Dismiss/Add to dictionary, contradictory
// privacy/Cloud/BYOK copy) and pass on the corrected private candidate.

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..', '..')
const PORT = 4187
const BASE = `http://127.0.0.1:${PORT}/pencraft/`
const SAVE_EVIDENCE = process.env.PENCRAFT_SAVE_EVIDENCE === '1'
const EVIDENCE_DIR = join(ROOT, 'docs', 'evidence', 'site-candidate')
const OUTPUT_DIR = SAVE_EVIDENCE ? EVIDENCE_DIR : join(tmpdir(), 'pencraft-site-results')
const SCREENSHOT_DIR = SAVE_EVIDENCE ? EVIDENCE_DIR : join(OUTPUT_DIR, 'screenshots')
const RESULT_FILE = SAVE_EVIDENCE ? join(EVIDENCE_DIR, 'passing-after.json') : join(OUTPUT_DIR, 'latest.json')
const LOG_FILE = SAVE_EVIDENCE ? join(EVIDENCE_DIR, 'passing-after.log') : join(OUTPUT_DIR, 'latest.log')

if (existsSync('/tmp/chromium-root/usr/lib/x86_64-linux-gnu') && !process.env.PENCRAFT_TEST_LIBS_READY) {
  process.env.LD_LIBRARY_PATH = ['/tmp/chromium-root/usr/lib/x86_64-linux-gnu', '/tmp/chromium-root/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH]
    .filter(Boolean)
    .join(':')
  if (existsSync('/tmp/fonts/fonts.conf') && !process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = '/tmp/fonts/fonts.conf'
  process.env.PENCRAFT_TEST_LIBS_READY = '1'
}

function loadPlaywright() {
  const candidates = [process.env.PENCRAFT_PLAYWRIGHT, '/tmp/pw', ROOT, __dirname].filter(Boolean)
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

const { chromium } = loadPlaywright()
const results = []
const logLines = []
let failed = 0

function emit(line) {
  logLines.push(line)
  console.log(line)
}

function check(name, pass, detail = '') {
  const ok = Boolean(pass)
  if (!ok) failed += 1
  results.push({ name, pass: ok, detail: String(detail).slice(0, 2000) })
  emit(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${String(detail).slice(0, 700)}` : ''}`)
}

const norm = (text) => String(text || '').replace(/\s+/g, ' ').trim()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitForServer(url, timeout = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // Server is still starting.
    }
    await sleep(150)
  }
  throw new Error(`Preview server did not start at ${url}`)
}

async function startPreview() {
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) throw new Error('dist/index.html is missing; run npm run build first.')
  const vite = join(ROOT, 'node_modules', '.bin', 'vite')
  const child = spawn(vite, ['preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stderr = ''
  child.stderr.on('data', (chunk) => { stderr += String(chunk) })
  try {
    await waitForServer(BASE)
  } catch (error) {
    child.kill('SIGTERM')
    throw new Error(`${error.message}${stderr ? `: ${stderr}` : ''}`)
  }
  return child
}

async function headStatus(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(25000) })
    return res.status
  } catch (error) {
    return `ERR ${error instanceof Error ? error.message : String(error)}`
  }
}

async function demoText(demo) {
  return norm(await demo.locator('.demo-text').innerText())
}

async function demoSummary(demo) {
  await demo.locator('.demo-clear').waitFor({ state: 'visible', timeout: 4000 })
  return norm(await demo.locator('.demo-clear').innerText())
}

async function clickCardButton(demo, name) {
  const card = demo.locator('.fix-card')
  await card.waitFor({ state: 'visible', timeout: 4000 })
  await card.getByRole('button', { name, exact: true }).click()
  await sleep(60)
}

async function resetDemo(demo) {
  const reset = demo.getByRole('button', { name: 'Reset demo', exact: true })
  if (await reset.count()) {
    await reset.click()
  } else {
    await demo.getByRole('button', { name: 'Reset', exact: true }).click()
  }
  await sleep(60)
}

async function run() {
  const server = await startPreview()
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1 })
  const consoleErrors = []
  page.on('pageerror', (error) => consoleErrors.push(error.message))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()) })

  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 45000 })
    await page.locator('.live-demo').waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(400)

    // --- Buyer/download path: exact v2.1.3, no dead Mac links ---------------
    const anchors = await page.locator('a[href]').evaluateAll((as) => as.map((a) => ({
      text: (a.textContent || '').replace(/\s+/g, ' ').trim(),
      href: a.href,
    })))
    const releaseLinks = [...new Set(anchors.filter((a) => a.href.includes('github.com/Habiff/pencraft/releases')).map((a) => a.href))]
    const downloadLinks = releaseLinks.filter((h) => h.includes('/download/'))
    const macLinks = anchors.filter((a) => /Pencraft-mac-(arm64|x64)\.zip/i.test(a.href) || /Apple Silicon|Intel Mac/i.test(a.text))
    check('no macOS ZIP download links or Apple Silicon/Intel Mac download anchors', macLinks.length === 0, macLinks.map((a) => `${a.text} -> ${a.href}`).join('; '))

    const bodyText = norm(await page.locator('body').innerText())
    check('macOS build is clearly marked unavailable (not silently linked)', /macOS[^.]{0,120}(unavailable|not available|no macOS|no tested macOS)/i.test(bodyText), bodyText.match(/macOS[^.]{0,120}/i)?.[0] || 'no macOS status text')

    const windowsAnchors = anchors.filter((a) => /Download for Windows/i.test(a.text))
    const windowsOk = windowsAnchors.length >= 2 && windowsAnchors.every((a) => a.href.includes('/releases/download/v2.1.3/Pencraft-Setup.exe'))
    check('every Download for Windows link points to the exact v2.1.3 installer', windowsOk, windowsAnchors.map((a) => a.href).join('; '))

    const pinnedDownloadLinks = downloadLinks.length >= 3 && downloadLinks.every((h) => h.includes('/releases/download/v2.1.3/'))
    check('all GitHub download links are pinned to v2.1.3 assets', pinnedDownloadLinks, downloadLinks.join('; '))

    const staleLinks = releaseLinks.filter((h) => /v2\.1\.0/.test(h))
    check('no stale v2.1.0 release links remain', staleLinks.length === 0, staleLinks.join('; '))

    const latestLinks = anchors.filter((a) => a.href.includes('/releases/latest'))
    check('no release download uses the ambiguous /releases/latest path', latestLinks.length === 0, latestLinks.map((a) => a.href).join('; '))

    const winLink = windowsAnchors[0]?.href || ''
    check('Download for Windows uses the verified v2.1.3 installer URL', winLink === 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe', winLink)

    const licensingAnchors = anchors.filter((a) => /\blicensing\b/i.test(a.text))
    const siteOrigin = new URL(BASE).origin
    const hostedLicensingOk = licensingAnchors.length >= 2 && licensingAnchors.every((a) => {
      try {
        const url = new URL(a.href)
        return url.origin === siteOrigin && url.pathname === '/pencraft/licensing/'
      } catch {
        return false
      }
    })
    check('Licensing links point to the hosted candidate licensing page', hostedLicensingOk, licensingAnchors.map((a) => `${a.text} -> ${a.href}`).join('; '))
    check('no buyer-facing licensing link points to stale public main/LICENSING.md', licensingAnchors.length >= 2 && licensingAnchors.every((a) => !/github\.com\/Habiff\/pencraft\/blob\/main\/LICENSING\.md/i.test(a.href)), licensingAnchors.map((a) => a.href).join('; '))

    check('page makes no public candidate 2.2.0 claim', !/\b2\.2\.0\b/.test(bodyText) && !/candidate\s*2\.2\.0/i.test(bodyText), bodyText.match(/.{0,50}2\.2\.0.{0,50}/)?.[0] || '')

    const assetChecks = []
    for (const href of downloadLinks) assetChecks.push({ href, status: await headStatus(href) })
    const publicRelease = 'https://github.com/Habiff/pencraft/releases'
    assetChecks.push({ href: publicRelease, status: await headStatus(publicRelease) })
    check('every published release/download link returns HTTP 200', assetChecks.every((x) => x.status === 200), assetChecks.map((x) => `${x.status} ${x.href}`).join(' | '))

    // --- Interactive demo: distinct dispositions, no false clean -------------
    const demo = page.locator('.live-demo')
    const sentence = 'Teh quick brown fox jump over the lazy dog.'
    check('demo starts with two pending fixes and original sentence', norm(await demo.locator('.demo-pill').innerText()).includes('2') && (await demoText(demo)) === sentence, `${norm(await demo.locator('.demo-pill').innerText())} | ${await demoText(demo)}`)

    await clickCardButton(demo, 'Dismiss')
    await clickCardButton(demo, 'Dismiss')
    const dismissedSummary = await demoSummary(demo)
    const dismissedPill = norm(await demo.locator('.demo-pill').innerText())
    check('dismissing both fixes keeps the sentence unchanged', (await demoText(demo)) === sentence, await demoText(demo))
    check('dismissing both fixes reports 0 accepted and 2 dismissed', /0 accepted/.test(dismissedSummary) && /2 dismissed/.test(dismissedSummary), dismissedSummary)
    check('dismissing both fixes never says the sentence is clean or 2 of 2 accepted', !/clean/i.test(dismissedSummary) && !/2 of 2 fixes accepted/i.test(dismissedSummary), dismissedSummary)
    check('reviewed-with-dismissals pill does not say All clear', /reviewed/i.test(dismissedPill) && !/all clear/i.test(dismissedPill), dismissedPill)
    await page.locator('#top').screenshot({ path: join(SCREENSHOT_DIR, '01-demo-dismissed-not-clean.png') })

    await resetDemo(demo)
    check('Reset demo restores the initial 2 pending fixes', (await demoText(demo)) === sentence && norm(await demo.locator('.demo-pill').innerText()).includes('2'), `${await demoText(demo)} | ${norm(await demo.locator('.demo-pill').innerText())}`)

    await clickCardButton(demo, 'Add to dictionary')
    await clickCardButton(demo, 'Accept')
    const dictionarySummary = await demoSummary(demo)
    const dictionaryPill = norm(await demo.locator('.demo-pill').innerText())
    check('Add to dictionary leaves the word unchanged while Accept fixes the other issue', (await demoText(demo)) === 'Teh quick brown fox jumps over the lazy dog.', await demoText(demo))
    check('dictionary + accepted reports 1 accepted and 1 added to dictionary', /1 accepted/.test(dictionarySummary) && /1 added to dictionary/.test(dictionarySummary), dictionarySummary)
    check('dictionary + accepted never says the sentence is clean', !/clean/i.test(dictionarySummary) && !/2 of 2 fixes accepted/i.test(dictionarySummary), dictionarySummary)
    check('dictionary-reviewed pill does not say All clear', /reviewed/i.test(dictionaryPill) && !/all clear/i.test(dictionaryPill), dictionaryPill)
    await page.locator('#top').screenshot({ path: join(SCREENSHOT_DIR, '02-demo-dictionary-not-clean.png') })

    await resetDemo(demo)
    await clickCardButton(demo, 'Dismiss')
    await clickCardButton(demo, 'Accept')
    const mixedSummary = await demoSummary(demo)
    check('dismiss + accepted reports 1 accepted and 1 dismissed, not clean', /1 accepted/.test(mixedSummary) && /1 dismissed/.test(mixedSummary) && !/clean/i.test(mixedSummary) && !/2 of 2 fixes accepted/i.test(mixedSummary), mixedSummary)

    await resetDemo(demo)
    await clickCardButton(demo, 'Accept')
    await clickCardButton(demo, 'Accept')
    const cleanSummary = await demoSummary(demo)
    const cleanPill = norm(await demo.locator('.demo-pill').innerText())
    check('accepting both fixes changes the sentence and reports 2 of 2 accepted, clean', (await demoText(demo)) === 'The quick brown fox jumps over the lazy dog.' && /2 of 2 fixes accepted/.test(cleanSummary) && /clean/i.test(cleanSummary), `${await demoText(demo)} | ${cleanSummary}`)
    check('accepting both fixes shows All clear on the pill', /all clear/i.test(cleanPill), cleanPill)
    await page.locator('#top').screenshot({ path: join(SCREENSHOT_DIR, '03-demo-all-accepted-clean.png') })

    await resetDemo(demo)
    check('Reset demo after completion restores pending state', (await demoText(demo)) === sentence && norm(await demo.locator('.demo-pill').innerText()).includes('2'), `${await demoText(demo)} | ${norm(await demo.locator('.demo-pill').innerText())}`)

    // --- Privacy / Cloud / BYOK / telemetry copy ----------------------------
    const privacyText = norm(await page.locator('#privacy').innerText())
    const privacyRequired = [
      [/local core/i, 'local core'],
      [/BYOK|bring your own key/i, 'BYOK hosted AI'],
      [/Pencraft Cloud/i, 'Pencraft Cloud'],
      [/credits/i, 'Cloud credits'],
      [/GitHub/i, 'GitHub sign-in'],
      [/Google Analytics/i, 'Google Analytics'],
      [/Google Tag Manager/i, 'Google Tag Manager'],
      [/account identifier|account .*credits|Cloud account/i, 'Cloud account record'],
    ]
    for (const [regex, label] of privacyRequired) {
      check(`privacy section explains ${label}`, regex.test(privacyText), privacyText.match(new RegExp(`.{0,80}(?:${regex.source}).{0,140}`, 'i'))?.[0] || 'missing')
    }
    check('privacy section drops "only Cloud sends text" contradiction', !/only part that sends text out/i.test(privacyText) && !/only Pencraft Cloud .* sends text/i.test(privacyText), privacyText.match(/.{0,80}only.{0,100}sends.{0,60}/i)?.[0] || '')
    check('privacy section drops "no Pencraft account / no Habiff server" contradiction', !/No Pencraft account\.\s*No telemetry\.\s*No Habiff server/i.test(privacyText) && !/No Habiff server/i.test(privacyText), privacyText.match(/.{0,80}No Habiff server.{0,80}/i)?.[0] || '')
    check('privacy section drops "no account and no telemetry" contradiction', !/Built-in checks need no account and no server, and there is no telemetry/i.test(privacyText), privacyText.match(/.{0,100}no account and no server.{0,80}/i)?.[0] || '')

    const heroTrust = norm(await page.locator('.hero-trust').innerText())
    check('hero trust says no account only for local core and qualifies telemetry', /local/i.test(heroTrust) && /telemetry/i.test(heroTrust) && !/\bNo telemetry\b/.test(heroTrust), heroTrust)
    check('hero trust makes no unqualified "No account needed" claim', !/\bNo account needed\b/i.test(heroTrust), heroTrust)

    const cloudText = norm(await page.locator('#cloud').innerText())
    check('Cloud section explains optional account and credits', /Pencraft Cloud/i.test(cloudText) && /credits/i.test(cloudText) && /GitHub/i.test(cloudText) && /Stripe/i.test(cloudText) && /account/i.test(cloudText), cloudText.slice(0, 320))
    check('Cloud section distinguishes local core, BYOK and hosted Cloud', /local core|built-in/i.test(cloudText) && /BYOK|bring your own key/i.test(cloudText) && /upstream/i.test(cloudText), cloudText.slice(0, 500))

    const gtmScripts = await page.locator('script').allTextContents()
    const hasGtm = gtmScripts.some((s) => /GTM-WPLSMQC2/.test(s) && /googletagmanager\.com/.test(s))
    const dataLayerOk = await page.evaluate(() => Array.isArray(window.dataLayer) && window.dataLayer.some((e) => e && (e.event === 'gtm.js' || 'gtm.start' in e || e.site === 'pencraft')))
    check('page loads actual GTM-WPLSMQC2 container and dataLayer', hasGtm && dataLayerOk, `script=${hasGtm} dataLayer=${dataLayerOk}`)

    const communityText = norm(await page.locator('#community').innerText())
    check('community/licensing copy distinguishes MIT core and commercial Teams', /MIT/i.test(communityText) && /commercial/i.test(communityText) && /Pencraft Teams/i.test(communityText), communityText.slice(0, 300))
    check('community table does not call Cloud or Teams merely Planned', !/\bPlanned\b/i.test(communityText) && /credits/i.test(communityText), communityText.match(/.{0,100}Planned.{0,80}/i)?.[0] || 'no Planned')
    await page.locator('#privacy').screenshot({ path: join(SCREENSHOT_DIR, '04-privacy-copy.png') })
    await page.locator('#install').screenshot({ path: join(SCREENSHOT_DIR, '05-install-mac-unavailable.png') })

    // --- Privacy policy page --------------------------------------------------
    await page.goto(`${BASE}privacy/`, { waitUntil: 'domcontentloaded', timeout: 45000 })
    const policyText = norm(await page.locator('body').innerText())
    const policyRequired = [
      [/local core/i, 'local core'],
      [/BYOK|bring your own key/i, 'BYOK hosted AI'],
      [/Pencraft Cloud/i, 'Pencraft Cloud'],
      [/credits/i, 'Cloud credits'],
      [/GitHub/i, 'GitHub sign-in'],
      [/Stripe/i, 'Stripe Checkout'],
      [/account identifier/i, 'account identifier'],
      [/Google Analytics/i, 'Google Analytics'],
      [/Google Tag Manager/i, 'Google Tag Manager'],
      [/upstream/i, 'Cloud upstream provider'],
      [/MIT/i, 'MIT core'],
      [/commercial/i, 'commercial license'],
    ]
    for (const [regex, label] of policyRequired) {
      check(`privacy policy explains ${label}`, regex.test(policyText), policyText.match(new RegExp(`.{0,70}(?:${regex.source}).{0,140}`, 'i'))?.[0] || 'missing')
    }
    check('privacy policy drops "No account, no telemetry, no subscription" contradiction', !/No account,\s*no telemetry,\s*no subscription/i.test(policyText) && !/no Pencraft account,\s*no telemetry/i.test(policyText), policyText.match(/.{0,80}no telemetry.{0,80}/i)?.[0] || '')
    const eventKinds = ['Product Hunt', 'video', 'Cloud sign-in', 'checkout'].filter((kind) => new RegExp(kind, 'i').test(policyText))
    check('privacy policy describes website analytics as actual GTM events, not vague or absent', /Google Analytics/i.test(policyText) && /Google Tag Manager/i.test(policyText) && eventKinds.length >= 3, `events=${eventKinds.join(',')} | ${policyText.match(/.{0,80}Google Analytics.{0,260}/i)?.[0] || ''}`)
    await page.screenshot({ path: join(SCREENSHOT_DIR, '06-privacy-policy.png'), fullPage: true })

    // --- Hosted licensing page (candidate copy, not stale public main) -------
    const licensingResponse = await page.goto(`${BASE}licensing/`, { waitUntil: 'domcontentloaded', timeout: 45000 })
    const licensingText = norm(await page.locator('body').innerText())
    check('hosted licensing page loads with HTTP 200', licensingResponse?.status() === 200, String(licensingResponse?.status()))
    const licensingRequired = [
      [/MIT License/i, 'MIT License core'],
      [/outside ee\//i, 'core outside ee/'],
      [/commercial purposes/i, 'commercial use'],
      [/BYOK|bring your own key/i, 'BYOK hosted AI'],
      [/Pencraft Cloud/i, 'Pencraft Cloud'],
      [/Paid credits; optional/i, 'optional paid Cloud credits'],
      [/GitHub sign-in/i, 'GitHub sign-in'],
      [/Stripe Checkout/i, 'Stripe Checkout'],
      [/Pencraft Teams/i, 'Pencraft Teams'],
      [/Separate commercial license/i, 'separate commercial license'],
      [/paid key for production use/i, 'paid key for production use'],
      [/licenses@habiff\.si/i, 'licensing contact email'],
    ]
    for (const [regex, label] of licensingRequired) {
      check(`hosted licensing page explains ${label}`, regex.test(licensingText), licensingText.match(new RegExp(`.{0,70}(?:${regex.source}).{0,140}`, 'i'))?.[0] || 'missing')
    }
    check('hosted licensing page does not describe Cloud or Teams as Planned', !/\bPlanned\b/i.test(licensingText), licensingText.match(/.{0,100}Planned.{0,80}/i)?.[0] || 'no Planned')
    check('hosted licensing page makes no public candidate 2.2.0 claim', !/\b2\.2\.0\b/.test(licensingText), licensingText.match(/.{0,50}2\.2\.0.{0,50}/)?.[0] || '')
    await page.screenshot({ path: join(SCREENSHOT_DIR, '07-licensing-page.png'), fullPage: true })

    // --- Metadata / no uncaught page errors ----------------------------------
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 45000 })
    const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').first().innerText())
    check('JSON-LD softwareVersion is the exact public v2.1.3 release', ld.softwareVersion === '2.1.3', String(ld.softwareVersion))
    check('page has no uncaught script errors', consoleErrors.filter((e) => !/googletagmanager|google-analytics|Failed to load resource/i.test(e)).length === 0, consoleErrors.join(' | '))
  } finally {
    await browser.close()
    server.kill('SIGTERM')
  }
}

mkdirSync(OUTPUT_DIR, { recursive: true })
if (!SAVE_EVIDENCE) mkdirSync(SCREENSHOT_DIR, { recursive: true })
const startedAt = new Date().toISOString()
emit(`PENCRAFT SITE BROWSER mode=${SAVE_EVIDENCE ? 'evidence' : 'default'} started=${startedAt}`)
try {
  await run()
} catch (error) {
  check('site browser runner completed', false, error instanceof Error ? error.stack || error.message : String(error))
}

const payload = { ranAt: new Date().toISOString(), mode: SAVE_EVIDENCE ? 'evidence' : 'default', url: BASE, passed: results.filter((r) => r.pass).length, failed, results }
writeFileSync(RESULT_FILE, JSON.stringify(payload, null, 2))
emit(`\nSITE BROWSER SUMMARY passed=${payload.passed} failed=${payload.failed}`)
emit(`Result: ${RESULT_FILE}`)
emit(`Log: ${LOG_FILE}`)
writeFileSync(LOG_FILE, `${logLines.join('\n')}\n`)
process.exit(failed === 0 ? 0 : 1)
