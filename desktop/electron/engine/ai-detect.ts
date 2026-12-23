// Finds AI that is already on this PC: local OpenAI-compatible model servers,
// API keys in the user's environment (OpenAI/GPT, Claude, Gemini, Grok and
// others), and installed AI desktop apps or command line tools. Only connector
// metadata goes to the renderer; API keys stay in the main process.

import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import type { AiConnector, AiDetectionResult } from '../../shared/types'

interface LocalServer {
  id: string
  name: string
  endpoint: string
  provider: string
}

const LOCAL_SERVERS: LocalServer[] = [
  { id: 'ollama', name: 'Ollama', provider: 'ollama', endpoint: 'http://127.0.0.1:11434/v1' },
  { id: 'lmstudio', name: 'LM Studio', provider: 'lmstudio', endpoint: 'http://127.0.0.1:1234/v1' },
  { id: 'llamacpp', name: 'llama.cpp server', provider: 'llamacpp', endpoint: 'http://127.0.0.1:8080/v1' },
  { id: 'vllm', name: 'vLLM', provider: 'vllm', endpoint: 'http://127.0.0.1:8000/v1' },
  { id: 'jan', name: 'Jan', provider: 'jan', endpoint: 'http://127.0.0.1:1337/v1' },
  { id: 'gpt4all', name: 'GPT4All', provider: 'gpt4all', endpoint: 'http://127.0.0.1:4891/v1' },
  { id: 'koboldcpp', name: 'KoboldCpp', provider: 'koboldcpp', endpoint: 'http://127.0.0.1:5001/v1' },
  { id: 'textgen', name: 'text-generation-webui', provider: 'textgen', endpoint: 'http://127.0.0.1:5000/v1' },
]

interface KeyProvider {
  provider: string
  name: string
  env: string[]
  base: string
  docs: string
  prefer?: string[]
  stripPrefix?: string
}

const KEY_PROVIDERS: KeyProvider[] = [
  {
    provider: 'openai',
    name: 'OpenAI (GPT)',
    env: ['OPENAI_API_KEY'],
    base: 'https://api.openai.com/v1',
    docs: 'https://platform.openai.com/api-keys',
    prefer: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-5-mini', 'gpt-4o', 'gpt-4.1', 'gpt-5', 'o4-mini'],
  },
  {
    provider: 'anthropic',
    name: 'Claude (Anthropic)',
    env: ['ANTHROPIC_API_KEY'],
    base: 'https://api.anthropic.com/v1',
    docs: 'https://console.anthropic.com/settings/keys',
    prefer: ['haiku', 'sonnet', 'opus'],
  },
  {
    provider: 'google',
    name: 'Gemini (Google)',
    env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY'],
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    docs: 'https://aistudio.google.com/apikey',
    prefer: ['flash-lite', 'flash', 'pro'],
    stripPrefix: 'models/',
  },
  {
    provider: 'xai',
    name: 'Grok (xAI)',
    env: ['XAI_API_KEY', 'GROK_API_KEY'],
    base: 'https://api.x.ai/v1',
    docs: 'https://console.x.ai',
    prefer: ['grok-4-fast', 'grok-3-mini', 'grok-4', 'grok-3', 'grok-2'],
  },
  {
    provider: 'groq',
    name: 'Groq',
    env: ['GROQ_API_KEY'],
    base: 'https://api.groq.com/openai/v1',
    docs: 'https://console.groq.com/keys',
    prefer: ['llama-3.3-70b', 'llama-3.1-8b', 'gpt-oss', 'qwen'],
  },
  {
    provider: 'openrouter',
    name: 'OpenRouter',
    env: ['OPENROUTER_API_KEY'],
    base: 'https://openrouter.ai/api/v1',
    docs: 'https://openrouter.ai/keys',
    prefer: ['gpt-4o-mini', 'claude', 'gemini', 'llama'],
  },
  {
    provider: 'deepseek',
    name: 'DeepSeek',
    env: ['DEEPSEEK_API_KEY'],
    base: 'https://api.deepseek.com/v1',
    docs: 'https://platform.deepseek.com/api_keys',
    prefer: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    provider: 'mistral',
    name: 'Mistral',
    env: ['MISTRAL_API_KEY'],
    base: 'https://api.mistral.ai/v1',
    docs: 'https://console.mistral.ai/api-keys',
    prefer: ['mistral-small', 'mistral-medium', 'mistral-large'],
  },
  {
    provider: 'together',
    name: 'Together AI',
    env: ['TOGETHER_API_KEY'],
    base: 'https://api.together.xyz/v1',
    docs: 'https://api.together.ai/settings/api-keys',
    prefer: ['llama', 'qwen', 'mistral'],
  },
  {
    provider: 'cerebras',
    name: 'Cerebras',
    env: ['CEREBRAS_API_KEY'],
    base: 'https://api.cerebras.ai/v1',
    docs: 'https://cloud.cerebras.ai',
    prefer: ['llama', 'qwen', 'gpt-oss'],
  },
]

