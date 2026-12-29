// Typed API surface exposed by the preload script on window.pencraft.

import type {
  AccountProvider,
  AiDetectionResult,
  AppState,
  CheckResponse,
  ConnectionTestResult,
  CustomConfigRequest,
  Issue,
  LanguagePackInfo,
  LanguagePackProgress,
  LightAiStatus,
  LiveState,
  OriginalityResult,
  OverlayApplyResult,
  OverlayState,
  SettingsPatch,
  UpdateState,
} from './types'
import type { WritingActionKey } from './writing'

export interface WritingRunInput {
  action: WritingActionKey
  text: string
  instruction?: string
  context?: 'document' | 'message'
}

export interface WritingRunResult {
  ok: boolean
  error?: string
  text?: string
  truncated?: boolean
  durationMs?: number
}

export interface WritingChatInput {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  text?: string
  context?: 'document' | 'message'
}

export interface WritingChatResult {
  ok: boolean
  error?: string
  reply?: string
  durationMs?: number
}

export interface CheckRunResult {
  offline: CheckResponse
  issues: Issue[]
  ai?: {
    ok: boolean
    error?: string
    truncated?: boolean
    durationMs: number
    engineLabel: string
    count: number
  }
}

export interface LanguageListResult {
  ok: boolean
  error?: string
  languages: LanguagePackInfo[]
}

export interface PencraftApi {
  cloud(action: 'signin' | 'balance' | 'checkout', packId?: string): Promise<{
    state: AppState
    account?: { credits: number; packs: { id: string; credits: number; amountCents: number }[] }
  }>
  activateTeams(input: import('./types').TeamsActivation): Promise<AppState>
  getState(): Promise<AppState>
  onState(callback: (state: AppState) => void): () => void
  onNavigate(callback: (tab: string) => void): () => void
  onLightStatus(callback: (status: LightAiStatus) => void): () => void
  updateSettings(patch: SettingsPatch): Promise<{ state: AppState; error?: string }>
  listLanguages(): Promise<LanguagePackInfo[]>
  downloadLanguage(id: string): Promise<LanguageListResult>
  setLanguageEnabled(id: string, enabled: boolean): Promise<LanguageListResult>
  removeLanguage(id: string): Promise<LanguageListResult>
  onLanguageProgress(callback: (progress: LanguagePackProgress) => void): () => void
  onLanguagesChanged(callback: (languages: LanguagePackInfo[]) => void): () => void
  lightStart(): Promise<{ ok: boolean; error?: string; state: AppState }>
  lightStop(): Promise<{ state: AppState }>
  lightDownload(): Promise<{ ok: boolean; error?: string; state: AppState }>
  lightCancelDownload(): Promise<{ state: AppState }>
  lightRemove(): Promise<{ ok: boolean; error?: string; state: AppState }>
  account: {
    start(provider: AccountProvider): Promise<{ ok: boolean; error?: string }>
    complete(provider: AccountProvider, code: string): Promise<{ ok: boolean; error?: string }>
    cancel(): Promise<{ ok: boolean }>
    signOut(): Promise<{ state: AppState }>
    setModel(model: string): Promise<{ state: AppState; error?: string }>
    use(): Promise<{ state: AppState; error?: string }>
  }
  openAccessibilitySettings(): Promise<boolean>
  detectAi(): Promise<AiDetectionResult>
  useConnector(id: string): Promise<{ ok: boolean; error?: string; state?: AppState }>
  testCustom(config: CustomConfigRequest): Promise<{ ok: boolean; message: string; models?: string[] }>
  saveCustom(config: CustomConfigRequest): Promise<{ ok: boolean; error?: string; state?: AppState }>
  clearCustomKey(): Promise<{ state: AppState }>
  regenerateExtensionToken(): Promise<{ state: AppState }>
  openExtensionFolder(): Promise<{ ok: boolean; error?: string }>
  updates: {
    getState(): Promise<UpdateState>
    onState(callback: (state: UpdateState) => void): () => void
    check(): Promise<UpdateState>
    download(): Promise<UpdateState>
    cancel(): Promise<UpdateState>
    install(): Promise<UpdateState>
  }
  checkText(input: { text: string; language?: string; allowAi: boolean }): Promise<CheckRunResult>
  writing: {
    run(input: WritingRunInput): Promise<WritingRunResult>
    chat(input: WritingChatInput): Promise<WritingChatResult>
    originality(text: string, references: string): Promise<OriginalityResult>
    recordFixes(count: number, category?: string): Promise<{ ok: boolean }>
  }
  openExternal(url: string): Promise<void>
  openDataFolder(): Promise<void>
  live: {
    getState(): Promise<LiveState>
    onState(callback: (state: LiveState) => void): () => void
    onPanelState(callback: (state: LiveState | null) => void): () => void
    accept(issueId: string, cid?: string, expected?: { start: number; end: number; original: string; replacement: string; correctionTarget?: string }): Promise<{ ok: boolean; error?: string; text?: string }>
    acceptSentence(issueId: string, cid?: string, expected?: { start: number; end: number; original: string; replacement: string; correctionTarget?: string }): Promise<{ ok: boolean; error?: string; count?: number; text?: string }>
    dismiss(issueId: string): Promise<{ ok: boolean }>
    addToDictionary(issueId: string): Promise<{ ok: boolean; error?: string }>
    hover(issueId: string | null): void
    openPanel(): void
    closePanel(): void
    setCardActive(issueId: string | null): void
    trace(cid: string, scope: string, event: string, data?: Record<string, unknown>): void
  }
  bubble: {
    dragStart(): Promise<{ ok: boolean }>
    dragEnd(): Promise<{ moved: boolean }>
    setInteractive(on: boolean): void
    open(): void
    menu(): void
    pauseApp(): void
  }
  assist: {
    getState(): Promise<AssistState>
    onState(callback: (state: AssistState) => void): () => void
    onOpened(callback: () => void): () => void
    focusInput(): void
    close(): void
    resize(height: number): void
    openSettings(): void
    generate(input: { instruction: string; useText: boolean }): Promise<{ ok: boolean; text?: string; engine?: string; error?: string }>
    insert(input: { text: string; mode: 'replace' | 'insert' }): Promise<{ ok: boolean; error?: string }>
  }
  overlay: {
    getState(): Promise<OverlayState | null>
    onState(callback: (state: OverlayState) => void): () => void
    apply(selectedIds: string[]): Promise<OverlayApplyResult>
    setSelection(selectedIds: string[]): void
    copy(selectedIds: string[]): Promise<{ ok: boolean; error?: string }>
    close(): Promise<void>
    retry(): Promise<void>
    recheck(): Promise<void>
  }
}

export interface AssistState {
  live: LiveState | null
  appName: string
  text: string
  aiReady: boolean
  aiLabel: string
}

export type ConnectionResult = ConnectionTestResult
