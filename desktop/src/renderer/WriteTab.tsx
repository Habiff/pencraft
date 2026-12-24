import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Languages,
  Loader2,
  RotateCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'

import type { CheckRunResult } from '../../shared/api'
import type { AppState, Issue, OriginalityResult, WritingAnalysis } from '../../shared/types'
import {
  WRITING_ACTIONS,
  WRITING_ACTION_MAP,
  WRITING_GROUPS,
  makeWritingId,
  type WritingActionKey,
} from '../../shared/writing'
import { AiStylePanel, AnalysisPanel, ToneChip } from './Analysis'
import { applyChecked } from './ui'
import type { TabKey } from './ui'

interface Props {
  state: AppState
  notify: (message: string, tone?: 'ok' | 'error') => void
  onNavigate: (tab: TabKey) => void
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

interface RunOutput {
  source: string
  action: WritingActionKey
  label: string
  text: string
  truncated: boolean
  durationMs: number
}

const DRAFT_KEY = 'pencraft.write.draft.v1'
const CONTEXT_KEY = 'pencraft.write.context.v1'
const MAX_DRAFT = 100_000

function loadDraft(): string {
  try {
    return localStorage.getItem(DRAFT_KEY) ?? ''
  } catch {
    return ''
  }
}

function loadContext(): 'document' | 'message' {
  try {
    return localStorage.getItem(CONTEXT_KEY) === 'message' ? 'message' : 'document'
  } catch {
    return 'document'
  }
}

function fixCounts(issues: Issue[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const issue of issues) counts.set(issue.category, (counts.get(issue.category) ?? 0) + 1)
  return counts
}

export function WriteTab({ state, notify, onNavigate }: Props) {
  const [text, setText] = useState(loadDraft)
  const [context, setContext] = useState<'document' | 'message'>(loadContext)
  const [result, setResult] = useState<CheckRunResult | null>(null)
  const [checkedText, setCheckedText] = useState('')
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState('')
  const [applied, setApplied] = useState(0)
  const [group, setGroup] = useState<(typeof WRITING_GROUPS)[number]>('Rewrite')
  const [action, setAction] = useState<WritingActionKey>('improve')
  const [instruction, setInstruction] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')
  const [cloudCredits, setCloudCredits] = useState<number | null>(null)
  const usingCloud = state.cloudAvailable && state.customModel?.model === 'pencraft-cloud' && state.customModel.hasApiKey
  useEffect(() => {
    if (!usingCloud) { setCloudCredits(null); return }
    let alive = true
    void window.pencraft.cloud('balance')
      .then((r) => { if (alive && r.account) setCloudCredits(r.account.credits) })
      .catch(() => { if (alive) setCloudCredits(null) })
    return () => { alive = false }
  }, [usingCloud, aiBusy])
  const [output, setOutput] = useState<RunOutput | null>(null)
  const [references, setReferences] = useState('')
  const [originality, setOriginality] = useState<OriginalityResult | null>(null)
  const [origBusy, setOrigBusy] = useState(false)
  const [origError, setOrigError] = useState('')
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [chatBusy, setChatBusy] = useState(false)
  const [chatError, setChatError] = useState('')
  const [trackAuthorship, setTrackAuthorship] = useState(false)
  const [authorship, setAuthorship] = useState({ human: 0, pasted: 0, ai: 0 })
  const [saveFailed, setSaveFailed] = useState(false)
  const [undo, setUndo] = useState<{text: string; applied: number; authorship: typeof authorship} | null>(null)
  function rememberDraft() {
    setUndo({ text, applied, authorship })
  }
  const checkSeq = useRef(0)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const notifyRef = useRef(notify)
  notifyRef.current = notify

  const def = WRITING_ACTION_MAP.get(action) ?? WRITING_ACTIONS[0]
  const analysis: WritingAnalysis | null = result?.offline.analysis ?? null
  // Results apply only to the exact text that was checked. Any edit clears them
  // until the next check finishes, so a fix can never target stale offsets.
  const issues = result && checkedText === text ? result.issues : []
  const wordCount = analysis?.stats.words ?? 0
  const charCount = text.length
  const aiReady =
    state.settings.engineMode !== 'offline' &&
    (state.settings.engineMode === 'light'
      ? state.light.available
      : state.settings.engineMode === 'account'
        ? Boolean(state.account)
        : state.customConfigured)
  const aiName =
    state.settings.engineMode === 'light'
      ? state.light.available
        ? 'Light AI'
        : 'Light AI (not downloaded)'
      : state.settings.engineMode === 'account'
        ? state.account?.provider === 'anthropic'
          ? 'Claude'
          : state.account?.provider === 'openai'
            ? 'ChatGPT'
            : 'Copilot'
        : state.settings.engineMode === 'offline'
          ? 'AI off'
          : state.customModel?.model || 'AI'

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, text)
      setSaveFailed(false)
    } catch {
      setSaveFailed(true)
    }
  }, [text])

  useEffect(() => {
    try {
      localStorage.setItem(CONTEXT_KEY, context)
    } catch {
      // ignore
    }
  }, [context])

  const runCheck = useCallback(async (inputText: string) => {
    const seq = ++checkSeq.current
    if (!inputText.trim()) {
      setResult(null)
      setCheckedText('')
      setChecking(false)
      setCheckError('')
      return
    }
    setChecking(true)
    setCheckError('')
    try {
      const res = await window.pencraft.checkText({ text: inputText.slice(0, 20_000), allowAi: false })
      if (seq !== checkSeq.current) return
      setResult(res)
      setCheckedText(inputText)
    } catch (error) {
      if (seq === checkSeq.current) setCheckError(error instanceof Error ? error.message : 'The check did not finish.')
    } finally {
      if (seq === checkSeq.current) setChecking(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void runCheck(text), 520)
    return () => window.clearTimeout(timer)
  }, [text, runCheck])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: 'nearest' })
  }, [chat, chatBusy])

  function recordAdded(delta: number, kind: 'human' | 'pasted' | 'ai') {
    if (!trackAuthorship || delta <= 0) return
    setAuthorship((prev) => ({ ...prev, [kind]: prev[kind] + delta }))
  }

  function onEditorChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const next = event.target.value
    if (next.length > MAX_DRAFT) return notify('This edit exceeds 100,000 characters. Paste a smaller section.', 'error')
    setUndo(null)
    const delta = next.length - text.length
    if (trackAuthorship && delta > 0) {
      const inputType = event.nativeEvent instanceof InputEvent ? event.nativeEvent.inputType : ''
      if (inputType === 'insertFromPaste' || inputType === 'insertFromDrop' || (inputType === '' && delta > 12) || delta > 40) {
        recordAdded(delta, 'pasted')
      } else {
        recordAdded(delta, 'human')
      }
    }
    setText(next)
  }

  function applyOne(issue: Issue) {
    if (issues.length === 0) return
    const index = issues.findIndex((item) => item.id === issue.id)
    if (index < 0) return
    const outcome = applyChecked(text, issues, new Set([String(index)]))
    if (outcome.applied.length === 0) return
    rememberDraft()
    setText(outcome.text)
    setApplied((value) => value + outcome.applied.length)
    void window.pencraft.writing.recordFixes(outcome.applied.length, issue.category)
  }

  function applyAll() {
    if (issues.length === 0) return
    const outcome = applyChecked(text, issues)
    if (outcome.applied.length === 0) return
    const counts = fixCounts(outcome.applied)
    let total = 0
    for (const [category, count] of counts) {
      total += count
      void window.pencraft.writing.recordFixes(count, category)
    }
    rememberDraft()
    setText(outcome.text)
    setApplied((value) => value + total)
    notifyRef.current(`Applied ${total} fix${total === 1 ? '' : 'es'}.`)
  }

  function chooseAction(next: WritingActionKey) {
    setAction(next)
    const nextDef = WRITING_ACTION_MAP.get(next)
    if (nextDef) setGroup(nextDef.group)
    setAiError('')
  }

  async function runTool() {
    if (aiBusy) return
    const trimmedInstruction = instruction.trim()
    if (def.needsInstruction && !trimmedInstruction) {
      const message = action === 'translate' ? 'Add the language you want to translate into.' : 'Add an instruction first.'
      setAiError(message)
      return
    }
    if (def.needsText && !text.trim()) {
      setAiError('Add some text in the editor first.')
      return
    }
    setAiBusy(true)
    setAiError('')
    try {
      const res = await window.pencraft.writing.run({
        action,
        text,
        instruction: trimmedInstruction || undefined,
        context,
      })
      if (!res.ok || typeof res.text !== 'string') {
        setAiError(res.error || 'The AI request did not finish.')
        return
      }
      setOutput({
        source: text,
        action,
        label: def.label,
        text: res.text,
        truncated: res.truncated === true,
        durationMs: res.durationMs ?? 0,
      })
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'The AI request did not finish.')
    } finally {
      setAiBusy(false)
    }
  }

  function replaceWithOutput() {
    if (!output) return
    if (output.source !== text || output.truncated || !output.text.trim() || output.text.length > MAX_DRAFT) {
      return notify('Cannot safely replace this draft. Copy the result or run the tool again.', 'error')
    }
    rememberDraft()
    const next = output.text
    recordAdded(next.length - text.length, 'ai')
    setText(next)
    setOutput(null)
    notify('Draft replaced.')
  }

  function appendOutput() {
    if (!output) return
    const base = text
    const addition = base ? 2 + output.text.length : output.text.length
    if (base.length + addition > MAX_DRAFT) return notify('This result will not fit. Copy it instead.', 'error')
    rememberDraft()
    recordAdded(addition, 'ai')
    setText((base ? `${base}\n\n${output.text}` : output.text).slice(0, MAX_DRAFT))
    setOutput(null)
    notify('Added to the editor.')
  }

  async function copyText(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      notify(`${label} copied.`)
    } catch {
      notify('Could not copy to the clipboard.', 'error')
    }
  }

  async function runOriginality() {
    if (origBusy) return
    if (text.trim().length < 30) {
      setOrigError('Add at least a few words in the editor first.')
      return
    }
    if (references.trim().length < 30) {
      setOrigError('Paste reference text to compare with.')
      return
    }
    setOrigBusy(true)
    setOrigError('')
    try {
      const res = await window.pencraft.writing.originality(text, references)
      setOriginality(res)
    } catch (error) {
      setOrigError(error instanceof Error ? error.message : 'The comparison did not finish.')
    } finally {
      setOrigBusy(false)
    }
  }

  async function sendChat(preset?: string) {
    if (chatBusy) return
    const content = (preset ?? chatInput).trim()
    if (!content) return
    const userMessage: ChatMessage = { id: makeWritingId('m'), role: 'user', content }
    const nextHistory = [...chat, userMessage]
    setChat(nextHistory)
    setChatInput('')
    setChatBusy(true)
    setChatError('')
    try {
      const res = await window.pencraft.writing.chat({
        messages: nextHistory.slice(-12).map((message) => ({ role: message.role, content: message.content })),
        text: text.slice(0, 20_000),
        context,
      })
      if (!res.ok || typeof res.reply !== 'string') {
        setChatError(res.error || 'The AI did not answer.')
        return
      }
      setChat([...nextHistory, { id: makeWritingId('m'), role: 'assistant', content: res.reply }])
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'The AI did not answer.')
    } finally {
      setChatBusy(false)
    }
  }

  const groupedActions = useMemo(() => WRITING_ACTIONS.filter((item) => item.group === group), [group])
  const clean = Boolean(result && issues.length === 0 && !checking)
  const hasEditorText = Boolean(text.trim())
  const authorshipTotal = authorship.human + authorship.pasted + authorship.ai
  const authorShare = (count: number) => (authorshipTotal > 0 ? Math.round((count / authorshipTotal) * 100) : 0)

  return (
    <div className="stack write-tab">
      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <BookOpen aria-hidden />
            </span>
            <div>
              <h3>Editor</h3>
              <p>Your draft stays in this window. Pencraft checks it as you write.</p>
            </div>
          </div>
          <div className="write-head-tools">
            <span className="seg" role="group" aria-label="Voice context">
              <button type="button" className={context === 'document' ? 'on' : ''} onClick={() => setContext('document')}>
                Documents
              </button>
              <button type="button" className={context === 'message' ? 'on' : ''} onClick={() => setContext('message')}>
                Messages
              </button>
            </span>
            {analysis && <ToneChip tone={analysis.tone} />}
            <span className={`pill${aiReady ? ' accent' : ''}`}>
              <span className={`dot ${aiReady ? 'green' : 'grey'}`} /> {aiName}
            </span>
          </div>
        </div>

        <textarea
          className="write-input"
          value={text}
          onChange={onEditorChange}
          placeholder="Start writing, or paste text here…"
          spellCheck={false}
          aria-label="Writing editor"
        />

        {saveFailed && <p role="alert">Draft could not be saved. Copy it before leaving this tab.</p>}
        <div className="write-foot">
          {undo && <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
            setText(undo.text)
            setAuthorship(undo.authorship)
            setApplied(undo.applied)
            setUndo(null)
          }}>Undo</button>}
          <span className="tag">{wordCount.toLocaleString()} words</span>
          <span className="tag">{charCount.toLocaleString()} chars</span>
          {checking ? (
            <span className="tag">
              <Loader2 className="spin" style={{ width: 12, height: 12 }} /> Checking…
            </span>
          ) : result && analysis ? (
            <span className="tag">
              <Languages aria-hidden style={{ width: 12, height: 12 }} /> {result.offline.language.name}
            </span>
          ) : null}
          {applied > 0 && <span className="tag">{applied} fixed</span>}
          <span className="spacer" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyText(text, 'Draft')} disabled={!text}>
            <Copy /> Copy
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              rememberDraft()
              setText('')
              setOutput(null)
              setApplied(0)
              setAuthorship({ human: 0, pasted: 0, ai: 0 })
            }}
            disabled={!text}
          >
            <Trash2 /> Clear
          </button>
        </div>
        {checkError && (
          <div className="test-line warn">
            <AlertTriangle aria-hidden />
            <span>{checkError}</span>
          </div>
        )}
      </section>

      {result && hasEditorText && (
        <section className="card card-pad">
          <div className="card-head">
            <div className="card-head-title">
              <span className="ic">
                <CheckCircle2 aria-hidden />
              </span>
              <div>
                <h3>{clean ? 'No fixes needed' : `${issues.length} suggestion${issues.length === 1 ? '' : 's'}`}</h3>
                <p>Built-in checks for your goal and style guide. Nothing leaves this PC.</p>
              </div>
            </div>
            {issues.length > 0 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={applyAll}>
                <Check /> Apply all
              </button>
            )}
          </div>
          {issues.length > 0 && (
            <div className="test-issues">
              {issues.map((issue) => (
                <div key={issue.id} className="dash-issue">
                  <div className="dash-issue-main">
                    <div className="dash-issue-top">
                      <span className={`cat-chip ${issue.category.toLowerCase()}`}>{issue.category}</span>
                      <span className="src-chip">Built-in</span>
                    </div>
                    <div className="dash-change">
                      <span className="old">{issue.original}</span>
                      <ArrowRight className="arrow" aria-hidden />
                      {issue.replacement ? <span className="new">{issue.replacement}</span> : <span className="new empty">remove</span>}
                    </div>
                    <div className="dash-note">{issue.note}</div>
                  </div>
                  <button type="button" className="issue-apply" onClick={() => applyOne(issue)} title="Apply this fix">
                    <Check aria-hidden /> Apply
                  </button>
                </div>
              ))}
            </div>
          )}
          {clean && (
            <p className="muted" style={{ fontSize: 13 }}>
              The editor looks clean for spelling, grammar, clarity and your style guide.
            </p>
          )}
        </section>
      )}

      <div className="write-grid">
        <div className="stack">
          <section className="card card-pad">
            <div className="card-head">
              <div className="card-head-title">
                <span className="ic">
                  <Sparkles aria-hidden />
                </span>
                <div>
                  <h3>Writing tools</h3>
                  <p>Rewrite, draft, summarize, translate, react and grade with your AI engine.</p>
                </div>
              </div>
            </div>

            {!aiReady && (
              <div className="notice info" style={{ marginBottom: 12 }}>
                <AlertTriangle aria-hidden />
                <span>
                  AI is off. Turn on Light AI or connect a model to use these tools.{' '}
                  <button type="button" className="link-btn" onClick={() => onNavigate('ai')}>
                    Open AI settings
                  </button>
                </span>
              </div>
            )}

            <div className="tool-tabs" role="tablist" aria-label="Tool groups">
              {WRITING_GROUPS.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={group === name}
                  className={`tool-tab${group === name ? ' on' : ''}`}
                  onClick={() => setGroup(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="tool-chips">
              {groupedActions.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`tool-chip${action === item.key ? ' on' : ''}`}
                  title={item.hint}
                  onClick={() => chooseAction(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <p className="tool-hint">{def.hint}</p>

            {(def.instructionLabel || def.needsInstruction || action === 'custom' || action === 'react' || action === 'grade') && (
              <label className="field-label" style={{ display: 'block', marginTop: 10 }}>
                {def.instructionLabel ?? 'Extra instruction (optional)'}
                <input
                  className="input"
                  style={{ marginTop: 5 }}
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value.slice(0, 600))}
                  placeholder={def.instructionPlaceholder ?? 'Optional direction for the AI'}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void runTool()
                  }}
                />
              </label>
            )}

            {usingCloud && (
              <div className="test-line" style={{ marginTop: 10 }} role="status">
                <Sparkles aria-hidden />
                <span>
                  Pencraft Cloud AI uses credits.{' '}
                  {cloudCredits !== null ? <strong>{cloudCredits} credits left.</strong> : 'Balance unavailable.'}
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('ai')}>
                  Buy credits
                </button>
              </div>
            )}
            <div className="ai-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-primary" onClick={() => void runTool()} disabled={aiBusy}>
                {aiBusy ? <Loader2 className="spin" /> : <Sparkles />}
                {aiBusy ? 'Working…' : `${def.label}`}
              </button>
              <span className="faint" style={{ fontSize: 12, alignSelf: 'center' }}>
                {context === 'document' ? 'Uses your Documents voice profile.' : 'Uses your Messages voice profile.'}
              </span>
            </div>

            {aiError && (
              <div className="test-line warn" style={{ marginTop: 10 }}>
                <AlertTriangle aria-hidden />
                <span>{aiError}</span>
                {/insufficient|credits/i.test(aiError) && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('ai')}>
                    Buy credits
                  </button>
                )}
              </div>
            )}

            {output && (
              <div className="output-card">
                <div className="output-head">
                  <strong>{output.label} result</strong>
                  <span className="faint" style={{ fontSize: 12 }}>
                    {output.durationMs > 0 ? `${(output.durationMs / 1000).toFixed(1)}s` : ''}
                  </span>
                  <span className="spacer" />
                  <button type="button" className="icon-btn" aria-label="Close result" onClick={() => setOutput(null)}>
                    <X aria-hidden />
                  </button>
                </div>
                {output.truncated && (
                  <div className="test-line info">
                    <AlertTriangle aria-hidden />
                    <span>Only the first part of the editor text was used. Light AI has a smaller input limit than connected models.</span>
                  </div>
                )}
                <div className="output-text">{output.text}</div>
                <div className="ai-actions" style={{ marginTop: 10 }}>
                  {(output.action === 'continue' ? [{ key: 'append' as const, label: 'Append to editor' }] : [
                    { key: 'replace' as const, label: 'Replace editor' },
                    { key: 'append' as const, label: 'Append to editor' },
                  ]).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => (item.key === 'replace' ? replaceWithOutput() : appendOutput())}
                    >
                      {item.label}
                    </button>
                  ))}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyText(output.text, 'Result')}>
                    <Copy /> Copy
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void runTool()} disabled={aiBusy}>
                    <RotateCw /> Try again
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="card card-pad">
            <div className="card-head">
              <div className="card-head-title">
                <span className="ic">
                  <BookOpen aria-hidden />
                </span>
                <div>
                  <h3>Originality check</h3>
                  <p>Compare the draft with reference text you paste here. Local only: no web search.</p>
                </div>
              </div>
              {originality && <span className="pill">{originality.coverage}% shared</span>}
            </div>
            <textarea
              className="write-refs"
              value={references}
              onChange={(event) => setReferences(event.target.value)}
              placeholder="Paste source text, an earlier draft or another document to compare against…"
              spellCheck={false}
              aria-label="Reference text for originality"
            />
            <div className="ai-actions" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void runOriginality()} disabled={origBusy}>
                {origBusy ? <Loader2 className="spin" /> : <CheckCircle2 />}
                {origBusy ? 'Comparing…' : 'Compare'}
              </button>
              {originality && (
                <span className="faint" style={{ fontSize: 12, alignSelf: 'center' }}>
                  {originality.matches.length} matching passage{originality.matches.length === 1 ? '' : 's'} · 5+ word runs
                </span>
              )}
            </div>
            {origError && (
              <div className="test-line warn" style={{ marginTop: 10 }}>
                <AlertTriangle aria-hidden />
                <span>{origError}</span>
              </div>
            )}
            {originality && (
              <div className="originality-result">
                <p className="faint" style={{ fontSize: 12 }}>{originality.note}</p>
                {originality.matches.length === 0 ? (
                  <p style={{ fontSize: 13 }}>No runs of five or more matching words found.</p>
                ) : (
                  <ul className="match-list">
                    {originality.matches.map((match, index) => (
                      <li key={index}>
                        <blockquote>{match.text}</blockquote>
                        <span className="faint" style={{ fontSize: 12 }}>{match.words} words</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        </div>

        <div className="stack">
          {analysis && hasEditorText && (
            <section className="card card-pad">
              <div className="card-head">
                <div className="card-head-title">
                  <span className="ic">
                    <Sparkles aria-hidden />
                  </span>
                  <div>
                    <h3>Writing insights</h3>
                    <p>Counts, readability, tone and style advice for your goal.</p>
                  </div>
                </div>
                {analysis.tone.confidence > 0 && <ToneChip tone={analysis.tone} />}
              </div>
              <AnalysisPanel analysis={analysis} />
            </section>
          )}

          {analysis && hasEditorText && (
            <details className="card fold">
              <summary>AI-style estimate</summary>
              <div className="fold-body">
                <div className="fold-section">
                  <AiStylePanel analysis={analysis} />
                </div>
              </div>
            </details>
          )}

          <section className="card card-pad">
            <div className="card-head">
              <div className="card-head-title">
                <span className="ic">
                  <Sparkles aria-hidden />
                </span>
                <div>
                  <h3>Chat about this text</h3>
                  <p>The assistant sees the editor text as context. Each chat starts fresh.</p>
                </div>
              </div>
              {chat.length > 0 && (
                <button type="button" className="mini-link" onClick={() => setChat([])} disabled={chatBusy}>
                  Clear chat
                </button>
              )}
            </div>

            {chat.length === 0 && !chatBusy && (
              <div className="chat-suggestions">
                {['What is unclear in this draft?', 'Make this shorter without losing key points', 'Give me 3 stronger openings'].map((preset) => (
                  <button key={preset} type="button" className="tool-chip" onClick={() => void sendChat(preset)}>
                    {preset}
                  </button>
                ))}
              </div>
            )}

            {chat.length > 0 && (
              <div className="chat-list" aria-live="polite">
                {chat.map((message) => (
                  <div key={message.id} className={`chat-bubble ${message.role}`}>
                    <div className="chat-content">{message.content}</div>
                    {message.role === 'assistant' && (
                      <div className="chat-actions">
                        <button
                          type="button"
                          className="mini-link"
                          onClick={() => {
                            const base = text
                            if (base.length + (base ? 2 : 0) + message.content.length > MAX_DRAFT) return notify('This reply will not fit. Copy it instead.', 'error')
                            rememberDraft()
                            recordAdded(base ? 2 + message.content.length : message.content.length, 'ai')
                            setText((base ? `${base}\n\n${message.content}` : message.content).slice(0, MAX_DRAFT))
                          }}
                        >
                          Append to editor
                        </button>
                        <button type="button" className="mini-link" onClick={() => void copyText(message.content, 'Reply')}>
                          <Copy /> Copy
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {chatBusy && (
                  <div className="chat-bubble assistant">
                    <Loader2 className="spin" style={{ width: 14, height: 14, color: 'var(--accent)' }} />
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            )}

            {chatError && (
              <div className="test-line warn" style={{ marginTop: 10 }}>
                <AlertTriangle aria-hidden />
                <span>{chatError}</span>
              </div>
            )}

            <div className="chat-compose">
              <textarea
                className="chat-input"
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void sendChat()
                  }
                }}
                placeholder="Ask about your text or request a change…"
                rows={2}
                aria-label="Chat message"
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void sendChat()} disabled={chatBusy || !chatInput.trim()}>
                {chatBusy ? <Loader2 className="spin" /> : <Sparkles />}
                {chatBusy ? '…' : 'Send'}
              </button>
            </div>
          </section>

          <section className="card card-pad">
            <div className="card-head">
              <div className="card-head-title">
                <span className="ic">
                  <CheckCircle2 aria-hidden />
                </span>
                <div>
                  <h3>Authorship (local)</h3>
                  <p>Classifies text added in this window as typed, pasted or AI-assisted. Nothing is shared unless you copy it.</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={trackAuthorship}
                aria-label="Track writing activity"
                className={`switch${trackAuthorship ? ' on' : ''}`}
                onClick={() => setTrackAuthorship((value) => !value)}
              />
            </div>
            {trackAuthorship ? (
              <>
                <div className="authorship-bar" aria-hidden>
                  <span className="author-human" style={{ width: `${authorShare(authorship.human)}%` }} />
                  <span className="author-pasted" style={{ width: `${authorShare(authorship.pasted)}%` }} />
                  <span className="author-ai" style={{ width: `${authorShare(authorship.ai)}%` }} />
                </div>
                <ul className="authorship-legend">
                  <li>
                    <span className="author-key human" aria-hidden /> Typed by me: {authorship.human.toLocaleString()} chars ({authorShare(authorship.human)}%)
                  </li>
                  <li>
                    <span className="author-key pasted" aria-hidden /> Pasted: {authorship.pasted.toLocaleString()} chars ({authorShare(authorship.pasted)}%)
                  </li>
                  <li>
                    <span className="author-key ai" aria-hidden /> Inserted with AI: {authorship.ai.toLocaleString()} chars ({authorShare(authorship.ai)}%)
                  </li>
                </ul>
                <p className="faint" style={{ fontSize: 11.5 }}>
                  Counts start when you turn tracking on. Deletions and applied fixes are not attributed.
                </p>
                <div className="ai-actions" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={authorshipTotal === 0}
                    onClick={() =>
                      void copyText(
                        `Local authorship report (Pencraft)\nDraft: ${wordCount} words\nTyped by me: ${authorship.human} chars (${authorShare(authorship.human)}%)\nPasted: ${authorship.pasted} chars (${authorShare(authorship.pasted)}%)\nInserted with AI: ${authorship.ai} chars (${authorShare(authorship.ai)}%)\nTracked in this window only. Deletions and applied fixes are not attributed.`,
                        'Authorship report',
                      )
                    }
                  >
                    <Copy /> Copy report
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAuthorship({ human: 0, pasted: 0, ai: 0 })}>
                    Reset
                  </button>
                </div>
              </>
            ) : (
              <p className="muted" style={{ fontSize: 13 }}>
                Turn on tracking to see a local estimate of what you typed, pasted and inserted with AI. It stays in this window.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
