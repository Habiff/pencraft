// Writing tools that use the connected AI engine: rewrites, drafts, summaries,
// replies, translation, reader reactions, grading and free-form chat. Each tool
// builds a focused prompt from the action, the user's voice profile and style
// guide, then calls the shared chat completion client.

import type { AdaptiveSettings, StyleRule, VoiceProfile, WritingGoal } from '../../shared/types'
import { WRITING_ACTION_MAP, type WritingActionKey } from '../../shared/writing'
import { learnedPreferences } from './adaptive'
import { chatCompletion, type ChatTurn, type LlmEndpoint } from './llm'

export const MAX_WRITING_CHARS = 8000
export const MAX_CHAT_CONTEXT_CHARS = 6000
/** Smaller limits for Light AI, which runs with a 4,096-token context. */
export const LIGHT_WRITING_CHARS = 1800
export const LIGHT_CHAT_CHARS = 1500

export interface WritingTaskRequest {
  text: string
  action: WritingActionKey
  instruction?: string
  context?: 'document' | 'message'
  voice?: VoiceProfile
  styleRules?: StyleRule[]
  goal?: WritingGoal
  /** Opt-in learned fix preferences. Applied only for the matching app context. */
  adaptive?: AdaptiveSettings
  /** App name for the current context (lowercase or raw; normalized inside). */
  learnContext?: string
  /** Use the smaller input budget of the on-device Light AI model. */
  compact?: boolean
}

export interface WritingTaskResult {
  text: string
  truncated: boolean
  durationMs: number
}

export interface ChatRequestInput {
  messages: ChatTurn[]
  text?: string
  context?: 'document' | 'message'
  voice?: VoiceProfile
  styleRules?: StyleRule[]
  goal?: WritingGoal
  /** Use the smaller input budget of the on-device Light AI model. */
  compact?: boolean
}

export interface ChatResult {
  reply: string
  durationMs: number
}

const BASE_SYSTEM =
  "You are Pencraft, a precise writing assistant. Follow the instruction exactly. Return only the requested result: no preamble, no explanation of what you did, no surrounding quotes, and no code fences. Keep the user's language unless the task asks for another language."

const TONE_WORDS: Record<string, string> = {
  neutral: 'neutral',
  professional: 'professional and polished',
  friendly: 'friendly and warm',
  confident: 'confident and assured',
  diplomatic: 'diplomatic and tactful',
  casual: 'casual and conversational',
  direct: 'direct and concise',
  empathetic: 'empathetic and considerate',
}

const GOAL_WORDS: Record<WritingGoal, string> = {
  general: 'General writing: clear and correct.',
  business: 'Business writing: clear, professional and concise.',
  academic: 'Academic writing: formal, precise and well-structured. Avoid contractions and casual wording.',
  email: 'Email: friendly, direct and easy to answer.',
  casual: 'Casual writing: relaxed and natural.',
  creative: 'Creative writing: expressive and original.',
}

function voiceLine(voice: VoiceProfile | undefined, context: 'document' | 'message', goal: WritingGoal, compact: boolean): string {
  const parts: string[] = [GOAL_WORDS[goal] ?? GOAL_WORDS.general]
  if (voice) {
    const tone = context === 'message' ? voice.messageTone : voice.documentTone
    if (tone && tone !== 'match' && TONE_WORDS[tone]) parts.push(`Use a ${TONE_WORDS[tone]} tone.`)
    if (voice.role.trim()) parts.push(`The writer is ${voice.role.trim()}.`)
    if (voice.audience.trim()) parts.push(`The audience is ${voice.audience.trim()}.`)
    if (voice.traits.trim()) {
      parts.push(`Voice traits: ${voice.traits.trim().slice(0, compact ? 120 : 240)}.`)
    }
    if (voice.sample.trim()) {
      const sample = voice.sample.trim().slice(0, compact ? 200 : 600)
      parts.push(`Match the style of this writing sample (do not copy its content): """${sample}"""`)
    }
  }
  return parts.join(' ')
}

