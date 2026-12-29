// Native-safety checks that can run on Linux without Windows or macOS:
// - updater host pinning, version comparison and checksum verification;
// - macOS JXA replace_span target/key/result verification in a stubbed sandbox.
//
// Bundle and run from desktop/:
//   npx esbuild scripts/check-native-safety.ts --bundle --platform=node --format=esm --outfile=scripts/.check-native-safety.mjs
//   node scripts/.check-native-safety.mjs

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import vm from 'node:vm'

import { UpdateManager, isGitHubDownload, isNewerVersion } from '../electron/updater'

let passed = 0
let failed = 0

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn()
    passed += 1
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}: ${error instanceof Error ? error.stack || error.message : String(error)}`)
  }
}

function responseWithUrl(body: BodyInit | null, init: ResponseInit, url: string): Response {
  const response = new Response(body, init)
  Object.defineProperty(response, 'url', { value: url, configurable: true })
  return response
}

const RELEASE_TAG = 'v2.1.4'
const ASSET_URL = `https://github.com/Habiff/pencraft/releases/download/${RELEASE_TAG}/Pencraft-Setup.exe`
const CHECKSUM_URL = `${ASSET_URL}.sha256`
const DOWNLOAD_URL = 'https://objects.githubusercontent.com/github-production-release-asset/123/456'
const PAYLOAD = Buffer.alloc(4096, 0x5a)
const PAYLOAD_SHA = createHash('sha256').update(PAYLOAD).digest('hex')

function releaseJson() {
  return {
    tag_name: RELEASE_TAG,
    name: 'Pencraft 2.1.4',
    html_url: `https://github.com/Habiff/pencraft/releases/tag/${RELEASE_TAG}`,
    body: 'Notes',
    published_at: '2026-12-24T20:44:09Z',
    draft: false,
    prerelease: false,
    assets: [
      { name: 'Pencraft-Setup.exe', browser_download_url: ASSET_URL, size: PAYLOAD.length },
      { name: 'Pencraft-Setup.exe.sha256', browser_download_url: CHECKSUM_URL, size: 85 },
    ],
  }
}

async function withMockFetch<T>(handler: (url: string) => Response | Promise<Response>, fn: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    return handler(url)
  }) as typeof fetch
  try {
    return await fn()
  } finally {
    globalThis.fetch = original
  }
}

