// Deterministic offline evaluation of the built-in checker against the Pencraft QA corpus.
//
// Run from desktop/:
//   npx esbuild scripts/eval-corpus.ts --bundle --platform=node --format=esm \
//     --outfile=scripts/.eval-corpus.mjs \
//     --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
//   node scripts/.eval-corpus.mjs
//
// The script fails (exit code 1) only when the corpus is malformed or the runner
// itself breaks. Low scores are reported, not treated as script errors.
//
// Options:
//   --corpus <dir>   corpus root (default: ../tests/corpus from desktop/)
//   --out <dir>      results and evidence directory (default: tests/corpus/results,
//                    documentation default: ../docs/evidence)
//   --no-docs        skip writing docs/evidence/*.md

import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'

import { BuiltinChecker } from '../electron/engine/checker'
import { LanguageManager } from '../electron/engine/language-manager'
import type { Issue, IssueCategory } from '../shared/types'

/* ------------------------------ Corpus types ------------------------------ */

type Register =
  | 'email'
  | 'business'
  | 'accounting'
  | 'legal'
  | 'academic'
  | 'casual'
  | 'code'
  | 'technical'
  | 'clean'
  | 'mixed'
  | 'dialect'

interface ExpectedIssue {
  original: string
  replacement: string
  category: 'Spelling' | 'Grammar' | 'Clarity' | 'Style'
  tag?: string
  /** Other replacements a reviewer accepts for the same error (case-insensitive). */
  accept?: string[]
}

interface Passage {
  id: string
  dialect: string
  register: Register | string
  text: string
  expected: ExpectedIssue[]
  notes?: string
  tags?: string[]
  /** Set to "dialect-probe" for regional variants that only have US/UK engines. */
  suite?: string
}

interface MultilingualCase {
  id: string
  language: string
  text: string
  expected: ExpectedIssue[]
  notes?: string
  tags?: string[]
}

interface UnsupportedCase {
  id: string
  language: string
  text: string
  notes?: string
}

interface MixedCase {
  id: string
  language: string
  text: string
  notes?: string
  /** Issues clearly required regardless of the mixed content (optional). */
  expected?: ExpectedIssue[]
}

const CATEGORIES = new Set(['Spelling', 'Grammar', 'Clarity', 'Style', 'Tone'])
const MAIN_CATEGORIES = ['Spelling', 'Grammar', 'Clarity', 'Style'] as const
const MULTILINGUAL_LANGUAGES = ['es', 'fr', 'de', 'pt', 'it', 'nl'] as const
const DIALECT_ENGINES: Record<string, string> = { en: 'en', 'en-GB': 'en-GB' }

/* --------------------------------- Args ---------------------------------- */

const args = process.argv.slice(2)
function argValue(name: string): string | null {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : null
}
const corpusRoot = resolve(argValue('--corpus') ?? resolve(process.cwd(), '..', 'tests', 'corpus'))
const only = argValue('--only') // 'english' or 'multilingual' for quick iteration; default runs both
const desktopRoot = process.cwd()
const resources = join(desktopRoot, 'resources')
const resultsDir = resolve(argValue('--out') ?? join(corpusRoot, 'results'))
const docsDir = resolve(desktopRoot, '..', 'docs', 'evidence')
const writeDocs = !args.includes('--no-docs')

const checker = new BuiltinChecker(
  new LanguageManager(resources, '/tmp/pencraft-eval-corpus-data'),
)

/* ------------------------------- Helpers --------------------------------- */

function fail(message: string): never {
  console.error(`eval-corpus: ${message}`)
  process.exit(1)
}

function readJsonl<T>(file: string): T[] {
  const text = readFileSync(file, 'utf8')
  const rows: T[] = []
  const lines = text.split(/\r?\n/)
  lines.forEach((line, index) => {
    if (!line.trim()) return
    try {
      rows.push(JSON.parse(line) as T)
    } catch (error) {
      fail(`${file}:${index + 1}: invalid JSON (${error instanceof Error ? error.message : String(error)})`)
    }
  })
  return rows
}

