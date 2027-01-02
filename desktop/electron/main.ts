import { cloudAccount, cloudOrigin, cloudSignIn } from './cloud'
import { initTrace, setActionCid, trace } from './trace'
// Pencraft desktop main process.
// Owns the tray, global shortcut, overlay, settings, language packs and
// local AI. Text goes only to the model endpoint the user chooses.

import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  screen,
  shell,
  systemPreferences,
  Tray,
} from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PencraftApi } from '../shared/api'
import { fixedSentenceText, sentenceIssues } from '../shared/sentence.js'
import {
  placeBadgeAt,
  placeBadgeOutsideField,
  type BadgePad,
  type BadgePlacement,
  type BadgePlacementOptions,
  type BadgeRect,
  type BadgeSide,
} from '../shared/badge-placement'
import {
  formatAccelerator,
  isOverlayReservedAccelerator,
  isValidAccelerator,
  OVERLAY_APPLY_ACCELERATOR,
  OVERLAY_CLOSE_ACCELERATOR,
} from '../shared/accelerator'
import type {
  AccountProvider,
  AppState,
  AuthPending,
  CheckResponse,
  CustomConfigRequest,
  DetectionResult,
  EngineMode,
  ExtensionInfo,
  HistoryItem,
  Issue,
  LanguagePackInfo,
  LanguagePackProgress,
  LightAiStatus,
  LiveInfo,
  LiveRect,
  LiveState,
  ModelPresetKey,
  OverlayAiState,
  OverlayApplyResult,
  OverlayPhase,
  OverlayState,
  Settings,
  SettingsPatch,
  UpdateState,
} from '../shared/types'
import { BuiltinChecker, type CheckOptions } from './engine/checker'
import { CATALOG_BY_ID, DEFAULT_ENABLED_LANGUAGES, languageName } from './engine/catalog'
import { detectLanguage } from './engine/detection'
import { warmEnglishEngine } from './engine/english'
import { LanguageManager } from './engine/language-manager'
import { LightAiManager } from './engine/light-ai'
import { LightAiInstaller } from './engine/light-ai-installer'
import { detectAiConnectors, getCachedConnector } from './engine/ai-detect'
import {
  AccountAuth,
  accountEndpoint,
  accountNeedsRefresh,
  accountProviderName,
  isAccountProvider,
  refreshAccountTokens,
} from './engine/ai-auth'
import {
  applyIssues,
  MAX_AI_CHARS,
  mergeIssues,
  normalizeBaseUrl,
  proofreadWithLlm,
  testConnection,
  type ChatTurn,
  type LlmEndpoint,
} from './engine/llm'
import { checkOriginality } from './engine/originality'
import { countWords } from './engine/text-utils'
import { chatWithAi, runWritingTask } from './engine/writing'
import { isWritingActionKey } from '../shared/writing'
import {
  activePausedUntil,
  clearTimedPause,
  formatPauseRemaining,
  isTimedPaused,
  normalizePauseKey,
  PAUSE_HOUR_MS,
  pauseRemainingMs,
  setTimedPause,
} from './pause'
import { Store, type KeyCrypto } from './engine/store'
import { migrateLegacySecrets, type SecretCipher } from './credential-migration'
import { WindowsHelper, type HelperResult } from './helper'
import { MacClient, MacHelper } from './mac'
import { UiaClient } from './uia'
import { LiveSession } from './live-session'
import { ExtensionBridge } from './extension-bridge'
import { UpdateManager } from './updater'
import { createTeams, type TeamsModule } from './teams'

const __dirname = dirname(fileURLToPath(import.meta.url))
const APP_ID = 'com.pencraft.desktop'
const APP_NAME = 'Pencraft'
const TITLE_BAR_HEIGHT = 40
const FALLBACK_ACCELERATOR = 'CommandOrControl+Shift+Space'
const OVERLAY_WIDTH = 480
const OVERLAY_MAX_HEIGHT = 680
const UI_AUTO_CLOSE_MS = 180_000

app.setName(APP_NAME)
if (process.platform === 'win32') app.setAppUserModelId(APP_ID)

const resourcesDir = app.isPackaged ? process.resourcesPath : join(__dirname, '..', 'resources')
const rendererDir = join(__dirname, 'renderer')
const helperPath = app.isPackaged ? join(process.resourcesPath, 'win-helper.ps1') : join(__dirname, 'resources', 'win-helper.ps1')
const trayIconPath = app.isPackaged ? join(process.resourcesPath, 'tray.png') : join(resourcesDir, 'tray.png')
const appIconPath = app.isPackaged ? join(process.resourcesPath, 'icon.ico') : join(resourcesDir, 'icon.ico')
const sidecarPath = app.isPackaged ? join(process.resourcesPath, 'pencraft-uia.exe') : join(resourcesDir, 'pencraft-uia.exe')
const uiaTracePath = initTrace(app.getPath('userData'))
if (uiaTracePath) process.env.PENCRAFT_UIA_TRACE = uiaTracePath
const macWatchPath = app.isPackaged ? join(process.resourcesPath, 'mac-watch.js') : join(__dirname, '..', 'electron', 'mac-watch.js')
const macCommandPath = app.isPackaged ? join(process.resourcesPath, 'mac-command.js') : join(__dirname, '..', 'electron', 'mac-command.js')

interface OverlaySession {
  id: number
  phase: OverlayPhase
  hwnd: string
  clipboardBefore: string | null
  original: string
  language: DetectionResult
  languageHint: string
  builtinIssues: Issue[]
  aiIssues: Issue[]
  issues: Issue[]
  selectedIds: Set<string>
  aiState: OverlayAiState
  aiMessage: string
  engineLabel: string
  aiEngineLabel: string
  errorTitle: string
  errorMessage: string
  canRetry: boolean
  applyError: string
  timer: NodeJS.Timeout | null
}

let store: Store
let languages: LanguageManager
let checker: BuiltinChecker
let teams: TeamsModule
let light: LightAiManager
let helper: WindowsHelper | MacHelper
let installer: LightAiInstaller
let uia: UiaClient | MacClient
let live: LiveSession
let bridge: ExtensionBridge
let updates: UpdateManager
let accountAuth: AccountAuth
let pendingAuth: AuthPending | null = null
let authError = ''
let accessibilityPrompted = false
let dashboardWin: BrowserWindow | null = null
let overlayWin: BrowserWindow | null = null
let overlayLoad: Promise<void> | null = null
let overlayReady = false
let tray: Tray | null = null
let overlaySession: OverlaySession | null = null
let sessionCounter = 0
let captureInProgress = false
let applyInProgress = false
let isQuitting = false
let shortcutRegistered = false
let shortcutError: string | null = null
let activeShortcut: string | null = null
let overlayShortcutsRegistered = false
let trayRefreshTimer: NodeJS.Timeout | null = null

function formatShortcut(accelerator: string): string {
  return formatAccelerator(accelerator, process.platform === 'darwin')
}

function makeCrypto(): KeyCrypto & SecretCipher {
  return {
    canEncrypt(): boolean {
      return safeStorage.isEncryptionAvailable()
    },
    encrypt(value: string): string {
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('Secure storage is unavailable. Unlock your system keychain before saving credentials.')
      }
      return `enc:${safeStorage.encryptString(value).toString('base64')}`
    },
    decrypt(value: string): string {
      if (value.startsWith('enc:')) {
        if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is locked.')
        return safeStorage.decryptString(Buffer.from(value.slice(4), 'base64'))
      }
      // Legacy fallback stays read-only so existing credentials still work when
      // the keychain is locked. migrateLegacySecrets upgrades them when it is not.
      if (value.startsWith('b64:')) return Buffer.from(value.slice(4), 'base64').toString('utf8')
      return ''
    },
  }
}

function getLightStatus(): LightAiStatus {
  return light.getStatus()
}

function engineLabelForSettings(settings: Settings): string {
  if (settings.engineMode === 'light') {
    return light.available ? 'Light AI' : 'Built-in checks'
  }
  if (settings.engineMode === 'custom') {
    const custom = store.getCustomPublic()
    return custom ? `Custom · ${custom.model}` : 'Built-in checks'
  }
  if (settings.engineMode === 'account') {
    const account = store.getAccountPublic()
    return account ? `${accountProviderName(account.provider)} · ${account.model}` : 'Built-in checks'
  }
  return 'Built-in checks'
}

function getAppState(): AppState {
  const settings = store.getSettings()
  return {
    cloudAvailable: Boolean(cloudOrigin()),
    teamsAvailable: teams.available,
    teams: teams.info(),
    version: app.getVersion(),
    platform: process.platform,
    settings,
    shortcutRegistered,
    shortcutError,
    shortcutLabel: formatShortcut(settings.shortcut),
    light: getLightStatus(),
    activeEngineLabel: engineLabelForSettings(settings),
    customConfigured: Boolean(store.getCustomPublic()),
    customModel: store.getCustomPublic(),
    account: store.getAccountPublic(),
    auth: { pending: pendingAuth, error: authError },
    history: store.getHistory(),
    insights: store.getInsights(),
    userDataPath: app.getPath('userData'),
    live: buildLiveInfo(),
    extension: buildExtensionInfo(),
  }
}

function liveHelperAvailable(): boolean {
  if (!uia?.running) return false
  if (uia instanceof MacClient) return uia.accessibilityTrusted
  return true
}

function buildLiveInfo(): LiveInfo {
  const settings = store.getSettings()
  const state = live?.getState() ?? null
  return {
    enabled: settings.liveCheckingEnabled,
    available: liveHelperAvailable(),
    pausedApps: [...settings.pausedApps],
    pausedUntil: activePausedUntil(settings.pausedUntil),
    activeProcess: state?.active ? state.processName : null,
    activeTitle: state?.active ? state.title : null,
    extensionCovered: Boolean(state?.active && bridge?.isExtensionCovered(state.processName)),
  }
}

function buildExtensionInfo(): ExtensionInfo {
  const status = bridge?.getStatus() ?? { running: false, port: 0, connected: false, lastHeartbeat: null, browserUrl: null }
  return { ...status, token: store.getExtensionToken() }
}

function broadcastState() {
  const state = getAppState()
  for (const win of [dashboardWin, overlayWin]) {
    if (win && !win.isDestroyed()) win.webContents.send('app:state', state)
  }
}

// Insights: count only new words added to checked text. A pause in typing that
// rechecks the same draft adds nothing, and state broadcasts are throttled so
// auto-checks do not flood the renderer.
let lastCheckedWordsText = ''
let lastCheckBroadcastAt = 0

function recordCheckedWords(text: string): void {
  const trimmed = text.trim()
  if (!trimmed || trimmed === lastCheckedWordsText) return
  const words = countWords(trimmed)
  let added = words
  if (lastCheckedWordsText) {
    const previous = lastCheckedWordsText
    let prefix = 0
    const max = Math.min(previous.length, trimmed.length)
    while (prefix < max && previous.charCodeAt(prefix) === trimmed.charCodeAt(prefix)) prefix += 1
    if (prefix >= previous.length * 0.5 || trimmed.includes(previous) || previous.includes(trimmed)) {
      added = Math.max(0, words - countWords(previous))
    }
  }
  lastCheckedWordsText = trimmed
  if (added <= 0) return
  store.recordCheck(added)
  const now = Date.now()
  if (now - lastCheckBroadcastAt >= 8000) {
    lastCheckBroadcastAt = now
    broadcastState()
  }
}

let lastUpdateStatus = ''

function broadcastUpdateState(state: UpdateState) {
  for (const win of [dashboardWin, overlayWin]) {
    if (win && !win.isDestroyed()) win.webContents.send('update:state', state)
  }
  if (state.status !== lastUpdateStatus) {
    lastUpdateStatus = state.status
    scheduleTrayRefresh()
  }
}

function scheduleTrayRefresh() {
  if (trayRefreshTimer) clearTimeout(trayRefreshTimer)
  trayRefreshTimer = setTimeout(() => {
    trayRefreshTimer = null
    refreshTrayMenu()
  }, 45)
}

function refreshTrayMenu() {
  if (!tray) return
  const settings = store.getSettings()
  const lightStatus = getLightStatus()
  const lightText = !lightStatus.installed
    ? 'Light AI: not downloaded'
    : lightStatus.state === 'ready'
      ? 'Light AI: ready (CPU only)'
      : lightStatus.state === 'starting'
        ? 'Light AI: starting…'
        : lightStatus.state === 'error'
          ? 'Light AI: needs attention'
          : lightStatus.state === 'downloading' || lightStatus.state === 'installing'
            ? 'Light AI: downloading…'
            : 'Light AI: sleeping'
  const liveState = live?.getState()
  const currentProcess = liveState?.active ? liveState.processName.toLowerCase() : ''
  const currentName = liveState?.active ? appLabel(liveState.processName) : ''
  const currentRemaining = currentProcess ? pauseRemainingMs(settings.pausedUntil, currentProcess) : 0
  const currentPaused = Boolean(currentProcess) && (settings.pausedApps.includes(currentProcess) || currentRemaining > 0)
  const updateState = updates?.getState()
  const updateNotice = updateState?.status === 'available' && updateState.latestVersion
    ? `Update ${updateState.latestVersion} is available — open Settings to download it.`
    : updateState?.status === 'ready' && updateState.latestVersion
      ? `Update ${updateState.latestVersion} is ready — open Settings to install it.`
      : ''
  const menu = Menu.buildFromTemplate([
    { label: 'Open Pencraft', click: () => showDashboard() },
    ...(updateNotice ? [{ label: updateNotice, click: () => navigateDashboard('settings') }] : []),
    {
      label: 'Pause live checking',
      type: 'checkbox',
      checked: !settings.liveCheckingEnabled,
      click: () => setLiveChecking(!store.getSettings().liveCheckingEnabled),
    },
    {
      label: currentName
        ? `Pause for ${currentName}${currentRemaining > 0 ? ` (${formatPauseRemaining(currentRemaining)} left)` : ''}`
        : 'Pause for this app',
      type: 'checkbox',
      checked: currentPaused,
      enabled: Boolean(currentName),
      click: () => togglePauseCurrentApp(),
    },
    { type: 'separator' },
    {
      label: `Check selected text  (${formatShortcut(settings.shortcut)})`,
      enabled: process.platform === 'win32' || process.platform === 'darwin',
      click: () => void triggerCapture(),
    },
    { type: 'separator' },
    { label: lightText, enabled: false },
    {
      label: 'Languages…',
      click: () => navigateDashboard('languages'),
    },
    {
      label: 'AI settings…',
      click: () => navigateDashboard('ai'),
    },
    { type: 'separator' },
    {
      label: 'Quit Pencraft',
      click: () => {
        isQuitting = true
        app.quit()
      },
    },
  ])
  tray.setContextMenu(menu)
  tray.setToolTip(`${APP_NAME} — ${settings.liveCheckingEnabled ? 'live checking on' : 'live checking paused'}${updateNotice ? ` — ${updateNotice}` : ''}`)
}

function setLiveChecking(enabled: boolean) {
  store.updateSettings({ liveCheckingEnabled: enabled })
  live?.refreshSettings()
  broadcastState()
  scheduleTrayRefresh()
}

function togglePauseCurrentApp() {
  const state = live?.getState()
  if (!state?.active) return
  const proc = state.processName.toLowerCase()
  const timedKey = normalizePauseKey(proc)
  const settings = store.getSettings()
  const timed = pauseRemainingMs(settings.pausedUntil, proc) > 0
  const paused = settings.pausedApps.includes(proc) || (Boolean(timedKey) && settings.pausedApps.includes(timedKey))
  if (paused || timed) {
    const patch: SettingsPatch = {
      pausedApps: settings.pausedApps.filter((item) => item !== proc && item !== timedKey),
    }
    if (timed) patch.pausedUntil = clearTimedPause(settings.pausedUntil, proc)
    store.updateSettings(patch)
    if (timedKey) clearPauseExpiry(timedKey)
  } else {
    store.updateSettings({ pausedApps: [...settings.pausedApps, proc] })
  }
  live?.refreshSettings()
  broadcastState()
  scheduleTrayRefresh()
}

function preloadPath(): string {
  return join(__dirname, 'preload.cjs')
}

function secureWebPreferences() {
  return {
    preload: preloadPath(),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
  }
}

function openExternalSafe(url: string) {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') void shell.openExternal(url)
  } catch {
    // Ignore malformed links.
  }
}

function hardenWindow(win: BrowserWindow) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL()
    if (url !== current && !url.startsWith('file://')) {
      event.preventDefault()
      openExternalSafe(url)
    } else if (url !== current) {
      event.preventDefault()
    }
  })
}

