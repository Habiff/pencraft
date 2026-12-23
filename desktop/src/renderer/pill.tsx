import { Check, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'

import type { LiveState } from '../../shared/types'
import './base.css'
import './live.css'

function dominantClass(state: LiveState): string {
  if (state.issues.some((issue) => issue.category === 'Spelling')) return 'has-issues'
  if (state.issues.some((issue) => issue.category === 'Grammar')) return 'grammar-only'
  if (state.issues.length > 0) return 'clarity-only'
  return 'clean'
}

function StatusPill() {
  const [state, setState] = useState<LiveState | null>(null)

  useEffect(() => {
    let alive = true
    const off = window.pencraft.live.onState((next) => {
      if (alive) setState(next)
    })
    void window.pencraft.live.getState().then((initial) => {
      if (alive && initial) setState(initial)
    })
    return () => {
      alive = false
      off()
    }
  }, [])

  const count = state?.issues.length ?? 0
  const checking = Boolean(state && (state.status === 'checking' || (count === 0 && state.aiPending)))
  const hasError = state?.status === 'error'
  const cls = hasError ? 'error' : checking ? 'checking' : state ? dominantClass(state) : 'checking'
  const label = hasError
    ? 'Live check needs attention. Open the review panel.'
    : checking
      ? 'Checking your text. Open the review panel.'
      : count > 0
        ? `${count} fix${count === 1 ? '' : 'es'} ready. Open the review panel.`
        : 'No fixes needed. Open the review panel.'

  return (
    <div className="pill-root">
      <button
        type="button"
        className={`pill-btn ${cls}`}
        title={label}
        aria-label={label}
        onClick={() => window.pencraft.live.openPanel()}
      >
        {hasError ? (
          <TriangleAlert aria-hidden />
        ) : checking ? (
          <span className="pill-spinner" aria-hidden />
        ) : count > 0 ? (
          <span className="pill-count">{count > 99 ? '99+' : count}</span>
        ) : (
          <Check aria-hidden strokeWidth={3} />
        )}
      </button>
    </div>
  )
}

createRoot(document.getElementById('root') as HTMLElement).render(<StatusPill />)
