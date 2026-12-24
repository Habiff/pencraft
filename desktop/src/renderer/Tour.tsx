import { Keyboard, MousePointerClick, Sparkles, Underline, Wand2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'

interface Props {
  onClose: () => void
}

interface Slide {
  title: ReactNode
  body: string
  art: ReactNode
}

const SLIDES: Slide[] = [
  {
    title: (
      <>
        Type anywhere. <em>That is it.</em>
      </>
    ),
    body: 'Open Notepad, Word, Gmail or any app with a text box and write normally. Pencraft checks quietly while you type. No highlighting, no shortcut to remember.',
    art: <Keyboard aria-hidden />,
  },
  {
    title: (
      <>
        See what needs <em>a second look.</em>
      </>
    ),
    body: 'On Windows, red underlines mean spelling, amber means grammar and blue means clarity. The Pencraft bubble in the text box shows how many fixes are waiting. Click it to review them or ask the AI to write. Drag it anywhere.',
    art: (
      <div className="tour-demo">
        <u>Teh</u> quick brown fox <u>jump</u> over the lazy dog.
      </div>
    ),
  },
  {
    title: (
      <>
        Hover. Click. <em>Fixed in place.</em>
      </>
    ),
    body: 'Open the fix card from the bubble or an underline. Click Accept and only that word changes in your app. Ctrl+Z still works, and your clipboard is never touched.',
    art: (
      <div className="tour-demo">
        <u>Teh</u> → <span className="fix">The</span>
      </div>
    ),
  },
  {
    title: (
      <>
        Works on its own, <em>or with your AI.</em>
      </>
    ),
    body: 'Built-in checks need no internet. For deeper edits, sign in to a GitHub Copilot, Claude or ChatGPT account in your browser, download the small Light AI once, or point Pencraft at a model you already run.',
    art: <Wand2 aria-hidden />,
  },
]

export function Tour({ onClose }: Props) {
  const [index, setIndex] = useState(0)
  const slide = SLIDES[index]
  const last = index === SLIDES.length - 1

  return (
    <div className="tour-backdrop" role="dialog" aria-modal="true" aria-label="Pencraft quick tour">
      <div className="tour-card">
        <div className="tour-top">
          <span className="tour-step-label">
            {index + 1} / {SLIDES.length}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Skip
          </button>
        </div>
        <div className="tour-art">
          {index === 0 && <Sparkles aria-hidden style={{ position: 'absolute', right: 18, top: 16, width: 18, height: 18, opacity: 0.5 }} />}
          {index === 2 && <MousePointerClick aria-hidden style={{ position: 'absolute', right: 18, top: 16, width: 18, height: 18, opacity: 0.5 }} />}
          {index === 1 && <Underline aria-hidden style={{ position: 'absolute', right: 18, top: 16, width: 18, height: 18, opacity: 0.5 }} />}
          {slide.art}
        </div>
        <h2>{slide.title}</h2>
        <p>{slide.body}</p>
        <div className="tour-actions">
          <div className="tour-dots" aria-hidden>
            {SLIDES.map((_, i) => (
              <span key={i} className={`tour-dot${i === index ? ' on' : ''}`} />
            ))}
          </div>
          <span className="spacer" />
          {index > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIndex((value) => value - 1)}>
              Back
            </button>
          )}
          {last ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
              Start writing
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setIndex((value) => value + 1)}>
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