function createDashboardWindow(showOnReady: boolean) {
  const win = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 980,
    minHeight: 660,
    show: false,
    title: APP_NAME,
    backgroundColor: '#f7f8f5',
    icon: existsSync(appIconPath) ? appIconPath : undefined,
    autoHideMenuBar: true,
    // No native title bar. The app draws to the top edge; the header strip and the
    // sidebar top are drag regions. Windows keeps its own minimize, maximize and
    // close buttons (with snap layouts) drawn in the app colors; macOS keeps the
    // traffic lights inset in the sidebar.
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 18, y: 18 } }
      : { titleBarOverlay: { color: '#f7f8f5', symbolColor: '#111413', height: TITLE_BAR_HEIGHT } }),
    webPreferences: secureWebPreferences(),
  })
  hardenWindow(win)
  win.once('ready-to-show', () => {
    if (showOnReady) {
      win.show()
      win.focus()
    }
  })
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => {
    if (dashboardWin === win) dashboardWin = null
  })
  void win.loadFile(join(rendererDir, 'dashboard.html'))
  dashboardWin = win
  return win
}

function showDashboard() {
  if (!dashboardWin || dashboardWin.isDestroyed()) {
    createDashboardWindow(true)
    return
  }
  if (dashboardWin.isMinimized()) dashboardWin.restore()
  dashboardWin.show()
  dashboardWin.focus()
}

function navigateDashboard(tab: 'languages' | 'ai' | 'settings' | 'home') {
  const existing = dashboardWin && !dashboardWin.isDestroyed() && !dashboardWin.webContents.isLoading()
  showDashboard()
  const target = dashboardWin
  if (!target) return
  const send = () => {
    if (!target.isDestroyed()) target.webContents.send('app:navigate', tab)
  }
  if (existing) send()
  else setTimeout(send, 900)
}

function createTray() {
  let image = nativeImage.createEmpty()
  if (existsSync(trayIconPath)) {
    image = nativeImage.createFromPath(trayIconPath)
  }
  tray = new Tray(image)
  tray.on('click', () => showDashboard())
  tray.on('double-click', () => showDashboard())
  refreshTrayMenu()
}

function applyLoginSetting(enabled: boolean) {
  if (!app.isPackaged) return
  try {
    if (process.platform === 'win32') {
      app.setLoginItemSettings({ openAtLogin: enabled, path: process.execPath, args: ['--hidden'] })
    } else if (process.platform === 'darwin') {
      app.setLoginItemSettings({ openAtLogin: enabled })
    }
  } catch {
    // Login items are optional; never block startup.
  }
}

async function initServices(): Promise<void> {
  const macClient = process.platform === 'darwin' ? new MacClient(macWatchPath, macCommandPath) : null
  helper = macClient ? new MacHelper(macClient) : new WindowsHelper(helperPath)
  light = new LightAiManager(resourcesDir, app.getPath('userData'))
  teams = await createTeams(app.getPath('userData'))
  const crypto = makeCrypto()
  // Upgrade legacy base64 secrets before the Store reads them. Counts only are
  // logged; values never reach the log, the renderer or a temporary plain file.
  try {
    const migration = migrateLegacySecrets(join(app.getPath('userData'), 'settings.json'), crypto)
    if (migration.status === 'migrated') {
      console.log(`Upgraded ${migration.migrated} saved credential${migration.migrated === 1 ? '' : 's'} to secure storage.`)
    } else if (migration.status === 'error') {
      console.warn('Saved credentials could not be upgraded to secure storage. Existing settings were left unchanged.')
    }
  } catch {
    console.warn('Saved credentials could not be upgraded to secure storage. Existing settings were left unchanged.')
  }
  store = new Store(app.getPath('userData'), DEFAULT_ENABLED_LANGUAGES, crypto, () => teams.info())
  languages = new LanguageManager(resourcesDir, app.getPath('userData'))
  checker = new BuiltinChecker(languages, teams)
  installer = new LightAiInstaller(light)

  // Remove enabled ids that no longer exist in the catalog.
  let settings = store.getSettings()
  const validEnabled = settings.enabledLanguages.filter((id) => CATALOG_BY_ID.has(id))
  if (validEnabled.length !== settings.enabledLanguages.length) {
    settings = store.updateSettings({ enabledLanguages: validEnabled })
  }
  if (settings.engineMode === 'custom' && !store.getCustomPublic()) {
    settings = store.updateSettings({ engineMode: light.available ? 'light' : 'offline' })
  }
  if (settings.engineMode === 'account' && !store.getAccountPublic()) {
    settings = store.updateSettings({ engineMode: light.available ? 'light' : 'offline' })
  }

  // Live assistant: UIA sidecar (Windows), JXA watcher (macOS), live session and browser extension bridge.
  uia = macClient ?? new UiaClient(sidecarPath)
  bridge = new ExtensionBridge({
    getToken: () => store.getExtensionToken(),
    liveEnabled: () => store.getSettings().liveCheckingEnabled,
    checkOffline: (text) => runBuiltinCheck(text),
    checkAi: async (text) => {
      if (!['light', 'custom', 'account'].includes(store.getSettings().engineMode)) return null
      try {
        const endpoint = await resolveAiEndpoint()
        if (!endpoint) return null
        const result = await proofreadWithLlm(text, endpoint, { maxChars: MAX_AI_CHARS })
        return { issues: result.issues, engineLabel: endpoint.label }
      } catch (error) {
        return { issues: [], engineLabel: '', error: error instanceof Error ? error.message : 'The AI check did not finish.' }
      }
    },
    addDictionaryWord: (word) => {
      const list = store.addDictionaryWord(word)
      live?.refreshSettings()
      broadcastState()
      return list
    },
    getDictionary: () => [...store.getSettings().personalDictionary, ...teams.dictionary()],
    getSnippets: () => store.getSettings().snippets,
    recordFix: (count, category) => store.recordFixes(count, category),
    write: (instruction, text) => writeForBubble(instruction, text),
  })
  uia.on('focus_changed', p => {
    activeFieldId = typeof p.fieldId === 'string' ? p.fieldId : ''
    activeFieldWindow = typeof p.hwnd === 'string' ? p.hwnd : ''
  })
  uia.on('ready', () => {
    // A restarted helper starts without a hold; restore it if a card or writer is open.
    fieldHoldSent = null
    void syncFieldHold()
  })
  live = new LiveSession({
    uia,
    getSettings: () => store.getSettings(),
    checkOffline: (text) => runBuiltinCheck(text),
    resolveAiEndpoint: async () => ['light', 'custom', 'account'].includes(store.getSettings().engineMode) ? resolveAiEndpoint() : null,
    isExtensionCovered: (processName) => Boolean(bridge?.isExtensionCovered(processName)) || isTempPaused(processName),
    addDictionaryWord: (word) => {
      const list = store.addDictionaryWord(word)
      broadcastState()
      return list
    },
    recordFeedback: (event) => {
      store.recordAdaptiveFeedback(event)
      broadcastState()
    },
    onState: (state) => handleLiveState(state),
  })
  bridge.onChange = () => {
    live?.handleExternalChange()
    const info = buildExtensionInfo()
    const key = `${info.connected}|${info.port}|${info.browserUrl ?? ''}`
    if (key !== lastExtensionKey) {
      lastExtensionKey = key
      broadcastState()
    }
  }
  void bridge.start().catch(() => undefined)
  accountAuth = new AccountAuth({
    openExternal: (url) => openExternalSafe(url),
    onTokens: (tokens) => {
      store.saveAccount({
        provider: tokens.provider,
        account: tokens.account,
        model: tokens.model,
        models: tokens.models,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        accountId: tokens.accountId,
      })
      pendingAuth = null
      authError = ''
      light.stop('Turned off. Starts again if you switch back to Light AI.')
      live?.refreshSettings()
      broadcastState()
      scheduleTrayRefresh()
    },
    onState: (pending, error) => {
      pendingAuth = pending
      authError = error
      broadcastState()
    },
  })
  updates = new UpdateManager({
    currentVersion: app.getVersion(),
    appIsPackaged: app.isPackaged,
    platform: process.platform,
    downloadDir: app.getPath('temp'),
    onState: (state) => broadcastUpdateState(state),
    quit: () => app.quit(),
  })
  if (app.isPackaged) {
    // Quiet check soon after launch; a failure stays hidden until the user asks.
    setTimeout(() => {
      if (!isQuitting && !teams.info()?.disableUpdater) void updates.check({ silent: true }).catch(() => undefined)
    }, 6000)
  }
  uia.configure({ ownPids: [process.pid], ignoredProcesses: [app.isPackaged ? 'pencraft.exe' : 'electron.exe'] })
  if (macClient) {
    macClient.on('permission', (payload) => {
      const trusted = payload.trusted === true
      live?.setAvailable(trusted)
      if (!trusted && store.getSettings().liveCheckingEnabled && !accessibilityPrompted) {
        accessibilityPrompted = true
        try {
          systemPreferences.isTrustedAccessibilityClient(true)
        } catch {
          // The prompt is optional; the Settings button opens the pane directly.
        }
      }
      broadcastState()
    })
    macClient.on('exit', () => {
      live?.setAvailable(false)
      broadcastState()
    })
  }
  void uia
    .start()
    .then((ok) => {
      if (!macClient) live?.setAvailable(ok)
    })
    .catch(() => undefined)

  light.configure(settings.lightThreads, settings.lightIdleMinutes)
  light.setListener(() => {
    scheduleTrayRefresh()
    const status = getLightStatus()
    for (const win of [dashboardWin, overlayWin]) {
      if (win && !win.isDestroyed()) win.webContents.send('ai:status', status)
    }
    broadcastState()
  })
  applyLoginSetting(settings.launchAtLogin)
  applyShortcut(settings.shortcut)

  const enEnabled = settings.enabledLanguages.includes('en') || settings.enabledLanguages.includes('en-GB')
  if (enEnabled) void warmEnglishEngine().catch(() => undefined)
  if (settings.engineMode === 'light' && light.available) {
    void light.ensureStarted(settings.lightThreads, settings.lightIdleMinutes).catch(() => undefined)
  }
}

/* ------------------------------ Shortcuts ------------------------------ */

function applyShortcut(next: string): { ok: boolean; error?: string } {
  if (!isValidAccelerator(next)) {
    shortcutError = 'That shortcut is not supported. Add Ctrl or Alt, then a letter, number, Space, F-key or punctuation key.'
    return { ok: false, error: shortcutError }
  }
  if (isOverlayReservedAccelerator(next)) {
    shortcutError = 'Ctrl + Shift + Enter and Ctrl + Shift + Backspace are reserved while the overlay is open. Pick a different shortcut.'
    return { ok: false, error: shortcutError }
  }
  const previous = activeShortcut && shortcutRegistered ? activeShortcut : null
  if (previous) {
    try {
      globalShortcut.unregister(previous)
    } catch {
      // ignore
    }
    shortcutRegistered = false
  }
  let ok = false
  let error: string | null = null
  try {
    ok = globalShortcut.register(next, () => {
      void triggerCapture()
    })
  } catch (caught) {
    error = caught instanceof Error ? caught.message : null
  }
  if (ok) {
    activeShortcut = next
    shortcutRegistered = true
    shortcutError = null
    scheduleTrayRefresh()
    return { ok: true }
  }
  shortcutError = error
    ? `The system did not allow ${formatShortcut(next)}: ${error}`
    : `The system did not allow ${formatShortcut(next)}. Another app may already use it. Try a different shortcut.`
  if (previous && previous !== next) {
    try {
      if (globalShortcut.register(previous, () => void triggerCapture())) {
        shortcutRegistered = true
        activeShortcut = previous
      }
    } catch {
      // The old shortcut could not be restored either.
    }
  }
  scheduleTrayRefresh()
  return { ok: false, error: shortcutError }
}

function registerOverlayShortcuts(): boolean {
  if (overlayShortcutsRegistered) return true
  let closeOk = false
  let applyOk = false
  try {
    closeOk = globalShortcut.register(OVERLAY_CLOSE_ACCELERATOR, () => {
      if (overlaySession) void closeOverlay()
    })
    applyOk = globalShortcut.register(OVERLAY_APPLY_ACCELERATOR, () => {
      if (overlaySession && overlaySession.phase === 'results' && overlaySession.selectedIds.size > 0) {
        void applySelected([...overlaySession.selectedIds])
      } else if (overlaySession && overlaySession.phase === 'results' && overlaySession.issues.length === 0) {
        void closeOverlay()
      }
    })
  } catch {
    // Handled by the return checks below.
  }
  if (closeOk && applyOk) {
    overlayShortcutsRegistered = true
    return true
  }
  // Another app may own one of the keys; do not advertise or leave half registered.
  try {
    if (closeOk) globalShortcut.unregister(OVERLAY_CLOSE_ACCELERATOR)
    if (applyOk) globalShortcut.unregister(OVERLAY_APPLY_ACCELERATOR)
  } catch {
    // ignore
  }
  overlayShortcutsRegistered = false
  return false
}

function unregisterOverlayShortcuts() {
  if (!overlayShortcutsRegistered) return
  try {
    globalShortcut.unregister(OVERLAY_APPLY_ACCELERATOR)
    globalShortcut.unregister(OVERLAY_CLOSE_ACCELERATOR)
  } catch {
    // ignore
  }
  overlayShortcutsRegistered = false
}

/* ------------------------------- Overlay ------------------------------- */

function ensureOverlayWindow(): Promise<BrowserWindow> {
  if (overlayWin && !overlayWin.isDestroyed() && overlayReady) return Promise.resolve(overlayWin)
  if (overlayLoad) return overlayLoad.then(() => overlayWin as BrowserWindow)
  overlayReady = false
  const win = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: 620,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    acceptFirstMouse: true,
    alwaysOnTop: true,
    hasShadow: false,
    roundedCorners: false,
    title: 'Pencraft',
    webPreferences: { ...secureWebPreferences(), backgroundThrottling: false },
  } as Electron.BrowserWindowConstructorOptions)
  hardenWindow(win)
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      hideOverlayWindow()
    }
  })
  win.on('closed', () => {
    if (overlayWin === win) {
      overlayWin = null
      overlayReady = false
    }
  })
  overlayWin = win
  overlayLoad = new Promise<void>((resolve) => {
    win.once('ready-to-show', () => resolve())
    win.webContents.once('did-finish-load', () => {
      overlayReady = true
      resolve()
    })
    void win.loadFile(join(rendererDir, 'overlay.html'))
  }).then(() => {
    overlayLoad = null
  })
  return overlayLoad.then(() => win)
}

/* ----------------------------- Live windows ----------------------------- */

const PILL_SIZE = 36
const BUBBLE_WIN_W = 112
const BUBBLE_WIN_H = 44
const CARD_WIDTH = 336
const CARD_HEIGHT = 198

let underlineWin: BrowserWindow | null = null
let underlineLoad: Promise<BrowserWindow> | null = null
let underlineReady = false
let pillWin: BrowserWindow | null = null
let pillLoad: Promise<BrowserWindow> | null = null
let pillReady = false
let cardWin: BrowserWindow | null = null
let cardLoad: Promise<BrowserWindow> | null = null
let cardReady = false
let lastLiveState: LiveState | null = null
let lastLiveActiveKey = ''
let lastExtensionKey = ''
let underlineHover: string | null = null
let cardHover: string | null = null
let cardHideTimer: NodeJS.Timeout | null = null
let cardPin: string | null = null
let actionIssueId: string | null = null
let pinningIssue = false
// One correction action across card, assist and overlay. Prevents duplicate
// history/insights receipts and concurrent mutations from two surfaces.
let correctionActionInFlight = false

function liveWindowOptions(width: number, height: number): Electron.BrowserWindowConstructorOptions {
  return {
    width,
    height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    hasShadow: false,
    roundedCorners: false,
    acceptFirstMouse: true,
    title: 'Pencraft',
    webPreferences: { ...secureWebPreferences() },
  } as Electron.BrowserWindowConstructorOptions
}

