import { AlertTriangle, ArrowRight, Check, CheckCircle2, ChevronDown, Languages, Loader2, RotateCw, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { CheckRunResult } from '../../shared/api'
import type { AppState, Issue, LanguagePackInfo } from '../../shared/types'
import { AiStylePanel, AnalysisPanel, InsightsCard, ToneChip } from './Analysis'
import { applyChecked } from './ui'
import type { TabKey } from './ui'

const SAMPLE =
  'I recieve teh package tomorow and its going to be a big week. Me and Sarah will make sure everything is ready.'

interface Props {
  state: AppState
  langs: LanguagePackInfo[]
  onNavigate: (tab: TabKey) => void
  notify: (message: string, tone?: 'ok' | 'error') => void
}

function previewSegments(text: string, issues: Issue[]): Array<{ text: string; ins: boolean }> {
  const sorted = [...issues]
    .filter((i) => i.start >= 0 && i.end <= text.length && i.end > i.start && text.slice(i.start, i.end) === i.original)
    .sort((a, b) => a.start - b.start)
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

export function HomeTab({ state, langs, onNavigate }: Props) {
  const [text, setText] = useState(SAMPLE)
  const [language, setLanguage] = useState('auto')
  const [result, setResult] = useState<CheckRunResult | null>(null)
  const [busy, setBusy] = useState<'idle' | 'offline' | 'ai'>('idle')
  const [aiMessage, setAiMessage] = useState('')
  const [aiError, setAiError] = useState('')
  const [accessAsked, setAccessAsked] = useState(false)
  const requestSeq = useRef(0)

  const installedEnabled = useMemo(() => langs.filter((lang) => lang.installed && lang.enabled), [langs])
  const aiReady =
    state.settings.engineMode !== 'offline' &&
    (state.settings.engineMode === 'light'
      ? state.light.available
      : state.settings.engineMode === 'account'
        ? Boolean(state.account)
        : state.customConfigured)
  const aiName =
    state.settings.engineMode === 'light'
      ? 'Light AI'
      : state.settings.engineMode === 'account'
        ? state.account?.provider === 'anthropic'
          ? 'Claude'
          : state.account?.provider === 'openai'
            ? 'ChatGPT'
            : 'Copilot'
        : state.customModel?.model || 'AI'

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
          const count = res.ai.count
          const base =
            count > 0
              ? `${res.ai.engineLabel} suggested ${count} more fix${count === 1 ? '' : 'es'}.`
              : `${res.ai.engineLabel} found nothing else to change.`
          setAiMessage(res.ai.truncated ? `${base} Only the first part of long text was checked.` : base)
        } else {
          setAiError(res.ai.error || 'The AI check did not finish. Built-in results are shown.')
        }
      } else {
        setAiError('The AI engine is not ready. Open AI to set it up. Built-in results are shown.')
      }
    } catch (error) {
      if (seq === requestSeq.current) setAiError(error instanceof Error ? error.message : 'The AI check did not finish.')
    } finally {
      if (seq === requestSeq.current) setBusy('idle')
    }
  }

  function applyOne(index: number) {
    if (!result) return
    const issue = result.issues[index]
    if (!issue) return
    const outcome = applyChecked(text, result.issues, new Set([String(index)]))
    if (outcome.applied.length === 0) return
    setText(outcome.text)
    void window.pencraft.writing.recordFixes(outcome.applied.length, issue.category)
  }

  function applyAll() {
    if (!result?.issues.length) return
    const outcome = applyChecked(text, result.issues)
    if (outcome.applied.length === 0) return
    const counts = new Map<string, number>()
    for (const issue of outcome.applied) counts.set(issue.category, (counts.get(issue.category) ?? 0) + 1)
    for (const [category, count] of counts) void window.pencraft.writing.recordFixes(count, category)
    setText(outcome.text)
  }

  // Hide fixes that no longer match the text while the next check runs.
  const issues = useMemo(
    () => (result?.issues ?? []).filter((issue) => issue.end <= text.length && text.slice(issue.start, issue.end) === issue.original),
    [result, text],
  )
  const segments = useMemo(() => previewSegments(text, issues), [text, issues])
  const clean = Boolean(result && issues.length === 0 && busy !== 'ai')
  const liveAttached = state.live.enabled && state.live.available
  const liveOn = state.settings.liveCheckingEnabled && state.live.available
  const activeName = state.live.activeProcess ? state.live.activeProcess.replace(/\.exe$/i, '') : ''
  const activePaused = state.live.activeProcess ? state.live.pausedApps.includes(state.live.activeProcess.toLowerCase()) : false
  const isMac = state.platform === 'darwin'
  const isWin = state.platform === 'win32'

  return (
    <div className="stack">
      <header className="home-head">
        <h1>
          Write anywhere. <em>Pencraft fixes it as you type.</em>
        </h1>
        <p>Pencraft checks the text box you are typing in. Mistakes get a mark; one click fixes them in place.</p>
      </header>

      <div className="home-status">
        <button type="button" className="home-status-item" onClick={() => onNavigate('settings')}>
          <span className={liveOn ? 'dot pulse' : 'dot grey'} />
          {liveOn ? 'Live checking on' : 'Live checking needs setup'}
          {activeName && liveAttached ? <span className="home-status-sub"> · {activeName}</span> : null}
        </button>
        <button type="button" className="home-status-item" onClick={() => onNavigate('ai')}>
          <span className={state.settings.engineMode === 'offline' ? 'dot grey' : aiReady ? 'dot green' : 'dot amber'} />
          AI: {state.activeEngineLabel}
        </button>
        <button type="button" className="home-status-item" onClick={() => onNavigate('settings')}>
          <span className={state.extension.connected ? 'dot green' : 'dot grey'} />
          Browser: {state.extension.connected ? 'extension on' : 'extension off'}
        </button>
      </div>

      {isMac && state.settings.liveCheckingEnabled && !state.live.available && (
        <div className="notice warn">
          <AlertTriangle aria-hidden />
          <span>
            <strong>Allow Accessibility access.</strong> macOS needs your permission before Pencraft can read the text box you type in. If macOS also asks to let Pencraft control System Events, allow it too.{' '}
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setAccessAsked(true)
                void window.pencraft.openAccessibilitySettings()
              }}
            >
              Open Accessibility settings
            </button>
            {accessAsked ? ' Then turn on Pencraft in the list. It connects by itself.' : ''}
          </span>
        </div>
      )}
      {isWin && state.settings.liveCheckingEnabled && !state.live.available && (
        <div className="notice warn">
          <AlertTriangle aria-hidden />
          <span>
            <strong>The live helper is starting.</strong> Pencraft restarts it on its own. If this stays, restart Pencraft.
          </span>
        </div>
      )}
      {liveAttached && !state.settings.liveCheckingEnabled && (
        <div className="notice info">
          <AlertTriangle aria-hidden />
          <span>
            <strong>Live checking is paused.</strong>{' '}
            <button type="button" className="link-btn" onClick={() => onNavigate('settings')}>
              Turn it on in Settings
            </button>
          </span>
        </div>
      )}
      {state.settings.liveCheckingEnabled && activePaused && activeName && (
        <div className="notice info">
          <AlertTriangle aria-hidden />
          <span>
            <strong>{activeName} is paused.</strong> Resume it from the tray menu or Settings.
          </span>
        </div>
      )}

      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <CheckCircle2 aria-hidden />
            </span>
            <div>
              <h3>Try it here</h3>
              <p>The same checks that run while you type. Edit the text and the fixes update.</p>
            </div>
          </div>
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
                <Sparkles /> Set up AI
              </button>
            )}
          </div>
        </div>

        <div className="test-grid">
          <div className="test-left">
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
                  {result.offline.analysis && <ToneChip tone={result.offline.analysis.tone} />}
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
                        : 'Built-in checks found no spelling or grammar problems.'}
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
                {result.offline.analysis && text.trim() && (
                  <div className="home-analysis">
                    <AnalysisPanel analysis={result.offline.analysis} />
                    <details className="mini-details">
                      <summary>AI-style estimate</summary>
                      <AiStylePanel analysis={result.offline.analysis} />
                    </details>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      <InsightsCard insights={state.insights} />

      <p className="home-footnote">
        Built-in checks stay on this PC. Text goes to an AI only when you press the AI button.
        {isMac ? ' On macOS, live checking shows the Pencraft bubble and its suggestion list near the text box.' : ''}
      </p>
    </div>
  )
}
