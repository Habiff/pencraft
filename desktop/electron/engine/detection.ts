// On-device language detection. It combines Unicode script detection with
// high-frequency function words, so it needs no network and no model.

import { CATALOG_BY_ID, EXTRA_LANGUAGE_NAMES, languageName } from './catalog'
import { STOPWORDS_1 } from './detection-data1'
import { STOPWORDS_2 } from './detection-data2'

export interface Detection {
  code: string
  name: string
  score: number
  confidence: 'high' | 'medium' | 'low'
  script: 'latin' | 'other' | 'none'
}

const SETS = new Map<string, Set<string>>()
for (const source of [STOPWORDS_1, STOPWORDS_2]) {
  for (const [code, list] of Object.entries(source)) {
    SETS.set(code === 'pt_PT' ? 'pt-PT' : code, new Set(list.map((word) => word.toLowerCase())))
  }
}
SETS.set('en-GB', SETS.get('en') ?? new Set())

const LATIN_LANGS = [...SETS.keys()].filter((code) => code !== 'en-GB')

const HINTS: Record<string, RegExp> = {
  es: /[ñ¿¡]/g,
  fr: /[œëÿ]/g,
  de: /[ß]/g,
  pt: /[ãõ]/g,
  'pt-PT': /[ãõ]/g,
  pl: /[łśźżń]/g,
  cs: /[řěů]/g,
  sk: /[ľĺŕ]/g,
  hu: /[őű]/g,
  ro: /[ășț]/g,
  tr: /[ğış]/g,
  vi: /[ơưđạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/g,
  da: /[æø]/g,
  nb: /[æø]/g,
  sv: /[å]/g,
  is: /[þð]/g,
  et: /[õ]/g,
  lv: /[āēīūķļņ]/g,
  lt: /[ėįų]/g,
  hr: /[ćđ]/g,
  cy: /[ŵŷ]/g,
  ca: /l·l/g,
  eu: /[ñ]/g,
  ga: /[ḃċḋḟġṁṗṡṫ]/g,
}

const BRITISH = /\b(colour|colours|favourite|honour|behaviour|organise|realise|recognise|apologise|centre|theatre|metre|litre|programme|defence|licence|travelling|cancelled|grey|whilst|cheque)\b/i
const PT_EUROPEAN = /\b(estás a|está a|estou a|telemóvel|comboio|autocarro|pequeno-almoço|frigorífico|casa de banho|rapaz|miúdo|giro|fixe|pá|momento|equipa|objectivo|acção|facto)\b/i

function countMatches(text: string, re: RegExp): number {
  return text.match(re)?.length ?? 0
}

function tokenWeight(token: string): number {
  if (token.length <= 1) return 0.15
  if (token.length === 2) return 0.4
  return 1
}

function scoreLanguage(tokens: string[], code: string): number {
  const set = SETS.get(code)
  if (!set) return 0
  let score = 0
  for (const token of tokens) {
    if (set.has(token)) score += tokenWeight(token)
  }
  return score
}

function result(code: string, score: number, confidence: Detection['confidence'], script: Detection['script']): Detection {
  return { code, name: languageName(code), score, confidence, script }
}

function scriptLanguage(text: string): Detection | null {
  const counts: Array<[string, number]> = [
    ['latin', countMatches(text, /\p{Script=Latin}/gu)],
    ['cyrillic', countMatches(text, /\p{Script=Cyrillic}/gu)],
    ['greek', countMatches(text, /\p{Script=Greek}/gu)],
    ['hebrew', countMatches(text, /\p{Script=Hebrew}/gu)],
    ['arabic', countMatches(text, /\p{Script=Arabic}/gu)],
    ['devanagari', countMatches(text, /\p{Script=Devanagari}/gu)],
    ['bengali', countMatches(text, /\p{Script=Bengali}/gu)],
    ['tamil', countMatches(text, /\p{Script=Tamil}/gu)],
    ['telugu', countMatches(text, /\p{Script=Telugu}/gu)],
    ['thai', countMatches(text, /\p{Script=Thai}/gu)],
    ['hangul', countMatches(text, /\p{Script=Hangul}/gu)],
    ['kana', countMatches(text, /[\p{Script=Hiragana}\p{Script=Katakana}]/gu)],
    ['han', countMatches(text, /\p{Script=Han}/gu)],
  ]
  const latin = counts[0][1]
  const others = counts.slice(1)
  const top = others.reduce((best, item) => (item[1] > best[1] ? item : best), ['', 0] as [string, number])
  if (top[1] < 2 || latin > top[1] * 2) return null

  const scripts = Object.fromEntries(counts) as Record<string, number>
  if ((scripts.kana ?? 0) > 0) return result('ja', 3, 'high', 'other')
  if ((scripts.hangul ?? 0) > 0) return result('ko', 3, 'high', 'other')
  if ((scripts.han ?? 0) > 0) return result('zh', 3, 'high', 'other')
  if ((scripts.greek ?? 0) > 0) return result('el', 3, 'high', 'other')
  if ((scripts.hebrew ?? 0) > 0) return result('he', 3, 'high', 'other')
  if ((scripts.bengali ?? 0) > 0) return result('bn', 3, 'high', 'other')
  if ((scripts.tamil ?? 0) > 0) return result('ta', 3, 'high', 'other')
  if ((scripts.telugu ?? 0) > 0) return result('te', 3, 'high', 'other')
  if ((scripts.thai ?? 0) > 0) return result('th', 3, 'high', 'other')
  if ((scripts.devanagari ?? 0) > 0) return result('hi', 3, 'high', 'other')

  if ((scripts.arabic ?? 0) > 0) {
    const persian = /[پچژگک‌]/.test(text)
    const tokens = text.toLowerCase().match(/\p{L}+/gu) ?? []
    const faScore = scoreLanguage(tokens, 'fa')
    return persian || faScore >= 1.4 ? result('fa', 3, 'high', 'other') : result('ar', 3, 'high', 'other')
  }

  if ((scripts.cyrillic ?? 0) > 0) {
    if (/[іїєґ]/i.test(text)) return result('uk', 3, 'high', 'other')
    if (/[ђћљњџ]/i.test(text)) return result('sr', 3, 'high', 'other')
    const tokens = text.toLowerCase().match(/\p{L}+/gu) ?? []
    const bgScore = scoreLanguage(tokens, 'bg')
    const ruScore = scoreLanguage(tokens, 'ru')
    const ukScore = scoreLanguage(tokens, 'uk')
    if (ukScore > ruScore + 0.5) return result('uk', 2.5, 'medium', 'other')
    if (bgScore > ruScore + 0.5 && !/[ыэё]/i.test(text)) return result('bg', 2.5, 'medium', 'other')
    return result('ru', 2.5, 'medium', 'other')
  }

  return null
}

export function detectLanguage(text: string, enabled: string[] = []): Detection {
  const trimmed = text.trim()
  if (!trimmed) return result('en', 0, 'low', 'none')

  const scripted = scriptLanguage(trimmed)
  if (scripted) return scripted

  const lower = trimmed.toLowerCase()
  const tokens = lower.match(/\p{L}+(?:['’]\p{L}+)*/gu) ?? []
  if (tokens.length === 0) return result('en', 0, 'low', 'none')

  const scores = new Map<string, number>()
  for (const code of LATIN_LANGS) {
    let score = scoreLanguage(tokens, code)
    const hintRe = HINTS[code]
    if (hintRe) {
      hintRe.lastIndex = 0
      score += Math.min(1.5, (lower.match(hintRe)?.length ?? 0) * 0.3)
    }
    scores.set(code, score)
  }
  scores.set('en-GB', scores.get('en') ?? 0)

  const englishScore = scores.get('en') ?? 0
  let best = { code: 'en', score: englishScore }
  for (const code of LATIN_LANGS) {
    if (code === 'en') continue
    const score = scores.get(code) ?? 0
    if (score > best.score) best = { code, score }
  }

  // Portuguese variants share most function words. Prefer Brazil unless the
  // text clearly uses European Portuguese.
  if (best.code === 'pt-PT' || best.code === 'pt') {
    const ptScore = scores.get('pt') ?? 0
    const ptPtScore = scores.get('pt-PT') ?? 0
    if (Math.abs(ptScore - ptPtScore) < 1.2) {
      if (PT_EUROPEAN.test(trimmed) || (enabled.includes('pt-PT') && !enabled.includes('pt'))) best.code = 'pt-PT'
      else best.code = 'pt'
    }
  }

  const confidentOther = best.code !== 'en' && best.score >= 1.4 && best.score > englishScore * 1.1 + 0.5
  const weakOther = best.code !== 'en' && englishScore === 0 && best.score >= 0.8

  if (confidentOther || weakOther) {
    const margin = best.score - englishScore
    const confidence: Detection['confidence'] = best.score >= 2.5 && margin >= 1 ? 'high' : best.score >= 1.2 ? 'medium' : 'low'
    return result(best.code, best.score, confidence, 'latin')
  }

  if (englishScore > 0 || best.code === 'en') {
    let code = 'en'
    if (BRITISH.test(trimmed) || (enabled.includes('en-GB') && !enabled.includes('en'))) code = 'en-GB'
    const confidence: Detection['confidence'] = englishScore >= 2 ? 'high' : englishScore >= 0.8 ? 'medium' : 'low'
    return result(code, englishScore, confidence, 'latin')
  }

  // Unknown Latin text. Fall back to English so typos still get checked.
  return result('en', 0, 'low', 'latin')
}
