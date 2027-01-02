// Settings upgrade / rollback checks for the 2.2.0 desktop Store.
// Bundled with esbuild and run with `node --test` by tests/migration/run.mjs.
// Uses the real Store, credential migration, pause sanitizer and catalog code.

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { migrateLegacySecrets } from '../../desktop/electron/credential-migration'
import { Store, type KeyCrypto } from '../../desktop/electron/engine/store'
import { CATALOG_BY_ID } from '../../desktop/electron/engine/catalog'

const API_KEY = 'sk-test-PC-CANARY-api-key-0001'
const ACCESS = 'oauth-access-PC-CANARY-0002'
const REFRESH = 'oauth-refresh-PC-CANARY-0003'
const ENCODED_KEY = 'enc:' + Buffer.from(API_KEY, 'utf8').toString('base64')
const legacy = (value: string) => 'b64:' + Buffer.from(value, 'utf8').toString('base64')

function makeCipher(initial: { available?: boolean; locked?: boolean } = {}) {
  const state = { available: initial.available ?? true, locked: initial.locked ?? false }
  const cipher: KeyCrypto & { canEncrypt(): boolean } = {
    canEncrypt: () => state.available,
    encrypt(value: string): string {
      if (!state.available) throw new Error('keychain unavailable')
      return 'enc:' + Buffer.from(value, 'utf8').toString('base64')
    },
    decrypt(value: string): string {
      if (value.startsWith('enc:')) {
        if (!state.available || state.locked) throw new Error('keychain locked')
        return Buffer.from(value.slice(4), 'base64').toString('utf8')
      }
      // Mirrors main.ts makeCrypto(): legacy b64 stays readable when the keychain is locked.
      if (value.startsWith('b64:')) return Buffer.from(value.slice(4), 'base64').toString('utf8')
      return ''
    },
  }
  return { cipher, state }
}

