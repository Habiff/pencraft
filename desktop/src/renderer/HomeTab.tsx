import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  History,
  Languages,
  Loader2,
  Monitor,
  MousePointerClick,
  Puzzle,
  RotateCw,
  Sparkles,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { CheckRunResult } from '../../shared/api'
import type { AppState, Issue, LanguagePackInfo } from '../../shared/types'
import { applyToText } from './ui'
import type { TabKey } from './ui'

const SAMPLE =
  'I recieve teh package tomorow and its going to be a big week. Me and Sarah will make sure everything is ready.'

interface Props {
  state: AppState
  langs: LanguagePackInfo[]
  onNavigate: (tab: TabKey) => void
  onOpenTour: () => void
  notify: (message: string, tone?: 'ok' | 'error') => void
}

function previewSegments(text: string, issues: Issue[]): Array<{ text: string; ins: boolean }> {
  const sorted = [...issues].filter((i) => i.start >= 0 && i.end <= text.length && i.end > i.start).sort((a, b) => a.start - b.start)
  const out: Array<{ text: string; ins: boolean }> = []
  let cursor = 0
  for (const issue of sorted) {
    if (issue.start < cursor) continue
    if (issue.start > cursor) out.push({ text: text.slice(cursor, issue.start), ins: false })
    if (issue.replacement) out.push({ text: issue.replacement, ins: true })
    cursor = issue.end
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor), ins: false })
  return out
}

