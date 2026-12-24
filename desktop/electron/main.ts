import { cloudAccount, cloudOrigin, cloudSignIn } from './cloud'
// Pencraft desktop main process.
// Owns the tray, global shortcut, overlay, settings, language packs and
// local AI. Text goes only to the model endpoint the user chooses.

import {
  app,
  BrowserWindow,
  clipboard,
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
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PencraftApi } from '../shared/api'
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
import { Store, type KeyCrypto } from './engine/store'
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

function makeCrypto(): KeyCrypto {
  return {
    encrypt(value: string): string {
      if (safeStorage.isEncryptionAvailable()) {
        return `enc:${safeStorage.encryptString(value).toString('base64')}`
      }
      throw new Error('Secure storage is unavailable. Unlock your system keychain before saving credentials.')
    },
    decrypt(value: string): string {
      if (value.startsWith('enc:')) {
        return safeStorage.decryptString(Buffer.from(value.slice(4), 'base64'))
      }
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
  const currentApp = liveState?.active ? liveState.processName.replace(/\.exe$/i, '') : ''
  const currentPaused = currentApp ? settings.pausedApps.includes(currentApp.toLowerCase()) : false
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
      label: currentApp ? `Pause for ${currentApp}` : 'Pause for this app',
      type: 'checkbox',
      checked: currentPaused,
      enabled: Boolean(currentApp),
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
  const settings = store.getSettings()
  const paused = settings.pausedApps.includes(proc)
  store.updateSettings({
    pausedApps: paused ? settings.pausedApps.filter((item) => item !== proc) : [...settings.pausedApps, proc],
  })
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
  store = new Store(app.getPath('userData'), DEFAULT_ENABLED_LANGUAGES, makeCrypto(), () => teams.info())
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
      if (store.getSettings().engineMode !== 'light') return null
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
  })
  live = new LiveSession({
    uia,
    getSettings: () => store.getSettings(),
    checkOffline: (text) => runBuiltinCheck(text),
    resolveAiEndpoint: async () => store.getSettings().engineMode === 'light' ? resolveAiEndpoint() : null,
    isExtensionCovered: (processName) => Boolean(bridge?.isExtensionCovered(processName)),
    addDictionaryWord: (word) => {
      const list = store.addDictionaryWord(word)
      broadcastState()
      return list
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
    webPreferences: { ...secureWebPreferences(), backgroundThrottling: false },
  } as Electron.BrowserWindowConstructorOptions
}

function ensureLiveWindow(kind: 'underline' | 'pill' | 'card'): Promise<BrowserWindow> {
  const existing = kind === 'underline' ? underlineWin : kind === 'pill' ? pillWin : cardWin
  const ready = kind === 'underline' ? underlineReady : kind === 'pill' ? pillReady : cardReady
  const loading = kind === 'underline' ? underlineLoad : kind === 'pill' ? pillLoad : cardLoad
  if (existing && !existing.isDestroyed() && ready) return Promise.resolve(existing)
  if (loading) return loading
  const file = kind === 'underline' ? 'underline.html' : kind === 'pill' ? 'pill.html' : 'card.html'
  const width = kind === 'card' ? CARD_WIDTH : PILL_SIZE
  const height = kind === 'card' ? CARD_HEIGHT : PILL_SIZE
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
      } else if (kind === 'pill') pillReady = true
      else cardReady = true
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

async function updatePillWindow(state: LiveState) {
  const control = state.controlRect
  const visible = state.active && state.showFloatingPill && !state.panelOpen && Boolean(control)
  if (!visible || !control) {
    if (pillWin && !pillWin.isDestroyed() && pillWin.isVisible()) pillWin.hide()
    return
  }
  const display = screen.getDisplayNearestPoint({ x: Math.round(control.x + control.width - 12), y: Math.round(control.y + control.height - 12) })
  const wa = display.workArea
  let x = control.x + control.width - PILL_SIZE - 10
  let y = control.y + control.height - PILL_SIZE - 10
  if (x < control.x) x = control.x + Math.max(0, control.width - PILL_SIZE)
  if (y < control.y) y = control.y + Math.max(0, control.height - PILL_SIZE)
  x = clampValue(x, wa.x + 4, wa.x + wa.width - PILL_SIZE - 4)
  y = clampValue(y, wa.y + 4, wa.y + wa.height - PILL_SIZE - 4)
  const win = await ensureLiveWindow('pill')
  if (lastLiveState !== state || win.isDestroyed()) return
  win.setBounds({ x: Math.round(x), y: Math.round(y), width: PILL_SIZE, height: PILL_SIZE })
  win.webContents.send('live:state', state)
  if (!win.isVisible()) win.showInactive()
}

async function updateCardWindow(state: LiveState) {
  const issue = state.activeIssueId ? state.issues.find((item) => item.id === state.activeIssueId) : null
  const visible = Boolean(issue) && state.active && !state.panelOpen
  if (!visible || !issue) {
    if (cardWin && !cardWin.isDestroyed() && cardWin.isVisible()) cardWin.hide()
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
  if (lastLiveState !== state || win.isDestroyed()) return
  win.setBounds({ x, y, width, height })
  win.webContents.send('live:state', state)
  if (!win.isVisible()) win.showInactive()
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

function applyHover() {
  if (cardHideTimer) clearTimeout(cardHideTimer)
  cardHideTimer = null
  if (!live) return
  const next = underlineHover ?? cardHover ?? null
  if (next) {
    live.setActiveIssue(next)
    return
  }
  cardHideTimer = setTimeout(() => {
    cardHideTimer = null
    if (!underlineHover && !cardHover) live?.setActiveIssue(null)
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
    hideLiveWindows()
  } else {
    if (!state.activeIssueId) {
      underlineHover = null
      cardHover = null
    }
    void updateUnderlineWindow(state)
    void updatePillWindow(state)
    void updateCardWindow(state)
  }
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
  clipboard.writeText(finalText)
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
    patch.voice !== undefined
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
  ipcMain.on('live:hover', (_event, id: unknown) => {
    underlineHover = typeof id === 'string' ? id : null
    applyHover()
  })
  ipcMain.on('live:card-active', (_event, id: unknown) => {
    cardHover = typeof id === 'string' ? id : null
    applyHover()
  })
  ipcMain.on('live:open-panel', () => {
    live?.openPanel()
  })
  ipcMain.on('live:close-panel', () => {
    live?.closePanel()
  })
  ipcMain.handle('live:accept', async (_event, issueId: unknown) => {
    if (typeof issueId !== 'string' || !live) return { ok: false, error: 'That fix is no longer available.' }
    const before = live.getState()
    const issue = before.issues.find((item) => item.id === issueId)
    const result = await live.accept(issueId)
    if (result.ok) {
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
    }
    return result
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
