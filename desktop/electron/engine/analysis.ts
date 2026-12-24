// Offline writing analysis: counts, readability, tone, style advice and an
// AI-style estimate. Runs on every check and is shown in the app.

import type {
  ToneKey,
  ToneScores,
  WritingAdvisory,
  WritingAnalysis,
  WritingGoal,
  WritingStats,
} from '../../shared/types'
import { detectAiStyle } from './ai-style'
import { countCliches } from './style-rules'
import {
  clamp,
  countSyllables,
  countWords,
  splitParagraphs,
  splitSentences,
  wordTokens,
} from './text-utils'

export const TONE_LABELS: Record<ToneKey, string> = {
  neutral: 'Neutral',
  confident: 'Confident',
  friendly: 'Friendly',
  formal: 'Formal',
  casual: 'Casual',
  diplomatic: 'Diplomatic',
  empathetic: 'Empathetic',
  direct: 'Direct',
  optimistic: 'Optimistic',
}

export interface AnalyzeOptions {
  longSentenceWords?: number
  goal?: WritingGoal
}

const PASSIVE_RE =
  /\b(am|is|are|was|were|be|been|being|get|got|gets)\s+(?:not\s+|never\s+)?(?:\w+ly\s+)?(\w+ed|written|spoken|taken|given|made|done|seen|known|shown|sent|built|held|found|kept|left|told|sold|paid|said|brought|thought|caught|taught|chosen|driven|eaten|fallen|forgotten|frozen|hidden|broken|drawn|grown|thrown|worn|torn|born|gone|risen|shaken|stolen|woken)\b/gi

const NON_ADVERBS = new Set([
  'only',
  'family',
  'apply',
  'reply',
  'supply',
  'rely',
  'early',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'likely',
  'friendly',
  'lovely',
  'lonely',
  'costly',
  'ugly',
  'silly',
  'holy',
  'jelly',
  'belly',
  'ally',
  'bully',
  'italy',
  'july',
  'assembly',
  'anomaly',
  'monopoly',
  'melancholy',
])

const TONE_WORDS: Record<Exclude<ToneKey, 'neutral'>, RegExp> = {
  formal:
    /\b(therefore|however|furthermore|moreover|regarding|pursuant|hereby|accordingly|endeavor|commence|utilize|consequently|nevertheless|shall|herein|aforementioned|subsequently|in accordance|kindly|respectfully)\b/gi,
  casual:
    /\b(hey|hi|gonna|wanna|kinda|sorta|awesome|cool|stuff|guys|super|lol|haha|thanks|cheers|yep|nope|ok|okay|gotta)\b/gi,
  confident:
    /\b(will|definitely|certainly|clearly|absolutely|always|never|must|confident|ready|sure|decide|commit|guarantee|proven|strong|lead|deliver)\b/gi,
  friendly:
    /\b(happy|glad|thanks|thank you|appreciate|welcome|great|wonderful|lovely|hope|enjoy|excited|looking forward|please|help|together)\b/gi,
  diplomatic:
    /\b(perhaps|maybe|might|could|would|may|suggest|consider|respectfully|appreciate|understand|please|kindly|possibly|if possible)\b/gi,
  empathetic:
    /\b(understand|sorry|apologize|apologise|care|feel|felt|hear you|support|compassion|patience|difficult|challenging|hard|wish|hope you)\b/gi,
  direct:
    /\b(need|must|do|send|review|check|confirm|decide|today|now|deadline|required|action|first|next|immediately)\b/gi,
  optimistic:
    /\b(future|opportunity|exciting|success|achieve|grow|improve|improvement|best|great|possible|hope|forward|potential|win|bright|progress|innovative|promising)\b/gi,
}