function normalizeText(value: string): string {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeReplacement(value: string): string {
  return normalizeText(value).toLowerCase()
}

function issueKey(original: string, replacement: string): string {
  return `${normalizeText(original)}=>${normalizeReplacement(replacement)}`
}

function expectedKeys(expected: ExpectedIssue): string[] {
  const keys = [issueKey(expected.original, expected.replacement)]
  for (const alternative of expected.accept ?? []) keys.push(issueKey(expected.original, alternative))
  return keys
}

function validateExpected(value: unknown, where: string): void {
  if (!Array.isArray(value)) fail(`${where}: "expected" must be an array`)
  value.forEach((item, index) => {
    const row = item as Partial<ExpectedIssue> | null
    const at = `${where}.expected[${index}]`
    if (!row || typeof row !== 'object') fail(`${at}: must be an object`)
    if (typeof row.original !== 'string' || row.original.length === 0) fail(`${at}: original must be a non-empty string`)
    if (typeof row.replacement !== 'string') fail(`${at}: replacement must be a string`)
    if (typeof row.category !== 'string' || !CATEGORIES.has(row.category)) fail(`${at}: unknown category ${String(row.category)}`)
    if (row.accept !== undefined && (!Array.isArray(row.accept) || !row.accept.every((v) => typeof v === 'string'))) {
      fail(`${at}: accept must be an array of strings`)
    }
  })
}

function validatePassages(rows: Passage[], where: string): void {
  const ids = new Set<string>()
  rows.forEach((row, index) => {
    const at = `${where}[${index}]`
    if (!row || typeof row !== 'object') fail(`${at}: must be an object`)
    if (typeof row.id !== 'string' || row.id.length === 0) fail(`${at}: id must be a non-empty string`)
    if (ids.has(row.id)) fail(`${at}: duplicate id ${row.id}`)
    ids.add(row.id)
    if (typeof row.text !== 'string' || row.text.trim().length === 0) fail(`${at}: text must be a non-empty string`)
    if (typeof row.register !== 'string' || row.register.length === 0) fail(`${at}: register must be a string`)
    validateExpected(row.expected, at)
  })
}

function validateMultilingual(rows: MultilingualCase[], language: string, where: string): void {
  const ids = new Set<string>()
  rows.forEach((row, index) => {
    const at = `${where}[${index}]`
    if (!row || typeof row !== 'object') fail(`${at}: must be an object`)
    if (typeof row.id !== 'string' || row.id.length === 0) fail(`${at}: id must be a non-empty string`)
    if (ids.has(row.id)) fail(`${at}: duplicate id ${row.id}`)
    ids.add(row.id)
    if (row.language !== language) fail(`${at}: language must be ${language}`)
    if (typeof row.text !== 'string' || row.text.trim().length === 0) fail(`${at}: text must be a non-empty string`)
    validateExpected(row.expected, at)
  })
}

function mean(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[index]
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : round(numerator / denominator, 4)
}

function fmt(value: number | null): string {
  return value === null ? 'n/a' : value.toFixed(2)
}

function pct(value: number | null): string {
  return value === null ? 'n/a' : `${(value * 100).toFixed(1)}%`
}

/* ------------------------------ Scoring core ------------------------------ */

interface ActualIssue {
  original: string
  replacement: string
  category: string
  note: string
}

interface Mismatch {
  id: string
  where: string
  actual?: ActualIssue[]
  expected?: ExpectedIssue[]
}

interface CategoryScore {
  expected: number
  detected: number
  matched: number
  falsePositives: number
  falseNegatives: number
  precision: number | null
  recall: number | null
  f1: number | null
  suggestionExact: number
  suggestionAccuracy: number | null
  categoryAgreement: number | null
}

interface PassageResult {
  id: string
  register: string
  dialect: string
  text: string
  expected: ExpectedIssue[]
  actual: ActualIssue[]
  actualCategoryRaw: string[]
  matched: number
  latencyMs: number
  notes: string[]
}

interface EvalOptions {
  /** Force a checker language code. */
  language: string
  enabledLanguages: string[]
  engineLabel: string
}

interface ScoredItem {
  expected: ExpectedIssue
  actual: ActualIssue | null
  exact: boolean
  categoryAgrees: boolean
}

interface PassageScore {
  items: ScoredItem[]
  detected: number
  exact: number
  missed: number
  falsePositives: ActualIssue[]
  categoryAgreement: number
}

/** Two gold/actual originals refer to the same text: equal, or one span is inside the other. */
function sameOriginal(expectedOriginal: string, actualOriginal: string): boolean {
  const expected = normalizeText(expectedOriginal).toLowerCase()
  const actual = normalizeText(actualOriginal).toLowerCase()
  if (!expected || !actual) return false
  if (expected === actual) return true
  if (Math.min(expected.length, actual.length) < 3) return false
  return expected.includes(actual) || actual.includes(expected)
}

function replacementMatches(expected: ExpectedIssue, actualReplacement: string): boolean {
  const wanted = new Set([normalizeReplacement(expected.replacement), ...(expected.accept ?? []).map(normalizeReplacement)])
  return wanted.has(normalizeReplacement(actualReplacement))
}

/**
 * Detection scoring:
 *   - An expected issue is DETECTED when an unused actual issue has the same original
 *     span (or a containing/contained span) regardless of its suggestion.
 *   - A detection is EXACT when the suggestion also matches the gold replacement
 *     (case-insensitive, or an accepted alternative).
 *   - Any actual issue left after matching every gold issue is a false positive.
 *   - A gold issue with no matching actual issue is missed.
 * Replacement quality is reported separately as suggestion accuracy.
 */
function scorePassage(passage: { id: string; expected: ExpectedIssue[] }, actual: ActualIssue[]): PassageScore {
  const used = new Set<number>()
  const items: ScoredItem[] = []
  let detected = 0
  let exact = 0
  let missed = 0
  let categoryAgreement = 0
  for (const expected of passage.expected) {
    // Prefer a matching original with the expected suggestion, then any overlapping original.
    let foundIndex = actual.findIndex(
      (item, index) => !used.has(index) && sameOriginal(expected.original, item.original) && replacementMatches(expected, item.replacement),
    )
    if (foundIndex < 0) {
      foundIndex = actual.findIndex((item, index) => !used.has(index) && sameOriginal(expected.original, item.original))
    }
    if (foundIndex >= 0) {
      used.add(foundIndex)
      const matched = actual[foundIndex]
      const exactMatch = replacementMatches(expected, matched.replacement)
      const categoryAgrees = matched.category.toLowerCase() === expected.category.toLowerCase()
      detected += 1
      if (exactMatch) exact += 1
      if (categoryAgrees) categoryAgreement += 1
      items.push({ expected, actual: matched, exact: exactMatch, categoryAgrees })
    } else {
      missed += 1
      items.push({ expected, actual: null, exact: false, categoryAgrees: false })
    }
  }
  const falsePositives = actual.filter((_, index) => !used.has(index))
  return { items, detected, exact, missed, falsePositives, categoryAgreement }
}

function buildCategoryScores(results: PassageResult[]): Record<string, CategoryScore> {
  const out: Record<string, CategoryScore> = {}
  const scoredAll = results.map((result) => ({ result, score: scorePassage(result, result.actual) }))
  for (const category of MAIN_CATEGORIES) {
    let expectedCount = 0
    let detected = 0
    let exact = 0
    let falsePositives = 0
    let categoryAgreement = 0
    for (const { score } of scoredAll) {
      for (const item of score.items) {
        if (item.expected.category !== category) continue
        expectedCount += 1
        if (item.actual) {
          detected += 1
          if (item.exact) exact += 1
          if (item.categoryAgrees) categoryAgreement += 1
        }
      }
      for (const fp of score.falsePositives) {
        if (fp.category === category) falsePositives += 1
      }
    }
    const precision = ratio(detected, detected + falsePositives)
    const recall = ratio(detected, expectedCount)
    out[category] = {
      expected: expectedCount,
      detected,
      matched: detected,
      falsePositives,
      falseNegatives: expectedCount - detected,
      precision,
      recall,
      f1: precision === null || recall === null || precision + recall === 0 ? null : round((2 * precision * recall) / (precision + recall), 4),
      suggestionExact: exact,
      suggestionAccuracy: ratio(exact, detected),
      categoryAgreement: ratio(categoryAgreement, detected),
    }
  }
  return out
}

/* ------------------------------ Evaluators ------------------------------- */

const readme = (name: string) => join(corpusRoot, name)

async function evaluateEnglish(): Promise<Record<string, unknown>> {
  const dir = readme('english')
  if (!existsSync(dir)) fail(`missing corpus directory ${dir}`)
  const files = readdirSync(dir).filter((name) => name.endsWith('.jsonl')).sort()
  if (files.length === 0) fail(`no English JSONL files in ${dir}`)

  const main: Passage[] = []
  const probes: Passage[] = []
  const fileCounts: Record<string, { passages: number; withIssues: number; clean: number }> = {}
  for (const file of files) {
    const rows = readJsonl<Passage>(join(dir, file))
    validatePassages(rows, `english/${file}`)
    if (rows.some((row) => row.suite === 'dialect-probe') || file === 'dialect-controls.jsonl') {
      probes.push(...rows)
    } else {
      main.push(...rows)
    }
    fileCounts[file] = {
      passages: rows.length,
      withIssues: rows.filter((row) => row.expected.length > 0).length,
      clean: rows.filter((row) => row.expected.length === 0).length,
    }
  }

  const withIssues = main.filter((row) => row.expected.length > 0).length
  const cleanControls = main.filter((row) => row.expected.length === 0).length
  console.log(`English corpus: ${main.length} main passages (${withIssues} with issues, ${cleanControls} clean controls), ${probes.length} dialect probes`)

  // Cold latency: first check in this process warms Harper and the checker pipeline.
  const coldStart = performance.now()
  await checker.check('This is a short warm-up sentence for the built-in checker.', {
    enabledLanguages: ['en', 'en-GB'],
    autoDetectLanguage: false,
    defaultLanguage: 'en',
    language: 'en',
  })
  const coldEnglishMs = performance.now() - coldStart

  const results: PassageResult[] = []
  for (const passage of main) {
    const dialect = passage.dialect === 'en-GB' ? 'en-GB' : 'en'
    if (!DIALECT_ENGINES[dialect]) fail(`${passage.id}: unsupported main dialect ${passage.dialect}`)
    const started = performance.now()
    const response = await checker.check(passage.text, {
      enabledLanguages: ['en', 'en-GB'],
      autoDetectLanguage: false,
      defaultLanguage: dialect,
      language: dialect,
    })
    const latencyMs = performance.now() - started
    results.push({
      id: passage.id,
      register: passage.register,
      dialect,
      text: passage.text,
      expected: passage.expected,
      actual: response.issues.map((issue) => ({
        original: issue.original,
        replacement: issue.replacement,
        category: issue.category,
        note: issue.note,
      })),
      actualCategoryRaw: response.issues.map((issue) => issue.category),
      matched: 0,
      latencyMs,
      notes: response.notes,
    })
  }
  // Fill detected counts with the same matcher used for scoring.
  for (const result of results) result.matched = scorePassage(result, result.actual).detected

  let detected = 0
  let exact = 0
  let fp = 0
  let missed = 0
  let categoryAgreementMatched = 0
  let cleanPassed = 0
  const falsePositives: Mismatch[] = []
  const falseNegatives: Mismatch[] = []
  const suggestionMisses: Array<Record<string, unknown>> = []
  for (const result of results) {
    const scored = scorePassage(result, result.actual)
    detected += scored.detected
    exact += scored.exact
    missed += scored.missed
    fp += scored.falsePositives.length
    categoryAgreementMatched += scored.categoryAgreement
    if (result.expected.length === 0 && result.actual.length === 0) cleanPassed += 1
    if (scored.falsePositives.length > 0) {
      falsePositives.push({
        id: result.id,
        where: result.register,
        actual: scored.falsePositives,
        expected: result.expected,
      })
    }
    const missedItems = scored.items.filter((item) => !item.actual).map((item) => item.expected)
    if (missedItems.length > 0) {
      falseNegatives.push({
        id: result.id,
        where: result.register,
        expected: missedItems,
        actual: result.actual,
      })
    }
    const wrongSuggestions = scored.items
      .filter((item) => item.actual && !item.exact)
      .map((item) => ({ expected: item.expected, actual: item.actual }))
    if (wrongSuggestions.length > 0) suggestionMisses.push({ id: result.id, where: result.register, items: wrongSuggestions })
  }
  const precision = ratio(detected, detected + fp)
  const recall = ratio(detected, detected + missed)
  const f1 = precision === null || recall === null || precision + recall === 0 ? null : round((2 * precision * recall) / (precision + recall), 4)
  const byCategory = buildCategoryScores(results)

  // Latency summary (warm samples; cold call measured separately above).
  const latencies = results.map((result) => result.latencyMs)
  const p50 = round(percentile(latencies, 50), 2)
  const p95 = round(percentile(latencies, 95), 2)

  // Dialect probes: valid regional variants evaluated with the US engine (only en/en-GB exist).
  const probeResults: Array<Record<string, unknown>> = []
  for (const passage of probes) {
    const requested = passage.dialect
    const engineDialect = requested === 'en-GB' ? 'en-GB' : 'en'
    const response = await checker.check(passage.text, {
      enabledLanguages: ['en', 'en-GB'],
      autoDetectLanguage: false,
      defaultLanguage: engineDialect,
      language: engineDialect,
    })
    const actual: ActualIssue[] = response.issues.map((issue) => ({
      original: issue.original,
      replacement: issue.replacement,
      category: issue.category,
      note: issue.note,
    }))
    const scored = scorePassage(passage, actual)
    probeResults.push({
      id: passage.id,
      dialect: requested,
      engineDialect,
      text: passage.text,
      expected: passage.expected,
      actual,
      detected: scored.detected,
      exact: scored.exact,
      missed: scored.missed,
      falsePositives: scored.falsePositives,
      falseNegatives: scored.items.filter((item) => !item.actual).map((item) => item.expected),
    })
  }
  const probeByDialect: Record<string, { cases: number; cleanCases: number; cleanWithFalseFlags: number; falsePositives: number }> = {}
  for (const probe of probeResults) {
    const dialect = String(probe.dialect)
    const entry = (probeByDialect[dialect] ??= { cases: 0, cleanCases: 0, cleanWithFalseFlags: 0, falsePositives: 0 })
    entry.cases += 1
    const expected = probe.expected as ExpectedIssue[]
    const falsePos = probe.falsePositives as ActualIssue[]
    entry.falsePositives += falsePos.length
    if (expected.length === 0) {
      entry.cleanCases += 1
      if (falsePos.length > 0) entry.cleanWithFalseFlags += 1
    }
  }

  // Registers summary.
  const registers: Record<string, { entries: number; withIssues: number; clean: number; detected: number; exact: number; fp: number; missed: number }> = {}
  for (const result of results) {
    const entry = (registers[result.register] ??= { entries: 0, withIssues: 0, clean: 0, detected: 0, exact: 0, fp: 0, missed: 0 })
    entry.entries += 1
    if (result.expected.length > 0) entry.withIssues += 1
    else entry.clean += 1
    const scored = scorePassage(result, result.actual)
    entry.detected += scored.detected
    entry.exact += scored.exact
    entry.fp += scored.falsePositives.length
    entry.missed += scored.missed
  }

  const expectedTotal = results.reduce((sum, item) => sum + item.expected.length, 0)
  const report = {
    generatedAt: new Date().toISOString(),
    candidate: 'private candidate 2.2.0 (engine tuned after the merged v2.1.3 baseline)',
    evaluator: 'desktop/scripts/eval-corpus.ts',
    corpus: {
      mainPassages: main.length,
      passagesWithIssues: withIssues,
      cleanControls,
      expectedIssues: expectedTotal,
      dialectProbes: probes.length,
      files: fileCounts,
    },
    matching: {
      original: 'normalized quotes, dashes, ellipsis and whitespace; case-insensitive; equal spans or one span inside the other',
      replacement: 'same normalization, case-insensitive; optional accept list allowed; reported separately as suggestion accuracy',
      category: 'not required for a match; category agreement reported separately',
      scoring: 'detection = same original span flagged, whatever the suggestion; false positive = actual issue not matched to any gold issue; missed = gold issue not flagged',
      duplicates: 'one-to-one greedy match; an exact-suggestion match is preferred before an overlapping span with a different suggestion',
    },
    overall: {
      expected: expectedTotal,
      detected,
      missed,
      falsePositives: fp,
      precision,
      recall,
      f1,
      suggestionExact: exact,
      suggestionAccuracy: ratio(exact, detected),
      categoryAgreement: ratio(categoryAgreementMatched, detected),
      cleanControls: {
        total: cleanControls,
        passed: cleanPassed,
        withFalseFlags: cleanControls - cleanPassed,
        falseFlagRate: ratio(cleanControls - cleanPassed, cleanControls),
      },
    },
    byCategory,
    byRegister: registers,
    dialectProbes: { byDialect: probeByDialect, results: probeResults },
    falsePositives,
    falseNegatives,
    suggestionMisses,
    latencyMs: {
      coldFirstCheck: round(coldEnglishMs, 2),
      warmP50: p50,
      warmP95: p95,
      warmMean: round(mean(latencies), 2),
      warmMin: round(Math.min(...latencies), 2),
      warmMax: round(Math.max(...latencies), 2),
      samples: latencies.length,
      method: 'nearest-rank percentile over one check per passage after a warm-up check; cold value is the first check in the process',
    },
    sampleOutput: results.find((item) => item.expected.length > 0 && item.actual.length > 0) ?? results.find((item) => item.expected.length > 0) ?? null,
  }

  mkdirSync(resultsDir, { recursive: true })
  writeFileSync(join(resultsDir, 'baseline-english.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
  if (writeDocs) {
    mkdirSync(docsDir, { recursive: true })
    writeFileSync(join(docsDir, 'benchmark.md'), renderBenchmarkMarkdown(report), 'utf8')
  }
  console.log(
    `English detection: P=${fmt(precision)} R=${fmt(recall)} F1=${fmt(f1)} | flagged=${detected}/${expectedTotal} FP=${fp} missed=${missed} | suggestion exact=${fmt(report.overall.suggestionAccuracy)} | clean pass ${cleanPassed}/${cleanControls} | warm p50=${p50}ms p95=${p95}ms`,
  )
  return report
}

async function evaluateMultilingual(): Promise<Record<string, unknown>> {
  const dir = readme('multilingual')
  if (!existsSync(dir)) fail(`missing corpus directory ${dir}`)
  const results: Record<string, unknown> = {}
  const summaryByLanguage: Record<string, unknown> = {}
  const allLanguages = MULTILINGUAL_LANGUAGES

  for (const language of allLanguages) {
    const file = join(dir, `${language}.jsonl`)
    if (!existsSync(file)) fail(`missing multilingual corpus file ${file}`)
    const rows = readJsonl<MultilingualCase>(file)
    validateMultilingual(rows, language, `multilingual/${language}.jsonl`)
    const packInstalled = checker.resolveLanguage('', {
      enabledLanguages: [...allLanguages, 'en'],
      autoDetectLanguage: false,
      defaultLanguage: language,
      language,
    }).installed

    // Warm up this language once with an unknown token so the Hunspell pack loads;
    // timing below then covers warm calls.
    await checker.check('Ok xyzzyq.', {
      enabledLanguages: [...allLanguages, 'en'],
      autoDetectLanguage: false,
      defaultLanguage: language,
      language,
    })

    const latencies: number[] = []
    let detected = 0
    let exact = 0
    let fp = 0
    let missed = 0
    interface LangBucket {
      expected: number
      detected: number
      missed: number
      suggestionExact: number
      falsePositives: number
      recall: number | null
      precision: number | null
      suggestionAccuracy: number | null
    }
    const emptyBucket = (): LangBucket => ({
      expected: 0,
      detected: 0,
      missed: 0,
      suggestionExact: 0,
      falsePositives: 0,
      recall: null,
      precision: null,
      suggestionAccuracy: null,
    })
    const byCategory: Record<string, LangBucket> = { Spelling: emptyBucket(), Grammar: emptyBucket() }
    let cleanTotal = 0
    let cleanPassed = 0
    let cleanWithFlags = 0
    const failures: Array<Record<string, unknown>> = []
    const cleanFalsePositives: Array<Record<string, unknown>> = []
    const sampleOutputs: Array<Record<string, unknown>> = []

    for (const row of rows) {
      const started = performance.now()
      const response = await checker.check(row.text, {
        enabledLanguages: [...allLanguages, 'en'],
        autoDetectLanguage: false,
        defaultLanguage: language,
        language,
      })
      latencies.push(performance.now() - started)
      const actual: ActualIssue[] = response.issues.map((issue) => ({
        original: issue.original,
        replacement: issue.replacement,
        category: issue.category,
        note: issue.note,
      }))
      const scored = scorePassage(row, actual)
      detected += scored.detected
      exact += scored.exact
      fp += scored.falsePositives.length
      missed += scored.missed
      for (const item of scored.items) {
        const bucket = (byCategory[item.expected.category] ??= emptyBucket())
        bucket.expected += 1
        if (item.actual) {
          bucket.detected += 1
          if (item.exact) bucket.suggestionExact += 1
        } else {
          bucket.missed += 1
        }
      }
      for (const extra of scored.falsePositives) {
        const bucket = byCategory[extra.category]
        if (bucket) bucket.falsePositives += 1
      }
      if (row.expected.length === 0) {
        cleanTotal += 1
        if (actual.length === 0) cleanPassed += 1
        else {
          cleanWithFlags += 1
          cleanFalsePositives.push({ id: row.id, text: row.text, actual })
        }
      }
      const wrongSuggestions = scored.items.filter((item) => item.actual && !item.exact)
      if (missed > 0 && scored.missed > 0 || scored.falsePositives.length > 0 || wrongSuggestions.length > 0) {
        failures.push({
          id: row.id,
          text: row.text,
          expected: row.expected,
          actual,
          missed: scored.items.filter((item) => !item.actual).map((item) => item.expected),
          suggestionMisses: wrongSuggestions.map((item) => ({ expected: item.expected, actual: item.actual })),
          falsePositives: scored.falsePositives,
        })
      }
      if (sampleOutputs.length < 2 && row.expected.length > 0 && actual.length > 0) {
        sampleOutputs.push({ id: row.id, text: row.text, actual })
      }
    }
    for (const category of Object.keys(byCategory)) {
      const bucket = byCategory[category]
      bucket.recall = ratio(bucket.detected, bucket.expected)
      bucket.precision = ratio(bucket.detected, bucket.detected + bucket.falsePositives)
      bucket.suggestionAccuracy = ratio(bucket.suggestionExact, bucket.detected)
    }
    const expectedIssues = rows.reduce((sum, row) => sum + row.expected.length, 0)
    const precision = ratio(detected, detected + fp)
    const recall = ratio(detected, expectedIssues)
    const languageReport = {
      language,
      packInstalled,
      passages: rows.length,
      expectedIssues,
      cleanControls: cleanTotal,
      cleanPassed,
      cleanWithFlags,
      detected,
      exact,
      fp,
      missed,
      precision,
      recall,
      f1: precision === null || recall === null || precision + recall === 0 ? null : round((2 * precision * recall) / (precision + recall), 4),
      suggestionAccuracy: ratio(exact, detected),
      byCategory,
      latencyMs: {
        p50: round(percentile(latencies, 50), 2),
        p95: round(percentile(latencies, 95), 2),
        mean: round(mean(latencies), 2),
        samples: latencies.length,
      },
      failures,
      cleanFalsePositives,
      sampleOutputs,
    }
    results[language] = languageReport
    summaryByLanguage[language] = {
      passages: rows.length,
      expected: expectedIssues,
      detected,
      missed,
      fp,
      precision,
      recall,
      suggestionAccuracy: languageReport.suggestionAccuracy,
      cleanPassed,
      cleanControls: cleanTotal,
      packInstalled,
    }
    console.log(
      `Multilingual ${language}: ${rows.length} cases, detect P=${fmt(precision)} R=${fmt(recall)} | spelling R=${fmt(byCategory.Spelling.recall)} (sugg ${fmt(byCategory.Spelling.suggestionAccuracy)}) grammar R=${fmt(byCategory.Grammar.recall)} | clean ${cleanPassed}/${cleanTotal} | pack=${packInstalled}`,
    )
  }

  // Graceful fallback probes for languages without the pack or without an offline dictionary.
  const supported = [...allLanguages, 'en', 'en-GB']
  const unsupported: Array<Record<string, unknown>> = []
  const unsupportedFile = join(dir, 'unsupported.jsonl')
  if (existsSync(unsupportedFile)) {
    const rows = readJsonl<UnsupportedCase>(unsupportedFile)
    for (const row of rows) {
      if (!row.id || !row.language || !row.text) fail(`multilingual/unsupported.jsonl: row needs id, language, text`)
      const response = await checker.check(row.text, {
        enabledLanguages: supported,
        autoDetectLanguage: true,
        defaultLanguage: 'auto',
      })
      unsupported.push({
        id: row.id,
        requested: row.language,
        detected: response.language.code,
        hasPack: response.language.hasPack,
        notes: response.notes,
        issues: response.issues.length,
        noDictionaryNotice: response.notes.some((note) => /no offline dictionary|language pack/i.test(note)),
      })
    }
  }

  const mixed: Array<Record<string, unknown>> = []
  const mixedFile = join(dir, 'mixed.jsonl')
  if (existsSync(mixedFile)) {
    const rows = readJsonl<MixedCase>(mixedFile)
    for (const row of rows) {
      if (!row.id || !row.text) fail(`multilingual/mixed.jsonl: row needs id and text`)
      const response = await checker.check(row.text, {
        enabledLanguages: supported,
        autoDetectLanguage: true,
        defaultLanguage: 'auto',
      })
      mixed.push({
        id: row.id,
        text: row.text,
        languageHint: row.language,
        detected: response.language.code,
        confidence: response.language.confidence,
        hasPack: response.language.hasPack,
        notes: response.notes,
        issues: response.issues.map((issue) => ({ original: issue.original, replacement: issue.replacement, category: issue.category })),
      })
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    candidate: 'private candidate 2.2.0 (engine tuned after the merged v2.1.3 baseline)',
    evaluator: 'desktop/scripts/eval-corpus.ts',
    languages: results,
    summary: summaryByLanguage,
    unsupportedLanguageProbes: unsupported,
    mixedScriptProbes: mixed,
    limits: [
      'Synthetic, project-authored sentences; no native-speaker review was possible in this environment.',
      'Packs are the pinned wooorm/dictionaries files fetched by desktop/scripts/fetch-assets.mjs (es, fr, de, pt, it, nl).',
      'Grammar rules are the small deterministic rule set for Spanish, French, Italian, Portuguese and Dutch; German has no language-specific grammar rules.',
      'Language is forced per file (not auto-detected) so spelling and rule recall are measured without detection noise.',
    ],
  }
  mkdirSync(resultsDir, { recursive: true })
  writeFileSync(join(resultsDir, 'baseline-multilingual.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
  if (writeDocs) {
    mkdirSync(docsDir, { recursive: true })
    writeFileSync(join(docsDir, 'multilingual.md'), renderMultilingualMarkdown(report), 'utf8')
  }
  return report
}

/* ------------------------------ Markdown -------------------------------- */

function scoreRows(byCategory: Record<string, CategoryScore>): string {
  return MAIN_CATEGORIES.map((category) => {
    const row = byCategory[category]
    return `| ${category} | ${row.expected} | ${row.detected} | ${row.detected - row.suggestionExact} | ${row.falsePositives} | ${row.falseNegatives} | ${fmt(row.precision)} | ${fmt(row.recall)} | ${fmt(row.f1)} | ${fmt(row.suggestionAccuracy)} | ${pct(row.categoryAgreement)} |`
  }).join('\n')
}

function bulletList(items: string[], limit = 20): string {
  if (items.length === 0) return '- None.\n'
  return items.slice(0, limit).map((item) => `- ${item}`).join('\n') + (items.length > limit ? `\n- …and ${items.length - limit} more (see the JSON result).\n` : '\n')
}

function renderBenchmarkMarkdown(report: Record<string, any>): string {
  const overall = report.overall
  const latency = report.latencyMs
  const fpLines = (report.falsePositives as Mismatch[]).slice(0, 25).map((item) => {
    const actual = (item.actual ?? []).map((issue) => `${issue.category}: “${issue.original}” → “${issue.replacement}”`).join('; ')
    const expected = (item.expected ?? []).map((issue) => `${issue.category}: “${issue.original}” → “${issue.replacement}”`).join('; ')
    return `\`${item.id}\` (${item.where}): flagged ${actual}${expected ? `; expected ${expected}` : '; clean control'}.`
  })
  const fnLines = (report.falseNegatives as Mismatch[]).slice(0, 25).map((item) => {
    const expected = (item.expected ?? []).map((issue) => `${issue.category}: “${issue.original}” → “${issue.replacement}”`).join('; ')
    return `\`${item.id}\` (${item.where}): missed ${expected}.`
  })
  const suggestionLines = (report.suggestionMisses as Array<Record<string, any>>).slice(0, 25).map((item) => {
    const parts = (item.items as Array<{ expected: ExpectedIssue; actual: ActualIssue }>).map(
      (entry) =>
        `${entry.expected.category}: “${entry.expected.original}” expected “${entry.expected.replacement}”, got “${entry.actual.replacement}”`,
    )
    return `\`${item.id}\` (${item.where}): ${parts.join('; ')}.`
  })
  const registerRows = Object.entries(report.byRegister as Record<string, any>)
    .map(([name, value]) => `| ${name} | ${value.entries} | ${value.withIssues} | ${value.clean} | ${value.detected} | ${value.exact} | ${value.fp} | ${value.missed} |`)
    .join('\n')
  const probeRows = Object.entries(report.dialectProbes.byDialect as Record<string, any>)
    .map(([dialect, value]) => `| ${dialect} | ${value.cases} | ${value.cleanCases} | ${value.cleanWithFalseFlags} | ${value.falsePositives} |`)
    .join('\n')
  const probeDetails = (report.dialectProbes.results as Array<Record<string, any>>)
    .filter((item) => (item.falsePositives as ActualIssue[]).length > 0 || (item.falseNegatives as any[]).length > 0)
    .map((item) => {
      const fp = (item.falsePositives as ActualIssue[]).map((issue) => `${issue.category}: “${issue.original}” → “${issue.replacement}”`).join('; ')
      const fn = (item.falseNegatives as any[]).map((issue) => `${issue.category}: “${issue.original}” → “${issue.replacement}”`).join('; ')
      return `\`${item.id}\` (${item.dialect}, engine ${item.engineDialect}): ${fp ? `flagged ${fp}` : ''}${fp && fn ? '; ' : ''}${fn ? `missed ${fn}` : ''}.`
    })
  const sample = report.sampleOutput as PassageResult | null
  return `# Built-in checker benchmark (English)

Generated by \`desktop/scripts/eval-corpus.ts\` on ${report.generatedAt}. Candidate: ${report.candidate}.

This is a deterministic, offline evaluation of the real \`BuiltinChecker\` (Harper 3.2.0 + Pencraft deterministic rules) against the project-authored English QA corpus in [\`tests/corpus/english\`](../../tests/corpus/english). Gold labels were written by the Pencraft team (AI-authored synthetic text, not copied from copyrighted sources) and are not native-reviewed or independently blinded. No comparison with Grammarly was run; no live model or network was used. These numbers are from the tuned candidate engine (deterministic-rule priority, non-prose noise filters and spelling fixes). The original merged v2.1.3 baseline scored precision 0.93 / recall 0.99 / F1 0.96, with 13 false positives on clean controls and one miss; see [\`engine-fixes.md\`](engine-fixes.md).

## Result

| Metric | Value |
| --- | --- |
| Main passages | ${report.corpus.mainPassages} (${report.corpus.passagesWithIssues} with gold issues, ${report.corpus.cleanControls} clean controls) |
| Expected issues | ${report.corpus.expectedIssues} |
| Flagged / false positives / missed | ${overall.detected} / ${overall.falsePositives} / ${overall.missed} |
| Detection precision / recall / F1 | **${fmt(overall.precision)} / ${fmt(overall.recall)} / ${fmt(overall.f1)}** |
| Suggestion exact match | ${overall.suggestionExact}/${overall.detected} (${pct(overall.suggestionAccuracy)}) |
| Clean controls with no flags | ${overall.cleanControls.passed}/${overall.cleanControls.total} (${pct(overall.cleanControls.falseFlagRate)} flagged) |
| Category agreement on detections | ${pct(overall.categoryAgreement)} |
| Latency, first check (cold) | ${latency.coldFirstCheck} ms |
| Latency, warm p50 / p95 / mean | ${latency.warmP50} / ${latency.warmP95} / ${latency.warmMean} ms (${latency.samples} checks) |

## By category

| Category | Expected | Flagged | Wrong suggestion | False positives | Missed | Precision | Recall | F1 | Suggestion accuracy | Category agreement |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${scoreRows(report.byCategory as Record<string, CategoryScore>)}

Scoring: a gold issue is **flagged** (detection) when an engine issue covers the same original span or a containing/contained span. A detection is an **exact suggestion** when the replacement matches the gold replacement (case-insensitive, optional accept list). Detection precision = flagged / (flagged + false positives); false positives are engine issues that match no gold issue. Suggestion accuracy = exact suggestions / flagged issues. Category is not required for a match; category agreement shows how often the engine's label matched the gold label. A wrong suggestion is a detected typo with a different (or worse) replacement; it is not counted as a false positive.

## By register

| Register | Passages | With issues | Clean | Flagged | Exact suggestion | False positives | Missed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${registerRows}

## Dialect probes (regional variants)

Only English (US) and English (UK) engines exist. The corpus includes valid regional English probes for Canadian, Australian and Indian English; these are run with the US engine and are **not** part of the main numbers. They show where a single dialect flags valid regional usage.

| Dialect | Cases | Clean cases | Clean cases with false flags | False positives |
| --- | ---: | ---: | ---: | ---: |
${probeRows || '| — | — | — | — | — |'}

${probeDetails.length ? bulletList(probeDetails, 30) : 'No probe issues were flagged.'}

## False positives (unmatched engine issues, first 25)

${bulletList(fpLines, 25)}

## Missed gold issues (first 25)

${bulletList(fnLines, 25)}

## Wrong or weaker suggestions (first 25)

${bulletList(suggestionLines, 25)}

## Sample raw output

${sample ? `Passage \`${sample.id}\` (${sample.register}, ${sample.dialect}):\n\n> ${sample.text}\n\n\`\`\`json\n${JSON.stringify(sample.actual, null, 2)}\n\`\`\`\n` : 'No sample available.'}

## Reproduce

\`\`\`sh
cd desktop
npx esbuild scripts/eval-corpus.ts --bundle --platform=node --format=esm \\
  --outfile=scripts/.eval-corpus.mjs \\
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.eval-corpus.mjs
\`\`\`

Raw results: [\`tests/corpus/results/baseline-english.json\`](../../tests/corpus/results/baseline-english.json). Corpus rules and counts: [\`docs/evidence/qa-corpus.md\`](qa-corpus.md).

## Limits

- Gold labels are project-authored and not reviewed by an independent linguist or native speaker; "gold" here means the project's intended answer, not an external benchmark.
- Passages are short synthetic sentences. They test known issue classes and correct-text controls; they do not estimate accuracy on arbitrary long-form writing or real user documents.
- The optional AI proofreader and the AI writing tools are not tested here (offline engine only).
- Style and clarity rules are opinionated by design; some unmatched issues are defensible preferences rather than objective errors. Read the false-positive list before treating every flag as a bug.
- Latency is measured on this Linux sandbox (Node ${process.version}); it is not a Windows or macOS desktop measurement.
- No Grammarly run, no blinded human scoring, and no statistical significance claim: this is a baseline for regression tracking.`
}

function renderMultilingualMarkdown(report: Record<string, any>): string {
  const rows = Object.entries(report.languages as Record<string, any>)
    .map(([language, value]) => {
      const spelling = value.byCategory.Spelling
      const grammar = value.byCategory.Grammar
      return `| ${language} | ${value.packInstalled ? 'yes' : 'no'} | ${value.passages} | ${spelling.expected} | ${fmt(spelling.recall)} | ${fmt(spelling.suggestionAccuracy)} | ${grammar.expected} | ${fmt(grammar.recall)} | ${value.cleanPassed}/${value.cleanControls} | ${value.fp} | ${value.missed} |`
    })
    .join('\n')
  const details = Object.entries(report.languages as Record<string, any>).map(([language, value]) => {
    const fails = (value.failures as any[]).slice(0, 10).map((item) => {
      const missed = (item.missed as ExpectedIssue[]).map((issue) => `${issue.category}: “${issue.original}” → “${issue.replacement}”`)
      const wrong = (item.suggestionMisses as Array<{ expected: ExpectedIssue; actual: ActualIssue }>).map(
        (entry) => `${entry.expected.category}: “${entry.expected.original}” expected “${entry.expected.replacement}”, got “${entry.actual.replacement}”`,
      )
      const extra = (item.falsePositives as ActualIssue[]).map((issue) => `${issue.category}: “${issue.original}” → “${issue.replacement}”`)
      const parts = [
        missed.length ? `missed ${missed.join('; ')}` : '',
        wrong.length ? `wrong suggestion ${wrong.join('; ')}` : '',
        extra.length ? `false positive ${extra.join('; ')}` : '',
      ].filter(Boolean)
      return `  - \`${item.id}\`: ${parts.join('; ')}.`
    })
    const latency = value.latencyMs
    return `### ${language}\n\n- Cases: ${value.passages}; expected issues: ${value.expectedIssues} (${value.byCategory.Spelling.expected} spelling, ${value.byCategory.Grammar.expected} grammar); clean controls: ${value.cleanControls} (${value.cleanWithFlags} with flags).\n- Detection precision ${fmt(value.precision)}, recall ${fmt(value.recall)}, F1 ${fmt(value.f1)}; suggestion exact ${value.exact}/${value.detected} (${fmt(value.suggestionAccuracy)}); latency p50 ${latency.p50} ms, p95 ${latency.p95} ms.\n- Pack installed: ${value.packInstalled ? 'yes' : 'no'}.\n${fails.length ? `- Sample mismatches (up to 10):\n${fails.join('\n')}` : '- No mismatches.'}`
  }).join('\n\n')
  const unsupported = (report.unsupportedLanguageProbes as any[]).map((item) =>
    `- \`${item.id}\` (${item.requested}): detected ${item.detected}, pack ${item.hasPack ? 'yes' : 'no'}, ${item.issues} issues, notice ${item.noDictionaryNotice ? 'yes' : 'no'}${item.notes.length ? ` — ${item.notes.join(' | ')}` : ''}.`,
  )
  const mixed = (report.mixedScriptProbes as any[]).map((item) =>
    `- \`${item.id}\` (${item.languageHint}): detected ${item.detected} (${item.confidence}), pack ${item.hasPack ? 'yes' : 'no'}, issues ${item.issues.length}${item.notes.length ? `, notes: ${item.notes.join(' | ')}` : ''}.`,
  )
  return `# Built-in checker benchmark (core languages)

Generated by \`desktop/scripts/eval-corpus.ts\` on ${report.generatedAt}. Candidate: ${report.candidate}.

Synthetic project-authored cases under [\`tests/corpus/multilingual\`](../../tests/corpus/multilingual) run against the real offline engine with the six bundled Hunspell packs (es, fr, de, pt, it, nl). Language is forced per file; no network or AI was used. No native-speaker review was possible in this environment; labels are the project's intended answers, not an external gold standard. This is the tuned candidate engine (the German pack now checks capitalized mid-sentence nouns); the merged v2.1.3 baseline had German spelling recall 0.35. See [\`engine-fixes.md\`](engine-fixes.md).

## Summary

| Language | Pack | Cases | Spelling expected | Spelling detection recall | Spelling suggestion accuracy | Grammar expected | Grammar detection recall | Clean pass | False positives | Missed |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${rows}

- Grammar rules exist only for the high-confidence patterns in \`desktop/electron/engine/rules.ts\` (Spanish contractions and \`haber\`; French \`avoir\` and fixed phrases; Italian \`è\` and accents; Portuguese \`há\` time phrases; Dutch \`wordt\`). German has no language-specific grammar rules, so its file has spelling cases and clean controls only.
- Detection = the misspelled original is flagged, whatever suggestion is offered. Suggestion accuracy = the top suggestion equals the intended word (case-insensitive). A detected typo with a different suggestion is not counted as a false positive. Same matcher as the English benchmark; see [\`desktop/scripts/eval-corpus.ts\`](../../desktop/scripts/eval-corpus.ts).

## Per-language detail

${details}

## Unsupported-language and mixed-script probes

${unsupported.length ? bulletList(unsupported, 20) : '- No unsupported-language probe file found.\n'}
${mixed.length ? bulletList(mixed, 20) : '- No mixed-script probe file found.\n'}

## Reproduce

\`\`\`sh
cd desktop
npm run fetch:assets   # downloads the six pinned core packs into resources/language-packs (not committed)
npx esbuild scripts/eval-corpus.ts --bundle --platform=node --format=esm \\
  --outfile=scripts/.eval-corpus.mjs \\
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.eval-corpus.mjs
\`\`\`

Raw results: [\`tests/corpus/results/baseline-multilingual.json\`](../../tests/corpus/results/baseline-multilingual.json). Corpus inventory and rules: [\`docs/evidence/qa-corpus.md\`](qa-corpus.md).

## Limits

- Only spelling and the small deterministic grammar rule set are exercised. This is not a measure of full grammar quality in these languages; deeper grammar requires an AI engine the user chooses.
- No native-speaker review; sentences are short and simple. A clean flag on a natural-looking sentence or a missed typo is recorded as observed, without tuning labels to the engine.
- Latency is from this Linux sandbox and includes loading the cached Hunspell WASM checker per language.`
}

/* --------------------------------- Main ---------------------------------- */

async function main() {
  const started = performance.now()
  if (only !== 'multilingual') await evaluateEnglish()
  if (only !== 'english') await evaluateMultilingual()
  console.log(`eval-corpus finished in ${Math.round(performance.now() - started)} ms`)
  rmSync('/tmp/pencraft-eval-corpus-data', { recursive: true, force: true })
}

main().catch((error) => {
  console.error('eval-corpus failed:', error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
