import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Languages,
  Loader2,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

import type { Issue, LiveState, OverlayState } from '../../shared/types'
import './base.css'
import './overlay.css'

function LogoMark({ className = 'ov-logo' }: { className?: string }) {
  return (
    <span className={className} aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5.2 18.8c.9-4.6 3.8-8.3 8.9-10.5l5-2.6-2.4 4.5c-2.1 5.1-5.7 8-10.6 9.1z" />
        <path d="M5.6 18.4 11.8 12" />
      </svg>
    </span>
  )
}

function shortAiName(label: string): string {
  if (!label) return 'AI'
  return /light/i.test(label) ? 'Light AI' : label
}

/* ------------------------------ Live panel ------------------------------ */

function LivePanel({ live }: { live: LiveState }) {
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const issues = live.issues
  const aiPending = live.aiPending
  const clean = issues.length === 0

  async function accept(id: string) {
    if (busyId) return
    setBusyId(id)
    setError('')
    try {
      const item = live.issues.find((entry) => entry.id === id)
    if (!item) {
      setBusyId('')
      setError('That suggestion expired. Hover the marked word and try again.')
      return
    }
    const res = await window.pencraft.live.accept(id, undefined, {
      start: item.start,
      end: item.end,
      original: item.original,
      replacement: item.replacement,
      correctionTarget: live.correctionTarget,
    })
      if (!res.ok) setError(res.error || 'Could not replace the text.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not replace the text.')
    } finally {
      setBusyId('')
    }
  }

  async function dismiss(id: string) {
    setError('')
    await window.pencraft.live.dismiss(id)
  }

  async function addWord(id: string) {
    setError('')
    const res = await window.pencraft.live.addToDictionary(id)
    if (!res.ok) setError(res.error || 'Could not add the word.')
  }

  const appName = live.processName.replace(/\.exe$/i, '')

  return (
    <div className="ov-shell">
      <div className="ov-card live-panel" role="dialog" aria-label="Pencraft live suggestions">
        <header className="ov-head">
          <LogoMark />
          <span className="ov-brand">Pencraft</span>
          {live.languageName && (
            <span className="ov-lang">
              <Languages aria-hidden />
              {live.languageName}
            </span>
          )}
          <span className="ov-grow" />
          <button type="button" className="ov-icon-btn" onClick={() => window.pencraft.live.closePanel()} title="Close" aria-label="Close panel">
            <X />
          </button>
        </header>

        <div className="live-panel-top">
          <div>
            <strong>{clean && !aiPending ? 'Looks clean' : `${issues.length} fix${issues.length === 1 ? '' : 'es'}`}</strong>
            <span>
              {appName ? `in ${appName}` : 'Live'}
              {live.dismissedCount > 0 ? ` · ${live.dismissedCount} dismissed` : ''}
            </span>
          </div>
          {aiPending && (
            <span className="tag ai">
              <Loader2 className="spin" /> {live.aiLabel || 'AI'} checking…
            </span>
          )}
        </div>

        <div className="ov-scroll">
          {issues.length > 0 && (
            <div className="live-list">
              {issues.map((issue) => (
                <div key={issue.id} className="live-issue">
                  <div className="live-issue-head">
                    <span className={`cat-chip ${issue.category.toLowerCase()}`}>{issue.category}</span>
                    <span className={`src-chip${issue.source === 'ai' ? ' ai' : ''}`}>{issue.source === 'ai' ? 'AI' : 'Built-in'}</span>
                  </div>
                  <div className="live-change">
                    <span className="old">{issue.original}</span>
                    <ArrowRight className="arrow" aria-hidden />
                    {issue.replacement ? <span className="new">{issue.replacement}</span> : <span className="new empty">remove</span>}
                  </div>
                  <div className="live-note">{issue.note}</div>
                  <div className="live-issue-actions">
                    <button type="button" className="btn btn-accent btn-sm" onClick={() => void accept(issue.id)} disabled={Boolean(busyId)}>
                      {busyId === issue.id ? <Loader2 className="spin" /> : <Check />}
                      {busyId === issue.id ? 'Applying…' : 'Accept'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void dismiss(issue.id)} disabled={Boolean(busyId)}>
                      Dismiss
                    </button>
                    {issue.category === 'Spelling' && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void addWord(issue.id)} disabled={Boolean(busyId)}>
                        <BookOpen /> Add to dictionary
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {clean && !aiPending && (
            <div className="test-empty" style={{ paddingTop: 36 }}>
              <span className="ic">
                <CheckCircle2 aria-hidden />
              </span>
              <strong>No fixes needed</strong>
              <span>Keep writing. Pencraft keeps checking quietly while you type.</span>
            </div>
          )}

          {clean && aiPending && (
            <div className="test-empty" style={{ paddingTop: 36 }}>
              <span className="ic">
                <Loader2 className="spin" aria-hidden />
              </span>
              <strong>Asking {live.aiLabel || 'AI'} for deeper suggestions…</strong>
              <span>Built-in checks found nothing to fix. The AI pass runs when you pause typing.</span>
            </div>
          )}

          {live.status === 'error' && live.error && (
            <div className="ov-err" role="alert">
              <AlertTriangle aria-hidden />
              <span>{live.error}</span>
            </div>
          )}
          {error && (
            <div className="ov-err" role="alert">
              <AlertTriangle aria-hidden />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="ov-foot">
          <div className="live-foot-note">
            Accept changes only that word in your app. Undo (Ctrl+Z) still works, and your clipboard is never touched.
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------- Shortcut overlay ---------------------------- */

type Segment = { text: string; kind: 'plain' | 'ins' | 'del' }

function buildPreview(original: string, issues: Issue[], selected: Set<string>): Segment[] {
  const sorted = [...issues].filter((i) => i.start >= 0 && i.end <= original.length && i.end > i.start).sort((a, b) => a.start - b.start)
  const segments: Segment[] = []
  let cursor = 0
  for (const issue of sorted) {
    if (issue.start < cursor) continue
    if (issue.start > cursor) segments.push({ text: original.slice(cursor, issue.start), kind: 'plain' })
    if (selected.has(issue.id)) {
      if (issue.replacement) segments.push({ text: issue.replacement, kind: 'ins' })
    } else {
      segments.push({ text: original.slice(issue.start, issue.end), kind: 'del' })
    }
    cursor = issue.end
  }
  if (cursor < original.length) segments.push({ text: original.slice(cursor), kind: 'plain' })
  return segments
}

function CaptureOverlay() {
  const [state, setState] = useState<OverlayState | null>(null)
  const stateRef = useRef<OverlayState | null>(null)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const selectedRef = useRef<Set<string>>(new Set())
  const [copied, setCopied] = useState(false)
  const [applying, setApplying] = useState(false)
  const [localError, setLocalError] = useState('')
  const copyTimer = useRef<number | null>(null)

  const accept = useCallback((next: OverlayState) => {
    const previous = stateRef.current
    const prevKey = previous && previous.sessionId === next.sessionId ? previous.issues.map((i) => i.id).join('|') : '__none__'
    const nextKey = next.issues.map((i) => i.id).join('|')
    if (prevKey !== nextKey) {
      const all = new Set(next.issues.map((i) => i.id))
      selectedRef.current = all
      setSelected(all)
      window.pencraft.overlay.setSelection([...all])
    }
    if (!previous || previous.sessionId !== next.sessionId) {
      setApplying(false)
      setLocalError('')
      setCopied(false)
    }
    if (next.applyError) setApplying(false)
    stateRef.current = next
    setState(next)
  }, [])

  useEffect(() => {
    let alive = true
    const off = window.pencraft.overlay.onState((next) => {
      if (alive) accept(next)
    })
    void window.pencraft.overlay.getState().then((initial) => {
      if (alive && initial) accept(initial)
    })
    return () => {
      alive = false
      off()
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
    }
  }, [accept])

  function toggle(id: string) {
    const next = new Set(selectedRef.current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    selectedRef.current = next
    setSelected(next)
    setLocalError('')
    window.pencraft.overlay.setSelection([...next])
  }

  async function handleCopy() {
    if (!state) return
    const result = await window.pencraft.overlay.copy([...selectedRef.current])
    if (result.ok) {
      setCopied(true)
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800)
    } else {
      setLocalError(result.error || 'Could not copy the text.')
    }
  }

  async function handleApply() {
    if (!state || applying) return
    if (state.issues.length === 0) {
      await window.pencraft.overlay.close()
      return
    }
    if (selectedRef.current.size === 0) {
      setLocalError('Choose at least one fix to replace.')
      return
    }
    setApplying(true)
    setLocalError('')
    try {
      const result = await window.pencraft.overlay.apply([...selectedRef.current])
      if (!result.ok) {
        setLocalError(result.error || 'The text could not be replaced in your app.')
        setApplying(false)
      }
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : 'The text could not be replaced in your app.')
      setApplying(false)
    }
  }

  const segments = useMemo(() => (state ? buildPreview(state.original, state.issues, selected) : []), [state, selected])

  const close = () => void window.pencraft.overlay.close()
  const aiPending = state?.aiState === 'pending'
  const fixCount = state?.issues.length ?? 0
  const selectedCount = selected.size
  const clean = Boolean(state && state.phase === 'results' && fixCount === 0 && !aiPending)
  const loadingAiOnly = Boolean(state && state.phase === 'results' && fixCount === 0 && aiPending)
  const errorText = localError || state?.applyError || ''
  const aiName = shortAiName(state?.aiEngineLabel || '')

  return (
    <div className="ov-shell">
      <div className="ov-card" role="dialog" aria-label="Pencraft suggestions">
        <header className="ov-head">
          <LogoMark />
          <span className="ov-brand">Pencraft</span>
          {state && state.phase !== 'error' && (
            <span className="ov-lang">
              <Languages aria-hidden />
              {state.languageName}
            </span>
          )}
          <span className="ov-grow" />
          {state?.phase === 'results' && (
            <button
              type="button"
              className="ov-icon-btn"
              onClick={() => void window.pencraft.overlay.recheck()}
              disabled={applying || aiPending}
              title="Check again"
              aria-label="Check again"
            >
              <RotateCw className={aiPending ? 'spin' : undefined} />
            </button>
          )}
          <button type="button" className="ov-icon-btn" onClick={close} title="Close" aria-label="Close Pencraft">
            <X />
          </button>
        </header>

        {!state && (
          <div className="ov-scroll">
            <div className="ov-checking">
              <span className="ring">
                <Loader2 className="spin" />
              </span>
              <p>Reading your selection…</p>
            </div>
          </div>
        )}

        {state?.phase === 'error' && (
          <>
            <div className="ov-fatal">
              <span className="ring">
                <AlertCircle />
              </span>
              <h1>{state.errorTitle || 'Something needs attention'}</h1>
              <p>{state.errorMessage || 'Select text in another app, then press the shortcut again.'}</p>
            </div>
            <div className="ov-foot">
              <div className="ov-foot-row">
                <button type="button" className="btn btn-secondary" onClick={close}>
                  Close
                </button>
                {state.canRetry && (
                  <button type="button" className="btn btn-primary" onClick={() => void window.pencraft.overlay.retry()}>
                    Try again
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {state?.phase === 'loading' && (
          <div className="ov-scroll">
            <div className="ov-checking">
              <span className="ring">
                <Loader2 className="spin" />
              </span>
              <p>Checking your text with built-in rules…</p>
            </div>
            <div className="stack-sm" style={{ marginTop: 16 }} aria-hidden>
              <div className="shimmer" style={{ height: 58 }} />
              <div className="shimmer" style={{ height: 58 }} />
              <div className="shimmer" style={{ height: 58 }} />
            </div>
          </div>
        )}

        {state?.phase === 'results' && (
          <>
            <div className="ov-summary">
              <div className="ov-meta">
                {clean ? (
                  <>
                    <CheckCircle2 aria-hidden style={{ color: 'var(--accent)' }} />
                    <strong>Looks clean</strong>
                  </>
                ) : loadingAiOnly ? (
                  <>
                    <Loader2 className="spin" aria-hidden style={{ color: 'var(--accent)' }} />
                    <strong>Built-in checks are clean</strong>
                    <span className="tag ai">
                      <Sparkles /> Asking {aiName}…
                    </span>
                  </>
                ) : (
                  <>
                    <strong>{selectedCount} of {fixCount} selected</strong>
                    {aiPending && (
                      <span className="tag ai">
                        <Loader2 className="spin" /> {aiName}…
                      </span>
                    )}
                    {state.aiState === 'done' && (
                      <span className="tag ai">
                        <Sparkles /> AI
                      </span>
                    )}
                  </>
                )}
                <span className="tag">{state.engineLabel}</span>
              </div>
              {fixCount > 0 && (
                <div className="ov-quick">
                  <button type="button" className="mini-link" onClick={() => { const all = new Set(state.issues.map((i) => i.id)); selectedRef.current = all; setSelected(all); window.pencraft.overlay.setSelection([...all]) }}>
                    Select all
                  </button>
                  <button type="button" className="mini-link" onClick={() => { selectedRef.current = new Set(); setSelected(new Set()); window.pencraft.overlay.setSelection([]) }}>
                    None
                  </button>
                </div>
              )}
            </div>

            <div className="ov-scroll">
              {fixCount > 0 && (
                <>
                  <div className="ov-preview" aria-label="Preview with selected fixes">
                    {segments.map((segment, index) =>
                      segment.kind === 'ins' ? (
                        <span key={index} className="ins">
                          {segment.text}
                        </span>
                      ) : segment.kind === 'del' ? (
                        <span key={index} className="del">
                          {segment.text}
                        </span>
                      ) : (
                        <span key={index}>{segment.text}</span>
                      ),
                    )}
                  </div>
                  <div className="ov-list">
                    {state.issues.map((issue) => {
                      const on = selected.has(issue.id)
                      return (
                        <button key={issue.id} type="button" className={`ov-issue${on ? ' on' : ''}`} onClick={() => toggle(issue.id)} aria-pressed={on}>
                          <span className={`ov-check${on ? ' on' : ''}`}>{on && <Check aria-hidden />}</span>
                          <span className="ov-issue-main">
                            <span className="ov-issue-top">
                              <span className={`cat-chip ${issue.category.toLowerCase()}`}>{issue.category}</span>
                              {issue.source === 'ai' && <span className="tag ai">AI</span>}
                            </span>
                            <span className="ov-change">
                              <span className="old">{issue.original}</span>
                              <ArrowRight aria-hidden />
                              {issue.replacement ? <span className="new">{issue.replacement}</span> : <span className="new empty">remove</span>}
                            </span>
                            <span className="ov-note">{issue.note}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </>
              )}

              {clean && (
                <div className="test-empty" style={{ paddingTop: 28 }}>
                  <span className="ic">
                    <CheckCircle2 aria-hidden />
                  </span>
                  <strong>No fixes needed</strong>
                  <span>Built-in checks found nothing to change. Close this panel and keep writing.</span>
                </div>
              )}

              {loadingAiOnly && (
                <div className="test-empty" style={{ paddingTop: 20 }}>
                  <span className="ic">
                    <Loader2 className="spin" aria-hidden />
                  </span>
                  <strong>Asking {aiName} for deeper suggestions…</strong>
                  <span>You can close this panel. The selection stays as it is.</span>
                </div>
              )}

              {state.languageHint && (
                <div className="test-line info" style={{ marginTop: 10 }}>
                  <Languages aria-hidden />
                  <span>{state.languageHint}</span>
                </div>
              )}
              {state.aiMessage && (
                <div className="test-line" style={{ marginTop: 8 }}>
                  <Sparkles aria-hidden />
                  <span>{state.aiMessage}</span>
                </div>
              )}
              {clean && !loadingAiOnly && state.engineLabel === 'Built-in checks' && state.aiState === 'off' && (
                <div className="test-line" style={{ marginTop: 8 }}>
                  <Sparkles aria-hidden />
                  <span>AI is off for this check. Turn it on in AI model for clarity and tone suggestions.</span>
                </div>
              )}
            </div>

            <div className="ov-foot">
              {errorText && (
                <div className="ov-err" role="alert">
                  <AlertTriangle aria-hidden />
                  <span>{errorText}</span>
                </div>
              )}
              <div className="ov-foot-row">
                <button type="button" className="btn btn-ghost" onClick={close} disabled={applying}>
                  Close
                </button>
                <span className="spacer" />
                {fixCount > 0 && (
                  <>
                    <button type="button" className="btn btn-secondary" onClick={() => void handleCopy()} disabled={applying}>
                      {copied ? <CheckCircle2 /> : <Copy />}
                      {copied ? 'Copied' : 'Copy text'}
                    </button>
                    <button type="button" className="btn btn-primary" onClick={() => void handleApply()} disabled={applying || selectedCount === 0}>
                      {applying ? <Loader2 className="spin" /> : <Check />}
                      {applying ? 'Replacing…' : `Replace ${selectedCount} fix${selectedCount === 1 ? '' : 'es'}`}
                    </button>
                  </>
                )}
                {fixCount === 0 && !loadingAiOnly && (
                  <button type="button" className="btn btn-primary" onClick={close}>
                    Done
                  </button>
                )}
              </div>
              {fixCount > 0 && (
                <div className="ov-shortcut-note">
                  {state.applyShortcutLabel ? `Press ${state.applyShortcutLabel} to replace. ` : ''}Replaces your selection in the app. Undo still works.
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function OverlayApp() {
  const [live, setLive] = useState<LiveState | null>(null)

  useEffect(() => {
    let alive = true
    const offPanel = window.pencraft.live.onPanelState((next) => {
      if (alive) setLive(next)
    })
    void window.pencraft.live.getState().then((state) => {
      if (alive && state?.panelOpen) setLive(state)
    })
    return () => {
      alive = false
      offPanel()
    }
  }, [])

  if (live) return <LivePanel live={live} />
  return <CaptureOverlay />
}

createRoot(document.getElementById('root') as HTMLElement).render(<OverlayApp />)