async function withDir(fn: (dir: string) => void | Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'pencraft-migration-store-'))
  try {
    await fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function legacyShape(shape: 'v2.1.0' | 'v2.1.3'): Record<string, any> {
  const data: Record<string, any> = {
    settings: {
      shortcut: 'CommandOrControl+Shift+Space',
      launchAtLogin: false,
      autoAiOnCapture: true,
      autoDetectLanguage: true,
      defaultLanguage: 'auto',
      enabledLanguages: ['en', 'de', 'xx-unknown', 42, 'de'],
      engineMode: 'custom',
      lightThreads: 6,
      lightIdleMinutes: 30,
      liveCheckingEnabled: true,
      // v2.1.x shapes never had pausedUntil or adaptive.
      pausedApps: [' Notepad.exe ', 'notepad.exe', 'WINWORD.EXE', '', 7],
      personalDictionary: ['Acme', 'acme', ''],
      showFloatingPill: true,
      showInlineUnderlines: false,
      tourCompleted: true,
      writingPreferences: { categories: ['Spelling', 'Grammar'], longSentenceWords: 25, goal: 'business' },
    },
    custom: { preset: 'api', endpoint: 'https://api.example.invalid/v1', model: 'model-a', apiKeyEnc: legacy(API_KEY) },
    account:
      shape === 'v2.1.0'
        ? {
            provider: 'openai',
            account: 'user@example.invalid',
            model: 'gpt-x',
            models: ['gpt-x', 'gpt-y'],
            accessTokenEnc: legacy(ACCESS),
            refreshTokenEnc: legacy(REFRESH),
            expiresAt: 4102444800,
            accountId: 'acct-1',
          }
        : null,
    history: [{ id: 'h1', at: 1700000000000, languageName: 'English', fixes: 2, engineLabel: 'Built-in checks' }],
    extensionToken: 'b'.repeat(48),
    insights: { '2026-12-24': { checks: 3, fixes: 2, words: 120, aiActions: 1, byCategory: { Spelling: 1, Grammar: 1 } } },
  }
  if (shape === 'v2.1.3') data.custom.apiKeyEnc = ENCODED_KEY
  return data
}

test('v2.1.0 settings file upgrades: secrets move to enc:, new defaults fill in, old values survive', async () => {
  await withDir((dir) => {
    const file = join(dir, 'settings.json')
    const original = legacyShape('v2.1.0')
    writeFileSync(file, JSON.stringify(original, null, 2), 'utf8')
    const { cipher } = makeCipher()

    const result = migrateLegacySecrets(file, cipher)
    assert.deepEqual(result, { status: 'migrated', migrated: 3, skipped: 0 })
    const text = readFileSync(file, 'utf8')
    assert.equal(text.includes(API_KEY), false)
    assert.equal(text.includes(ACCESS), false)
    assert.equal(text.includes(REFRESH), false)
    assert.equal(text.includes('b64:'), false)
    const migrated = JSON.parse(text)
    assert.equal(migrated.custom.apiKeyEnc.startsWith('enc:'), true)
    assert.equal(migrated.account.accessTokenEnc.startsWith('enc:'), true)
    assert.equal(migrated.account.refreshTokenEnc.startsWith('enc:'), true)
    // Everything that is not a secret keeps its value.
    assert.deepEqual(migrated.settings, original.settings)
    assert.equal(migrated.custom.endpoint, original.custom.endpoint)
    assert.equal(migrated.custom.model, original.custom.model)
    assert.equal(migrated.account.provider, original.account.provider)
    assert.equal(migrated.account.account, original.account.account)
    assert.deepEqual(migrated.account.models, original.account.models)
    assert.equal(migrated.extensionToken, original.extensionToken)
    assert.deepEqual(migrated.history, original.history)
    assert.deepEqual(migrated.insights, original.insights)
    // POSIX file permissions are meaningful only on POSIX. Windows stat reports
    // synthetic read/write mode bits; it does not report the native ACL.
    if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
    else assert.notEqual(statSync(file).mode & 0o200, 0)
    // A second run is a no-op.
    assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'none', migrated: 0, skipped: 0 })

    const store = new Store(dir, ['en'], cipher)
    const settings = store.getSettings()
    assert.deepEqual(settings.adaptive, { enabled: false, entries: [] })
    assert.deepEqual(settings.pausedUntil, {})
    assert.deepEqual(settings.pausedApps, ['notepad.exe', 'winword.exe'])
    assert.deepEqual(settings.enabledLanguages, ['en', 'de', 'xx-unknown'])
    assert.deepEqual(settings.writingPreferences, { categories: ['Spelling', 'Grammar'], longSentenceWords: 25, goal: 'business' })
    assert.equal(settings.personalDictionary.length, 1)
    assert.equal(settings.engineMode, 'custom')
    assert.equal(settings.liveCheckingEnabled, true)
    assert.equal(settings.showInlineUnderlines, false)
    assert.equal(store.getExtensionToken(), 'b'.repeat(48))
    assert.equal(store.getHistory().length, 1)
    assert.equal(store.getCustomPublic()?.model, 'model-a')
    assert.equal(store.getCustomPublic()?.hasApiKey, true)
    assert.equal(store.getCustomSecret()?.apiKey, API_KEY)
    assert.equal(store.getAccountPublic()?.provider, 'openai')
    assert.deepEqual(store.getAccountPublic()?.models, ['gpt-x', 'gpt-y'])
    assert.equal(store.getAccountSecret()?.accessToken, ACCESS)
    assert.equal(store.getAccountSecret()?.refreshToken, REFRESH)
    assert.equal(store.getAccountSecret()?.accountId, 'acct-1')

    // Reload from disk: same result, nothing is lost.
    const reloaded = new Store(dir, ['en'], cipher)
    assert.equal(reloaded.getCustomSecret()?.apiKey, API_KEY)
    assert.equal(reloaded.getAccountSecret()?.refreshToken, REFRESH)
    assert.deepEqual(reloaded.getSettings().adaptive, { enabled: false, entries: [] })

    // main.ts:593 filters unknown language ids after Store load; the Store itself keeps them.
    assert.equal(CATALOG_BY_ID.has('xx-unknown'), false)
    assert.equal(CATALOG_BY_ID.has('en'), true)
    assert.equal(CATALOG_BY_ID.has('de'), true)
    assert.deepEqual(settings.enabledLanguages.filter((id) => CATALOG_BY_ID.has(id)), ['en', 'de'])
  })
})