export function HomeTab({ state, langs, onNavigate, onOpenTour }: Props) {
  const [text, setText] = useState(SAMPLE)
  const [language, setLanguage] = useState('auto')
  const [result, setResult] = useState<CheckRunResult | null>(null)
  const [busy, setBusy] = useState<'idle' | 'offline' | 'ai'>('idle')
  const [aiMessage, setAiMessage] = useState('')
  const [aiError, setAiError] = useState('')
  const requestSeq = useRef(0)
  const testRef = useRef<HTMLElement>(null)

  const installedEnabled = useMemo(() => langs.filter((lang) => lang.installed && lang.enabled), [langs])
  const aiReady =
    state.settings.engineMode !== 'offline' &&
    (state.settings.engineMode === 'light' ? state.light.available : state.customConfigured)
  const aiName = state.settings.engineMode === 'light' ? 'Light AI' : state.customModel?.model || 'AI'

  useEffect(() => {
    if (language !== 'auto' && !installedEnabled.some((lang) => lang.id === language)) {
      setLanguage('auto')
    }
  }, [language, installedEnabled])

  const runOffline = useCallback(async (inputText: string, lang: string) => {
    const seq = ++requestSeq.current
    setBusy('offline')
    setAiError('')
    try {
      const res = await window.pencraft.checkText({
        text: inputText,
        language: lang === 'auto' ? undefined : lang,
        allowAi: false,
      })
      if (seq !== requestSeq.current) return
      setResult(res)
      setAiMessage('')
    } catch (error) {
      if (seq === requestSeq.current) setAiError(error instanceof Error ? error.message : 'The check did not finish.')
    } finally {
      if (seq === requestSeq.current) setBusy('idle')
    }
  }, [])

  useEffect(() => {
    if (!text.trim()) {
      requestSeq.current += 1
      setResult(null)
      setBusy('idle')
      setAiMessage('')
      setAiError('')
      return
    }
    const timer = window.setTimeout(() => void runOffline(text, language), 420)
    return () => window.clearTimeout(timer)
  }, [text, language, runOffline])

  async function runWithAi() {
    if (!text.trim() || busy === 'ai') return
    const seq = ++requestSeq.current
    setBusy('ai')
    setAiError('')
    setAiMessage('')
    try {
      const res = await window.pencraft.checkText({
        text,
        language: language === 'auto' ? undefined : language,
        allowAi: true,
      })
      if (seq !== requestSeq.current) return
      setResult(res)
      if (res.ai) {
        if (res.ai.ok) {
          const seconds = Math.max(0.1, res.ai.durationMs / 1000).toFixed(1)
          const count = res.ai.count
          const base =
            count > 0
              ? `${res.ai.engineLabel} suggested ${count} deeper fix${count === 1 ? '' : 'es'} in ${seconds}s.`
              : `${res.ai.engineLabel} checked in ${seconds}s and found no extra changes.`
          setAiMessage(res.ai.truncated ? `${base} Long text was shortened for the AI check.` : base)
        } else {
          setAiError(res.ai.error || 'The AI check did not finish. Built-in results are shown.')
        }
      } else {
        setAiError('The AI engine is not ready. Open AI model settings to check it. Built-in results are shown.')
      }
    } catch (error) {
      if (seq === requestSeq.current) setAiError(error instanceof Error ? error.message : 'The AI check did not finish.')
    } finally {
      if (seq === requestSeq.current) setBusy('idle')
    }
  }

  function applyOne(index: number) {
    if (!result) return
    setText(applyToText(text, result.issues, new Set([String(index)])))
  }

  function applyAll() {
    if (!result) return
    setText(applyToText(text, result.issues))
  }

  const issues = result?.issues ?? []
  const segments = useMemo(() => (result ? previewSegments(text, result.issues) : []), [text, result])
  const clean = Boolean(result && issues.length === 0 && busy !== 'ai')
  const liveOn = state.settings.liveCheckingEnabled && state.live.available
  const activePaused = state.live.activeProcess ? state.live.pausedApps.includes(state.live.activeProcess.toLowerCase()) : false
  const extensionOn = state.extension.running

  return (
    <div className="stack">
      <section className="home-hero">
        <div>
          <span className="home-kicker">
            <Sparkles aria-hidden /> Live writing assistant for Windows
          </span>
          <h2>
            Write anywhere. <em>Fix it in one click.</em>
          </h2>
          <p>
            Pencraft watches the text box you are typing in — Word, Notepad, Gmail, Notion. Underlines appear as you go. Hover one,
            click the fix, and keep writing. No shortcut to learn.
          </p>
          <div className="home-hero-actions">
            <button type="button" className="btn btn-primary" onClick={() => testRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              Try it below <ArrowRight />
            </button>
            <button type="button" className="btn btn-secondary" onClick={onOpenTour}>
              Take the 30-second tour
            </button>
          </div>
        </div>
        <div className="home-steps">
          <div className="step">
            <span className="step-num">1</span>
            <div>
              <strong>Type in any app</strong>
              <span>No selecting, no copying, no shortcut.</span>
            </div>
          </div>
          <div className="step">
            <span className="step-num">2</span>
            <div>
              <strong>Hover an underline</strong>
              <span>A small card shows the fix. Your cursor stays where it was.</span>
            </div>
          </div>
          <div className="step">
            <span className="step-num">3</span>
            <div>
              <strong>Click to fix it in place</strong>
              <span>Only that word changes. Ctrl+Z still works. Clipboard untouched.</span>
            </div>
          </div>
        </div>
      </section>

      {state.platform !== 'win32' && (
        <div className="notice info">
          <AlertTriangle aria-hidden />
          <span>
            <strong>Live checking is for Windows.</strong> The tray app, live underlines and in-place fixes use Windows APIs. The
            built-in checker and the test box below work everywhere.
          </span>
        </div>
      )}
      {state.platform === 'win32' && !state.live.available && (
        <div className="notice warn">
          <AlertTriangle aria-hidden />
          <span>
            <strong>The live helper is not running.</strong> Live underlines need the Windows helper that ships with the app. Restart
            Pencraft, or use the optional shortcut fallback on selected text.
          </span>
        </div>
      )}
      {state.platform === 'win32' && state.live.available && !state.settings.liveCheckingEnabled && (
        <div className="notice warn">
          <AlertTriangle aria-hidden />
          <span>
            <strong>Live checking is paused.</strong> Turn it back on in Settings or from the tray menu to see underlines while you
            type.{' '}
            <button type="button" className="link-btn" onClick={() => onNavigate('settings')}>
              Open Settings
            </button>
          </span>
        </div>
      )}
      {state.settings.liveCheckingEnabled && state.live.activeProcess && activePaused && (
        <div className="notice info">
          <Monitor aria-hidden />
          <span>
            <strong>{state.live.activeProcess.replace(/\.exe$/i, '')} is paused.</strong> Pencraft will not underline text in this
            app until you resume it from the tray or Settings.
          </span>
        </div>
      )}

      <div className="status-grid">
        <div className="status-card">
          <div className="status-card-top">
            <span className="status-ic">
              <Monitor aria-hidden />
            </span>
            <span className="k">Live checking</span>
          </div>
          <h3>{liveOn ? 'On' : state.settings.liveCheckingEnabled ? 'Not available' : 'Paused'}</h3>
          <p>
            {liveOn
              ? 'Underlines and the corner badge follow the text box you are typing in. Pause for one app anytime from the tray.'
              : state.settings.liveCheckingEnabled
                ? 'This system does not have the Windows live helper. Built-in checks still work in the test box.'
                : 'Turn live checking on in Settings to check as you type. Built-in checks still work in the test box.'}
          </p>
          <div className="status-card-foot">
            <button type="button" className="status-link" onClick={() => onNavigate('settings')}>
              Live settings <ArrowRight aria-hidden />
            </button>
            <span className={`pill ${liveOn ? 'accent' : ''}`}>
              <span className={liveOn ? 'dot pulse' : 'dot grey'} /> {liveOn ? 'Active' : 'Off'}
            </span>
          </div>
        </div>

        <div className="status-card">
          <div className="status-card-top">
            <span className="status-ic">
              <Sparkles aria-hidden />
            </span>
            <span className="k">AI engine</span>
          </div>
          <h3>{state.activeEngineLabel}</h3>
          <p>
            {state.settings.engineMode === 'light'
              ? state.light.installed
                ? 'Light AI is downloaded and runs on this PC using your CPU only.'
                : 'Light AI is not downloaded yet. Download it once in AI model, or connect an AI you already use.'
              : state.settings.engineMode === 'custom'
                ? `Your own model at ${state.customModel?.endpoint || 'your endpoint'}. Text goes only there.`
                : 'AI is off. Built-in spelling and grammar still check while you type.'}
          </p>
          <div className="status-card-foot">
            <button type="button" className="status-link" onClick={() => onNavigate('ai')}>
              AI model <ArrowRight aria-hidden />
            </button>
            <span className={`pill ${aiReady ? 'accent' : ''}`}>{aiReady ? 'Ready' : state.settings.engineMode === 'offline' ? 'Off' : 'Set up'}</span>
          </div>
        </div>

        <div className="status-card">
          <div className="status-card-top">
            <span className="status-ic">
              <Puzzle aria-hidden />
            </span>
            <span className="k">Browser extension</span>
          </div>
          <h3>{state.extension.connected ? 'Connected' : 'Optional'}</h3>
          <p>
            {state.extension.connected
              ? `Pencraft is active in your browser${state.extension.browserUrl ? ` (${state.extension.browserUrl.replace(/^https?:\/\//, '').slice(0, 40)}…)` : ''}. Desktop underlines step aside so nothing is doubled.`
              : 'Install the free Chrome/Edge extension for Gmail, Google Docs, Notion and web forms. It uses the same local engine.'}
          </p>
          <div className="status-card-foot">
            <button type="button" className="status-link" onClick={() => onNavigate('settings')}>
              Set up extension <ArrowRight aria-hidden />
            </button>
            <span className={`pill ${state.extension.connected ? 'accent' : ''}`}>
              <span className={`dot ${state.extension.connected ? 'green' : 'grey'}`} /> {state.extension.connected ? 'On' : 'Not connected'}
            </span>
          </div>
        </div>
      </div>

      {state.history.length > 0 && (
        <section className="card recent-card">
          <div className="recent-head">
            <h3>
              <History aria-hidden /> Recent fixes
            </h3>
            <span className="faint" style={{ fontSize: 11 }}>
              Last {state.history.length} fix{state.history.length === 1 ? '' : 'es'}
            </span>
          </div>
          <div className="recent-list">
            {state.history.slice(0, 4).map((item) => (
              <div key={item.id} className="recent-row">
                <span className="recent-ic">
                  <Check aria-hidden />
                </span>
                <div className="recent-main">
                  <strong>
                    {item.fixes} fix{item.fixes === 1 ? '' : 'es'} in {item.languageName}
                  </strong>
                  <div className="recent-meta">Fixed in place · {item.engineLabel}</div>
                </div>
                <span className="recent-time">{new Date(item.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card card-pad" ref={testRef}>
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <CheckCircle2 aria-hidden />
            </span>
            <div>
              <h3>Try it here</h3>
              <p>Same engine as live checking. Type or paste text. Fixes appear as you type; ask your AI for deeper edits when you want.</p>
            </div>
          </div>
          {!state.shortcutRegistered && state.platform === 'win32' && (
            <span className="pill warn">
              <span className="dot amber" /> Shortcut fallback inactive
            </span>
          )}
        </div>

        <div className="test-grid">
          <div className="test-left">
            <div className="test-toolbar">
              <span className="select-wrap">
                <select className="select" value={language} onChange={(event) => setLanguage(event.target.value)} aria-label="Language for checking">
                  <option value="auto">Detect language</option>
                  {installedEnabled.map((lang) => (
                    <option key={lang.id} value={lang.id}>
                      {lang.name}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden />
              </span>
              {aiReady ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void runWithAi()} disabled={busy === 'ai' || !text.trim()}>
                  {busy === 'ai' ? <Loader2 className="spin" /> : <Sparkles />}
                  {busy === 'ai' ? 'Asking AI…' : `Ask ${aiName}`}
                </button>
              ) : (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('ai')}>
                  <Sparkles />
                  {state.settings.engineMode === 'offline' ? 'AI is off · Turn on' : 'Set up AI'}
                </button>
              )}
              <span className="test-meta">{text.length.toLocaleString()} characters</span>
            </div>
            <textarea
              className="test-input"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Paste or write something to check…"
              spellCheck={false}
              aria-label="Text to check"
            />
            <div className="test-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setText(SAMPLE)}>
                <RotateCw /> Use sample
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setText('')} disabled={!text}>
                Clear
              </button>
              <span className="test-meta">Nothing leaves your PC unless you use AI.</span>
            </div>
          </div>

          <div className="test-right">
            {!result && busy === 'offline' && (
              <>
                <div className="test-summary">
                  <Loader2 className="spin" style={{ width: 14, height: 14, color: 'var(--accent)' }} />
                  <strong>Checking…</strong>
                </div>
                <div className="stack-sm" aria-hidden>
                  <div className="shimmer" style={{ height: 54 }} />
                  <div className="shimmer" style={{ height: 54 }} />
                  <div className="shimmer" style={{ height: 54 }} />
                </div>
              </>
            )}

            {!result && busy !== 'offline' && (
              <div className="test-empty">
                <span className="ic">
                  <Sparkles aria-hidden />
                </span>
                <strong>{text.trim() ? 'Ready when you are' : 'Results appear here'}</strong>
                <span>Write or paste some text. Fixes show up in under a second, no AI needed.</span>
              </div>
            )}

            {result && (
              <>
                <div className="test-summary">
                  <Languages aria-hidden style={{ width: 13, height: 13, color: 'var(--clarity)' }} />
                  <strong>{clean ? 'Looks clean' : `${issues.length} fix${issues.length === 1 ? '' : 'es'}`}</strong>
                  <span className="tag">{result.offline.language.name}</span>
                  {busy === 'offline' && <span className="tag">Updating…</span>}
                  {busy === 'ai' && (
                    <span className="tag ai">
                      <Loader2 className="spin" /> AI…
                    </span>
                  )}
                  {busy !== 'ai' && result.ai?.ok && (
                    <span className="tag ai">
                      <Sparkles /> AI
                    </span>
                  )}
                  <span className="spacer" />
                  {issues.length > 0 && (
                    <button type="button" className="mini-link" onClick={applyAll}>
                      <Check aria-hidden /> Apply all
                    </button>
                  )}
                </div>

                {issues.length > 0 && (
                  <>
                    <div className="test-preview" aria-label="Preview with all fixes">
                      {segments.map((segment, index) =>
                        segment.ins ? (
                          <span key={index} className="ins">
                            {segment.text}
                          </span>
                        ) : (
                          <span key={index}>{segment.text}</span>
                        ),
                      )}
                    </div>
                    <div className="test-issues">
                      {issues.map((issue, index) => (
                        <div key={issue.id} className="dash-issue">
                          <div className="dash-issue-main">
                            <div className="dash-issue-top">
                              <span className={`cat-chip ${issue.category.toLowerCase()}`}>{issue.category}</span>
                              <span className={`src-chip${issue.source === 'ai' ? ' ai' : ''}`}>{issue.source === 'ai' ? 'AI' : 'Built-in'}</span>
                            </div>
                            <div className="dash-change">
                              <span className="old">{issue.original}</span>
                              <ArrowRight className="arrow" aria-hidden />
                              {issue.replacement ? <span className="new">{issue.replacement}</span> : <span className="new empty">remove</span>}
                            </div>
                            <div className="dash-note">{issue.note}</div>
                          </div>
                          <button type="button" className="issue-apply" onClick={() => applyOne(index)} title="Apply this fix to the text">
                            <Check aria-hidden /> Apply
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {clean && (
                  <div className="test-empty" style={{ paddingTop: 26 }}>
                    <span className="ic">
                      <CheckCircle2 aria-hidden />
                    </span>
                    <strong>No fixes needed</strong>
                    <span>
                      {result.ai?.ok
                        ? 'Built-in checks and your AI found nothing to change here.'
                        : 'Built-in checks found no spelling or grammar problems. Ask your AI for clarity and tone.'}
                    </span>
                  </div>
                )}

                {result.offline.notes.map((note, index) => (
                  <div key={index} className="test-line info">
                    <Languages aria-hidden />
                    <span>{note}</span>
                  </div>
                ))}
                {aiMessage && (
                  <div className="test-line">
                    <Sparkles aria-hidden />
                    <span>{aiMessage}</span>
                  </div>
                )}
                {aiError && (
                  <div className="test-line warn">
                    <AlertTriangle aria-hidden />
                    <span>{aiError}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {state.platform === 'win32' && (
        <div className="notice">
          <MousePointerClick aria-hidden />
          <span>
            <strong>Optional fallback:</strong> to check selected text the old way, select it in any app and press{' '}
            <kbd className="key sm">{state.shortcutLabel}</kbd>. Live checking does not need it.
          </span>
        </div>
      )}
    </div>
  )
}