interface AppProbe {
  id: string
  label: string
  pattern: RegExp
  provider?: string
  note: string
  binaries?: string[]
}

const AI_APPS: AppProbe[] = [
  {
    id: 'chatgpt-app',
    label: 'ChatGPT app',
    pattern: /chatgpt|openai/i,
    provider: 'openai',
    note: 'The desktop app does not offer a local API. Add an OpenAI API key to use GPT models.',
    binaries: ['codex'],
  },
  {
    id: 'claude-app',
    label: 'Claude app',
    pattern: /claude/i,
    provider: 'anthropic',
    note: 'The desktop app does not offer a local API. Add an Anthropic API key to use Claude models.',
    binaries: ['claude'],
  },
  {
    id: 'gemini-app',
    label: 'Gemini app',
    pattern: /gemini/i,
    provider: 'google',
    note: 'The desktop app does not offer a local API. Add a Gemini API key to use Google models.',
    binaries: ['gemini'],
  },
  {
    id: 'grok-app',
    label: 'Grok app',
    pattern: /\bgrok\b/i,
    provider: 'xai',
    note: 'The desktop app does not offer a local API. Add an xAI API key to use Grok models.',
    binaries: ['grok'],
  },
  {
    id: 'copilot-app',
    label: 'Microsoft Copilot',
    pattern: /copilot/i,
    note: 'Copilot does not offer a local API. Use a local model or an OpenAI-compatible endpoint instead.',
  },
  {
    id: 'ollama-app',
    label: 'Ollama',
    pattern: /ollama/i,
    provider: 'ollama',
    note: 'Start Ollama or run a model to make it available on 127.0.0.1:11434.',
    binaries: ['ollama'],
  },
  {
    id: 'lmstudio-app',
    label: 'LM Studio',
    pattern: /lm ?studio/i,
    provider: 'lmstudio',
    note: 'Start the local server in LM Studio (Developer tab) to make it available on 127.0.0.1:1234.',
    binaries: ['lms'],
  },
  {
    id: 'gpt4all-app',
    label: 'GPT4All',
    pattern: /gpt4all/i,
    provider: 'gpt4all',
    note: 'Enable the local API server in GPT4All to make it available on 127.0.0.1:4891.',
    binaries: [],
  },
  {
    id: 'jan-app',
    label: 'Jan',
    pattern: /\bjan\b/i,
    provider: 'jan',
    note: 'Start the local API server in Jan to make it available on 127.0.0.1:1337.',
    binaries: [],
  },
  {
    id: 'kobold-app',
    label: 'KoboldCpp',
    pattern: /kobold/i,
    provider: 'koboldcpp',
    note: 'Launch KoboldCpp with its API enabled to make it available on 127.0.0.1:5001.',
    binaries: ['koboldcpp'],
  },
  {
    id: 'msty-app',
    label: 'Msty',
    pattern: /msty/i,
    provider: 'ollama',
    note: 'Msty can expose a local endpoint. Check its local API settings.',
    binaries: [],
  },
]