function ensureLiveWindow(kind: 'underline' | 'pill' | 'card'): Promise<BrowserWindow> {
  const existing = kind === 'underline' ? underlineWin : kind === 'pill' ? pillWin : cardWin
  const ready = kind === 'underline' ? underlineReady : kind === 'pill' ? pillReady : cardReady
  const loading = kind === 'underline' ? underlineLoad : kind === 'pill' ? pillLoad : cardLoad
  if (existing && !existing.isDestroyed() && ready) return Promise.resolve(existing)
  if (loading) return loading
  const file = kind === 'underline' ? 'underline.html' : kind === 'pill' ? 'pill.html' : 'card.html'
  const width = kind === 'card' ? CARD_WIDTH : kind === 'pill' ? BUBBLE_WIN_W : PILL_SIZE
  const height = kind === 'card' ? CARD_HEIGHT : kind === 'pill' ? BUBBLE_WIN_H : PILL_SIZE
  // All live overlays (card, underline, pill) use the default backgroundThrottling.
  // Electron 45 has a Windows bug (electron/electron#56379) that needs both
  // focusable:false and backgroundThrottling:false to hide the render-widget child
  // after hide() and showInactive(). With only focusable:false the child stays
  // visible, so clicks, hover moves and the card all keep working, and no resize
  // workaround is needed.
  const win = new BrowserWindow(liveWindowOptions(width, height))
  hardenWindow(win)
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      win.hide()
    }
  })
  for (const evt of ['show', 'hide', 'focus', 'blur', 'move', 'resize'] as const) {
    win.on(evt as 'show', () => {
      if (kind !== 'card' || win.isDestroyed()) return
      const b = win.getBounds()
      trace('main', '-', `card:win-${evt}`, { visible: win.isVisible(), focused: win.isFocused(), wcId: win.webContents.id, bounds: [b.x, b.y, b.width, b.height] })
    })
  }
  if (kind === 'card' && win.webContents) {
    win.webContents.on('before-input-event', (_event, input) => {
      trace('main', '-', 'card:input', { type: input.type, key: input.key, control: input.control, shift: input.shift, alt: input.alt, meta: input.meta })
    })
  }
  win.on('closed', () => {
    if (kind === 'underline') {
      underlineWin = null
      underlineReady = false
    } else if (kind === 'pill') {
      pillWin = null
      pillReady = false
    } else {
      cardWin = null
      cardReady = false
    }
  })
  if (kind === 'underline') underlineWin = win
  else if (kind === 'pill') pillWin = win
  else cardWin = win
  const readyPromise = new Promise<BrowserWindow>((resolve) => {
    win.webContents.once('did-finish-load', () => {
      if (kind === 'underline') {
        underlineReady = true
        if (!win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true })
      } else if (kind === 'pill') {
        pillReady = true
        setBubbleInteractive(false)
      } else cardReady = true
      resolve(win)
    })
    void win.loadFile(join(rendererDir, file))
  })
  if (kind === 'underline') underlineLoad = readyPromise
  else if (kind === 'pill') pillLoad = readyPromise
  else cardLoad = readyPromise
  void readyPromise.then(() => {
    if (kind === 'underline') underlineLoad = null
    else if (kind === 'pill') pillLoad = null
    else cardLoad = null
  })
  return readyPromise
}

function hideLiveWindows() {
  for (const win of [underlineWin, pillWin, cardWin]) {
    if (win && !win.isDestroyed() && win.isVisible()) win.hide()
  }
}

function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)))
}

function intersectRect(a: LiveRect, b: LiveRect): LiveRect | null {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const right = Math.min(a.x + a.width, b.x + b.width)
  const bottom = Math.min(a.y + a.height, b.y + b.height)
  if (right - x < 8 || bottom - y < 8) return null
  return { x, y, width: right - x, height: bottom - y }
}

// The UIA sidecar converts physical UIA rectangles to DIPs once at its
// boundary. Electron window bounds, display work areas and cursor coordinates
// are all DIPs, so the live state is consumed unchanged here.
function relativeState(state: LiveState, origin: LiveRect): LiveState {
  const rel = (rect: LiveRect): LiveRect => ({ x: rect.x - origin.x, y: rect.y - origin.y, width: rect.width, height: rect.height })
  return {
    ...state,
    controlRect: state.controlRect ? rel(state.controlRect) : null,
    clipRect: state.clipRect ? rel(state.clipRect) : null,
    issues: state.issues.map((issue) => ({ ...issue, rects: issue.rects.map(rel) })),
  }
}

async function updateUnderlineWindow(state: LiveState) {
  const area = state.clipRect ?? state.controlRect
  const hasRects = state.active && state.showInlineUnderlines && state.issues.some((issue) => issue.rects.length > 0)
  if (!hasRects || !area) {
    if (underlineWin && !underlineWin.isDestroyed() && underlineWin.isVisible()) underlineWin.hide()
    return
  }
  const display = screen.getDisplayNearestPoint({ x: Math.round(area.x + area.width / 2), y: Math.round(area.y + area.height / 2) })
  const bounds = intersectRect(area, display.workArea)
  if (!bounds) {
    if (underlineWin && !underlineWin.isDestroyed() && underlineWin.isVisible()) underlineWin.hide()
    return
  }
  const win = await ensureLiveWindow('underline')
  if (lastLiveState !== state || win.isDestroyed()) return
  win.setBounds({
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.max(8, Math.round(bounds.width)),
    height: Math.max(8, Math.round(bounds.height)),
  })
  win.webContents.send('live:state', relativeState(state, bounds))
  if (!win.isVisible()) win.showInactive()
  win.setAlwaysOnTop(true, 'screen-saver')
}

/* ------------------------------ Bubble ------------------------------ */
// The Pencraft bubble sits in every tracked field, empty or not. It can be
// dragged anywhere around the field and remembers its spot per app. The window
// is wider than the bubble so hover controls fit beside it; the empty part lets
// clicks through to the app below.

const BUBBLE_TILE = 32
const bubblePositionsFile = () => join(app.getPath('userData'), 'bubble-positions.json')
let bubblePositions: Record<string, { dx: number; dy: number }> | null = null
let bubbleDrag: { timer: NodeJS.Timeout; startCursor: Electron.Point; startBounds: Electron.Rectangle; moved: boolean; ctx: BubbleContext } | null = null
let bubbleInteractive = false
const pauseExpiryTimers = new Map<string, NodeJS.Timeout>()

function clearPauseExpiry(key: string): void {
  const timer = pauseExpiryTimers.get(key)
  if (timer) clearTimeout(timer)
  pauseExpiryTimers.delete(key)
}

/** Re-check a timed pause when its deadline passes and keep tray and state in sync. */
function armPauseExpiry(key: string, until: number): void {
  clearPauseExpiry(key)
  const delay = until - Date.now()
  if (!key || !Number.isFinite(delay) || delay <= 0) return
  const timer = setTimeout(() => {
    pauseExpiryTimers.delete(key)
    const pausedUntil = store.getSettings().pausedUntil
    const current = pausedUntil[key]
    if (current !== undefined && current > Date.now()) {
      // The deadline changed while this timer was pending; wait for the new one.
      armPauseExpiry(key, current)
      return
    }
    if (current !== undefined) {
      store.updateSettings({ pausedUntil: clearTimedPause(pausedUntil, key) })
    }
    live?.refreshSettings()
    live?.handleExternalChange()
    broadcastState()
    scheduleTrayRefresh()
  }, Math.min(delay + 250, 2_147_483_647))
  timer.unref?.()
  pauseExpiryTimers.set(key, timer)
}

/** Restore timers for timed pauses saved before the last quit. */
function armAllPauseExpiries(): void {
  for (const timer of pauseExpiryTimers.values()) clearTimeout(timer)
  pauseExpiryTimers.clear()
  for (const [key, until] of Object.entries(store.getSettings().pausedUntil)) {
    armPauseExpiry(key, until)
  }
}

function loadBubblePositions(): Record<string, { dx: number; dy: number }> {
  if (bubblePositions) return bubblePositions
  bubblePositions = {}
  try {
    const raw = JSON.parse(readFileSync(bubblePositionsFile(), 'utf8')) as Record<string, unknown>
    for (const [key, value] of Object.entries(raw)) {
      const v = value as { dx?: unknown; dy?: unknown }
      if (typeof v?.dx === 'number' && typeof v?.dy === 'number' && Number.isFinite(v.dx) && Number.isFinite(v.dy)) {
        bubblePositions[key] = { dx: Math.round(v.dx), dy: Math.round(v.dy) }
      }
    }
  } catch {
    // First run or unreadable file: default positions.
  }
  return bubblePositions
}

function saveBubblePositions() {
  try {
    writeFileSync(bubblePositionsFile(), JSON.stringify(bubblePositions ?? {}, null, 1))
  } catch {
    // Positions are a convenience; never fail on them.
  }
}

function bubbleKey(state: LiveState | null): string {
  return (state?.processName || '').toLowerCase()
}

function appLabel(processName: string): string {
  const base = processName.replace(/\.exe$/i, '')
  if (!base) return 'this app'
  const known: Record<string, string> = {
    notepad: 'Notepad', winword: 'Word', outlook: 'Outlook', olk: 'Outlook', 'ms-teams': 'Teams', teams: 'Teams',
    chrome: 'Chrome', msedge: 'Edge', firefox: 'Firefox', slack: 'Slack', discord: 'Discord', onenote: 'OneNote',
  }
  return known[base.toLowerCase()] ?? base.charAt(0).toUpperCase() + base.slice(1)
}

function isTempPaused(processName: string): boolean {
  return store ? isTimedPaused(store.getSettings().pausedUntil, processName) : false
}

/* The floating badge never sits inside the field. It uses collision-aware
 * anchors beside, above or below the field, and hides when no safe place
 * exists. Hover controls are reserved on the outer side of the tile so they
 * cannot cover the field either. */
const BUBBLE_GAP = 8
const BUBBLE_EDGE = 4
const BUBBLE_BADGE = { width: BUBBLE_TILE, height: BUBBLE_TILE } as const
// Window = tile + padding. The normal layout keeps hover controls on the left
// of the tile; the flipped layout keeps them on the right.
const BUBBLE_PAD_LEFT: BadgePad = { left: BUBBLE_WIN_W - BUBBLE_TILE - 6, top: 6, right: 6, bottom: 6 }
const BUBBLE_PAD_RIGHT: BadgePad = { left: 6, top: 6, right: BUBBLE_WIN_W - BUBBLE_TILE - 6, bottom: 6 }
const BUBBLE_HOVER_PADS: Record<BadgeSide, BadgePad[]> = {
  right: [BUBBLE_PAD_RIGHT, BUBBLE_PAD_LEFT],
  left: [BUBBLE_PAD_LEFT, BUBBLE_PAD_RIGHT],
  below: [BUBBLE_PAD_LEFT, BUBBLE_PAD_RIGHT],
  above: [BUBBLE_PAD_LEFT, BUBBLE_PAD_RIGHT],
}

interface BubbleContext {
  state: LiveState
  field: BadgeRect
  pad: BadgePad
  options: BadgePlacementOptions
  side: BadgeSide
  flip: boolean
  autoX: number
  autoY: number
  bounds: Electron.Rectangle
}

let bubbleFlip = false
let bubbleLastPlacement: BubbleContext | null = null

