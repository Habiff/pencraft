// Types shared by the Electron main process, preload bridge and renderers.

export type IssueCategory = 'Spelling' | 'Grammar' | 'Clarity' | 'Style' | 'Tone'
export type IssueSource = 'builtin' | 'ai'

export type ToneKey = 'neutral' | 'confident' | 'friendly' | 'formal' | 'casual' | 'diplomatic' | 'empathetic' | 'direct' | 'optimistic'

export interface ToneScores {
  confident: number
  friendly: number
  formal: number
  casual: number
  diplomatic: number
  empathetic: number
  direct: number
  optimistic: number
}

export interface WritingStats {
  words: number
  characters: number
  charactersNoSpaces: number
  sentences: number
  paragraphs: number
  readingSeconds: number
  speakingSeconds: number
  avgSentenceWords: number
  longSentences: number
  veryLongSentences: number
  passiveVoice: number
  adverbs: number
  cliches: number
  uniqueWords: number
  lexicalDiversity: number
}

export interface WritingAdvisory {
  key: string
  label: string
  detail: string
  count: number
  level: 'good' | 'info' | 'warn'
}

export interface AiStyleSignal {
  label: string
  detail: string
  /** Positive values point toward AI-style text, negative values toward human writing. */
  impact: number
}

export interface AiStyleResult {
  score: number
  label: string
  signals: AiStyleSignal[]
  caveat: string
}

export interface WritingAnalysis {
  stats: WritingStats
  readability: {
    ease: number | null
    grade: number | null
    label: string
  }
  tone: {
    key: ToneKey
    label: string
    confidence: number
    scores: ToneScores
  }
  advisories: WritingAdvisory[]
  aiStyle: AiStyleResult
}

export interface OriginalityMatch {
  start: number
  end: number
  text: string
  words: number
}

export interface OriginalityResult {
  coverage: number
  matches: OriginalityMatch[]
  checkedWords: number
  referenceWords: number
  note: string
}

export type WritingGoal = 'general' | 'academic' | 'business' | 'email' | 'casual' | 'creative'

export interface WritingPreferences {
  categories: IssueCategory[]
  longSentenceWords: number
  goal: WritingGoal
}

export interface StyleRule {
  id: string
  from: string
  to: string
  note: string
}

export interface Snippet {
  id: string
  trigger: string
  expansion: string
  note: string
}

export type VoiceTone =
  | 'match'
  | 'neutral'
  | 'professional'
  | 'friendly'
  | 'confident'
  | 'diplomatic'
  | 'casual'
  | 'direct'
  | 'empathetic'

export interface VoiceProfile {
  documentTone: VoiceTone
  messageTone: VoiceTone
  role: string
  audience: string
  traits: string
  sample: string
}

export interface InsightDay {
  date: string
  checks: number
  fixes: number
  words: number
  aiActions: number
  byCategory: Record<string, number>
}

export interface InsightsSummary {
  days: InsightDay[]
  totals: { checks: number; fixes: number; words: number; aiActions: number }
  streakDays: number
}

export interface Issue {
  id: string
  start: number
  end: number
  original: string
  replacement: string
  category: IssueCategory
  note: string
  source: IssueSource
}

export type EngineMode = 'light' | 'custom' | 'account' | 'offline'
export type ModelPresetKey = 'ollama' | 'lmstudio' | 'llamacpp' | 'api'

export interface CustomConfigRequest {
  preset: ModelPresetKey
  endpoint: string
  model: string
  apiKey: string
  useStoredKey?: boolean
}

export interface CustomConfigPublic {
  preset: ModelPresetKey
  endpoint: string
  model: string
  hasApiKey: boolean
}

export type AdaptiveEffect = 'prefer' | 'suppress' | 'neutral'

/** One learned fix preference. Context is the app name (lowercase) where it was learned. */
export interface AdaptiveEntry {
  context: string
  original: string
  replacement: string
  category: IssueCategory
  accepted: number
  dismissed: number
  updatedAt: number
}

/** Opt-in, local-only learning from accepted and dismissed fixes. Off by default. */
export interface AdaptiveSettings {
  enabled: boolean
  entries: AdaptiveEntry[]
}

