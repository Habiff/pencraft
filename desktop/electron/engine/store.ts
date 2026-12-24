// Settings, encrypted API key and activity history, stored under userData.

import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  AccountInfo,
  AccountProvider,
  CustomConfigPublic,
  CustomConfigRequest,
  EngineMode,
  HistoryItem,
  ModelPresetKey,
  Settings,
  SettingsPatch,
} from '../../shared/types'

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

  constructor(userDataDir: string, defaultEnabledLanguages: string[], crypto: KeyCrypto) {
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
      personalDictionary: [],
      showFloatingPill: true,
      showInlineUnderlines: true,
      tourCompleted: false,
    }
    this.data = { settings: { ...this.defaults }, custom: null, account: null, history: [], extensionToken: this.newToken() }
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
      this.data = { settings, custom: validCustom, account: validAccount, history, extensionToken }
    } catch {
      // Corrupt file: keep a backup and start fresh.
      try {
        renameSync(this.file, `${this.file}.broken`)
      } catch {
        // ignore
      }
      this.data = { settings: { ...this.defaults }, custom: null, account: null, history: [], extensionToken: this.newToken() }
      this.save()
    }
  }

  private save() {
    const temp = `${this.file}.tmp`
    writeFileSync(temp, JSON.stringify(this.data, null, 2), 'utf8')
    renameSync(temp, this.file)
  }

  getSettings(): Settings {
    return {
      ...this.data.settings,
      enabledLanguages: [...this.data.settings.enabledLanguages],
      pausedApps: [...this.data.settings.pausedApps],
      personalDictionary: [...this.data.settings.personalDictionary],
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
}
