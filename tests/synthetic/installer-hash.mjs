import assert from 'node:assert/strict'
import fs from 'node:fs'
import { installerBytesMatch } from '../../desktop/shared/installer-hash.mjs'
import { createHash } from 'node:crypto'

const bytes = Buffer.from('pencraft-installer-bytes')
const hash = createHash('sha256').update(bytes).digest('hex')
const match = installerBytesMatch(bytes, hash)
assert.equal(match.ok, true)
assert.equal(match.reason, undefined)

const changed = Buffer.from('pencraft-installer-byteS')
const modified = installerBytesMatch(changed, hash)
assert.equal(modified.ok, false)
assert.equal(modified.reason, 'changed')

const missing = installerBytesMatch(null, hash)
assert.equal(missing.ok, false)
assert.equal(missing.reason, 'missing')

const source = fs.readFileSync(new URL('../../desktop/electron/updater.ts', import.meta.url), 'utf8')
const installAt = source.indexOf('install(): UpdateState')
const spawnAt = source.indexOf('spawn(this.installerPath', installAt)
const checkAt = source.indexOf('installerBytesMatch(staged', installAt)
assert.ok(checkAt > installAt && checkAt < spawnAt, 'hash must be rechecked immediately before install')
assert.match(source, /export function isNewerVersion/)
console.log('PASS installer hash recheck: match, changed, missing; spawn stays after the check')
