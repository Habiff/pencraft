import { ArrowRight, BookOpen, Check, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

import type { LiveState } from '../../shared/types'
import './base.css'
import './live.css'

const CARD_INSTANCE = Math.random().toString(36).slice(2, 8)
let actionSeq = 0
const nextCid = (kind: string) => `${kind}${CARD_INSTANCE}-${++actionSeq}`
const trace = (cid: string, event: string, data?: Record<string, unknown>) => {
  try {
    window.pencraft.live.trace(cid, 'card', event, data)
  } catch {
    // Tracing must never break the card.
  }
}

function FixCard() {
  const [state, setState] = useState<LiveState | null>(null)
  const [busy, setBusy] = useState<'' | 'accept' | 'sentence' | 'dictionary' | 'dismiss'>('')
  const [error, setError] = useState('')
  const cardRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef<string | null>(null)
  const busyRef = useRef('')
  const actionCidRef = useRef('')
  const stateRef = useRef<LiveState | null>(null)
  const errorKeyRef = useRef('')
  busyRef.current = busy
  stateRef.current = state

  useEffect(() => {
    let alive = true
    trace('-', 'mount', { instance: CARD_INSTANCE })
    const off = window.pencraft.live.onState((next) => {
      if (!alive) return
      trace('-', 'state', { instance: CARD_INSTANCE, active: next.active, activeIssueId: next.activeIssueId, issues: next.issues.length, sentence: next.sentenceIssueIds.length, sameIssue: next.activeIssueId === activeRef.current })
      setState(next)
      const activeIssue = next.activeIssueId ? next.issues.find((item) => item.id === next.activeIssueId) : null
      // Keep an error visible while the same suggestion is pinned after a failed
      // action; clear it only when the card shows a different suggestion.
      if (errorKeyRef.current) {
        const issueKey = activeIssue ? `${activeIssue.original}|${activeIssue.start}|${activeIssue.end}|${activeIssue.replacement}` : ''
        if (issueKey !== errorKeyRef.current) {
          errorKeyRef.current = ''
          setError('')
        }
      }
      if (next.activeIssueId !== activeRef.current) {
        activeRef.current = next.activeIssueId
        if (next.activeIssueId) window.pencraft.live.setCardActive(next.activeIssueId)
      }
    })
    void window.pencraft.live.getState().then((initial) => {
      if (alive && initial) setState(initial)
    })
    const onEnter = () => {
      const id = activeRef.current
      trace('-', 'enter', { id, instance: CARD_INSTANCE })
      if (id) window.pencraft.live.setCardActive(id)
    }
    const onLeave = () => {
      trace('-', 'leave', { id: activeRef.current, instance: CARD_INSTANCE })
      window.pencraft.live.setCardActive(null)
    }
    const node = cardRef.current
    node?.addEventListener('pointerenter', onEnter)
    node?.addEventListener('pointerleave', onLeave)
    const domTypes = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu', 'dragstart', 'lostpointercapture', 'gotpointercapture']
    const domTrace = (event: Event) => {
      const e = event as MouseEvent
      const target = e.target as HTMLElement | null
      const button = target && typeof target.closest === 'function' ? (target.closest('button') as HTMLButtonElement | null) : null
      if (event.type === 'pointerdown' && e.button === 0) actionCidRef.current = nextCid('c')
      trace(actionCidRef.current || '-', `dom:${event.type}`, {
        instance: CARD_INSTANCE,
        target: target ? `${target.tagName.toLowerCase()}.${String(target.className || '').slice(0, 24)}` : '',
        button: e.button,
        buttons: e.buttons,
        detail: e.detail,
        trusted: e.isTrusted,
        x: e.clientX,
        y: e.clientY,
        btnDisabled: button ? button.disabled : null,
        btnText: button ? (button.textContent || '').slice(0, 18) : null,
        busy: busyRef.current,
      })
    }
    for (const type of domTypes) node?.addEventListener(type, domTrace, true)
    const winTrace = (event: Event) => {
      const e = event as MouseEvent
      trace(actionCidRef.current || '-', `win:${event.type}`, {
        instance: CARD_INSTANCE,
        target: e.target === document ? 'document' : e.target === window ? 'window' : (e.target as HTMLElement | null)?.tagName,
        button: e.button,
        detail: e.detail,
        trusted: e.isTrusted,
        x: e.clientX,
        y: e.clientY,
      })
    }
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) window.addEventListener(type, winTrace, true)
    const visibility = () => trace('-', 'visibility', { instance: CARD_INSTANCE, state: document.visibilityState, hasFocus: document.hasFocus() })
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('focus', visibility)
    window.addEventListener('blur', visibility)
    return () => {
      alive = false
      trace('-', 'unmount', { instance: CARD_INSTANCE })
      off()
      node?.removeEventListener('pointerenter', onEnter)
      node?.removeEventListener('pointerleave', onLeave)
      for (const type of domTypes) node?.removeEventListener(type, domTrace, true)
      for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) window.removeEventListener(type, winTrace, true)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('focus', visibility)
      window.removeEventListener('blur', visibility)
    }
  }, [])

  const issue = state?.activeIssueId ? state.issues.find((item) => item.id === state.activeIssueId) : null
  if (!issue) return <div className="card-root" ref={cardRef} />

  async function run(kind: 'accept' | 'sentence' | 'dictionary', cid: string) {
    if (!issue) return
    if (busyRef.current) {
      trace(cid, `action:${kind}:skip-busy`, { busy: busyRef.current })
      return
    }
    trace(cid, `action:${kind}:start`, { issueId: issue.id, activeIssueId: stateRef.current?.activeIssueId, instance: CARD_INSTANCE })
    busyRef.current = kind
    setBusy(kind)
    setError('')
    errorKeyRef.current = ''
    const issueKey = `${issue.original}|${issue.start}|${issue.end}|${issue.replacement}`
    const expected = { start: issue.start, end: issue.end, original: issue.original, replacement: issue.replacement, correctionTarget: stateRef.current?.correctionTarget ?? '' }
    const started = Date.now()
    try {
      if (kind === 'dictionary') {
        const res = await window.pencraft.live.addToDictionary(issue.id)
        trace(cid, 'action:dictionary:result', { ok: res.ok, error: res.error, ms: Date.now() - started })
        if (!res.ok) {
          errorKeyRef.current = issueKey
          setError(res.error || 'Could not add the word.')
        }
      } else {
        const res: { ok: boolean; error?: string; count?: number; text?: string } = kind === 'accept'
          ? await window.pencraft.live.accept(issue.id, cid, expected)
          : await window.pencraft.live.acceptSentence(issue.id, cid, expected)
        trace(cid, `action:${kind}:result`, { ok: res.ok, error: res.error, count: res.count, ms: Date.now() - started })
        if (!res.ok) {
          errorKeyRef.current = issueKey
          setError(res.error || 'Could not replace the text.')
        }
      }
    } catch (caught) {
      trace(cid, `action:${kind}:throw`, { error: caught instanceof Error ? caught.message : String(caught), ms: Date.now() - started })
      errorKeyRef.current = issueKey
      setError(caught instanceof Error ? caught.message : kind === 'dictionary' ? 'Could not add the word.' : 'Could not replace the text.')
    } finally {
      trace(cid, `action:${kind}:finally`, { ms: Date.now() - started })
      busyRef.current = ''
      setBusy('')
    }
  }

  const clickCid = () => {
    const cid = actionCidRef.current
    if (cid) return cid
    actionCidRef.current = nextCid('k')
    return actionCidRef.current
  }

  async function accept() {
    await run('accept', clickCid())
  }

  async function acceptSentence() {
    await run('sentence', clickCid())
  }

  async function dismiss() {
    if (!issue) return
    const cid = clickCid()
    if (busyRef.current) {
      trace(cid, 'action:dismiss:skip-busy', { busy: busyRef.current })
      return
    }
    busyRef.current = 'dismiss'
    setBusy('dismiss')
    trace(cid, 'action:dismiss:start', { issueId: issue.id })
    setError('')
    try {
      await window.pencraft.live.dismiss(issue.id)
      trace(cid, 'action:dismiss:done', {})
    } catch (caught) {
      trace(cid, 'action:dismiss:throw', { error: caught instanceof Error ? caught.message : String(caught) })
      setError('Could not close the suggestion.')
    } finally {
      busyRef.current = ''
      setBusy('')
    }
  }

  async function addToDictionary() {
    await run('dictionary', clickCid())
  }

  return (
    <div className="card-root" ref={cardRef}>
      <div className="fix-card" role="dialog" aria-label={`Suggestion: ${issue.original} to ${issue.replacement || 'remove'}`}>
        <div className="fix-top">
          <span className={`cat-chip ${issue.category.toLowerCase()}`}>{issue.category}</span>
          <span className="spacer" />
          <span className={`fix-src${issue.source === 'ai' ? ' ai' : ''}`}>{issue.source === 'ai' ? 'AI' : 'Built-in'}</span>
        </div>
        <div className="fix-change">
          <span className="old">{issue.original}</span>
          <ArrowRight className="arrow" aria-hidden />
          {issue.replacement ? <span className="new">{issue.replacement}</span> : <span className="new empty">remove</span>}
        </div>
        <div className="fix-note">{issue.note}</div>
        {sentenceIssuesCount(state) > 1 && (
          <div className="fix-sentence">
            <strong>{sentenceIssuesCount(state)} fixes in this sentence</strong>
            <span>{sentenceIssues(state).map((item) => `${item.original} → ${item.replacement || 'remove'}`).join(' · ')}</span>
          </div>
        )}
        {error && <div className="fix-error">{error}</div>}
        <div className="fix-actions">
          <button type="button" className="btn btn-accent" onClick={() => { void accept() }} disabled={Boolean(busy)}>
            {busy === 'accept' ? <Loader2 className="spin" /> : <Check />}
            {busy === 'accept' ? 'Fixing…' : 'Accept'}
          </button>
          {sentenceIssuesCount(state) > 1 && (
            <button type="button" className="btn btn-accent" onClick={() => { void acceptSentence() }} disabled={Boolean(busy)}>
              {busy === 'sentence' ? <Loader2 className="spin" /> : <Check />}
              {busy === 'sentence' ? 'Fixing…' : `Fix sentence (${sentenceIssuesCount(state)})`}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => { void dismiss() }} disabled={Boolean(busy)}>
            Dismiss
          </button>
          {issue.category === 'Spelling' && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void addToDictionary()}
              disabled={Boolean(busy)}
              title="Never flag this word again"
            >
              {busy === 'dictionary' ? <Loader2 className="spin" /> : <BookOpen />}
              Add to dictionary
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function sentenceIssues(state: LiveState | null) {
  return state ? state.issues.filter((item) => state.sentenceIssueIds.includes(item.id)) : []
}
function sentenceIssuesCount(state: LiveState | null) {
  return sentenceIssues(state).length
}

createRoot(document.getElementById('root') as HTMLElement).render(<FixCard />)
