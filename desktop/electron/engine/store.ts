// Settings, encrypted API key and activity history, stored under userData.

import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  AccountInfo,
  AccountProvider,
  AdaptiveFeedback,
  AdaptiveSettings,
  CustomConfigPublic,
  CustomConfigRequest,
  EngineMode,
  HistoryItem,
  InsightDay,
  InsightsSummary,
  IssueCategory,
  ModelPresetKey,
  Settings,
  SettingsPatch,
  Snippet,
  StyleRule,
  VoiceProfile,
  VoiceTone,
  WritingGoal,
  WritingPreferences,
} from '../../shared/types'
import {
  ALL_ISSUE_CATEGORIES,
  MAX_SNIPPET_EXPANSION,
  MAX_SNIPPET_TRIGGER,
  MAX_SNIPPETS,
  MAX_STYLE_RULES,
  MAX_STYLE_TERM,
  MAX_VOICE_SAMPLE,
  defaultAdaptiveSettings,
  defaultStyleRules,
  defaultSnippets,
  defaultVoiceProfile,
  defaultWritingPreferences,
  sanitizeAdaptiveSettings,
} from '../../shared/writing'
import { recordAdaptiveFeedback as applyAdaptiveFeedback } from './adaptive'
import { sanitizePausedUntil } from '../pause'

export interface KeyCrypto {
  encrypt(value: string): string
  decrypt(value: string): string
}

interface StoredCustom {
  preset: ModelPresetKey
  endpoint: string
  model: string
  apiKeyEnc: string | null
}

interface StoredAccount {
  provider: AccountProvider
  account: string
  model: string
  models: string[]
  accessTokenEnc: string | null
  refreshTokenEnc: string | null
  expiresAt: number
  accountId: string
}

interface StoredData {
  settings: Settings
  custom: StoredCustom | null
  account: StoredAccount | null
  history: HistoryItem[]
  extensionToken: string
  insights: Record<string, InsightDay>
}

const VOICE_TONES: VoiceTone[] = ['match', 'neutral', 'professional', 'friendly', 'confident', 'diplomatic', 'casual', 'direct', 'empathetic']
const WRITING_GOALS: WritingGoal[] = ['general', 'academic', 'business', 'email', 'casual', 'creative']
const CATEGORY_SET = new Set<string>(ALL_ISSUE_CATEGORIES)

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function sanitizeWritingPreferences(raw: unknown): WritingPreferences {
  const fallback = defaultWritingPreferences()
  if (!raw || typeof raw !== 'object') return fallback
  const record = raw as Record<string, unknown>
  let categories = fallback.categories
  if (Array.isArray(record.categories)) {
    categories = [...new Set(record.categories.filter((item): item is IssueCategory => typeof item === 'string' && CATEGORY_SET.has(item)))]
  }
  const longSentenceWords =
    typeof record.longSentenceWords === 'number' && Number.isFinite(record.longSentenceWords)
      ? Math.max(12, Math.min(50, Math.round(record.longSentenceWords)))
      : fallback.longSentenceWords
  const goal = WRITING_GOALS.includes(record.goal as WritingGoal) ? (record.goal as WritingGoal) : fallback.goal
  return { categories, longSentenceWords, goal }
}

function sanitizeStyleRules(raw: unknown): StyleRule[] {
  if (!Array.isArray(raw)) return defaultStyleRules()
  const out: StyleRule[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const from = cleanText(record.from, MAX_STYLE_TERM)
    const to = cleanText(record.to, MAX_STYLE_TERM)
    if (!from || !to || from.toLowerCase() === to.toLowerCase()) continue
    const key = from.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      id: cleanText(record.id, 64) || `sg-${out.length + 1}`,
      from,
      to,
      note: cleanText(record.note, 200),
    })
    if (out.length >= MAX_STYLE_RULES) break
  }
  return out
}

