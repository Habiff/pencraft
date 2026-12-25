// Extra deterministic style rules: wordy phrases, clichés, common word-choice
// slips, punctuation polish and the user's own style guide (preferred terms).

import type { IssueCategory, StyleRule } from '../../shared/types'
import { matchCase, type RawIssue } from './rules'

type Replacement = string | ((match: RegExpExecArray) => string)

function addRule(
  out: RawIssue[],
  text: string,
  pattern: RegExp,
  replacement: Replacement,
  category: IssueCategory,
  note: string,
) {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
  const re = new RegExp(pattern.source, flags)
  for (const match of text.matchAll(re)) {
    if (match.index === undefined) continue
    const value = typeof replacement === 'function' ? replacement(match as RegExpExecArray) : matchCase(match[0], replacement)
    if (value === undefined || value === null || value === match[0]) continue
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

/* ------------------------------ Wordy phrases ------------------------------ */

export const WORDY_RULES: Array<[RegExp, Replacement, string]> = [
  [/\bfor the purpose of\b/gi, 'to', '“To” is shorter and clearer.'],
  [/\bwith regard to\b/gi, 'about', 'Use “about” for a direct link.'],
  [/\bin the near future\b/gi, 'soon', '“Soon” says the same thing in one word.'],
  [/\bin the not too distant future\b/gi, 'soon', '“Soon” says the same thing in one word.'],
  [/\bat the present time\b/gi, 'now', '“Now” is shorter and clearer.'],
  [/\bat this moment in time\b/gi, 'now', '“Now” is shorter and clearer.'],
  [/\ba large number of\b/gi, 'many', '“Many” is shorter and stronger.'],
  [/\ba small number of\b/gi, 'a few', '“A few” is shorter and clearer.'],
  [/\ba sufficient amount of\b/gi, 'enough', '“Enough” says the same thing in one word.'],
  [/\ba sufficient number of\b/gi, 'enough', '“Enough” says the same thing in one word.'],
  [/\bin spite of\b/gi, 'despite', '“Despite” is one word and reads better.'],
  [/\bprior to\b/gi, 'before', '“Before” is simpler.'],
  [/\bsubsequent to\b/gi, 'after', '“After” is simpler.'],
  [/\bthe reason why is because\b/gi, 'because', 'Use “because” on its own.'],
  [/\bthe reason is because\b/gi, 'because', 'Use “because” on its own.'],
  [/\bfor the reason that\b/gi, 'because', 'Use “because” on its own.'],
  [/\bin view of the fact that\b/gi, 'because', 'Use “because” on its own.'],
  [/\bowing to the fact that\b/gi, 'because', 'Use “because” on its own.'],
  [/\btake into consideration\b/gi, 'consider', 'Use the verb “consider”.'],
  [/\bmake an effort\b/gi, 'try', '“Try” is shorter and stronger.'],
  [/\bmake use of\b/gi, 'use', '“Use” is shorter and stronger.'],
  [
    /\b(is|are|was|were) able to\b/gi,
    (m) => matchCase(m[0], /^(was|were)$/i.test(m[1]) ? 'could' : 'can'),
    'Use “can” or “could” instead of “be able to”.',
  ],
  [/\bhave a tendency to\b/gi, 'tend to', '“Tend to” is shorter.'],
  [/\bhas a tendency to\b/gi, 'tends to', '“Tends to” is shorter.'],
  [/\bdespite the fact that\b/gi, 'although', 'Use “although” instead of the longer phrase.'],
  [/\bby means of\b/gi, 'by', '“By” is enough.'],
  [/\bin a timely manner\b/gi, 'promptly', '“Promptly” is shorter and clearer.'],
  [/\bas a matter of fact\b/gi, 'in fact', '“In fact” is shorter.'],
  [/\bas a general rule\b/gi, 'usually', '“Usually” is shorter and clearer.'],
  [/\bit has come to my attention that\b/gi, 'I learned that', 'Shorter and more direct.'],
  [/\buntil such time as\b/gi, 'until', '“Until” is enough.'],
  [/\bin the majority of cases\b/gi, 'usually', '“Usually” is shorter and clearer.'],
  [/\bthe majority of\b/gi, 'most', '“Most” is shorter and clearer.'],
  [/\bat all times\b/gi, 'always', '“Always” is shorter.'],
  [/\bin the absence of\b/gi, 'without', '“Without” is shorter and clearer.'],
  [/\bin the vicinity of\b/gi, 'near', '“Near” is shorter and clearer.'],
  [/\bin close proximity to\b/gi, 'near', '“Near” is shorter and clearer.'],
  [/\bwith the exception of\b/gi, 'except', '“Except” is shorter and clearer.'],
  [/\bhas the capacity to\b/gi, 'can', '“Can” is stronger.'],
  [/\b(is|are) in a position to\b/gi, 'can', '“Can” is stronger.'],
  [/\bcome to the conclusion\b/gi, 'conclude', 'Use the verb “conclude”.'],
  [/\bput emphasis on\b/gi, 'emphasize', 'Use the verb “emphasize”.'],
  [/\bprovide assistance to\b/gi, 'help', '“Help” is shorter and clearer.'],
  [/\bit should be noted that\b/gi, 'note that', 'Shorter and more direct.'],
  [/\bit is important to note that\b/gi, 'note that', 'Shorter and more direct.'],
  [/\bmake a determination\b/gi, 'decide', 'Use the verb “decide”.'],
  [/\btake action\b/gi, 'act', 'Use the verb “act”.'],
  [/\bgive consideration to\b/gi, 'consider', 'Use the verb “consider”.'],
]

/* --------------------------------- Clichés --------------------------------- */

export const CLICHE_RULES: Array<[RegExp, string, string]> = [
  [/\bat the end of the day\b/gi, 'ultimately', '“Ultimately” is shorter and less worn.'],
  [/\bthink outside the box\b/gi, 'think creatively', 'Say it plainly.'],
  [/\blow[- ]hanging fruit\b/gi, 'easy wins', 'Say it plainly.'],
  [/\bmove the needle\b/gi, 'make a difference', 'Say it plainly.'],
  [/\bcircle back\b/gi, 'follow up', '“Follow up” is clearer.'],
  [/\btouch base\b/gi, 'talk', '“Talk” or “check in” is clearer.'],
  [/\bdelve into\b/gi, 'explore', '“Explore” or “look into” is clearer.'],
  [/\ba testament to\b/gi, 'proof of', '“Proof of” is clearer.'],
  [/\bin the ever-evolving landscape of\b/gi, 'in', 'Say it plainly.'],
  [/\bever-evolving landscape\b/gi, 'changing field', 'Say it plainly.'],
  [/\bit is worth noting that\b/gi, 'note that', 'Shorter and more direct.'],
  [/\bgame[- ]changer\b/gi, 'breakthrough', 'Use a more specific word.'],
  [/\bparadigm shift\b/gi, 'major change', 'Say it plainly.'],
  [/\breinvent the wheel\b/gi, 'start over', 'Say it plainly.'],
  [/\bhit the ground running\b/gi, 'start strong', 'Say it plainly.'],
  [/\bon the same page\b/gi, 'in agreement', 'Say it plainly.'],
  [/\btake it to the next level\b/gi, 'improve it', 'Say it plainly.'],
  [/\bin the nick of time\b/gi, 'just in time', 'Say it plainly.'],
  [/\bfirst and foremost\b/gi, 'first', 'One word is enough.'],
  [/\beach and every\b/gi, 'every', 'One word is enough.'],
  [/\bin today['’]s fast[- ]paced (world|environment|market|landscape)\b/gi, 'today', 'Say it plainly.'],
  [/\bneedless to say\b/gi, 'of course', 'Say it plainly.'],
  [/\bit goes without saying that\b/gi, 'clearly,', 'Say it plainly.'],
  [/\bthe fact of the matter is that\b/gi, 'in fact,', 'Say it plainly.'],
  [/\bfor all intents and purposes\b/gi, 'in practice', 'Say it plainly.'],
  [/\bwhen all is said and done\b/gi, 'in the end', 'Say it plainly.'],
]

export const CLICHE_MATCHERS: RegExp[] = CLICHE_RULES.map(([pattern]) => new RegExp(pattern.source, pattern.flags))

/* ------------------------------- Word choice ------------------------------- */

export const WORD_CHOICE_RULES: Array<[RegExp, string, IssueCategory, string]> = [
  [/\balot\b/gi, 'a lot', 'Spelling', '“A lot” is two words.'],
  [/\batleast\b/gi, 'at least', 'Spelling', '“At least” is two words.'],
  [/\baswell\b/gi, 'as well', 'Spelling', '“As well” is two words.'],
  [/\bincase\b/gi, 'in case', 'Spelling', '“In case” is two words.'],
  [/\binfact\b/gi, 'in fact', 'Spelling', '“In fact” is two words.'],
  [/\beverytime\b/gi, 'every time', 'Spelling', '“Every time” is two words.'],
  [/\beachother\b/gi, 'each other', 'Spelling', '“Each other” is two words.'],
  [/\bnoone\b/gi, 'no one', 'Spelling', '“No one” is two words.'],
  [/\bcan not\b/gi, 'cannot', 'Grammar', '“Cannot” is one word.'],
  [/\birregardless\b/gi, 'regardless', 'Grammar', '“Irregardless” is not standard; use “regardless”.'],
  [/\bsupposably\b/gi, 'supposedly', 'Spelling', 'The word is “supposedly”.'],
  [/\bexpresso\b/gi, 'espresso', 'Spelling', 'The word is “espresso”.'],
  [/\buntill\b/gi, 'until', 'Spelling', 'The word is “until”.'],
  [/\badress\b/gi, 'address', 'Spelling', 'The word is “address”.'],
  // High-frequency English misspellings that a plain frequency-ordered
  // spellchecker ranks below rarer words or splits into two words.
  [/\bthier(?=\s+(?:are|is|was|were)\b)/gi, 'there', 'Spelling', 'The word is “there”.'],
  [/\bthier\b/gi, 'their', 'Spelling', 'The word is “their”.'],
  [/\bwritting\b/gi, 'writing', 'Spelling', 'The word is “writing”.'],
  [/\busefull\b/gi, 'useful', 'Spelling', 'The word is “useful”.'],
  [/\balocate\b/gi, 'allocate', 'Spelling', 'The word is “allocate”.'],
  [/\bcorelation\b/gi, 'correlation', 'Spelling', 'The word is “correlation”.'],
  [/\bmonthes\b/gi, 'months', 'Spelling', 'The word is “months”.'],
  [/\bmatchs\b/gi, 'matches', 'Spelling', 'The word is “matches”.'],
  [/\bquantative\b/gi, 'quantitative', 'Spelling', 'The word is “quantitative”.'],
  [/\brecieved\b/gi, 'received', 'Spelling', 'The word is “received”.'],
  [/\brecieve\b/gi, 'receive', 'Spelling', 'The word is “receive”.'],
  [/\bseperate\b/gi, 'separate', 'Spelling', 'The word is “separate”.'],
  [/\bdefinately\b/gi, 'definitely', 'Spelling', 'The word is “definitely”.'],
  [/\boccured\b/gi, 'occurred', 'Spelling', 'The word is “occurred”.'],
  [/\bneccessary\b/gi, 'necessary', 'Spelling', 'The word is “necessary”.'],
  [/\baccomodate\b/gi, 'accommodate', 'Spelling', 'The word is “accommodate”.'],
  [/\bbegining\b/gi, 'beginning', 'Spelling', 'The word is “beginning”.'],
  [/\btommorow\b/gi, 'tomorrow', 'Spelling', 'The word is “tomorrow”.'],
  [/\bcalender\b/gi, 'calendar', 'Spelling', 'The word is “calendar”.'],
  [/\bexistance\b/gi, 'existence', 'Spelling', 'The word is “existence”.'],
  [/\bindependant\b/gi, 'independent', 'Spelling', 'The word is “independent”.'],
  [/\brecomend\b/gi, 'recommend', 'Spelling', 'The word is “recommend”.'],
  [/\bsuccesful\b/gi, 'successful', 'Spelling', 'The word is “successful”.'],
  [/\bwierd\b/gi, 'weird', 'Spelling', 'The word is “weird”.'],
  [/\bacheive\b/gi, 'achieve', 'Spelling', 'The word is “achieve”.'],
  [/\barguement\b/gi, 'argument', 'Spelling', 'The word is “argument”.'],
  [/\bbeleive\b/gi, 'believe', 'Spelling', 'The word is “believe”.'],
  [/\bconcious\b/gi, 'conscious', 'Spelling', 'The word is “conscious”.'],
  [/\bembarass\b/gi, 'embarrass', 'Spelling', 'The word is “embarrass”.'],
  [/\benviroment\b/gi, 'environment', 'Spelling', 'The word is “environment”.'],
  [/\bgoverment\b/gi, 'government', 'Spelling', 'The word is “government”.'],
  [/\bknowlege\b/gi, 'knowledge', 'Spelling', 'The word is “knowledge”.'],
  [/\bmaintainance\b/gi, 'maintenance', 'Spelling', 'The word is “maintenance”.'],
  [/\boccassion\b/gi, 'occasion', 'Spelling', 'The word is “occasion”.'],
  [/\bpriviledge\b/gi, 'privilege', 'Spelling', 'The word is “privilege”.'],
  [/\btruely\b/gi, 'truly', 'Spelling', 'The word is “truly”.'],
  [/\brefered\b/gi, 'referred', 'Spelling', 'The word is “referred”.'],
  [/\byour(?=\s+welcome\b(?!\s+(?:email|message|letter|note|packet|kit|guide|page|call|gift|bonus|series|sequence|package|offer|video|webinar|tour|screen|speech|address|committee|party|dinner|drink|mat|basket|card)\b))/gi, "you're", 'Grammar', 'Use “you’re” (you are) in “you’re welcome”.'],
  [/\bper say\b/gi, 'per se', 'Spelling', 'The Latin phrase is “per se”.'],
  [/\bcase and point\b/gi, 'case in point', 'Spelling', 'The phrase is “case in point”.'],
  [/\bfor all intensive purposes\b/gi, 'for all intents and purposes', 'Spelling', 'The phrase is “for all intents and purposes”.'],
  [/\bcould of\b/gi, 'could have', 'Grammar', '“Could have” sounds like “could of”.'],
  [/\bwould of\b/gi, 'would have', 'Grammar', '“Would have” sounds like “would of”.'],
  [/\bshould of\b/gi, 'should have', 'Grammar', '“Should have” sounds like “should of”.'],
  [/\bmust of\b/gi, 'must have', 'Grammar', '“Must have” sounds like “must of”.'],
  [/\bmight of\b/gi, 'might have', 'Grammar', '“Might have” sounds like “might of”.'],
  [/\bnip it in the butt\b/gi, 'nip it in the bud', 'Spelling', 'The phrase is “nip it in the bud”.'],
  [/\bone in the same\b/gi, 'one and the same', 'Spelling', 'The phrase is “one and the same”.'],
  [/\bbaited breath\b/gi, 'bated breath', 'Spelling', 'The phrase is “bated breath”.'],
  [/\bfree reign\b/gi, 'free rein', 'Spelling', 'The phrase is “free rein”.'],
  [/\bhone in on\b/gi, 'home in on', 'Spelling', 'The phrase is “home in on”.'],
  [/\bdeep[- ]seeded\b/gi, 'deep-seated', 'Spelling', 'The phrase is “deep-seated”.'],
  [/\banyways\b/gi, 'anyway', 'Style', '“Anyway” is the standard form.'],
  [/\btry and\b/gi, 'try to', 'Grammar', 'Use “try to” before a verb.'],
]

/* ------------------------------- Typography ------------------------------- */

function checkTypography(out: RawIssue[], text: string) {
  addRule(out, text, /!{2,}/g, '!', 'Style', 'One exclamation mark is enough.')
  addRule(out, text, /\?{2,}/g, '?', 'Style', 'One question mark is enough.')
  addRule(out, text, /\.{3,}/g, '…', 'Style', 'Use the ellipsis character (…) or a single period.')
  addRule(out, text, /([\p{L}]),([\p{L}])/gu, (m) => `${m[1]}, ${m[2]}`, 'Style', 'Add a space after the comma.')
  addRule(out, text, /([\p{L}]);([\p{L}])/gu, (m) => `${m[1]}; ${m[2]}`, 'Style', 'Add a space after the semicolon.')
}

/**
 * Deterministic advanced style rules. English gets wordy phrases, clichés and
 * word-choice fixes; every language gets punctuation polish.
 */
export function checkAdvancedStyleRules(text: string, language: string): RawIssue[] {
  const out: RawIssue[] = []
  const english = language === 'en' || language === 'en-GB'
  if (english) {
    for (const [pattern, replacement, note] of WORDY_RULES) {
      addRule(out, text, pattern, replacement, 'Clarity', note)
    }
    for (const [pattern, replacement, note] of CLICHE_RULES) {
      addRule(out, text, pattern, replacement, 'Style', note)
    }
    for (const [pattern, replacement, category, note] of WORD_CHOICE_RULES) {
      addRule(out, text, pattern, replacement, category, note)
    }
  }
  checkTypography(out, text)
  return out
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function termPattern(term: string): string {
  const escaped = escapeRegExp(term)
  const first = term[0] ?? ''
  const last = term[term.length - 1] ?? ''
  const prefix = /[\p{L}\p{N}]/u.test(first) ? '(?<![\\p{L}\\p{N}])' : ''
  const suffix = /[\p{L}\p{N}]/u.test(last) ? '(?![\\p{L}\\p{N}])' : ''
  return `${prefix}${escaped}${suffix}`
}

/** Apply the user's own preferred-term style guide (for example “e-mail” → “email”). */
export function checkStyleGuide(text: string, rules: StyleRule[] | undefined): RawIssue[] {
  const out: RawIssue[] = []
  if (!rules || rules.length === 0) return out
  for (const rule of rules) {
    const from = (rule.from ?? '').trim()
    const to = (rule.to ?? '').trim()
    if (!from || !to || from.length > 80 || to.length > 80) continue
    if (from.toLowerCase() === to.toLowerCase()) continue
    let re: RegExp
    try {
      re = new RegExp(termPattern(from), 'giu')
    } catch {
      continue
    }
    for (const match of text.matchAll(re)) {
      if (match.index === undefined) continue
      if (match[0] === to) continue
      out.push({
        start: match.index,
        end: match.index + match[0].length,
        original: match[0],
        replacement: matchCase(match[0], to),
        category: 'Style',
        note: rule.note?.trim() ? `Style guide: ${rule.note.trim()}` : `Style guide: use “${to}” instead of “${from}”.`,
      })
    }
  }
  return out
}

export function countCliches(text: string): number {
  let count = 0
  for (const re of CLICHE_MATCHERS) {
    const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`
    const matches = text.match(new RegExp(re.source, flags))
    count += matches?.length ?? 0
  }
  return count
}
