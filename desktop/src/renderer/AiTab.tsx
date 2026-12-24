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
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import type { AccountProvider, AiConnector, AiDetectionResult, AppState, ModelPresetKey } from '../../shared/types'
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

const ACCOUNTS: Array<{ provider: AccountProvider; name: string; hint: string }> = [
  { provider: 'copilot', name: 'GitHub Copilot', hint: 'Use your GitHub Copilot plan.' },
  { provider: 'anthropic', name: 'Claude', hint: 'Use your Claude Pro or Max plan.' },
  { provider: 'openai', name: 'ChatGPT', hint: 'Use your ChatGPT account.' },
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
  const [cloudBusy, setCloudBusy] = useState(false)
  const [balance, setBalance] = useState<Awaited<ReturnType<typeof window.pencraft.cloud>>['account']>()
  async function cloud(action: 'signin' | 'balance' | 'checkout', packId?: string) {
    setCloudBusy(true)
    try {
      const result = await window.pencraft.cloud(action, packId)
      if (result.account) setBalance(result.account)
      onState(result.state)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Cloud request failed.', 'error')
    } finally {
      setCloudBusy(false)
    }
  }
  const [lightBusy, setLightBusy] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [authCode, setAuthCode] = useState('')

  const saved = state.customModel
  const connectedCloud = state.cloudAvailable && saved?.model === 'pencraft-cloud' && saved.hasApiKey
  useEffect(() => {
    if (!connectedCloud || state.teams?.lockedEngine) {
      setBalance(undefined)
      return
    }
    let active = true
    function refresh() {
      void window.pencraft.cloud('balance').then(result => {
        if (active) setBalance(result.account)
      }).catch(() => {
        if (active) setBalance(undefined)
      })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
    }
  }, [connectedCloud, state.teams?.lockedEngine])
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
  const account = state.account
  const auth = state.auth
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

  async function startAuth(provider: AccountProvider) {
    if (authBusy) return
    setAuthBusy(true)
    setAuthCode('')
    try {
      const res = await window.pencraft.account.start(provider)
      if (!res.ok) notify(res.error || 'Could not start the sign-in.', 'error')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not start the sign-in.', 'error')
    } finally {
      setAuthBusy(false)
    }
  }

  async function completeAuth() {
    if (authBusy || !authCode.trim()) return
    setAuthBusy(true)
    try {
      const res = await window.pencraft.account.complete('anthropic', authCode)
      if (!res.ok) {
        notify(res.error || 'Claude did not accept that code.', 'error')
        return
      }
      setAuthCode('')
      notify('Signed in to Claude.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Claude did not accept that code.', 'error')
    } finally {
      setAuthBusy(false)
    }
  }

  async function cancelAuth() {
    try {
      await window.pencraft.account.cancel()
      setAuthCode('')
    } catch {
      // The state refreshes from the main process.
    }
  }

  async function signOut() {
    try {
      const res = await window.pencraft.account.signOut()
      onState(res.state)
      notify('Signed out.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not sign out.', 'error')
    }
  }

  async function useAccount() {
    try {
      const res = await window.pencraft.account.use()
      onState(res.state)
      if (res.error) notify(res.error, 'error')
      else notify(`${account ? ACCOUNTS.find((item) => item.provider === account.provider)?.name ?? 'Your account' : 'Your account'} is now your AI engine.`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not use that account.', 'error')
    }
  }

  async function setAccountModel(value: string) {
    try {
      const res = await window.pencraft.account.setModel(value)
      onState(res.state)
      if (res.error) notify(res.error, 'error')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not change the model.', 'error')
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

  async function useLight() {
    const ok = await update({ engineMode: 'light' }, 'Light AI is now your AI engine.')
    if (!ok) return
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
        ? 'A small model that runs on this PC. No account, and no internet after the one-time download.'
        : light.detail
    : light.state === 'ready'
      ? 'Ready on this PC. It answers in about a second and never uses your GPU.'
      : 'Asleep to save memory. It wakes on CPU at the next AI check.'

  const readyConnectors = detection?.connectors ?? []
  const apps = detection?.apps ?? []
  const pending = auth.pending

  return (
    <div className="stack">
      {state.cloudAvailable && !state.teams?.lockedEngine && <section className="card card-pad">
        <h2>Pencraft Cloud</h2>
        <p>
          Optional hosted AI, paid with credits: 500 credits for $5.00 or 2,500 credits for $20.00.
          AI checks and writing tools send text to Pencraft Cloud and use credits.
          Built-in checks stay free and offline either way.
        </p>
        {connectedCloud && balance && balance.credits < 50 && (
          <p role="alert"><strong>Low balance:</strong> {balance.credits} credits left. Buy a pack below so AI tools keep working.</p>
        )}
        <div className="write-foot" aria-busy={cloudBusy}>
          <button className="btn btn-primary" disabled={cloudBusy} onClick={() => void cloud('signin')}>Sign in with GitHub</button>
          {connectedCloud && <>
            <button className="btn btn-ghost" disabled={cloudBusy} onClick={() => void cloud('balance')}>Refresh balance</button>
            {balance && <strong role="status">{balance.credits} credits</strong>}
            {balance?.packs.map(pack => <button key={pack.id} className="btn btn-ghost" disabled={cloudBusy}
              onClick={() => void cloud('checkout', pack.id)}>Buy {pack.credits} credits · ${(pack.amountCents / 100).toFixed(2)}</button>)}
          </>}
          {cloudBusy && <span role="status">Connecting…</span>}
        </div>
      </section>}
      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <KeyRound aria-hidden />
            </span>
            <div>
              <h3>Use your AI account</h3>
              <p>Sign in through your browser. No API key to copy.</p>
            </div>
          </div>
          {mode === 'account' && account ? (
            <span className="pill accent">
              <span className="dot pulse" /> In use
            </span>
          ) : null}
        </div>

        {auth.error && (
          <div className="status-line err" role="alert" style={{ marginBottom: 12 }}>
            <AlertTriangle aria-hidden />
            <span>{auth.error}</span>
          </div>
        )}

        {pending ? (
          <div className="auth-pending">
            {pending.flow === 'device' ? (
              <>
                <p>
                  Open{' '}
                  <button type="button" className="link-btn" onClick={() => void window.pencraft.openExternal(pending.verificationUrl)}>
                    {pending.verificationUrl.replace(/^https?:\/\//, '')}
                  </button>{' '}
                  and enter this code:
                </p>
                <div className="auth-code">{pending.userCode}</div>
                <div className="ai-actions">
                  <span className="test-meta">
                    <Loader2 className="spin" style={{ width: 13, height: 13 }} /> Waiting for GitHub to finish…
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(pending.userCode).then(() => notify('Code copied.'))
                    }}
                  >
                    Copy code
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void cancelAuth()}>
                    Cancel
                  </button>
                </div>
              </>
            ) : pending.provider === 'anthropic' ? (
              <>
                <p>Finish signing in to Claude in your browser, then paste the code shown on the page.</p>
                <div className="inline-form">
                  <input
                    className="input mono"
                    value={authCode}
                    onChange={(event) => setAuthCode(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void completeAuth()
                    }}
                    placeholder="Paste the code here"
                    aria-label="Claude sign-in code"
                    spellCheck={false}
                    autoComplete="off"
                  />
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void completeAuth()} disabled={authBusy || !authCode.trim()}>
                    {authBusy ? <Loader2 className="spin" /> : <CheckCircle2 />}
                    Finish sign-in
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void window.pencraft.openExternal(pending.verificationUrl)}
                  >
                    Open page again
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void cancelAuth()}>
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <div className="ai-actions">
                <span className="test-meta">
                  <Loader2 className="spin" style={{ width: 13, height: 13 }} /> Waiting for ChatGPT in your browser…
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void window.pencraft.openExternal(pending.verificationUrl)}>
                  Open page again
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void cancelAuth()}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="account-list">
              {ACCOUNTS.map((item) => {
                const signed = account?.provider === item.provider
                const active = signed && mode === 'account'
                return (
                  <div key={item.provider} className={`account-row${signed ? ' signed' : ''}`}>
                    <div className="account-main">
                      <strong>{item.name}</strong>
                      <span>{signed && account ? `${account.account} · ${account.model}` : item.hint}</span>
                    </div>
                    {signed && account ? (
                      <div className="account-actions">
                        {account.models.length > 1 && (
                          <span className="select-wrap">
                            <select
                              className="select select-sm"
                              value={account.model}
                              onChange={(event) => void setAccountModel(event.target.value)}
                              aria-label={`${item.name} model`}
                            >
                              {account.models.map((name) => (
                                <option key={name} value={name}>
                                  {name}
                                </option>
                              ))}
                            </select>
                            <ChevronDown aria-hidden />
                          </span>
                        )}
                        {active ? (
                          <span className="pill accent">In use</span>
                        ) : (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => void useAccount()}>
                            Use
                          </button>
                        )}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void signOut()}>
                          Sign out
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void startAuth(item.provider)}
                        disabled={authBusy}
                      >
                        Sign in
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
            <p className="test-meta" style={{ marginTop: 10 }}>
              Each one needs its own plan. Sign-in happens on the provider's page, so Pencraft never sees your password.
            </p>
          </>
        )}
      </section>

      <section className={`card card-pad${lightActive ? ' engine-active' : ''}`}>
        <div className="card-head" style={{ marginBottom: 10 }}>
          <div className="card-head-title">
            <span className="ic">
              <Cpu aria-hidden />
            </span>
            <div>
              <h3>Light AI on this PC</h3>
              <p>Runs offline on your CPU. Good for privacy and for machines without another AI.</p>
            </div>
          </div>
          {lightActive ? (
            <span className="pill accent">
              <span className="dot pulse" /> In use
            </span>
          ) : light.installed ? (
            <span className="pill">Installed</span>
          ) : (
            <span className="pill">Free download · {light.modelSizeMB} MB</span>
          )}
        </div>

        {lightDownloading ? (
          <>
            <div className="status-line">
              <Download aria-hidden />
              <span style={{ flex: 1 }}>
                {lightDescription}
                {light.downloadReceivedMB != null && light.downloadTotalMB != null && (
                  <span className="muted">
                    {' '}
                    · {light.downloadReceivedMB} MB of {light.downloadTotalMB} MB
                  </span>
                )}
              </span>
              <span className="mono" style={{ fontWeight: 700 }}>
                {lightPercent}%
              </span>
            </div>
            <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={lightPercent} style={{ marginTop: 10 }}>
              <i style={{ width: `${Math.max(3, lightPercent)}%` }} />
            </div>
            <div className="ai-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-secondary" onClick={() => void handleLightCancel()}>
                <X /> Cancel download
              </button>
            </div>
          </>
        ) : (
          <>
            <div className={`status-line${light.state === 'error' ? ' err' : light.state === 'ready' ? ' ok' : ''}`}>
              {light.state === 'ready' ? (
                <CheckCircle2 aria-hidden />
              ) : light.state === 'error' ? (
                <AlertTriangle aria-hidden />
              ) : light.state === 'stopped' ? (
                <Moon aria-hidden />
              ) : (
                <Info aria-hidden />
              )}
              <span>{lightDescription}</span>
              <span className="pill" style={{ marginLeft: 'auto' }}>
                <span className={lightDot} /> {light.modelLabel}
              </span>
            </div>

            <div className="ai-actions" style={{ marginTop: 12 }}>
              {!light.installed && light.canDownload && (
                <button type="button" className="btn btn-primary" onClick={() => void handleLightDownload()} disabled={lightBusy}>
                  {lightBusy ? <Loader2 className="spin" /> : <Download />}
                  {lightBusy ? 'Preparing download…' : `Download Light AI (~${light.modelSizeMB} MB)`}
                </button>
              )}
              {light.installed && !lightActive && (
                <button type="button" className="btn btn-primary" onClick={() => void useLight()}>
                  <Sparkles /> Use Light AI
                </button>
              )}
              {light.installed &&
                (light.state === 'ready' || light.state === 'starting' ? (
                  <button type="button" className="btn btn-secondary" onClick={() => void handleLightStop()} disabled={lightBusy}>
                    {lightBusy ? <Loader2 className="spin" /> : <Moon />} Put to sleep
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary" onClick={() => void handleLightStart()} disabled={lightBusy}>
                    {lightBusy ? <Loader2 className="spin" /> : <Play />} Start now
                  </button>
                ))}
              {light.installed && (
                <button type="button" className="btn btn-ghost" onClick={() => void handleLightRemove()} disabled={lightBusy}>
                  <Trash2 /> Remove
                </button>
              )}
            </div>

            {light.installed && (
              <details className="mini-details">
                <summary>Light AI options</summary>
                <div className="engine-row" style={{ marginTop: 10 }}>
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
                </div>
              </details>
            )}
          </>
        )}
      </section>

      <details className="card fold">
        <summary>Use a local model or an API key instead</summary>
        <div className="fold-body">
          <div className="fold-section">
            <div className="fold-head">
              <div>
                <h4>AI found on this PC</h4>
                <p className="lead">Local servers, API keys in your environment, and installed AI apps.</p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void scan()} disabled={scanning}>
                {scanning ? <Loader2 className="spin" /> : <Radar />}
                {scanning ? 'Scanning…' : 'Scan again'}
              </button>
            </div>

            {scanError && (
              <div className="notice warn" style={{ marginTop: 10 }}>
                <AlertTriangle aria-hidden />
                <span>{scanError}</span>
              </div>
            )}

            {!detection && scanning && (
              <div className="test-empty">
                <Loader2 className="spin" style={{ width: 18, height: 18, color: 'var(--accent)' }} />
                <strong>Looking for AI on this PC…</strong>
              </div>
            )}

            {detection && (
              <>
                {readyConnectors.length === 0 && apps.length === 0 && (
                  <div className="notice" style={{ marginTop: 10 }}>
                    <Info aria-hidden />
                    <span>
                      No ready AI found yet. Start Ollama or LM Studio, or enter a model by hand below.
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
                    <div className="detect-head" style={{ marginTop: readyConnectors.length ? 14 : 0 }}>
                      <strong>AI apps and tools installed on this PC</strong>
                      <span className="test-meta">These apps do not share a local API. Sign in above, or connect a key or local server.</span>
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
                  Keys stay on this PC and are stored encrypted when you press Use.
                </div>
              </>
            )}
          </div>

          <div className="fold-section">
            <div className="fold-head">
              <div>
                <h4>Connect by hand</h4>
                <p className="lead">Any OpenAI-compatible endpoint: Ollama, LM Studio, llama.cpp, OpenAI, OpenRouter and others.</p>
              </div>
              {mode === 'custom' && (
                <span className="pill accent">
                  <span className="dot pulse" /> In use
                </span>
              )}
            </div>

            <div className="preset-row" role="tablist" aria-label="Model provider presets" style={{ marginTop: 12 }}>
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
              </div>
            </div>
            <div className="field" style={{ marginTop: 10 }}>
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
                  style={{ height: 38, width: 38, padding: 0 }}
                >
                  {showKey ? <EyeOff /> : <Eye />}
                </button>
                {saved?.hasApiKey && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleClearKey()} style={{ height: 38 }}>
                    <Trash2 /> Clear
                  </button>
                )}
              </div>
              <span className="hint">
                {useStoredKey
                  ? 'Using the key saved on this PC. Type a new key to replace it.'
                  : saved?.hasApiKey
                    ? 'A key is saved for a different endpoint. It will not be sent to this URL.'
                    : 'Stored encrypted on this PC. Local models usually need no key.'}
              </span>
            </div>
            <div className="preset-note">
              <Info aria-hidden />
              <div>
                <strong>{presetInfo.name}:</strong> {presetInfo.tagline}.<code>{presetInfo.note}</code>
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
            <div className="ai-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-secondary" onClick={() => void handleTest()} disabled={testing || saving}>
                {testing ? <Loader2 className="spin" /> : <KeyRound />}
                {testing ? 'Testing…' : 'Test connection'}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void handleSave()} disabled={saving || testing}>
                {saving ? <Loader2 className="spin" /> : <CheckCircle2 />}
                {saving ? 'Saving…' : 'Save & use'}
              </button>
            </div>
          </div>
        </div>
      </details>

      <section className="card card-pad turn-off-row">
        <div>
          <strong>Built-in checks only</strong>
          <p>Turn the AI pass off. Spelling and grammar checks still run on this PC.</p>
        </div>
        {mode === 'offline' ? (
          <span className="pill accent">
            <span className="dot grey" /> In use
          </span>
        ) : (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void update({ engineMode: 'offline' }, 'AI is off. Built-in checks still run as you type.')}
          >
            <WifiOff /> Turn AI off
          </button>
        )}
      </section>
    </div>
  )
}
