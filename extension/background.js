// Pencraft extension background service worker.
// Keeps a WebSocket to the local Pencraft desktop app (127.0.0.1 only, with
// the per-install token), forwards check requests from content scripts and
// sends a periodic heartbeat so the desktop app can hide its own overlay in
// Chromium windows handled by this extension.

const DEFAULT_PORT = 47631
const config = { port: DEFAULT_PORT, token: '', enabled: true, showTone: true }
let socket = null
let connected = false
let lastError = ''
let lastUrl = ''
let reconnectTimer = null
let heartbeatTimer = null
let bridgeSeq = 0
const pending = new Map()

async function loadConfig() {
  try {
    const data = await chrome.storage.local.get({ port: DEFAULT_PORT, token: '', enabled: true, showTone: true })
    config.port = Number(data.port) || DEFAULT_PORT
    config.token = String(data.token || '')
    config.enabled = data.enabled !== false
    config.showTone = data.showTone !== false
  } catch {
    // Defaults stay.
  }
}

/** Chrome and Firefox return a Promise or take a callback; never let either throw. */
function safeTabSend(tabId, payload) {
  try {
    const ret = chrome.tabs.sendMessage(tabId, payload)
    if (ret && typeof ret.catch === 'function') ret.catch(() => {})
  } catch {
    // Tab closed or extension reloaded.
  }
}

function safeStore(values) {
  try {
    const ret = chrome.storage.local.set(values)
    if (ret && typeof ret.catch === 'function') ret.catch(() => {})
  } catch {
    // Storage is best effort.
  }
}

function kindFor(bridgeType) {
  if (bridgeType === 'check') return 'check'
  if (bridgeType === 'check_ai') return 'ai'
  if (bridgeType === 'add_dictionary') return 'dictionary'
  if (bridgeType === 'get_snippets') return 'snippets'
  return ''
}

function broadcastTonePref() {
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (typeof tab.id !== 'number') continue
      safeTabSend(tab.id, { type: 'pc-tone-pref', showTone: config.showTone })
    }
  })
}

function setConnected(next, error) {
  const changed = connected !== next
  connected = next
  if (error !== undefined) lastError = error
  if (changed || error) broadcastBridge()
}

function broadcastBridge() {
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (typeof tab.id !== 'number') continue
      safeTabSend(tab.id, { type: 'pc-bridge', connected, error: lastError })
    }
  })
}

function replyPending(result) {
  for (const [, entry] of pending) {
    try {
      safeTabSend(entry.tabId, { type: 'pc-result', ...result, id: entry.msgId, bridgeId: entry.bridgeId })
    } catch {
      // Tab closed.
    }
  }
  pending.clear()
}

function sendWs(payload) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false
  try {
    socket.send(JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

function startHeartbeat() {
  clearInterval(heartbeatTimer)
  sendWs({ type: 'heartbeat', url: lastUrl || '' })
  heartbeatTimer = setInterval(() => {
    sendWs({ type: 'heartbeat', url: lastUrl || '' })
  }, 4000)
}

function connect() {
  clearTimeout(reconnectTimer)
  reconnectTimer = null
  clearInterval(heartbeatTimer)
  if (socket) {
    try {
      socket.onclose = null
      socket.onerror = null
      socket.onmessage = null
      socket.onopen = null
      socket.close()
    } catch {
      // ignore
    }
    socket = null
  }
  if (!config.enabled || !config.token) {
    setConnected(false, !config.token ? 'Add the token from Pencraft Settings.' : 'Turned off.')
    scheduleReconnect()
    return
  }
  let ws
  try {
    ws = new WebSocket(`ws://127.0.0.1:${config.port}/ws?token=${encodeURIComponent(config.token)}`)
  } catch (error) {
    setConnected(false, error instanceof Error ? error.message : 'Could not open the local bridge.')
    scheduleReconnect()
    return
  }
  socket = ws
  ws.onopen = () => {
    if (socket !== ws) return
    setConnected(true, '')
    startHeartbeat()
  }
  ws.onmessage = (event) => {
    if (socket !== ws) return
    let msg
    try {
      msg = JSON.parse(String(event.data))
    } catch {
      return
    }
    if (!msg || typeof msg !== 'object') return
    const bridgeId = typeof msg.id === 'string' ? msg.id : ''
    const entry = pending.get(bridgeId)
    if (!entry) return
    pending.delete(bridgeId)
    const kind = msg.type === 'check_result' ? 'check' : msg.type === 'ai_result' ? 'ai' : msg.type === 'dictionary_result' ? 'dictionary' : msg.type === 'snippets_result' ? 'snippets' : ''
    const result = {
      type: 'pc-result',
      kind,
      id: entry.msgId,
      issues: msg.issues,
      languageName: msg.languageName,
      engineLabel: msg.engineLabel,
      error: msg.error,
      ok: msg.ok,
      tone: msg.tone,
      stats: msg.stats,
      snippets: msg.snippets,
    }
    safeTabSend(entry.tabId, result)
  }
  ws.onerror = () => {
    if (socket === ws) setConnected(false, 'Pencraft is not reachable on 127.0.0.1. Is the app open?')
  }
  ws.onclose = () => {
    if (socket !== ws) return
    socket = null
    setConnected(false, lastError || 'Pencraft is not reachable on 127.0.0.1. Is the app open?')
    replyPending({ error: 'offline' })
    scheduleReconnect()
  }
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    connect()
  }, 3000)
}