function sanitizeSnippets(raw: unknown): Snippet[] {
  if (!Array.isArray(raw)) return defaultSnippets()
  const out: Snippet[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const trigger = cleanText(record.trigger, MAX_SNIPPET_TRIGGER)
    const expansion = cleanText(record.expansion, MAX_SNIPPET_EXPANSION)
    if (trigger.length < 2 || /\s/.test(trigger) || !expansion) continue
    if (seen.has(trigger)) continue
    seen.add(trigger)
    out.push({
      id: cleanText(record.id, 64) || `sn-${out.length + 1}`,
      trigger,
      expansion,
      note: cleanText(record.note, 200),
    })
    if (out.length >= MAX_SNIPPETS) break
  }
  return out
}

function sanitizeVoice(raw: unknown): VoiceProfile {
  const fallback = defaultVoiceProfile()
  if (!raw || typeof raw !== 'object') return fallback
  const record = raw as Record<string, unknown>
  return {
    documentTone: VOICE_TONES.includes(record.documentTone as VoiceTone) ? (record.documentTone as VoiceTone) : fallback.documentTone,
    messageTone: VOICE_TONES.includes(record.messageTone as VoiceTone) ? (record.messageTone as VoiceTone) : fallback.messageTone,
    role: cleanText(record.role, 120),
    audience: cleanText(record.audience, 160),
    traits: cleanText(record.traits, 240),
    sample: cleanText(record.sample, MAX_VOICE_SAMPLE),
  }
}

function localDayKey(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function emptyInsightDay(date: string): InsightDay {
  return { date, checks: 0, fixes: 0, words: 0, aiActions: 0, byCategory: {} }
}

function sanitizeInsights(raw: unknown): Record<string, InsightDay> {
  const out: Record<string, InsightDay> = {}
  if (!raw || typeof raw !== 'object') return out
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([key]) => /^\d{4}-\d{2}-\d{2}$/.test(key))
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .slice(0, 90)
  const safeNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0)
  for (const [key, value] of entries) {
    if (!value || typeof value !== 'object') continue
    const record = value as Record<string, unknown>
    const day = emptyInsightDay(key)
    day.checks = safeNumber(record.checks)
    day.fixes = safeNumber(record.fixes)
    day.words = safeNumber(record.words)
    day.aiActions = safeNumber(record.aiActions)
    if (record.byCategory && typeof record.byCategory === 'object') {
      for (const [category, count] of Object.entries(record.byCategory as Record<string, unknown>)) {
        const n = safeNumber(count)
        if (n > 0) day.byCategory[category] = n
      }
    }
    out[key] = day
  }
  return out
}

export interface CustomSecret extends CustomConfigPublic {
  apiKey: string
}

/** Decrypted account data. Stays inside the main process. */
export interface AccountSecret extends AccountInfo {
  accessToken: string
  refreshToken: string
  expiresAt: number
  accountId: string
}

export interface AccountInput {
  provider: AccountProvider
  account: string
  model: string
  models: string[]
  accessToken: string
  refreshToken: string
  expiresAt: number
  accountId: string
}

const PRESETS: ModelPresetKey[] = ['ollama', 'lmstudio', 'llamacpp', 'api']
const MODES: EngineMode[] = ['light', 'custom', 'account', 'offline']
const ACCOUNT_PROVIDERS: AccountProvider[] = ['copilot', 'anthropic', 'openai']

export class Store {
  private readonly file: string
  private data: StoredData
  private readonly defaults: Settings
  private readonly crypto: KeyCrypto
  private insightsDirty = false
  private insightsTimer: NodeJS.Timeout | null = null

