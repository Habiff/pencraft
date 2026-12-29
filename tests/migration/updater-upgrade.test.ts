// Built-in updater checks (synthetic, no network; GitHub is mocked).
// Proves the upgrade offer rules, SHA-256 verification, no automatic downgrade
// and install-only-in-installed-Windows-app behavior. Installed NSIS behavior
// is NOT covered here.

import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { UpdateManager, isGitHubDownload, isNewerVersion } from '../../desktop/electron/updater'

const RELEASE_API = 'https://api.github.com/repos/Habiff/pencraft/releases/latest'
const INSTALLER_URL = 'https://github.com/Habiff/pencraft/releases/download/v2.2.0/Pencraft-Setup.exe'
const CHECKSUM_URL = 'https://github.com/Habiff/pencraft/releases/download/v2.2.0/Pencraft-Setup.exe.sha256'

function release(tag: string, assets: Array<{ name: string; browser_download_url: string; size?: number }>): Response {
  return Response.json({
    tag_name: tag,
    name: 'Pencraft ' + tag,
    body: 'Release notes',
    html_url: 'https://github.com/Habiff/pencraft/releases/tag/' + tag,
    published_at: '2026-12-25T00:00:00Z',
    draft: false,
    prerelease: false,
    assets,
  })
}

function makeManager(dir: string, currentVersion: string, platform: NodeJS.Platform = 'win32') {
  const states: Array<ReturnType<UpdateManager['getState']>> = []
  const manager = new UpdateManager({
    currentVersion,
    appIsPackaged: false,
    platform,
    downloadDir: dir,
    onState: (state) => states.push(state),
    quit: () => undefined,
  })
  return { manager, states }
}

function withDir(fn: (dir: string) => Promise<void> | void) {
  const dir = mkdtempSync(join(tmpdir(), 'pencraft-updater-'))
  return Promise.resolve()
    .then(() => fn(dir))
    .finally(() => rmSync(dir, { recursive: true, force: true }))
}

test('version comparison: only newer releases are offered; downgrade is never offered', () => {
  assert.equal(isNewerVersion('v2.2.0', '2.1.3'), true)
  assert.equal(isNewerVersion('2.2.0', '2.1.3'), true)
  assert.equal(isNewerVersion('2.10.0', '2.9.9'), true)
  assert.equal(isNewerVersion('2.2.0', '2.2.0'), false)
  assert.equal(isNewerVersion('2.1.3', '2.2.0'), false)
  assert.equal(isNewerVersion('v2.1.3', '2.2.0'), false)
  assert.equal(isNewerVersion('2.2.0', '2.2.0-beta.1'), true)
  assert.equal(isNewerVersion('2.2.0-beta.1', '2.2.0'), false)
  assert.equal(isNewerVersion('not-a-version', '2.1.3'), false)
  assert.equal(isNewerVersion('2.2.0', 'not-a-version'), false)
})

test('update download URLs must be on GitHub over HTTPS without embedded credentials', () => {
  assert.equal(isGitHubDownload(INSTALLER_URL), true)
  assert.equal(isGitHubDownload('https://objects.githubusercontent.com/github-production-release-asset/x'), true)
  assert.equal(isGitHubDownload('https://release-assets.githubusercontent.com/x'), true)
  assert.equal(isGitHubDownload('http://github.com/Habiff/pencraft/releases/download/v2.2.0/Pencraft-Setup.exe'), false)
  assert.equal(isGitHubDownload('https://user:pass@github.com/x'), false)
  assert.equal(isGitHubDownload('https://github.com.evil.invalid/x'), false)
  assert.equal(isGitHubDownload('https://evil.invalid/github.com/x'), false)
  assert.equal(isGitHubDownload('not a url'), false)
})

test('2.1.3 sees 2.2.0 as available, verifies the checksum, and refuses auto-install outside the installed app', async (t) => {
  await withDir(async (dir) => {
    const payload = Buffer.alloc(2048, 7)
    const digest = createHash('sha256').update(payload).digest('hex')
    let downloadCalls = 0
    t.mock.method(globalThis, 'fetch', async (url: string | URL) => {
      const target = String(url)
      if (target === RELEASE_API) {
        return release('v2.2.0', [
          { name: 'Pencraft-Setup.exe', browser_download_url: INSTALLER_URL, size: payload.length },
          { name: 'Pencraft-Setup.exe.sha256', browser_download_url: CHECKSUM_URL, size: 80 },
        ])
      }
      if (target === CHECKSUM_URL) return new Response(`${digest}  Pencraft-Setup.exe\n`)
      if (target === INSTALLER_URL) {
        downloadCalls += 1
        return new Response(payload, { headers: { 'content-length': String(payload.length) } })
      }
      throw new Error('unexpected fetch ' + target)
    })
    const { manager } = makeManager(dir, '2.1.3')
    const checked = await manager.check()
    assert.equal(checked.status, 'available')
    assert.equal(checked.latestVersion, 'v2.2.0')
    assert.equal(checked.assetName, 'Pencraft-Setup.exe')
    assert.equal(checked.assetSize, payload.length)
    assert.equal(checked.canInstall, false)

    const ready = await manager.download()
    assert.equal(ready.status, 'ready')
    assert.equal(ready.progress, 1)
    assert.equal(downloadCalls, 1)
    const file = join(dir, 'pencraft-update', 'Pencraft-Setup-v2.2.0.exe')
    assert.equal(existsSync(file), true)
    assert.deepEqual(readFileSync(file), payload)

    // Not the installed Windows app: install() must refuse and leave the file.
    const refused = manager.install()
    assert.match(refused.error, /installed Windows app/)
    assert.equal(refused.status, 'ready')
  })
})

