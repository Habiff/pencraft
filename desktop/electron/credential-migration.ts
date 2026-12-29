// One-time upgrade of legacy base64-encoded secrets to the system keychain.
// Runs before the Store loads settings.json. It never logs or returns secret
// values, never touches unrelated fields and leaves the file unchanged when
// encryption is unavailable or any step fails.

import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeSync,
} from 'node:fs'

export interface SecretCipher {
  canEncrypt(): boolean
  encrypt(value: string): string
}

export type CredentialMigrationStatus = 'none' | 'migrated' | 'skipped' | 'unreadable' | 'error'

export interface CredentialMigrationResult {
  status: CredentialMigrationStatus
  migrated: number
  skipped: number
}

const LEGACY_PREFIX = 'b64:'

// Only these three fields ever hold encrypted secrets in settings.json.
const SECRET_FIELDS: ReadonlyArray<{ section: 'custom' | 'account'; key: 'apiKeyEnc' | 'accessTokenEnc' | 'refreshTokenEnc' }> = [
  { section: 'custom', key: 'apiKeyEnc' },
  { section: 'account', key: 'accessTokenEnc' },
  { section: 'account', key: 'refreshTokenEnc' },
]

export function isLegacySecret(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(LEGACY_PREFIX)
}

/**
 * Decode a legacy `b64:` value (base64 alphabet only). Non-canonical padding or
 * length is accepted the same way the runtime read fallback in main.ts
 * makeCrypto() accepts it (`Buffer.from(payload, 'base64')`), so a working
 * secret such as `b64:YWJj=` is upgraded instead of skipped. Payloads with
 * characters outside the base64 alphabet, or that decode to no text, return
 * null and stay untouched.
 */
export function decodeLegacySecret(value: string): string | null {
  if (!isLegacySecret(value)) return null
  const payload = value.slice(LEGACY_PREFIX.length)
  if (!payload || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null
  const text = Buffer.from(payload, 'base64').toString('utf8')
  return text.length > 0 ? text : null
}

function atomicWrite(file: string, contents: string): void {
  const temp = `${file}.migrate.tmp`
  let descriptor: number | null = null
  try {
    descriptor = openSync(temp, 'w', 0o600)
    writeSync(descriptor, contents, null, 'utf8')
    fsyncSync(descriptor)
    closeSync(descriptor)
    descriptor = null
    renameSync(temp, file)
  } catch (error) {
    if (descriptor !== null) {
      try { closeSync(descriptor) } catch { /* ignore */ }
    }
    try { unlinkSync(temp) } catch { /* ignore */ }
    throw error
  }
}

/**
 * Upgrade legacy `b64:` secrets in settings.json to the cipher's encoding.
 * Returns counts only; values are never logged or included in the result.
 */
export function migrateLegacySecrets(file: string, cipher: SecretCipher): CredentialMigrationResult {
  if (!existsSync(file)) return { status: 'none', migrated: 0, skipped: 0 }

  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return { status: 'unreadable', migrated: 0, skipped: 0 }
  }

  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { status: 'unreadable', migrated: 0, skipped: 0 }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { status: 'unreadable', migrated: 0, skipped: 0 }
  }

  const record = data as Record<string, unknown>
  const pending: Array<{ target: Record<string, unknown>; key: string; plain: string }> = []
  let skipped = 0

  for (const field of SECRET_FIELDS) {
    const section = record[field.section]
    if (!section || typeof section !== 'object' || Array.isArray(section)) continue
    const target = section as Record<string, unknown>
    const value = target[field.key]
    if (!isLegacySecret(value)) continue
    const plain = decodeLegacySecret(value)
    if (plain === null) {
      skipped += 1
      continue
    }
    pending.push({ target, key: field.key, plain })
  }

  if (pending.length === 0) {
    return { status: skipped > 0 ? 'skipped' : 'none', migrated: 0, skipped }
  }

  let canEncrypt = false
  try {
    canEncrypt = cipher.canEncrypt()
  } catch {
    canEncrypt = false
  }
  if (!canEncrypt) {
    return { status: 'skipped', migrated: 0, skipped: skipped + pending.length }
  }

  const upgraded: Array<{ target: Record<string, unknown>; key: string; encrypted: string }> = []
  try {
    for (const item of pending) {
      const encrypted = cipher.encrypt(item.plain)
      if (typeof encrypted !== 'string' || !encrypted || encrypted === item.plain) {
        throw new Error('Encryption did not return a wrapped secret')
      }
      upgraded.push({ target: item.target, key: item.key, encrypted })
    }
  } catch {
    // Fail closed: no partial rewrite when any value cannot be encrypted.
    return { status: 'error', migrated: 0, skipped: skipped + pending.length }
  }

  for (const item of upgraded) item.target[item.key] = item.encrypted
  try {
    atomicWrite(file, JSON.stringify(record, null, 2))
  } catch {
    return { status: 'error', migrated: 0, skipped: skipped + pending.length }
  }
  return { status: 'migrated', migrated: upgraded.length, skipped }
}
