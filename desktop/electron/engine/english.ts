// English grammar and spelling through Harper (WebAssembly, fully offline).

import type { IssueCategory } from '../../shared/types'
import type { RawIssue } from './rules'

interface HarperLint {
  lint_kind(): string
  lint_kind_pretty(): string
  message(): string
  get_problem_text(): string
  span(): { start: number; end: number }
  suggestions(): Array<{ get_replacement_text(): string }>
}

interface HarperLinter {
  setup(): Promise<void>
  lint(text: string, options?: { language?: 'plaintext' | 'markdown' | 'typst' }): Promise<HarperLint[]>
}

let lintersPromise: Promise<{ us: HarperLinter; gb: HarperLinter }> | null = null

async function createLinters(): Promise<{ us: HarperLinter; gb: HarperLinter }> {
  const [{ LocalLinter, Dialect }, { binaryInlined }] = await Promise.all([
    import('harper.js'),
    import('harper.js/binaryInlined'),
  ])
  const us = new LocalLinter({ binary: binaryInlined, dialect: Dialect.American }) as unknown as HarperLinter
  const gb = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British }) as unknown as HarperLinter
  await Promise.all([us.setup(), gb.setup()])
  return { us, gb }
}

export async function warmEnglishEngine(): Promise<void> {
  if (!lintersPromise) lintersPromise = createLinters()
  await lintersPromise
}

function mapCategory(kind: string): IssueCategory {
  const key = kind.toLowerCase()
  if (key === 'spelling' || key === 'typo') return 'Spelling'
  if (['style', 'redundancy', 'wordchoice', 'readability', 'enhancement'].includes(key)) return 'Clarity'
  if (['miscellaneous', 'nonstandard', 'regionalism'].includes(key)) return 'Style'
  return 'Grammar'
}

function cleanNote(message: string): string {
  const text = message.replace(/`/g, '“').replace(/`/g, '”').replace(/\s+/g, ' ').trim()
  return text.length > 150 ? `${text.slice(0, 147)}…` : text || 'Suggested correction.'
}

function locate(text: string, problem: string, start: number, end: number): { start: number; end: number } | null {
  if (start >= 0 && end <= text.length && end > start && text.slice(start, end) === problem) return { start, end }
  const index = text.indexOf(problem)
  if (index !== -1) return { start: index, end: index + problem.length }
  return null
}

// Unit abbreviations such as “ms” are valid prose, not misspellings.
const UNIT_ABBREVIATIONS = new Set([
  'ms', 'ns', 'kb', 'mb', 'gb', 'tb', 'kg', 'mg', 'km', 'cm', 'mm', 'ml',
  'hz', 'khz', 'mhz', 'ghz', 'fps', 'dpi', 'ppi', 'px', 'rem', 'em',
])
// Lowercase tech terms that Harper wants to capitalize; the lowercase form is
// normal in code-adjacent prose.
const TECH_TERMS = new Set(['api', 'json', 'html', 'css', 'sql', 'url', 'uri', 'pdf', 'csv', 'xml', 'yaml', 'typecheck'])
// Titles and abbreviations that end in a period but do not end the sentence.
const TITLE_BEFORE_PERIOD = /\b(?:Mr|Mrs|Ms|Dr|Prof|Rev|Sr|Jr|St|Mt|Gen|Col|Lt|Capt|Sgt|vs|etc|e\.g|i\.e)\.$/i

/** Optimal string alignment distance (a narrow Damerau-Levenshtein variant). */
function editDistance(a: string, b: string): number {
  const n = a.length
  const m = b.length
  const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = 0; i <= n; i += 1) d[i][0] = i
  for (let j = 0; j <= m; j += 1) d[0][j] = j
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + cost)
      }
    }
  }
  return d[n][m]
}

/** True when `candidate` swaps two adjacent letters of `original` (center → centre). */
function isAdjacentSwap(candidate: string, original: string): boolean {
  const a = original.toLowerCase()
  const b = candidate.toLowerCase()
  if (a.length !== b.length) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i += 1
  if (i >= a.length - 1) return false
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
}

/** True when `candidate` can be formed by deleting letters from `original`. */
function isDeletionOf(candidate: string, original: string): boolean {
  let i = 0
  for (let j = 0; j < original.length && i < candidate.length; j += 1) {
    if (candidate[i] === original[j]) i += 1
  }
  return i === candidate.length
}

function singleWordSuggestion(value: string, source: string): boolean {
  if (/^\p{L}+$/u.test(value)) return true
  // Keep contractions such as “doesn't” for “doesnt”.
  return /^\p{L}+['’]\p{L}+$/u.test(value) && value.replace(/['’]/g, '').toLowerCase() === source.toLowerCase()
}