/** A single accepted or dismissed fix, recorded only when adaptive learning is on. */
export interface AdaptiveFeedback {
  context: string
  original: string
  replacement: string
  category: IssueCategory
  outcome: 'accepted' | 'dismissed'
}

export interface Settings {
  shortcut: string
  launchAtLogin: boolean
  autoAiOnCapture: boolean
  autoDetectLanguage: boolean
  defaultLanguage: string
  enabledLanguages: string[]
  engineMode: EngineMode
  lightThreads: number
  lightIdleMinutes: number
  liveCheckingEnabled: boolean
  pausedApps: string[]
  /** Timed per-app pauses: app key -> epoch milliseconds. Kept across restarts. */
  pausedUntil: Record<string, number>
  personalDictionary: string[]
  showFloatingPill: boolean
  showInlineUnderlines: boolean
  tourCompleted: boolean
  writingPreferences: WritingPreferences
  styleRules: StyleRule[]
  snippets: Snippet[]
  voice: VoiceProfile
  adaptive: AdaptiveSettings
}

export interface SettingsPatch {
  shortcut?: string
  launchAtLogin?: boolean
  autoAiOnCapture?: boolean
  autoDetectLanguage?: boolean
  defaultLanguage?: string
  enabledLanguages?: string[]
  engineMode?: EngineMode
  lightThreads?: number
  lightIdleMinutes?: number
  liveCheckingEnabled?: boolean
  pausedApps?: string[]
  pausedUntil?: Record<string, number>
  personalDictionary?: string[]
  showFloatingPill?: boolean
  showInlineUnderlines?: boolean
  tourCompleted?: boolean
  writingPreferences?: WritingPreferences
  styleRules?: StyleRule[]
  snippets?: Snippet[]
  voice?: VoiceProfile
  adaptive?: AdaptiveSettings
}

export type LightState = 'unavailable' | 'not-installed' | 'downloading' | 'installing' | 'stopped' | 'starting' | 'ready' | 'error'

export interface LightAiStatus {
  available: boolean
  installed: boolean
  canDownload: boolean
  state: LightState
  detail: string
  modelLabel: string
  modelSizeMB: number
  threads: number
  idleMinutes: number
  downloadProgress: number | null
  downloadReceivedMB: number | null
  downloadTotalMB: number | null
}

/** A model endpoint or AI app that Pencraft found on this PC. */
export interface AiConnector {
  id: string
  name: string
  kind: 'local' | 'key' | 'app'
  provider: string
  endpoint?: string
  model?: string
  models?: string[]
  envVar?: string
  status: 'ready' | 'unverified' | 'app-only'
  detail: string
  docsUrl?: string
}

export interface AiDetectionResult {
  scannedAt: number
  connectors: AiConnector[]
  apps: AiConnector[]
}

export interface LiveRect {
  x: number
  y: number
  width: number
  height: number
}

export interface LiveIssue extends Issue {
  rects: LiveRect[]
}

export type LiveStatus = 'checking' | 'ready' | 'clean' | 'error'

export interface LiveState {
  active: boolean
  available: boolean
  enabled: boolean
  processName: string
  title: string
  hwnd: string
  languageName: string
  issues: LiveIssue[]
  dismissedCount: number
  status: LiveStatus
  aiPending: boolean
  aiLabel: string
  aiFallback?: string
  error: string
  panelOpen: boolean
  activeIssueId: string | null
  /** Issues in the same sentence as the active issue (hover highlight + fix-all). */
  sentenceIssueIds: string[]
  controlRect: LiveRect | null
  clipRect: LiveRect | null
  /** Invalidates a rendered card after any field/suggestion change. */
  correctionTarget: string
  showFloatingPill: boolean
  showInlineUnderlines: boolean
  supportsUnderlines: boolean
  /** Native pill layout: true when hover controls sit to the right of the tile. */
  bubbleFlip?: boolean
}

export interface LiveInfo {
  enabled: boolean
  available: boolean
  pausedApps: string[]
  pausedUntil: Record<string, number>
  activeProcess: string | null
  activeTitle: string | null
  extensionCovered: boolean
}

