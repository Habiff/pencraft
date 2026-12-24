// Writing tools that use the connected AI engine: rewrites, drafts, summaries,
// replies, translation, reader reactions, grading and free-form chat. Each tool
// builds a focused prompt from the action, the user's voice profile and style
// guide, then calls the shared chat completion client.

import type { StyleRule, VoiceProfile, WritingGoal } from '../../shared/types'
import { WRITING_ACTION_MAP, type WritingActionKey } from '../../shared/writing'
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

function systemFor(voiceText: string, terms: string): string {
  const parts = [BASE_SYSTEM, voiceText]
  if (terms) parts.push(terms)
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
  const system = systemFor(voiceLine(request.voice, context, goal, compact), termsLine(request.styleRules, compact))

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
  if (!output.trim()) throw new Error('The AI returned an empty answer. Try again or pick another model.')
  return { text: output.trim(), truncated, durationMs: Date.now() - started }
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