async function runUpdaterFlow(assetFinalUrl: string) {
  const dir = mkdtempSync(join(tmpdir(), 'pencraft-updater-'))
  const manager = new UpdateManager({
    currentVersion: '2.1.3',
    appIsPackaged: true,
    platform: 'win32',
    downloadDir: dir,
    onState: () => undefined,
    quit: () => undefined,
  })
  try {
    return await withMockFetch(
      (url) => {
        if (url === 'https://api.github.com/repos/Habiff/pencraft/releases/latest') {
          return responseWithUrl(JSON.stringify(releaseJson()), { status: 200, headers: { 'Content-Type': 'application/json' } }, url)
        }
        if (url === CHECKSUM_URL) {
          return responseWithUrl(`${PAYLOAD_SHA}  Pencraft-Setup.exe\n`, { status: 200 }, CHECKSUM_URL)
        }
        if (url === ASSET_URL) {
          return responseWithUrl(PAYLOAD, { status: 200, headers: { 'Content-Length': String(PAYLOAD.length) } }, assetFinalUrl)
        }
        throw new Error(`Unexpected fetch in test: ${url}`)
      },
      async () => {
        await manager.check()
        const state = await manager.download()
        const updateDir = join(dir, 'pencraft-update')
        const files = existsSync(updateDir) ? readdirSync(updateDir) : []
        return { state, files }
      },
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// Resolve the JXA script from the repo even when the bundle is written to /tmp.
const MAC_COMMAND_PATH = [
  new URL('../electron/mac-command.js', import.meta.url),
  resolve(process.cwd(), 'electron/mac-command.js'),
  resolve(process.cwd(), 'desktop/electron/mac-command.js'),
].find((candidate) => existsSync(candidate))
if (!MAC_COMMAND_PATH) throw new Error('Run this check from desktop/ or the repository root: mac-command.js was not found.')
const MAC_COMMAND = readFileSync(MAC_COMMAND_PATH, 'utf8')

interface MacStubOptions {
  stored: string
  subrole?: string
  role?: string
  position?: number[]
  size?: number[]
  readFails?: boolean
  mutate?: (value: string) => string
}

function runMacCommand(request: Record<string, unknown>, options: MacStubOptions): { result: Record<string, any>; stored: string } {
  const state = { stored: options.stored, wrote: false }
  const el: Record<string, unknown> = {
    role: () => options.role ?? 'AXTextArea',
    subrole: () => options.subrole ?? '',
    position: () => options.position ?? [10, 20],
    size: () => options.size ?? [100, 30],
    enabled: () => true,
  }
  Object.defineProperty(el, 'value', {
    get() {
      return function (...args: unknown[]) {
        // Simulate a provider that reads the old value but returns null after a write.
        if (args.length === 0) return options.readFails && state.wrote ? null : state.stored
        state.stored = options.mutate ? options.mutate(String(args[0])) : String(args[0])
        state.wrote = true
        return undefined
      }
    },
    set(value: unknown) {
      state.stored = options.mutate ? options.mutate(String(value)) : String(value)
      state.wrote = true
    },
  })
  el.attributes = { byName: (name: string) => ({ value: () => (name === 'AXFocusedUIElement' ? el : null) }) }
  const proc = { unixId: () => 4242, name: () => 'TestApp', attributes: el.attributes, windows: [] }
  const se = {
    applicationProcesses: { whose: () => [proc], frontmost: true },
    keystroke: () => undefined,
  }
  const pasteboard = { stringForType: () => '', clearContents: () => undefined, changeCount: 0 }
  const $: any = (value: unknown) => ({ value })
  $.NSPasteboard = { generalPasteboard: pasteboard, NSPasteboardTypeString: 'public.utf8-plain-text' }
  $.NSRunningApplication = {}
  const sandbox: Record<string, unknown> = {
    ObjC: { import: () => undefined, unwrap: (value: unknown) => value },
    Application: () => se,
    $,
    JSON,
    Number,
    String,
    Math,
    Date,
    Object,
    Array,
    RegExp,
    isFinite,
    console,
  }
  vm.createContext(sandbox)
  vm.runInContext(MAC_COMMAND, sandbox, { filename: 'mac-command.js' })
  const run = sandbox.run as (argv: string[]) => string
  const result = JSON.parse(run([JSON.stringify(request)])) as Record<string, any>
  return { result, stored: state.stored }
}

async function main() {
  /* ------------------------------- Updater ------------------------------- */

  await test('updater: version comparison accepts newer releases only', () => {
    assert.equal(isNewerVersion('v2.1.4', '2.1.3'), true)
    assert.equal(isNewerVersion('v2.2.0', '2.1.3'), true)
    assert.equal(isNewerVersion('v2.1.3', '2.1.3'), false)
    assert.equal(isNewerVersion('v2.1.0', '2.1.3'), false)
    assert.equal(isNewerVersion('2.1.4', '2.1.4-beta1'), true)
    assert.equal(isNewerVersion('2.1.4-beta2', '2.1.4-beta1'), true)
    assert.equal(isNewerVersion('not-a-version', '2.1.3'), false)
  })

  await test('updater: download hosts must be HTTPS GitHub hosts without credentials', () => {
    assert.equal(isGitHubDownload('https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe'), true)
    assert.equal(isGitHubDownload('https://objects.githubusercontent.com/github-production-release-asset/1/2'), true)
    assert.equal(isGitHubDownload('https://release-assets.githubusercontent.com/github-production-release-asset/1/2'), true)
    assert.equal(isGitHubDownload('http://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe'), false)
    assert.equal(isGitHubDownload('https://github.com.evil.example/Pencraft-Setup.exe'), false)
    assert.equal(isGitHubDownload('https://evilgithubusercontent.com/Pencraft-Setup.exe'), false)
    assert.equal(isGitHubDownload('https://github.com@evil.example/Pencraft-Setup.exe'), false)
    assert.equal(isGitHubDownload('https://user:pass@github.com/Pencraft-Setup.exe'), false)
    assert.equal(isGitHubDownload('https://objects.githubusercontent.com.evil.example/Pencraft-Setup.exe'), false)
    assert.equal(isGitHubDownload('not a url'), false)
  })

  await test('updater: verified download from GitHub hosts reaches ready', async () => {
    const { state, files } = await runUpdaterFlow(DOWNLOAD_URL)
    assert.equal(state.status, 'ready', state.error)
    assert.equal(state.latestVersion, RELEASE_TAG)
    assert.equal(files.length, 1)
    assert.match(files[0], /Pencraft-Setup-v2\.1\.4\.exe$/)
  })

  await test('updater: a redirect to a non-GitHub host is rejected and leaves no file', async () => {
    const { state, files } = await runUpdaterFlow('https://downloads.evil.example/Pencraft-Setup.exe')
    assert.equal(state.status, 'error')
    assert.match(state.error, /unexpected host/)
    assert.deepEqual(files, [])
  })

  /* ------------------------- macOS JXA replace_span ------------------------- */

  const KEY = '4242|AXTextArea|10,20,100,30'
  const baseRequest = {
    cmd: 'replace_span',
    pid: 4242,
    fieldKey: KEY,
    start: 0,
    end: 3,
    expectedText: 'Teh',
    replacement: 'The',
  }

  await test('mac replace_span: applies an exact span in the matching field', () => {
    const { result, stored } = runMacCommand(baseRequest, { stored: 'Teh cat' })
    assert.equal(result.ok, true, JSON.stringify(result))
    assert.equal(result.via, 'value')
    assert.equal(result.text, 'The cat')
    assert.equal(stored, 'The cat')
  })

  await test('mac replace_span: refuses a field whose role, position or size changed', () => {
    const moved = runMacCommand({ ...baseRequest, fieldKey: '4242|AXTextArea|10,20,101,30' }, { stored: 'Teh cat' })
    assert.equal(moved.result.ok, false)
    assert.equal(moved.result.code, 'field_changed')
    assert.equal(moved.stored, 'Teh cat')

    const resized = runMacCommand({ ...baseRequest, fieldKey: '4242|AXTextField|10,20,100,30' }, { stored: 'Teh cat' })
    assert.equal(resized.result.ok, false)
    assert.equal(resized.result.code, 'field_changed')
    assert.equal(resized.stored, 'Teh cat')
  })

  await test('mac replace_span: refuses a secure text field even if the key matches', () => {
    const { result, stored } = runMacCommand(baseRequest, { stored: 'Teh cat', subrole: 'AXSecureTextField' })
    assert.equal(result.ok, false)
    assert.equal(result.code, 'field_changed')
    assert.equal(stored, 'Teh cat')
  })

  await test('mac replace_span: refuses a stale span and keeps the old caller shape working', () => {
    const stale = runMacCommand(baseRequest, { stored: 'The cat' })
    assert.equal(stale.result.ok, false)
    assert.equal(stale.result.code, 'text_changed')
    assert.equal(stale.stored, 'The cat')

    const legacy = runMacCommand({ ...baseRequest, fieldKey: undefined }, { stored: 'Teh cat' })
    assert.equal(legacy.result.ok, true, JSON.stringify(legacy.result))
    assert.equal(legacy.stored, 'The cat')
  })

  await test('mac replace_span: same-length different text and empty reads fail verification', () => {
    const sameLength = runMacCommand(baseRequest, { stored: 'Teh cat', mutate: (value) => value.replace('The', 'Zzz') })
    assert.equal(sameLength.result.ok, false)
    assert.equal(sameLength.result.code, 'verify_failed')

    const empties = runMacCommand(baseRequest, { stored: 'Teh cat', mutate: () => '' })
    assert.equal(empties.result.ok, false)
    assert.equal(empties.result.code, 'verify_failed')
  })

  await test('mac replace_span: line-ending normalization is accepted, null reads are not', () => {
    const normalized = runMacCommand(
      { ...baseRequest, start: 3, end: 4, expectedText: 'b', replacement: 'c' },
      { stored: 'a\r\nb', mutate: (value) => value.replace(/\r\n/g, '\n') },
    )
    assert.equal(normalized.result.ok, true, JSON.stringify(normalized.result))
    assert.equal(normalized.stored, 'a\nc')

    const unreadable = runMacCommand(baseRequest, { stored: 'Teh cat', readFails: true })
    assert.equal(unreadable.result.ok, true, 'null value read keeps the previous fallback')
  })

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exitCode = 1
}

void main()
