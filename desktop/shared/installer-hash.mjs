import { createHash } from 'node:crypto'

export function installerBytesMatch(bytes, expectedSha256) {
  const expected = String(expectedSha256 || '').toLowerCase()
  if (!/^[a-f0-9]{64}$/.test(expected)) return { ok: false, reason: 'missing_checksum' }
  if (bytes == null) return { ok: false, reason: 'missing' }
  const actual = createHash('sha256').update(bytes).digest('hex')
  if (actual !== expected) return { ok: false, reason: 'changed', actual }
  return { ok: true, actual }
}
