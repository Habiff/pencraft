// Safe bridge between the renderers and the Electron main process.

import { contextBridge, ipcRenderer } from 'electron'
import type { AssistState, PencraftApi } from '../shared/api'
import type {
  AiDetectionResult,
  AppState,
  LanguagePackInfo,
  LanguagePackProgress,
  LightAiStatus,
  LiveState,
  OverlayState,
  UpdateState,
} from '../shared/types'

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, value: T) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: PencraftApi = {
  cloud: (action, packId) => ipcRenderer.invoke('cloud:account', action, packId),
  activateTeams: (input) => ipcRenderer.invoke('teams:activate', input),
  getState: () => ipcRenderer.invoke('app:get-state'),
  onState: (callback: (state: AppState) => void) => subscribe('app:state', callback),
  onNavigate: (callback: (tab: string) => void) => subscribe('app:navigate', callback),
  onLightStatus: (callback: (status: LightAiStatus) => void) => subscribe('ai:status', callback),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  listLanguages: () => ipcRenderer.invoke('languages:list'),
  downloadLanguage: (id) => ipcRenderer.invoke('languages:download', id),
  setLanguageEnabled: (id, enabled) => ipcRenderer.invoke('languages:set-enabled', id, enabled),
  removeLanguage: (id) => ipcRenderer.invoke('languages:remove', id),
  onLanguageProgress: (callback: (progress: LanguagePackProgress) => void) => subscribe('languages:progress', callback),
  onLanguagesChanged: (callback: (languages: LanguagePackInfo[]) => void) => subscribe('languages:changed', callback),
  lightStart: () => ipcRenderer.invoke('ai:light-start'),
  lightStop: () => ipcRenderer.invoke('ai:light-stop'),
  lightDownload: () => ipcRenderer.invoke('ai:light-download'),
  lightCancelDownload: () => ipcRenderer.invoke('ai:light-cancel-download'),
  lightRemove: () => ipcRenderer.invoke('ai:light-remove'),
  account: {
    start: (provider) => ipcRenderer.invoke('account:start', provider),
    complete: (provider, code) => ipcRenderer.invoke('account:complete', provider, code),
    cancel: () => ipcRenderer.invoke('account:cancel'),
    signOut: () => ipcRenderer.invoke('account:sign-out'),
    setModel: (model) => ipcRenderer.invoke('account:set-model', model),
    use: () => ipcRenderer.invoke('account:use'),
  },
  openAccessibilitySettings: () => ipcRenderer.invoke('app:open-accessibility'),
  detectAi: () => ipcRenderer.invoke('ai:detect') as Promise<AiDetectionResult>,
  useConnector: (id) => ipcRenderer.invoke('ai:use-connector', id),
  testCustom: (config) => ipcRenderer.invoke('ai:test-custom', config),
  saveCustom: (config) => ipcRenderer.invoke('ai:save-custom', config),
  clearCustomKey: () => ipcRenderer.invoke('ai:clear-custom-key'),
  regenerateExtensionToken: () => ipcRenderer.invoke('extension:regenerate-token'),
  openExtensionFolder: () => ipcRenderer.invoke('extension:open-folder'),
  updates: {
    getState: () => ipcRenderer.invoke('update:get-state') as Promise<UpdateState>,
    onState: (callback: (state: UpdateState) => void) => subscribe('update:state', callback),
    check: () => ipcRenderer.invoke('update:check') as Promise<UpdateState>,
    download: () => ipcRenderer.invoke('update:download') as Promise<UpdateState>,
    cancel: () => ipcRenderer.invoke('update:cancel') as Promise<UpdateState>,
    install: () => ipcRenderer.invoke('update:install') as Promise<UpdateState>,
  },
  checkText: (input) => ipcRenderer.invoke('check:run', input),
  writing: {
    run: (input) => ipcRenderer.invoke('writing:run', input),
    chat: (input) => ipcRenderer.invoke('writing:chat', input),
    originality: (text, references) => ipcRenderer.invoke('writing:originality', { text, references }),
    recordFixes: (count, category) => ipcRenderer.invoke('writing:record-fixes', count, category),
  },
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  openDataFolder: () => ipcRenderer.invoke('app:open-data-folder'),
  live: {
    getState: () => ipcRenderer.invoke('live:get-state'),
    onState: (callback: (state: LiveState) => void) => subscribe('live:state', callback),
    onPanelState: (callback: (state: LiveState | null) => void) => subscribe('live:panel-state', callback),
    accept: (issueId, cid, expected) => ipcRenderer.invoke('live:accept', issueId, cid, expected),
    acceptSentence: (issueId, cid, expected) => ipcRenderer.invoke('live:accept-sentence', issueId, cid, expected),
    dismiss: (issueId) => ipcRenderer.invoke('live:dismiss', issueId),
    addToDictionary: (issueId) => ipcRenderer.invoke('live:add-dictionary', issueId),
    hover: (issueId) => ipcRenderer.send('live:hover', issueId),
    openPanel: () => ipcRenderer.send('live:open-panel'),
    closePanel: () => ipcRenderer.send('live:close-panel'),
    setCardActive: (issueId) => ipcRenderer.send('live:card-active', issueId),
    trace: (cid, scope, event, data) => ipcRenderer.send('pencraft:trace', cid, scope, event, data),
  },
  bubble: {
    dragStart: () => ipcRenderer.invoke('bubble:drag-start'),
    dragEnd: () => ipcRenderer.invoke('bubble:drag-end'),
    setInteractive: (on) => ipcRenderer.send('bubble:interactive', on),
    open: () => ipcRenderer.send('bubble:open'),
    menu: () => ipcRenderer.send('bubble:menu'),
    pauseApp: () => ipcRenderer.send('bubble:pause-app'),
  },
  assist: {
    getState: () => ipcRenderer.invoke('assist:get-state'),
    onState: (callback: (state: AssistState) => void) => subscribe('assist:state', callback),
    onOpened: (callback: () => void) => subscribe('assist:opened', callback),
    focusInput: () => ipcRenderer.send('assist:focus-input'),
    close: () => ipcRenderer.send('assist:close'),
    resize: (height) => ipcRenderer.send('assist:resize', height),
    openSettings: () => ipcRenderer.send('assist:open-settings'),
    generate: (input) => ipcRenderer.invoke('assist:generate', input),
    insert: (input) => ipcRenderer.invoke('assist:insert', input),
  },
  overlay: {
    getState: () => ipcRenderer.invoke('overlay:get-state'),
    onState: (callback: (state: OverlayState) => void) => subscribe('overlay:state', callback),
    apply: (selectedIds) => ipcRenderer.invoke('overlay:apply', selectedIds),
    setSelection: (selectedIds) => ipcRenderer.send('overlay:set-selection', selectedIds),
    copy: (selectedIds) => ipcRenderer.invoke('overlay:copy', selectedIds),
    close: () => ipcRenderer.invoke('overlay:close'),
    retry: () => ipcRenderer.invoke('overlay:retry'),
    recheck: () => ipcRenderer.invoke('overlay:recheck'),
  },
}

contextBridge.exposeInMainWorld('pencraft', api)
