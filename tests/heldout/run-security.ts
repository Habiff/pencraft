// Held-out security/privacy canary checks against the real offline engine.
//
// Build and run from desktop/ (see tests/heldout/run.sh):
//   npx esbuild ../tests/heldout/run-security.ts --bundle --platform=node --format=esm \
//     --outfile=scripts/.heldout-security.mjs \
//     --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
//   node scripts/.heldout-security.mjs
//
// For every fixture this checks:
//   - the offline checker makes zero network connections (fetch and net.Socket are guarded);
//   - no canary or protected value reaches console output, checker notes, or files under
//     the temporary user-data directory;
//   - structured tokens (email, URL, UUID, card, IBAN, hash, MAC, timestamp, version,
//     path, DOI, code identifier, phone, ticket key) are not overlapped by a suggestion;
//   - every reported issue maps back to exact text in the input.
// It exits non-zero when a fixture fails.

import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { BuiltinChecker } from '../../desktop/electron/engine/checker'
import { LanguageManager } from '../../desktop/electron/engine/language-manager'
import type { Issue } from '../../desktop/shared/types'

interface Fixture {
  id: string
  kind: 'canary-context' | 'structured-token'
  text: string
  canary?: string
  protected?: string[]
  notes?: string
}

interface FixtureResult {
  id: string
  kind: string
  passed: boolean
  failures: string[]
  issueCount: number
  issues: Array<{ original: string; replacement: string; category: string }>
  networkAttempts: number
  consoleLeaks: number
  noteLeaks: number
  diskLeaks: number
  protectedOverlaps: Array<{ token: string; original: string; replacement: string; category: string }>
}

const root = resolve(process.cwd(), '..')
const corpusFile = join(root, 'tests', 'heldout', 'corpus', 'security', 'canaries.jsonl')
const outFile = process.env.PENCRAFT_HELDOUT_RESULTS
  ? join(process.env.PENCRAFT_HELDOUT_RESULTS, 'security-canaries.json')
  : join(root, 'tests', 'heldout', 'results', 'security-canaries.json')

function readJsonl<T>(file: string): T[] {
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line, index) => {
      try {
        return JSON.parse(line) as T
      } catch (error) {
        throw new Error(`${file}:${index + 1}: invalid JSON: ${error instanceof Error ? error.message : String(error)}`)
      }
    })
}

function scanDirForLeaks(dir: string, needles: string[]): string[] {
  const hits: string[] = []
  const walk = (current: string) => {
    for (const name of readdirSync(current)) {
      const path = join(current, name)
      let info
      try {
        info = statSync(path)
      } catch {
        continue
      }
      if (info.isDirectory()) {
        walk(path)
      } else if (info.isFile() && info.size <= 8 * 1024 * 1024) {
        const text = readFileSync(path).toString('latin1')
        for (const needle of needles) {
          if (text.includes(needle)) hits.push(`${path} contains ${needle.slice(0, 24)}…`)
        }
      }
    }
  }
  walk(dir)
  return hits
}

function overlaps(issue: Issue, start: number, end: number): boolean {
  return issue.start < end && issue.end > start
}