interface CachedConnector {
  connector: AiConnector
  apiKey: string
  envVar?: string
}

const lastConnectors = new Map<string, CachedConnector>()

function looksNonChat(id: string): boolean {
  return /embed|embedding|whisper|tts|audio|speech|realtime|transcribe|moderation|dall-e|dalle|sora|veo|imagen|image|rerank|search|guard|safeguard|classifier|codex-mini/i.test(id)
}

function normalizeModelId(provider: string, raw: string, stripPrefix?: string): string {
  let id = raw.trim()
  if (stripPrefix && id.startsWith(stripPrefix)) id = id.slice(stripPrefix.length)
  if (provider === 'google' && id.startsWith('models/')) id = id.slice('models/'.length)
  return id
}

function pickModel(provider: string, models: string[], prefer?: string[]): string | undefined {
  const usable = models.filter((m) => m && !looksNonChat(m))
  if (usable.length === 0) return models[0]
  for (const hint of prefer ?? []) {
    const lower = hint.toLowerCase()
    const match = usable.find((m) => m.toLowerCase().includes(lower))
    if (match) return match
  }
  return usable[0]
}

async function probeModels(endpoint: string, apiKey: string | undefined, timeoutMs: number): Promise<string[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers: Record<string, string> = {}
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`
    const response = await fetch(`${endpoint.replace(/\/+$/, '')}/models`, { headers, signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const json = (await response.json()) as { data?: Array<{ id?: unknown }> }
    if (!Array.isArray(json?.data)) throw new Error('Unexpected model list.')
    return json.data.map((item) => (typeof item?.id === 'string' ? item.id : '')).filter(Boolean)
  } finally {
    clearTimeout(timer)
  }
}

function listNames(dir: string, depth = 2, prefix = ''): string[] {
  const out: string[] = []
  if (depth < 0) return out
  try {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name
      out.push(prefix + name.replace(/\.(lnk|exe|appref-ms)$/i, ''))
      if (entry.isDirectory() && depth > 0) {
        out.push(...listNames(join(dir, name), depth - 1, `${prefix}${name} / `))
      }
    }
  } catch {
    // Folder missing or unreadable.
  }
  return out
}

function findInstalledApps(connectedProviders: Set<string>, envKeys: Set<string>): AiConnector[] {
  const names: string[] = []
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA
    const programData = process.env.ProgramData
    const localAppData = process.env.LOCALAPPDATA
    const roots = [
      appData ? join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
      programData ? join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
      localAppData ? join(localAppData, 'Programs') : '',
      'C:\\Program Files',
      'C:\\Program Files (x86)',
    ].filter(Boolean)
    for (const root of roots) names.push(...listNames(root, 2))
  }
  // Command line tools on PATH.
  const pathDirs = (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean)
  const binaryMatches = new Set<string>()
  for (const app of AI_APPS) {
    for (const bin of app.binaries ?? []) {
      for (const dir of pathDirs.slice(0, 40)) {
        const candidates = process.platform === 'win32' ? [`${bin}.exe`, `${bin}.cmd`, `${bin}.bat`] : [bin]
        if (candidates.some((file) => existsSync(join(dir, file)))) {
          binaryMatches.add(app.id)
          break
        }
      }
      if (binaryMatches.has(app.id)) break
    }
  }

  const apps: AiConnector[] = []
  const seen = new Set<string>()
  for (const app of AI_APPS) {
    const foundByName = names.some((name) => app.pattern.test(name))
    const foundByBinary = binaryMatches.has(app.id)
    if (!foundByName && !foundByBinary) continue
    if (seen.has(app.id)) continue
    seen.add(app.id)
    const linked = app.provider ? connectedProviders.has(app.provider) : false
    const keyKnown = app.provider
      ? KEY_PROVIDERS.find((p) => p.provider === app.provider)?.env.some((name) => envKeys.has(name)) ?? false
      : false
    let detail = app.note
    if (linked) detail = 'Found and connected above. You can use it now.'
    else if (keyKnown) detail = 'Installed. An API key was found for this provider and is listed above.'
    else if (foundByBinary && !foundByName) detail = `Command line tool found on PATH. ${app.note}`
    apps.push({
      id: app.id,
      name: app.label,
      kind: 'app',
      provider: app.provider ?? app.id,
      status: 'app-only',
      detail,
      docsUrl: app.provider ? KEY_PROVIDERS.find((p) => p.provider === app.provider)?.docs : undefined,
    })
  }
  return apps
}

export async function detectAiConnectors(): Promise<AiDetectionResult> {
  lastConnectors.clear()
  const connectors: AiConnector[] = []

  // 1. Local servers, probed in parallel on loopback only.
  const localResults = await Promise.all(
    LOCAL_SERVERS.map(async (server) => {
      try {
        const rawModels = await probeModels(server.endpoint, undefined, 1200)
        const models = [...new Set(rawModels.map((id) => normalizeModelId(server.provider, id)))]
        const model = pickModel(server.provider, models)
        return { server, models, model }
      } catch {
        return null
      }
    }),
  )
  for (const result of localResults) {
    if (!result) continue
    const { server, models, model } = result
    const connector: AiConnector = {
      id: `local:${server.id}`,
      name: server.name,
      kind: 'local',
      provider: server.provider,
      endpoint: server.endpoint,
      model,
      models: models.slice(0, 60),
      status: model ? 'ready' : 'unverified',
      detail: model
        ? `Running on this PC at ${server.endpoint.replace(/^http:\/\//, '')}${models.length ? ` · ${models.length} model${models.length === 1 ? '' : 's'}` : ''}`
        : 'Server is running, but it did not list a model. Pick or type a model name in the form below.',
    }
    connectors.push(connector)
    lastConnectors.set(connector.id, { connector, apiKey: '' })
  }

  // 2. API keys already in the environment.
  const envKeys = new Set<string>()
  const keyResults = await Promise.all(
    KEY_PROVIDERS.map(async (provider) => {
      const envName = provider.env.find((name) => Boolean(process.env[name]?.trim()))
      if (!envName) return null
      envKeys.add(envName)
      const apiKey = (process.env[envName] ?? '').trim()
      try {
        const rawModels = await probeModels(provider.base, apiKey, 4000)
        const models = [...new Set(rawModels.map((id) => normalizeModelId(provider.provider, id, provider.stripPrefix)))]
        const model = pickModel(provider.provider, models, provider.prefer)
        return { provider, envName, apiKey, models, model, verified: true }
      } catch {
        return { provider, envName, apiKey, models: [] as string[], model: undefined, verified: false }
      }
    }),
  )
  for (const result of keyResults) {
    if (!result) continue
    const { provider, envName, apiKey, models, model, verified } = result
    const connector: AiConnector = {
      id: `key:${provider.provider}`,
      name: provider.name,
      kind: 'key',
      provider: provider.provider,
      endpoint: provider.base,
      model,
      models: models.slice(0, 60),
      envVar: envName,
      status: verified && model ? 'ready' : 'unverified',
      detail: verified && model
        ? `${envName} found on this PC · ${models.length} model${models.length === 1 ? '' : 's'} available${model ? ` · suggested: ${model}` : ''}`
        : `${envName} found on this PC, but the model list could not be read. You can still enter a model name in the form below.`,
      docsUrl: provider.docs,
    }
    connectors.push(connector)
    lastConnectors.set(connector.id, { connector, apiKey, envVar: envName })
  }

  const connectedProviders = new Set(connectors.map((item) => item.provider))
  const apps = findInstalledApps(connectedProviders, envKeys)
  return { scannedAt: Date.now(), connectors, apps }
}

export function getCachedConnector(id: string): CachedConnector | undefined {
  return lastConnectors.get(id)
}

export function connectorCounts(result: AiDetectionResult): { local: number; keys: number } {
  return {
    local: result.connectors.filter((item) => item.kind === 'local').length,
    keys: result.connectors.filter((item) => item.kind === 'key').length,
  }
}