test('v2.1.3 settings file with enc: secrets loads without a migration write', async () => {
  await withDir((dir) => {
    const file = join(dir, 'settings.json')
    const original = legacyShape('v2.1.3')
    const bytes = JSON.stringify(original, null, 2)
    writeFileSync(file, bytes, 'utf8')
    const { cipher } = makeCipher()

    assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'none', migrated: 0, skipped: 0 })
    assert.equal(readFileSync(file, 'utf8'), bytes)

    const store = new Store(dir, ['en'], cipher)
    assert.equal(store.getCustomSecret()?.apiKey, API_KEY)
    assert.equal(store.getAccountPublic(), null)
    assert.equal(store.getAccountSecret(), null)
    assert.deepEqual(store.getSettings().adaptive, { enabled: false, entries: [] })
    assert.deepEqual(store.getSettings().pausedUntil, {})
    assert.deepEqual(store.getSettings().pausedApps, ['notepad.exe', 'winword.exe'])
  })
})

test('locked keychain: migration leaves bytes unchanged and legacy b64 secrets still work', async () => {
  await withDir((dir) => {
    const file = join(dir, 'settings.json')
    const bytes = JSON.stringify(legacyShape('v2.1.0'), null, 2)
    writeFileSync(file, bytes, 'utf8')
    const { cipher, state } = makeCipher({ available: false })

    assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'skipped', migrated: 0, skipped: 3 })
    assert.equal(readFileSync(file, 'utf8'), bytes, 'file must be byte-identical when encryption is unavailable')

    const store = new Store(dir, ['en'], cipher)
    assert.equal(store.getCustomPublic()?.hasApiKey, true)
    assert.equal(store.getCustomSecret()?.apiKey, API_KEY)
    assert.equal(store.getAccountSecret()?.accessToken, ACCESS)
    assert.equal(store.getAccountSecret()?.refreshToken, REFRESH)

    // Unlocking the keychain lets the next launch upgrade the same file.
    state.available = true
    assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'migrated', migrated: 3, skipped: 0 })
    const upgraded = new Store(dir, ['en'], cipher)
    assert.equal(upgraded.getCustomSecret()?.apiKey, API_KEY)
  })
})

test('enc: secret cannot be read while locked but ciphertext is kept and returns after unlock', async () => {
  await withDir((dir) => {
    const file = join(dir, 'settings.json')
    const data = legacyShape('v2.1.3')
    writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')
    const { cipher, state } = makeCipher({ locked: true })

    const locked = new Store(dir, ['en'], cipher)
    assert.equal(locked.getCustomPublic()?.hasApiKey, true)
    assert.equal(locked.getCustomSecret()?.apiKey, '')
    const onDisk = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(onDisk.custom.apiKeyEnc, ENCODED_KEY)

    state.locked = false
    const unlocked = new Store(dir, ['en'], cipher)
    assert.equal(unlocked.getCustomSecret()?.apiKey, API_KEY)
  })
})

test('legacy secrets decode like the read fallback; values with no decoded text are skipped', async () => {
  await withDir((dir) => {
    const file = join(dir, 'settings.json')
    const data = legacyShape('v2.1.0')
    data.custom.apiKeyEnc = 'b64:YWJj=' // non-canonical base64; the read fallback decodes it to abc
    data.account.accessTokenEnc = legacy(ACCESS)
    data.account.refreshTokenEnc = 'b64:!!!!' // decodes to no text
    writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')
    const { cipher } = makeCipher()

    assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'migrated', migrated: 2, skipped: 1 })
    const migrated = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(migrated.custom.apiKeyEnc.startsWith('enc:'), true)
    assert.equal(migrated.account.accessTokenEnc.startsWith('enc:'), true)
    assert.equal(migrated.account.refreshTokenEnc, 'b64:!!!!')

    const store = new Store(dir, ['en'], cipher)
    assert.equal(store.getCustomPublic()?.hasApiKey, true)
    // Migration upgraded the non-canonical value with the same decode the read
    // fallback uses ("YWJj=" -> "abc"); the damaged value stays untouched.
    assert.equal(store.getCustomSecret()?.apiKey, 'abc')
    assert.equal(store.getAccountSecret()?.accessToken, ACCESS)
    assert.equal(store.getAccountSecret()?.refreshToken, '')

    const empty = legacyShape('v2.1.0')
    empty.account.accessTokenEnc = 'b64:'
    writeFileSync(file, JSON.stringify(empty, null, 2), 'utf8')
    assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'migrated', migrated: 2, skipped: 1 })
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).account.accessTokenEnc, 'b64:')
  })
})