function forward(tabId, msgId, bridgeType, fields) {
  const bridgeId = `b${++bridgeSeq}`
  const kind = kindFor(bridgeType)
  if (!sendWs({ type: bridgeType, id: bridgeId, ...fields })) {
    safeTabSend(tabId, { type: 'pc-result', kind, id: msgId, error: 'offline' })
    return
  }
  pending.set(bridgeId, { tabId, msgId, bridgeId })
  setTimeout(() => {
    if (!pending.has(bridgeId)) return
    pending.delete(bridgeId)
    safeTabSend(tabId, { type: 'pc-result', kind, id: msgId, error: 'timeout' })
  }, 20000)
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return undefined
  const tabId = sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null
  switch (msg.type) {
    case 'pc-check':
      if (tabId !== null && typeof msg.text === 'string') forward(tabId, msg.id, 'check', { text: msg.text })
      return undefined
    case 'pc-check-ai':
      if (tabId !== null && typeof msg.text === 'string') forward(tabId, msg.id, 'check_ai', { text: msg.text })
      return undefined
    case 'pc-add-dictionary':
      if (tabId !== null && typeof msg.word === 'string') forward(tabId, msg.id, 'add_dictionary', { word: msg.word })
      return undefined
    case 'pc-snippets':
      if (tabId !== null) forward(tabId, msg.id, 'get_snippets', {})
      return undefined
    case 'pc-fix-accepted':
      if (connected) {
        sendWs({
          type: 'fix_accepted',
          count: typeof msg.count === 'number' && Number.isFinite(msg.count) ? msg.count : 1,
          category: typeof msg.category === 'string' ? msg.category : undefined,
        })
      }
      return undefined
    case 'active-url':
      if (typeof msg.url === 'string' && msg.url) {
        lastUrl = msg.url
        if (connected) sendWs({ type: 'heartbeat', url: lastUrl })
      }
      return undefined
    case 'status':
      sendResponse({ connected, port: config.port, token: config.token, enabled: config.enabled, showTone: config.showTone, lastError })
      return true
    case 'config': {
      const nextPort = Number(msg.port)
      config.port = Number.isFinite(nextPort) && nextPort > 1023 && nextPort < 65536 ? Math.floor(nextPort) : DEFAULT_PORT
      config.token = typeof msg.token === 'string' ? msg.token.trim() : config.token
      config.enabled = msg.enabled !== false
      config.showTone = msg.showTone !== false
      safeStore({ port: config.port, token: config.token, enabled: config.enabled, showTone: config.showTone })
      lastError = ''
      connect()
      broadcastTonePref()
      sendResponse({ ok: true })
      return true
    }
    default:
      return undefined
  }
})

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  let changed = false
  if (changes.port) {
    config.port = Number(changes.port.newValue) || DEFAULT_PORT
    changed = true
  }
  if (changes.token) {
    config.token = String(changes.token.newValue || '')
    changed = true
  }
  if (changes.enabled) {
    config.enabled = changes.enabled.newValue !== false
    changed = true
  }
  if (changes.showTone) {
    config.showTone = changes.showTone.newValue !== false
    broadcastTonePref()
  }
  if (changed) connect()
})

chrome.runtime.onStartup.addListener(() => {
  void loadConfig().then(connect)
})

chrome.runtime.onInstalled.addListener(() => {
  void loadConfig().then(connect)
})

void loadConfig().then(connect)