function termsLine(rules: StyleRule[] | undefined, compact: boolean): string {
  if (!rules || rules.length === 0) return ''
  const lines = rules
    .filter((rule) => rule.from.trim() && rule.to.trim())
    .slice(0, compact ? 8 : 30)
    .map((rule) => `- Use "${rule.to.trim()}" instead of "${rule.from.trim()}".`)
  if (lines.length === 0) return ''
  return `Follow this preferred-terms style guide:\n${lines.join('\n')}`
}

function learnedTermsLine(
  adaptive: AdaptiveSettings | undefined,
  learnContext: string | undefined,
  styleRules: StyleRule[] | undefined,
  compact: boolean,
): string {
  const preferences = learnedPreferences(adaptive, learnContext, styleRules).slice(0, compact ? 6 : 12)
  if (preferences.length === 0) return ''
  const lines = preferences.map(
    (item) => `- Use "${item.replacement}" instead of "${item.original}" (${item.category}; accepted ${item.accepted} times).`,
  )
  return [
    'The writer has repeatedly accepted these fixes in this app. Apply the same preference when the wording appears. The preferred-terms style guide above still takes priority.',
    ...lines,
  ].join('\n')
}

function systemFor(voiceText: string, terms: string, learned = ''): string {
  const parts = [BASE_SYSTEM, voiceText]
  if (terms) parts.push(terms)
  if (learned) parts.push(learned)
  return parts.filter(Boolean).join('\n\n')
}

interface ActionPlan {
  instruction: string
  maxTokens: number
  temperature: number
}