  constructor(
    userDataDir: string,
    defaultEnabledLanguages: string[],
    crypto: KeyCrypto,
    private readonly teamsPolicy: () => import('../../shared/types').TeamsInfo | undefined = () => undefined,
  ) {
    mkdirSync(userDataDir, { recursive: true })
    this.file = join(userDataDir, 'settings.json')
    this.crypto = crypto
    this.defaults = {
      shortcut: 'CommandOrControl+Shift+Space',
      launchAtLogin: false,
      autoAiOnCapture: true,
      autoDetectLanguage: true,
      defaultLanguage: 'auto',
      enabledLanguages: [...defaultEnabledLanguages],
      engineMode: 'light',
      lightThreads: 4,
      lightIdleMinutes: 15,
      liveCheckingEnabled: true,
      pausedApps: [],
      pausedUntil: {},
      personalDictionary: [],
      showFloatingPill: true,
      showInlineUnderlines: true,
      tourCompleted: false,
      writingPreferences: defaultWritingPreferences(),
      styleRules: defaultStyleRules(),
      snippets: defaultSnippets(),
      voice: defaultVoiceProfile(),
      adaptive: defaultAdaptiveSettings(),
    }
    this.data = { settings: { ...this.defaults }, custom: null, account: null, history: [], extensionToken: this.newToken(), insights: {} }
    this.load()
  }

  private newToken(): string {
    return randomBytes(24).toString('hex')
  }