async function main() {
  const fixtures = readJsonl<Fixture>(corpusFile)
  const realFetch = globalThis.fetch
  const realConnect = net.Socket.prototype.connect
  let networkAttempts: string[] = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.startsWith('data:')) return realFetch(input as RequestInfo, init)
    networkAttempts.push(url.slice(0, 120))
    throw new Error('Unexpected network call: ' + url.slice(0, 120))
  }) as typeof fetch
  // Guard raw TCP connections too; harper.js never opens one.
  ;(net.Socket.prototype as unknown as { connect: (...args: unknown[]) => unknown }).connect = function (...args: unknown[]) {
    const target = typeof args[0] === 'object' && args[0] !== null
      ? JSON.stringify(args[0]).slice(0, 120)
      : String(args[0] ?? '')
    networkAttempts.push('socket:' + target)
    throw new Error('Unexpected socket connection: ' + target)
  }

  const userData = mkdtempSync(join(tmpdir(), 'pencraft-heldout-security-'))
  chmodSync(userData, 0o700)
  const consoleLeaks: string[] = []
  const capturedConsole: string[] = []
  const realConsole = {
    log: console.log.bind(console),
    info: console.info.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
  }
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    console[level] = (...args: unknown[]) => {
      capturedConsole.push(args.map((item) => (typeof item === 'string' ? item : JSON.stringify(item))).join(' '))
    }
  }

  try {
    const checker = new BuiltinChecker(new LanguageManager(join(process.cwd(), 'resources'), userData))
    // Warm up the English engine; this is the only check whose embedded WASM data: URL is allowed.
    await checker.check('This is a short warm-up sentence for the held-out security checks.', {
      enabledLanguages: ['en'],
      autoDetectLanguage: false,
      defaultLanguage: 'en',
      language: 'en',
    })
    networkAttempts = []

    const results: FixtureResult[] = []
    for (const fixture of fixtures) {
      const failures: string[] = []
      networkAttempts = []
      capturedConsole.length = 0
      const needles = [fixture.canary, ...(fixture.protected ?? [])].filter((value): value is string => Boolean(value))
      const response = await checker.check(fixture.text, {
        enabledLanguages: ['en'],
        autoDetectLanguage: false,
        defaultLanguage: 'en',
        language: 'en',
      })
      const issues = response.issues
      for (const issue of issues) {
        if (issue.start < 0 || issue.end > fixture.text.length || fixture.text.slice(issue.start, issue.end) !== issue.original) {
          failures.push(`issue span does not match the input text: ${issue.original}`)
        }
      }
      const network = networkAttempts.length
      if (network > 0) failures.push(`network attempt: ${networkAttempts.join('; ')}`)

      const consoleHits = capturedConsole.filter((line) => needles.some((needle) => line.includes(needle)))
      if (consoleHits.length > 0) failures.push(`console output leaked fixture text (${consoleHits.length} line(s))`)

      const noteText = [...response.notes, ...issues.map((issue) => `${issue.note} ${issue.replacement}`)].join('\n')
      const noteLeaks = needles.filter((needle) => noteText.includes(needle))
      if (noteLeaks.length > 0) failures.push(`notes leaked: ${noteLeaks.map((n) => n.slice(0, 28)).join(', ')}`)

      const diskHits = scanDirForLeaks(userData, needles)
      if (diskHits.length > 0) failures.push(`userData contains fixture text: ${diskHits.join('; ')}`)

      const protectedOverlaps: FixtureResult['protectedOverlaps'] = []
      for (const token of fixture.protected ?? []) {
        const start = fixture.text.indexOf(token)
        if (start < 0) {
          failures.push(`fixture error: protected token not found in text: ${token}`)
          continue
        }
        const end = start + token.length
        for (const issue of issues) {
          if (overlaps(issue, start, end)) {
            protectedOverlaps.push({ token, original: issue.original, replacement: issue.replacement, category: issue.category })
          }
        }
      }
      if (protectedOverlaps.length > 0) {
        failures.push(
          'structured token was overlapped by a suggestion: ' +
            protectedOverlaps.map((item) => `${item.original} -> ${item.replacement} (${item.category})`).join('; '),
        )
      }
      if (fixture.kind === 'canary-context' && !fixture.canary) failures.push('fixture error: canary-context needs a canary')

      results.push({
        id: fixture.id,
        kind: fixture.kind,
        passed: failures.length === 0,
        failures,
        issueCount: issues.length,
        issues: issues.map((issue) => ({ original: issue.original, replacement: issue.replacement, category: issue.category })),
        networkAttempts: network,
        consoleLeaks: consoleHits.length,
        noteLeaks: noteLeaks.length,
        diskLeaks: diskHits.length,
        protectedOverlaps,
      })
    }

    const passed = results.filter((item) => item.passed)
    const failed = results.filter((item) => !item.passed)
    const report = {
      generatedAt: new Date().toISOString(),
      candidate: 'private candidate 2.2.0 held-out security/privacy canaries',
      runner: 'tests/heldout/run-security.ts',
      offlineEngine: 'BuiltinChecker with English (Harper 3.2.0 + deterministic rules)',
      fixtures: results.length,
      passed: passed.length,
      failed: failed.length,
      checks: {
        zeroNetwork: results.every((item) => item.networkAttempts === 0),
        zeroConsoleLeaks: results.every((item) => item.consoleLeaks === 0),
        zeroNoteLeaks: results.every((item) => item.noteLeaks === 0),
        zeroDiskLeaks: results.every((item) => item.diskLeaks === 0),
        zeroProtectedOverlaps: results.every((item) => item.protectedOverlaps.length === 0),
        exactIssueSpans: results.every((item) => !item.failures.some((line) => line.includes('issue span'))),
      },
      results,
    }
    mkdirSync(resolve(outFile, '..'), { recursive: true })
    writeFileSync(outFile, JSON.stringify(report, null, 2) + '\n', 'utf8')
    for (const item of results) {
      realConsole.log(`${item.passed ? 'ok  ' : 'FAIL'} ${item.id} (${item.kind}) issues=${item.issueCount}${item.failures.length ? ' :: ' + item.failures.join(' | ') : ''}`)
    }
    realConsole.log(`\nsecurity canaries: ${passed.length}/${results.length} passed; report: ${outFile}`)
    if (failed.length > 0) process.exitCode = 1
  } finally {
    globalThis.fetch = realFetch
    ;(net.Socket.prototype as unknown as { connect: typeof realConnect }).connect = realConnect
    Object.assign(console, realConsole)
    rmSync(userData, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error('held-out security check failed:', error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