function badgeFieldRect(state: LiveState): BadgeRect | null {
  const control = state.controlRect
  if (!control) return null
  const clip = state.clipRect
  if (!clip) return { x: control.x, y: control.y, width: control.width, height: control.height }
  // A clipped field's control rectangle can include content that is no longer
  // visible, while the clip can be stale during a resize. Reserve the union so
  // the badge never covers either the control bounds or the visible field.
  const left = Math.min(control.x, clip.x)
  const top = Math.min(control.y, clip.y)
  const right = Math.max(control.x + control.width, clip.x + clip.width)
  const bottom = Math.max(control.y + control.height, clip.y + clip.height)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

function bubblePlacement(state: LiveState, control: LiveRect): BubbleContext | null {
  const field = badgeFieldRect(state) ?? { x: control.x, y: control.y, width: control.width, height: control.height }
  const display = screen.getDisplayNearestPoint({
    x: Math.round(control.x + control.width / 2),
    y: Math.round(control.y + control.height / 2),
  })
  const wa = display.workArea
  const options: BadgePlacementOptions = {
    viewport: { x: wa.x, y: wa.y, width: wa.width, height: wa.height },
    gap: BUBBLE_GAP,
    edge: BUBBLE_EDGE,
    step: 8,
    hoverPads: BUBBLE_HOVER_PADS,
  }
  const auto = placeBadgeOutsideField(field, BUBBLE_BADGE, options)
  if (!auto || !auto.side) return null
  let chosen: BadgePlacement = auto
  const saved = loadBubblePositions()[bubbleKey(state)]
  if (saved && (saved.dx !== 0 || saved.dy !== 0)) {
    const moved = placeBadgeAt(field, BUBBLE_BADGE, auto.x + saved.dx, auto.y + saved.dy, auto.pad, options)
    if (moved) chosen = { ...moved, side: auto.side }
  }
  const pad = chosen.pad
  const left = Math.round(pad.left ?? 0)
  const top = Math.round(pad.top ?? 0)
  const tileX = Math.round(chosen.x)
  const tileY = Math.round(chosen.y)
  const bounds = {
    x: tileX - left,
    y: tileY - top,
    width: BUBBLE_WIN_W,
    height: BUBBLE_WIN_H,
  }
  // Re-check the rounded window so rounding can never push it into the field.
  const checked = placeBadgeAt(field, BUBBLE_BADGE, bounds.x + left, bounds.y + top, pad, options)
  if (!checked) return null
  return {
    state,
    field,
    pad,
    options,
    side: auto.side,
    flip: left < Math.round(pad.right ?? 0),
    autoX: Math.round(auto.x),
    autoY: Math.round(auto.y),
    bounds,
  }
}

function setBubbleInteractive(on: boolean) {
  bubbleInteractive = on
  if (pillWin && !pillWin.isDestroyed()) {
    if (process.platform === 'win32') {
      // Keep the pen interactive before Chromium forwards the first mouse move.
      const hit = bubbleFlip
        ? { x: 0, y: 0, width: 44, height: BUBBLE_WIN_H }
        : { x: BUBBLE_WIN_W - 44, y: 0, width: 44, height: BUBBLE_WIN_H }
      pillWin.setShape(on ? [] : [hit])
      return
    }
    if (on) pillWin.setIgnoreMouseEvents(false)
    else pillWin.setIgnoreMouseEvents(true, { forward: true })
  }
}

async function updatePillWindow(state: LiveState) {
  const control = state.controlRect
  const visible = state.active && state.showFloatingPill && Boolean(control)
  if (!visible || !control) {
    bubbleLastPlacement = null
    if (bubbleDrag) endBubbleDrag()
    if (pillWin && !pillWin.isDestroyed() && pillWin.isVisible() && !bubbleDrag) pillWin.hide()
    return
  }
  const win = await ensureLiveWindow('pill')
  if (lastLiveState !== state || win.isDestroyed()) return
  const placement = bubblePlacement(state, control)
  if (!placement) {
    // No safe space outside the field: hide the badge instead of covering text
    // or controls.
    bubbleLastPlacement = null
    if (bubbleDrag) endBubbleDrag()
    if (win.isVisible()) win.hide()
    return
  }
  bubbleLastPlacement = placement
  bubbleFlip = placement.flip
  if (!bubbleDrag) {
    win.setBounds(placement.bounds)
    win.webContents.send('live:state', { ...state, bubbleFlip: placement.flip })
  }
  if (!win.isVisible()) {
    setBubbleInteractive(false)
    win.showInactive()
  }
  win.setAlwaysOnTop(true, 'screen-saver')
}

function startBubbleDrag() {
  if (!pillWin || pillWin.isDestroyed() || bubbleDrag) return
  const ctx = bubbleLastPlacement
  if (!ctx) return
  const startCursor = screen.getCursorScreenPoint()
  const startBounds = pillWin.getBounds()
  const started = Date.now()
  const drag = {
    startCursor,
    startBounds,
    ctx,
    moved: false,
    timer: setInterval(() => {
      if (!pillWin || pillWin.isDestroyed() || Date.now() - started > 12000) {
        endBubbleDrag()
        setBubbleInteractive(false)
        return
      }
      const now = screen.getCursorScreenPoint()
      const dx = now.x - startCursor.x
      const dy = now.y - startCursor.y
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return
      drag.moved = true
      const proposed = { ...startBounds, x: startBounds.x + dx, y: startBounds.y + dy }
      const tileX = proposed.x + Math.round(ctx.pad.left ?? 0)
      const tileY = proposed.y + Math.round(ctx.pad.top ?? 0)
      // Dragging can never move the badge over the field or off the screen.
      if (!placeBadgeAt(ctx.field, BUBBLE_BADGE, tileX, tileY, ctx.pad, ctx.options)) return
      pillWin.setBounds(proposed)
    }, 16),
  }
  bubbleDrag = drag
}

function endBubbleDrag(): { moved: boolean } {
  const drag = bubbleDrag
  if (!drag) return { moved: false }
  clearInterval(drag.timer)
  bubbleDrag = null
  if (!drag.moved || !pillWin || pillWin.isDestroyed()) return { moved: false }
  const ctx = drag.ctx
  const state = lastLiveState
  if (state && ctx && lastLiveState === ctx.state && state.controlRect) {
    const bounds = pillWin.getBounds()
    const tileX = bounds.x + Math.round(ctx.pad.left ?? 0)
    const tileY = bounds.y + Math.round(ctx.pad.top ?? 0)
    const valid = placeBadgeAt(ctx.field, BUBBLE_BADGE, tileX, tileY, ctx.pad, ctx.options)
    const positions = loadBubblePositions()
    if (valid) {
      positions[bubbleKey(state)] = { dx: Math.round(tileX - ctx.autoX), dy: Math.round(tileY - ctx.autoY) }
    } else {
      // Never save a position that covers the field: snap back to the anchor.
      delete positions[bubbleKey(state)]
    }
    saveBubblePositions()
    void updatePillWindow(state)
  }
  if (assistWin && !assistWin.isDestroyed() && assistWin.isVisible()) positionAssist(assistWin)
  return { moved: true }
}

function showBubbleMenu() {
  const state = lastLiveState
  if (!state?.active) return
  const proc = state.processName.toLowerCase()
  const name = appLabel(state.processName)
  const menu = Menu.buildFromTemplate([
    { label: `Turn off in ${name}`, click: () => pauseBubbleApp(proc, false) },
    { label: `Turn off in ${name} for 1 hour`, click: () => pauseBubbleApp(proc, true) },
    {
      label: 'Reset bubble position',
      enabled: Boolean(loadBubblePositions()[proc]),
      click: () => {
        delete loadBubblePositions()[proc]
        saveBubblePositions()
        if (lastLiveState) void updatePillWindow(lastLiveState)
      },
    },
    { type: 'separator' },
    { label: 'Settings…', click: () => navigateDashboard('settings') },
    { label: 'Open Pencraft', click: () => showDashboard() },
  ])
  if (pillWin && !pillWin.isDestroyed()) menu.popup({ window: pillWin })
  else menu.popup()
}

function pauseBubbleApp(rawProc: string, oneHour: boolean) {
  const proc = normalizePauseKey(rawProc)
  if (!proc) return
  closeAssist()
  const settings = store.getSettings()
  if (oneHour) {
    const until = Date.now() + PAUSE_HOUR_MS
    store.updateSettings({ pausedUntil: setTimedPause(settings.pausedUntil, proc, until) })
    armPauseExpiry(proc, until)
  } else {
    const patch: SettingsPatch = {}
    // Permanent pauses keep the raw lowercased process name, matching live-session.
    const rawKey = rawProc.trim().toLowerCase()
    if (rawKey && !settings.pausedApps.includes(rawKey)) patch.pausedApps = [...settings.pausedApps, rawKey]
    if (settings.pausedUntil[proc] !== undefined) patch.pausedUntil = clearTimedPause(settings.pausedUntil, proc)
    if (patch.pausedApps !== undefined || patch.pausedUntil !== undefined) store.updateSettings(patch)
    clearPauseExpiry(proc)
  }
  live?.refreshSettings()
  broadcastState()
  scheduleTrayRefresh()
}

/* ------------------------------ Assist card ------------------------------ */
// Opened from the bubble: review suggestions (accept or dismiss) and ask the AI
// to write or rewrite the field, preview it, then insert it with one click.

const ASSIST_WIDTH = 380
const ASSIST_HEIGHT = 540
let assistWin: BrowserWindow | null = null
let assistLoad: Promise<BrowserWindow> | null = null
let activeFieldId = ''
let activeFieldWindow = ''
let inserting = false
let assistTarget: { fieldId: string; hwnd: string; processName: string; title: string } | null = null
let assistHolding = false
let cardHolding = false
let fieldHoldSent: boolean | null = null

/** Keep the Windows helper tracking the field while the writer or the hover
 *  card holds focus. The hold stays while either surface needs it. */
async function syncFieldHold(force = false) {
  const on = assistHolding || cardHolding
  if (!force && fieldHoldSent === on) return
  fieldHoldSent = on
  if (uia instanceof UiaClient && uia.running) {
    await uia.request('hold', { hold: on }, 2000).catch(() => undefined)
  }
}

async function setFieldHold(on: boolean) {
  assistHolding = on
  await syncFieldHold()
}

/** Give keyboard focus back to the tracked field before a hover-card action.
 *  The running sidecar answers in milliseconds; the PowerShell helper is only
 *  a fallback when the sidecar is down, because a fresh PowerShell process can
 *  take longer than the click timeout on a slow or busy machine. */
async function focusOriginalField(hwnd: string, cid = '-'): Promise<boolean> {
  if (uia instanceof UiaClient && uia.running) {
    const started = Date.now()
    trace('main', cid, 'focus:uia-start', { hwnd })
    const result = await uia.request<{ ok?: boolean; code?: string; error?: string }>('focus_field', { hwnd, cid }, 6000).catch((error: unknown) => {
      trace('main', cid, 'focus:uia-error', { hwnd, ms: Date.now() - started, error: error instanceof Error ? error.message : String(error) })
      return null
    })
    if (result) {
      trace('main', cid, 'focus:uia-result', { hwnd, ok: result.ok === true, code: result.code, ms: Date.now() - started })
      return result.ok === true
    }
  }
  const fallbackStart = Date.now()
  const fallback = await helper?.run('focus', { hwnd }, 9000).catch(() => ({ ok: false }) as HelperResult)
  trace('main', cid, 'focus:helper-result', { hwnd, ok: Boolean(fallback?.ok), code: fallback && 'code' in fallback ? fallback.code : undefined, ms: Date.now() - fallbackStart })
  return Boolean(fallback?.ok)
}

function ensureAssistWindow(): Promise<BrowserWindow> {
  if (assistWin && !assistWin.isDestroyed()) return Promise.resolve(assistWin)
  if (assistLoad) return assistLoad
  const win = new BrowserWindow({
    width: ASSIST_WIDTH,
    height: ASSIST_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    // Starts unfocusable so the app keeps keyboard focus while you review fixes.
    // It becomes focusable only when you click into the AI box.
    focusable: false,
    alwaysOnTop: true,
    hasShadow: false,
    roundedCorners: false,
    acceptFirstMouse: true,
    title: 'Pencraft',
    webPreferences: { ...secureWebPreferences(), backgroundThrottling: false },
  } as Electron.BrowserWindowConstructorOptions)
  hardenWindow(win)
  win.setAlwaysOnTop(true, 'screen-saver')
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      closeAssist()
    }
  })
  win.on('blur', () => {
    // Clicking back into the app closes the card, like a popover.
    setTimeout(() => {
      if (!assistWin || assistWin.isDestroyed() || !assistWin.isVisible()) return
      if (assistBusy) return
      if (!assistWin.isFocused()) closeAssist()
    }, 120)
  })
  win.on('closed', () => {
    if (assistWin === win) assistWin = null
  })
  assistWin = win
  assistLoad = new Promise<BrowserWindow>((resolve) => {
    win.webContents.once('did-finish-load', () => resolve(win))
    void win.loadFile(join(rendererDir, 'assist.html'))
  })
  void assistLoad.then(() => {
    assistLoad = null
  })
  return assistLoad
}

let assistBusy = false
let assistContentHeight = 300

function positionAssist(win: BrowserWindow) {
  const tile = pillWin && !pillWin.isDestroyed() ? pillWin.getBounds() : null
  const anchor = tile
    ? { x: tile.x + tile.width - 6, y: tile.y + 6, bottom: tile.y + tile.height - 6 }
    : (() => {
        const c = screen.getCursorScreenPoint()
        return { x: c.x, y: c.y, bottom: c.y }
      })()
  const display = screen.getDisplayNearestPoint({ x: anchor.x, y: anchor.y })
  const wa = display.workArea
  const width = Math.min(ASSIST_WIDTH, wa.width - 16)
  const height = Math.min(ASSIST_HEIGHT, assistContentHeight, wa.height - 16)
  const x = clampValue(Math.round(anchor.x - width), wa.x + 8, wa.x + wa.width - width - 8)
  let y = Math.round(anchor.y - height - 8)
  if (y < wa.y + 8) y = Math.round(anchor.bottom + 8)
  y = clampValue(y, wa.y + 8, wa.y + wa.height - height - 8)
  win.setBounds({ x, y, width, height })
}

function assistStatePayload() {
  const state = lastLiveState
  const settings = store.getSettings()
  return {
    live: state,
    appName: assistTarget ? appLabel(assistTarget.processName) : appLabel(state?.processName ?? ''),
    text: live?.getActiveText() ?? '',
    aiReady: settings.engineMode !== 'offline',
    aiLabel: getAppState().activeEngineLabel,
  }
}

function pushAssistState() {
  if (!assistWin || assistWin.isDestroyed() || !assistWin.isVisible()) return
  assistWin.webContents.send('assist:state', assistStatePayload())
}

async function openAssist() {
  const state = lastLiveState
  if (!state?.active) return
  assistTarget = { fieldId: state.hwnd === activeFieldWindow ? activeFieldId : '', hwnd: state.hwnd, processName: state.processName, title: state.title }
  const win = await ensureAssistWindow()
  if (win.isDestroyed() || !lastLiveState?.active || lastLiveState.hwnd !== state.hwnd) return
  positionAssist(win)
  win.webContents.send('assist:state', assistStatePayload())
  win.webContents.send('assist:opened')
  win.showInactive()
  win.setAlwaysOnTop(true, 'screen-saver')
}

function closeAssist() {
  assistBusy = false
  if (assistWin && !assistWin.isDestroyed()) {
    assistWin.setFocusable(false)
    if (assistWin.isVisible()) assistWin.hide()
  }
  setFieldHold(false)
}

async function focusAssistInput() {
  if (!assistWin || assistWin.isDestroyed()) return
  await setFieldHold(true)
  if (!assistHolding || !assistWin || assistWin.isDestroyed() || !assistWin.isVisible()) return
  assistWin.setFocusable(true)
  assistWin.focus()
}

async function returnFocusToTarget(): Promise<boolean> {
  const target = assistTarget
  if (!target) return false
  if (assistWin && !assistWin.isDestroyed()) {
    assistWin.setFocusable(false)
    if (assistWin.isFocused()) assistWin.blur()
  }
  if (!helper?.supported) return false
  const result = await helper.run('focus', { hwnd: target.hwnd }, 5000).catch(() => ({ ok: false }) as HelperResult)
  return Boolean(result.ok)
}

async function generateFromAssist(input: { instruction?: unknown; useText?: unknown }) {
  const instruction = typeof input?.instruction === 'string' ? input.instruction.trim().slice(0, 600) : ''
  const text = input?.useText === false ? '' : (live?.getActiveText() ?? '')
  assistBusy = true
  try {
    return await writeForBubble(instruction, text)
  } finally {
    assistBusy = false
  }
}

async function writeForBubble(rawInstruction: string, text: string): Promise<{ ok: boolean; text?: string; engine?: string; error?: string }> {
  const instruction = rawInstruction.trim().slice(0, 600)
  if (!instruction) return { ok: false, error: 'Tell Pencraft what to write first.' }
  try {
    const endpoint = await resolveAiEndpoint()
    if (!endpoint) return { ok: false, error: 'Turn on Light AI or connect a model in Pencraft > AI first.' }
    const settings = store.getSettings()
    const result = await runWritingTask(endpoint, {
      action: 'custom',
      text: text.slice(0, 20_000),
      instruction: text.trim()
        ? `${instruction}\n\nReturn only the finished text that should go in the text box, with no notes or quotes.`
        : `${instruction}\n\nThe text box is empty. Write the text that should go in it. Return only that text, with no notes or quotes.`,
      context: 'message',
      voice: settings.voice,
      styleRules: settings.styleRules,
      goal: settings.writingPreferences.goal,
      adaptive: settings.adaptive,
      learnContext: live?.getState().processName ?? '',
      compact: endpoint.model === 'pencraft-light',
    })
    store.recordAiAction()
    broadcastState()
    return { ok: true, text: result.text, engine: endpoint.label }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The AI request did not finish.' }
  }
}

async function insertFromAssist(input: { text?: unknown; mode?: unknown }) {
  const text = typeof input?.text === 'string' ? input.text : ''
  const mode = input?.mode === 'replace' ? 'replace' : 'insert'
  const target = assistTarget
  if (!text) return { ok: false, error: 'There is no draft to insert.' }
  if (!target) return { ok: false, error: 'The text box is gone. Click into it and open Pencraft again.' }
  if (!helper?.supported) return { ok: false, error: 'Inserting text works in the Windows and macOS apps.' }
  if (inserting) return { ok: false, error: 'An insertion is already in progress.' }
  inserting = true
  assistBusy = true
  let inserted = false
  try {
    await setFieldHold(true)
    if (assistWin && !assistWin.isDestroyed()) {
      assistWin.setFocusable(false)
      assistWin.hide()
    }
    if (process.platform === 'win32') {
      if (!(uia instanceof UiaClient) || !target.fieldId || !(await returnFocusToTarget()) || target !== assistTarget) {
        return { ok: false, error: 'Click the original text field and try again, or copy your draft.' }
      }
      // Materialize lazy clipboard data before replacing the system contents.
      const before = await Promise.all((await clipboard.read()).map(async item => {
        const entries = await Promise.all(item.types.map(async type => [type, await item.getType(type)]))
        return new ClipboardItem(Object.fromEntries(entries))
      }))
      await clipboard.writeText(text)
      try {
        const result = await uia.pasteAtField({ fieldId: target.fieldId, replace: mode === 'replace' })
        if (!result.ok) return { ok: false, error: result.error || 'The original field is no longer focused.' }
      } finally {
        if (await clipboard.readText() === text) {
          await (before.length ? clipboard.write(before) : clipboard.writeText(''))
        }
      }
    } else {
      const result = await helper.run('replace', { hwnd: target.hwnd, text, selectAll: mode === 'replace' }, 12_000)
      if (!result.ok) return { ok: false, error: result.error || 'Pencraft could not insert the text.' }
    }
    inserted = true
    return { ok: true }
  } catch {
    return { ok: false, error: 'Pencraft could not insert here. Copy the draft instead.' }
  } finally {
    inserting = false
    assistBusy = false
    if (!inserted && assistWin && !assistWin.isDestroyed()) assistWin.showInactive()
    else void setFieldHold(false)
    setTimeout(() => live?.handleExternalChange(), 400)
  }
}

async function updateCardWindow(state: LiveState) {
  const issue = state.activeIssueId ? state.issues.find((item) => item.id === state.activeIssueId) : null
  const visible = Boolean(issue) && state.active && !state.panelOpen
  if (cardHolding !== visible) {
    cardHolding = visible
    void syncFieldHold()
  }
  if (!visible || !issue) {
    if (cardWin && !cardWin.isDestroyed() && cardWin.isVisible()) {
      cardWin.hide()
      trace('main', '-', 'card:hide', { activeIssueId: state.activeIssueId, active: state.active, panelOpen: state.panelOpen })
    }
    return
  }
  const anchor = issue.rects[0] ?? state.controlRect
  if (!anchor) return
  const display = screen.getDisplayNearestPoint({ x: Math.round(anchor.x + anchor.width / 2), y: Math.round(anchor.y + anchor.height / 2) })
  const wa = display.workArea
  const width = Math.min(CARD_WIDTH, wa.width - 16)
  const height = Math.min(CARD_HEIGHT, wa.height - 16)
  const x = clampValue(Math.round(anchor.x + anchor.width / 2 - width / 2), wa.x + 8, wa.x + wa.width - width - 8)
  let y = Math.round(anchor.y - height - 10)
  if (y < wa.y + 8) y = Math.round(anchor.y + anchor.height + 10)
  y = clampValue(y, wa.y + 8, wa.y + wa.height - height - 8)
  const win = await ensureLiveWindow('card')
  if (lastLiveState !== state || win.isDestroyed()) {
    trace('main', '-', 'card:update-abandoned', { activeIssueId: state.activeIssueId, destroyed: win.isDestroyed(), stale: lastLiveState !== state })
    return
  }
  const wasVisible = win.isVisible()
  win.setBounds({ x, y, width, height })
  win.webContents.send('live:state', state)
  if (!wasVisible) {
    // No resize workaround is needed: the card window keeps the default
    // backgroundThrottling so the Electron 45 hide/show child-window bug
    // (electron/electron#56379) does not occur (see ensureLiveWindow).
    win.showInactive()
    // Re-assert the topmost level after every show so the card cannot sit
    // behind a normal window during the first click after it appears.
    win.setAlwaysOnTop(true, 'screen-saver')
    win.moveTop()
  }
  trace('main', '-', 'card:update', { activeIssueId: state.activeIssueId, wasVisible, visible: win.isVisible(), wcId: win.webContents.id, bounds: [x, y, width, height], hold: cardHolding })
}

