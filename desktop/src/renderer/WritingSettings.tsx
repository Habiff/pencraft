import { AlertTriangle, Check, Copy, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { adaptiveEffectLabel, exportAdaptiveJson } from '../../electron/engine/adaptive'
import type { AdaptiveEntry, IssueCategory, Settings, SettingsPatch, Snippet, StyleRule, VoiceProfile, VoiceTone } from '../../shared/types'
import { ALL_ISSUE_CATEGORIES, VOICE_TONES, WRITING_GOALS, makeWritingId } from '../../shared/writing'

interface Props {
  settings: Settings
  update: (patch: SettingsPatch, okMessage?: string) => Promise<boolean>
}

const CATEGORY_HINTS: Record<IssueCategory, string> = {
  Spelling: 'Spelling mistakes and typos.',
  Grammar: 'Grammar, punctuation and agreement.',
  Clarity: 'Wordy phrases, long sentences and unclear wording.',
  Style: 'Word choice, clichés, spacing and your style guide.',
  Tone: 'Tone advice tied to your writing goal.',
}

const LONG_SENTENCE_OPTIONS = [15, 18, 22, 25, 30, 35, 40]

export function WritingSettings({ settings, update }: Props) {
  const prefs = settings.writingPreferences
  const [styleRules, setStyleRules] = useState<StyleRule[]>(settings.styleRules)
  const [ruleFrom, setRuleFrom] = useState('')
  const [ruleTo, setRuleTo] = useState('')
  const [ruleNote, setRuleNote] = useState('')
  const [ruleError, setRuleError] = useState('')
  const [snippets, setSnippets] = useState<Snippet[]>(settings.snippets)
  const [snipTrigger, setSnipTrigger] = useState('')
  const [snipExpansion, setSnipExpansion] = useState('')
  const [snipError, setSnipError] = useState('')
  const [voice, setVoice] = useState<VoiceProfile>(settings.voice)
  const [voiceSaved, setVoiceSaved] = useState(false)
  const [adaptiveCopied, setAdaptiveCopied] = useState(false)
  const adaptive = settings.adaptive ?? { enabled: false, entries: [] }
  const learnedGroups = useMemo(() => {
    const groups = new Map<string, AdaptiveEntry[]>()
    for (const entry of adaptive.entries) {
      const list = groups.get(entry.context) ?? []
      list.push(entry)
      groups.set(entry.context, list)
    }
    return [...groups.entries()]
      .map(([context, entries]) => ({
        context,
        entries: [...entries].sort(
          (a, b) =>
            b.accepted + b.dismissed - (a.accepted + a.dismissed) ||
            a.original.localeCompare(b.original) ||
            a.replacement.localeCompare(b.replacement),
        ),
      }))
      .sort((a, b) => a.context.localeCompare(b.context))
  }, [adaptive.entries])

  // Keep lists in step when the settings change elsewhere (another window or a
  // state refresh). The voice form stays local until the user saves it.
  useEffect(() => setStyleRules(settings.styleRules), [settings.styleRules])
  useEffect(() => setSnippets(settings.snippets), [settings.snippets])

  async function savePrefs(patch: Partial<Settings['writingPreferences']>, message: string) {
    await update({ writingPreferences: { ...prefs, ...patch } }, message)
  }

  function toggleCategory(category: IssueCategory) {
    const active = prefs.categories.includes(category)
    const next = active ? prefs.categories.filter((item) => item !== category) : [...prefs.categories, category]
    const ordered = ALL_ISSUE_CATEGORIES.filter((item) => next.includes(item))
    void savePrefs({ categories: ordered }, active ? `${category} suggestions are off.` : `${category} suggestions are on.`)
  }

  async function addRule() {
    const from = ruleFrom.trim().slice(0, 80)
    const to = ruleTo.trim().slice(0, 80)
    const note = ruleNote.trim().slice(0, 200)
    if (!from || !to) {
      setRuleError('Add both the term to replace and the preferred term.')
      return
    }
    if (from.toLowerCase() === to.toLowerCase()) {
      setRuleError('The two terms are the same.')
      return
    }
    if (styleRules.some((rule) => rule.from.toLowerCase() === from.toLowerCase())) {
      setRuleError('That term is already in your style guide.')
      return
    }
    const next: StyleRule[] = [...styleRules, { id: makeWritingId('sg'), from, to, note }]
    const ok = await update({ styleRules: next }, `Style guide: use “${to}” instead of “${from}”.`)
    if (!ok) return
    setStyleRules(next)
    setRuleFrom('')
    setRuleTo('')
    setRuleNote('')
    setRuleError('')
  }

  async function removeRule(id: string) {
    const next = styleRules.filter((rule) => rule.id !== id)
    const ok = await update({ styleRules: next }, 'Style guide entry removed.')
    if (ok) setStyleRules(next)
  }

  async function addSnippet() {
    const trigger = snipTrigger.trim().replace(/^\\+/, '').slice(0, 32)
    const expansion = snipExpansion.trim().slice(0, 2000)
    if (trigger.length < 2) {
      setSnipError('Use at least 2 characters for the shortcut.')
      return
    }
    if (/\s/.test(trigger)) {
      setSnipError('The shortcut cannot contain spaces.')
      return
    }
    if (!expansion) {
      setSnipError('Add the text the snippet should insert.')
      return
    }
    if (snippets.some((snippet) => snippet.trigger === trigger)) {
      setSnipError('That shortcut is already used by another snippet.')
      return
    }
    const next: Snippet[] = [...snippets, { id: makeWritingId('sn'), trigger, expansion, note: '' }]
    const ok = await update({ snippets: next }, `Snippet “\\${trigger}” saved.`)
    if (!ok) return
    setSnippets(next)
    setSnipTrigger('')
    setSnipExpansion('')
    setSnipError('')
  }

  async function removeSnippet(id: string) {
    const next = snippets.filter((snippet) => snippet.id !== id)
    const ok = await update({ snippets: next }, 'Snippet removed.')
    if (ok) setSnippets(next)
  }

  async function saveVoice() {
    const ok = await update({ voice }, 'Voice profile saved.')
    if (ok) {
      setVoiceSaved(true)
      window.setTimeout(() => setVoiceSaved(false), 2400)
    }
  }

  async function toggleAdaptive() {
    const next = { enabled: !adaptive.enabled, entries: adaptive.entries }
    await update(
      { adaptive: next },
      next.enabled
        ? 'Adaptive writing is on. Accepted and dismissed fixes are counted on this PC only.'
        : 'Adaptive writing is off. Learned entries are kept but not used.',
    )
  }

  async function removeAdaptiveEntry(entry: AdaptiveEntry) {
    const entries = adaptive.entries.filter(
      (item) =>
        !(
          item.context === entry.context &&
          item.original === entry.original &&
          item.replacement === entry.replacement &&
          item.category === entry.category
        ),
    )
    await update({ adaptive: { enabled: adaptive.enabled, entries } }, 'Learned entry removed.')
  }

  async function resetAdaptive() {
    if (adaptive.entries.length === 0) return
    if (!window.confirm('Delete all learned fix preferences on this PC? This cannot be undone.')) return
    await update({ adaptive: { enabled: adaptive.enabled, entries: [] } }, 'All learned entries were deleted.')
  }

  async function copyAdaptive() {
    try {
      await navigator.clipboard.writeText(exportAdaptiveJson(adaptive))
      setAdaptiveCopied(true)
      window.setTimeout(() => setAdaptiveCopied(false), 2400)
    } catch {
      setAdaptiveCopied(false)
    }
  }

  return (
    <>
      <details className="card fold">
        <summary>Writing preferences</summary>
        <div className="fold-body">
          <div className="fold-section">
            <div className="fold-head">
              <div>
                <h4>Writing goal</h4>
                <p className="lead">Sets which style advice Pencraft gives. It changes suggestions, not correctness checks.</p>
              </div>
            </div>
            <div className="goal-grid" role="group" aria-label="Writing goal">
              {WRITING_GOALS.map((goal) => (
                <button
                  key={goal.key}
                  type="button"
                  className={`goal-card${prefs.goal === goal.key ? ' on' : ''}`}
                  title={goal.hint}
                  onClick={() => void savePrefs({ goal: goal.key }, `Writing goal set to ${goal.label}.`)}
                >
                  <strong>{goal.label}</strong>
                  <span>{goal.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="fold-section">
            <div className="fold-head">
              <div>
                <h4>Suggestion categories</h4>
                <p className="lead">Turn categories off if you do not want those suggestions in any app.</p>
              </div>
            </div>
            {ALL_ISSUE_CATEGORIES.map((category) => {
              const on = prefs.categories.includes(category)
              return (
                <div key={category} className="setting-row">
                  <div>
                    <strong>{category}</strong>
                    <p>{CATEGORY_HINTS[category]}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${category} suggestions`}
                    className={`switch${on ? ' on' : ''}`}
                    onClick={() => toggleCategory(category)}
                  />
                </div>
              )
            })}
            {prefs.categories.length === 0 && (
              <div className="notice warn" style={{ marginTop: 10 }}>
                <AlertTriangle aria-hidden />
                <span>All categories are off, so built-in checks will not show suggestions. You can still get counts, tone and readability.</span>
              </div>
            )}
          </div>

          <div className="fold-section">
            <div className="fold-head">
              <div>
                <h4>Long sentence limit</h4>
                <p className="lead">Sentences longer than this get a clarity suggestion.</p>
              </div>
              <span className="select-wrap">
                <select
                  className="select"
                  aria-label="Long sentence limit in words"
                  value={prefs.longSentenceWords}
                  onChange={(event) => void savePrefs({ longSentenceWords: Number(event.target.value) }, 'Long sentence limit saved.')}
                >
                  {[...new Set([...LONG_SENTENCE_OPTIONS, prefs.longSentenceWords])]
                    .sort((a, b) => a - b)
                    .map((value) => (
                      <option key={value} value={value}>
                        Over {value} words
                      </option>
                    ))}
                </select>
              </span>
            </div>
          </div>
        </div>
      </details>

      <details className="card fold">
        <summary>Style guide {styleRules.length > 0 ? `(${styleRules.length})` : ''}</summary>
        <div className="fold-body">
          <div className="fold-section">
            <div className="fold-head">
              <div>
                <h4>Preferred terms</h4>
                <p className="lead">Pencraft flags the first term and suggests the preferred one. AI rewrites also follow these terms.</p>
              </div>
            </div>
            {styleRules.length === 0 ? (
              <p className="muted" style={{ fontSize: 13 }}>
                No preferred terms yet. Add a term your team should avoid and the one to use instead.
              </p>
            ) : (
              <ul className="rule-list">
                {styleRules.map((rule) => (
                  <li key={rule.id}>
                    <div>
                      <span className="old-term">{rule.from}</span>
                      <span className="faint"> → </span>
                      <span className="new-term">{rule.to}</span>
                      {rule.note && <span className="rule-note"> {rule.note}</span>}
                    </div>
                    <button type="button" className="icon-btn" aria-label={`Remove ${rule.from}`} onClick={() => void removeRule(rule.id)}>
                      <Trash2 aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="inline-form" style={{ marginTop: 12 }}>
              <input
                className="input"
                value={ruleFrom}
                onChange={(event) => setRuleFrom(event.target.value)}
                placeholder="Avoid, for example “utilize”"
                aria-label="Term to replace"
                maxLength={80}
              />
              <input
                className="input"
                value={ruleTo}
                onChange={(event) => setRuleTo(event.target.value)}
                placeholder="Use, for example “use”"
                aria-label="Preferred term"
                maxLength={80}
              />
              <input
                className="input"
                value={ruleNote}
                onChange={(event) => setRuleNote(event.target.value)}
                placeholder="Note (optional)"
                aria-label="Style guide note"
                maxLength={200}
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void addRule()}>
                <Check /> Add term
              </button>
            </div>
            {ruleError && (
              <div className="test-line warn" style={{ marginTop: 8 }}>
                <AlertTriangle aria-hidden />
                <span>{ruleError}</span>
              </div>
            )}
          </div>
        </div>
      </details>

      <details className="card fold">
        <summary>
          Adaptive writing {adaptive.entries.length > 0 ? `(${adaptive.entries.length}${adaptive.enabled ? '' : ', paused'})` : ''}
        </summary>
        <div className="fold-body">
          <div className="fold-section">
            <div className="setting-row">
              <div>
                <h4>Learn from my accepted and dismissed fixes</h4>
                <p className="lead">
                  Off by default. When on, Pencraft counts accepted and dismissed built-in fixes for each app on this PC. After three
                  matching decisions with a clear majority (more than twice the other count), the pair becomes a preference: repeated
                  accepts guide AI rewrites from the bubble in that app, and repeated dismissals hide that exact suggestion in that app.
                  Only fixes accepted or dismissed in desktop app fields are counted; the browser extension is not included. Learned entries
                  never cross between apps, and your style guide always takes priority.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={adaptive.enabled}
                aria-label="Adaptive writing"
                className={`switch${adaptive.enabled ? ' on' : ''}`}
                onClick={() => void toggleAdaptive()}
              />
            </div>
            <p className="muted" style={{ fontSize: 12.5 }}>
              Nothing is uploaded. Entries hold only the original phrase, the suggested replacement, the category, the app name and two
              counts. You can delete one entry, reset all of them, or copy them as JSON below.
            </p>
            {!adaptive.enabled && adaptive.entries.length > 0 && (
              <div className="notice info" style={{ marginTop: 10 }}>
                <AlertTriangle aria-hidden />
                <span>Learning is paused. Existing entries are kept, but they are not used until you turn adaptive writing on.</span>
              </div>
            )}
          </div>

          {learnedGroups.length === 0 ? (
            <div className="fold-section">
              <p className="muted" style={{ fontSize: 13 }}>
                No learned entries yet. Turn adaptive writing on, then accept or dismiss built-in suggestions while you write in another app.
              </p>
            </div>
          ) : (
            learnedGroups.map((group) => (
              <div className="fold-section" key={group.context}>
                <div className="fold-head">
                  <div>
                    <h4>
                      Context: <code>{group.context}</code>
                    </h4>
                    <p className="lead">{group.entries.length} learned {group.entries.length === 1 ? 'entry' : 'entries'}, used only in this app.</p>
                  </div>
                </div>
                <ul className="rule-list">
                  {group.entries.map((entry) => (
                    <li key={`${entry.original}|${entry.replacement}|${entry.category}`}>
                      <div>
                        <span className="old-term">{entry.original}</span>
                        <span className="faint"> → </span>
                        <span className="new-term">{entry.replacement || 'remove'}</span>{' '}
                        <span className="src-chip">{entry.category}</span>{' '}
                        <span className="faint" style={{ fontSize: 12 }}>
                          Accepted {entry.accepted} · Dismissed {entry.dismissed}
                        </span>
                        <span className="rule-note" style={{ display: 'block', fontSize: 12 }}>
                          {adaptiveEffectLabel(entry)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Delete learned entry ${entry.original} to ${entry.replacement || 'remove'}`}
                        onClick={() => void removeAdaptiveEntry(entry)}
                      >
                        <Trash2 aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}

          <div className="fold-section">
            <div className="ai-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyAdaptive()} disabled={adaptive.entries.length === 0}>
                <Copy /> {adaptiveCopied ? 'Copied learned data' : 'Copy learned data (JSON)'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void resetAdaptive()}
                disabled={adaptive.entries.length === 0}
              >
                <Trash2 /> Reset learned data
              </button>
              <span className="faint" style={{ fontSize: 12, alignSelf: 'center' }}>
                {adaptive.entries.length} of 200 entries kept. Least-used entries are dropped first.
              </span>
            </div>
          </div>
        </div>
      </details>

      <details className="card fold">
        <summary>Voice profile {voiceSaved ? '· saved' : ''}</summary>
        <div className="fold-body">
          <div className="fold-section">
            <div className="fold-head">
              <div>
                <h4>How you sound</h4>
                <p className="lead">Used by AI rewrites and chat. You keep separate tones for documents and messages.</p>
              </div>
            </div>
            <div className="voice-grid">
              <label className="field-label">
                Default tone in documents
                <span className="select-wrap" style={{ marginTop: 5 }}>
                  <select
                    className="select"
                    value={voice.documentTone}
                    onChange={(event) => setVoice((prev) => ({ ...prev, documentTone: event.target.value as VoiceTone }))}
                  >
                    {VOICE_TONES.map((tone) => (
                      <option key={tone.key} value={tone.key}>
                        {tone.label}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              <label className="field-label">
                Default tone in messages
                <span className="select-wrap" style={{ marginTop: 5 }}>
                  <select
                    className="select"
                    value={voice.messageTone}
                    onChange={(event) => setVoice((prev) => ({ ...prev, messageTone: event.target.value as VoiceTone }))}
                  >
                    {VOICE_TONES.map((tone) => (
                      <option key={tone.key} value={tone.key}>
                        {tone.label}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              <label className="field-label">
                Your role
                <input
                  className="input"
                  style={{ marginTop: 5 }}
                  value={voice.role}
                  onChange={(event) => setVoice((prev) => ({ ...prev, role: event.target.value.slice(0, 120) }))}
                  placeholder="Product manager, student, founder…"
                />
              </label>
              <label className="field-label">
                Your usual audience
                <input
                  className="input"
                  style={{ marginTop: 5 }}
                  value={voice.audience}
                  onChange={(event) => setVoice((prev) => ({ ...prev, audience: event.target.value.slice(0, 160) }))}
                  placeholder="Customers, my team, a professor…"
                />
              </label>
            </div>
            <label className="field-label" style={{ display: 'block', marginTop: 12 }}>
              Style traits (optional)
              <input
                className="input"
                style={{ marginTop: 5 }}
                value={voice.traits}
                onChange={(event) => setVoice((prev) => ({ ...prev, traits: event.target.value.slice(0, 240) }))}
                placeholder="Short sentences, warm, no jargon, uses “we”"
              />
            </label>
            <label className="field-label" style={{ display: 'block', marginTop: 12 }}>
              Writing sample (optional)
              <textarea
                className="write-refs"
                style={{ marginTop: 5, minHeight: 90 }}
                value={voice.sample}
                onChange={(event) => setVoice((prev) => ({ ...prev, sample: event.target.value.slice(0, 2000) }))}
                placeholder="Paste a paragraph that sounds like you. The AI matches its style, not its content."
              />
            </label>
            <div className="ai-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveVoice()}>
                <Check /> Save voice profile
              </button>
              <span className="faint" style={{ fontSize: 12, alignSelf: 'center' }}>
                Stored on this PC with your other settings.
              </span>
            </div>
          </div>
        </div>
      </details>

      <details className="card fold">
        <summary>Snippets {snippets.length > 0 ? `(${snippets.length})` : ''}</summary>
        <div className="fold-body">
          <div className="fold-section">
            <div className="fold-head">
              <div>
                <h4>Saved text shortcuts</h4>
                <p className="lead">
                  In the browser extension, type <code>\</code> then the shortcut, or use a symbol shortcut such as <code>;addr</code> to expand it
                  as you type.
                </p>
              </div>
            </div>
            {snippets.length === 0 ? (
              <p className="muted" style={{ fontSize: 13 }}>
                No snippets yet. Add one below. The extension loads your snippets when it connects and again when you open the picker.
              </p>
            ) : (
              <ul className="rule-list">
                {snippets.map((snippet) => (
                  <li key={snippet.id}>
                    <div>
                      <code className="snippet-trigger">\{snippet.trigger}</code>
                      <span className="rule-note"> {snippet.expansion.length > 140 ? `${snippet.expansion.slice(0, 140)}…` : snippet.expansion}</span>
                    </div>
                    <button type="button" className="icon-btn" aria-label={`Remove snippet ${snippet.trigger}`} onClick={() => void removeSnippet(snippet.id)}>
                      <Trash2 aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="inline-form" style={{ marginTop: 12 }}>
              <input
                className="input"
                value={snipTrigger}
                onChange={(event) => setSnipTrigger(event.target.value)}
                placeholder="Shortcut, e.g. addr"
                aria-label="Snippet shortcut"
                maxLength={33}
              />
              <input
                className="input"
                value={snipExpansion}
                onChange={(event) => setSnipExpansion(event.target.value)}
                placeholder="Text to insert"
                aria-label="Snippet text"
                maxLength={2000}
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void addSnippet()}>
                <Check /> Add snippet
              </button>
            </div>
            {snipError && (
              <div className="test-line warn" style={{ marginTop: 8 }}>
                <AlertTriangle aria-hidden />
                <span>{snipError}</span>
              </div>
            )}
          </div>
        </div>
      </details>
    </>
  )
}
