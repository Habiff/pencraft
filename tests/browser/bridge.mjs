// Mock Pencraft local bridge for browser extension tests.
// Speaks the same WebSocket JSON messages as desktop/electron/extension-bridge.ts.
// Uses synthetic text and tokens only; never touches the network beyond 127.0.0.1.

import { createServer } from 'node:http'
import { WsHub } from './ws.mjs'

export const TEST_TOKEN = 'pctest_a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6'
export const TEST_SNIPPETS = [
  { id: 'sn-1', trigger: 'addr', expansion: '42 Market Street, Springfield', note: 'Address' },
  { id: 'sn-2', trigger: 'sig', expansion: 'Best regards, Maya', note: 'Sign-off' },
  { id: 'sn-3', trigger: ';shrug', expansion: 'Noted, thank you.', note: 'Short reply' },
]

const RULES = [
  { category: 'Spelling', original: 'Teh', replacement: 'The', note: 'Did you mean the definite article?', source: 'builtin' },
  { category: 'Grammar', original: 'jump', replacement: 'jumps', note: 'Use “jumps” with a singular subject.', source: 'builtin' },
  { category: 'Spelling', original: 'recieve', replacement: 'receive', note: 'Did you mean to spell “recieve” this way?', source: 'builtin' },
]

export function findIssues(text) {
  const issues = []
  for (const rule of RULES) {
    const escaped = rule.original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`\\b${escaped}\\b`, 'g')
    let match
    while ((match = re.exec(text)) !== null) {
      issues.push({
        id: `mock-${match.index}-${match.index + rule.original.length}`,
        start: match.index,
        end: match.index + rule.original.length,
        original: match[0],
        replacement: rule.replacement,
        category: rule.category,
        note: rule.note,
        source: rule.source,
      })
    }
  }
  return issues.sort((a, b) => a.start - b.start)
}

function wordCount(text) {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}

export class MockBridge {
  constructor({ token = TEST_TOKEN, host = '127.0.0.1', port = 0, snippets = TEST_SNIPPETS, tone = { key: 'friendly', label: 'Friendly', confidence: 0.82 } } = {}) {
    this.token = token
    this.host = host
    this.requestedPort = port
    this.port = port
    this.snippets = snippets
    this.tone = tone
    this.server = null
    this.messages = []
    this.authRejects = 0
    this.authRejectKinds = []
    this.connections = 0
    this.totalConnections = 0
    this.hub = null
    this.aiIssues = []
    this.writeReply = 'Revised: The quick brown fox jumps over the lazy dog.'
  }

  async start(port = this.requestedPort || 0) {
    if (this.server) throw new Error('Bridge already started')
    const server = createServer((req, res) => {
      if (req.method === 'GET' && (req.url === '/health' || req.url === '/')) {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify({ ok: true, app: 'Pencraft mock', websocket: true }))
        return
      }
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false }))
    })
    this.hub = new WsHub({
      token: this.token,
      onReject: (kind) => {
        this.authRejects += 1
        this.authRejectKinds.push(kind)
      },
      onConnect: (client) => {
        this.connections += 1
        this.totalConnections += 1
        this.hub.send(client, { type: 'welcome', app: 'Pencraft', version: 1 })
      },
      onDisconnect: () => {
        this.connections = Math.max(0, this.connections - 1)
      },
      onMessage: (client, msg) => this.handleMessage(client, msg),
    })
    server.on('upgrade', (req, socket) => this.hub.handleUpgrade(req, socket))
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, this.host, () => {
        server.removeListener('error', reject)
        resolve()
      })
    })
    this.server = server
    this.port = server.address().port
    return this.port
  }

  async stop() {
    if (!this.server) return
    this.hub?.closeClients()
    await new Promise((resolve) => {
      this.server.close(() => resolve())
      this.server.closeAllConnections?.()
    })
    this.server = null
    this.connections = 0
  }

  send(client, payload) {
    this.hub?.send(client, payload)
  }

  handleMessage(client, msg) {
    const { type } = msg
    const id = typeof msg.id === 'string' ? msg.id : ''
    this.messages.push({
      at: Date.now(),
      type,
      id,
      text: typeof msg.text === 'string' ? msg.text : undefined,
      word: typeof msg.word === 'string' ? msg.word : undefined,
      instruction: typeof msg.instruction === 'string' ? msg.instruction : undefined,
      active: msg.active,
      count: msg.count,
      category: msg.category,
    })
    switch (type) {
      case 'heartbeat': {
        this.hub.send(client, { type: 'pong', id })
        break
      }
      case 'field-focus':
      case 'fix_accepted':
      case 'hello':
        break
      case 'check': {
        const text = typeof msg.text === 'string' ? msg.text.slice(0, 20_000) : ''
        const issues = findIssues(text)
        this.hub.send(client, {
          type: 'check_result',
          id,
          issues,
          languageName: 'English (US)',
          tone: this.tone,
          stats: { words: wordCount(text), characters: text.length, sentences: 1 },
        })
        break
      }
      case 'check_ai': {
        this.hub.send(client, { type: 'ai_result', id, issues: this.aiIssues, engineLabel: 'Mock AI' })
        break
      }
      case 'get_snippets': {
        this.hub.send(client, { type: 'snippets_result', id, snippets: this.snippets })
        break
      }
      case 'add_dictionary': {
        this.hub.send(client, { type: 'dictionary_result', id, ok: true, word: msg.word })
        break
      }
      case 'write': {
        this.hub.send(client, { type: 'write_result', id, text: this.writeReply })
        break
      }
      default:
        break
    }
  }

  checkMessages() {
    return this.messages.filter((m) => m.type === 'check')
  }

  messagesOfType(type) {
    return this.messages.filter((m) => m.type === type)
  }

  clearMessages() {
    this.messages = []
  }
}