function positionLivePanel(win: BrowserWindow, state: LiveState) {
  const anchor = state.clipRect ?? state.controlRect
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(anchor ? { x: Math.round(anchor.x), y: Math.round(anchor.y) } : cursor)
  const area = display.workArea
  const width = Math.min(400, area.width - 24)
  const height = Math.min(600, Math.max(360, area.height - 24))
  let x = anchor ? Math.round(anchor.x + anchor.width + 12) : area.x + area.width - width - 16
  if (x + width > area.x + area.width - 8) x = Math.round((anchor?.x ?? area.x + area.width) - width - 12)
  x = clampValue(x, area.x + 8, area.x + area.width - width - 8)
  const y = clampValue(anchor ? Math.round(anchor.y) : area.y + 48, area.y + 8, area.y + area.height - height - 8)
  win.setBounds({ x, y, width, height })
}

function syncLivePanel(state: LiveState) {
  if (state.panelOpen) {
    if (overlaySession) endSession(false)
    void ensureOverlayWindow().then((panel) => {
      if (lastLiveState !== state || !state.panelOpen || panel.isDestroyed() || overlaySession) return
      positionLivePanel(panel, state)
      panel.webContents.send('live:panel-state', state)
      if (!panel.isVisible()) panel.showInactive()
    })
  } else if (overlayWin && !overlayWin.isDestroyed()) {
    overlayWin.webContents.send('live:panel-state', null)
    if (!overlaySession) hideOverlayWindow()
  }
}

function pointInsideLiveRect(x: number, y: number, rect: { x: number; y: number; width: number; height: number }): boolean {
  return x >= rect.x - 3 && x <= rect.x + rect.width + 3 && y >= rect.y - 2 && y <= rect.y + rect.height + 9
}

function issueAtPoint(state: LiveState, point: { x: number; y: number }): string | null {
  if (!state.showInlineUnderlines) return null
  let best: { id: string; distance: number } | null = null
  for (const issue of state.issues) {
    for (const rect of issue.rects) {
      if (!pointInsideLiveRect(point.x, point.y, rect)) continue
      const distance = Math.abs(point.y - (rect.y + rect.height))
      if (!best || distance < best.distance) best = { id: issue.id, distance }
    }
  }
  return best?.id ?? null
}

function cardIssueAtPoint(state: LiveState, point: { x: number; y: number }): string | null {
  if (!state.activeIssueId || !cardWin || cardWin.isDestroyed() || !cardWin.isVisible()) return null
  const b = cardWin.getBounds()
  if (point.x < b.x || point.y < b.y || point.x >= b.x + b.width || point.y >= b.y + b.height) return null
  return state.activeIssueId
}

/**
 * Re-check hover from the real cursor position while a live field is active.
 * Overlay windows can appear under a pointer that does not move again, and
 * their first pointer event is then lost. This poll keeps underline hover and
 * the card hover grace in sync so a stationary pointer still opens, keeps, and
 * releases the card in the same way as a moving pointer.
 */
function reconcileHoverFromCursor() {
  const state = lastLiveState
  if (!state || !state.active) return
  const cursor = screen.getCursorScreenPoint()
  const nextCard = cardIssueAtPoint(state, cursor)
  let nextUnderline: string | null = null
  if (!nextCard && state.showInlineUnderlines && underlineWin && !underlineWin.isDestroyed() && underlineWin.isVisible()) {
    const ub = underlineWin.getBounds()
    if (cursor.x >= ub.x && cursor.x < ub.x + ub.width && cursor.y >= ub.y && cursor.y < ub.y + ub.height)
      nextUnderline = issueAtPoint(state, cursor)
  }
  if (nextUnderline === underlineHover && nextCard === cardHover) return
  trace('main', '-', 'hover:reconcile', { underlineHover: nextUnderline, cardHover: nextCard, cursor: [cursor.x, cursor.y] })
  underlineHover = nextUnderline
  cardHover = nextCard
  applyHover()
}

function applyHover() {
  if (cardHideTimer) clearTimeout(cardHideTimer)
  cardHideTimer = null
  if (!live) return
  const hovered = underlineHover ?? cardHover ?? null
  if (hovered && cardPin && hovered !== cardPin) cardPin = null
  const next = hovered ?? actionIssueId ?? cardPin
  if (next) {
    trace('main', '-', 'hover', { next, underlineHover, cardHover, cardPin, actionIssueId })
    live.setActiveIssue(next)
    return
  }
  cardHideTimer = setTimeout(() => {
    cardHideTimer = null
    if (!underlineHover && !cardHover && !actionIssueId && !cardPin) live?.setActiveIssue(null)
  }, 180)
  cardHideTimer.unref?.()
}

function handleLiveState(state: LiveState) {
  lastLiveState = state
  const key = state.active ? `${state.hwnd}|${state.processName}` : ''
  if (key !== lastLiveActiveKey) {
    lastLiveActiveKey = key
    scheduleTrayRefresh()
    broadcastState()
  }
  if (!state.active) {
    underlineHover = null
    cardHover = null
    cardPin = null
    actionIssueId = null
    if (cardHolding) {
      cardHolding = false
      void syncFieldHold()
    }
    hideLiveWindows()
  } else {
    // Keep hover IDs while their issue still exists. Rebuilt issues change IDs,
    // so clear only stale IDs instead of hiding an open or pinned card.
    if (underlineHover && !state.issues.some((item) => item.id === underlineHover)) underlineHover = null
    if (cardHover && !state.issues.some((item) => item.id === cardHover)) cardHover = null
    if (cardPin && !state.issues.some((item) => item.id === cardPin)) cardPin = null
    if (actionIssueId && state.activeIssueId !== actionIssueId && !pinningIssue &&
        state.issues.some((item) => item.id === actionIssueId)) {
      // Keep the suggestion card open while an action is running, even if the
      // pointer leaves the card or the underline window.
      pinningIssue = true
      live?.setActiveIssue(actionIssueId)
      pinningIssue = false
    }
    void updateUnderlineWindow(state)
    void updatePillWindow(state)
    void updateCardWindow(state)
  }
  if (!state.active && !assistHolding && assistWin && !assistWin.isDestroyed() && assistWin.isVisible() && !assistBusy) {
    closeAssist()
  }
  pushAssistState()
  syncLivePanel(state)
}

function positionOverlay(win: BrowserWindow, height: number) {
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const area = display.workArea
  const width = Math.min(OVERLAY_WIDTH, Math.max(360, area.width - 24))
  const h = Math.min(height, Math.max(320, area.height - 24))
  let x = cursor.x + 20
  if (x + width + 10 > area.x + area.width) x = cursor.x - width - 20
  let y = cursor.y + 18
  if (y + h + 10 > area.y + area.height) y = cursor.y - h - 16
  x = Math.max(area.x + 10, Math.min(x, area.x + area.width - width - 10))
  y = Math.max(area.y + 10, Math.min(y, area.y + area.height - h - 10))
  win.setBounds({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(h) })
}

function overlayHeightFor(session: OverlaySession): number {
  if (session.phase === 'error') return 360
  const issueCount = session.issues.length
  const rows = Math.min(issueCount, 4) * 92
  const base = 320 + rows
  return Math.max(380, Math.min(OVERLAY_MAX_HEIGHT, base))
}

function buildOverlayState(session: OverlaySession): OverlayState {
  return {
    sessionId: session.id,
    phase: session.phase,
    original: session.original,
    languageCode: session.language.code,
    languageName: session.language.name,
    languageSource: session.language.source,
    languageHint: session.languageHint,
    issues: session.issues,
    builtinCount: session.builtinIssues.length,
    aiState: session.aiState,
    aiMessage: session.aiMessage,
    engineLabel: session.engineLabel,
    aiEngineLabel: session.aiEngineLabel,
    applyShortcutLabel: overlayShortcutsRegistered ? formatShortcut(OVERLAY_APPLY_ACCELERATOR) : '',
    errorTitle: session.errorTitle,
    errorMessage: session.errorMessage,
    canRetry: session.canRetry,
    applyError: session.applyError,
    maxAiChars: MAX_AI_CHARS,
  }
}

async function pushOverlayState(session: OverlaySession | null) {
  if (!session) return
  const win = await ensureOverlayWindow()
  if (overlayWin !== win || !win.isVisible()) return
  if (overlaySession?.id !== session.id) return
  win.webContents.send('overlay:state', buildOverlayState(session))
}

function clearSessionTimer(session: OverlaySession | null) {
  if (session?.timer) {
    clearTimeout(session.timer)
    session.timer = null
  }
}

function armSessionTimer(session: OverlaySession, ms: number) {
  clearSessionTimer(session)
  session.timer = setTimeout(() => {
    if (overlaySession?.id === session.id && !applyInProgress) void closeOverlay()
  }, ms)
  session.timer.unref?.()
}

async function showOverlayWindow(session: OverlaySession) {
  const win = await ensureOverlayWindow()
  if (overlaySession?.id !== session.id) return
  positionOverlay(win, overlayHeightFor(session))
  win.showInactive()
  registerOverlayShortcuts()
  win.webContents.send('overlay:state', buildOverlayState(session))
  armSessionTimer(session, session.phase === 'error' ? 60_000 : UI_AUTO_CLOSE_MS)
}

function hideOverlayWindow() {
  unregisterOverlayShortcuts()
  if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible()) overlayWin.hide()
}

function endSession(restoreClipboard = false) {
  const session = overlaySession
  clearSessionTimer(session)
  hideOverlayWindow()
  overlaySession = null
  if (restoreClipboard && session && helper?.supported && session.clipboardBefore != null && session.phase === 'results') {
    void helper
      .run('restoreClipboard', { expected: session.original, restore: session.clipboardBefore }, 4000)
      .catch(() => undefined)
  }
}

function baseSession(id: number): OverlaySession {
  return {
    id,
    phase: 'error',
    hwnd: '',
    clipboardBefore: null,
    original: '',
    language: { code: 'en', name: 'English (US)', confidence: 'low', source: 'auto', hasPack: true },
    languageHint: '',
    builtinIssues: [],
    aiIssues: [],
    issues: [],
    selectedIds: new Set(),
    aiState: 'off',
    aiMessage: '',
    engineLabel: 'Built-in checks',
    aiEngineLabel: '',
    errorTitle: '',
    errorMessage: '',
    canRetry: false,
    applyError: '',
    timer: null,
  }
}

async function showOverlayError(title: string, message: string, canRetry: boolean) {
  endSession(false)
  const session = baseSession(++sessionCounter)
  session.phase = 'error'
  session.errorTitle = title
  session.errorMessage = message
  session.canRetry = canRetry
  overlaySession = session
  await showOverlayWindow(session)
}

/* --------------------------- Checking and AI --------------------------- */

function refreshOverlayBounds(session: OverlaySession) {
  if (!overlayWin || overlayWin.isDestroyed() || !overlayWin.isVisible()) return
  if (overlaySession?.id !== session.id) return
  positionOverlay(overlayWin, overlayHeightFor(session))
}

async function runBuiltinCheck(text: string): Promise<{ issues: Issue[]; languageName: string; analysis: CheckResponse['analysis'] }> {
  const settings = store.getSettings()
  const prefs = settings.writingPreferences
  const response = await checker.check(text, {
    enabledLanguages: settings.enabledLanguages,
    autoDetectLanguage: settings.autoDetectLanguage,
    defaultLanguage: settings.defaultLanguage,
    categories: prefs.categories,
    styleRules: settings.styleRules,
    goal: prefs.goal,
    longSentenceWords: prefs.longSentenceWords,
  })
  return { issues: response.issues, languageName: response.language.name, analysis: response.analysis }
}

async function resolveAiEndpoint(): Promise<LlmEndpoint | null> {
  const settings = store.getSettings()
  if (settings.engineMode === 'offline') return null
  if (settings.engineMode === 'light') {
    if (!light.available) return null
    return light.ensureStarted(settings.lightThreads, settings.lightIdleMinutes)
  }
  if (settings.engineMode === 'account') {
    const secret = store.getAccountSecret()
    if (!secret) throw new Error('Sign in to your AI account again in AI settings.')
    let tokens = secret
    if (accountNeedsRefresh(tokens)) {
      try {
        const fresh = await refreshAccountTokens(tokens)
        store.saveAccount({
          provider: fresh.provider,
          account: fresh.account,
          model: fresh.model,
          models: fresh.models,
          accessToken: fresh.accessToken,
          refreshToken: fresh.refreshToken,
          expiresAt: fresh.expiresAt,
          accountId: fresh.accountId,
        })
        tokens = fresh
        broadcastState()
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'Your AI sign-in expired. Sign in again in AI settings.')
      }
    }
    return accountEndpoint(tokens)
  }
  const secret = store.getCustomSecret()
  if (!secret || !secret.endpoint.trim() || !secret.model.trim()) {
    throw new Error('Connect a custom model in AI settings first.')
  }
  const baseUrl = normalizeBaseUrl(secret.endpoint)
  if (!baseUrl) throw new Error('The custom model needs a base URL.')
  return { baseUrl, model: secret.model.trim(), apiKey: secret.apiKey, label: `Custom · ${secret.model.trim()}` }
}

async function runAiForSession(sessionId: number, force = false): Promise<void> {
  const session = overlaySession
  if (!session || session.id !== sessionId) return
  let label = 'AI'
  try {
    const endpoint = await resolveAiEndpoint()
    if (!endpoint) {
      const current = overlaySession
      if (current && current.id === sessionId) {
        current.aiState = 'off'
        await pushOverlayState(current)
      }
      return
    }
    label = endpoint.label
    const current = overlaySession
    if (!current || current.id !== sessionId) return
    current.aiEngineLabel = label
    current.aiState = 'pending'
    current.engineLabel = current.builtinIssues.length > 0 ? 'Built-in + AI' : 'Built-in checks'
    await pushOverlayState(current)

    const result = await proofreadWithLlm(current.original, endpoint)
    const after = overlaySession
    if (!after || after.id !== sessionId) return
    after.aiIssues = result.issues
    after.issues = mergeIssues(after.builtinIssues, result.issues)
    after.selectedIds = new Set(after.issues.map((issue) => issue.id))
    after.aiState = 'done'
    after.engineLabel = 'Built-in + AI'
    after.aiMessage = result.truncated
      ? `AI checked the first ${MAX_AI_CHARS.toLocaleString()} characters. Built-in checks covered all the text.`
      : ''
    after.applyError = ''
    refreshOverlayBounds(after)
    await pushOverlayState(after)
  } catch (error) {
    const after = overlaySession
    if (!after || after.id !== sessionId) return
    const message = error instanceof Error ? error.message : 'The AI check did not finish.'
    after.aiState = 'error'
    after.aiMessage = `AI check did not finish: ${message} Built-in fixes are still ready.`
    after.aiEngineLabel = label
    after.engineLabel = 'Built-in checks'
    await pushOverlayState(after)
  }
}

async function runChecksForSession(session: OverlaySession, forceAi: boolean): Promise<void> {
  const settings = store.getSettings()
  session.phase = 'loading'
  session.aiState = 'off'
  session.aiMessage = ''
  session.engineLabel = 'Built-in checks'
  session.aiEngineLabel = ''
  session.builtinIssues = []
  session.aiIssues = []
  session.issues = []
  session.selectedIds = new Set()
  session.languageHint = ''
  session.applyError = ''
  session.canRetry = false
  await pushOverlayState(session)

  const preferences = settings.writingPreferences
  const options: CheckOptions = {
    enabledLanguages: settings.enabledLanguages,
    autoDetectLanguage: settings.autoDetectLanguage,
    defaultLanguage: settings.defaultLanguage,
    categories: preferences.categories,
    styleRules: settings.styleRules,
    goal: preferences.goal,
    longSentenceWords: preferences.longSentenceWords,
  }
  recordCheckedWords(session.original)
  let response: CheckResponse | null = null
  try {
    response = await checker.check(session.original, options)
  } catch (error) {
    session.languageHint = error instanceof Error ? error.message : 'The built-in checker failed.'
  }
  if (overlaySession?.id !== session.id) return

  if (response) {
    session.language = response.language
    session.builtinIssues = response.issues
    session.issues = response.issues
    session.languageHint = response.notes.join(' ')
  }
  session.selectedIds = new Set(session.issues.map((issue) => issue.id))
  session.phase = 'results'
  session.applyError = ''
  const wantAi =
    settings.engineMode !== 'offline' &&
    (settings.engineMode !== 'light' || light.available) &&
    (settings.autoAiOnCapture || forceAi)
  if (wantAi) {
    session.aiState = 'pending'
    session.engineLabel = session.issues.length > 0 ? 'Built-in + AI' : 'Built-in checks'
  }
  refreshOverlayBounds(session)
  await pushOverlayState(session)
  armSessionTimer(session, UI_AUTO_CLOSE_MS)
  if (wantAi) void runAiForSession(session.id, forceAi)
}