test('corrupt settings.json is kept as settings.json.broken and a clean file is written', async () => {
  await withDir((dir) => {
    const file = join(dir, 'settings.json')
    const corrupt = '{ this is not json'
    writeFileSync(file, corrupt, 'utf8')
    const { cipher } = makeCipher()

    assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'unreadable', migrated: 0, skipped: 0 })
    assert.equal(readFileSync(file, 'utf8'), corrupt)

    const store = new Store(dir, ['en'], cipher)
    assert.equal(existsSync(`${file}.broken`), true)
    assert.equal(readFileSync(`${file}.broken`, 'utf8'), corrupt)
    const fresh = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(fresh.settings.engineMode, 'light')
    assert.deepEqual(fresh.settings.adaptive, { enabled: false, entries: [] })
    assert.deepEqual(fresh.settings.pausedUntil, {})
    assert.match(store.getExtensionToken(), /^[a-f0-9]{48}$/)

    // A second corrupt file keeps the first backup as .broken.1 and puts the newest at .broken.
    writeFileSync(file, '{ second corrupt', 'utf8')
    new Store(dir, ['en'], cipher)
    assert.equal(readFileSync(`${file}.broken`, 'utf8'), '{ second corrupt')
    assert.equal(readFileSync(`${file}.broken.1`, 'utf8'), corrupt)

    // A third corrupt file uses the next free archive slot; older copies stay.
    writeFileSync(file, '{ third corrupt', 'utf8')
    new Store(dir, ['en'], cipher)
    assert.equal(readFileSync(`${file}.broken`, 'utf8'), '{ third corrupt')
    assert.equal(readFileSync(`${file}.broken.1`, 'utf8'), corrupt)
    assert.equal(readFileSync(`${file}.broken.2`, 'utf8'), '{ second corrupt')
  })
})

test('extension token is kept when valid and regenerated when invalid', async () => {
  await withDir((dir) => {
    const file = join(dir, 'settings.json')
    const data = legacyShape('v2.1.3')
    data.extensionToken = 'not-a-valid-token'
    writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')
    const { cipher } = makeCipher()
    const store = new Store(dir, ['en'], cipher)
    const token = store.getExtensionToken()
    assert.notEqual(token, 'not-a-valid-token')
    assert.match(token, /^[a-f0-9]{48}$/)
    const valid = 'c'.repeat(48)
    data.extensionToken = valid
    writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')
    assert.equal(new Store(dir, ['en'], cipher).getExtensionToken(), valid)
  })
})

test('2.2.0 round-trip keeps adaptive learning and active timed pauses; expired pauses drop', async () => {
  await withDir((dir) => {
    const { cipher } = makeCipher()
    const store = new Store(dir, ['en'], cipher)
    const until = Date.now() + 60 * 60 * 1000
    store.updateSettings({
      adaptive: {
        enabled: true,
        entries: [
          { context: 'notepad', original: 'teh', replacement: 'the', category: 'Spelling', accepted: 4, dismissed: 1, updatedAt: 1234 },
        ],
      },
      pausedUntil: { notepad: until },
    })
    const reloaded = new Store(dir, ['en'], cipher)
    const settings = reloaded.getSettings()
    assert.equal(settings.adaptive.enabled, true)
    assert.equal(settings.adaptive.entries.length, 1)
    assert.equal(settings.adaptive.entries[0].original, 'teh')
    assert.equal(settings.adaptive.entries[0].accepted, 4)
    assert.equal(settings.pausedUntil.notepad, until)

    reloaded.updateSettings({ pausedUntil: { notepad: Date.now() - 1_000 } })
    assert.deepEqual(reloaded.getSettings().pausedUntil, {})
    assert.deepEqual(new Store(dir, ['en'], cipher).getSettings().pausedUntil, {})
  })
})

test('engineMode custom without a saved custom provider stays as-is until main.ts corrects it (source-only note)', async () => {
  await withDir((dir) => {
    const file = join(dir, 'settings.json')
    const data = legacyShape('v2.1.3')
    data.custom = null
    data.settings.engineMode = 'custom'
    writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')
    const { cipher } = makeCipher()
    const store = new Store(dir, ['en'], cipher)
    // Store.load() keeps the mode; main.ts initServices() switches custom/account
    // modes with no saved provider to light (if downloaded) or offline.
    assert.equal(store.getSettings().engineMode, 'custom')
    assert.equal(store.getCustomPublic(), null)
    assert.equal(store.getCustomSecret(), null)
  })
})
