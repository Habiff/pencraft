import { useState, type CSSProperties } from 'react'

import { CheckIcon, LockIcon } from './Icons'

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

const ISSUES: DemoIssue[] = [
  {
    id: 'teh',
    word: 'Teh',
    category: 'spelling',
    label: 'Spelling',
    replacement: 'The',
    note: 'Possible spelling mistake.',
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

export function HeroPreview() {
  const [tokens, setTokens] = useState<string[]>(() => splitSentence(SENTENCE))
  const [open, setOpen] = useState<IssueId[]>(ALL_OPEN)
  const [active, setActive] = useState<IssueId | null>('teh')

  const activeIssue = active && open.includes(active) ? ISSUE_BY_ID[active] : null
  const activeIndex = activeIssue ? open.indexOf(activeIssue.id) : -1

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
    if (active === id) setActive(nextOpen(remaining, id))
  }

  function dismiss(id: IssueId) {
    const remaining = open.filter((item) => item !== id)
    setOpen(remaining)
    if (active === id) setActive(nextOpen(remaining, id))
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

  const fixedCount = ISSUES.length - open.length

  return (
    <div>
      <div className="demo-shell">
        <div className="demo-window">
          <div className="demo-bar">
            <span className="demo-dot" aria-hidden />
            <span className="demo-dot" aria-hidden />
            <span className="demo-dot" aria-hidden />
            <span className="demo-title">Launch plan.docx</span>
            <span className="demo-tray">
              <span className="demo-tray-dot" aria-hidden />
              Pencraft live
            </span>
          </div>

          <div className="demo-body">
            <button
              type="button"
              className={`demo-pill${open.length === 0 ? ' is-clear' : ''}`}
              onClick={cycleActive}
              aria-label={
                open.length === 0
                  ? 'All clear. Reset the demo.'
                  : `${open.length} ${open.length === 1 ? 'fix' : 'fixes'} waiting. Review the next one.`
              }
            >
              {open.length === 0 ? (
                <>
                  <CheckIcon className="size-3.5 text-accent" />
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
                  style={{ '--dot': `var(--color-${activeIssue.category})` } as CSSProperties}
                >
                  <div className="fix-head">
                    <span className="fix-dot" aria-hidden />
                    {activeIssue.label}
                    <span className="fix-count">
                      {activeIndex + 1} of {open.length}
                    </span>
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
                      Accept
                    </button>
                    <button type="button" className="fix-btn neutral" onClick={() => dismiss(activeIssue.id)}>
                      Dismiss
                    </button>
                    {activeIssue.canDictionary ? (
                      <button type="button" className="fix-btn quiet" onClick={() => dismiss(activeIssue.id)}>
                        Add to dictionary
                      </button>
                    ) : null}
                  </div>
                  <div className="fix-foot">
                    <LockIcon className="size-3" />
                    No focus change · Ctrl+Z still works
                  </div>
                </div>
              ) : (
                <div className="demo-clear">
                  <span className="demo-clear-mark" aria-hidden>
                    <CheckIcon className="size-3.5" />
                  </span>
                  <span>All clear: {fixedCount} of {ISSUES.length} fixes accepted. Nice writing.</span>
                  <button type="button" className="fix-btn neutral demo-clear-btn" onClick={reset}>
                    Reset demo
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="demo-facts" aria-label="What the preview shows">
        <span className="demo-fact">
          <CheckIcon />
          Clipboard untouched
        </span>
        <span className="demo-fact">
          <CheckIcon />
          Card never steals focus
        </span>
        <span className="demo-fact">
          <CheckIcon />
          Ctrl+Z still works
        </span>
        <span className="demo-fact">
          <CheckIcon />
          One click, one fix
        </span>
      </div>
    </div>
  )
}