function chooseReplacement(
  problem: string,
  rawSuggestions: string[],
  category: IssueCategory,
): string | null {
  const usable = rawSuggestions.filter((item) => {
    const value = item.trim()
    return value.length > 0 && value.length <= 300 && value !== problem && value.toLowerCase() !== problem.toLowerCase()
  })
  if (usable.length === 0) return null
  // Never replace a word with punctuation only. Harper's Oxford-comma lint
  // offers “,” for the next list word, which would delete that word.
  if (/\p{L}/u.test(problem) && !/[\p{L}\p{N}]/u.test(usable[0])) return null
  // A single misspelled word should not be split into several words.
  if (category === 'Spelling' && /^[\p{L}]+$/u.test(problem)) {
    const single = usable.filter((value) => singleWordSuggestion(value, problem))
    if (single.length === 0) return null
    const lowerProblem = problem.toLowerCase()
    const firstPair = lowerProblem.slice(0, 2)
    return [...single].sort((a, b) => {
      const da = editDistance(a.toLowerCase(), lowerProblem)
      const db = editDistance(b.toLowerCase(), lowerProblem)
      if (da !== db) return da - db
      const keepsPair = (value: string) => (value.length >= 2 && value.slice(0, 2).toLowerCase() === firstPair ? 0 : 1)
      if (keepsPair(a) !== keepsPair(b)) return keepsPair(a) - keepsPair(b)
      // An adjacent swap is a common one-letter typo (center → centre, not censer).
      const swap = (value: string) => (isAdjacentSwap(value, problem) ? 0 : 1)
      if (swap(a) !== swap(b)) return swap(a) - swap(b)
      // Keep the final letter family (realy → really, not real; matchs → matches).
      const keepsEnd = (value: string, source: string) => (value.slice(-1).toLowerCase() === source.slice(-1).toLowerCase() ? 0 : 1)
      if (keepsEnd(a, lowerProblem) !== keepsEnd(b, lowerProblem)) return keepsEnd(a, lowerProblem) - keepsEnd(b, lowerProblem)
      // A missing letter inside a doubled word (writting → writing) is more likely than a substitution.
      const deletion = (value: string) => (isDeletionOf(value.toLowerCase(), lowerProblem) ? 0 : 1)
      if (deletion(a) !== deletion(b)) return deletion(a) - deletion(b)
      // An apostrophe is not a repair for a word that has none (matchs → matches, not match's).
      const apostrophe = (value: string) => (/['’]/.test(value) ? 1 : 0)
      if (apostrophe(a) !== apostrophe(b)) return apostrophe(a) - apostrophe(b)
      return 0
    })[0]
  }
  return usable[0]
}

function isNoiseLint(
  text: string,
  original: string,
  start: number,
  replacement: string,
  category: IssueCategory,
  suggestions: string[],
): boolean {
  const lower = original.toLowerCase()
  if (original === lower && UNIT_ABBREVIATIONS.has(lower)) return true
  if (lower === 'ok' && /^okay$/i.test(replacement)) return true
  if (original === lower && TECH_TERMS.has(lower)) return true
  // Code-style tokens (camelCase, snake_case) and all-caps acronyms are not prose typos.
  if (/[a-z][A-Z]/.test(original) || original.includes('_')) return true
  if (category === 'Spelling' && /^[A-Z]{2,6}$/.test(original)) return true
  // Harper's pronoun-sequence “repetition” lint suggests dropping a valid pronoun
  // (“pass me them books” → “pass me books”). The grammar rule handles that case.
  if (/^(?:me|him|her|us|them)\s+(?:me|him|her|us|them)$/i.test(original)) return true
  // Closing a compound (“typecheck” → “type-check”) is a style preference, not a typo.
  if (category === 'Spelling' && !original.includes('-') && replacement.includes('-') &&
      replacement.replace(/-/g, '').toLowerCase() === original.replace(/-/g, '').toLowerCase()) return true
  // A capitalized word is usually a name ("Hi Priya", "Mr. Novak"). Skip it
  // mid-sentence and after a title such as Mr./Dr., and at the start of a
  // sentence when every offered correction is far from the word ("Ngozi").
  if (category === 'Spelling' && /^\p{Lu}\p{Ll}+$/u.test(original)) {
    const before = text.slice(0, start)
    const prev = before.trimEnd()
    const abbreviation = TITLE_BEFORE_PERIOD.test(prev)
    const atSentenceStart = !prev || (/[.!?…]["'”’)\]]?$/.test(prev) && !abbreviation) || /\n\s*$/.test(before)
    if (!atSentenceStart) return true
    // Only a one-edit typo is corrected at the start of a sentence; a name is
    // usually two or more edits from the nearest dictionary word ("Ngozi").
    const best = Math.min(...suggestions.map((value) => editDistance(value.toLowerCase(), lower)))
    if (!Number.isFinite(best) || best > 1) return true
  }
  return false
}

export async function checkEnglish(text: string, code: string): Promise<RawIssue[]> {
  if (!text.trim()) return []
  if (!lintersPromise) lintersPromise = createLinters()
  const linters = await lintersPromise
  const linter = code === 'en-GB' ? linters.gb : linters.us
  let lints: HarperLint[]
  try {
    lints = await linter.lint(text, { language: 'plaintext' })
  } catch {
    // A grammar lint failure must never stop spelling or AI checks.
    return []
  }

  const out: RawIssue[] = []
  for (const lint of lints) {
    if (out.length >= 40) break
    const suggestions = lint.suggestions()
    if (suggestions.length === 0) continue
    const problem = lint.get_problem_text()
    if (!problem) continue
    const rawSuggestions: string[] = []
    for (const suggestion of suggestions) {
      try {
        const value = suggestion.get_replacement_text()
        if (typeof value === 'string') rawSuggestions.push(value)
      } catch {
        // Ignore a suggestion that cannot be read.
      }
    }
    if (rawSuggestions.length === 0) continue
    const span = lint.span()
    const located = locate(text, problem, span.start, span.end)
    if (!located) continue
    const category = mapCategory(lint.lint_kind_pretty() || lint.lint_kind())
    if (isNoiseLint(text, problem, located.start, rawSuggestions[0], category, rawSuggestions)) continue
    const replacement = chooseReplacement(problem, rawSuggestions, category)
    if (!replacement || replacement === problem) continue
    out.push({
      start: located.start,
      end: located.end,
      original: problem,
      replacement,
      category,
      note: cleanNote(lint.message()),
    })
  }
  return out
}
