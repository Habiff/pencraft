export interface InstallerMatchOk {
  ok: true
  actual: string
}

export interface InstallerMatchFailure {
  ok: false
  reason: 'missing_checksum' | 'missing' | 'changed'
  actual?: string
}

export type InstallerMatch = InstallerMatchOk | InstallerMatchFailure

export function installerBytesMatch(
  bytes: Uint8Array | null | undefined,
  expectedSha256: string,
): InstallerMatch
