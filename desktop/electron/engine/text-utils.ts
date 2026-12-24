// Small text helpers shared by the writing analysis, AI-style estimate and
// originality check. Offsets are UTF-16 indices that match JavaScript slices.

export interface WordToken {
  text: string
  start: number
  end: number
  lower: string
}

export interface SentenceSpan {
  text: string
  start: number
  end: number
  words: number
}

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu
const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu
const NO_SPACE_SCRIPTS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u

const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'e.g',
  'i.e',
  'no',
  'fig',
  'approx',
  'dept',
  'inc',
  'ltd',
  'co',
  'eg',
  'ie',
])

export function wordTokens(text: string): WordToken[] {
  const out: WordToken[] = []
  for (const match of text.matchAll(WORD_RE)) {
    if (match.index === undefined) continue
    const token = match[0]
    if (!/[\p{L}\p{N}]/u.test(token)) continue
    out.push({ text: token, start: match.index, end: match.index + token.length, lower: token.toLowerCase() })
  }
  return out
}

/** Count words. Languages without spaces (Chinese, Japanese, Korean, Thai…) count by character. */
export function countWords(text: string): number {
  let count = 0
  for (const token of wordTokens(text)) {
    if (NO_SPACE_SCRIPTS.test(token.text)) {
      const units = token.text.match(CJK_RE)?.length ?? token.text.length
      count += Math.max(1, units)
    } else {
      count += 1
    }
  }
  return count
}

export function splitSentences(text: string): SentenceSpan[] {
  const out: SentenceSpan[] = []
  const n = text.length
  let start = 0
  const push = (from: number, to: number) => {
    const raw = text.slice(from, to)
    const trimmed = raw.trim()
    if (!trimmed || !/[\p{L}\p{N}]/u.test(trimmed)) return
    const lead = raw.length - raw.trimStart().length
    out.push({ text: trimmed, start: from + lead, end: from + lead + trimmed.length, words: countWords(trimmed) })
  }
  for (let i = 0; i < n; i += 1) {
    const ch = text[i]
    if (ch === '\n') {
      push(start, i)
      start = i + 1
      continue
    }
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '…' && ch !== '。' && ch !== '！' && ch !== '？') continue
    let j = i + 1
    while (j < n && /[.!?…。！？"'”’)\]]/.test(text[j])) j += 1
    // Chinese, Japanese and Korean full stops end a sentence without a space.
    const hardStop = ch === '。' || ch === '！' || ch === '？'
    if (!hardStop && j < n && !/\s/.test(text[j])) {
      i = j - 1
      continue
    }
    if (ch === '.') {
      const before = text.slice(Math.max(start, i - 12), i)
      const match = before.match(/([\p{L}.]+)$/u)
      const word = (match?.[1] ?? '').toLowerCase()
      if (ABBREVIATIONS.has(word)) {
        i = j - 1
        continue
      }
      if (word.length === 1 && /[a-z]/i.test(word)) {
        i = j - 1
        continue
      }
    }
    push(start, j)
    start = j
    i = j - 1
  }
  push(start, n)
  return out
}

export function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
}

export function countSyllables(word: string): number {
  let value = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!value) return 0
  if (value.length <= 3) return 1
  value = value.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '')
  const groups = value.match(/[aeiouy]{1,2}/g)
  return Math.max(1, groups ? groups.length : 1)
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function stdDev(values: number[]): number {
  if (values.length === 0) return 0
  const avg = mean(values)
  const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length
  return Math.sqrt(variance)
}
