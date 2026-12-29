// Assist card opened from the Pencraft bubble. Two jobs, one card:
// review the waiting suggestions (accept or dismiss), and ask the AI to write
// or rewrite the text box, preview the draft, then insert it with one click.

import { ArrowUp, Check, ChevronDown, ChevronUp, Copy, Loader2, RotateCcw, Settings2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

import type { AssistState } from '../../shared/api'
import type { LiveIssue } from '../../shared/types'
import './base.css'
import './live.css'
import './assist.css'
import { PenMark } from './pen-mark'

const QUICK = [
  { label: 'Improve', instruction: 'Fix mistakes and make it read better. Keep my meaning and tone.' },
  { label: 'Shorter', instruction: 'Make it shorter. Keep the meaning.' },
  { label: 'More formal', instruction: 'Rewrite it in a polite, professional tone.' },
  { label: 'Friendlier', instruction: 'Rewrite it in a warm, friendly tone.' },
]

function IssueRow({ issue, correctionTarget, open, onOpen }: { issue: LiveIssue; correctionTarget: string; open: boolean; onOpen: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function accept() {
    setBusy(true)
    setError('')
    const res = await window.pencraft.live.accept(issue.id, undefined, { start: issue.start, end: issue.end, original: issue.original, replacement: issue.replacement, correctionTarget })
    setBusy(false)
    if (!res.ok) setError(res.error || 'Could not change the text.')
  }
  return (
    <div className={`as-issue${open ? ' open' : ''}`} onClick={open ? undefined : onOpen}>
      <div className="as-issue-head">
        <span className={`as-cat ${issue.category.toLowerCase()}`} aria-hidden />
        <span className="as-cat-label">{issue.category}</span>
        {!open && (
          <span className="as-issue-peek">
            <span className="as-old">{issue.original}</span>
            {issue.replacement ? <span className="as-new">{issue.replacement}</span> : null}
          </span>
        )}
      </div>
      {open && (
        <>
          <div className="as-change">
            <span className="as-old">{issue.original}</span>
            <span className="as-arrow">→</span>
            <span className="as-new">{issue.replacement || 'remove'}</span>
          </div>
          {issue.note && <p className="as-note">{issue.note}</p>}
          <div className="as-actions">
            <button type="button" className="as-btn primary" disabled={busy} onClick={() => void accept()}>
              {busy ? <Loader2 className="spin" aria-hidden /> : null}
              Accept
            </button>
            <button type="button" className="as-btn" disabled={busy} onClick={() => void window.pencraft.live.dismiss(issue.id)}>
              Dismiss
            </button>
          </div>
          {error && <p className="as-error">{error}</p>}
        </>
      )}
    </div>
  )
}

function Assist() {
  const [state, setState] = useState<AssistState | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [instruction, setInstruction] = useState('')
  const [draft, setDraft] = useState('')
  const [lastInstruction, setLastInstruction] = useState('')
  const [busy, setBusy] = useState<'idle' | 'writing' | 'inserting'>('idle')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const card = cardRef.current
    if (!card) return
    const report = () => {
      const head = card.querySelector('.as-head') as HTMLElement | null
      const body = card.querySelector('.as-body') as HTMLElement | null
      window.pencraft.assist.resize(Math.ceil((head?.offsetHeight ?? 0) + (body?.scrollHeight ?? 0)) + 2 + 16)
    }
    const observer = new ResizeObserver(report)
    observer.observe(card)
    const body = card.querySelector('.as-body')
    if (body) {
      for (const child of Array.from(body.children)) observer.observe(child)
    }
    report()
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let alive = true
    void window.pencraft.assist.getState().then((s) => alive && setState(s))
    const off = window.pencraft.assist.onState((s) => alive && setState(s))
    const offOpen = window.pencraft.assist.onOpened(() => {
      setDraft('')
      setError('')
      setInstruction('')
      setOpenId(null)
      setShowAll(false)
      setBusy('idle')
    })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') window.pencraft.assist.close()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      alive = false
      off()
      offOpen()
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const issues = state?.live?.issues ?? []
  const hasText = Boolean(state?.text.trim())
  const visibleIssues = useMemo(() => (showAll ? issues : issues.slice(0, 3)), [issues, showAll])
  const firstOpen = openId && issues.some((i) => i.id === openId) ? openId : (issues[0]?.id ?? null)

  async function generate(text?: string) {
    const ask = (text ?? instruction).trim()
    if (!ask || busy !== 'idle') return
    setBusy('writing')
    setError('')
    setLastInstruction(ask)
    const res = await window.pencraft.assist.generate({ instruction: ask, useText: true })
    setBusy('idle')
    if (res.ok && res.text) {
      setDraft(res.text)
    } else {
      setError(res.error || 'The AI did not answer. Try again.')
    }
  }

  async function insert(mode: 'replace' | 'insert') {
    if (!draft || busy !== 'idle') return
    setBusy('inserting')
    setError('')
    const res = await window.pencraft.assist.insert({ text: draft, mode })
    setBusy('idle')
    if (!res.ok) setError(res.error || 'Pencraft could not insert the text.')
    else {
      setDraft('')
      setInstruction('')
    }
  }

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft)
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } catch {
      setError('Could not copy the draft.')
    }
  }

  return (
    <div className="as-root">
      <div className="as-card" role="dialog" aria-label="Pencraft" ref={cardRef}>
        <header className="as-head">
          <span className="as-logo">
            <PenMark size={15} />
          </span>
          <div className="as-title">
            <strong>Pencraft</strong>
            <span>{state?.appName ? `in ${state.appName}` : ''}</span>
          </div>
          <button type="button" className="as-icon" title="AI settings" aria-label="AI settings" onClick={() => window.pencraft.assist.openSettings()}>
            <Settings2 aria-hidden />
          </button>
          <button type="button" className="as-icon" title="Close (Esc)" aria-label="Close" onClick={() => window.pencraft.assist.close()}>
            <X aria-hidden />
          </button>
        </header>

        <div className="as-body">
          <section className="as-section">
            <div className="as-section-head">
              <h2>Review suggestions</h2>
              <span className={`as-count${issues.length ? ' on' : ''}`}>{issues.length}</span>
            </div>
            {issues.length === 0 ? (
              <p className="as-empty">
                {state?.live?.status === 'checking' ? 'Checking your text…' : hasText ? 'No suggestions right now.' : 'Start typing and suggestions show up here.'}
              </p>
            ) : (
              <div className="as-issues">
                {visibleIssues.map((issue) => (
                  <IssueRow key={issue.id} issue={issue} correctionTarget={state?.live?.correctionTarget ?? ''} open={issue.id === firstOpen} onOpen={() => setOpenId(issue.id)} />
                ))}
                {issues.length > 3 && (
                  <button type="button" className="as-more" onClick={() => setShowAll(!showAll)}>
                    {showAll ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
                    {showAll ? 'Show fewer' : `Show all ${issues.length}`}
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="as-section as-write">
            <div className="as-section-head">
              <h2>{hasText ? 'Rewrite with AI' : 'Write with AI'}</h2>
              {state?.aiReady && state.aiLabel ? <span className="as-engine">{state.aiLabel}</span> : null}
            </div>
            {!state?.aiReady ? (
              <div className="as-empty">
                AI is off. Turn on Light AI, a local model or your own key to write and rewrite here.
                <button type="button" className="as-btn" style={{ marginTop: 8 }} onClick={() => window.pencraft.assist.openSettings()}>
                  Open AI settings
                </button>
              </div>
            ) : (
              <>
                {hasText && (
                  <div className="as-chips">
                    {QUICK.map((q) => (
                      <button key={q.label} type="button" className="as-chip" disabled={busy !== 'idle'} onClick={() => void generate(q.instruction)}>
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="as-ask">
                  <textarea
                    ref={inputRef}
                    rows={2}
                    value={instruction}
                    placeholder={hasText ? 'Tell Pencraft what to change, e.g. "make it shorter"' : 'Tell Pencraft what to write, e.g. "a polite reply declining the meeting"'}
                    onMouseDown={() => window.pencraft.assist.focusInput()}
                    onFocus={() => window.pencraft.assist.focusInput()}
                    onChange={(event) => setInstruction(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault()
                        void generate()
                      }
                    }}
                  />
                  <button type="button" className="as-send" aria-label="Write" title="Write (Enter)" disabled={!instruction.trim() || busy !== 'idle'} onClick={() => void generate()}>
                    {busy === 'writing' ? <Loader2 className="spin" aria-hidden /> : <ArrowUp aria-hidden />}
                  </button>
                </div>
                {busy === 'writing' && <p className="as-status">Writing…</p>}
                {draft && (
                  <div className="as-draft">
                    <div className="as-draft-label">Preview</div>
                    <div className="as-draft-text">{draft}</div>
                    <div className="as-actions">
                      {hasText ? (
                        <>
                          <button type="button" className="as-btn primary" disabled={busy !== 'idle'} onClick={() => void insert('replace')}>
                            <Check aria-hidden /> Replace text
                          </button>
                          <button type="button" className="as-btn" disabled={busy !== 'idle'} onClick={() => void insert('insert')}>
                            Insert at cursor
                          </button>
                        </>
                      ) : (
                        <button type="button" className="as-btn primary" disabled={busy !== 'idle'} onClick={() => void insert('insert')}>
                          <Check aria-hidden /> Insert
                        </button>
                      )}
                      <button type="button" className="as-icon" title={copied ? 'Copied' : 'Copy'} aria-label="Copy draft" onClick={() => void copyDraft()}>
                        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                      </button>
                      <button type="button" className="as-icon" title="Try again" aria-label="Try again" disabled={busy !== 'idle'} onClick={() => void generate(lastInstruction)}>
                        <RotateCcw aria-hidden />
                      </button>
                    </div>
                  </div>
                )}
                {error && <p className="as-error">{error}</p>}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root') as HTMLElement).render(<Assist />)
