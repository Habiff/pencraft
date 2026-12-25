// Credential migration and local storage checks (no Electron, no keychain, no network).
// Build and run from desktop/:
//   npx esbuild scripts/check-credentials.ts --bundle --platform=node --format=esm --outfile=scripts/.check-credentials.mjs
//   node scripts/.check-credentials.mjs

import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  decodeLegacySecret,
  isLegacySecret,
  migrateLegacySecrets,
  type SecretCipher,
} from '../electron/credential-migration'

let passed = 0
let failed = 0

async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn()
    passed += 1
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const legacy = (value: string) => `b64:${Buffer.from(value, 'utf8').toString('base64')}`

function secureCipher(options: { available?: boolean; failOn?: string; canEncryptThrows?: boolean } = {}) {
  let calls = 0
  const cipher: SecretCipher = {
    canEncrypt() {
      if (options.canEncryptThrows) throw new Error('keychain unavailable')
      return options.available !== false
    },
    encrypt(value: string) {
      calls += 1
      if (options.failOn && value === options.failOn) throw new Error('keychain locked')
      return `enc:${Buffer.from(value, 'utf8').toString('base64')}`
    },
  }
  return { cipher, calls: () => calls }
}

function decryptWrapped(value: string): string {
  assert.ok(value.startsWith('enc:'))
  return Buffer.from(value.slice(4), 'base64').toString('utf8')
}

