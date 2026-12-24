import { execFile } from 'node:child_process'
import { createPublicKey, verify } from 'node:crypto'
import { open, readFile, rename, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import type { TeamsModule } from '../desktop/electron/teams'
import type { EngineMode, TeamsActivation, TeamsInfo } from '../desktop/shared/types'
import type { RawIssue } from '../desktop/electron/engine/rules'

declare const PENCRAFT_TEAMS_KEY: string

type License = Pick<TeamsInfo, 'organization' | 'seats' | 'expiresAt'>
type Policy = Pick<TeamsInfo, 'lockedEngine' | 'disableUpdater' | 'telemetryFree'> & {
  styleGuide?: string
  licenseKey?: string
}
type Guide = { dictionary: ReadonlySet<string>; rules: { pattern: RegExp; replacement: string; note: string }[] }

const run = promisify(execFile)
const emptyGuide: Guide = { dictionary: new Set(), rules: [] }
const limit = 256 * 1024

function readLicense(key: string): License | undefined {
  if (key.length > 8192 || !/^[\w-]+\.[\w-]+$/.test(key)) return
  try {
    const [encoded, signature] = key.split('.')
    const publicKey = createPublicKey(PENCRAFT_TEAMS_KEY)
    if (publicKey.asymmetricKeyType !== 'ed25519') return
    const body = Buffer.from(encoded, 'base64url')
    if (!verify(null, body, publicKey, Buffer.from(signature, 'base64url'))) return
    const { organization, seats, expiresAt } = JSON.parse(body.toString('utf8'))
    if (typeof organization !== 'string' || !organization.trim() || organization.length > 200) return
    if (!Number.isSafeInteger(seats) || seats < 1) return
    if (typeof expiresAt !== 'string' || !(Date.parse(expiresAt) > Date.now())) return
    return { organization, seats, expiresAt }
  } catch {
    return
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

async function readPolicy(): Promise<Policy> {
  try {
    let values: Record<string, unknown>
    const options = { timeout: 2000, maxBuffer: limit, windowsHide: true, encoding: 'utf8' as const }
    if (process.platform === 'win32') {
      const reg = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe')
      const { stdout } = await run(reg, ['query', 'HKLM\\SOFTWARE\\Policies\\Pencraft', '/reg:64'], options)
      values = Object.fromEntries(stdout.split(/\r?\n/).flatMap((line) => {
        const match = /^\s*(\w+)\s+(REG_SZ|REG_DWORD)\s+(.*?)\s*$/.exec(line)
        return match ? [[match[1], match[2] === 'REG_DWORD' ? Number(match[3]) : match[3]]] : []
      }))
    } else if (process.platform === 'darwin') {
      const { stdout } = await run('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '/Library/Managed Preferences/com.pencraft.desktop.plist'], options)
      values = asObject(JSON.parse(stdout))
    } else {
      return {}
    }
    const mode = values.AiProvider
    const supported = ['offline', 'light', 'custom', 'account']
    const flag = (value: unknown) => value === true || value === 1 ? true : value === false || value === 0 ? false : undefined
    return {
      lockedEngine: typeof mode === 'string' && supported.includes(mode) ? mode as EngineMode : undefined,
      telemetryFree: flag(values.TelemetryFree),
      disableUpdater: flag(values.DisableUpdater),
      styleGuide: typeof values.StyleGuideUrl === 'string' ? values.StyleGuideUrl : undefined,
      licenseKey: typeof values.TeamsLicense === 'string' ? values.TeamsLicense : undefined,
    }
  } catch {
    return {}
  }
}

async function readGuideSource(source: string): Promise<string> {
  if (source.startsWith('https://')) {
    const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(5000) })
    if (!response.ok || !response.body) throw new Error('Unable to fetch style guide.')
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let length = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        length += value.byteLength
        if (length > limit) throw new Error('Style guide exceeds the size limit.')
        chunks.push(value)
      }
    } finally {
      await reader.cancel().catch(() => undefined)
    }
    return Buffer.concat(chunks).toString('utf8')
  }
  if (!isAbsolute(source)) throw new Error('Use HTTPS or an absolute path.')
  const file = await open(source, 'r')
  try {
    if (!(await file.stat()).isFile()) throw new Error('Use a regular file for the style guide.')
    const buffer = Buffer.alloc(limit + 1)
    const { bytesRead } = await file.read(buffer)
    if (bytesRead > limit) throw new Error('Style guide exceeds the size limit.')
    return buffer.toString('utf8', 0, bytesRead)
  } finally {
    await file.close()
  }
}

