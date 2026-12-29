// Rollback check: the real v2.1.3 Store (read from the git tag) loads a 2.2.0
// settings file, keeps its secrets, and drops only the new 2.2.0 fields.
// Then the 2.2.0 Store reads the rolled-back file again. Source is extracted
// from the tag into a temp folder and bundled; nothing in the repo is changed.

import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Store, type KeyCrypto } from '../../desktop/electron/engine/store'

// The test is bundled into a temp folder, so the repo root comes from the runner
// (cwd is the repo root when run directly).
const root = process.env.PENCRAFT_REPO_ROOT || process.cwd()
const API_KEY = 'sk-test-PC-CANARY-rollback-0004'

function makeCipher(): KeyCrypto {
  return {
    encrypt(value: string): string {
      return 'enc:' + Buffer.from(value, 'utf8').toString('base64')
    },
    decrypt(value: string): string {
      if (value.startsWith('enc:')) return Buffer.from(value.slice(4), 'base64').toString('utf8')
      if (value.startsWith('b64:')) return Buffer.from(value.slice(4), 'base64').toString('utf8')
      return ''
    },
  }
}

function gitShow(path: string): string {
  return execFileSync('git', ['show', `v2.1.3:${path}`], { cwd: root, encoding: 'utf8' })
}

test('v2.1.3 Store reads a 2.2.0 settings file, keeps the secret, and rollback loses only adaptive and timed pauses', async (t) => {
  let oldStoreTs: string
  let oldWritingTs: string
  try {
    oldStoreTs = gitShow('desktop/electron/engine/store.ts')
    oldWritingTs = gitShow('desktop/shared/writing.ts')
  } catch {
    t.skip('git tag v2.1.3 is not available in this clone')
    return
  }
  const esbuild = join(root, 'desktop', 'node_modules', 'esbuild', 'bin', 'esbuild')
  if (!existsSync(esbuild)) {
    t.skip('desktop/node_modules/esbuild is not installed')
    return
  }

  const dir = mkdtempSync(join(tmpdir(), 'pencraft-rollback-'))
  try {
    mkdirSync(join(dir, 'desktop', 'electron', 'engine'), { recursive: true })
    mkdirSync(join(dir, 'desktop', 'shared'), { recursive: true })
    writeFileSync(join(dir, 'desktop', 'electron', 'engine', 'store.ts'), oldStoreTs, 'utf8')
    writeFileSync(join(dir, 'desktop', 'shared', 'writing.ts'), oldWritingTs, 'utf8')

    // A 2.2.0 profile with an encrypted secret, adaptive learning and a timed pause.
    const userData = join(dir, 'userdata')
    const cipher = makeCipher()
    const current = new Store(userData, ['en'], cipher)
    current.saveCustom({ preset: 'api', endpoint: 'https://api.example.invalid/v1', model: 'model-a', apiKey: API_KEY, useStoredKey: false })
    const until = Date.now() + 60 * 60 * 1000
    current.updateSettings({
      adaptive: {
        enabled: true,
        entries: [{ context: 'notepad', original: 'teh', replacement: 'the', category: 'Spelling', accepted: 4, dismissed: 0, updatedAt: 1234 }],
      },
      pausedUntil: { notepad: until },
      personalDictionary: ['Acme'],
    })
    const beforeRollback = JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8'))
    assert.equal(beforeRollback.settings.adaptive.enabled, true)
    assert.equal(beforeRollback.settings.pausedUntil.notepad, until)

    // Run the real v2.1.3 Store from the tag against that folder.
    const probe = join(dir, 'probe.ts')
    writeFileSync(
      probe,
      `
import { Store } from './desktop/electron/engine/store'
const cipher = {
  encrypt(value: string) { return 'enc:' + Buffer.from(value, 'utf8').toString('base64') },
  decrypt(value: string) {
    if (value.startsWith('enc:')) return Buffer.from(value.slice(4), 'base64').toString('utf8')
    if (value.startsWith('b64:')) return Buffer.from(value.slice(4), 'base64').toString('utf8')
    return ''
  },
}
const store = new Store(${JSON.stringify(userData)}, ['en'], cipher)
const settings = store.getSettings() as unknown as Record<string, unknown>
const secret = store.getCustomSecret()
const kept = store.updateSettings({ personalDictionary: ['Acme', 'Newword'] })
console.log(JSON.stringify({
  engineMode: settings.engineMode,
  apiKey: secret?.apiKey ?? '',
  hasAdaptive: Object.prototype.hasOwnProperty.call(settings, 'adaptive'),
  hasPausedUntil: Object.prototype.hasOwnProperty.call(settings, 'pausedUntil'),
  dictionary: kept.personalDictionary,
}))
`,
      'utf8',
    )
    execFileSync(esbuild, [probe, '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, 'probe.mjs')}`], {
      cwd: join(root, 'desktop'),
      stdio: 'pipe',
    })
    const output = execFileSync(process.execPath, [join(dir, 'probe.mjs')], { encoding: 'utf8' })
    const result = JSON.parse(output.trim().split('\n').pop() as string)
    assert.equal(result.engineMode, 'custom')
    assert.equal(result.apiKey, API_KEY, 'v2.1.3 decrypts the 2.2.0 enc: secret')
    assert.equal(result.hasAdaptive, false)
    assert.equal(result.hasPausedUntil, false)
    assert.deepEqual(result.dictionary, ['acme', 'newword'])

    // The old build's save dropped adaptive and pausedUntil from disk.
    const afterRollback = JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8'))
    assert.equal('adaptive' in afterRollback.settings, false)
    assert.equal('pausedUntil' in afterRollback.settings, false)
    assert.equal(afterRollback.custom.apiKeyEnc.startsWith('enc:'), true)

    // Upgrading to 2.2.0 again: secret and dictionary survive; adaptive and timed pauses start clean.
    const back = new Store(userData, ['en'], cipher)
    assert.equal(back.getCustomSecret()?.apiKey, API_KEY)
    assert.deepEqual(back.getSettings().adaptive, { enabled: false, entries: [] })
    assert.deepEqual(back.getSettings().pausedUntil, {})
    assert.deepEqual(back.getSettings().personalDictionary, ['acme', 'newword'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
