import { useState } from 'react'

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
  const [accepted, setAccepted] = useState<IssueId[]>([])
  const [dismissed, setDismissed] = useState<IssueId[]>([])
  const [active, setActive] = useState<IssueId | null>('teh')

  const activeIssue = active && open.includes(active) ? ISSUE_BY_ID[active] : null
  const activeIndex = activeIssue ? open.indexOf(activeIssue.id) : -1
  const reviewed = open.length === 0
  const allAccepted = accepted.length === ISSUES.length
  const isClear = reviewed && allAccepted
  const fixedCount = accepted.length
  const untouched = accepted.length === 0 && dismissed.length === 0 && active === 'teh'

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
    setAccepted((current) => (current.includes(id) ? current : [...current, id]))
    setActive((current) => (current === id ? nextOpen(remaining, id) : current))
  }

  function dismiss(id: IssueId) {
    const remaining = open.filter((item) => item !== id)
    setOpen(remaining)
    setDismissed((current) => (current.includes(id) ? current : [...current, id]))
    setActive((current) => (current === id ? nextOpen(remaining, id) : current))
  }

  function cycleActive() {
    if (open.length === 0) return
    setActive((current) => nextOpen(open, current))
  }

  function reset() {
    setTokens(splitSentence(SENTENCE))
    setOpen(ALL_OPEN)
    setAccepted([])
    setDismissed([])
    setActive('teh')
  }

  const pillLabel = isClear
    ? 'All clear. Use Reset to try the demo again.'
    : reviewed
      ? `Review finished with ${accepted.length} of ${ISSUES.length} fixes accepted and ${dismissed.length} dismissed or added to dictionary. ${dismissed.length} issue${dismissed.length === 1 ? ' still remains' : 's still remain'} in the sentence. Use Reset to try again.`
      : `${open.length} ${open.length === 1 ? 'fix' : 'fixes'} waiting. Review the next one.`

  return (
    <div className="live-demo" data-demo-state={isClear ? 'clear' : reviewed ? 'reviewed' : 'open'}>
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
            aria-label={pillLabel}
          >
            {isClear ? (
              <>
                <CheckIcon className="demo-pill-check" />
                All clear
              </>
            ) : reviewed ? (
              <>
                <span className="demo-pill-count">
                  {fixedCount}/{ISSUES.length}
                </span>{' '}
                fixed
              </>
            ) : (
              <>
                <span className="demo-pill-count">{open.length}</span>{' '}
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
              <div className={`fix-card is-${activeIssue.category}`}>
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
                  {isClear ? <CheckIcon /> : <BookIcon />}
                </span>
                <div>
                  {isClear ? (
                    <>
                      <strong>Nice writing.</strong>
                      <span>
                        {fixedCount} of {ISSUES.length} fixes accepted. The sentence is clean.
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>Review finished.</strong>
                      <span>
                        {fixedCount} of {ISSUES.length} fixes accepted. {dismissed.length} dismissed or added to dictionary, so{' '}
                        {dismissed.length === 1 ? '1 issue still remains' : `${dismissed.length} issues still remain`} in the
                        sentence.
                      </span>
                    </>
                  )}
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
        <button type="button" className="demo-reset" onClick={reset} disabled={untouched}>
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
