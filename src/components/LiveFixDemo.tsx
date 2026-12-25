import { useState } from 'react'

import { BookIcon, CheckIcon, LockIcon } from './Icons'

type IssueId = 'teh' | 'jump'
type IssueCategory = 'spelling' | 'grammar'
type Disposition = 'pending' | 'accepted' | 'dismissed' | 'dictionary'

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

function splitSentence(text: string): string[] {
  return text.split(/(\s+)/)
}

function initialDispositions(): Record<IssueId, Disposition> {
  return { teh: 'pending', jump: 'pending' }
}

export function LiveFixDemo() {
  const [tokens, setTokens] = useState<string[]>(() => splitSentence(SENTENCE))
  const [dispositions, setDispositions] = useState<Record<IssueId, Disposition>>(initialDispositions)
  const [active, setActive] = useState<IssueId | null>('teh')

  const pending = ISSUES.filter((issue) => dispositions[issue.id] === 'pending').map((issue) => issue.id)
  const acceptedCount = ISSUES.filter((issue) => dispositions[issue.id] === 'accepted').length
  const dismissedCount = ISSUES.filter((issue) => dispositions[issue.id] === 'dismissed').length
  const dictionaryCount = ISSUES.filter((issue) => dispositions[issue.id] === 'dictionary').length
  const pendingCount = pending.length
  const isReviewed = pendingCount === 0
  const isClean = isReviewed && acceptedCount === ISSUES.length

  const activeIssue = active && pending.includes(active) ? ISSUE_BY_ID[active] : null
  const activeIndex = activeIssue ? pending.indexOf(activeIssue.id) : -1

  function nextOpen(remaining: IssueId[], after: IssueId | null): IssueId | null {
    if (remaining.length === 0) return null
    const start = after ? ISSUES.findIndex((item) => item.id === after) : -1
    for (let step = 1; step <= ISSUES.length; step += 1) {
      const candidate = ISSUES[(start + step + ISSUES.length) % ISSUES.length].id
      if (remaining.includes(candidate)) return candidate
    }
    return remaining[0]
  }

  function mark(id: IssueId, outcome: Exclude<Disposition, 'pending'>) {
    const remaining = pending.filter((item) => item !== id)
    setDispositions((current) => ({ ...current, [id]: outcome }))
    setActive((current) => (current === id ? nextOpen(remaining, id) : current))
  }

  function accept(id: IssueId) {
    const issue = ISSUE_BY_ID[id]
    setTokens((current) => current.map((token) => (token === issue.word ? issue.replacement : token)))
    mark(id, 'accepted')
  }

  function dismiss(id: IssueId) {
    mark(id, 'dismissed')
  }

  function addToDictionary(id: IssueId) {
    mark(id, 'dictionary')
  }

  function cycleActive() {
    if (pendingCount === 0) return
    setActive((current) => nextOpen(pending, current))
  }

  function reset() {
    setTokens(splitSentence(SENTENCE))
    setDispositions(initialDispositions())
    setActive('teh')
  }

  const notAccepted = ISSUES.length - acceptedCount
  const pillState = isClean ? 'clear' : isReviewed ? 'reviewed' : 'pending'
  const pillLabel = isClean
    ? 'All clear. Use Reset to try the demo again.'
    : isReviewed
      ? `All suggestions reviewed. ${acceptedCount} accepted, ${dismissedCount} dismissed, ${dictionaryCount} added to dictionary. Use Reset to try the demo again.`
      : `${pendingCount} ${pendingCount === 1 ? 'fix' : 'fixes'} waiting. Review the next one.`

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
            className={`demo-pill${isClean ? ' is-clear' : ''}`}
            data-state={pillState}
            onClick={cycleActive}
            aria-label={pillLabel}
          >
            {isClean ? (
              <>
                <CheckIcon className="demo-pill-check" />
                All clear
              </>
            ) : isReviewed ? (
              <>Reviewed</>
            ) : (
              <>
                <span className="demo-pill-count">{pendingCount}</span>{' '}
                {pendingCount === 1 ? 'fix' : 'fixes'}
              </>
            )}
          </button>

          <p className="demo-text">
            {tokens.map((token, index) => {
              const issue = pending.map((id) => ISSUE_BY_ID[id]).find((item) => item.word === token)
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
                  data-disposition={dispositions[issue.id]}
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
                    <button type="button" className="fix-btn ghost" onClick={() => addToDictionary(activeIssue.id)}>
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
                  Fix {activeIndex + 1} of {pendingCount}.
                </span>
              </div>
            ) : (
              <div className="demo-clear" data-testid="demo-summary">
                <span className="demo-clear-mark" aria-hidden>
                  <CheckIcon />
                </span>
                <div>
                  <strong>{isClean ? 'Nice writing.' : 'Review complete.'}</strong>
                  <span>
                    {isClean
                      ? `${acceptedCount} of ${ISSUES.length} fixes accepted. The sentence is clean.`
                      : `${acceptedCount} accepted · ${dismissedCount} dismissed · ${dictionaryCount} added to dictionary. ${notAccepted} ${notAccepted === 1 ? 'suggestion was' : 'suggestions were'} not accepted; the text was not changed for ${notAccepted === 1 ? 'it' : 'them'}.`}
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
          <span>Ln 1, Col {isClean ? 43 : 44}</span>
          <span>English (US)</span>
        </div>
      </div>

      <div className="demo-meta">
        <span className="demo-badge">
          <span className="demo-dot" aria-hidden />
          Interactive demo · sample sentence
        </span>
        <span className="demo-engine">Real Pencraft output (Harper)</span>
        <button
          type="button"
          className="demo-reset"
          onClick={reset}
          disabled={pendingCount === ISSUES.length && active === 'teh' && acceptedCount === 0 && dismissedCount === 0 && dictionaryCount === 0}
        >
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
