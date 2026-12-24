import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'

import type { InsightsSummary, ToneKey, WritingAnalysis } from '../../shared/types'

const TONE_EMOJI: Record<ToneKey, string> = {
  neutral: '😐',
  confident: '😎',
  friendly: '😊',
  formal: '🧐',
  casual: '😄',
  diplomatic: '🤝',
  empathetic: '💗',
  direct: '🎯',
  optimistic: '🌟',
}

function formatSeconds(total: number): string {
  if (total < 60) return `${total}s`
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`
}

export function ToneChip({ tone }: { tone: WritingAnalysis['tone'] }) {
  if (!tone || tone.confidence <= 0) return null
  const percent = Math.round(tone.confidence * 100)
  return (
    <span className={`tone-chip tone-${tone.key}`} title={`Detected tone: ${tone.label} (${percent}% confidence)`}>
      <span aria-hidden>{TONE_EMOJI[tone.key]}</span>
      {tone.label}
    </span>
  )
}

export function AnalysisPanel({ analysis }: { analysis: WritingAnalysis }) {
  const { stats, readability, tone, advisories } = analysis
  const topTones = (Object.entries(tone.scores) as Array<[ToneKey, number]>)
    .filter(([, value]) => value >= 0.2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
  const grade = readability.ease !== null ? `Reading ease ${readability.ease}` : readability.label
  return (
    <div className="analysis-panel">
      <div className="analysis-stats">
        <div>
          <span>Words</span>
          <strong>{stats.words.toLocaleString()}</strong>
        </div>
        <div>
          <span>Characters</span>
          <strong>{stats.characters.toLocaleString()}</strong>
        </div>
        <div>
          <span>Sentences</span>
          <strong>{stats.sentences.toLocaleString()}</strong>
        </div>
        <div>
          <span>Avg sentence</span>
          <strong>{stats.avgSentenceWords || 0}w</strong>
        </div>
        <div title={grade}>
          <span>Readability</span>
          <strong>{readability.label}</strong>
        </div>
        <div>
          <span>Reading time</span>
          <strong>{formatSeconds(stats.readingSeconds)}</strong>
        </div>
        <div>
          <span>Speaking time</span>
          <strong>{formatSeconds(stats.speakingSeconds)}</strong>
        </div>
        <div title="Sentences that may use passive voice">
          <span>Passive voice</span>
          <strong>{stats.passiveVoice}</strong>
        </div>
      </div>

      {topTones.length > 0 && (
        <div className="tone-bars" aria-label="Tone scores">
          {topTones.map(([key, value]) => (
            <div key={key} className="tone-bar-row">
              <span className="tone-bar-label">
                <span aria-hidden>{TONE_EMOJI[key]}</span> {key}
              </span>
              <span className="meter" aria-hidden>
                <span className="meter-fill" style={{ width: `${Math.round(value * 100)}%` }} />
              </span>
              <span className="tone-bar-value">{Math.round(value * 100)}</span>
            </div>
          ))}
        </div>
      )}

      {advisories.length > 0 && (
        <ul className="advisory-list">
          {advisories.map((item) => (
            <li key={item.key} className={`advisory ${item.level}`}>
              {item.level === 'good' ? (
                <CheckCircle2 aria-hidden />
              ) : item.level === 'warn' ? (
                <AlertTriangle aria-hidden />
              ) : (
                <Info aria-hidden />
              )}
              <span>
                <strong>{item.label}.</strong> {item.detail}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function AiStylePanel({ analysis }: { analysis: WritingAnalysis }) {
  const result = analysis.aiStyle
  const level = result.score >= 68 ? 'high' : result.score >= 45 ? 'mid' : ''
  return (
    <div className="ai-style-panel">
      <div className="ai-style-head">
        <strong>{result.label}</strong>
        <span className="pill">{result.score} / 100</span>
      </div>
      <span className="meter" aria-hidden>
        <span className={`meter-fill ${level}`} style={{ width: `${Math.max(2, result.score)}%` }} />
      </span>
      {result.signals.length > 0 && (
        <ul className="signal-list">
          {result.signals.map((signal) => (
            <li key={signal.label}>
              <span className="signal-copy">
                <strong>{signal.label}.</strong> {signal.detail}
              </span>
              <span className={`signal-impact${signal.impact >= 0 ? ' up' : ' down'}`}>
                {signal.impact > 0 ? '+' : ''}
                {Math.round(signal.impact * 100)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="ai-caveat">{result.caveat}</p>
    </div>
  )
}

export function InsightsCard({ insights }: { insights: InsightsSummary }) {
  const maxActivity = Math.max(1, ...insights.days.map((day) => day.checks + day.fixes + day.aiActions))
  const quiet = insights.totals.checks + insights.totals.fixes + insights.totals.aiActions === 0
  return (
    <section className="card card-pad insights-card">
      <div className="card-head">
        <div className="card-head-title">
          <span className="ic">
            <CheckCircle2 aria-hidden />
          </span>
          <div>
            <h3>Your last 7 days</h3>
            <p>Kept on this PC only. No account, no cloud.</p>
          </div>
        </div>
        <span className="pill">{insights.streakDays > 0 ? `${insights.streakDays}-day streak` : 'No streak yet'}</span>
      </div>
      {quiet ? (
        <p className="muted insights-empty">Check text and apply fixes. Your counts appear here and stay on this PC.</p>
      ) : (
        <div className="insights-grid">
          <div className="insight-bars" aria-hidden>
            {insights.days.map((day) => {
              const total = day.checks + day.fixes + day.aiActions
              const height = Math.max(4, Math.round((total / maxActivity) * 44))
              return (
                <span
                  key={day.date}
                  className={`insight-bar${day.date === insights.days[insights.days.length - 1]?.date ? ' today' : ''}`}
                  style={{ height }}
                  title={`${day.date}: ${day.checks} checks, ${day.fixes} fixes, ${day.aiActions} AI actions`}
                />
              )
            })}
          </div>
          <div className="insight-stats">
            <div>
              <span>Words checked</span>
              <strong>{insights.totals.words.toLocaleString()}</strong>
            </div>
            <div>
              <span>Fixes applied</span>
              <strong>{insights.totals.fixes.toLocaleString()}</strong>
            </div>
            <div>
              <span>AI actions</span>
              <strong>{insights.totals.aiActions.toLocaleString()}</strong>
            </div>
            <div>
              <span>Checks</span>
              <strong>{insights.totals.checks.toLocaleString()}</strong>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
