import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Gauge,
  Keyboard,
  Monitor,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { formatAccelerator, isOverlayReservedAccelerator, keyFromCode } from '../../shared/accelerator'
import type { AppState, SettingsPatch, UpdateState } from '../../shared/types'
import { Keys } from './ui'

interface Props {
  state: AppState
  notify: (message: string, tone?: 'ok' | 'error') => void
  onState: (state: AppState) => void
  onOpenTour: () => void
}

const SHORTCUT_PRESETS = [
  'CommandOrControl+Shift+Space',
  'CommandOrControl+Alt+Space',
  'CommandOrControl+Shift+.',
  'CommandOrControl+Alt+G',
]

export function SettingsTab({ state, notify, onState, onOpenTour }: Props) {
  const [recording, setRecording] = useState(false)
  const [recordError, setRecordError] = useState('')
  const [actionError, setActionError] = useState('')
  const [newPaused, setNewPaused] = useState('')
  const [newWord, setNewWord] = useState('')
  const [tokenVisible, setTokenVisible] = useState(false)
  const [updateState, setUpdateState] = useState<UpdateState | null>(null)
  const [updateBusy, setUpdateBusy] = useState(false)
  const settings = state.settings

  useEffect(() => {
    let alive = true
    void window.pencraft.updates
      .getState()
      .then((next) => {
        if (alive) setUpdateState(next)
      })
      .catch(() => undefined)
    const off = window.pencraft.updates.onState((next) => setUpdateState(next))
    return () => {
      alive = false
      off()
    }
  }, [])

  async function update(patch: SettingsPatch, okMessage?: string): Promise<boolean> {
    try {
      const res = await window.pencraft.updateSettings(patch)
      onState(res.state)
      if (res.error) {
        notify(res.error, 'error')
        return false
      }
      setActionError('')
      if (okMessage) notify(okMessage)
      return true
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save that setting.', 'error')
      return false
    }
  }

  async function applyShortcut(accelerator: string) {
    if (accelerator === settings.shortcut && state.shortcutRegistered) return
    const ok = await update({ shortcut: accelerator }, `Shortcut changed to ${formatAccelerator(accelerator)}.`)
    if (!ok) setActionError(`Windows did not allow ${formatAccelerator(accelerator)}. Another app may already use it. Try a different shortcut.`)
    else setActionError('')
  }

  useEffect(() => {
    if (!recording) return
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return
      if (event.key === 'Escape' || event.code === 'Escape') {
        setRecording(false)
        setRecordError('')
        return
      }
      const key = keyFromCode(event.code)
      if (!key) {
        setRecordError('Use a letter, number, F-key, Space or punctuation key.')
        return
      }
      const mods: string[] = []
      if (event.ctrlKey || event.metaKey) mods.push('CommandOrControl')
      if (event.altKey) mods.push('Alt')
      if (event.shiftKey) mods.push('Shift')
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        setRecordError('Hold Ctrl or Alt as well, for example Ctrl + Alt + K.')
        return
      }
      const accelerator = [...mods, key].join('+')
      if (isOverlayReservedAccelerator(accelerator)) {
        setRecording(false)
        setRecordError('Ctrl + Shift + Enter and Ctrl + Shift + Backspace are used while the overlay is open. Pick a different shortcut.')
        return
      }
      setRecording(false)
      setRecordError('')
      void applyShortcut(accelerator)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [recording, settings.shortcut, state.shortcutRegistered]) // eslint-disable-line react-hooks/exhaustive-deps

  const shortcutError = actionError || state.shortcutError || ''
  const activeApp = state.live.activeProcess
  const activeAppName = activeApp ? activeApp.replace(/\.exe$/i, '') : ''
  const pausedApps = settings.pausedApps
  const dictionary = settings.personalDictionary

  function addPaused(raw: string) {
    const name = raw.trim().toLowerCase().replace(/\.exe$/i, '')
    if (!name) return
    void update({ pausedApps: [...pausedApps, name] }, `Live checking will skip ${name}.`)
    setNewPaused('')
  }

  function removePaused(name: string) {
    void update({ pausedApps: pausedApps.filter((item) => item !== name) })
  }

  function addWord() {
    const word = newWord.trim().toLowerCase()
    if (!word) return
    if (word.length > 64) {
      notify('Words can be up to 64 characters.', 'error')
      return
    }
    void update({ personalDictionary: [...dictionary, word] }, `“${word}” was added to your dictionary.`)
    setNewWord('')
  }

  function removeWord(word: string) {
    void update({ personalDictionary: dictionary.filter((item) => item !== word) })
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(state.extension.token)
      notify('Extension token copied.')
    } catch {
      notify('Could not copy the token. Select it and copy it by hand.', 'error')
    }
  }

  async function regenerateToken() {
    try {
      const res = await window.pencraft.regenerateExtensionToken()
      onState(res.state)
      notify('New token made. Paste it into the extension again.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not change the token.', 'error')
    }
  }

  async function runUpdate(action: 'check' | 'download' | 'install') {
    try {
      setUpdateBusy(true)
      const next =
        action === 'check'
          ? await window.pencraft.updates.check()
          : action === 'download'
            ? await window.pencraft.updates.download()
            : await window.pencraft.updates.install()
      setUpdateState(next)
      if (next.error) notify(next.error, 'error')
      else if (action === 'check' && next.status === 'up-to-date') notify(next.message || 'You have the newest version.')
      else if (action === 'download' && next.status === 'ready') notify('Update downloaded and verified.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'The update step did not finish.', 'error')
    } finally {
      setUpdateBusy(false)
    }
  }

  async function cancelUpdate() {
    try {
      const next = await window.pencraft.updates.cancel()
      setUpdateState(next)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not cancel the download.', 'error')
    }
  }

  async function openExtensionFolder() {
    try {
      const res = await window.pencraft.openExtensionFolder()
      if (!res.ok) notify(res.error || 'Could not open the extension folder.', 'error')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not open the extension folder.', 'error')
    }
  }

  const updateStatus = updateState?.status ?? 'idle'
  const updatePill =
    updateStatus === 'available' || updateStatus === 'ready'
      ? { label: updateStatus === 'ready' ? 'Ready to install' : 'Update available', cls: 'accent', dot: 'green' }
      : updateStatus === 'checking' || updateStatus === 'downloading' || updateStatus === 'installing'
        ? {
            label: updateStatus === 'checking' ? 'Checking' : updateStatus === 'downloading' ? 'Downloading' : 'Installing',
            cls: 'accent',
            dot: 'pulse',
          }
        : updateStatus === 'up-to-date'
          ? { label: 'Up to date', cls: 'accent', dot: 'green' }
          : updateStatus === 'error'
            ? { label: 'Check failed', cls: 'warn', dot: 'red' }
            : { label: 'Not checked', cls: '', dot: 'grey' }
  const updateProgress = updateState?.progress != null ? Math.round(updateState.progress * 100) : null

  const shownToken = tokenVisible ? state.extension.token : `${state.extension.token.slice(0, 6)}${'•'.repeat(22)}`

  return (
    <div className="stack">
      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <Gauge aria-hidden />
            </span>
            <div>
              <h3>Live checking</h3>
              <p>Underlines and the corner badge follow the text box you type in. Everything runs on this PC.</p>
            </div>
          </div>
          <span className={`pill ${settings.liveCheckingEnabled && state.live.available ? 'accent' : ''}`}>
            <span className={`dot ${settings.liveCheckingEnabled && state.live.available ? 'pulse' : 'grey'}`} />
            {settings.liveCheckingEnabled && state.live.available ? 'On' : 'Off'}
          </span>
        </div>

        <div className="setting-row" style={{ paddingTop: 0 }}>
          <div>
            <strong>Check as I type</strong>
            <p>Watch the focused text box in Word, Notepad, browsers, mail and chat. No shortcut and no selecting text.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.liveCheckingEnabled}
            aria-label="Check as I type"
            className={`switch${settings.liveCheckingEnabled ? ' on' : ''}`}
            onClick={() =>
              void update(
                { liveCheckingEnabled: !settings.liveCheckingEnabled },
                !settings.liveCheckingEnabled ? 'Live checking is on.' : 'Live checking is paused. Press the shortcut for selected text if you need it.',
              )
            }
          />
        </div>

        <div className="setting-row">
          <div>
            <strong>Show the floating badge</strong>
            <p>The small circle in the bottom-right corner of the text box. It shows a spinner, the number of fixes, or a checkmark. Click it to open the full list.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.showFloatingPill}
            aria-label="Show the floating badge"
            className={`switch${settings.showFloatingPill ? ' on' : ''}`}
            onClick={() => void update({ showFloatingPill: !settings.showFloatingPill })}
          />
        </div>

        <div className="setting-row">
          <div>
            <strong>Show underlines</strong>
            <p>Colored underlines under spelling (red), grammar (amber), clarity (blue) and style (purple) issues. Hover one to see the fix card.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.showInlineUnderlines}
            aria-label="Show underlines"
            className={`switch${settings.showInlineUnderlines ? ' on' : ''}`}
            onClick={() => void update({ showInlineUnderlines: !settings.showInlineUnderlines })}
          />
        </div>

        <div className="setting-row">
          <div>
            <strong>Paused apps</strong>
            <p>
              Pencraft stays quiet in these apps. Use the tray menu <em>Pause for {activeAppName || 'this app'}</em> while you are in
              an app, or add a program name here.
            </p>
            {pausedApps.length > 0 && (
              <div className="chip-list">
                {pausedApps.map((app) => (
                  <span key={app} className="chip">
                    {app}
                    <button type="button" onClick={() => removePaused(app)} aria-label={`Resume live checking in ${app}`}>
                      <X />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="inline-form">
              <input
                className="input"
                value={newPaused}
                onChange={(event) => setNewPaused(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') addPaused(newPaused)
                }}
                placeholder="Program name, for example notepad"
                aria-label="Pause live checking for a program"
                spellCheck={false}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => addPaused(newPaused)} disabled={!newPaused.trim()}>
                Pause app
              </button>
            </div>
          </div>
          {activeApp && !pausedApps.includes(activeApp.toLowerCase()) && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addPaused(activeApp)}>
              <Monitor /> Pause for {activeAppName}
            </button>
          )}
        </div>

        {!state.live.available && (
          <div className="notice warn" style={{ marginTop: 10 }}>
            <AlertTriangle aria-hidden />
            <span>
              The Windows live helper is not running on this system. Live checking needs the Windows app. The built-in checker still
              works in the test box on Home.
            </span>
          </div>
        )}
        <div className="test-meta" style={{ marginTop: 10 }}>
          Typing updates appear after about a quarter of a second; longer AI suggestions wait until you pause for about a second.
        </div>
      </section>

      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <BookOpen aria-hidden />
            </span>
            <div>
              <h3>Personal dictionary</h3>
              <p>Names, brands and jargon you use. These words are never marked as spelling mistakes.</p>
            </div>
          </div>
          <span className="pill">{dictionary.length} word{dictionary.length === 1 ? '' : 's'}</span>
        </div>
        <div className="inline-form" style={{ marginTop: 0 }}>
          <input
            className="input"
            value={newWord}
            onChange={(event) => setNewWord(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addWord()
            }}
            placeholder="Add a word…"
            aria-label="Add a word to your dictionary"
            spellCheck={false}
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={addWord} disabled={!newWord.trim()}>
            Add word
          </button>
        </div>
        {dictionary.length > 0 ? (
          <div className="chip-list">
            {dictionary.map((word) => (
              <span key={word} className="chip">
                {word}
                <button type="button" onClick={() => removeWord(word)} aria-label={`Remove ${word} from your dictionary`}>
                  <X />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <div className="test-meta" style={{ marginTop: 10 }}>
            No words yet. You can also add a word from any spelling card with “Add to dictionary”.
          </div>
        )}
      </section>

      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <Puzzle aria-hidden />
            </span>
            <div>
              <h3>Browser extension</h3>
              <p>
                Better underlines inside Gmail, Google Docs, Notion and web text boxes. It reuses this app’s local engine, so nothing
                goes to the cloud. While the extension is connected, desktop underlines step aside for the browser.
              </p>
            </div>
          </div>
          <span className={`pill ${state.extension.connected ? 'accent' : ''}`}>
            <span className={`dot ${state.extension.connected ? 'green' : 'grey'}`} />
            {state.extension.connected ? 'Connected' : state.extension.running ? 'Waiting' : 'Unavailable'}
          </span>
        </div>

        <ol className="steps-list">
          <li>
            Keep Pencraft running. The local bridge listens only on this PC ({state.extension.running ? `port ${state.extension.port}` : 'not started yet'}).
          </li>
          <li>
            Download the extension zip from the release page and unzip it, or open the bundled <code>extension</code> folder with
            the button below. Then in Chrome or Edge open the extensions page, turn on Developer mode and choose Load unpacked.
          </li>
          <li>Open the extension popup and paste the token below. It stays on this PC.</li>
          <li>Type in Gmail, Docs, Notion or any web text box. Underlines, the badge and one-click fixes appear there.</li>
        </ol>

        <div style={{ marginTop: 12 }}>
          <div className="field">
            <label htmlFor="extension-token">Local bridge token</label>
            <div className="token-box">
              <span id="extension-token" title="Per-install secret token" style={{ userSelect: tokenVisible ? 'text' : 'none' }}>
                {shownToken}
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTokenVisible((value) => !value)}>
                {tokenVisible ? 'Hide' : 'Show'}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyToken()}>
                <Copy /> Copy
              </button>
            </div>
          </div>
          <div className="ai-actions" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void regenerateToken()}>
              <RefreshCw /> New token
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void openExtensionFolder()}
            >
              <FolderOpen /> Open extension folder
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                void window.pencraft.openExternal('https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-Extension.zip')
              }
            >
              <Download /> Download extension (.zip)
            </button>
            <span className="test-meta">A new token disconnects the extension until you paste it again.</span>
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <Keyboard aria-hidden />
            </span>
            <div>
              <h3>Shortcut for selected text</h3>
              <p>
                Optional fallback for apps where live checking is off or unsupported. Select text, then press this shortcut. Live
                checking never uses it.
              </p>
            </div>
          </div>
          <span className={`pill ${state.shortcutRegistered ? 'accent' : 'warn'}`}>
            <span className={`dot ${state.shortcutRegistered ? 'pulse' : 'red'}`} />
            {state.shortcutRegistered ? 'Active' : 'Inactive'}
          </span>
        </div>

        <div className="shortcut-current">
          <Keys label={state.shortcutLabel} size="lg" />
          <span className="faint" style={{ fontSize: 12 }}>
            Current shortcut
          </span>
        </div>

        <div className="shortcut-presets" aria-label="Shortcut suggestions">
          {SHORTCUT_PRESETS.map((accelerator) => (
            <button
              key={accelerator}
              type="button"
              className={`shortcut-preset${settings.shortcut === accelerator ? ' on' : ''}`}
              onClick={() => void applyShortcut(accelerator)}
              disabled={recording}
            >
              {formatAccelerator(accelerator)}
            </button>
          ))}
        </div>

        {recording && (
          <div className="recorder" role="status">
            <span className="dot pulse" />
            <span>Press the keys you want to use now. Esc cancels.</span>
            <span style={{ marginLeft: 'auto' }}>
              <button type="button" className="mini-link" onClick={() => setRecording(false)}>
                Cancel
              </button>
            </span>
          </div>
        )}

        {recordError && !recording && (
          <div className="notice warn" style={{ marginBottom: 10 }}>
            <AlertTriangle aria-hidden />
            <span>{recordError}</span>
          </div>
        )}

        <div className="ai-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setRecordError('')
              setRecording((value) => !value)
            }}
          >
            <Keyboard />
            {recording ? 'Cancel recording' : 'Record a shortcut'}
          </button>
          <span className="test-meta">Use Ctrl or Alt plus a letter, number, Space, F-key or punctuation key.</span>
        </div>

        {shortcutError && (
          <div className="notice warn" role="alert" style={{ marginTop: 12 }}>
            <AlertTriangle aria-hidden />
            <span>
              <strong>Shortcut not changed.</strong> {shortcutError}
            </span>
          </div>
        )}
      </section>

      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <Gauge aria-hidden />
            </span>
            <div>
              <h3>Startup & AI behavior</h3>
              <p>Small choices that make Pencraft fit how you work.</p>
            </div>
          </div>
        </div>

        <div className="setting-row" style={{ paddingTop: 0 }}>
          <div>
            <strong>Start Pencraft when I sign in to Windows</strong>
            <p>It starts hidden in the tray, ready to help. Closing the window keeps it running in the tray until you choose Quit.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.launchAtLogin}
            aria-label="Start Pencraft when I sign in to Windows"
            className={`switch${settings.launchAtLogin ? ' on' : ''}`}
            onClick={() =>
              void update(
                { launchAtLogin: !settings.launchAtLogin },
                !settings.launchAtLogin ? 'Pencraft will start in the tray when you sign in.' : 'Pencraft will not start automatically.',
              )
            }
          />
        </div>

        <div className="setting-row">
          <div>
            <strong>Check selected text with AI right away</strong>
            <p>Applies to the optional shortcut fallback. Built-in checks always run first and show instantly; AI follows when this is on.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoAiOnCapture}
            aria-label="Check selected text with AI right away"
            className={`switch${settings.autoAiOnCapture ? ' on' : ''}`}
            onClick={() =>
              void update(
                { autoAiOnCapture: !settings.autoAiOnCapture },
                !settings.autoAiOnCapture ? 'AI will check selected text right away.' : 'AI will only run when you ask for it.',
              )
            }
          />
        </div>
      </section>

      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <ShieldCheck aria-hidden />
            </span>
            <div>
              <h3>Privacy & data</h3>
              <p>Your writing stays yours. No account, no telemetry, no Pencraft servers.</p>
            </div>
          </div>
        </div>

        <ul className="privacy-list">
          <li>
            <CheckCircle2 aria-hidden />
            <span>
              <strong>Built-in checks run on this PC.</strong> Spelling, Harper grammar, language packs and spacing rules work with no
              internet.
            </span>
          </li>
          <li>
            <CheckCircle2 aria-hidden />
            <span>
              <strong>Light AI is optional.</strong> If you download it, the model and runtime live in your Pencraft data folder and
              use your CPU only.
            </span>
          </li>
          <li>
            <CheckCircle2 aria-hidden />
            <span>
              <strong>Your own AI works where you point it.</strong> Text goes only to the endpoint you choose, such as Ollama on
              localhost or a provider you trust.
            </span>
          </li>
          <li>
            <CheckCircle2 aria-hidden />
            <span>
              <strong>The extension bridge is local.</strong> It listens only on 127.0.0.1 and needs your secret token. Saved API keys
              are encrypted with Windows safe storage.
            </span>
          </li>
        </ul>

        <div className="stack-sm" style={{ marginTop: 14 }}>
          <div className="data-path">
            <FolderOpen aria-hidden style={{ width: 13, height: 13, flexShrink: 0, color: 'var(--faint)' }} />
            <span>{state.userDataPath}</span>
          </div>
          <div className="ai-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void window.pencraft.openDataFolder()}>
              <FolderOpen /> Open data folder
            </button>
            <span className="test-meta">Settings, downloaded language packs and recent fix history live here.</span>
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <div className="card-head" style={{ marginBottom: 8 }}>
          <div className="card-head-title">
            <span className="ic">
              <RefreshCw aria-hidden />
            </span>
            <div>
              <h3>Software updates</h3>
              <p>Built-in updater: checks GitHub Releases, downloads the official installer and verifies its SHA-256 before install.</p>
            </div>
          </div>
          <span className={`pill ${updatePill.cls}`}>
            <span className={`dot ${updatePill.dot}`} />
            {updatePill.label}
          </span>
        </div>

        <div className="stack-sm">
          {updateStatus === 'downloading' || updateStatus === 'ready' ? (
            <div>
              <div className="progress-bar" role="progressbar" aria-label="Update download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={updateProgress ?? undefined}>
                <i style={{ width: `${updateProgress ?? 0}%` }} />
              </div>
              <div className="test-meta" style={{ marginTop: 6 }}>
                {updateState?.downloadedMB != null
                  ? `${updateState.downloadedMB} MB${updateState.totalMB ? ` of ${updateState.totalMB} MB` : ''}${updateProgress != null ? ` · ${updateProgress}%` : ''}`
                  : 'Preparing download...'}
              </div>
            </div>
          ) : null}

          {updateState?.error ? (
            <div className="status-line err" role="alert">
              <AlertTriangle aria-hidden />
              <span>{updateState.error}</span>
            </div>
          ) : updateState?.message ? (
            <div className="status-line ok" aria-live="polite">
              <CheckCircle2 aria-hidden />
              <span>{updateState.message}</span>
            </div>
          ) : (
            <p className="test-meta" style={{ margin: 0 }}>
              Check GitHub Releases for a newer version. Pencraft {state.version} is installed. Updates come only from github.com/vyva360-byte/pencraft and are checked against their published SHA-256.
            </p>
          )}

          {updateState?.notes && (updateStatus === 'available' || updateStatus === 'ready') ? (
            <details>
              <summary style={{ cursor: 'pointer', fontSize: 12.5, color: 'var(--muted)' }}>What is new in {updateState.latestVersion}</summary>
              <div className="test-meta" style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>
                {updateState.notes}
              </div>
            </details>
          ) : null}

          <div className="ai-actions">
            {updateStatus === 'ready' && updateState?.canInstall ? (
              <button type="button" className="btn btn-primary btn-sm" disabled={updateBusy} onClick={() => void runUpdate('install')}>
                <RefreshCw /> Install update
              </button>
            ) : null}
            {updateStatus === 'available' ? (
              <button type="button" className="btn btn-primary btn-sm" disabled={updateBusy} onClick={() => void runUpdate('download')}>
                <Download /> Download update
              </button>
            ) : null}
            {updateStatus === 'downloading' ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void cancelUpdate()}>
                Cancel download
              </button>
            ) : null}
            {updateStatus !== 'downloading' && updateStatus !== 'installing' && !(updateStatus === 'ready' && updateState?.canInstall) ? (
              updateStatus !== 'available' ? (
                <button type="button" className="btn btn-secondary btn-sm" disabled={updateBusy || updateStatus === 'checking'} onClick={() => void runUpdate('check')}>
                  <RefreshCw /> {updateStatus === 'checking' ? 'Checking...' : 'Check for updates'}
                </button>
              ) : null
            ) : null}
            {updateState?.releaseUrl && (updateStatus === 'available' || updateStatus === 'ready' || updateStatus === 'error') ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void window.pencraft.openExternal(updateState.releaseUrl)}>
                <ExternalLink /> Release page
              </button>
            ) : null}
            {updateState?.checkedAt && updateStatus !== 'checking' ? (
              <span className="test-meta">
                Last checked {new Date(updateState.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                {updateState.latestVersion ? ` · newest release ${updateState.latestVersion}` : ''}
              </span>
            ) : null}
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <div className="card-head" style={{ marginBottom: 8 }}>
          <div className="card-head-title">
            <span className="ic">
              <Download aria-hidden />
            </span>
            <div>
              <h3>About Pencraft</h3>
              <p>Public source, free for non-commercial use. A commercial license is available for business use.</p>
            </div>
          </div>
          <span className="pill">Version {state.version}</span>
        </div>
        <div className="about-row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenTour}>
            Take the tour
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void window.pencraft.openExternal('https://github.com/vyva360-byte/pencraft')}
          >
            <ExternalLink /> GitHub repository
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void window.pencraft.openExternal('https://github.com/vyva360-byte/pencraft/releases/latest')}
          >
            <Download /> Releases
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void window.pencraft.openExternal('https://github.com/vyva360-byte/pencraft/blob/main/LICENSE')}
          >
            <BookOpen /> License
          </button>
          <span className="test-meta">Custom LLM text, language packs and licenses are listed in the repository.</span>
        </div>
      </section>
    </div>
  )
}