async function openSession(text: string, hwnd: string, clipboardBefore: string | null): Promise<void> {
  const session = baseSession(++sessionCounter)
  session.phase = 'loading'
  session.hwnd = hwnd
  session.clipboardBefore = clipboardBefore
  session.original = text
  session.language = { code: 'en', name: 'English (US)', confidence: 'low', source: 'auto', hasPack: true }
  overlaySession = session
  await showOverlayWindow(session)
  await runChecksForSession(session, false)
}

async function triggerCapture(): Promise<void> {
  if (captureInProgress || applyInProgress) return
  captureInProgress = true
  try {
    live?.closePanel()
    if (overlaySession) endSession(false)
    const result: HelperResult = await helper.run('capture', undefined, 8500)
    if (!result.ok || typeof result.text !== 'string' || !result.text.trim() || !result.hwnd) {
      const code = result.code ?? 'capture_failed'
      const title =
        code === 'no_selection'
          ? 'No text selected'
          : code === 'unsupported'
            ? 'Selecting text works in the Windows app'
            : 'Could not read the selected text'
      const canRetry = ['no_selection', 'timeout', 'helper_error', 'bad_output', 'spawn_failed', 'focus_failed'].includes(code)
      if (code === 'unsupported') {
        showDashboard()
        return
      }
      await showOverlayError(title, result.error || 'Select some text in another app, then press the shortcut again.', canRetry)
      return
    }
    await openSession(result.text, result.hwnd, result.clipboardBefore ?? null)
  } finally {
    captureInProgress = false
  }
}

/* ------------------------------ Overlay actions ------------------------------ */

function validSelectedIds(session: OverlaySession, ids: string[]): Set<string> {
  const known = new Set(session.issues.map((issue) => issue.id))
  return new Set(ids.filter((id) => typeof id === 'string' && known.has(id)))
}

async function closeOverlay(): Promise<void> {
  if (applyInProgress) return
  endSession(true)
}

async function applySelected(selectedIds: string[]): Promise<OverlayApplyResult> {
  if (applyInProgress) return { ok: false, error: 'Pencraft is already replacing the text.' }
  const session = overlaySession
  if (!session || session.phase !== 'results') return { ok: false, error: 'There is nothing to replace yet.' }
  const ids = validSelectedIds(session, selectedIds)
  if (session.issues.length === 0) {
    if (session.issues.length === 0 && ids.size === 0) {
      endSession(true)
      return { ok: true }
    }
  }
  if (ids.size === 0) return { ok: false, error: 'Choose at least one fix to replace.' }
  const finalText = applyIssues(session.original, session.issues, ids)
  if (finalText === session.original) {
    return { ok: false, error: 'No selected fix changes the text.' }
  }

  applyInProgress = true
  session.selectedIds = ids
  session.applyError = ''
  clearSessionTimer(session)
  hideOverlayWindow()
  try {
    const result = await helper.run('replace', { hwnd: session.hwnd, text: finalText }, 10_000)
    if (result.ok) {
      const item: HistoryItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: Date.now(),
        languageName: session.language.name,
        fixes: ids.size,
        engineLabel: session.aiState === 'done' ? 'Built-in + AI' : 'Built-in checks',
      }
      store.addHistory(item)
      const byCategory = new Map<string, number>()
      for (const issue of session.issues) {
        if (ids.has(issue.id)) byCategory.set(issue.category, (byCategory.get(issue.category) ?? 0) + 1)
      }
      if (byCategory.size === 0) store.recordFixes(ids.size)
      else for (const [category, count] of byCategory) store.recordFixes(count, category)
      endSession(false)
      broadcastState()
      return { ok: true }
    }
    if (overlaySession?.id === session.id) {
      session.applyError = result.error || 'The text could not be replaced in your app.'
      session.canRetry = true
      await showOverlayWindow(session)
    }
    return { ok: false, error: session.applyError || 'The text could not be replaced in your app.' }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The text could not be replaced in your app.'
    if (overlaySession?.id === session.id) {
      session.applyError = message
      session.canRetry = true
      await showOverlayWindow(session)
    }
    return { ok: false, error: message }
  } finally {
    applyInProgress = false
  }
}

async function copyOverlaySelection(selectedIds: string[]): Promise<{ ok: boolean; error?: string }> {
  const session = overlaySession
  if (!session || session.phase !== 'results') return { ok: false, error: 'There is nothing to copy yet.' }
  const ids = validSelectedIds(session, selectedIds)
  const finalText = applyIssues(session.original, session.issues, ids)
  await clipboard.writeText(finalText)
  return { ok: true }
}

async function recheckOverlay(): Promise<void> {
  const session = overlaySession
  if (!session || session.phase === 'error' || !session.hwnd || applyInProgress) return
  await runChecksForSession(session, true)
}

async function retryOverlay(): Promise<void> {
  const session = overlaySession
  if (!session || applyInProgress) return
  if (session.phase === 'error') {
    endSession(false)
    setTimeout(() => void triggerCapture(), 180)
    return
  }
  if (session.applyError) void applySelected([...session.selectedIds])
}

/* --------------------------------- IPC --------------------------------- */

function listLanguages(): LanguagePackInfo[] {
  return languages.list(store.getSettings().enabledLanguages)
}

function broadcastLanguages() {
  const list = listLanguages()
  broadcastState()
  if (dashboardWin && !dashboardWin.isDestroyed()) dashboardWin.webContents.send('languages:changed', list)
  return list
}

function sendLanguageProgress(update: LanguagePackProgress) {
  if (dashboardWin && !dashboardWin.isDestroyed()) dashboardWin.webContents.send('languages:progress', update)
}

async function handleUpdateSettings(raw: SettingsPatch): Promise<{ state: AppState; error?: string }> {
  if (!raw || typeof raw !== 'object') return { state: getAppState(), error: 'Invalid settings.' }
  const before = store.getSettings()
  const patch: SettingsPatch = {}

  if (typeof raw.shortcut === 'string' && raw.shortcut !== before.shortcut) {
    const result = applyShortcut(raw.shortcut)
    if (!result.ok) {
      broadcastState()
      return { state: getAppState(), error: result.error }
    }
    patch.shortcut = raw.shortcut
  }
  if (typeof raw.launchAtLogin === 'boolean') patch.launchAtLogin = raw.launchAtLogin
  if (typeof raw.autoAiOnCapture === 'boolean') patch.autoAiOnCapture = raw.autoAiOnCapture
  if (typeof raw.autoDetectLanguage === 'boolean') patch.autoDetectLanguage = raw.autoDetectLanguage
  if (typeof raw.liveCheckingEnabled === 'boolean') patch.liveCheckingEnabled = raw.liveCheckingEnabled
  if (typeof raw.showFloatingPill === 'boolean') patch.showFloatingPill = raw.showFloatingPill
  if (typeof raw.showInlineUnderlines === 'boolean') patch.showInlineUnderlines = raw.showInlineUnderlines
  if (typeof raw.tourCompleted === 'boolean') patch.tourCompleted = raw.tourCompleted
  if (Array.isArray(raw.pausedApps)) {
    patch.pausedApps = [...new Set(raw.pausedApps.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim().toLowerCase()))]
  }
  if (Array.isArray(raw.personalDictionary)) {
    patch.personalDictionary = raw.personalDictionary.filter((item): item is string => typeof item === 'string')
  }
  if (raw.writingPreferences && typeof raw.writingPreferences === 'object') patch.writingPreferences = raw.writingPreferences
  if (Array.isArray(raw.styleRules)) patch.styleRules = raw.styleRules
  if (Array.isArray(raw.snippets)) patch.snippets = raw.snippets
  if (raw.voice && typeof raw.voice === 'object') patch.voice = raw.voice
  if (raw.adaptive && typeof raw.adaptive === 'object') patch.adaptive = raw.adaptive
  if (typeof raw.defaultLanguage === 'string') {
    if (raw.defaultLanguage === 'auto' || CATALOG_BY_ID.has(raw.defaultLanguage)) patch.defaultLanguage = raw.defaultLanguage
  }
  if (Array.isArray(raw.enabledLanguages)) {
    patch.enabledLanguages = [...new Set(raw.enabledLanguages.filter((id): id is string => typeof id === 'string' && CATALOG_BY_ID.has(id)))]
  }
  if (typeof raw.lightThreads === 'number' && Number.isFinite(raw.lightThreads)) {
    patch.lightThreads = Math.max(1, Math.min(8, Math.round(raw.lightThreads)))
  }
  if (typeof raw.lightIdleMinutes === 'number' && Number.isFinite(raw.lightIdleMinutes)) {
    patch.lightIdleMinutes = Math.max(0, Math.min(240, Math.round(raw.lightIdleMinutes)))
  }
  if (typeof raw.engineMode === 'string' && (['light', 'custom', 'account', 'offline'] as EngineMode[]).includes(raw.engineMode)) {
    const locked = teams.info()?.lockedEngine
    if (locked && raw.engineMode !== locked) return { state: getAppState(), error: 'Your organization manages the AI provider.' }
    if (raw.engineMode === 'light' && !light.available) {
      return { state: getAppState(), error: 'Download Light AI first, or connect a model you already use.' }
    }
    if (raw.engineMode === 'custom' && !store.getCustomPublic()) {
      return { state: getAppState(), error: 'Connect a custom model first.' }
    }
    if (raw.engineMode === 'account' && !store.getAccountPublic()) {
      return { state: getAppState(), error: 'Sign in to an AI account first.' }
    }
    patch.engineMode = raw.engineMode
  }

  const next = store.updateSettings(patch)
  if (patch.launchAtLogin !== undefined) applyLoginSetting(next.launchAtLogin)

  const modeChanged = patch.engineMode !== undefined && patch.engineMode !== before.engineMode
  const lightSettingsChanged = patch.lightThreads !== undefined || patch.lightIdleMinutes !== undefined
  if (lightSettingsChanged) light.configure(next.lightThreads, next.lightIdleMinutes)

  if (modeChanged && next.engineMode !== 'light') {
    light.stop('Turned off. Starts again if you switch back to Light AI.')
  }
  if (next.engineMode === 'light' && (modeChanged || lightSettingsChanged) && light.available) {
    void light.ensureStarted(next.lightThreads, next.lightIdleMinutes).catch(() => undefined)
  }
  if (patch.enabledLanguages !== undefined) broadcastLanguages()
  if (patch.shortcut !== undefined) scheduleTrayRefresh()
  const liveChanged =
    modeChanged ||
    patch.liveCheckingEnabled !== undefined ||
    patch.showFloatingPill !== undefined ||
    patch.showInlineUnderlines !== undefined ||
    patch.pausedApps !== undefined ||
    patch.personalDictionary !== undefined ||
    patch.writingPreferences !== undefined ||
    patch.styleRules !== undefined ||
    patch.snippets !== undefined ||
    patch.voice !== undefined ||
    patch.adaptive !== undefined
  if (liveChanged) live?.refreshSettings()
  broadcastState()
  return { state: getAppState() }
}