async function readGuide(source?: string): Promise<Guide> {
  if (!source) return emptyGuide
  const data = asObject(JSON.parse(await readGuideSource(source)))
  const list = (value: unknown) => Array.isArray(value) ? value.slice(0, 1000) : []
  const term = (value: unknown) => typeof value === 'string' && value.length <= 80 ? value.trim() : ''
  const dictionary = new Set(list(data.dictionary).map(term).filter(Boolean).map((word) => word.toLowerCase()))
  const rules: Guide['rules'] = []
  const add = (from: string, replacement: string, note: string) => {
    if (!from || from === replacement) return
    const literal = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, 'giu')
    rules.push({ pattern, replacement, note })
  }
  for (const value of list(data.bannedTerms)) add(term(value), '', 'Remove this term to follow the team style guide.')
  for (const value of list(data.preferredTerms)) {
    const rule = asObject(value)
    const replacement = term(rule.to)
    if (replacement) add(term(rule.from), replacement, `Use “${replacement}” in team writing.`)
  }
  for (const value of list(data.brandVoiceRules)) {
    const rule = asObject(value)
    const replacement = term(rule.to)
    if (replacement) add(term(rule.from), replacement, term(rule.note) || 'Follow the team’s brand voice.')
  }
  return { dictionary, rules }
}

export async function createTeams(userData: string): Promise<TeamsModule> {
  const path = join(userData, 'teams.json')
  const available = Boolean(PENCRAFT_TEAMS_KEY)
  const policy = available ? await readPolicy() : {}
  const managedKey = policy.licenseKey?.trim()
  let license: License | undefined
  let guide = emptyGuide
  let operations = Promise.resolve()
  const active = () => license && Date.parse(license.expiresAt) > Date.now() ? license : undefined

  if (available) {
    const saved = await readFile(path, 'utf8').then((raw) => asObject(JSON.parse(raw))).catch(() => ({} as Record<string, unknown>))
    const key = managedKey || (typeof saved.key === 'string' ? saved.key : '')
    license = readLicense(key)
    if (license) guide = await readGuide(policy.styleGuide ?? (typeof saved.styleGuide === 'string' ? saved.styleGuide : undefined)).catch(() => emptyGuide)
  }

  async function activate(input: TeamsActivation): Promise<void> {
    if (!available || managedKey || !input || typeof input.key !== 'string') return
    const key = input.key.trim()
    const nextLicense = readLicense(key)
    if (!nextLicense) return
    const styleGuide = typeof input.styleGuide === 'string' ? input.styleGuide.trim() : undefined
    const nextGuide = await readGuide(policy.styleGuide ?? styleGuide)
    const temp = `${path}.tmp`
    await writeFile(temp, JSON.stringify({ key, styleGuide }), { mode: 0o600 })
    await rename(temp, path)
    license = nextLicense
    guide = nextGuide
  }

  return {
    available,
    info: () => {
      const current = active()
      return current && { ...current, lockedEngine: policy.lockedEngine, telemetryFree: policy.telemetryFree, disableUpdater: policy.disableUpdater }
    },
    activate: (input) => {
      const operation = operations.then(() => activate(input))
      operations = operation.catch(() => undefined)
      return operation
    },
    dictionary: () => active() ? guide.dictionary : emptyGuide.dictionary,
    check: (text) => {
      if (!active()) return []
      const issues: RawIssue[] = []
      for (const { pattern, replacement, note } of guide.rules) {
        for (const match of text.matchAll(pattern)) {
          if (match.index === undefined || match[0] === replacement) continue
          issues.push({ start: match.index, end: match.index + match[0].length, original: match[0], replacement, note, category: 'Style' })
          if (issues.length >= 80) return issues
        }
      }
      return issues
    },
  }
}