export interface ExtensionInfo {
  running: boolean
  port: number
  token: string
  connected: boolean
  lastHeartbeat: number | null
  browserUrl: string | null
}

export type UpdateStatus = 'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'ready' | 'installing' | 'error'

/** State of the built-in updater that reads GitHub Releases. */
export interface UpdateState {
  currentVersion: string
  canInstall: boolean
  status: UpdateStatus
  latestVersion: string
  releaseName: string
  notes: string
  releaseUrl: string
  assetName: string
  assetSize: number
  publishedAt: string
  progress: number | null
  downloadedMB: number | null
  totalMB: number | null
  message: string
  error: string
  checkedAt: number | null
}

/** AI providers that support browser sign-in instead of an API key. */
export type AccountProvider = 'copilot' | 'anthropic' | 'openai'

/** Public account details. Tokens never leave the main process. */
export interface AccountInfo {
  provider: AccountProvider
  account: string
  model: string
  models: string[]
}

export type AuthFlow = 'device' | 'browser' | 'code'

export interface AuthPending {
  provider: AccountProvider
  flow: AuthFlow
  userCode: string
  verificationUrl: string
}

export interface AuthUiState {
  pending: AuthPending | null
  error: string
}

export interface TeamsInfo {
  organization: string
  seats: number
  expiresAt: string
  lockedEngine?: EngineMode
  disableUpdater?: boolean
  telemetryFree?: boolean
}

export interface TeamsActivation {
  key: string
  styleGuide?: string
}

export interface AppState {
  cloudAvailable?: boolean
  teamsAvailable?: boolean
  teams?: TeamsInfo
  version: string
  platform: string
  settings: Settings
  shortcutRegistered: boolean
  shortcutError: string | null
  shortcutLabel: string
  light: LightAiStatus
  activeEngineLabel: string
  customConfigured: boolean
  customModel: CustomConfigPublic | null
  account: AccountInfo | null
  auth: AuthUiState
  history: HistoryItem[]
  insights: InsightsSummary
  userDataPath: string
  live: LiveInfo
  extension: ExtensionInfo
}

export interface HistoryItem {
  id: string
  at: number
  languageName: string
  fixes: number
  engineLabel: string
}

export interface LanguagePackInfo {
  id: string
  name: string
  nativeName: string
  bundled: boolean
  builtIn: boolean
  installed: boolean
  enabled: boolean
  downloadable: boolean
  downloading: boolean
  progress: number
  sizeMB: number
  license: string
  sourceUrl: string
  note: string
}

export interface LanguagePackProgress {
  id: string
  progress: number
  state: 'downloading' | 'done' | 'error'
  message?: string
}

export type DetectedLanguageSource = 'auto' | 'manual' | 'fallback'

export interface DetectionResult {
  code: string
  name: string
  confidence: 'high' | 'medium' | 'low'
  source: DetectedLanguageSource
  hasPack: boolean
}

export interface CheckResponse {
  language: DetectionResult
  issues: Issue[]
  notes: string[]
  analysis?: WritingAnalysis
}

export interface AiCheckResponse {
  ok: boolean
  issues: Issue[]
  error?: string
  truncated?: boolean
  durationMs: number
  engineLabel: string
}

export interface ConnectionTestResult {
  models: string[]
  message: string
}

export interface ProviderPreset {
  key: ModelPresetKey
  name: string
  tagline: string
  hint: string
  endpoint: string
  model: string
  note: string
}

/* ----------------------------- Overlay state ----------------------------- */

export type OverlayPhase = 'loading' | 'results' | 'error'
export type OverlayAiState = 'off' | 'pending' | 'done' | 'error'

export interface OverlayState {
  sessionId: number
  phase: OverlayPhase
  original: string
  languageCode: string
  languageName: string
  languageSource: DetectedLanguageSource
  languageHint: string
  issues: Issue[]
  builtinCount: number
  aiState: OverlayAiState
  aiMessage: string
  engineLabel: string
  aiEngineLabel: string
  applyShortcutLabel: string
  errorTitle: string
  errorMessage: string
  canRetry: boolean
  applyError: string
  maxAiChars: number
}

export interface OverlayApplyResult {
  ok: boolean
  error?: string
}