function setupIpc() {
  ipcMain.handle('app:get-state', () => getAppState())
  ipcMain.handle('teams:activate', async (_event, input: import('../shared/types').TeamsActivation) => {
    await teams.activate(input)
    if (teams.info()?.disableUpdater) updates.cancel()
    live?.refreshSettings()
    broadcastState()
    scheduleTrayRefresh()
    return getAppState()
  })
  ipcMain.handle('app:open-external', (_event, url: unknown) => {
    if (typeof url === 'string') openExternalSafe(url)
  })
  ipcMain.handle('app:open-data-folder', () => shell.openPath(app.getPath('userData')))
  ipcMain.handle('extension:open-folder', async () => {
    const dir = app.isPackaged ? join(process.resourcesPath, 'extension') : join(__dirname, '../../extension')
    if (!existsSync(dir)) return { ok: false, error: 'The extension folder was not found.' }
    const error = await shell.openPath(dir)
    return error ? { ok: false, error } : { ok: true }
  })
  ipcMain.handle('update:get-state', () => updates.getState())
  ipcMain.handle('update:check', () => teams.info()?.disableUpdater ? updates.getState() : updates.check())
  ipcMain.handle('update:download', () => teams.info()?.disableUpdater ? updates.getState() : updates.download())
  ipcMain.handle('update:cancel', () => updates.cancel())
  ipcMain.handle('update:install', () => teams.info()?.disableUpdater ? updates.getState() : updates.install())
  ipcMain.handle('settings:update', (_event, patch: SettingsPatch) => handleUpdateSettings(patch))

  ipcMain.handle('languages:list', () => listLanguages())
  ipcMain.handle('languages:download', async (_event, id: unknown) => {
    if (typeof id !== 'string' || !CATALOG_BY_ID.has(id)) {
      return { ok: false, error: 'Unknown language pack.', languages: listLanguages() }
    }
    try {
      sendLanguageProgress({ id, progress: 0, state: 'downloading' })
      await languages.download(id, (update) => sendLanguageProgress(update))
      const current = store.getSettings()
      if (!current.enabledLanguages.includes(id)) {
        store.updateSettings({ enabledLanguages: [...current.enabledLanguages, id] })
      }
      const list = broadcastLanguages()
      return { ok: true, languages: list }
    } catch (error) {
      const list = broadcastLanguages()
      return { ok: false, error: error instanceof Error ? error.message : 'Download failed.', languages: list }
    }
  })
  ipcMain.handle('languages:set-enabled', (_event, id: unknown, enabled: unknown) => {
    if (typeof id !== 'string' || !CATALOG_BY_ID.has(id)) {
      return { ok: false, error: 'Unknown language pack.', languages: listLanguages() }
    }
    if (enabled === true && !languages.isInstalled(id)) {
      return { ok: false, error: 'Download this language pack first.', languages: listLanguages() }
    }
    const current = store.getSettings().enabledLanguages
    const next = enabled
      ? [...new Set([...current, id])]
      : current.filter((item) => item !== id)
    store.updateSettings({ enabledLanguages: next })
    return { ok: true, languages: broadcastLanguages() }
  })
  ipcMain.handle('languages:remove', async (_event, id: unknown) => {
    if (typeof id !== 'string' || !CATALOG_BY_ID.has(id)) {
      return { ok: false, error: 'Unknown language pack.', languages: listLanguages() }
    }
    try {
      await languages.remove(id)
      const current = store.getSettings().enabledLanguages.filter((item) => item !== id)
      store.updateSettings({ enabledLanguages: current })
      return { ok: true, languages: broadcastLanguages() }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not remove the pack.', languages: listLanguages() }
    }
  })

  ipcMain.handle('ai:light-start', async () => {
    const settings = store.getSettings()
    try {
      await light.ensureStarted(settings.lightThreads, settings.lightIdleMinutes)
      broadcastState()
      return { ok: true, state: getAppState() }
    } catch (error) {
      broadcastState()
      return { ok: false, error: error instanceof Error ? error.message : 'Light AI could not start.', state: getAppState() }
    }
  })
  ipcMain.handle('ai:light-stop', () => {
    light.stop('Stopped. It starts again when you check text.')
    broadcastState()
    return { state: getAppState() }
  })
  ipcMain.handle('ai:light-download', async () => {
    try {
      const outcome = await installer.download()
      if (outcome.ok) {
        const current = store.getSettings()
        if (current.engineMode !== 'custom') store.updateSettings({ engineMode: 'light' })
        const next = store.getSettings()
        if (next.engineMode === 'light') void light.ensureStarted(next.lightThreads, next.lightIdleMinutes).catch(() => undefined)
        live?.refreshSettings()
        broadcastState()
        return { ok: true, state: getAppState() }
      }
      broadcastState()
      return { ok: false, error: outcome.error, state: getAppState() }
    } catch (error) {
      broadcastState()
      return { ok: false, error: error instanceof Error ? error.message : 'The Light AI download failed.', state: getAppState() }
    }
  })
  ipcMain.handle('ai:light-cancel-download', () => {
    installer.cancel()
    return { state: getAppState() }
  })
  ipcMain.handle('ai:light-remove', async () => {
    try {
      await installer.remove()
      const current = store.getSettings()
      if (current.engineMode === 'light') {
        store.updateSettings({ engineMode: store.getCustomPublic() ? 'custom' : 'offline' })
      }
      live?.refreshSettings()
      broadcastState()
      return { ok: true, state: getAppState() }
    } catch (error) {
      broadcastState()
      return { ok: false, error: error instanceof Error ? error.message : 'Could not remove Light AI.', state: getAppState() }
    }
  })
  ipcMain.handle('ai:detect', () => detectAiConnectors())
  ipcMain.handle('ai:use-connector', async (_event, id: unknown) => {
    if (teams.info()?.lockedEngine) return { ok: false, error: 'Your organization manages the AI provider.', state: getAppState() }
    if (typeof id !== 'string') return { ok: false, error: 'Unknown connector.' }
    const cached = getCachedConnector(id)
    if (!cached) return { ok: false, error: 'That connector changed. Scan again.' }
    const connector = cached.connector
    if (!connector.endpoint || !connector.model) {
      return { ok: false, error: 'This connector did not list a model. Enter one in the form below.' }
    }
    const preset: ModelPresetKey =
      connector.provider === 'ollama' ? 'ollama' : connector.provider === 'lmstudio' ? 'lmstudio' : connector.provider === 'llamacpp' ? 'llamacpp' : 'api'
    store.saveCustom({ preset, endpoint: connector.endpoint, model: connector.model, apiKey: cached.apiKey, useStoredKey: false })
    light.stop('Turned off. Starts again if you switch back to Light AI.')
    live?.refreshSettings()
    broadcastState()
    return { ok: true, state: getAppState() }
  })
  ipcMain.handle('extension:regenerate-token', () => {
    store.regenerateExtensionToken()
    // The old token must stop working right away, so drop the live socket too.
    bridge?.disconnectClients()
    broadcastState()
    return { state: getAppState() }
  })
  ipcMain.handle('live:get-state', () => live?.getState() ?? null)
  ipcMain.on('pencraft:trace', (_event, cid: unknown, scope: unknown, event: unknown, data: unknown) => {
    trace(String(scope || 'renderer'), typeof cid === 'string' ? cid : '-', String(event || ''), data && typeof data === 'object' ? (data as Record<string, unknown>) : undefined)
  })
  ipcMain.on('live:hover', (_event, id: unknown) => {
    underlineHover = typeof id === 'string' ? id : null
    trace('main', '-', 'ipc:live:hover', { id: underlineHover })
    applyHover()
  })
  ipcMain.on('live:card-active', (_event, id: unknown) => {
    cardHover = typeof id === 'string' ? id : null
    trace('main', '-', 'ipc:live:card-active', { id: cardHover })
    applyHover()
  })
  setInterval(reconcileHoverFromCursor, 80).unref?.()
  ipcMain.on('live:open-panel', () => {
    live?.openPanel()
  })
  ipcMain.on('live:close-panel', () => {
    live?.closePanel()
  })
  // Focus restoration can briefly clear and re-attach the tracked field (the
  // sidecar treats a focus loss during overlay activation as a blur). Wait for
  // the same field and the same suggestion (by ID or exact span identity) before
  // acting. Actions verify target identity, the exact replacement and the final
  // read-back text; failures keep the card open with an actionable error.
  interface ExpectedTarget { start: number; end: number; original: string; replacement: string; correctionTarget?: string }
  const parseExpectedTarget = (raw: unknown): ExpectedTarget | null => {
    if (!raw || typeof raw !== 'object') return null
    const value = raw as Record<string, unknown>
    const start = Number(value.start)
    const end = Number(value.end)
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) return null
    if (typeof value.original !== 'string' || typeof value.replacement !== 'string') return null
    const correctionTarget = typeof value.correctionTarget === 'string' ? value.correctionTarget : ''
    return { start, end, original: value.original, replacement: value.replacement, correctionTarget }
  }
  const matchesTarget = (issue: { start: number; end: number; original: string; replacement: string }, target: ExpectedTarget | null) =>
    !target || (issue.start === target.start && issue.end === target.end && issue.original === target.original && issue.replacement === target.replacement)
  const findTargetIssue = (state: LiveState | null | undefined, id: unknown, target: ExpectedTarget | null) => {
    if (!state) return null
    if (typeof id === 'string') {
      const byId = state.issues.find((item) => item.id === id)
      if (byId) return matchesTarget(byId, target) ? byId : null
    }
    if (!target) return null
    return state.issues.find((item) => matchesTarget(item, target)) ?? null
  }
  const waitForSuggestion = async (issueId: unknown, wantHwnd: string, ms: number, target: ExpectedTarget | null = null) => {
    const deadline = Date.now() + ms
    for (;;) {
      const s = live?.getState()
      if (s && s.active && s.hwnd && (!wantHwnd || s.hwnd === wantHwnd) && findTargetIssue(s, issueId, target)) return s
      if (Date.now() >= deadline) return s ?? null
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  // Keep the card open on the same suggestion after a failed action so the error
  // stays visible instead of silently hiding the card.
  const pinCardError = (hwnd: string, issueId: unknown, target: ExpectedTarget | null) => {
    const state = live?.getState()
    if (!live || !state || !state.active || state.hwnd !== hwnd) return
    const found = findTargetIssue(state, issueId, target)
    if (!found) { cardPin = null; return }
    cardPin = found.id
    trace('main', '-', 'card:pin-error', { issueId: found.id })
    live.setActiveIssue(found.id)
  }
  ipcMain.handle('live:accept', async (_event, issueId: unknown, cidArg: unknown, expectedArg?: unknown) => {
    if (correctionActionInFlight) return { ok: false, error: 'A correction is already in progress.' }
    correctionActionInFlight = true
    try {
    const cid = typeof cidArg === 'string' ? cidArg : '-'
    const target = parseExpectedTarget(expectedArg)
    let before = live?.getState()
    let issue = findTargetIssue(before, issueId, target)
    if (live && (!before || !before.active || !issue) && activeFieldWindow) {
      before = (await waitForSuggestion(issueId, activeFieldWindow, 1800, target)) ?? before
      issue = findTargetIssue(before, issueId, target)
    }
    trace('main', cid, 'accept:enter', { issueId: typeof issueId === 'string' ? issueId : String(issueId), found: Boolean(issue), active: before?.active, activeIssueId: before?.activeIssueId, hwnd: before?.hwnd, activeFieldId, activeFieldWindow, senderIsCard: Boolean(cardWin && !cardWin.isDestroyed() && _event.sender === cardWin.webContents), cardVisible: Boolean(cardWin && !cardWin.isDestroyed() && cardWin.isVisible()) })
    if (typeof issueId !== 'string' || !live || !before) return { ok: false, error: 'That fix is no longer available.' }
    if (!issue || !before.active) {
      trace('main', cid, 'accept:reject', { reason: 'expired' })
      pinCardError(before.hwnd, issueId, target)
      return { ok: false, error: 'This suggestion expired. Hover the marked word and try again.' }
    }
    if (!matchesTarget(issue, target)) {
      trace('main', cid, 'accept:reject', { reason: 'stale-target' })
      return { ok: false, error: 'That suggestion changed. Hover the word and try again.' }
    }
    if (target?.correctionTarget && target.correctionTarget !== before.correctionTarget) {
      trace('main', cid, 'accept:reject', { reason: 'stale-generation' })
      return { ok: false, error: 'That suggestion changed. Hover the word and try again.' }
    }
    const field = activeFieldId
    const fromCard = cardWin && !cardWin.isDestroyed() && _event.sender === cardWin.webContents
    if (fromCard && process.platform === 'win32') {
      // Hover cards have no writer session. Restore the editor from this live suggestion.
      if (!field || before.hwnd !== activeFieldWindow || !(await focusOriginalField(before.hwnd, cid))) {
        trace('main', cid, 'accept:reject', { reason: 'focus', field, activeFieldWindow, hwnd: before.hwnd })
        pinCardError(before.hwnd, issueId, target)
        return { ok: false, error: 'Click the original field and try again.' }
      }
    } else if (assistWin && !assistWin.isDestroyed() && assistWin.isFocused()) {
      if (!(await returnFocusToTarget())) { trace('main', cid, 'accept:reject', { reason: 'assist-focus' }); return { ok: false, error: 'Click the original field and try again.' } }
    }
    let nowState = live.getState()
    let currentIssue = findTargetIssue(nowState, issueId, target)
    if (activeFieldId !== field || !nowState.active || nowState.hwnd !== before.hwnd || !currentIssue) {
      const deadline = Date.now() + 3000
      while (Date.now() < deadline && activeFieldId === field) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        nowState = live.getState()
        currentIssue = findTargetIssue(nowState, issueId, target)
        if (nowState.active && nowState.hwnd === before.hwnd && currentIssue) break
      }
    }
    if (activeFieldId !== field || !nowState.active || nowState.hwnd !== before.hwnd || !currentIssue) {
      const fieldGone = activeFieldId !== field || !nowState.active || nowState.hwnd !== before.hwnd
      trace('main', cid, 'accept:reject', { reason: fieldGone ? 'field-changed' : 'issue-refreshed', field, activeFieldId, hwnd: before.hwnd, now: nowState.hwnd })
      pinCardError(before.hwnd, issueId, target)
      return { ok: false, error: fieldGone ? 'The active field changed.' : 'The field was refreshed. Hover the marked word and try again.' }
    }
    const actionId = currentIssue.id
    const beforeText = live.getActiveText()
    if (beforeText.slice(currentIssue.start, currentIssue.end) !== currentIssue.original) {
      trace('main', cid, 'accept:reject', { reason: 'span-stale', start: currentIssue.start, end: currentIssue.end })
      pinCardError(before.hwnd, issueId, target)
      return { ok: false, error: 'The text changed. Pencraft will check it again.' }
    }
    const expectedText = beforeText.slice(0, currentIssue.start) + currentIssue.replacement + beforeText.slice(currentIssue.end)
    actionIssueId = actionId
    cardPin = null
    setActionCid(cid)
    trace('main', cid, 'accept:live-accept-start', { issueId: actionId })
    const result = await live.accept(actionId, target?.correctionTarget ?? '')
    actionIssueId = null
    trace('main', cid, 'accept:live-accept-result', { ok: result.ok, error: result.error, textMatch: result.text === expectedText, via: 'via' in result ? result.via : undefined })
    const afterState = live.getState()
    const verified = result.ok && result.text === expectedText && live.getActiveText() === expectedText &&
      afterState.active && afterState.hwnd === before.hwnd && activeFieldId === field
    if (!verified) {
      const message = result.ok ? 'Pencraft could not verify the final text. Check the field and undo if needed.' : (result.error || 'Could not replace the text.')
      trace('main', cid, 'accept:verify-failed', { ok: result.ok, resultText: result.text, expectedText, currentText: live.getActiveText() })
      pinCardError(before.hwnd, actionId, { start: currentIssue.start, end: currentIssue.end, original: currentIssue.original, replacement: currentIssue.replacement })
      return { ok: false, error: message }
    }
    cardPin = null
    const item: HistoryItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      at: Date.now(),
      languageName: before.languageName || 'Text',
      fixes: 1,
      engineLabel: issue?.source === 'ai' ? 'Built-in + AI' : 'Built-in checks',
    }
    store.addHistory(item)
    store.recordFixes(1, issue?.category)
    broadcastState()
    return result
    } finally {
      correctionActionInFlight = false
    }
  })
  ipcMain.handle('live:accept-sentence', async (_event, issueId: unknown, cidArg: unknown, expectedArg?: unknown) => {
    if (correctionActionInFlight) return { ok: false, error: 'A correction is already in progress.' }
    correctionActionInFlight = true
    try {
    const cid = typeof cidArg === 'string' ? cidArg : '-'
    const target = parseExpectedTarget(expectedArg)
    let before = live?.getState()
    let issue = findTargetIssue(before, issueId, target)
    if (live && (!before || !before.active || !issue) && activeFieldWindow) {
      before = (await waitForSuggestion(issueId, activeFieldWindow, 1800, target)) ?? before
      issue = findTargetIssue(before, issueId, target)
    }
    trace('main', cid, 'sentence:enter', { issueId: typeof issueId === 'string' ? issueId : String(issueId), found: Boolean(issue), active: before?.active, activeIssueId: before?.activeIssueId, hwnd: before?.hwnd, activeFieldId, activeFieldWindow, senderIsCard: Boolean(cardWin && !cardWin.isDestroyed() && _event.sender === cardWin.webContents), cardVisible: Boolean(cardWin && !cardWin.isDestroyed() && cardWin.isVisible()) })
    if (typeof issueId !== 'string' || !live || !before) return { ok: false, error: 'That fix is no longer available.' }
    if (!issue || !before.active) {
      trace('main', cid, 'sentence:reject', { reason: 'expired' })
      pinCardError(before.hwnd, issueId, target)
      return { ok: false, error: 'This suggestion expired. Hover the marked word and try again.' }
    }
    if (!matchesTarget(issue, target)) {
      trace('main', cid, 'sentence:reject', { reason: 'stale-target' })
      return { ok: false, error: 'That suggestion changed. Hover the word and try again.' }
    }
    if (target?.correctionTarget && target.correctionTarget !== before.correctionTarget) {
      trace('main', cid, 'sentence:reject', { reason: 'stale-generation' })
      return { ok: false, error: 'That suggestion changed. Hover the word and try again.' }
    }
    const field = activeFieldId
    const fromCard = cardWin && !cardWin.isDestroyed() && _event.sender === cardWin.webContents
    if (fromCard && process.platform === 'win32') {
      // Hover cards have no writer session. Restore the editor before fixing the sentence.
      if (!field || before.hwnd !== activeFieldWindow || !(await focusOriginalField(before.hwnd, cid))) {
        trace('main', cid, 'sentence:reject', { reason: 'focus', field, activeFieldWindow, hwnd: before.hwnd })
        pinCardError(before.hwnd, issueId, target)
        return { ok: false, error: 'Click the original field and try again.' }
      }
    } else if (assistWin && !assistWin.isDestroyed() && assistWin.isFocused()) {
      if (!(await returnFocusToTarget())) { trace('main', cid, 'sentence:reject', { reason: 'assist-focus' }); return { ok: false, error: 'Click the original field and try again.' } }
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    let nowState = live.getState()
    let currentIssue = findTargetIssue(nowState, issueId, target)
    if (activeFieldId !== field || !nowState.active || nowState.hwnd !== before.hwnd || !currentIssue) {
      const deadline = Date.now() + 3000
      while (Date.now() < deadline && activeFieldId === field) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        nowState = live.getState()
        currentIssue = findTargetIssue(nowState, issueId, target)
        if (nowState.active && nowState.hwnd === before.hwnd && currentIssue) break
      }
    }
    if (activeFieldId !== field || !nowState.active || nowState.hwnd !== before.hwnd || !currentIssue) {
      const fieldGone = activeFieldId !== field || !nowState.active || nowState.hwnd !== before.hwnd
      trace('main', cid, 'sentence:reject', { reason: fieldGone ? 'field-changed' : 'issue-refreshed', field, activeFieldId, hwnd: before.hwnd, now: nowState.hwnd })
      pinCardError(before.hwnd, issueId, target)
      return { ok: false, error: fieldGone ? 'The active field changed.' : 'The field was refreshed. Hover the marked word and try again.' }
    }
    const actionId = currentIssue.id
    const beforeText = live.getActiveText()
    const sentence = sentenceIssues(beforeText, nowState.issues, currentIssue)
    const span = sentence.issues.length > 1 ? sentence.span : { start: currentIssue.start, end: currentIssue.end }
    const sentenceIssuesNow = sentence.issues.length > 1 ? sentence.issues : [currentIssue]
    const sentenceStale = span.start < 0 || span.end > beforeText.length || span.end <= span.start ||
      sentenceIssuesNow.some((item) => item.start < span.start || item.end > span.end || item.end <= item.start ||
        beforeText.slice(item.start, item.end) !== item.original)
    if (sentenceStale) {
      trace('main', cid, 'sentence:reject', { reason: 'span-stale', start: span.start, end: span.end })
      pinCardError(before.hwnd, issueId, target)
      return { ok: false, error: 'The text changed. Pencraft will check it again.' }
    }
    const replacement = sentence.issues.length > 1
      ? fixedSentenceText(beforeText, span, sentenceIssuesNow)
      : currentIssue.replacement
    const expectedText = beforeText.slice(0, span.start) + replacement + beforeText.slice(span.end)
    actionIssueId = actionId
    cardPin = null
    setActionCid(cid)
    trace('main', cid, 'sentence:live-accept-start', { issueId: actionId })
    const result = await live.acceptSentence(actionId, target?.correctionTarget ?? '')
    actionIssueId = null
    trace('main', cid, 'sentence:live-accept-result', { ok: result.ok, error: result.error, count: result.count, textMatch: result.text === expectedText, via: 'via' in result ? result.via : undefined })
    const afterState = live.getState()
    const verified = result.ok && result.text === expectedText && live.getActiveText() === expectedText &&
      afterState.active && afterState.hwnd === before.hwnd && activeFieldId === field
    if (!verified) {
      const message = result.ok ? 'Pencraft could not verify the final text. Check the field and undo if needed.' : (result.error || 'Could not replace the text.')
      trace('main', cid, 'sentence:verify-failed', { ok: result.ok, resultText: result.text, expectedText, currentText: live.getActiveText() })
      pinCardError(before.hwnd, actionId, { start: currentIssue.start, end: currentIssue.end, original: currentIssue.original, replacement: currentIssue.replacement })
      return { ok: false, error: message, count: 0 }
    }
    cardPin = null
    const count = result.count ?? 1
    store.addHistory({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      at: Date.now(),
      languageName: before.languageName || 'Text',
      fixes: count,
      engineLabel: issue?.source === 'ai' ? 'Built-in + AI' : 'Built-in checks',
    })
    store.recordFixes(count, issue?.category)
    broadcastState()
    return result
    } finally {
      correctionActionInFlight = false
    }
  })
  ipcMain.handle('bubble:drag-start', () => {
    startBubbleDrag()
    return { ok: true }
  })
  ipcMain.handle('bubble:drag-end', () => endBubbleDrag())
  ipcMain.on('bubble:interactive', (_event, on: unknown) => setBubbleInteractive(on === true))
  ipcMain.on('bubble:open', () => {
    if (assistWin && !assistWin.isDestroyed() && assistWin.isVisible()) closeAssist()
    else void openAssist()
  })
  ipcMain.on('bubble:menu', () => showBubbleMenu())
  ipcMain.on('bubble:pause-app', () => pauseBubbleApp(bubbleKey(lastLiveState), false))
  ipcMain.handle('assist:get-state', () => assistStatePayload())
  ipcMain.on('assist:focus-input', () => focusAssistInput())
  ipcMain.on('assist:close', () => closeAssist())
  ipcMain.on('assist:resize', (_event, height: unknown) => {
    const next = typeof height === 'number' && Number.isFinite(height) ? Math.round(Math.max(160, Math.min(ASSIST_HEIGHT, height))) : 0
    if (!next || next === assistContentHeight) return
    assistContentHeight = next
    if (assistWin && !assistWin.isDestroyed() && assistWin.isVisible()) positionAssist(assistWin)
  })
  ipcMain.handle('assist:generate', (_event, input: { instruction?: unknown; useText?: unknown }) => generateFromAssist(input))
  ipcMain.handle('assist:insert', (_event, input: { text?: unknown; mode?: unknown }) => insertFromAssist(input))
  ipcMain.on('assist:open-settings', () => {
    closeAssist()
    navigateDashboard('ai')
  })
  ipcMain.handle('live:dismiss', (_event, issueId: unknown) =>
    typeof issueId === 'string' && live ? live.dismiss(issueId) : { ok: false },
  )
  ipcMain.handle('live:add-dictionary', (_event, issueId: unknown) => {
    if (typeof issueId !== 'string' || !live) return { ok: false, error: 'That word is no longer available.' }
    const result = live.addToDictionary(issueId)
    if (result.ok) broadcastState()
    return result
  })
  ipcMain.handle('ai:test-custom', async (_event, config: CustomConfigRequest) => {
    if (teams.info()?.lockedEngine) return { ok: false, message: 'Your organization manages the AI provider.' }
    try {
      const endpoint = normalizeBaseUrl(typeof config?.endpoint === 'string' ? config.endpoint : '')
      const model = typeof config?.model === 'string' ? config.model.trim() : ''
      if (!endpoint) return { ok: false, message: 'Add a base URL first.' }
      if (!model) return { ok: false, message: 'Add a model name first.' }
      let key = typeof config?.apiKey === 'string' ? config.apiKey.trim() : ''
      if (!key && config?.useStoredKey) {
        const saved = store.getCustomSecret()
        if (!saved || saved.endpoint !== endpoint) throw Error('Enter a key for this endpoint.')
        key = saved.apiKey
      }
      const { models } = await testConnection(endpoint, key)
      let message = models.length
        ? `Connected. ${models.length} model${models.length === 1 ? '' : 's'} available.`
        : 'Connected. The server is ready.'
      if (models.length > 0 && model && !models.includes(model)) {
        message += ` “${model}” was not in the list — check the model name before saving.`
      }
      return { ok: true, message, models }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not connect.' }
    }
  })
  ipcMain.handle('ai:save-custom', (_event, config: CustomConfigRequest) => {
    if (teams.info()?.lockedEngine) return { ok: false, error: 'Your organization manages the AI provider.', state: getAppState() }
    const endpoint = normalizeBaseUrl(typeof config?.endpoint === 'string' ? config.endpoint : '')
    const model = typeof config?.model === 'string' ? config.model.trim() : ''
    if (!endpoint || !model) return { ok: false, error: 'Add a base URL and a model name first.' }
    store.saveCustom({
      preset: config?.preset ?? 'api',
      endpoint,
      model,
      apiKey: typeof config?.apiKey === 'string' ? config.apiKey : '',
      useStoredKey: config?.useStoredKey === true && store.getCustomPublic()?.endpoint === endpoint,
    })
    light.stop('Turned off. Starts again if you switch back to Light AI.')
    broadcastState()
    return { ok: true, state: getAppState() }
  })
  ipcMain.handle('cloud:account', async (_event, action: string, packId?: string) => {
    if (teams.info()?.lockedEngine) throw Error('Your organization manages the AI provider.')
    const origin = cloudOrigin()
    if (!origin) throw Error('Cloud is not configured for this installation.')
    const endpoint = origin + '/v1'
    const saved = store.getCustomSecret()
    if (action === 'signin') {
      if (saved?.hasApiKey && saved.endpoint !== endpoint) throw Error('Clear your saved custom API key before switching to Cloud.')
      if (!safeStorage.isEncryptionAvailable()) throw Error('Unlock secure storage before signing in.')
      const apiKey = await cloudSignIn(origin)
      const account = await cloudAccount(origin, apiKey)
      if (teams.info()?.lockedEngine || JSON.stringify(store.getCustomSecret()) !== JSON.stringify(saved)) {
        throw Error('Provider settings changed. Please sign in again.')
      }
      store.saveCustom({ preset: 'api', endpoint, model: 'pencraft-cloud', apiKey, useStoredKey: false })
      light.stop('Switched to Pencraft Cloud.')
      broadcastState()
      return { state: getAppState(), account }
    }
    if (saved?.endpoint !== endpoint || !saved.apiKey) throw Error('Sign in to Pencraft Cloud first.')
    if (action === 'checkout' && !packId) throw Error('Choose a credit pack.')
    const account = await cloudAccount(origin, saved.apiKey, action === 'checkout' ? packId : undefined)
    return { state: getAppState(), account }
  })
  ipcMain.handle('ai:clear-custom-key', () => {
    store.clearCustomKey()
    broadcastState()
    return { state: getAppState() }
  })

  ipcMain.handle('account:start', async (_event, provider: unknown) => {
    if (teams.info()?.lockedEngine !== undefined && teams.info()?.lockedEngine !== 'account') return { ok: false, error: 'Your organization manages the AI provider.' }
    if (!isAccountProvider(provider)) return { ok: false, error: 'Unknown AI provider.' }
    authError = ''
    const result = await accountAuth.start(provider)
    if (!result.ok) {
      authError = result.error ?? 'The sign-in could not start.'
      broadcastState()
    }
    return result
  })
  ipcMain.handle('account:complete', async (_event, provider: unknown, code: unknown) => {
    if (teams.info()?.lockedEngine !== undefined && teams.info()?.lockedEngine !== 'account') return { ok: false, error: 'Your organization manages the AI provider.' }
    if (!isAccountProvider(provider)) return { ok: false, error: 'Unknown AI provider.' }
    authError = ''
    const result = await accountAuth.complete(provider, typeof code === 'string' ? code : '')
    if (!result.ok) {
      authError = result.error ?? 'The sign-in did not finish.'
      broadcastState()
    }
    return result
  })
  ipcMain.handle('account:cancel', () => {
    accountAuth.cancel()
    authError = ''
    broadcastState()
    return { ok: true }
  })
  ipcMain.handle('account:sign-out', () => {
    accountAuth.cancel()
    pendingAuth = null
    authError = ''
    store.clearAccount()
    live?.refreshSettings()
    broadcastState()
    scheduleTrayRefresh()
    return { state: getAppState() }
  })
  ipcMain.handle('account:set-model', (_event, model: unknown) => {
    if (typeof model !== 'string' || !model.trim()) {
      return { state: getAppState(), error: 'Pick a model from the list.' }
    }
    const before = store.getAccountPublic()
    if (!before) return { state: getAppState(), error: 'Sign in to an AI account first.' }
    if (before.models.length > 0 && !before.models.includes(model.trim())) {
      return { state: getAppState(), error: 'That model is not in the list for this account.' }
    }
    store.setAccountModel(model.trim())
    live?.refreshSettings()
    broadcastState()
    return { state: getAppState() }
  })
  ipcMain.handle('account:use', () => {
    if (teams.info()?.lockedEngine !== undefined && teams.info()?.lockedEngine !== 'account') return { ok: false, error: 'Your organization manages the AI provider.', state: getAppState() }
    const account = store.getAccountPublic()
    if (!account) return { state: getAppState(), error: 'Sign in to an AI account first.' }
    store.updateSettings({ engineMode: 'account' })
    light.stop('Turned off. Starts again if you switch back to Light AI.')
    live?.refreshSettings()
    broadcastState()
    return { state: getAppState() }
  })
  ipcMain.handle('app:open-accessibility', async () => {
    if (process.platform !== 'darwin') return false
    try {
      accessibilityPrompted = true
      systemPreferences.isTrustedAccessibilityClient(true)
    } catch {
      // ignore
    }
    try {
      await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility')
    } catch {
      // ignore
    }
    return true
  })

  ipcMain.handle('check:run', async (_event, input: { text?: unknown; language?: unknown; allowAi?: unknown }) => {
    const text = typeof input?.text === 'string' ? input.text.slice(0, 20_000) : ''
    const settings = store.getSettings()
    const prefs = settings.writingPreferences
    const offline = await checker.check(text, {
      enabledLanguages: settings.enabledLanguages,
      autoDetectLanguage: settings.autoDetectLanguage,
      defaultLanguage: settings.defaultLanguage,
      language: typeof input?.language === 'string' && input.language ? input.language : undefined,
      categories: prefs.categories,
      styleRules: settings.styleRules,
      goal: prefs.goal,
      longSentenceWords: prefs.longSentenceWords,
    })
    recordCheckedWords(text)
    if (input?.allowAi !== true || settings.engineMode === 'offline' || !text.trim()) {
      return { offline, issues: offline.issues }
    }
    try {
      const endpoint = await resolveAiEndpoint()
      if (!endpoint) return { offline, issues: offline.issues }
      const result = await proofreadWithLlm(text, endpoint)
      return {
        offline,
        issues: mergeIssues(offline.issues, result.issues),
        ai: {
          ok: true,
          truncated: result.truncated,
          durationMs: result.durationMs,
          engineLabel: endpoint.label,
          count: result.issues.length,
        },
      }
    } catch (error) {
      return {
        offline,
        issues: offline.issues,
        ai: {
          ok: false,
          error: error instanceof Error ? error.message : 'The AI check did not finish.',
          durationMs: 0,
          engineLabel: '',
          count: 0,
        },
      }
    }
  })

  ipcMain.handle('writing:run', async (_event, input: { action?: unknown; text?: unknown; instruction?: unknown; context?: unknown }) => {
    try {
      if (!isWritingActionKey(input?.action)) return { ok: false, error: 'Unknown writing tool.' }
      const endpoint = await resolveAiEndpoint()
      if (!endpoint) return { ok: false, error: 'Turn on Light AI or connect a model in AI settings first.' }
      const settings = store.getSettings()
      const result = await runWritingTask(endpoint, {
        action: input.action,
        text: typeof input.text === 'string' ? input.text.slice(0, 20_000) : '',
        instruction: typeof input.instruction === 'string' ? input.instruction.slice(0, 600) : undefined,
        context: input.context === 'message' ? 'message' : 'document',
        voice: settings.voice,
        styleRules: settings.styleRules,
        goal: settings.writingPreferences.goal,
        compact: endpoint.model === 'pencraft-light',
      })
      store.recordAiAction()
      broadcastState()
      return { ok: true, text: result.text, truncated: result.truncated, durationMs: result.durationMs }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'The AI request did not finish.' }
    }
  })
  ipcMain.handle('writing:chat', async (_event, input: { messages?: unknown; text?: unknown; context?: unknown }) => {
    try {
      const endpoint = await resolveAiEndpoint()
      if (!endpoint) return { ok: false, error: 'Turn on Light AI or connect a model in AI settings first.' }
      const rawMessages = Array.isArray(input?.messages) ? input.messages : []
      const messages: ChatTurn[] = []
      for (const item of rawMessages.slice(-20)) {
        if (!item || typeof item !== 'object') continue
        const record = item as { role?: unknown; content?: unknown }
        if ((record.role === 'user' || record.role === 'assistant') && typeof record.content === 'string') {
          messages.push({ role: record.role, content: record.content.slice(0, 6000) })
        }
      }
      const settings = store.getSettings()
      const result = await chatWithAi(endpoint, {
        messages,
        text: typeof input?.text === 'string' ? input.text.slice(0, 20_000) : '',
        context: input?.context === 'message' ? 'message' : 'document',
        voice: settings.voice,
        styleRules: settings.styleRules,
        goal: settings.writingPreferences.goal,
        compact: endpoint.model === 'pencraft-light',
      })
      store.recordAiAction()
      broadcastState()
      return { ok: true, reply: result.reply, durationMs: result.durationMs }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'The AI request did not finish.' }
    }
  })
  ipcMain.handle('writing:originality', (_event, input: { text?: unknown; references?: unknown }) =>
    checkOriginality(
      typeof input?.text === 'string' ? input.text.slice(0, 100_000) : '',
      typeof input?.references === 'string' ? input.references.slice(0, 200_000) : '',
    ),
  )
  ipcMain.handle('writing:record-fixes', (_event, count: unknown, category: unknown) => {
    const n = typeof count === 'number' && Number.isFinite(count) ? count : 0
    if (n <= 0) return { ok: false }
    store.recordFixes(n, typeof category === 'string' ? category : undefined)
    return { ok: true }
  })

  ipcMain.handle('overlay:get-state', () => (overlaySession ? buildOverlayState(overlaySession) : null))
  ipcMain.on('overlay:set-selection', (_event, ids: unknown) => {
    if (!overlaySession || overlaySession.phase !== 'results' || !Array.isArray(ids)) return
    overlaySession.selectedIds = validSelectedIds(overlaySession, ids.filter((id): id is string => typeof id === 'string'))
  })
  ipcMain.handle('overlay:apply', (_event, ids: unknown) =>
    applySelected(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []),
  )
  ipcMain.handle('overlay:copy', (_event, ids: unknown) =>
    copyOverlaySelection(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []),
  )
  ipcMain.handle('overlay:close', () => closeOverlay())
  ipcMain.handle('overlay:retry', () => retryOverlay())
  ipcMain.handle('overlay:recheck', () => recheckOverlay())
}

