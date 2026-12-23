import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Moon,
  Play,
  Radar,
  Server,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import type { AiConnector, AiDetectionResult, AppState, ModelPresetKey } from '../../shared/types'
import { PROVIDER_PRESETS, presetFor } from './ui'

interface Props {
  state: AppState
  notify: (message: string, tone?: 'ok' | 'error') => void
  onState: (state: AppState) => void
}

const THREAD_OPTIONS = [1, 2, 3, 4, 6, 8]
const IDLE_OPTIONS = [
  { value: 0, label: 'Never' },
  { value: 5, label: 'After 5 minutes' },
  { value: 15, label: 'After 15 minutes' },
  { value: 30, label: 'After 30 minutes' },
  { value: 60, label: 'After 60 minutes' },
]

function sameEndpoint(a: string, b: string): boolean {
  const norm = (value: string) => {
    let s = value.trim().replace(/\/+$/, '')
    if (!s) return ''
    if (!/^https?:\/\//i.test(s)) s = `http://${s}`
    s = s.replace(/\/chat\/completions$/i, '')
    try {
      const url = new URL(s)
      if (!url.pathname || url.pathname === '/') url.pathname = '/v1'
      return url.toString().replace(/\/+$/, '').toLowerCase()
    } catch {
      return s.toLowerCase()
    }
  }
  return norm(a) === norm(b)
}

function connectorInitial(connector: AiConnector): string {
  const map: Record<string, string> = {
    openai: 'GPT',
    anthropic: 'CL',
    google: 'GM',
    xai: 'GK',
    groq: 'GQ',
    openrouter: 'OR',
    deepseek: 'DS',
    mistral: 'MI',
    together: 'TG',
    cerebras: 'CB',
    ollama: 'OL',
    lmstudio: 'LM',
    llamacpp: 'LC',
    vllm: 'VL',
    jan: 'JN',
    gpt4all: 'G4',
    koboldcpp: 'KC',
    textgen: 'TG',
  }
  return map[connector.provider] ?? connector.name.slice(0, 2).toUpperCase()
}

export function AiTab({ state, notify, onState }: Props) {
  const [lightBusy, setLightBusy] = useState(false)

  const saved = state.customModel
  const initialPreset: ModelPresetKey = saved?.preset ?? 'ollama'
  const [preset, setPreset] = useState<ModelPresetKey>(initialPreset)
  const [endpoint, setEndpoint] = useState(saved?.endpoint ?? presetFor(initialPreset).endpoint)
  const [model, setModel] = useState(saved?.model ?? presetFor(initialPreset).model)
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [formError, setFormError] = useState('')

  const [detection, setDetection] = useState<AiDetectionResult | null>(null)
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState('')
  const [usingId, setUsingId] = useState('')

  const mode = state.settings.engineMode
  const light = state.light
  const presetInfo = presetFor(preset)
  const useStoredKey =
    Boolean(saved?.hasApiKey) && !apiKey.trim() && saved?.preset === preset && sameEndpoint(saved?.endpoint ?? '', endpoint)
  const lightDownloading = light.state === 'downloading' || light.state === 'installing'
  const lightActive = mode === 'light' && light.installed

  const scan = useCallback(async () => {
    setScanning(true)
    setScanError('')
    try {
      const result = await window.pencraft.detectAi()
      setDetection(result)
    } catch (error) {
      setScanError(error instanceof Error ? error.message : 'Could not scan this PC for AI.')
    } finally {
      setScanning(false)
    }
  }, [])

  useEffect(() => {
    void scan()
  }, [scan])

  async function update(patch: Parameters<typeof window.pencraft.updateSettings>[0], successMessage?: string) {
    try {
      const res = await window.pencraft.updateSettings(patch)
      onState(res.state)
      if (res.error) {
        notify(res.error, 'error')
        return false
      }
      if (successMessage) notify(successMessage)
      return true
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save that setting.', 'error')
      return false
    }
  }

  async function handleLightDownload() {
    setLightBusy(true)
    try {
      const res = await window.pencraft.lightDownload()
      onState(res.state)
      if (!res.ok) notify(res.error || 'The Light AI download did not finish.', 'error')
      else notify('Light AI is installed and ready on this PC.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'The Light AI download did not finish.', 'error')
    } finally {
      setLightBusy(false)
    }
  }

  async function handleLightCancel() {
    try {
      const res = await window.pencraft.lightCancelDownload()
      onState(res.state)
    } catch {
      // The download state refreshes from the main process.
    }
  }

  async function handleLightRemove() {
    setLightBusy(true)
    try {
      const res = await window.pencraft.lightRemove()
      onState(res.state)
      if (!res.ok) notify(res.error || 'Could not remove Light AI.', 'error')
      else notify('Light AI files were removed from this PC.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not remove Light AI.', 'error')
    } finally {
      setLightBusy(false)
    }
  }

  async function handleLightStart() {
    setLightBusy(true)
    try {
      const res = await window.pencraft.lightStart()
      onState(res.state)
      if (!res.ok) notify(res.error || 'Light AI could not start.', 'error')
      else notify('Light AI is awake on CPU. It sleeps again when idle.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Light AI could not start.', 'error')
    } finally {
      setLightBusy(false)
    }
  }

  async function handleLightStop() {
    setLightBusy(true)
    try {
      const res = await window.pencraft.lightStop()
      onState(res.state)
      notify('Light AI is asleep. Its memory is free until the next AI check.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not put Light AI to sleep.', 'error')
    } finally {
      setLightBusy(false)
    }
  }

  async function handleUseConnector(connector: AiConnector) {
    if (usingId) return
    setUsingId(connector.id)
    try {
      const res = await window.pencraft.useConnector(connector.id)
      if (!res.ok || !res.state) {
        notify(res.error || 'Could not connect that AI.', 'error')
        return
      }
      onState(res.state)
      setTestResult(null)
      notify(`${connector.name} is now your AI engine.`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not connect that AI.', 'error')
    } finally {
      setUsingId('')
    }
  }

  function choosePreset(key: ModelPresetKey) {
    if (key === preset) return
    const info = presetFor(key)
    setPreset(key)
    setEndpoint(info.endpoint)
    setModel(info.model)
    if (key !== saved?.preset) setApiKey('')
    setTestResult(null)
    setFormError('')
  }

  async function handleTest() {
    if (!endpoint.trim()) {
      setFormError('Add a base URL first.')
      return
    }
    if (!model.trim()) {
      setFormError('Add a model name first.')
      return
    }
    setTesting(true)
    setTestResult(null)
    setFormError('')
    try {
      const res = await window.pencraft.testCustom({ preset, endpoint, model, apiKey, useStoredKey })
      setTestResult({ ok: res.ok, message: res.message })
    } catch (error) {
      setTestResult({ ok: false, message: error instanceof Error ? error.message : 'Could not connect.' })
    } finally {
      setTesting(false)
    }
  }

  async function handleSave() {
    if (!endpoint.trim() || !model.trim()) {
      setFormError('Add a base URL and a model name first.')
      return
    }
    setSaving(true)
    setFormError('')
    try {
      const res = await window.pencraft.saveCustom({ preset, endpoint, model, apiKey, useStoredKey })
      if (!res.ok || !res.state) {
        setFormError(res.error || 'Could not save this model.')
        return
      }
      onState(res.state)
      setApiKey('')
      setTestResult(null)
      notify(`${res.state.customModel?.model || 'Your model'} is now your AI engine.`)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save this model.')
    } finally {
      setSaving(false)
    }
  }

  async function handleClearKey() {
    try {
      const res = await window.pencraft.clearCustomKey()
      onState(res.state)
      setApiKey('')
      notify('Saved API key removed.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not remove the key.', 'error')
    }
  }

  const lightPercent = Math.max(0, Math.min(100, Math.round(light.downloadProgress ?? 0)))
  const lightDot =
    light.state === 'ready' ? 'dot pulse' : light.state === 'starting' || lightDownloading ? 'dot amber' : light.state === 'error' ? 'dot red' : 'dot grey'
  const lightDescription = !light.installed
    ? lightDownloading
      ? light.detail
      : light.canDownload
        ? 'Optional. Download it once (about 1.1 GB) and it runs on your CPU only. Pencraft does not bundle it, so the installer stays small.'
        : light.detail
    : light.detail ||
      (light.state === 'ready'
        ? 'Ready on CPU only. It answers in about a second and never uses your GPU.'
        : 'Asleep to save memory. It wakes on CPU only at the next AI check.')

  const readyConnectors = detection?.connectors ?? []
  const apps = detection?.apps ?? []
  const serverCount = readyConnectors.length

  return (
    <div className="stack">
      <section className={`engine-card${lightActive ? ' active' : ''}`}>
        <div className="engine-head">
          <span className="engine-ic">
            <Cpu aria-hidden />
          </span>
          <div className="engine-title">
            <h3>
              Light AI
              {lightActive ? (
                <span className="pill accent">Active engine</span>
              ) : light.installed ? (
                <span className="pill accent">Installed</span>
              ) : (
                <span className="pill">Free download · {light.modelSizeMB} MB</span>
              )}
            </h3>
            <p>
              A small Qwen2.5 1.5B proofreading model that runs on your CPU with llama.cpp. No GPU, no account, no internet once
              downloaded. It is not bundled in the installer; add it here only if you want it.
            </p>
          </div>
        </div>
        <div className="engine-body">
          <div className="meta-row">
            <span className="pill">
              <span className={lightDot} /> {light.modelLabel}
            </span>
            <span className="pill">CPU only · no GPU</span>
            <span className="pill">~{light.modelSizeMB} MB on disk</span>
            <span className="pill">Works offline</span>
          </div>

          {lightDownloading ? (
            <>
              <div className="status-line">
                <Download aria-hidden />
                <span style={{ flex: 1 }}>
                  {lightDescription}
                  {light.downloadReceivedMB != null && light.downloadTotalMB != null && (
                    <span className="muted"> · {light.downloadReceivedMB} MB of {light.downloadTotalMB} MB</span>
                  )}
                </span>
                <span className="mono" style={{ fontWeight: 700 }}>{lightPercent}%</span>
              </div>
              <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={lightPercent}>
                <i style={{ width: `${Math.max(3, lightPercent)}%` }} />
              </div>
              <div className="ai-actions">
                <button type="button" className="btn btn-secondary" onClick={() => void handleLightCancel()}>
                  <X /> Cancel download
                </button>
                <span className="test-meta">Partial files are removed if you cancel. Download again anytime.</span>
              </div>
            </>
          ) : (
            <>
              <div className={`status-line${light.state === 'error' ? ' err' : light.state === 'ready' ? ' ok' : ''}`}>
                {light.state === 'ready' ? <CheckCircle2 aria-hidden /> : light.state === 'error' ? <AlertTriangle aria-hidden /> : light.state === 'stopped' ? <Moon aria-hidden /> : <Info aria-hidden />}
                <span>{lightDescription}</span>
              </div>

              {light.installed && (
                <div className="engine-row">
                  <div className="field">
                    <label htmlFor="light-threads">CPU threads</label>
                    <span className="select-wrap" style={{ display: 'block', width: '100%' }}>
                      <select
                        id="light-threads"
                        className="select"
                        style={{ width: '100%' }}
                        value={state.settings.lightThreads}
                        onChange={(event) => void update({ lightThreads: Number(event.target.value) })}
                      >
                        {THREAD_OPTIONS.map((value) => (
                          <option key={value} value={value}>
                            {value} thread{value === 1 ? '' : 's'}
                          </option>
                        ))}
                      </select>
                      <ChevronDown aria-hidden />
                    </span>
                  </div>
                  <div className="field">
                    <label htmlFor="light-idle">Sleep when idle</label>
                    <span className="select-wrap" style={{ display: 'block', width: '100%' }}>
                      <select
                        id="light-idle"
                        className="select"
                        style={{ width: '100%' }}
                        value={state.settings.lightIdleMinutes}
                        onChange={(event) => void update({ lightIdleMinutes: Number(event.target.value) })}
                      >
                        {IDLE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown aria-hidden />
                    </span>
                  </div>
                  <div className="ai-actions" style={{ marginLeft: 'auto' }}>
                    {!lightActive && (
                      <button type="button" className="btn btn-primary" onClick={() => void update({ engineMode: 'light' }, 'Light AI is now your AI engine.')}>
                        <Sparkles /> Use Light AI
                      </button>
                    )}
                    {light.state === 'ready' || light.state === 'starting' ? (
                      <button type="button" className="btn btn-secondary" onClick={() => void handleLightStop()} disabled={lightBusy}>
                        {lightBusy ? <Loader2 className="spin" /> : <Moon />} Put to sleep
                      </button>
                    ) : (
                      <button type="button" className="btn btn-secondary" onClick={() => void handleLightStart()} disabled={lightBusy}>
                        {lightBusy ? <Loader2 className="spin" /> : <Play />} Start now
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="ai-actions">
                {!light.installed && light.canDownload && (
                  <button type="button" className="btn btn-primary" onClick={() => void handleLightDownload()} disabled={lightBusy}>
                    {lightBusy ? <Loader2 className="spin" /> : <Download />}
                    {lightBusy ? 'Preparing download…' : `Download Light AI (~1.1 GB)`}
                  </button>
                )}
                {light.installed && (
                  <button type="button" className="btn btn-ghost" onClick={() => void handleLightRemove()} disabled={lightBusy || lightDownloading}>
                    <Trash2 /> Remove download
                  </button>
                )}
                <span className="test-meta">Sources: llama.cpp (MIT) and Qwen2.5 1.5B Instruct (Apache-2.0). Files are checked with SHA-256.</span>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <Radar aria-hidden />
            </span>
            <div>
              <h3>Found on this PC</h3>
              <p>
                Pencraft looked for AI you already have: local model servers running on this PC, API keys in your Windows
                environment (GPT, Claude, Gemini, Grok and more), and installed AI apps. One click to use.
              </p>
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void scan()} disabled={scanning}>
            {scanning ? <Loader2 className="spin" /> : <Radar />}
            {scanning ? 'Scanning…' : 'Scan again'}
          </button>
        </div>

        {scanError && (
          <div className="notice warn" style={{ marginBottom: 10 }}>
            <AlertTriangle aria-hidden />
            <span>{scanError}</span>
          </div>
        )}

        {!detection && scanning && (
          <div className="test-empty">
            <Loader2 className="spin" style={{ width: 18, height: 18, color: 'var(--accent)' }} />
            <strong>Looking for AI on this PC…</strong>
            <span>Checking local ports and your environment. This takes a second or two.</span>
          </div>
        )}

        {detection && (
          <>
            {serverCount === 0 && apps.length === 0 && (
              <div className="notice" style={{ marginBottom: 10 }}>
                <Info aria-hidden />
                <span>
                  <strong>No ready AI found yet.</strong> Start Ollama, LM Studio or another local server, or set an API key like{' '}
                  <code>OPENAI_API_KEY</code> / <code>ANTHROPIC_API_KEY</code> in Windows. Then press Scan again. You can also enter
                  a model by hand below.
                </span>
              </div>
            )}

            {readyConnectors.length > 0 && (
              <div className="connector-list">
                {readyConnectors.map((connector) => (
                  <div key={connector.id} className="connector">
                    <span className={`connector-ic${connector.status === 'ready' ? ' ready' : ''}`}>{connectorInitial(connector)}</span>
                    <div className="connector-main">
                      <strong>
                        {connector.name}
                        <span className={`connector-badge${connector.status === 'ready' ? ' ready' : ''}`}>
                          {connector.kind === 'local' ? 'Local server' : 'API key found'}
                        </span>
                      </strong>
                      <span>
                        {connector.detail}
                        {connector.model ? ` · model: ${connector.model}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-accent btn-sm"
                      disabled={connector.status !== 'ready' || !connector.model || Boolean(usingId)}
                      onClick={() => void handleUseConnector(connector)}
                      title={connector.status === 'ready' && connector.model ? `Use ${connector.name} as your AI engine` : 'No model available yet'}
                    >
                      {usingId === connector.id ? <Loader2 className="spin" /> : <Sparkles />}
                      {usingId === connector.id ? 'Connecting…' : 'Use'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {apps.length > 0 && (
              <>
                <div className="detect-head" style={{ marginTop: readyConnectors.length ? 16 : 0 }}>
                  <strong>AI apps and tools installed on this PC</strong>
                  <span className="test-meta">These apps do not share a local API; connect a key or local server above to use them.</span>
                </div>
                <div className="connector-list">
                  {apps.map((app) => (
                    <div key={app.id} className="connector">
                      <span className="connector-ic">{connectorInitial(app)}</span>
                      <div className="connector-main">
                        <strong>
                          {app.name}
                          <span className="connector-badge">Installed</span>
                        </strong>
                        <span>{app.detail}</span>
                      </div>
                      {app.docsUrl && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void window.pencraft.openExternal(app.docsUrl as string)}>
                          <KeyRound /> Get key
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="test-meta" style={{ marginTop: 10 }}>
              Scanned {new Date(detection.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Keys stay on
              this PC and are stored encrypted when you press Use.
            </div>
          </>
        )}
      </section>

      <section className={`engine-card${mode === 'custom' ? ' active' : ''}`}>
        <div className="engine-head">
          <span className="engine-ic">
            <Server aria-hidden />
          </span>
          <div className="engine-title">
            <h3>
              Or connect by hand
              {mode === 'custom' ? (
                <span className="pill accent">Active engine</span>
              ) : saved ? (
                <span className="pill sky">Saved</span>
              ) : (
                <span className="pill">Optional</span>
              )}
            </h3>
            <p>
              Any OpenAI-compatible endpoint works: Ollama, LM Studio, llama.cpp, OpenAI, OpenRouter, Groq and others. Text goes
              only to the server you enter here.
            </p>
          </div>
        </div>
        <div className="engine-body">
          <div className="preset-row" role="tablist" aria-label="Model provider presets">
            {PROVIDER_PRESETS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={preset === item.key}
                className={`preset-btn${preset === item.key ? ' on' : ''}`}
                onClick={() => choosePreset(item.key)}
                title={item.tagline}
              >
                {item.name}
              </button>
            ))}
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="custom-endpoint">Base URL</label>
              <input
                id="custom-endpoint"
                className="input mono"
                value={endpoint}
                onChange={(event) => {
                  setEndpoint(event.target.value)
                  setTestResult(null)
                  setFormError('')
                }}
                placeholder={presetInfo.endpoint || 'https://api.example.com/v1'}
                spellCheck={false}
                autoComplete="off"
              />
              <span className="hint">Ends in /v1. Pencraft calls /models and /chat/completions.</span>
            </div>
            <div className="field">
              <label htmlFor="custom-model">Model</label>
              <input
                id="custom-model"
                className="input mono"
                value={model}
                onChange={(event) => {
                  setModel(event.target.value)
                  setTestResult(null)
                  setFormError('')
                }}
                placeholder="qwen2.5:3b"
                spellCheck={false}
                autoComplete="off"
              />
              <span className="hint">{presetInfo.hint}</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="custom-key">API key</label>
            <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
              <input
                id="custom-key"
                className="input mono"
                style={{ flex: 1, minWidth: 0 }}
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={saved?.hasApiKey ? '•••••••• (saved)' : 'Optional for local models'}
                spellCheck={false}
                autoComplete="off"
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowKey((value) => !value)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                title={showKey ? 'Hide API key' : 'Show API key'}
                style={{ height: 38, width: 38, padding: 0 }}
              >
                {showKey ? <EyeOff /> : <Eye />}
              </button>
              {saved?.hasApiKey && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleClearKey()} title="Remove the saved API key" style={{ height: 38 }}>
                  <Trash2 /> Clear
                </button>
              )}
            </div>
            <span className="hint">
              {useStoredKey
                ? 'Using the key saved on this PC. Type a new key to replace it.'
                : saved?.hasApiKey
                  ? 'A key is saved for a different endpoint. It will not be sent to this URL.'
                  : 'Stored encrypted on this PC with Windows safe storage.'}
            </span>
          </div>
          <div className="preset-note">
            <Info aria-hidden />
            <div>
              <strong>{presetInfo.name}:</strong> {presetInfo.tagline}.
              <code>{presetInfo.note}</code>
            </div>
          </div>
          {testResult && (
            <div className={`status-line ${testResult.ok ? 'ok' : 'err'}`}>
              {testResult.ok ? <CheckCircle2 aria-hidden /> : <AlertTriangle aria-hidden />}
              <span>{testResult.message}</span>
            </div>
          )}
          {formError && (
            <div className="status-line err" role="alert">
              <AlertTriangle aria-hidden />
              <span>{formError}</span>
            </div>
          )}
          <div className="ai-actions">
            <button type="button" className="btn btn-secondary" onClick={() => void handleTest()} disabled={testing || saving}>
              {testing ? <Loader2 className="spin" /> : <KeyRound />}
              {testing ? 'Testing…' : 'Test connection'}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void handleSave()} disabled={saving || testing}>
              {saving ? <Loader2 className="spin" /> : <CheckCircle2 />}
              {saving ? 'Saving…' : 'Save & use'}
            </button>
            <span className="test-meta">Saving switches your AI engine to this model.</span>
          </div>
        </div>
      </section>

      <section className={`engine-card${mode === 'offline' ? ' active' : ''}`}>
        <div className="engine-head">
          <span className="engine-ic">
            <WifiOff aria-hidden />
          </span>
          <div className="engine-title">
            <h3>
              Built-in checks only
              {mode === 'offline' ? <span className="pill accent">Active engine</span> : <span className="pill">No AI</span>}
            </h3>
            <p>
              Turn the AI pass off. Built-in spelling, Harper grammar and language rules keep working as you type; only the slower
              AI suggestions are skipped.
            </p>
          </div>
          {mode !== 'offline' && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void update({ engineMode: 'offline' }, 'AI is off. Built-in checks still run as you type.')}
            >
              Turn AI off
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
