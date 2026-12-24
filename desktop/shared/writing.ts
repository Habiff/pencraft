// Writing tools, defaults and labels shared by the main process and renderers.

import type { IssueCategory, Snippet, StyleRule, VoiceProfile, VoiceTone, WritingGoal, WritingPreferences } from './types'

export type WritingActionKey =
  | 'improve'
  | 'concise'
  | 'expand'
  | 'simplify'
  | 'professional'
  | 'casual'
  | 'confident'
  | 'friendly'
  | 'persuasive'
  | 'academic'
  | 'humanize'
  | 'draft'
  | 'reply'
  | 'email'
  | 'continue'
  | 'title'
  | 'outline'
  | 'brainstorm'
  | 'summarize'
  | 'bullets'
  | 'meeting'
  | 'translate'
  | 'explain'
  | 'react'
  | 'grade'
  | 'custom'

export type WritingGroup = 'Rewrite' | 'Write' | 'Understand' | 'Specialist'

export interface WritingActionDef {
  key: WritingActionKey
  group: WritingGroup
  label: string
  hint: string
  /** Label for the optional instruction field. */
  instructionLabel?: string
  instructionPlaceholder?: string
  /** The action cannot run without an instruction. */
  needsInstruction?: boolean
  /** The action can run with no source text (a topic or instruction is enough). */
  worksFromInstructionOnly?: boolean
  /** The action needs some text in the editor. */
  needsText?: boolean
}

export const WRITING_GROUPS: WritingGroup[] = ['Rewrite', 'Write', 'Understand', 'Specialist']

export const WRITING_ACTIONS: WritingActionDef[] = [
  { key: 'improve', group: 'Rewrite', label: 'Improve', hint: 'Fix mistakes and smooth awkward wording. Keeps your meaning, tone and structure.', needsText: true },
  { key: 'concise', group: 'Rewrite', label: 'Shorten', hint: 'Say the same thing in fewer words.', needsText: true },
  { key: 'expand', group: 'Rewrite', label: 'Expand', hint: 'Add detail and an example where it helps. Adds no new facts.', needsText: true },
  { key: 'simplify', group: 'Rewrite', label: 'Simplify', hint: 'Use shorter sentences and plainer words.', needsText: true },
  { key: 'professional', group: 'Rewrite', label: 'Professional', hint: 'Rewrite in a polished, professional voice.', needsText: true },
  { key: 'casual', group: 'Rewrite', label: 'Casual', hint: 'Rewrite in a relaxed, conversational voice.', needsText: true },
  { key: 'confident', group: 'Rewrite', label: 'Confident', hint: 'Rewrite with a clear, assured voice.', needsText: true },
  { key: 'friendly', group: 'Rewrite', label: 'Friendly', hint: 'Rewrite with a warm, welcoming voice.', needsText: true },
  { key: 'persuasive', group: 'Rewrite', label: 'Persuasive', hint: 'Make the message more convincing.', needsText: true },
  { key: 'academic', group: 'Rewrite', label: 'Academic', hint: 'Rewrite in a formal academic style.', needsText: true },
  { key: 'humanize', group: 'Rewrite', label: 'Humanize', hint: 'Rewrite in a natural, varied, human voice. Removes stock phrases.', needsText: true },

  {
    key: 'draft',
    group: 'Write',
    label: 'Draft',
    hint: 'Write a first draft from a topic or brief. Notes in the editor are used as context.',
    instructionLabel: 'Topic or brief',
    instructionPlaceholder: 'A short email asking the team to review the launch plan by Friday',
    needsInstruction: true,
    worksFromInstructionOnly: true,
  },
  {
    key: 'reply',
    group: 'Write',
    label: 'Reply',
    hint: 'Write a reply to the message in the editor.',
    instructionLabel: 'What should the reply say? (optional)',
    instructionPlaceholder: 'Agree, ask for the dates and suggest a short call',
    needsText: true,
  },
  {
    key: 'email',
    group: 'Write',
    label: 'Email',
    hint: 'Write an email from the notes or topic.',
    instructionLabel: 'What is the email about? (optional)',
    instructionPlaceholder: 'Follow up on the invoice that is due Friday',
    worksFromInstructionOnly: true,
  },
  { key: 'continue', group: 'Write', label: 'Continue', hint: 'Continue writing from where the text stops.', needsText: true },
  { key: 'title', group: 'Write', label: 'Titles', hint: 'Suggest 5 titles for the text.', needsText: true },
  {
    key: 'outline',
    group: 'Write',
    label: 'Outline',
    hint: 'Make an outline from a topic or the text.',
    instructionLabel: 'Topic (optional)',
    instructionPlaceholder: 'Quarterly report on customer support',
    worksFromInstructionOnly: true,
  },
  {
    key: 'brainstorm',
    group: 'Write',
    label: 'Brainstorm',
    hint: 'List 8 ideas about a topic or the text.',
    instructionLabel: 'Topic (optional)',
    instructionPlaceholder: 'Ways to make onboarding simpler',
    worksFromInstructionOnly: true,
  },

  { key: 'summarize', group: 'Understand', label: 'Summarize', hint: 'Summarize the text in a few sentences.', needsText: true },
  { key: 'bullets', group: 'Understand', label: 'Key points', hint: 'Pull out the key points as a list.', needsText: true },
  { key: 'meeting', group: 'Understand', label: 'Meeting notes', hint: 'Turn a transcript or notes into a summary, decisions and action items.', needsText: true },
  {
    key: 'translate',
    group: 'Understand',
    label: 'Translate',
    hint: 'Translate the text into another language.',
    instructionLabel: 'Target language',
    instructionPlaceholder: 'Spanish, Japanese, French…',
    needsInstruction: true,
    needsText: true,
  },
  { key: 'explain', group: 'Understand', label: 'Explain', hint: 'Explain the text in plain words.', needsText: true },

  {
    key: 'react',
    group: 'Specialist',
    label: 'Reader reactions',
    hint: 'Show how a reader may react: what lands, what is unclear and what they may ask.',
    instructionLabel: 'Reader or audience (optional)',
    instructionPlaceholder: 'Skeptical manager, new customer, busy executive…',
    needsText: true,
  },
  {
    key: 'grade',
    group: 'Specialist',
    label: 'Grade',
    hint: 'Give feedback against a rubric and an estimated grade.',
    instructionLabel: 'Rubric or goal (optional)',
    instructionPlaceholder: 'Clear, accurate, well-structured, suitable for a customer',
    needsText: true,
  },
  {
    key: 'custom',
    group: 'Specialist',
    label: 'Custom',
    hint: 'Give your own instruction. Use the text in the editor as the source.',
    instructionLabel: 'What should the AI do?',
    instructionPlaceholder: 'Turn this into a short, polite reminder for the team',
    needsInstruction: true,
    worksFromInstructionOnly: true,
  },
]

