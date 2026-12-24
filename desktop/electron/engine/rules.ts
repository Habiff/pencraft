// Deterministic grammar, clarity and spacing rules that do not need a model.
// English has a full grammar engine (Harper). Other languages get safe,
// high-confidence rules here, Hunspell spelling and the local AI for more.

import type { Issue, IssueCategory, IssueSource } from '../../shared/types'

export interface RawIssue {
  start: number
  end: number
  original: string
  replacement: string
  category: IssueCategory
  note: string
}

type Replacement = string | ((match: RegExpExecArray) => string)

export function hashText(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function issueId(source: IssueSource, issue: RawIssue): string {
  return `${source}-${issue.start}-${issue.end}-${hashText(issue.replacement)}`
}

export function matchCase(original: string, replacement: string): string {
  if (!original || !replacement) return replacement
  if (original.length > 1 && original === original.toUpperCase() && /[A-ZÀ-Ý]/i.test(original)) {
    return replacement.toUpperCase()
  }
  if (original[0] === original[0].toUpperCase() && original[0] !== original[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1)
  }
  return replacement
}

export function dedupeIssues<T extends RawIssue>(issues: T[]): T[] {
  const sorted = [...issues].sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
  const kept: T[] = []
  let lastEnd = -1
  for (const issue of sorted) {
    if (!issue.original || issue.start < 0 || issue.end <= issue.start) continue
    if (issue.original === issue.replacement) continue
    if (issue.start < lastEnd) continue
    kept.push(issue)
    lastEnd = issue.end
  }
  return kept
}

function addRule(
  out: RawIssue[],
  text: string,
  pattern: RegExp,
  replacement: Replacement,
  category: IssueCategory,
  note: string,
) {
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  for (const match of text.matchAll(re)) {
    if (match.index === undefined) continue
    const value = typeof replacement === 'function' ? replacement(match as RegExpExecArray) : replacement
    if (!value || value === match[0]) continue
    out.push({
      start: match.index,
      end: match.index + match[0].length,
      original: match[0],
      replacement: value,
      category,
      note,
    })
  }
}

const EN_WORDY: Array<[RegExp, string, string]> = [
  [/\bin order to\b/gi, 'to', '“To” says the same thing in fewer words.'],
  [/\bdue to the fact that\b/gi, 'because', 'Use “because” for a direct reason.'],
  [/\bat this point in time\b/gi, 'now', '“Now” is shorter and clearer.'],
  [/\bin the event that\b/gi, 'if', '“If” is simpler.'],
  [/\bhas the ability to\b/gi, 'can', '“Can” is stronger.'],
  [/\bin spite of the fact that\b/gi, 'although', 'Use “although” instead of the longer phrase.'],
  [/\bon a daily basis\b/gi, 'daily', 'One word is enough.'],
  [/\bmake a decision\b/gi, 'decide', 'Use the verb “decide”.'],
  [/\bvery unique\b/gi, 'unique', '“Unique” is already absolute.'],
  [/\bin my personal opinion\b/gi, 'I think', 'Shorter and more direct.'],
]

export function checkClarityRules(text: string, language: string): RawIssue[] {
  if (language !== 'en' && language !== 'en-GB') return []
  const out: RawIssue[] = []
  for (const [pattern, replacement, note] of EN_WORDY) {
    addRule(out, text, pattern, (match) => matchCase(match[0], replacement), 'Clarity', note)
  }
  return out
}

export function checkGrammarRules(text: string, language: string): RawIssue[] {
  const out: RawIssue[] = []

  if (language === 'es') {
    addRule(out, text, /(?<![\p{L}])(de|De)\s+el(?![\p{L}])/gu, (m) => matchCase(m[0], 'del'), 'Grammar', '“De el” contracts to “del”.')
    addRule(out, text, /(?<![\p{L}])(a|A)\s+el(?![\p{L}])/gu, (m) => matchCase(m[0], 'al'), 'Grammar', '“A el” contracts to “al”.')
    addRule(
      out,
      text,
      /(?<![\p{L}])(a|A)\s+(sido|hecho|dicho|visto|ido|venido|tenido|podido|querido|puesto)(?![\p{L}])/gu,
      (m) => matchCase(m[0], `ha ${m[2].toLowerCase()}`),
      'Grammar',
      'Use “ha” (from “haber”) before a participle.',
    )
  }

  if (language === 'fr') {
    addRule(
      out,
      text,
      /(?<![\p{L}])(il|elle|on|ils|elles)\s+à(?![\p{L}])/giu,
      (m) => matchCase(m[0], `${m[1].toLowerCase()} a`),
      'Grammar',
      'The verb “avoir” is “a” without an accent.',
    )
    addRule(
      out,
      text,
      /(?<![\p{L}])(j|n)(['’])à(?![\p{L}])/giu,
      (m) => matchCase(m[0], `${m[1].toLowerCase()}${m[2]}a`),
      'Grammar',
      'The verb “avoir” is “a” without an accent.',
    )
    addRule(
      out,
      text,
      /(?<![\p{L}])(a)\s+cause\s+de(?![\p{L}])/giu,
      (m) => matchCase(m[0], 'à cause de'),
      'Spelling',
      'The phrase is “à cause de”.',
    )
    addRule(
      out,
      text,
      /(?<![\p{L}])comme\s+même(?![\p{L}])/giu,
      (m) => matchCase(m[0], 'quand même'),
      'Spelling',
      'The phrase is “quand même”.',
    )
  }

  if (language === 'it') {
    addRule(
      out,
      text,
      /(?<![\p{L}])(lui|lei|egli|ella|questo|questa|quello|quella|non)\s+e\s+(stato|stata|stati|state|andato|andata|andati|andate|venuto|venuta|venuti|venute|fatto|fatta|fatti|fatte|detto|detta|detti|dette|visto|vista|visti|viste|preso|presa|presi|prese|messo|messa|messi|messe|potuto|potuta|dovuto|dovuta|voluto|voluta)(?![\p{L}])/giu,
      (m) => matchCase(m[0], `${m[1].toLowerCase()} è ${m[2].toLowerCase()}`),
      'Grammar',
      'Use “è” (it is) instead of “e” (and).',
    )
    addRule(
      out,
      text,
      /(?<![\p{L}])qual['’]è(?![\p{L}])/giu,
      (m) => matchCase(m[0], 'qual è'),
      'Spelling',
      '“Qual è” has no apostrophe.',
    )
    const accentMap: Record<string, string> = { fà: 'fa', stà: 'sta', pò: 'può', và: 'va' }
    addRule(
      out,
      text,
      /(?<![\p{L}])(fà|stà|pò|và)(?![\p{L}])/giu,
      (m) => matchCase(m[0], accentMap[m[0].toLowerCase()] ?? m[0]),
      'Spelling',
      'This verb does not take an accent.',
    )
  }

  if (language === 'pt') {
    addRule(
      out,
      text,
      /(?<![\p{L}])(a|A)\s+(muito|pouco|vários|várias)\s+(tempo|anos|dias|meses|horas|semanas|minutos)(?![\p{L}])/gu,
      (m) => matchCase(m[0], `há ${m[2].toLowerCase()} ${m[3].toLowerCase()}`),
      'Grammar',
      'Use “há” (there is / it has been) for time.',
    )
  }

  if (language === 'nl') {
    addRule(
      out,
      text,
      /(?<![\p{L}])(hij|zij|ze|het|dat|dit|er|jij|je|u)\s+word(?![\p{L}])/giu,
      (m) => `${m[1]} wordt`,
      'Grammar',
      'Use “wordt” with hij, zij, het, jij, je or u.',
    )
  }

  return out
}

/* --------------------- English subject-verb agreement --------------------- */
// Harper leaves a few common agreement mistakes unflagged (for example
// "The quick brown fox jump over the lazy dog."). These conservative rules
// only fire on clear singular subjects so they do not fight the grammar engine.

const EN_AGREEMENT_VERBS =
  'want|need|know|think|say|eat|make|take|have|do|go|come|live|read|write|speak|try|get|give|find|tell|ask|feel|leave|keep|bring|buy|pay|meet|learn|create|follow|begin|prefer|enjoy|believe|remember|understand|describe|explain|suggest|contain|require|provide|produce|reduce|increase|improve|achieve|avoid|consider|continue|seem|appear|become|remain|belong|depend|matter|happen|arrive|agree|decide|expect|send'
const EN_MOTION_VERBS = 'jump|run|walk|swim|fly|ride|drive|climb|sprint|march|step|move|look|point'
const EN_PARTICLES = 'over|across|through|into|onto|off|along|around|away|down|up|back|toward|towards|past|above|below|out|inside|home'
const EN_PLURAL_SUBJECTS = new Set([
  'children',
  'people',
  'men',
  'women',
  'mice',
  'geese',
  'feet',
  'teeth',
  'police',
  'cattle',
  'staff',
  'data',
  'media',
  'criteria',
  'phenomena',
  'news',
  'series',
  'species',
])
const EN_PERCEPTION_VERBS = new Set([
  'watch',
  'watches',
  'watched',
  'watching',
  'see',
  'sees',
  'saw',
  'seen',
  'seeing',
  'hear',
  'hears',
  'heard',
  'hearing',
  'feel',
  'feels',
  'felt',
  'let',
  'lets',
  'make',
  'makes',
  'made',
  'help',
  'helps',
  'helped',
  'had',
  'have',
  'has',
  'noticed',
  'notice',
  'saw',
])
const EN_PRONOUN_SUBJECTS = 'he|she|it|everyone|everybody|someone|somebody|nobody'

function thirdPersonSingular(verb: string): string {
  const lower = verb.toLowerCase()
  if (lower === 'have') return 'has'
  if (lower === 'do') return 'does'
  if (lower === 'go') return 'goes'
  if (/(s|x|z|ch|sh|o)$/.test(lower)) return `${lower}es`
  if (/[^aeiou]y$/.test(lower)) return `${lower.slice(0, -1)}ies`
  return `${lower}s`
}

function agreementIssue(text: string, match: RegExpExecArray, subject: string, ws: string, verb: string, offsetInMatch: number): RawIssue | null {
  const words = subject.trim().split(/\s+/)
  const lowerWords = words.map((word) => word.toLowerCase())
  // Never inflect a bare infinitive after a modal or infinitive marker.
  if (lowerWords.some(word => /^(?:will|would|can|could|may|might|must|shall|should|to|do|does|did|cannot|won't|can't|don't|doesn't|didn't|shouldn't|wouldn't|couldn't)$/.test(word))) return null
  if (lowerWords.includes('and') || /\band\s+$/i.test(text.slice(0, match.index))) return null
  // "I watched the fox jump over…": perception and causative verbs take a bare infinitive.
  if (lowerWords.some((word) => EN_PERCEPTION_VERBS.has(word) || word === 'i' || word === 'we' || word === 'they' || word === 'you')) return null
  const last = lowerWords[lowerWords.length - 1] ?? ''
  if (!last) return null
  if (EN_PLURAL_SUBJECTS.has(last)) return null
  if (last.length > 3 && last.endsWith('s') && !/(ss|us|is)$/.test(last)) return null
  const before = text.slice(0, match.index)
  const prev = before.match(/([\p{L}']+)\s*$/u)
  if (prev && EN_PERCEPTION_VERBS.has(prev[1].toLowerCase())) return null
  const replacement = matchCase(verb, thirdPersonSingular(verb))
  if (replacement === verb) return null
  const start = match.index + offsetInMatch
  return {
    start,
    end: start + verb.length,
    original: verb,
    replacement,
    category: 'Grammar',
    note: `Use “${replacement}” with a singular subject.`,
  }
}

export function checkEnglishRules(text: string): RawIssue[] {
  const out: RawIssue[] = []
  // Restrict this to clause boundaries so possessives such as "its going rate" survive.
  for (const match of text.matchAll(/(?:^|[.!?]\s+|\b(?:and|but|because|that)\s+)(its)(?=\s+going\s+to\s+be\b)/gi)) {
    const original = match[1]
    const start = match.index! + match[0].length - original.length
    out.push({ start, end: start + original.length, original, replacement: matchCase(original, "it's"),
      category: 'Grammar', note: "Use “it’s” here to mean “it is”." })
  }
  // 1. A clear singular subject phrase at the start of a sentence: "The fox jump over…"
  const subjectRe = new RegExp(
    `\\b([A-Z][\\p{L}'-]*(?:\\s+[a-z][\\p{L}'-]*){1,4}?)(\\s+)(${EN_AGREEMENT_VERBS})\\b`,
    'gu',
  )
  for (const match of text.matchAll(subjectRe)) {
    if (match.index === undefined) continue
    const issue = agreementIssue(text, match as RegExpExecArray, match[1], match[2], match[3], match[1].length + match[2].length)
    if (issue) out.push(issue)
  }
  // 2. Motion verbs need a particle to count as verbs: "The quick brown fox jump over…"
  const motionRe = new RegExp(
    `\\b([A-Z][\\p{L}'-]*(?:\\s+[a-z][\\p{L}'-]*){1,4}?)(\\s+)(${EN_MOTION_VERBS})(\\s+)(${EN_PARTICLES})\\b`,
    'gu',
  )
  for (const match of text.matchAll(motionRe)) {
    if (match.index === undefined) continue
    const issue = agreementIssue(text, match as RegExpExecArray, match[1], match[2], match[3], match[1].length + match[2].length)
    if (issue) out.push(issue)
  }
  // 3. Pronouns: "He jump over…", "It make sense."
  const pronounRe = new RegExp(`\\b(${EN_PRONOUN_SUBJECTS})(\\s+)(${EN_AGREEMENT_VERBS}|${EN_MOTION_VERBS})\\b`, 'giu')
  for (const match of text.matchAll(pronounRe)) {
    if (match.index === undefined) continue
    const issue = agreementIssue(text, match as RegExpExecArray, match[1], match[2], match[3], match[1].length + match[2].length)
    if (issue) out.push(issue)
  }
  return out
}

export function checkUniversalRules(text: string, language: string): RawIssue[] {
  const out: RawIssue[] = []
  const isEnglish = language === 'en' || language === 'en-GB'

  // Double spaces, except line indentation.
  const spaceRe = /[ \t]{2,}/g
  for (const match of text.matchAll(spaceRe)) {
    if (match.index === undefined) continue
    if (match.index === 0 || text[match.index - 1] === '\n' || text[match.index - 1] === '\r') continue
    out.push({
      start: match.index,
      end: match.index + match[0].length,
      original: match[0],
      replacement: ' ',
      category: 'Style',
      note: 'Use a single space.',
    })
  }

  // Space before punctuation.
  const punctRe = /[ \t]+([,.!?;:])/g
  for (const match of text.matchAll(punctRe)) {
    if (match.index === undefined) continue
    out.push({
      start: match.index,
      end: match.index + match[0].length,
      original: match[0],
      replacement: match[1],
      category: 'Style',
      note: 'Remove the space before punctuation.',
    })
  }

  // Repeated words. A few English pairs are valid (“had had”, “that that”).
  const repeatRe = /(?<![\p{L}])([\p{L}]{2,})([ \t]+)\1(?![\p{L}])/giu
  for (const match of text.matchAll(repeatRe)) {
    if (match.index === undefined) continue
    const word = match[1].toLowerCase()
    if (isEnglish && (word === 'had' || word === 'that')) continue
    out.push({
      start: match.index,
      end: match.index + match[0].length,
      original: match[0],
      replacement: match[1],
      category: 'Style',
      note: 'Remove the repeated word.',
    })
  }

  // Combined with language rules, use language-boundary holes for Cyrillic
  // and other non-Latin scripts. The patterns above use Unicode categories.
  return out
}

export function asIssues(raw: RawIssue[], source: IssueSource): Issue[] {
  return raw.map((issue) => ({ ...issue, source, id: issueId(source, issue) }))
}
