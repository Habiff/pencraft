import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

import type { LiveIssue, LiveState } from '../../shared/types'
import './base.css'
import './live.css'

function hitIssue(issues: LiveIssue[], x: number, y: number): string | null {
  let best: { id: string; distance: number } | null = null
  for (const issue of issues) {
    for (const rect of issue.rects) {
      // Hovering the word or its underline opens the card.
      const withinX = x >= rect.x - 3 && x <= rect.x + rect.width + 3
      const withinY = y >= rect.y - 2 && y <= rect.y + rect.height + 9
      if (!withinX || !withinY) continue
      const distance = Math.abs(y - (rect.y + rect.height))
      if (!best || distance < best.distance) best = { id: issue.id, distance }
    }
  }
  return best?.id ?? null
}

function UnderlineLayer() {
  const [state, setState] = useState<LiveState | null>(null)
  const stateRef = useRef<LiveState | null>(null)
  const hoveredRef = useRef<string | null>(null)
  const pointerRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    let alive = true
    const off = window.pencraft.live.onState((next) => {
      if (!alive) return
      stateRef.current = next
      setState(next)
      // If the issue under the cursor disappeared, tell the main process.
      if (hoveredRef.current && !next.issues.some((issue) => issue.id === hoveredRef.current)) {
        hoveredRef.current = null
        window.pencraft.live.hover(null)
      }
      // A rebuilt issue list or a refreshed underline can change the hit target
      // under a stationary pointer; resend hover so the card still opens.
      const pointer = pointerRef.current
      if (pointer && next.showInlineUnderlines) {
        const hit = hitIssue(next.issues, pointer.x, pointer.y)
        if (hit && hit !== hoveredRef.current) {
          hoveredRef.current = hit
          window.pencraft.live.hover(hit)
        }
      }
    })
    void window.pencraft.live.getState().then((initial) => {
      if (alive && initial) {
        stateRef.current = initial
        setState(initial)
      }
    })
    return () => {
      alive = false
      off()
    }
  }, [])

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY }
      const current = stateRef.current
      if (!current || !current.showInlineUnderlines) return
      const next = hitIssue(current.issues, event.clientX, event.clientY)
      if (next === hoveredRef.current) return
      hoveredRef.current = next
      window.pencraft.live.hover(next)
    }
    const onLeave = () => {
      pointerRef.current = null
      if (hoveredRef.current === null) return
      hoveredRef.current = null
      window.pencraft.live.hover(null)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('mouseleave', onLeave)
    window.addEventListener('blur', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [])

  if (!state || !state.active || !state.showInlineUnderlines) return <div className="underlay" />

  return (
    <div className="underlay">
      {state.issues.map((issue) =>
        issue.rects.map((rect, index) => (
          <span
            key={`${issue.id}-${index}`}
            className={`uline ${issue.category}${state.activeIssueId === issue.id ? ' active' : state.sentenceIssueIds.includes(issue.id) ? ' sentence' : ''}`}
            style={{
              left: `${rect.x}px`,
              top: `${rect.y + rect.height + 1}px`,
              width: `${Math.max(4, rect.width)}px`,
            }}
          />
        )),
      )}
    </div>
  )
}

createRoot(document.getElementById('root') as HTMLElement).render(<UnderlineLayer />)
