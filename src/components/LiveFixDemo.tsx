import { useState, type CSSProperties } from 'react'

import { BookIcon, CheckIcon, LockIcon } from './Icons'

type IssueId = 'teh' | 'jump'
type IssueCategory = 'spelling' | 'grammar'

interface DemoIssue {
  id: IssueId
  word: string
  category: IssueCategory
  label: string
  replacement: string
  note: string
  canDictionary: boolean
}

/**
 * Real output from Pencraft's built-in checker (Harper) for this sentence:
 * Spelling: Teh -> The ("Did you mean the definite article?")
 * Grammar: jump -> jumps ("Use “jumps” with a singular subject.")
 */
const ISSUES: DemoIssue[] = [
  {
    id: 'teh',
    word: 'Teh',
    category: 'spelling',
    label: 'Spelling',
    replacement: 'The',
    note: 'Did you mean the definite article?',
    canDictionary: true,
  },
  {
    id: 'jump',
    word: 'jump',
    category: 'grammar',
    label: 'Grammar',
    replacement: 'jumps',
    note: 'Use “jumps” with a singular subject.',
    canDictionary: false,
  },
]

const ISSUE_BY_ID: Record<IssueId, DemoIssue> = {
  teh: ISSUES[0],
  jump: ISSUES[1],
}

const SENTENCE = 'Teh quick brown fox jump over the lazy dog.'
const ALL_OPEN: IssueId[] = ['teh', 'jump']

function splitSentence(text: string): string[] {
  return text.split(/(\s+)/)
}