const CONTRACTION_RE = /\b[\p{L}]+['’](?:t|s|re|ve|ll|d|m)\b/giu
const HEDGE_RE = /\b(maybe|perhaps|might|could|possibly|sort of|kind of|i think|i guess|probably|just|somewhat|a bit)\b/gi
const WE_RE = /\b(we|our|us|together|team)\b/gi
const YOU_RE = /\b(you|your|yours)\b/gi
const FIRST_PERSON_RE = /\b(i|me|my|mine)\b/gi

function countMatches(text: string, re: RegExp): number {
  const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`
  return text.match(new RegExp(re.source, flags))?.length ?? 0
}

function round(value: number, places = 2): number {
  const factor = 10 ** places
  return Math.round(value * factor) / factor
}

function per100(count: number, words: number, cap: number): number {
  if (words <= 0) return 0
  return Math.min(1, (count / words) * 100 / cap)
}

function emptyScores(): ToneScores {
  return { confident: 0, friendly: 0, formal: 0, casual: 0, diplomatic: 0, empathetic: 0, direct: 0, optimistic: 0 }
}

function analyzeTone(text: string, words: number): WritingAnalysis['tone'] {
  const scores = emptyScores()
  if (words < 3) {
    return { key: 'neutral', label: TONE_LABELS.neutral, confidence: 0, scores }
  }
  const lower = text
  const sentences = splitSentences(text)
  const sentenceCount = Math.max(1, sentences.length)
  const avgSentence = words / sentenceCount
  const contractions = countMatches(lower, CONTRACTION_RE)
  const exclamations = (lower.match(/!/g) ?? []).length
  const questions = (lower.match(/\?/g) ?? []).length
  const emojis = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(lower)
  const hedges = countMatches(lower, HEDGE_RE)
  const we = countMatches(lower, WE_RE)
  const you = countMatches(lower, YOU_RE)
  const firstPerson = countMatches(lower, FIRST_PERSON_RE)

  scores.formal = clamp(
    0.75 * per100(countMatches(lower, TONE_WORDS.formal), words, 3) +
      (contractions === 0 && words >= 20 ? 0.18 : 0) +
      (avgSentence >= 18 && words >= 25 ? 0.12 : 0) +
      (exclamations === 0 && !emojis ? 0.06 : 0),
    0,
    1,
  )
  scores.casual = clamp(
    0.55 * per100(countMatches(lower, TONE_WORDS.casual), words, 2.5) +
      Math.min(0.25, (contractions / Math.max(8, words)) * 14) +
      (exclamations > 0 ? 0.12 : 0) +
      (emojis ? 0.15 : 0) +
      (avgSentence < 12 && words >= 15 ? 0.15 : 0),
    0,
    1,
  )
  scores.confident = clamp(
    0.6 * per100(countMatches(lower, TONE_WORDS.confident), words, 3) +
      (words >= 15 && hedges === 0 ? 0.2 : 0) -
      Math.min(0.25, hedges * 0.08) +
      (questions === 0 && words >= 15 ? 0.08 : 0) +
      (exclamations > 0 ? 0.05 : 0),
    0,
    1,
  )
  scores.friendly = clamp(
    0.55 * per100(countMatches(lower, TONE_WORDS.friendly), words, 2.5) +
      Math.min(0.2, ((we + you) / Math.max(10, words)) * 6) +
      (exclamations > 0 ? 0.1 : 0) +
      (emojis ? 0.15 : 0),
    0,
    1,
  )
  scores.diplomatic = clamp(
    0.55 * per100(countMatches(lower, TONE_WORDS.diplomatic), words, 3) +
      Math.min(0.2, hedges * 0.05) +
      per100(countMatches(lower, TONE_WORDS.friendly), words, 4) * 0.25 +
      (questions > 0 ? 0.08 : 0),
    0,
    1,
  )
  scores.empathetic = clamp(
    0.75 * per100(countMatches(lower, TONE_WORDS.empathetic), words, 2.5) +
      Math.min(0.15, (you / Math.max(12, words)) * 5) +
      (firstPerson > 0 && contractions > 0 ? 0.05 : 0),
    0,
    1,
  )
  scores.direct = clamp(
    0.5 * per100(countMatches(lower, TONE_WORDS.direct), words, 3) +
      Math.min(0.2, (you / Math.max(10, words)) * 7) -
      Math.min(0.2, hedges * 0.07) +
      (avgSentence <= 15 && words >= 15 ? 0.15 : 0) +
      (contractions <= 1 ? 0.05 : 0),
    0,
    1,
  )
  scores.optimistic = clamp(
    0.7 * per100(countMatches(lower, TONE_WORDS.optimistic), words, 2.5) +
      (exclamations > 0 ? 0.08 : 0) +
      (emojis ? 0.08 : 0),
    0,
    1,
  )

  for (const key of Object.keys(scores) as Array<keyof ToneScores>) {
    scores[key] = round(scores[key])
  }

  let bestKey: Exclude<ToneKey, 'neutral'> = 'formal'
  let bestScore = 0
  for (const key of Object.keys(scores) as Array<keyof ToneScores>) {
    if (scores[key] > bestScore) {
      bestScore = scores[key]
      bestKey = key
    }
  }
  if (bestScore < 0.28) {
    return {
      key: 'neutral',
      label: TONE_LABELS.neutral,
      confidence: round(clamp(0.55 - bestScore, 0.2, 0.55)),
      scores,
    }
  }
  return { key: bestKey, label: TONE_LABELS[bestKey], confidence: round(clamp(bestScore, 0, 1)), scores }
}

function readabilityFor(
  text: string,
  words: number,
  sentences: number,
  languageCode: string,
): WritingAnalysis['readability'] {
  if (words === 0 || sentences === 0) return { ease: null, grade: null, label: '—' }
  const asl = words / sentences
  const english = languageCode === 'en' || languageCode === 'en-GB'
  if (!english) {
    const label = asl <= 12 ? 'Short sentences' : asl <= 20 ? 'Clear sentences' : asl <= 28 ? 'Long sentences' : 'Very long sentences'
    return { ease: null, grade: null, label }
  }
  const tokens = wordTokens(text).filter((token) => /[a-z]/i.test(token.text))
  const syllables = tokens.reduce((sum, token) => sum + Math.max(1, countSyllables(token.text)), 0)
  const asw = tokens.length > 0 ? syllables / tokens.length : 1
  const easeRaw = 206.835 - 1.015 * asl - 84.6 * asw
  const ease = Math.round(clamp(easeRaw, 0, 100))
  const gradeRaw = 0.39 * asl + 11.8 * asw - 15.59
  const grade = round(clamp(gradeRaw, 0, 20), 1)
  const label =
    ease >= 90
      ? 'Very easy'
      : ease >= 80
        ? 'Easy'
        : ease >= 70
          ? 'Fairly easy'
          : ease >= 60
            ? 'Plain English'
            : ease >= 50
              ? 'Fairly hard'
              : ease >= 30
                ? 'Difficult'
                : 'Very difficult'
  return { ease, grade, label }
}

export function analyzeWriting(text: string, languageCode = 'en', options: AnalyzeOptions = {}): WritingAnalysis {
  const trimmed = text.trim()
  const words = countWords(trimmed)
  const aiStyle = detectAiStyle(trimmed)
  if (!trimmed) {
    return {
      stats: {
        words: 0,
        characters: 0,
        charactersNoSpaces: 0,
        sentences: 0,
        paragraphs: 0,
        readingSeconds: 0,
        speakingSeconds: 0,
        avgSentenceWords: 0,
        longSentences: 0,
        veryLongSentences: 0,
        passiveVoice: 0,
        adverbs: 0,
        cliches: 0,
        uniqueWords: 0,
        lexicalDiversity: 0,
      },
      readability: { ease: null, grade: null, label: '—' },
      tone: { key: 'neutral', label: TONE_LABELS.neutral, confidence: 0, scores: emptyScores() },
      advisories: [],
      aiStyle,
    }
  }

  const goal: WritingGoal = options.goal ?? 'general'
  const longThreshold = clamp(Math.round(options.longSentenceWords ?? 25), 12, 50)
  const sentences = splitSentences(text)
  const sentenceCount = sentences.length
  const paragraphs = Math.max(1, splitParagraphs(text).length)
  const avgSentenceWords = sentenceCount > 0 ? round(words / sentenceCount, 1) : 0
  const longSentences = sentences.filter((sentence) => sentence.words > longThreshold).length
  const veryLongSentences = sentences.filter((sentence) => sentence.words > longThreshold + 10).length
  let passiveVoice = 0
  for (const sentence of sentences) {
    if (PASSIVE_RE.test(sentence.text)) passiveVoice += 1
    PASSIVE_RE.lastIndex = 0
  }
  const tokens = wordTokens(trimmed)
  const adverbs = tokens.filter((token) => token.lower.length > 3 && token.lower.endsWith('ly') && !NON_ADVERBS.has(token.lower)).length
  const cliches = countCliches(trimmed)
  const uniqueWords = new Set(tokens.map((token) => token.lower)).size
  const lexicalDiversity = words >= 20 ? round(uniqueWords / words, 2) : 0

  const stats: WritingStats = {
    words,
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, '').length,
    sentences: sentenceCount,
    paragraphs,
    readingSeconds: Math.round((words / 238) * 60),
    speakingSeconds: Math.round((words / 140) * 60),
    avgSentenceWords,
    longSentences,
    veryLongSentences,
    passiveVoice,
    adverbs,
    cliches,
    uniqueWords,
    lexicalDiversity,
  }

  const readability = readabilityFor(text, words, sentenceCount, languageCode)
  const tone = analyzeTone(text, words)
  const advisories: WritingAdvisory[] = []
  const relaxed = goal === 'casual' || goal === 'creative'
  const contractions = countMatches(text, CONTRACTION_RE)
  const firstPerson = countMatches(text, FIRST_PERSON_RE)

  if (goal === 'academic' && contractions > 0) {
    advisories.push({
      key: 'contractions',
      label: 'Contractions',
      detail: `${contractions} contraction${contractions === 1 ? '' : 's'}. Academic writing usually avoids them.`,
      count: contractions,
      level: 'warn',
    })
  }
  if (goal === 'academic' && firstPerson > 0) {
    advisories.push({
      key: 'first-person',
      label: 'First person',
      detail: `${firstPerson} first-person word${firstPerson === 1 ? '' : 's'}. Check whether your course allows “I” and “we”.`,
      count: firstPerson,
      level: 'info',
    })
  }
  if (!relaxed && passiveVoice > 0) {
    advisories.push({
      key: 'passive',
      label: 'Passive voice',
      detail: `${passiveVoice} sentence${passiveVoice === 1 ? '' : 's'} may use passive voice. Active voice is often clearer.`,
      count: passiveVoice,
      level: goal === 'academic' || passiveVoice >= 3 ? 'warn' : 'info',
    })
  }
  if (!relaxed && longSentences > 0) {
    advisories.push({
      key: 'long-sentences',
      label: 'Long sentences',
      detail: `${longSentences} sentence${longSentences === 1 ? '' : 's'} over ${longThreshold} words. Shorten or split them.`,
      count: longSentences,
      level: veryLongSentences > 0 ? 'warn' : 'info',
    })
  }
  if (cliches > 0) {
    advisories.push({
      key: 'cliches',
      label: 'Clichés and filler',
      detail: `${cliches} worn phrase${cliches === 1 ? '' : 's'} found. Say it in your own words.`,
      count: cliches,
      level: 'info',
    })
  }
  if (!relaxed && words >= 40 && adverbs >= Math.max(3, Math.round(words * 0.04))) {
    advisories.push({
      key: 'adverbs',
      label: 'Many adverbs',
      detail: `${adverbs} -ly adverbs. Strong verbs often read better.`,
      count: adverbs,
      level: 'info',
    })
  }
  if (!relaxed && readability.ease !== null) {
    if (readability.ease < 50 && words >= 30) {
      advisories.push({
        key: 'readability',
        label: 'Hard to read',
        detail: `Readability score ${readability.ease} (${readability.label}). Shorter sentences help more readers.`,
        count: readability.ease,
        level: 'info',
      })
    } else if (readability.ease >= 60 && words >= 30) {
      advisories.push({
        key: 'readability',
        label: 'Easy to read',
        detail: `Readability score ${readability.ease} (${readability.label}).`,
        count: readability.ease,
        level: 'good',
      })
    }
  }
  if (!relaxed && sentenceCount >= 5) {
    const lengths = sentences.map((sentence) => sentence.words)
    const mean = lengths.reduce((sum, value) => sum + value, 0) / lengths.length
    const variance = lengths.reduce((sum, value) => sum + (value - mean) ** 2, 0) / lengths.length
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 0
    if (cv < 0.3) {
      advisories.push({
        key: 'rhythm',
        label: 'Even sentence lengths',
        detail: 'Sentences are almost the same length. Mix short and long sentences for better rhythm.',
        count: sentenceCount,
        level: 'info',
      })
    }
  }
  if (advisories.length === 0 && words >= 10) {
    advisories.push({
      key: 'clean',
      label: 'Clear and direct',
      detail: 'No notable style problems found for this goal.',
      count: 0,
      level: 'good',
    })
  }

  return { stats, readability, tone, advisories, aiStyle }
}
