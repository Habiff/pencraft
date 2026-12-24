// Local estimate of AI-style writing. This is a transparent heuristic based on
// sentence rhythm, stock phrases and punctuation habits. It is not a trained
// classifier and it never sends text anywhere.

import type { AiStyleResult, AiStyleSignal } from '../../shared/types'
import { clamp, mean, splitParagraphs, splitSentences, stdDev } from './text-utils'

const CAVEAT =
  'A local style estimate from sentence rhythm, common AI phrases and punctuation habits. It is not proof and can be wrong, especially for formal or non-native writing.'

const AI_PHRASE_RE =
  /\b(delv(e|es|ing|ed)|tapestry|testament to|ever-evolving|fast-paced world|in today['’]s|it['’]s important to note|it is important to note|navigat(e|ing) the|landscape of|moreover|furthermore|in conclusion|to summarize|ultimately,|that said,|not only [^.!?\n]{1,40} but also|plays? a (crucial|pivotal|vital|key) role|foster(ing|s)?|leverag(e|es|ing|ed)|seamless(ly)?|robust|comprehensive|multifaceted|holistic|synerg(y|ies)|transformative|cutting-edge|game[- ]chang(er|ing)|unlock(ing)? the|elevat(e|es|ing) (the|your)|embark|realm of|intricate|meticulous(ly)?|paramount|pivotal|myriad of|nuanced|underscor(e|es|ing|ed)|spearhead(ing)?|bolster(ing)?|harness(ing|es)?|dive into|delve into|additionally,|consequently,|nevertheless,|in summary,|overall,|it is worth noting|worth noting that|can be seen as|serves as a|stands as a|boasts|nestled|bustling|breathtaking|vibrant|profound|commendable|unwavering|relentless|empower(ing|s)?|streamlin(e|es|ing)|robustness)\b/gi