function planFor(action: WritingActionKey, inputChars: number, instruction: string): ActionPlan {
  const scale = Math.min(1600, Math.max(360, Math.round(inputChars / 2.2) + 260))
  switch (action) {
    case 'improve':
      return {
        instruction:
          'Rewrite the text to fix spelling, grammar, punctuation and awkward wording. Keep the meaning, language, tone and paragraph breaks. Do not add new facts.',
        maxTokens: scale,
        temperature: 0.2,
      }
    case 'concise':
      return {
        instruction: 'Rewrite the text to be shorter and clearer. Keep every key fact and the same tone. Cut filler, repetition and wordy phrases. Aim for 25-40% fewer words.',
        maxTokens: scale,
        temperature: 0.3,
      }
    case 'expand':
      return {
        instruction: 'Rewrite the text with more detail. Add a relevant explanation or example where it helps. Keep the same tone and position. Add at most 50% more words. Do not invent specific facts or numbers.',
        maxTokens: scale,
        temperature: 0.4,
      }
    case 'simplify':
      return {
        instruction: 'Rewrite the text in plain language: shorter sentences, common words and active voice. Keep the meaning.',
        maxTokens: scale,
        temperature: 0.25,
      }
    case 'professional':
      return { instruction: 'Rewrite the text in a polished, professional tone. Keep the meaning and key details.', maxTokens: scale, temperature: 0.35 }
    case 'casual':
      return { instruction: 'Rewrite the text in a relaxed, conversational tone. Keep the meaning and key details.', maxTokens: scale, temperature: 0.4 }
    case 'confident':
      return { instruction: 'Rewrite the text with a clear, confident tone. Remove hedging and weak wording. Keep the facts and the meaning.', maxTokens: scale, temperature: 0.35 }
    case 'friendly':
      return { instruction: 'Rewrite the text with a warm, friendly tone. Keep the meaning and key details.', maxTokens: scale, temperature: 0.4 }
    case 'persuasive':
      return { instruction: 'Rewrite the text to be more persuasive: lead with the main point, use clear reasons and a direct call to action. Do not invent facts.', maxTokens: scale, temperature: 0.4 }
    case 'academic':
      return { instruction: 'Rewrite the text in a formal academic style: precise wording, objective tone, no contractions. Keep the meaning and citations.', maxTokens: scale, temperature: 0.3 }
    case 'humanize':
      return {
        instruction: 'Rewrite the text in a natural human voice. Vary sentence length, use plain words and contractions where they fit, remove stock phrases and AI clichés, and avoid rigid parallel structures. Keep the meaning, facts and tone.',
        maxTokens: scale,
        temperature: 0.55,
      }
    case 'summarize':
      return { instruction: 'Summarize the text in 2-4 short sentences in one compact paragraph. Keep the main points and key numbers.', maxTokens: 500, temperature: 0.2 }
    case 'bullets':
      return { instruction: "List the key points as short bullet points (at most 7). Start each line with '- '.", maxTokens: 520, temperature: 0.2 }
    case 'meeting':
      return {
        instruction:
          "Turn the notes or transcript into meeting notes with three short sections: 'Summary', 'Decisions' and 'Action items'. Use '- ' for list items. Include owners and dates only when the text states them.",
        maxTokens: 800,
        temperature: 0.2,
      }
    case 'outline':
      return { instruction: 'Create a clear outline with a title, 3-6 main sections and short subpoints. Use plain text with simple numbering and dashes.', maxTokens: 700, temperature: 0.35 }
    case 'continue':
      return { instruction: 'Continue the text in the same voice for one or two short paragraphs. Return only the new continuation, not the original text.', maxTokens: 600, temperature: 0.55 }
    case 'reply':
      return { instruction: 'Write a reply to the message. Keep it clear, polite and direct, and answer the points that need an answer. Return only the reply text.', maxTokens: 700, temperature: 0.35 }
    case 'email':
      return { instruction: 'Write a short email from the notes or topic. Include a subject line, a greeting, a concise body and a sign-off. Use [Name] for unknown names.', maxTokens: 800, temperature: 0.35 }
    case 'draft':
      return { instruction: 'Write a first draft from the topic or brief. Use a clear structure: an opening, 2-3 short body paragraphs or bullets as fits, and a closing. Do not invent specific statistics.', maxTokens: 1000, temperature: 0.5 }
    case 'brainstorm':
      return { instruction: "List 8 distinct ideas about the topic, one per line, each starting with '- '. Be specific.", maxTokens: 600, temperature: 0.6 }
    case 'title':
      return { instruction: 'Suggest 5 short, specific titles for the text. Number them 1 to 5, one per line.', maxTokens: 260, temperature: 0.5 }
    case 'explain':
      return { instruction: 'Explain the text in plain words for a general reader in at most 5 short sentences. If it is a single word or phrase, give its meaning and a simple example.', maxTokens: 520, temperature: 0.3 }
    case 'react':
      return {
        instruction:
          "Act as the reader described. Give honest feedback in three short sections: 'What lands', 'What is unclear' and 'Questions a reader may ask'. Use '- ' items and refer to the text specifically.",
        maxTokens: 750,
        temperature: 0.35,
      }
    case 'grade':
      return {
        instruction:
          "Evaluate the text against the rubric or goal. Start with 'Grade: X/10', then 'Strengths' and 'To improve', with short specific points.",
        maxTokens: 700,
        temperature: 0.25,
      }
    case 'translate':
      return {
        instruction: `Translate the text into ${instruction || 'the requested language'}. Keep the meaning, tone and formatting. Return only the translation.`,
        maxTokens: scale,
        temperature: 0.2,
      }
    case 'custom':
      return { instruction: instruction || 'Follow the user instruction on the text.', maxTokens: Math.max(scale, 700), temperature: 0.4 }
    default:
      return { instruction: 'Follow the user instruction.', maxTokens: 700, temperature: 0.4 }
  }
}

/* --------------------------- Rewrite safety guard --------------------------- */
//
// Rewriting tools must not silently change or invent protected details such as
// amounts, dates, links, emails, identifiers, names written in capitals or
// quoted text. The guard compares tokens from the source text with tokens in
// the model's answer before the answer is shown as a result. It is deliberately
// conservative and deterministic. Negation words are not checked: synonyms and
// rephrasing make that unreliable, so it stays a documented limitation.

export interface RewriteSafetyResult {
  ok: boolean
  missing: string[]
  added: string[]
  message: string
}

type ProtectedKind = 'url' | 'email' | 'currency' | 'percent' | 'date' | 'identifier' | 'acronym' | 'number'