function withDir(fn: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'pencraft-credentials-'))
  try {
    fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const secrets = {
  apiKey: 'sk-test-PC-CANARY-api-key',
  access: 'oauth-access-PC-CANARY',
  refresh: 'oauth-refresh-PC-CANARY',
}

async function main() {
  const logged: string[] = []
  const originalLog = console.log
  const originalWarn = console.warn
  const originalError = console.error

  await check('legacy prefix and lenient base64 decoding (same as the read fallback)', () => {
    assert.equal(isLegacySecret('b64:YWJj'), true)
    assert.equal(isLegacySecret('enc:YWJj'), false)
    assert.equal(isLegacySecret(null), false)
    assert.equal(decodeLegacySecret('b64:YWJj'), 'abc')
    assert.equal(decodeLegacySecret(legacy('key with spaces+symbols!')), 'key with spaces+symbols!')
    assert.equal(decodeLegacySecret('b64:'), null)
    assert.equal(decodeLegacySecret('b64:!!!'), null)
    assert.equal(decodeLegacySecret('b64:A'), null)
    // Non-canonical base64 alphabet values decode like main.ts makeCrypto(),
    // so a readable secret such as b64:YWJj= is upgraded. Junk is skipped.
    assert.equal(decodeLegacySecret('b64:YWJ'), 'ab')
    assert.equal(decodeLegacySecret('b64:YWJj='), 'abc')
    assert.equal(decodeLegacySecret('b64:YWJj==='), null)
    assert.equal(decodeLegacySecret('b64:!!!not-base64!!!'), null)
    assert.equal(decodeLegacySecret('b64:YQ=='), 'a')
    assert.equal(decodeLegacySecret('enc:YWJj'), null)
  })

  await check('missing settings file is left alone', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      const { cipher, calls } = secureCipher()
      assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'none', migrated: 0, skipped: 0 })
      assert.equal(existsSync(file), false)
      assert.equal(calls(), 0)
    })
  })

  await check('non-legacy data is untouched and not re-encrypted', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      const original = JSON.stringify({
        settings: { shortcut: 'CommandOrControl+Shift+Space', notes: 'b64:not-a-secret-field' },
        custom: { preset: 'api', endpoint: 'https://x.invalid/v1', model: 'm', apiKeyEnc: 'enc:QUJD' },
        account: { provider: 'anthropic', accessTokenEnc: 'enc:REVG', refreshTokenEnc: null },
        history: [{ id: 'h', at: 1, text: 'b64:keep' }],
      }, null, 2)
      writeFileSync(file, original)
      const { cipher, calls } = secureCipher()
      assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'none', migrated: 0, skipped: 0 })
      assert.equal(readFileSync(file, 'utf8'), original)
      assert.equal(calls(), 0)
    })
  })

  await check('legacy secrets are upgraded once, atomically, with owner-only permissions', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      writeFileSync(file, JSON.stringify({
        settings: { launchAtLogin: true, shortcut: 'Ctrl+Shift+Space' },
        custom: { preset: 'api', endpoint: 'https://api.example/v1', model: 'model-a', apiKeyEnc: legacy(secrets.apiKey) },
        account: {
          provider: 'openai', account: 'me', model: 'gpt', models: ['gpt'], expiresAt: 99, accountId: 'acct',
          accessTokenEnc: legacy(secrets.access), refreshTokenEnc: legacy(secrets.refresh),
        },
        history: [{ id: 'h1', at: 1, text: 'untouched' }],
        extensionToken: 'a'.repeat(48),
        extra: { keep: 'b64:not-a-field' },
      }, null, 2))
      const { cipher, calls } = secureCipher()
      const result = migrateLegacySecrets(file, cipher)
      assert.deepEqual(result, { status: 'migrated', migrated: 3, skipped: 0 })
      assert.equal(calls(), 3)
      const raw = readFileSync(file, 'utf8')
      assert.ok(!raw.includes(secrets.apiKey) && !raw.includes(secrets.access) && !raw.includes(secrets.refresh), 'no plaintext on disk')
      const saved = JSON.parse(raw)
      assert.equal(isLegacySecret(saved.custom.apiKeyEnc), false, 'custom key migrated')
      assert.equal(isLegacySecret(saved.account.accessTokenEnc), false, 'access token migrated')
      assert.equal(isLegacySecret(saved.account.refreshTokenEnc), false, 'refresh token migrated')
      assert.equal(decryptWrapped(saved.custom.apiKeyEnc), secrets.apiKey)
      assert.equal(decryptWrapped(saved.account.accessTokenEnc), secrets.access)
      assert.equal(decryptWrapped(saved.account.refreshTokenEnc), secrets.refresh)
      assert.equal(saved.custom.endpoint, 'https://api.example/v1')
      assert.equal(saved.account.accountId, 'acct')
      assert.equal(saved.settings.shortcut, 'Ctrl+Shift+Space')
      assert.equal(saved.history[0].text, 'untouched')
      assert.equal(saved.extensionToken, 'a'.repeat(48))
      assert.equal(saved.extra.keep, 'b64:not-a-field')
      assert.equal(existsSync(`${file}.migrate.tmp`), false)
      if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)

      // A second run finds nothing to do and does not re-encrypt.
      const again = secureCipher()
      assert.deepEqual(migrateLegacySecrets(file, again.cipher), { status: 'none', migrated: 0, skipped: 0 })
      assert.equal(again.calls(), 0)
      assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), saved)
    })
  })

  await check('locked keychain leaves the file byte-for-byte unchanged', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      const original = JSON.stringify({
        custom: { apiKeyEnc: legacy(secrets.apiKey) },
        account: { accessTokenEnc: legacy(secrets.access) },
      }, null, 2)
      writeFileSync(file, original)
      for (const options of [{ available: false }, { canEncryptThrows: true }]) {
        const { cipher, calls } = secureCipher(options)
        assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'skipped', migrated: 0, skipped: 2 })
        assert.equal(readFileSync(file, 'utf8'), original)
        assert.equal(calls(), 0)
      }
      assert.equal(existsSync(`${file}.migrate.tmp`), false)
    })
  })

  await check('malformed legacy values are skipped without blocking valid ones', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      writeFileSync(file, JSON.stringify({
        custom: { apiKeyEnc: 'b64:!!!not-base64!!!' },
        account: { accessTokenEnc: legacy(secrets.access), refreshTokenEnc: 'b64:' },
      }, null, 2))
      const { cipher } = secureCipher()
      const result = migrateLegacySecrets(file, cipher)
      assert.deepEqual(result, { status: 'migrated', migrated: 1, skipped: 2 })
      const saved = JSON.parse(readFileSync(file, 'utf8'))
      assert.equal(saved.custom.apiKeyEnc, 'b64:!!!not-base64!!!')
      assert.equal(saved.account.refreshTokenEnc, 'b64:')
      assert.equal(decryptWrapped(saved.account.accessTokenEnc), secrets.access)
    })
  })

  await check('only malformed values present returns skipped and unchanged', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      const original = JSON.stringify({ custom: { apiKeyEnc: 'b64:%%%' } }, null, 2)
      writeFileSync(file, original)
      const { cipher } = secureCipher()
      assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'skipped', migrated: 0, skipped: 1 })
      assert.equal(readFileSync(file, 'utf8'), original)
    })
  })

  await check('encryption failure leaves no partial migration and no temp file', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      const original = JSON.stringify({
        custom: { apiKeyEnc: legacy(secrets.apiKey) },
        account: { accessTokenEnc: legacy(secrets.access) },
      }, null, 2)
      writeFileSync(file, original)
      const { cipher } = secureCipher({ failOn: secrets.access })
      assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'error', migrated: 0, skipped: 2 })
      assert.equal(readFileSync(file, 'utf8'), original)
      assert.equal(existsSync(`${file}.migrate.tmp`), false)
    })
  })

  await check('an unwrapped cipher result fails closed', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      const original = JSON.stringify({ custom: { apiKeyEnc: legacy(secrets.apiKey) } }, null, 2)
      writeFileSync(file, original)
      const plainCipher: SecretCipher = { canEncrypt: () => true, encrypt: (value) => value }
      assert.deepEqual(migrateLegacySecrets(file, plainCipher), { status: 'error', migrated: 0, skipped: 1 })
      assert.equal(readFileSync(file, 'utf8'), original)
    })
  })

  await check('corrupt or non-object settings files are reported, not rewritten', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      for (const content of ['{not json', '[]', 'null', '"text"', '']) {
        writeFileSync(file, content)
        const { cipher, calls } = secureCipher()
        assert.deepEqual(migrateLegacySecrets(file, cipher), { status: 'unreadable', migrated: 0, skipped: 0 })
        assert.equal(readFileSync(file, 'utf8'), content)
        assert.equal(calls(), 0)
      }
    })
  })

  await check('migration output never contains secret values', () => {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      writeFileSync(file, JSON.stringify({ custom: { apiKeyEnc: legacy(secrets.apiKey) } }, null, 2))
      const { cipher } = secureCipher()
      const result = migrateLegacySecrets(file, cipher)
      const serialized = JSON.stringify(result)
      assert.ok(!serialized.includes(secrets.apiKey))
      assert.ok(!serialized.includes('PC-CANARY'))
      assert.deepEqual(Object.keys(result).sort(), ['migrated', 'skipped', 'status'])
    })
  })

  // The module under test must not write secrets to the console.
  console.log = (...args: unknown[]) => { logged.push(args.map(String).join(' ')) }
  console.warn = (...args: unknown[]) => { logged.push(args.map(String).join(' ')) }
  try {
    withDir((dir) => {
      const file = join(dir, 'settings.json')
      writeFileSync(file, JSON.stringify({ custom: { apiKeyEnc: legacy(secrets.apiKey) } }, null, 2))
      migrateLegacySecrets(file, secureCipher().cipher)
      migrateLegacySecrets(file, secureCipher({ available: false }).cipher)
    })
  } finally {
    console.log = originalLog
    console.warn = originalWarn
    console.error = originalError
  }

  await check('migration writes no log lines and logs no secret values', () => {
    for (const line of logged) {
      assert.ok(!line.includes('PC-CANARY'), 'secret leaked to log')
    }
  })

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

await main()
