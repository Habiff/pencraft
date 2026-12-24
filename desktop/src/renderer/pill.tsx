// The Pencraft bubble: a lime tile with the pen mark that sits in every tracked
// text field. It shows how many fixes are waiting, opens the assist card on
// click, can be dragged out of the way, and shows small controls on hover.

import { Power, Settings2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

import type { LiveState } from '../../shared/types'
import { PenMark } from './pen-mark'
import './base.css'
import './live.css'

function Bubble() {
  const [state, setState] = useState<LiveState | null>(null)
  const [hover, setHover] = useState(false)
  const hitRef = useRef<HTMLDivElement | null>(null)
  const dragging = useRef(false)
  const interactive = useRef(false)
  const leaveTimer = useRef<number | null>(null)

  useEffect(() => {
    let alive = true
    const off = window.pencraft.live.onState((next) => {
      if (alive) setState(next)
    })
    void window.pencraft.live.getState().then((initial) => {
      if (alive && initial) setState(initial)
    })
    // The window lets clicks through except over the bubble and its controls.
    const onMove = (event: MouseEvent) => {
      const hit = hitRef.current
      if (!hit || dragging.current) return
      const r = hit.getBoundingClientRect()
      const inside = event.clientX >= r.left - 2 && event.clientX <= r.right + 2 && event.clientY >= r.top - 2 && event.clientY <= r.bottom + 2
      if (inside !== interactive.current) {
        interactive.current = inside
        window.pencraft.bubble.setInteractive(inside)
      }
      if (inside) {
        if (leaveTimer.current) window.clearTimeout(leaveTimer.current)
        leaveTimer.current = null
        setHover(true)
      } else if (!leaveTimer.current) {
        leaveTimer.current = window.setTimeout(() => {
          leaveTimer.current = null
          setHover(false)
        }, 260)
      }
    }
    const onLeave = () => {
      if (dragging.current) return
      if (interactive.current) {
        interactive.current = false
        window.pencraft.bubble.setInteractive(false)
      }
      setHover(false)
    }
    window.addEventListener('mousemove', onMove)
    document.addEventListener('mouseleave', onLeave)
    return () => {
      alive = false
      off()
      window.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseleave', onLeave)
    }
  }, [])

  const count = state?.issues.length ?? 0
  const checking = Boolean(state && state.status === 'checking' && count === 0)
  const hasError = state?.status === 'error'
  const appName = (state?.processName || 'this app').replace(/\.exe$/i, '')
  const label = hasError
    ? 'Pencraft needs attention. Click to open.'
    : count > 0
      ? `${count} suggestion${count === 1 ? '' : 's'}. Click to review or ask Pencraft to write.`
      : 'Pencraft. Click to ask it to write or rewrite. Drag to move.'

  async function onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    dragging.current = true
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Capture is best effort; the main process follows the cursor anyway.
    }
    await window.pencraft.bubble.dragStart()
  }

  async function onPointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    if (!dragging.current) return
    dragging.current = false
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // ignore
    }
    const { moved } = await window.pencraft.bubble.dragEnd()
    if (!moved) window.pencraft.bubble.open()
  }

  return (
    <div className="bubble-root">
      <div className={`bubble-hit${hover ? ' hover' : ''}`} ref={hitRef}>
        <div className="bubble-controls" aria-hidden={!hover}>
          <button
            type="button"
            className="bubble-ctl"
            title={`Turn off in ${appName}`}
            aria-label={`Turn off Pencraft in ${appName}`}
            onClick={() => window.pencraft.bubble.pauseApp()}
          >
            <Power aria-hidden />
          </button>
          <button type="button" className="bubble-ctl" title="Options" aria-label="Pencraft options" onClick={() => window.pencraft.bubble.menu()}>
            <Settings2 aria-hidden />
          </button>
        </div>
        <button
          type="button"
          className={`bubble-tile${checking ? ' checking' : ''}${hasError ? ' error' : ''}`}
          title={label}
          aria-label={label}
          tabIndex={-1}
          // Keep DOM focus out of the bubble so the app below keeps its focus.
          onMouseDown={(event) => event.preventDefault()}
          onPointerDown={(event) => void onPointerDown(event)}
          onPointerUp={(event) => void onPointerUp(event)}
          onContextMenu={(event) => {
            event.preventDefault()
            window.pencraft.bubble.menu()
          }}
        >
          <PenMark />
          {count > 0 && <span className="bubble-count">{count > 99 ? '99+' : count}</span>}
          {hasError && count === 0 && <span className="bubble-dot" aria-hidden />}
        </button>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root') as HTMLElement).render(<Bubble />)
