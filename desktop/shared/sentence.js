// Sentence grouping for fix-all: find the sentence containing an issue and
// every issue inside it, then apply all fixes as one replacement.

const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'etc', 'e.g', 'i.e',
  'a.m', 'p.m', 'u.s', 'u.k', 'approx', 'dept', 'fig', 'no', 'vol', 'pp', 'al',
])

/** Sentence spans [{start, end}] covering text; end is exclusive. */
export function sentenceSpans(text) {
  const spans = []
  let start = 0
  const boundary = /[.!?…]+["'”’)\]]*(?=\s|$)/g
  let match
  while ((match = boundary.exec(text)) !== null) {
    const end = match.index + match[0].length
    const before = text.slice(start, match.index)
    const word = (before.match(/([A-Za-z][A-Za-z.]*)$/) || [])[1] || ''
    const bare = word.replace(/\.$/, '').toLowerCase()
    // Abbreviation or single initial ("J. Smith") does not end a sentence,
    // unless what follows starts a new capitalized sentence after etc.
    if (ABBREVIATIONS.has(bare) || /^[A-Z]$/.test(word)) {
      const next = text.slice(end).match(/^\s+([A-Z])/)
      const canEnd = ['etc', 'a.m', 'p.m', 'u.s', 'u.k'].includes(bare)
      if (!(canEnd && next)) continue
    }
    // Decimal numbers never match: the lookahead requires space/end.
    spans.push({ start, end })
    start = end
    while (start < text.length && /[ \t]/.test(text[start])) start++
  }
  // Paragraph breaks also end sentences.
  const out = []
  for (const span of [...spans, { start, end: text.length }]) {
    let cursor = span.start
    for (let i = span.start; i < span.end; i++) {
      if (text[i] === '\n') {
        if (i > cursor) out.push({ start: cursor, end: i })
        cursor = i + 1
      }
    }
    if (span.end > cursor) out.push({ start: cursor, end: span.end })
  }
  return out.filter((span) => text.slice(span.start, span.end).trim().length > 0)
}

export function sentenceForIssue(text, issue) {
  const spans = sentenceSpans(text)
  return spans.find((span) => issue.start >= span.start && issue.start < span.end)
    || spans.find((span) => issue.end > span.start && issue.end <= span.end)
    || { start: 0, end: text.length }
}

/** Non-overlapping issues fully inside the sentence, sorted by position.
 *  On overlap the earliest (then longest) fix wins. */
export function sentenceIssues(text, issues, issue) {
  const span = sentenceForIssue(text, issue)
  const inside = issues
    .filter((item) => item.start >= span.start && item.end <= span.end && item.end >= item.start)
    .sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
  const picked = []
  let coveredUntil = -1
  for (const item of inside) {
    if (item.start < coveredUntil) continue
    picked.push(item)
    coveredUntil = Math.max(coveredUntil, item.end)
  }
  return { span, issues: picked }
}

/** Apply fixes right-to-left; returns the fixed sentence text. */
export function fixedSentenceText(text, span, issues) {
  let out = text.slice(span.start, span.end)
  const sorted = [...issues].sort((a, b) => b.start - a.start)
  for (const item of sorted) {
    out = out.slice(0, item.start - span.start) + item.replacement + out.slice(item.end - span.start)
  }
  return out
}