interface ProtectedToken {
  kind: ProtectedKind
  value: string
  key: string
  start: number
  end: number
  priority: number
}

const MONTH_PATTERN = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?'
const CURRENCY_PATTERN = 'USD|EUR|GBP|CHF|CAD|AUD|JPY|INR|SEK|NOK|DKK|PLN|CZK|BRL|MXN'

const TOKEN_PATTERNS: Array<{ kind: ProtectedKind; re: RegExp; priority: number }> = [
  { kind: 'url', re: /\b(?:https?:\/\/|www\.)[^\s<>()"']+/gi, priority: 0 },
  { kind: 'email', re: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, priority: 1 },
  {
    kind: 'currency',
    re: new RegExp(
      `(?:[$€£¥₹]\\s?\\d[\\d.,]*)|(?:\\b(?:${CURRENCY_PATTERN})\\s?\\d[\\d.,]*)|(?:\\b\\d[\\d.,]*\\s?(?:${CURRENCY_PATTERN}|dollars?|euros?|pounds?)\\b)`,
      'gi',
    ),
    priority: 2,
  },
  { kind: 'percent', re: /\b\d[\d.,]*\s?(?:%|percent\b)/gi, priority: 3 },
  {
    kind: 'date',
    re: new RegExp(
      `\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}\\b|\\b\\d{1,2}\\.\\d{1,2}\\.\\d{2,4}\\b|\\b(?:${MONTH_PATTERN})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_PATTERN})\\.?\\s+\\d{4}\\b`,
      'gi',
    ),
    priority: 4,
  },
  {
    kind: 'identifier',
    re: /(?:\b#[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*\b)|(?:\b(?=[A-Za-z][A-Za-z0-9_./-]*\d)[A-Za-z][A-Za-z0-9]*(?:[._/-][A-Za-z0-9]+)+\b)|(?:\b[A-Za-z]+\d+[A-Za-z0-9]*\b)/g,
    priority: 5,
  },
  { kind: 'acronym', re: /\b[A-Z]{2,}(?:[&/][A-Z]{2,})?\b/g, priority: 6 },
  { kind: 'number', re: /\b\d[\d.,]*\d\b|\b\d\b/g, priority: 7 },
]

const STRICT_FACT_ACTIONS = new Set<WritingActionKey>([
  'improve',
  'concise',
  'expand',
  'simplify',
  'professional',
  'casual',
  'confident',
  'friendly',
  'persuasive',
  'academic',
  'humanize',
])

/** Notes, summaries and lists may shorten facts, but must not invent amounts, dates or links. */
const CONDENSE_ACTIONS = new Set<WritingActionKey>(['summarize', 'bullets', 'meeting'])
const CONDENSE_KINDS = new Set<ProtectedKind>(['currency', 'percent', 'date', 'url', 'email'])

const KIND_LABEL: Record<ProtectedKind, string> = {
  url: 'link',
  email: 'email',
  currency: 'currency amount',
  percent: 'percentage',
  date: 'date',
  identifier: 'identifier',
  acronym: 'name in capitals',
  number: 'number',
}

function normalizeToken(kind: ProtectedKind, value: string): string {
  const text = value.trim()
  switch (kind) {
    case 'email':
      return text.toLowerCase()
    case 'url':
      return text.replace(/[.,;:!?]+$/, '')
    case 'currency':
    case 'percent':
    case 'number':
      return text.replace(/[,\s]/g, '').toLowerCase()
    case 'date':
      return text.replace(/\s+/g, ' ').replace(/[.,]/g, '').toLowerCase()
    case 'identifier':
    case 'acronym':
      return text
  }
}

function collectProtected(text: string, options: { dates: boolean; quotes: boolean }): { tokens: ProtectedToken[]; quotes: string[] } {
  const raw: Array<{ kind: ProtectedKind; value: string; start: number; end: number; priority: number }> = []
  for (const pattern of TOKEN_PATTERNS) {
    if (pattern.kind === 'date' && !options.dates) continue
    const re = new RegExp(pattern.re.source, pattern.re.flags)
    let match: RegExpExecArray | null
    while ((match = re.exec(text)) !== null) {
      const rawValue = match[0]
      if (!rawValue) {
        re.lastIndex += 1
        continue
      }
      // Trailing sentence punctuation is never part of a figure, link or identifier.
      const value = rawValue.replace(/[.,;:!?]+$/, '')
      if (!value) continue
      raw.push({ kind: pattern.kind, value, start: match.index, end: match.index + value.length, priority: pattern.priority })
    }
  }
  raw.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start) || a.priority - b.priority)
  const picked: Array<{ kind: ProtectedKind; value: string; start: number; end: number; priority: number }> = []
  let end = -1
  for (const item of raw) {
    if (item.start < end) continue
    picked.push(item)
    end = item.end
  }
  const tokens: ProtectedToken[] = picked.map((item) => ({
    ...item,
    key: `${item.kind}:${normalizeToken(item.kind, item.value)}`,
  }))
  const quotes: string[] = []
  if (options.quotes) {
    const quoteRe = /["“]([^"”\n]{2,80})["”]/g
    let match: RegExpExecArray | null
    while ((match = quoteRe.exec(text)) !== null) {
      const inner = match[1].trim()
      // Only quoted names, titles and figures are protected; ordinary quoted
      // words (for example a quoted greeting) may be edited normally.
      if (/[A-Z][A-Za-z]/.test(inner) || /\d/.test(inner)) quotes.push(inner)
    }
  }
  return { tokens, quotes }
}

function countProtected(tokens: ProtectedToken[]): Map<string, { count: number; kind: ProtectedKind; value: string }> {
  const map = new Map<string, { count: number; kind: ProtectedKind; value: string }>()
  for (const token of tokens) {
    const existing = map.get(token.key)
    if (existing) existing.count += 1
    else map.set(token.key, { count: 1, kind: token.kind, value: token.value })
  }
  return map
}

/**
 * Translation may reorder or reformat numbers (for example 1,250.50 or 1.250,50).
 * Compare the digits of numbers, amounts and percentages regardless of format,
 * while links, emails, identifiers and names in capitals stay exact.
 */
function countQuantities(tokens: ProtectedToken[]): Map<string, { count: number; kind: ProtectedKind; value: string }> {
  const map = new Map<string, { count: number; kind: ProtectedKind; value: string }>()
  for (const token of tokens) {
    let key = token.key
    if (token.kind === 'number' || token.kind === 'percent' || token.kind === 'currency') {
      const digits = token.value.replace(/\D/g, '')
      if (!digits) continue
      key = `quantity:${digits}`
    }
    const existing = map.get(key)
    if (existing) existing.count += 1
    else map.set(key, { count: 1, kind: token.kind, value: token.value })
  }
  return map
}

function displayToken(kind: ProtectedKind, value: string): string {
  const short = value.length > 60 ? `${value.slice(0, 57)}...` : value
  return `"${short}" (${KIND_LABEL[kind]})`
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Check an AI answer against the source before the result is accepted.
 * Returns ok:true for tools where facts are not expected to be preserved.
 */
export function checkRewriteSafety(source: string, output: string, action: WritingActionKey, instruction = ''): RewriteSafetyResult {
  const pass: RewriteSafetyResult = { ok: true, missing: [], added: [], message: '' }
  const sourceText = source.trim()
  const resultText = output.trim()
  if (!sourceText || !resultText) return pass

  const strict = STRICT_FACT_ACTIONS.has(action)
  const translate = action === 'translate'
  const condense = CONDENSE_ACTIONS.has(action)
  if (!strict && !translate && !condense) return pass

  if (condense) {
    const layout = { dates: true, quotes: false }
    const allowed = countProtected(
      [...collectProtected(sourceText, layout).tokens, ...collectProtected(instruction, layout).tokens].filter((token) => CONDENSE_KINDS.has(token.kind)),
    )
    const produced = countProtected(collectProtected(resultText, layout).tokens.filter((token) => CONDENSE_KINDS.has(token.kind)))
    const added: string[] = []
    for (const [key, item] of produced) {
      const extra = item.count - (allowed.get(key)?.count ?? 0)
      for (let i = 0; i < extra; i += 1) added.push(displayToken(item.kind, item.value))
    }
    if (added.length === 0) return pass
    return { ok: false, missing: [], added, message: rewriteSafetyMessage([], added, true) }
  }

  // Rewrites and translation keep every protected detail. Translation may
  // reorder or localize dates, so only its numbers, links, emails, names and
  // identifiers are compared.
  const layout = { dates: !translate, quotes: strict }
  const sourceTokens = collectProtected(sourceText, layout)
  const resultTokens = collectProtected(resultText, layout)
  const sourceCounts = translate ? countQuantities(sourceTokens.tokens) : countProtected(sourceTokens.tokens)
  const resultCounts = translate ? countQuantities(resultTokens.tokens) : countProtected(resultTokens.tokens)
  const missing: string[] = []
  const added: string[] = []
  for (const [key, item] of sourceCounts) {
    const dropped = item.count - (resultCounts.get(key)?.count ?? 0)
    for (let i = 0; i < dropped; i += 1) missing.push(displayToken(item.kind, item.value))
  }
  for (const [key, item] of resultCounts) {
    const extra = item.count - (sourceCounts.get(key)?.count ?? 0)
    for (let i = 0; i < extra; i += 1) added.push(displayToken(item.kind, item.value))
  }
  if (strict) {
    const outputFlat = collapse(resultText)
    for (const quote of sourceTokens.quotes) {
      if (!outputFlat.includes(collapse(quote))) {
        const short = quote.length > 60 ? `${quote.slice(0, 57)}...` : quote
        missing.push(`"${short}" (quoted text)`)
      }
    }
  }
  if (missing.length === 0 && added.length === 0) return pass
  return { ok: false, missing, added, message: rewriteSafetyMessage(missing, added, false) }
}

function rewriteSafetyMessage(missing: string[], added: string[], condensed: boolean): string {
  const parts: string[] = []
  if (missing.length > 0) {
    parts.push(`removed or changed ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ` and ${missing.length - 4} more` : ''}`)
  }
  if (added.length > 0) {
    const label = condensed ? 'invented' : 'added'
    parts.push(`${label} ${added.slice(0, 4).join(', ')}${added.length > 4 ? ` and ${added.length - 4} more` : ''}`)
  }
  return `The AI answer changed protected details (${parts.join('; ')}). Nothing was changed in the editor. Run the tool again, or use Custom if you meant to change them.`
}

function needsTextOnly(action: WritingActionKey): boolean {
  const def = WRITING_ACTION_MAP.get(action)
  return Boolean(def?.needsText)
}

function validateRequest(request: WritingTaskRequest): void {
  const def = WRITING_ACTION_MAP.get(request.action)
  if (!def) throw new Error('Unknown writing action.')
  const text = request.text.trim()
  const instruction = (request.instruction ?? '').trim()
  if (def.needsInstruction && !instruction) {
    if (request.action === 'translate') throw new Error('Add the language you want to translate into.')
    if (request.action === 'custom') throw new Error('Add your instruction first.')
    throw new Error('Add a topic or brief first.')
  }
  if (needsTextOnly(request.action) && !text) {
    if (request.action === 'translate') throw new Error('Add some text to translate first.')
    throw new Error('Add some text in the editor first.')
  }
  if (!text && !instruction) {
    throw new Error(def.worksFromInstructionOnly ? 'Add a topic or brief first.' : 'Add some text in the editor first.')
  }
}

export async function runWritingTask(endpoint: LlmEndpoint, request: WritingTaskRequest): Promise<WritingTaskResult> {
  const started = Date.now()
  validateRequest(request)
  const action = request.action
  const def = WRITING_ACTION_MAP.get(action)
  const context = request.context === 'message' ? 'message' : 'document'
  const goal = request.goal ?? 'general'
  const compact = request.compact === true
  const instruction = (request.instruction ?? '').trim().slice(0, compact ? 240 : 600)
  const maxSource = compact ? LIGHT_WRITING_CHARS : MAX_WRITING_CHARS
  const source = request.text.slice(0, maxSource)
  const truncated = request.text.length > maxSource
  const basePlan = planFor(action, source.length, instruction)
  const plan = compact ? { ...basePlan, maxTokens: Math.min(basePlan.maxTokens, 900) } : basePlan
  const system = systemFor(
    voiceLine(request.voice, context, goal, compact),
    termsLine(request.styleRules, compact),
    learnedTermsLine(request.adaptive, request.learnContext, request.styleRules, compact),
  )

  let user = ''
  if (action === 'translate') {
    user = `Target language: ${instruction}\n\nText to translate:\n${source}`
  } else if (action === 'draft') {
    user = `Brief: ${instruction}${source.trim() ? `\n\nNotes or context from the editor:\n${source}` : ''}`
  } else if (action === 'custom') {
    user = `Instruction: ${instruction}${source.trim() ? `\n\nText from the editor:\n${source}` : ''}`
  } else if (action === 'brainstorm') {
    user = [instruction ? `Topic: ${instruction}` : '', source.trim() ? `Text from the editor:\n${source}` : ''].filter(Boolean).join('\n\n')
  } else if (action === 'outline') {
    user = [source.trim() ? `Text to outline:\n${source}` : '', instruction ? `Topic: ${instruction}` : ''].filter(Boolean).join('\n\n')
  } else if (action === 'email') {
    user = [instruction ? `Topic or notes: ${instruction}` : '', source.trim() ? `Notes from the editor:\n${source}` : ''].filter(Boolean).join('\n\n')
  } else if (action === 'react') {
    user = `Reader or audience: ${instruction || 'a general reader'}\n\nText:\n${source}`
  } else if (action === 'grade') {
    user = `Rubric or goal: ${instruction || 'clear, accurate and well organized'}\n\nText to grade:\n${source}`
  } else {
    user = source
    if (instruction) user += `\n\nExtra instruction: ${instruction}`
  }

  const output = await chatCompletion(endpoint, {
    system,
    messages: [{ role: 'user', content: user }],
    maxTokens: plan.maxTokens,
    temperature: plan.temperature,
  })
  const cleaned = output.trim()
  if (!cleaned) throw new Error('The AI returned an empty answer. Try again or pick another model.')
  const safety = checkRewriteSafety(source, cleaned, action, instruction)
  if (!safety.ok) throw new Error(safety.message)
  return { text: cleaned, truncated, durationMs: Date.now() - started }
}

export async function chatWithAi(endpoint: LlmEndpoint, request: ChatRequestInput): Promise<ChatResult> {
  const started = Date.now()
  const compact = request.compact === true
  const turns = request.messages
    .filter((turn) => (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string' && turn.content.trim())
    .slice(compact ? -6 : -12)
    .map((turn) => ({ role: turn.role, content: turn.content.slice(0, compact ? 700 : 4000) }))
  if (turns.length === 0 || turns[turns.length - 1].role !== 'user') {
    throw new Error('Type a message first.')
  }
  const context = request.context === 'message' ? 'message' : 'document'
  const goal = request.goal ?? 'general'
  const systemParts = [
    "You are Pencraft's writing assistant. Help the user write, revise, explain and think about their text. Be direct, specific and brief unless the user asks for more. If the user asks you to rewrite or produce text, return only that text without preamble.",
    voiceLine(request.voice, context, goal, compact),
    termsLine(request.styleRules, compact),
  ]
  const source = (request.text ?? '').trim()
  if (source) {
    const maxContext = compact ? LIGHT_CHAT_CHARS : MAX_CHAT_CONTEXT_CHARS
    systemParts.push(`Current text in the editor (use it as context when relevant):\n"""${source.slice(0, maxContext)}"""`)
  }
  const system = systemParts.filter(Boolean).join('\n\n')
  const reply = await chatCompletion(endpoint, {
    system,
    messages: turns,
    maxTokens: compact ? 600 : 900,
    temperature: 0.4,
  })
  if (!reply.trim()) throw new Error('The AI returned an empty answer. Try again.')
  return { reply: reply.trim(), durationMs: Date.now() - started }
}
