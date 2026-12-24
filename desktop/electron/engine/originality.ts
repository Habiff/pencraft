// Local originality check. Compares the text with reference text the user
// pastes in (for example sources or earlier drafts) by finding shared runs of
// five or more words. No web search, no upload.

import type { OriginalityMatch, OriginalityResult } from '../../shared/types'
import { wordTokens } from './text-utils'

const SHINGLE = 5
const MAX_MATCHES = 20
const NOTE =
  'Compared only with the reference text you pasted on this PC. Pencraft does not search the web or any document library.'

export function checkOriginality(text: string, references: string): OriginalityResult {
  const tokens = wordTokens(text)
  const refTokens = wordTokens(references)
  const checkedWords = tokens.length
  const referenceWords = refTokens.length
  if (tokens.length < SHINGLE || refTokens.length < SHINGLE) {
    return {
      coverage: 0,
      matches: [],
      checkedWords,
      referenceWords,
      note: NOTE,
    }
  }

  const index = new Map<string, number>()
  for (let i = 0; i + SHINGLE <= refTokens.length; i += 1) {
    let key = ''
    for (let k = 0; k < SHINGLE; k += 1) key += `${refTokens[i + k].lower} `
    if (!index.has(key)) index.set(key, i)
  }

  const raw: Array<{ startToken: number; length: number }> = []
  let i = 0
  while (i + SHINGLE <= tokens.length) {
    let key = ''
    for (let k = 0; k < SHINGLE; k += 1) key += `${tokens[i + k].lower} `
    const j = index.get(key)
    if (j === undefined) {
      i += 1
      continue
    }
    let length = SHINGLE
    while (
      i + length < tokens.length &&
      j + length < refTokens.length &&
      tokens[i + length].lower === refTokens[j + length].lower
    ) {
      length += 1
    }
    raw.push({ startToken: i, length })
    i += length
  }

  if (raw.length === 0) {
    return { coverage: 0, matches: [], checkedWords, referenceWords, note: NOTE }
  }

  // Merge overlapping or touching runs (a second occurrence can overlap a longer one).
  raw.sort((a, b) => a.startToken - b.startToken)
  const merged: Array<{ startToken: number; endToken: number }> = []
  for (const run of raw) {
    const endToken = run.startToken + run.length
    const last = merged[merged.length - 1]
    if (last && run.startToken <= last.endToken) {
      last.endToken = Math.max(last.endToken, endToken)
    } else {
      merged.push({ startToken: run.startToken, endToken })
    }
  }

  let matchedWords = 0
  const matches: OriginalityMatch[] = []
  for (const run of merged) {
    const words = run.endToken - run.startToken
    matchedWords += words
    if (matches.length >= MAX_MATCHES) continue
    const start = tokens[run.startToken].start
    const end = tokens[run.endToken - 1].end
    const snippet = text.slice(start, end)
    matches.push({
      start,
      end,
      text: snippet.length > 280 ? `${snippet.slice(0, 277)}…` : snippet,
      words,
    })
  }

  const coverage = Math.min(100, Math.round((matchedWords / Math.max(1, checkedWords)) * 100))
  return { coverage, matches, checkedWords, referenceWords, note: NOTE }
}
