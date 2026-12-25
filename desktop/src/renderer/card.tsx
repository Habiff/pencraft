import { ArrowRight, BookOpen, Check, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

import type { LiveState } from '../../shared/types'
import './base.css'
import './live.css'

function FixCard() {
  const [state, setState] = useState<LiveState | null>(null)
  const [busy, setBusy] = useState<'' | 'accept' | 'sentence' | 'dictionary'>('')
  const [error, setError] = useState('')
  const cardRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef<string | null>(null)

  useEffect(() => {
    let alive = true
    const off = window.pencraft.live.onState((next) => {
      if (!alive) return
      setState(next)
      if (next.activeIssueId !== activeRef.current) {
        setError('')
        activeRef.current = next.activeIssueId
        if (next.activeIssueId) window.pencraft.live.setCardActive(next.activeIssueId)
      }
    })
    void window.pencraft.live.getState().then((initial) => {
      if (alive && initial) setState(initial)
    })
    const onEnter = () => {
      const id = activeRef.current
      if (id) window.pencraft.live.setCardActive(id)
    }
    const onLeave = () => {
      window.pencraft.live.setCardActive(null)
    }
    const node = cardRef.current
    node?.addEventListener('pointerenter', onEnter)
    node?.addEventListener('pointerleave', onLeave)
    return () => {
      alive = false
      off()
      node?.removeEventListener('pointerenter', onEnter)
      node?.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  const issue = state?.activeIssueId ? state.issues.find((item) => item.id === state.activeIssueId) : null
  if (!issue) return <div className="card-root" ref={cardRef} />

  async function accept() {
    if (!issue || busy) return
    setBusy('accept')
    setError('')
    try {
      const res = await window.pencraft.live.accept(issue.id)
      if (!res.ok) setError(res.error || 'Could not replace the text.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not replace the text.')
    } finally {
      setBusy('')
    }
  }

  const sentenceIssues = state ? state.issues.filter((item) => state.sentenceIssueIds.includes(item.id)) : []
  async function acceptSentence() {
    if (!issue || busy) return
    setBusy('sentence')
    setError('')
    try {
      const res = await window.pencraft.live.acceptSentence(issue.id)
      if (!res.ok) setError(res.error || 'Could not replace the text.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not replace the text.')
    } finally {
      setBusy('')
    }
  }

  async function dismiss() {
    if (!issue) return
    setError('')
    await window.pencraft.live.dismiss(issue.id)
  }

  async function addToDictionary() {
    if (!issue || busy) return
    setBusy('dictionary')
    setError('')
    try {
      const res = await window.pencraft.live.addToDictionary(issue.id)
      if (!res.ok) setError(res.error || 'Could not add the word.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add the word.')
    } finally {
      setBusy('')
    }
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
        {sentenceIssues.length > 1 && (
          <div className="fix-sentence">
            <strong>{sentenceIssues.length} fixes in this sentence</strong>
            <span>{sentenceIssues.map((item) => `${item.original} → ${item.replacement || 'remove'}`).join(' · ')}</span>
          </div>
        )}
        {error && <div className="fix-error">{error}</div>}
        <div className="fix-actions">
          <button type="button" className="btn btn-accent" onMouseDown={event => { event.preventDefault(); if (event.button === 0) void accept() }}
            onClick={event => { if (event.detail === 0) void accept() }} disabled={Boolean(busy)}>
            {busy === 'accept' ? <Loader2 className="spin" /> : <Check />}
            {busy === 'accept' ? 'Fixing…' : 'Accept'}
          </button>
          {sentenceIssues.length > 1 && (
            <button type="button" className="btn btn-accent" onMouseDown={event => { event.preventDefault(); if (event.button === 0) void acceptSentence() }}
              onClick={event => { if (event.detail === 0) void acceptSentence() }} disabled={Boolean(busy)}>
              {busy === 'sentence' ? <Loader2 className="spin" /> : <Check />}
              {busy === 'sentence' ? 'Fixing…' : `Fix sentence (${sentenceIssues.length})`}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onMouseDown={event => { event.preventDefault(); if (event.button === 0) void dismiss() }}
            onClick={event => { if (event.detail === 0) void dismiss() }} disabled={Boolean(busy)}>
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

createRoot(document.getElementById('root') as HTMLElement).render(<FixCard />)