  private load() {
    if (!existsSync(this.file)) {
      this.save()
      return
    }
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<StoredData>
      const incoming = raw.settings ?? ({} as Partial<Settings>)
      const settings: Settings = { ...this.defaults }
      if (typeof incoming.shortcut === 'string' && incoming.shortcut.trim()) settings.shortcut = incoming.shortcut
      if (typeof incoming.launchAtLogin === 'boolean') settings.launchAtLogin = incoming.launchAtLogin
      if (typeof incoming.autoAiOnCapture === 'boolean') settings.autoAiOnCapture = incoming.autoAiOnCapture
      if (typeof incoming.autoDetectLanguage === 'boolean') settings.autoDetectLanguage = incoming.autoDetectLanguage
      if (typeof incoming.defaultLanguage === 'string' && incoming.defaultLanguage) settings.defaultLanguage = incoming.defaultLanguage
      if (Array.isArray(incoming.enabledLanguages)) {
        settings.enabledLanguages = [...new Set(incoming.enabledLanguages.filter((item): item is string => typeof item === 'string'))]
      }
      if (typeof incoming.engineMode === 'string' && MODES.includes(incoming.engineMode as EngineMode)) {
        settings.engineMode = incoming.engineMode as EngineMode
      }
      if (typeof incoming.lightThreads === 'number' && Number.isFinite(incoming.lightThreads)) {
        settings.lightThreads = Math.max(1, Math.min(8, Math.round(incoming.lightThreads)))
      }
      if (typeof incoming.lightIdleMinutes === 'number' && Number.isFinite(incoming.lightIdleMinutes)) {
        settings.lightIdleMinutes = Math.max(0, Math.min(240, Math.round(incoming.lightIdleMinutes)))
      }
      if (typeof incoming.liveCheckingEnabled === 'boolean') settings.liveCheckingEnabled = incoming.liveCheckingEnabled
      if (typeof incoming.showFloatingPill === 'boolean') settings.showFloatingPill = incoming.showFloatingPill
      if (typeof incoming.showInlineUnderlines === 'boolean') settings.showInlineUnderlines = incoming.showInlineUnderlines
      if (typeof incoming.tourCompleted === 'boolean') settings.tourCompleted = incoming.tourCompleted
      if (Array.isArray(incoming.pausedApps)) {
        settings.pausedApps = [...new Set(incoming.pausedApps.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim().toLowerCase()))]
      }
      settings.pausedUntil = sanitizePausedUntil(incoming.pausedUntil)
      if (Array.isArray(incoming.personalDictionary)) {
        settings.personalDictionary = [
          ...new Set(
            incoming.personalDictionary
              .filter((item): item is string => typeof item === 'string')
              .map((item) => item.trim().toLowerCase())
              .filter((item) => item.length > 0 && item.length <= 64),
          ),
        ]
      }
      settings.writingPreferences = sanitizeWritingPreferences(incoming.writingPreferences)
      settings.styleRules = sanitizeStyleRules(incoming.styleRules)
      settings.snippets = sanitizeSnippets(incoming.snippets)
      settings.voice = sanitizeVoice(incoming.voice)
      settings.adaptive = sanitizeAdaptiveSettings(incoming.adaptive)
      const extensionToken = typeof raw.extensionToken === 'string' && /^[a-f0-9]{32,96}$/i.test(raw.extensionToken) ? raw.extensionToken : this.newToken()
      const custom = raw.custom && typeof raw.custom === 'object' ? raw.custom : null
      const validCustom: StoredCustom | null =
        custom && typeof custom.endpoint === 'string' && typeof custom.model === 'string'
          ? {
              preset: PRESETS.includes(custom.preset) ? custom.preset : 'api',
              endpoint: custom.endpoint,
              model: custom.model,
              apiKeyEnc: typeof custom.apiKeyEnc === 'string' && custom.apiKeyEnc ? custom.apiKeyEnc : null,
            }
          : null
      const rawAccount = raw.account && typeof raw.account === 'object' ? (raw.account as Partial<StoredAccount>) : null
      const validAccount: StoredAccount | null =
        rawAccount && ACCOUNT_PROVIDERS.includes(rawAccount.provider as AccountProvider) && typeof rawAccount.model === 'string'
          ? {
              provider: rawAccount.provider as AccountProvider,
              account: typeof rawAccount.account === 'string' ? rawAccount.account : '',
              model: rawAccount.model,
              models: Array.isArray(rawAccount.models)
                ? rawAccount.models.filter((item): item is string => typeof item === 'string').slice(0, 80)
                : [],
              accessTokenEnc: typeof rawAccount.accessTokenEnc === 'string' && rawAccount.accessTokenEnc ? rawAccount.accessTokenEnc : null,
              refreshTokenEnc: typeof rawAccount.refreshTokenEnc === 'string' && rawAccount.refreshTokenEnc ? rawAccount.refreshTokenEnc : null,
              expiresAt: typeof rawAccount.expiresAt === 'number' && Number.isFinite(rawAccount.expiresAt) ? rawAccount.expiresAt : 0,
              accountId: typeof rawAccount.accountId === 'string' ? rawAccount.accountId : '',
            }
          : null
      const history = Array.isArray(raw.history)
        ? raw.history
            .filter((item): item is HistoryItem => Boolean(item && typeof item.id === 'string' && typeof item.at === 'number'))
            .slice(0, 12)
        : []
      const insights = sanitizeInsights(raw.insights)
      this.data = { settings, custom: validCustom, account: validAccount, history, extensionToken, insights }
    } catch {
      // Corrupt file: keep the newest copy at .broken and archive older
      // backups as .broken.1, .broken.2, ... so a later corrupt file never
      // overwrites the first one.
      try {
        const broken = `${this.file}.broken`
        if (existsSync(broken)) {
          let archive = `${broken}.1`
          for (let n = 2; existsSync(archive) && n < 10_000; n++) archive = `${broken}.${n}`
          renameSync(broken, archive)
        }
        renameSync(this.file, broken)
      } catch {
        // ignore
      }
      this.data = { settings: { ...this.defaults }, custom: null, account: null, history: [], extensionToken: this.newToken(), insights: {} }
      this.save()
    }
  }

  private save() {
    const temp = `${this.file}.tmp`
    writeFileSync(temp, JSON.stringify(this.data, null, 2), 'utf8')
    renameSync(temp, this.file)
  }

  getSettings(): Settings {
    const settings = this.data.settings
    return {
      ...settings,
      engineMode: this.teamsPolicy()?.lockedEngine ?? settings.engineMode,
      enabledLanguages: [...settings.enabledLanguages],
      pausedApps: [...settings.pausedApps],
      pausedUntil: sanitizePausedUntil(settings.pausedUntil),
      personalDictionary: [...settings.personalDictionary],
      writingPreferences: { ...settings.writingPreferences, categories: [...settings.writingPreferences.categories] },
      styleRules: settings.styleRules.map((rule) => ({ ...rule })),
      snippets: settings.snippets.map((snippet) => ({ ...snippet })),
      voice: { ...settings.voice },
      adaptive: {
        enabled: settings.adaptive.enabled,
        entries: settings.adaptive.entries.map((entry) => ({ ...entry })),
      },
    }
  }

  updateSettings(patch: SettingsPatch): Settings {
    const next = { ...this.data.settings }
    if (typeof patch.shortcut === 'string' && patch.shortcut.trim()) next.shortcut = patch.shortcut.trim()
    if (typeof patch.launchAtLogin === 'boolean') next.launchAtLogin = patch.launchAtLogin
    if (typeof patch.autoAiOnCapture === 'boolean') next.autoAiOnCapture = patch.autoAiOnCapture
    if (typeof patch.autoDetectLanguage === 'boolean') next.autoDetectLanguage = patch.autoDetectLanguage
    if (typeof patch.defaultLanguage === 'string' && patch.defaultLanguage) next.defaultLanguage = patch.defaultLanguage
    if (Array.isArray(patch.enabledLanguages)) {
      next.enabledLanguages = [...new Set(patch.enabledLanguages.filter((item): item is string => typeof item === 'string'))]
    }
    if (typeof patch.engineMode === 'string' && MODES.includes(patch.engineMode)) next.engineMode = patch.engineMode
    if (typeof patch.lightThreads === 'number' && Number.isFinite(patch.lightThreads)) {
      next.lightThreads = Math.max(1, Math.min(8, Math.round(patch.lightThreads)))
    }
    if (typeof patch.lightIdleMinutes === 'number' && Number.isFinite(patch.lightIdleMinutes)) {
      next.lightIdleMinutes = Math.max(0, Math.min(240, Math.round(patch.lightIdleMinutes)))
    }
    if (typeof patch.liveCheckingEnabled === 'boolean') next.liveCheckingEnabled = patch.liveCheckingEnabled
    if (typeof patch.showFloatingPill === 'boolean') next.showFloatingPill = patch.showFloatingPill
    if (typeof patch.showInlineUnderlines === 'boolean') next.showInlineUnderlines = patch.showInlineUnderlines
    if (typeof patch.tourCompleted === 'boolean') next.tourCompleted = patch.tourCompleted
    if (Array.isArray(patch.pausedApps)) {
      next.pausedApps = [...new Set(patch.pausedApps.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim().toLowerCase()))]
    }
    if (patch.pausedUntil !== undefined) {
      next.pausedUntil = sanitizePausedUntil(patch.pausedUntil)
    } else {
      // Drop expired timed pauses whenever settings are saved.
      next.pausedUntil = sanitizePausedUntil(next.pausedUntil)
    }
    if (Array.isArray(patch.personalDictionary)) {
      next.personalDictionary = [
        ...new Set(
          patch.personalDictionary
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim().toLowerCase())
            .filter((item) => item.length > 0 && item.length <= 64),
        ),
      ]
    }
    if (patch.writingPreferences !== undefined) next.writingPreferences = sanitizeWritingPreferences(patch.writingPreferences)
    if (patch.styleRules !== undefined) next.styleRules = sanitizeStyleRules(patch.styleRules)
    if (patch.snippets !== undefined) next.snippets = sanitizeSnippets(patch.snippets)
    if (patch.voice !== undefined) next.voice = sanitizeVoice(patch.voice)
    if (patch.adaptive !== undefined) next.adaptive = sanitizeAdaptiveSettings(patch.adaptive)
    this.data.settings = next
    this.save()
    return this.getSettings()
  }

  getExtensionToken(): string {
    return this.data.extensionToken
  }

  regenerateExtensionToken(): string {
    this.data.extensionToken = this.newToken()
    this.save()
    return this.data.extensionToken
  }

  addDictionaryWord(raw: string): string[] {
    const word = raw.trim().toLowerCase()
    if (!word || word.length > 64) return this.getSettings().personalDictionary
    const current = this.data.settings.personalDictionary
    if (!current.includes(word)) {
      this.data.settings.personalDictionary = [...current, word]
      this.save()
    }
    return this.getSettings().personalDictionary
  }

  removeDictionaryWord(raw: string): string[] {
    const word = raw.trim().toLowerCase()
    this.data.settings.personalDictionary = this.data.settings.personalDictionary.filter((item) => item !== word)
    this.save()
    return this.getSettings().personalDictionary
  }

  getCustomPublic(): CustomConfigPublic | null {
    const custom = this.data.custom
    if (!custom) return null
    return { preset: custom.preset, endpoint: custom.endpoint, model: custom.model, hasApiKey: Boolean(custom.apiKeyEnc) }
  }

  saveCustom(input: CustomConfigRequest): CustomConfigPublic {
    const previous = this.data.custom
    let apiKeyEnc = previous?.apiKeyEnc ?? null
    if (input.apiKey.trim()) {
      apiKeyEnc = this.crypto.encrypt(input.apiKey.trim())
    } else if (!input.useStoredKey) {
      apiKeyEnc = null
    }
    this.data.custom = {
      preset: PRESETS.includes(input.preset) ? input.preset : 'api',
      endpoint: input.endpoint,
      model: input.model,
      apiKeyEnc,
    }
    this.data.settings.engineMode = 'custom'
    this.save()
    return this.getCustomPublic() as CustomConfigPublic
  }

  getCustomSecret(): CustomSecret | null {
    const custom = this.data.custom
    if (!custom) return null
    let apiKey = ''
    if (custom.apiKeyEnc) {
      try {
        apiKey = this.crypto.decrypt(custom.apiKeyEnc)
      } catch {
        apiKey = ''
      }
    }
    return { preset: custom.preset, endpoint: custom.endpoint, model: custom.model, hasApiKey: Boolean(custom.apiKeyEnc), apiKey }
  }

  clearCustomKey(): CustomConfigPublic | null {
    if (this.data.custom) {
      this.data.custom.apiKeyEnc = null
      this.save()
    }
    return this.getCustomPublic()
  }

  /* ------------------------------ Signed-in AI account ------------------------------ */

  getAccountPublic(): AccountInfo | null {
    const account = this.data.account
    if (!account) return null
    return {
      provider: account.provider,
      account: account.account,
      model: account.model,
      models: [...account.models],
    }
  }

  getAccountSecret(): AccountSecret | null {
    const account = this.data.account
    if (!account) return null
    let accessToken = ''
    let refreshToken = ''
    try {
      if (account.accessTokenEnc) accessToken = this.crypto.decrypt(account.accessTokenEnc)
    } catch {
      accessToken = ''
    }
    try {
      if (account.refreshTokenEnc) refreshToken = this.crypto.decrypt(account.refreshTokenEnc)
    } catch {
      refreshToken = ''
    }
    return {
      provider: account.provider,
      account: account.account,
      model: account.model,
      models: [...account.models],
      accessToken,
      refreshToken,
      expiresAt: account.expiresAt,
      accountId: account.accountId,
    }
  }

  /** Save a signed-in account and switch the AI engine to it. */
  saveAccount(input: AccountInput): AccountInfo {
    const models = [...new Set(input.models.filter((item) => typeof item === 'string' && item.trim().length > 0))].slice(0, 80)
    this.data.account = {
      provider: input.provider,
      account: input.account,
      model: input.model,
      models,
      accessTokenEnc: input.accessToken ? this.crypto.encrypt(input.accessToken) : null,
      refreshTokenEnc: input.refreshToken ? this.crypto.encrypt(input.refreshToken) : null,
      expiresAt: Number.isFinite(input.expiresAt) ? input.expiresAt : 0,
      accountId: input.accountId,
    }
    this.data.settings.engineMode = 'account'
    this.save()
    return this.getAccountPublic() as AccountInfo
  }

  setAccountModel(model: string): AccountInfo | null {
    const account = this.data.account
    if (!account) return null
    const next = model.trim()
    if (!next || (account.models.length > 0 && !account.models.includes(next))) return this.getAccountPublic()
    account.model = next
    this.save()
    return this.getAccountPublic()
  }

  clearAccount(): AccountInfo | null {
    this.data.account = null
    if (this.data.settings.engineMode === 'account') {
      this.data.settings.engineMode = this.data.custom ? 'custom' : 'offline'
    }
    this.save()
    return null
  }

  getHistory(): HistoryItem[] {
    return [...this.data.history]
  }

  addHistory(item: HistoryItem) {
    this.data.history = [item, ...this.data.history].slice(0, 12)
    this.save()
  }

  /**
   * Record one accepted or dismissed live-check fix when adaptive learning is on.
   * Stored in the local settings file only. Returns the fresh settings copy.
   */
  recordAdaptiveFeedback(feedback: AdaptiveFeedback): AdaptiveSettings {
    const before = this.data.settings.adaptive
    if (!before.enabled) return this.getSettings().adaptive
    const next = applyAdaptiveFeedback(before, feedback)
    if (JSON.stringify(next) !== JSON.stringify(before)) {
      this.data.settings.adaptive = next
      this.save()
    }
    return this.getSettings().adaptive
  }

  /* ------------------------------- Insights ------------------------------- */

  private today(): InsightDay {
    const key = localDayKey()
    const existing = this.data.insights[key]
    if (existing) return existing
    const day = emptyInsightDay(key)
    this.data.insights[key] = day
    return day
  }

  private markInsightsDirty() {
    this.insightsDirty = true
    if (this.insightsTimer) return
    this.insightsTimer = setTimeout(() => {
      this.insightsTimer = null
      this.flushInsights()
    }, 1500)
    this.insightsTimer.unref?.()
  }

  flushInsights() {
    if (this.insightsTimer) {
      clearTimeout(this.insightsTimer)
      this.insightsTimer = null
    }
    if (!this.insightsDirty) return
    this.insightsDirty = false
    this.save()
  }

  /** Count a review: the text was checked by the built-in checker or AI. */
  recordCheck(words: number) {
    if (this.teamsPolicy()?.telemetryFree) return
    const day = this.today()
    day.checks += 1
    if (Number.isFinite(words) && words > 0) day.words += Math.min(200_000, Math.round(words))
    this.markInsightsDirty()
  }

  /** Count fixes the user accepted, with an optional issue category. */
  recordFixes(count: number, category?: string) {
    if (this.teamsPolicy()?.telemetryFree) return
    const safe = Math.max(1, Math.min(50, Math.round(Number.isFinite(count) ? count : 1)))
    const day = this.today()
    day.fixes += safe
    if (typeof category === 'string' && CATEGORY_SET.has(category)) {
      day.byCategory[category] = (day.byCategory[category] ?? 0) + safe
    }
    this.markInsightsDirty()
  }

  /** Count a rewrite, summary, chat reply or other AI writing action. */
  recordAiAction() {
    if (this.teamsPolicy()?.telemetryFree) return
    this.today().aiActions += 1
    this.markInsightsDirty()
  }

  getInsights(now = new Date()): InsightsSummary {
    const days: InsightDay[] = []
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
      const key = localDayKey(date)
      const day = this.data.insights[key]
      days.push(day ? { ...day, byCategory: { ...day.byCategory } } : emptyInsightDay(key))
    }
    const totals = days.reduce(
      (sum, day) => ({
        checks: sum.checks + day.checks,
        fixes: sum.fixes + day.fixes,
        words: sum.words + day.words,
        aiActions: sum.aiActions + day.aiActions,
      }),
      { checks: 0, fixes: 0, words: 0, aiActions: 0 },
    )
    const active = (day: InsightDay | undefined) => Boolean(day && day.checks + day.fixes + day.aiActions > 0)
    let streakDays = 0
    for (let offset = 0; offset < 366; offset += 1) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
      const day = this.data.insights[localDayKey(date)]
      if (active(day)) {
        streakDays += 1
      } else if (offset === 0) {
        // Today may not have started yet; a streak from yesterday is still alive.
        continue
      } else {
        break
      }
    }
    return { days, totals, streakDays }
  }
}
