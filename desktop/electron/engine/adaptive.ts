// Opt-in, local-only learning from accepted and dismissed fixes.
//
// Learning is deterministic and explained to the user:
// - nothing is recorded while adaptive learning is off;
// - decisions are grouped per app context and never shared across contexts;
// - after at least three matching decisions, a clear majority (more than twice
//   the opposite count) turns a pair into a learned preference (accepted) or a
//   suppressed suggestion (dismissed);
// - manual style-guide rules always win over learned preferences;
// - nothing here is sent anywhere unless the user runs an AI tool, and then
//   only the short guidance text built below is included in that request.

import type { AdaptiveEntry, AdaptiveFeedback, AdaptiveSettings, IssueCategory, StyleRule } from '../../shared/types'
import {
  ADAPTIVE_MIN_FEEDBACK,
  MAX_ADAPTIVE_COUNT,
  MAX_ADAPTIVE_ENTRIES,
  MAX_ADAPTIVE_TERM,
  adaptiveEffect,
  adaptiveEntryKey,
  normalizeLearnContext,
  sanitizeAdaptiveSettings,
} from '../../shared/writing'

export interface LearnedPreference {
  context: string
  original: string
  replacement: string
  category: IssueCategory
  accepted: number
  dismissed: number
}

export interface SuppressibleIssue {
  original: string
  replacement: string
  category: IssueCategory
}

function cloneAdaptive(adaptive: AdaptiveSettings): AdaptiveSettings {
  return { enabled: adaptive.enabled, entries: adaptive.entries.map((entry) => ({ ...entry })) }
}

/** Drop oldest, least-used entries when the cap is exceeded. Ties break on the entry key. */
function trimEntries(entries: AdaptiveEntry[]): AdaptiveEntry[] {
  if (entries.length <= MAX_ADAPTIVE_ENTRIES) return entries
  const keep = new Set(
    [...entries]
      .sort((a, b) => {
        const score = (b.accepted + b.dismissed) - (a.accepted + a.dismissed)
        if (score !== 0) return score
        if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt
        return adaptiveEntryKey(a).localeCompare(adaptiveEntryKey(b))
      })
      .slice(0, MAX_ADAPTIVE_ENTRIES)
      .map((entry) => adaptiveEntryKey(entry)),
  )
  return entries.filter((entry) => keep.has(adaptiveEntryKey(entry)))
}

/**
 * Record one accepted or dismissed fix. Returns a new settings object; the
 * input is not changed. With adaptive learning off, nothing is recorded.
 */
export function recordAdaptiveFeedback(adaptive: AdaptiveSettings, feedback: AdaptiveFeedback, now = Date.now()): AdaptiveSettings {
  const current = sanitizeAdaptiveSettings(adaptive)
  const next = cloneAdaptive(current)
  if (!next.enabled) return next
  const context = normalizeLearnContext(feedback.context)
  const original = feedback.original.trim().slice(0, MAX_ADAPTIVE_TERM)
  const replacement = feedback.replacement.trim().slice(0, MAX_ADAPTIVE_TERM)
  if (!context || !original || !ALL_CATEGORIES.has(feedback.category)) return next
  const key = adaptiveEntryKey({ context, original, replacement, category: feedback.category })
  let entry = next.entries.find((item) => adaptiveEntryKey(item) === key)
  if (!entry) {
    entry = {
      context,
      original,
      replacement,
      category: feedback.category,
      accepted: 0,
      dismissed: 0,
      updatedAt: Math.max(1, Math.floor(now)),
    }
    next.entries.push(entry)
  }
  if (feedback.outcome === 'accepted') entry.accepted = Math.min(MAX_ADAPTIVE_COUNT, entry.accepted + 1)
  else entry.dismissed = Math.min(MAX_ADAPTIVE_COUNT, entry.dismissed + 1)
  entry.updatedAt = Math.max(1, Math.floor(now))
  next.entries = trimEntries(next.entries)
  return next
}

const ALL_CATEGORIES = new Set<IssueCategory>(['Spelling', 'Grammar', 'Clarity', 'Style', 'Tone'])

/**
 * Learned "use Y instead of X" preferences for one app context, strongest first.
 * Returns nothing while learning is off. Manual style-guide terms always take
 * priority: when the style guide already covers the original wording (in any
 * case), the learned pair is left out so the guide cannot be contradicted.
 */
export function learnedPreferences(
  adaptive: AdaptiveSettings | undefined,
  context: string | undefined,
  styleRules: StyleRule[] | undefined,
): LearnedPreference[] {
  if (!adaptive?.enabled) return []
  const ctx = normalizeLearnContext(context)
  if (!ctx) return []
  const manual = new Set(
    (styleRules ?? [])
      .map((rule) => rule.from.trim().toLowerCase())
      .filter(Boolean),
  )
  return adaptive.entries
    .filter((entry) => {
      if (entry.context !== ctx) return false
      if (adaptiveEffect(entry) !== 'prefer') return false
      if (!entry.replacement.trim()) return false
      if (manual.has(entry.original.trim().toLowerCase())) return false
      return true
    })
    .sort((a, b) => {
      if (b.accepted !== a.accepted) return b.accepted - a.accepted
      const byOriginal = a.original.localeCompare(b.original)
      if (byOriginal !== 0) return byOriginal
      return a.replacement.localeCompare(b.replacement)
    })
    .map((entry) => ({
      context: entry.context,
      original: entry.original,
      replacement: entry.replacement,
      category: entry.category,
      accepted: entry.accepted,
      dismissed: entry.dismissed,
    }))
}

/**
 * True when the user has repeatedly dismissed this exact suggestion
 * (same app context, original, replacement and category) and learning is on.
 * Never hides a different replacement, a different word or another app.
 */
export function isSuggestionSuppressed(
  adaptive: AdaptiveSettings | undefined,
  context: string | undefined,
  issue: SuppressibleIssue,
): boolean {
  if (!adaptive?.enabled) return false
  const ctx = normalizeLearnContext(context)
  if (!ctx) return false
  const original = issue.original.trim().toLowerCase()
  const replacement = issue.replacement.trim().toLowerCase()
  if (!original) return false
  return adaptive.entries.some(
    (entry) =>
      entry.context === ctx &&
      entry.category === issue.category &&
      entry.original.trim().toLowerCase() === original &&
      entry.replacement.trim().toLowerCase() === replacement &&
      adaptiveEffect(entry) === 'suppress',
  )
}

/** A short, plain-language explanation of what one learned entry currently does. */
export function adaptiveEffectLabel(entry: Pick<AdaptiveEntry, 'accepted' | 'dismissed' | 'replacement'>): string {
  const effect = adaptiveEffect(entry)
  if (effect === 'prefer') {
    return entry.replacement.trim() ? 'Used as guidance for AI rewrites in this app' : 'Recorded; deletions are not sent as AI guidance'
  }
  if (effect === 'suppress') return 'Hidden in this app (you dismissed it repeatedly)'
  const needed = Math.max(0, ADAPTIVE_MIN_FEEDBACK - Math.max(entry.accepted, entry.dismissed))
  return needed > 0
    ? `Learning (${needed} more same decisions before it takes effect)`
    : 'Learning (no clear majority yet)'
}

/** JSON the user can copy or save. Contains no text from documents or messages. */
export function exportAdaptiveJson(adaptive: AdaptiveSettings): string {
  const clean = sanitizeAdaptiveSettings(adaptive)
  return JSON.stringify(
    {
      format: 'pencraft-adaptive',
      version: 1,
      enabled: clean.enabled,
      entries: clean.entries,
    },
    null,
    2,
  )
}