export const WRITING_ACTION_MAP = new Map<string, WritingActionDef>(WRITING_ACTIONS.map((action) => [action.key, action]))

export function isWritingActionKey(value: unknown): value is WritingActionKey {
  return typeof value === 'string' && WRITING_ACTION_MAP.has(value)
}

export const ALL_ISSUE_CATEGORIES: IssueCategory[] = ['Spelling', 'Grammar', 'Clarity', 'Style', 'Tone']

export const WRITING_GOALS: Array<{ key: WritingGoal; label: string; hint: string }> = [
  { key: 'general', label: 'General', hint: 'Balanced checking for everyday writing.' },
  { key: 'business', label: 'Business', hint: 'Clear and professional. Keeps most style advice.' },
  { key: 'academic', label: 'Academic', hint: 'Formal and precise. Flags passive voice, contractions and casual wording.' },
  { key: 'email', label: 'Email', hint: 'Friendly and direct. Flags shouty or very long sentences.' },
  { key: 'casual', label: 'Casual', hint: 'Relaxed. Skips advice about passive voice and long sentences.' },
  { key: 'creative', label: 'Creative', hint: 'Freer writing. Only looks at clear mistakes and clichés.' },
]

export const DEFAULT_WRITING_GOAL: WritingGoal = 'general'

export const DEFAULT_WRITING_PREFERENCES: WritingPreferences = {
  categories: [...ALL_ISSUE_CATEGORIES],
  longSentenceWords: 25,
  goal: DEFAULT_WRITING_GOAL,
}

export const DEFAULT_VOICE_PROFILE: VoiceProfile = {
  documentTone: 'match',
  messageTone: 'match',
  role: '',
  audience: '',
  traits: '',
  sample: '',
}

export const VOICE_TONES: Array<{ key: VoiceTone; label: string }> = [
  { key: 'match', label: 'Match my writing' },
  { key: 'neutral', label: 'Neutral' },
  { key: 'professional', label: 'Professional' },
  { key: 'friendly', label: 'Friendly' },
  { key: 'confident', label: 'Confident' },
  { key: 'diplomatic', label: 'Diplomatic' },
  { key: 'casual', label: 'Casual' },
  { key: 'direct', label: 'Direct' },
  { key: 'empathetic', label: 'Empathetic' },
]

export const MAX_STYLE_RULES = 200
export const MAX_SNIPPETS = 100
export const MAX_STYLE_TERM = 80
export const MAX_SNIPPET_TRIGGER = 32
export const MAX_SNIPPET_EXPANSION = 2000
export const MAX_VOICE_SAMPLE = 2000

export function makeWritingId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function defaultWritingPreferences(): WritingPreferences {
  return { ...DEFAULT_WRITING_PREFERENCES, categories: [...ALL_ISSUE_CATEGORIES], goal: DEFAULT_WRITING_GOAL }
}

export function defaultVoiceProfile(): VoiceProfile {
  return { ...DEFAULT_VOICE_PROFILE }
}

export function defaultSnippets(): Snippet[] {
  return []
}

export function defaultStyleRules(): StyleRule[] {
  return []
}