test('checksum mismatch deletes the downloaded file and reports an error', async (t) => {
  await withDir(async (dir) => {
    const payload = Buffer.alloc(2048, 9)
    t.mock.method(globalThis, 'fetch', async (url: string | URL) => {
      const target = String(url)
      if (target === RELEASE_API) {
        return release('v2.2.0', [
          { name: 'Pencraft-Setup.exe', browser_download_url: INSTALLER_URL, size: payload.length },
          { name: 'Pencraft-Setup.exe.sha256', browser_download_url: CHECKSUM_URL, size: 80 },
        ])
      }
      if (target === CHECKSUM_URL) return new Response('0'.repeat(64) + '  Pencraft-Setup.exe\n')
      if (target === INSTALLER_URL) return new Response(payload, { headers: { 'content-length': String(payload.length) } })
      throw new Error('unexpected fetch ' + target)
    })
    const { manager } = makeManager(dir, '2.1.3')
    assert.equal((await manager.check()).status, 'available')
    const result = await manager.download()
    assert.equal(result.status, 'error')
    assert.match(result.error, /did not match the release checksum/)
    assert.equal(existsSync(join(dir, 'pencraft-update', 'Pencraft-Setup-v2.2.0.exe')), false)
    assert.equal(manager.install().error, 'Download the update first.')
  })
})

test('2.2.0 does not offer 2.1.3 as a downgrade', async (t) => {
  await withDir(async (dir) => {
    t.mock.method(globalThis, 'fetch', async () =>
      release('v2.1.3', [
        { name: 'Pencraft-Setup.exe', browser_download_url: 'https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe', size: 100 },
      ]),
    )
    const { manager } = makeManager(dir, '2.2.0')
    const state = await manager.check()
    assert.equal(state.status, 'up-to-date')
    assert.match(state.message, /newest version \(2\.2\.0\)/)
    assert.equal(state.assetName, '')
    const after = await manager.download()
    assert.equal(after.status, 'error')
    assert.match(after.error, /Check for updates first/)
  })
})

test('missing, foreign-host and misspelled release assets are never downloaded', async (t) => {
  await withDir(async (dir) => {
    let mode = 'no-installer'
    t.mock.method(globalThis, 'fetch', async () => {
      if (mode === 'no-installer') {
        return release('v2.2.0', [{ name: 'Pencraft-2.2.0.dmg', browser_download_url: 'https://github.com/Habiff/pencraft/releases/download/v2.2.0/x.dmg' }])
      }
      if (mode === 'foreign-host') {
        return release('v2.2.0', [
          { name: 'Pencraft-Setup.exe', browser_download_url: 'https://evil.invalid/Pencraft-Setup.exe', size: 100 },
          { name: 'Pencraft-Setup.exe.sha256', browser_download_url: CHECKSUM_URL, size: 80 },
        ])
      }
      if (mode === 'no-checksum') {
        return release('v2.2.0', [
          { name: 'Pencraft-Setup.exe', browser_download_url: INSTALLER_URL, size: 100 },
          { name: 'Pencraft-Setup.exe.sha256', browser_download_url: 'https://evil.invalid/Pencraft-Setup.exe.sha256', size: 80 },
        ])
      }
      return new Response('not found', { status: 404 })
    })
    const { manager } = makeManager(dir, '2.1.3')

    const first = await manager.check()
    assert.equal(first.status, 'available')
    assert.match(first.message, /not attached to the release yet/)
    assert.match((await manager.download()).error, /Check for updates first/)

    mode = 'foreign-host'
    const second = await manager.check()
    assert.equal(second.status, 'available')
    assert.match(second.message, /not attached to the release yet/)
    assert.match((await manager.download()).error, /Check for updates first/)

    mode = 'no-checksum'
    const third = await manager.check()
    assert.equal(third.status, 'available')
    assert.match(third.message, /ready to download/)
    assert.match((await manager.download()).error, /no checksum file/)

    mode = '404'
    const fourth = await manager.check()
    assert.equal(fourth.status, 'error')
    assert.match(fourth.error, /No published release/)
  })
})

test('on macOS the update is a manual release-page link, never an automatic Windows install', async (t) => {
  await withDir(async (dir) => {
    t.mock.method(globalThis, 'fetch', async () =>
      release('v2.2.0', [{ name: 'Pencraft-Setup.exe', browser_download_url: INSTALLER_URL, size: 100 }]),
    )
    const { manager } = makeManager(dir, '2.1.3', 'darwin')
    const state = await manager.check()
    assert.equal(state.status, 'available')
    assert.equal(state.canInstall, false)
    assert.equal(state.assetName, '')
    assert.match(state.message, /replace the app by hand/)
  })
})
