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

function isNoiseLint(
  text: string,
  original: string,
  start: number,
  replacement: string,
  category: IssueCategory,
): boolean {
  const lower = original.toLowerCase()
  if (original === lower && UNIT_ABBREVIATIONS.has(lower)) return true
  if (lower === 'ok' && /^okay$/i.test(replacement)) return true
  if (original === lower && TECH_TERMS.has(lower)) return true
  // Closing a compound (“typecheck” → “type-check”) is a style preference, not a typo.
  if (category === 'Spelling' && !original.includes('-') && replacement.includes('-') &&
      replacement.replace(/-/g, '').toLowerCase() === original.replace(/-/g, '').toLowerCase()) return true
  // A capitalized word in the middle of a sentence is usually a name ("Hi Priya").
  if (category === 'Spelling' && /^\p{Lu}\p{Ll}+$/u.test(original)) {
    const before = text.slice(0, start)
    const prev = before.trimEnd()
    const atSentenceStart = !prev || /[.!?…]["'”’)\]]?$/.test(prev) || /\n\s*$/.test(before)
    if (!atSentenceStart) return true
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
    let replacement = ''
    try {
      replacement = suggestions[0].get_replacement_text()
    } catch {
      continue
    }
    if (typeof replacement !== 'string' || replacement === problem) continue
    if (replacement.length > 300) continue
    const span = lint.span()
    const located = locate(text, problem, span.start, span.end)
    if (!located) continue
    const category = mapCategory(lint.lint_kind_pretty() || lint.lint_kind())
    if (isNoiseLint(text, problem, located.start, replacement, category)) continue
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