const TRANSITION_RE = /\b(however|therefore|moreover|furthermore|additionally|consequently|nevertheless|nonetheless|meanwhile|ultimately|overall|in conclusion|in summary|thus|hence)\b/gi
const CONTRACTION_RE = /\b[\p{L}]+['’](?:t|s|re|ve|ll|d|m)\b/giu
const FIRST_PERSON_RE = /\b(i|me|my|mine|we|us|our)\b/gi
const HEDGE_RE = /\b(may|might|can|could|often|typically|generally|frequently|various|numerous|several|many|some|usually)\b/gi

function matches(text: string, re: RegExp): RegExpMatchArray[] {
  const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`
  return [...text.matchAll(new RegExp(re.source, flags))]
}

function per100(count: number, words: number): number {
  return words > 0 ? (count / words) * 100 : 0
}

export function detectAiStyle(text: string): AiStyleResult {
  const trimmed = text.trim()
  const sentences = splitSentences(trimmed)
  const lengths = sentences.map((sentence) => sentence.words).filter((value) => value > 0)
  const words = lengths.reduce((sum, value) => sum + value, 0)

  if (words < 25 || lengths.length < 2) {
    return { score: 0, label: 'Too short to estimate', signals: [], caveat: CAVEAT }
  }

  const avg = mean(lengths)
  const variation = avg > 0 ? stdDev(lengths) / avg : 0

  const phrases = matches(trimmed, AI_PHRASE_RE).map((match) => match[0].toLowerCase())
  const phraseHits = phrases.length
  const transitions = matches(trimmed, TRANSITION_RE).length
  const emDashes = (trimmed.match(/—|--/g) ?? []).length
  const contractions = matches(trimmed, CONTRACTION_RE).length
  const firstPerson = matches(trimmed, FIRST_PERSON_RE).length
  const hedges = matches(trimmed, HEDGE_RE).length
  const paragraphs = splitParagraphs(trimmed)
  const paragraphLengths = paragraphs.map((block) => block.split(/\s+/).filter(Boolean).length)

  let score = 0.34
  const signals: AiStyleSignal[] = []

  const tellDensity = per100(phraseHits, words)
  if (phraseHits > 0) {
    const impact = Math.min(0.38, tellDensity * 0.14)
    score += impact
    const samples = [...new Set(phrases)].slice(0, 4).join(', ')
    signals.push({
      label: 'Common AI-style phrases',
      detail: `${phraseHits} hit${phraseHits === 1 ? '' : 's'} (${samples}).`,
      impact,
    })
  }

  const transitionDensity = per100(transitions, words)
  if (transitions > 0 && transitionDensity > 1.1) {
    const impact = Math.min(0.14, (transitionDensity - 1.1) * 0.06)
    score += impact
    signals.push({
      label: 'Many linking words',
      detail: `${transitions} formal transitions such as “however” or “moreover”.`,
      impact,
    })
  }

  const dashDensity = per100(emDashes, words)
  if (dashDensity > 0.8) {
    const impact = Math.min(0.1, (dashDensity - 0.8) * 0.045)
    score += impact
    signals.push({ label: 'Frequent dashes', detail: `${emDashes} em dashes in ${words} words.`, impact })
  }

  if (words >= 60) {
    const contractionDensity = per100(contractions, words)
    if (contractionDensity < 0.8) {
      const impact = 0.08
      score += impact
      signals.push({ label: 'Very few contractions', detail: 'Natural writing often uses forms like “don’t” and “it’s”.', impact })
    } else if (contractionDensity > 3) {
      const impact = -0.12
      score += impact
      signals.push({ label: 'Natural contractions', detail: `${contractions} contractions give the text a spoken feel.`, impact })
    }
  }

  if (words >= 60) {
    const personDensity = per100(firstPerson, words)
    if (personDensity < 0.6) {
      score += 0.05
      signals.push({ label: 'Impersonal voice', detail: 'Almost no first-person words (I, we, our).', impact: 0.05 })
    } else if (personDensity > 3.5) {
      score -= 0.06
      signals.push({ label: 'Personal voice', detail: 'Uses first-person words and a clear speaker.', impact: -0.06 })
    }
  }

  if (variation < 0.28) {
    score += 0.16
    signals.push({
      label: 'Even sentence rhythm',
      detail: `Sentence length varies little (average ${avg.toFixed(1)} words).`,
      impact: 0.16,
    })
  } else if (variation > 0.7) {
    score -= 0.2
    signals.push({ label: 'Varied sentence rhythm', detail: 'Short and long sentences mix like natural speech.', impact: -0.2 })
  } else if (variation > 0.5) {
    score -= 0.1
    signals.push({ label: 'Varied sentence rhythm', detail: 'Sentence lengths change often.', impact: -0.1 })
  }

  const clustered = lengths.length >= 5 && lengths.every((value) => value >= 11 && value <= 26) && variation < 0.38
  if (clustered) {
    score += 0.07
    signals.push({ label: 'Uniform sentence sizes', detail: 'Every sentence is about the same medium length.', impact: 0.07 })
  }

  if (paragraphLengths.length >= 3) {
    const pAvg = mean(paragraphLengths)
    const pCv = pAvg > 0 ? stdDev(paragraphLengths) / pAvg : 0
    if (pCv < 0.22) {
      score += 0.06
      signals.push({ label: 'Uniform paragraphs', detail: 'Paragraphs are almost identical in size.', impact: 0.06 })
    }
  }

  const hedgeDensity = per100(hedges, words)
  if (hedgeDensity > 7.5) {
    score += 0.06
    signals.push({ label: 'Careful hedging', detail: 'Many qualifiers such as “may”, “often” or “typically”.', impact: 0.06 })
  }

  score = clamp(score, 0.02, 0.98)
  const rounded = Math.round(score * 100)
  const label = rounded >= 68 ? 'Likely AI-generated' : rounded >= 45 ? 'Mixed signals — could be AI-assisted or edited' : 'Likely human-written'
  const ordered = signals.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact)).slice(0, 5).map((signal) => ({
    ...signal,
    impact: Math.round(signal.impact * 100) / 100,
  }))
  return { score: rounded, label, signals: ordered, caveat: CAVEAT }
}