/* ------------------------------- Lifecycle ------------------------------- */

function setupApplicationMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  // macOS needs an Edit menu for Cmd+C, Cmd+V and Cmd+Z in text fields.
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: APP_NAME,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    { role: 'windowMenu' },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => showDashboard())
  app.on('activate', () => {
    if (app.isReady()) showDashboard()
  })
  app.whenReady().then(async () => {
    await initServices()
    setupApplicationMenu()
    setupIpc()
    createTray()
    armAllPauseExpiries()
    let openedAtLogin = false
    if (process.platform === 'darwin') {
      try {
        openedAtLogin = app.getLoginItemSettings().wasOpenedAtLogin === true
      } catch {
        openedAtLogin = false
      }
    }
    const startHidden = process.argv.includes('--hidden') || process.argv.includes('--autostart') || openedAtLogin
    if (!startHidden) createDashboardWindow(true)
  })
  app.on('window-all-closed', () => {
    // Pencraft lives in the tray until the user quits explicitly.
  })
  app.on('before-quit', () => {
    isQuitting = true
    if (trayRefreshTimer) clearTimeout(trayRefreshTimer)
    if (cardHideTimer) clearTimeout(cardHideTimer)
    for (const timer of pauseExpiryTimers.values()) clearTimeout(timer)
    pauseExpiryTimers.clear()
    clearSessionTimer(overlaySession)
    live?.dispose()
    bridge?.stop()
    accountAuth?.dispose()
    updates?.dispose()
    installer?.cancel()
    uia?.dispose()
    light?.shutdown()
  })
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    try {
      store?.flushInsights()
    } catch {
      // ignore
    }
  })
}