export function LiveFixDemo() {
  const [tokens, setTokens] = useState<string[]>(() => splitSentence(SENTENCE))
  const [open, setOpen] = useState<IssueId[]>(ALL_OPEN)
  const [active, setActive] = useState<IssueId | null>('teh')

  const activeIssue = active && open.includes(active) ? ISSUE_BY_ID[active] : null
  const activeIndex = activeIssue ? open.indexOf(activeIssue.id) : -1
  const isClear = open.length === 0
  const fixedCount = ISSUES.length - open.length

  function nextOpen(remaining: IssueId[], after: IssueId | null): IssueId | null {
    if (remaining.length === 0) return null
    const start = after ? ISSUES.findIndex((item) => item.id === after) : -1
    for (let step = 1; step <= ISSUES.length; step += 1) {
      const candidate = ISSUES[(start + step + ISSUES.length) % ISSUES.length].id
      if (remaining.includes(candidate)) return candidate
    }
    return remaining[0]
  }

  function accept(id: IssueId) {
    const issue = ISSUE_BY_ID[id]
    setTokens((current) => current.map((token) => (token === issue.word ? issue.replacement : token)))
    const remaining = open.filter((item) => item !== id)
    setOpen(remaining)
    setActive((current) => (current === id ? nextOpen(remaining, id) : current))
  }

  function dismiss(id: IssueId) {
    const remaining = open.filter((item) => item !== id)
    setOpen(remaining)
    setActive((current) => (current === id ? nextOpen(remaining, id) : current))
  }

  function cycleActive() {
    if (open.length === 0) return
    setActive((current) => nextOpen(open, current))
  }

  function reset() {
    setTokens(splitSentence(SENTENCE))
    setOpen(ALL_OPEN)
    setActive('teh')
  }

  return (
    <div className="live-demo">
      <div className="demo-window">
        <div className="demo-bar" aria-hidden>
          <span className="demo-np">N</span>
          <span className="demo-title">Untitled - Notepad</span>
          <span className="demo-win-ctrl">
            <i />
            <i />
            <i />
          </span>
        </div>

        <div className="demo-body">
          <button
            type="button"
            className={`demo-pill${isClear ? ' is-clear' : ''}`}
            onClick={cycleActive}
            aria-label={
              isClear
                ? 'All clear. Use Reset to try the demo again.'
                : `${open.length} ${open.length === 1 ? 'fix' : 'fixes'} waiting. Review the next one.`
            }
          >
            {isClear ? (
              <>
                <CheckIcon className="demo-pill-check" />
                All clear
              </>
            ) : (
              <>
                <span className="demo-pill-count">{open.length}</span>
                {open.length === 1 ? 'fix' : 'fixes'}
              </>
            )}
          </button>

          <p className="demo-text">
            {tokens.map((token, index) => {
              const issue = open.map((id) => ISSUE_BY_ID[id]).find((item) => item.word === token)
              if (!issue) {
                return <span key={`${index}-${token}`}>{token}</span>
              }
              const isActive = active === issue.id
              return (
                <button
                  key={`${index}-${issue.id}`}
                  type="button"
                  className={`demo-word${isActive ? ' is-active' : ''}`}
                  data-issue={issue.category}
                  onClick={() => setActive(issue.id)}
                  aria-pressed={isActive}
                  aria-label={`${issue.label} issue: ${issue.word}. Suggested fix: ${issue.replacement}.`}
                >
                  {token}
                </button>
              )
            })}
          </p>

          <div className="demo-slot" aria-live="polite">
            {activeIssue ? (
              <div
                className="fix-card"
                style={{ '--cat': `var(--color-${activeIssue.category})` } as CSSProperties}
              >
                <div className="fix-head">
                  <span className={`cat-chip cat-${activeIssue.category}`}>{activeIssue.label}</span>
                  <span className="fix-src">Built-in</span>
                </div>
                <div className="fix-change">
                  <span className="fix-old">{activeIssue.word}</span>
                  <span className="fix-arrow" aria-hidden>
                    →
                  </span>
                  <span className="fix-new">{activeIssue.replacement}</span>
                </div>
                <p className="fix-note">{activeIssue.note}</p>
                <div className="fix-actions">
                  <button type="button" className="fix-btn accept" onClick={() => accept(activeIssue.id)}>
                    <CheckIcon />
                    Accept
                  </button>
                  <button type="button" className="fix-btn ghost" onClick={() => dismiss(activeIssue.id)}>
                    Dismiss
                  </button>
                  {activeIssue.canDictionary ? (
                    <button type="button" className="fix-btn ghost" onClick={() => dismiss(activeIssue.id)}>
                      <BookIcon />
                      Add to dictionary
                    </button>
                  ) : null}
                </div>
                <div className="fix-foot">
                  <LockIcon />
                  No focus change · Ctrl+Z still works
                </div>
                <span className="sr-only">
                  Fix {activeIndex + 1} of {open.length}.
                </span>
              </div>
            ) : (
              <div className="demo-clear">
                <span className="demo-clear-mark" aria-hidden>
                  <CheckIcon />
                </span>
                <div>
                  <strong>Nice writing.</strong>
                  <span>
                    {fixedCount} of {ISSUES.length} fixes accepted. The sentence is clean.
                  </span>
                </div>
                <button type="button" className="fix-btn ghost" onClick={reset}>
                  Reset demo
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="demo-status" aria-hidden>
          <span>Ln 1, Col {isClear ? 43 : 44}</span>
          <span>English (US)</span>
        </div>
      </div>

      <div className="demo-meta">
        <span className="demo-badge">
          <span className="demo-dot" aria-hidden />
          Interactive demo · sample sentence
        </span>
        <span className="demo-engine">Real Pencraft output (Harper)</span>
        <button type="button" className="demo-reset" onClick={reset} disabled={isClear || (fixedCount === 0 && active === 'teh')}>
          Reset
        </button>
      </div>

      <ul className="demo-facts" aria-label="What the demo shows">
        <li>
          <CheckIcon />
          Clipboard untouched
        </li>
        <li>
          <CheckIcon />
          Card never steals focus
        </li>
        <li>
          <CheckIcon />
          Ctrl+Z still works
        </li>
        <li>
          <CheckIcon />
          One click, one fix
        </li>
      </ul>
    </div>
  )
}
