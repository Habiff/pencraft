// Verification harness for adaptive writing preferences and the rewrite safety guard.
// Bundle and run from desktop/:
//   npx esbuild scripts/check-adaptive-safety.ts --bundle --platform=node --format=esm \
//     --outfile=scripts/.check-adaptive-safety.mjs \
//     --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
//   node scripts/.check-adaptive-safety.mjs

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  adaptiveEffectLabel,
  exportAdaptiveJson,
  isSuggestionSuppressed,
  learnedPreferences,
  recordAdaptiveFeedback,
} from '../electron/engine/adaptive'
import { LiveSession } from '../electron/live-session'
import { Store, type KeyCrypto } from '../electron/engine/store'
import { checkRewriteSafety, runWritingTask } from '../electron/engine/writing'
import { WRITING_ACTIONS } from '../shared/writing'
import type { AdaptiveFeedback, AdaptiveSettings, Issue, IssueCategory, Settings } from '../shared/types'

let passed = 0
let failed = 0

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn()
    passed += 1
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}: ${error instanceof Error ? error.stack || error.message : String(error)}`)
  }
}

const crypto: KeyCrypto = {
  encrypt: (value) => `b64:${Buffer.from(value).toString('base64')}`,
  decrypt: (value) => Buffer.from(value.replace(/^b64:/, ''), 'base64').toString('utf8'),
}

function makeSettings(adaptive: AdaptiveSettings): Settings {
  return {
    shortcut: 'CommandOrControl+Shift+Space',
    launchAtLogin: false,
    autoAiOnCapture: false,
    autoDetectLanguage: true,
    defaultLanguage: 'auto',
    enabledLanguages: ['en'],
    engineMode: 'offline',
    lightThreads: 1,
    lightIdleMinutes: 15,
    liveCheckingEnabled: true,
    pausedApps: [],
    pausedUntil: {},
    personalDictionary: [],
    showFloatingPill: true,
    showInlineUnderlines: false,
    tourCompleted: true,
    writingPreferences: { categories: ['Spelling', 'Grammar', 'Clarity', 'Style', 'Tone'], longSentenceWords: 25, goal: 'general' },
    styleRules: [],
    snippets: [],
    voice: { documentTone: 'match', messageTone: 'match', role: '', audience: '', traits: '', sample: '' },
    adaptive,
  }
}

function makeIssue(id: string, original: string, replacement: string, category: IssueCategory, start: number): Issue {
  return { id, start, end: start + original.length, original, replacement, category, note: '', source: 'builtin' }
}

const RECT = { x: 0, y: 0, width: 200, height: 30 }

class FakeUia extends EventEmitter {
  replaceResult: { ok: boolean; code?: string; error?: string; text?: string } = { ok: true }
  replaceCalls: Array<Record<string, unknown>> = []
  async replaceSpan(payload: Record<string, unknown>) {
    this.replaceCalls.push(payload)
    const before = typeof payload.expectedFieldText === 'string' ? payload.expectedFieldText : ''
    const start = Number(payload.start), end = Number(payload.end)
    const replacement = typeof payload.replacement === 'string' ? payload.replacement : ''
    const next = before.slice(0, start) + replacement + before.slice(end)
    return { ...this.replaceResult, text: this.replaceResult.text ?? (this.replaceResult.ok ? next : undefined) }
  }
  async getSpanRects() {
    return { rects: [] }
  }
  refresh() {}
}

function makeSession(options: {
  adaptive: AdaptiveSettings
  replaceResult?: { ok: boolean; code?: string; error?: string }
  recordFeedback?: (event: AdaptiveFeedback) => void
}) {
  const uia = new FakeUia()
  if (options.replaceResult) uia.replaceResult = options.replaceResult
  const settings = makeSettings(options.adaptive)
  const session = new LiveSession({
    uia: uia as any,
    getSettings: () => settings,
    checkOffline: async () => ({ issues: [], languageName: 'English' }),
    resolveAiEndpoint: async () => null,
    isExtensionCovered: () => false,
    addDictionaryWord: () => [],
    onState: () => {},
    recordFeedback: options.recordFeedback,
  })
  return { session, uia, settings, live: session as any }
}

function activeField(processName: string, text: string) {
  return {
    hwnd: 'h1',
    fieldId: 'f1',
    controlHwnd: 'h1',
    processName,
    title: 'Untitled',
    text,
    controlRect: RECT,
    clipRect: RECT,
    supportsTextPattern: false,
    correctionTarget: '1',
  }
}

function targetOf(live: any): string {
  return live.active?.correctionTarget ?? ''
}

const FEEDBACK: AdaptiveFeedback = {
  context: 'Notepad.exe',
  original: 'utilize',
  replacement: 'use',
  category: 'Style',
  outcome: 'accepted',
}

async function main() {
  /* ------------------------- Settings defaults and sanitize ------------------------- */

  await test('adaptive: off by default and invalid input is dropped', () => {
    assert.deepEqual(recordAdaptiveFeedback({ enabled: false, entries: [] }, FEEDBACK), { enabled: false, entries: [] })
    assert.deepEqual(recordAdaptiveFeedback({ enabled: false, entries: [] }, { ...FEEDBACK, outcome: 'dismissed' }), {
      enabled: false,
      entries: [],
    })
  })

  await test('adaptive: records one entry per pair and normalizes the app context', () => {
    let adaptive: AdaptiveSettings = { enabled: true, entries: [] }
    adaptive = recordAdaptiveFeedback(adaptive, FEEDBACK, 1000)
    adaptive = recordAdaptiveFeedback(adaptive, FEEDBACK, 2000)
    adaptive = recordAdaptiveFeedback(adaptive, { ...FEEDBACK, context: '  NOTEPAD.exe ', outcome: 'dismissed' }, 3000)
    adaptive = recordAdaptiveFeedback(adaptive, { ...FEEDBACK, outcome: 'dismissed', category: 'Style' }, 4000)
    assert.equal(adaptive.entries.length, 1)
    const entry = adaptive.entries[0]
    assert.equal(entry.context, 'notepad')
    assert.equal(entry.original, 'utilize')
    assert.equal(entry.replacement, 'use')
    assert.equal(entry.category, 'Style')
    assert.equal(entry.accepted, 2)
    assert.equal(entry.dismissed, 2)
    assert.equal(entry.updatedAt, 4000)
  })

  await test('adaptive: different contexts, replacements and categories stay separate', () => {
    let adaptive: AdaptiveSettings = { enabled: true, entries: [] }
    adaptive = recordAdaptiveFeedback(adaptive, FEEDBACK, 10)
    adaptive = recordAdaptiveFeedback(adaptive, { ...FEEDBACK, context: 'winword' }, 11)
    adaptive = recordAdaptiveFeedback(adaptive, { ...FEEDBACK, replacement: 'apply' }, 12)
    adaptive = recordAdaptiveFeedback(adaptive, { ...FEEDBACK, category: 'Grammar' }, 13)
    assert.equal(adaptive.entries.length, 4)
    assert.deepEqual(
      adaptive.entries.map((item) => [item.context, item.replacement, item.category]).sort(),
      [
        ['notepad', 'apply', 'Style'],
        ['notepad', 'use', 'Grammar'],
        ['notepad', 'use', 'Style'],
        ['winword', 'use', 'Style'],
      ],
    )
  })

  await test('adaptive: empty original or context is ignored; counts cap; input is not mutated', () => {
    const base: AdaptiveSettings = { enabled: true, entries: [] }
    assert.equal(recordAdaptiveFeedback(base, { ...FEEDBACK, original: '   ' }).entries.length, 0)
    assert.equal(recordAdaptiveFeedback(base, { ...FEEDBACK, context: '' }).entries.length, 0)
    assert.equal(base.entries.length, 0)
    const capped: AdaptiveSettings = {
      enabled: true,
      entries: [{ context: 'notepad', original: 'x', replacement: 'y', category: 'Spelling', accepted: 9999, dismissed: 0, updatedAt: 1 }],
    }
    const next = recordAdaptiveFeedback(capped, { ...FEEDBACK, original: 'x', replacement: 'y', category: 'Spelling', outcome: 'accepted' }, 2)
    assert.equal(next.entries[0].accepted, 9999)
    assert.equal(capped.entries[0].accepted, 9999)
  })

  await test('adaptive: sanitize drops invalid entries, removes duplicates and caps at 200', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pencraft-adaptive-sanitize-'))
    try {
      const store = new Store(dir, ['en'], crypto)
      const raw: unknown[] = [
        { context: '', original: 'ghost', replacement: 'x', category: 'Spelling', accepted: 1, dismissed: 0, updatedAt: 1 },
        { context: 'notepad', original: '', replacement: 'x', category: 'Spelling', accepted: 1, dismissed: 0, updatedAt: 1 },
        { context: 'notepad', original: 'badcat', replacement: 'x', category: 'Unknown', accepted: 1, dismissed: 0, updatedAt: 1 },
        { context: 'notepad', original: 'zero', replacement: 'x', category: 'Style', accepted: 0, dismissed: 0, updatedAt: 1 },
        { context: 'Notepad.EXE', original: 'MANY', replacement: 'x', category: 'Style', accepted: 99999, dismissed: -3, updatedAt: -4 },
        { context: 'notepad', original: 'many', replacement: 'X', category: 'Style', accepted: 1, dismissed: 1, updatedAt: 5 },
        null,
      ]
      for (let i = 0; i < 230; i += 1) {
        raw.push({ context: 'notepad', original: `w${i}`, replacement: 'fix', category: 'Spelling', accepted: i + 1, dismissed: 0, updatedAt: i })
      }
      const updated = store.updateSettings({ adaptive: { enabled: true, entries: raw as any } })
      assert.equal(updated.adaptive.entries.length, 200)
      assert.equal(
        updated.adaptive.entries.some((entry) => ['ghost', 'badcat', 'zero'].includes(entry.original)),
        false,
      )
      const deduped = updated.adaptive.entries.filter((entry) => entry.original.toLowerCase() === 'many')
      assert.equal(deduped.length, 1)
      assert.equal(deduped[0].accepted, 9999)
      assert.equal(deduped[0].dismissed, 0)
      assert.equal(deduped[0].updatedAt, 0)
      assert.equal(
        new Set(updated.adaptive.entries.map((entry) => `${entry.context}|${entry.original.toLowerCase()}|${entry.replacement.toLowerCase()}|${entry.category}`)).size,
        200,
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  await test('adaptive: malformed settings are sanitized on load and update', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pencraft-adaptive-'))
    try {
      const store = new Store(dir, ['en'], crypto)
      assert.deepEqual(store.getSettings().adaptive, { enabled: false, entries: [] })
      const updated = store.updateSettings({
        adaptive: {
          enabled: true,
          entries: [
            { context: 'Notepad.exe', original: 'teh', replacement: 'the', category: 'Spelling', accepted: 2, dismissed: 0, updatedAt: 5 },
            { context: 'notepad', original: 'TEH', replacement: 'the', category: 'Spelling', accepted: 99, dismissed: 0, updatedAt: 6 },
            { context: '', original: 'ghost', replacement: 'x', category: 'Spelling', accepted: 1, dismissed: 0, updatedAt: 1 },
            { context: 'notepad', original: 'badcat', replacement: 'x', category: 'Unknown' as any, accepted: 1, dismissed: 0 },
            { context: 'notepad', original: 'zero', replacement: 'x', category: 'Style', accepted: 0, dismissed: 0, updatedAt: 1 },
            { context: 'notepad', original: 'many', replacement: 'x', category: 'Style', accepted: 99999, dismissed: -3, updatedAt: -4 },
            null,
          ],
        } as any,
      })
      assert.equal(updated.adaptive.enabled, true)
      assert.deepEqual(
        updated.adaptive.entries.map((e) => [e.context, e.original, e.accepted, e.dismissed, e.updatedAt]),
        [
          ['notepad', 'teh', 2, 0, 5],
          ['notepad', 'many', 9999, 0, 0],
        ],
      )
      const reloaded = new Store(dir, ['en'], crypto)
      assert.deepEqual(reloaded.getSettings().adaptive, updated.adaptive)
      const bad = reloaded.updateSettings({ adaptive: { enabled: 'yes' as any, entries: 'nope' as any } })
      assert.deepEqual(bad.adaptive, { enabled: false, entries: [] })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  /* ------------------------------- Thresholds ------------------------------- */

  await test('adaptive: effect needs 3 same decisions and more than twice the opposite count', () => {
    const cases: Array<[number, number, string]> = [
      [2, 0, 'neutral'],
      [3, 0, 'prefer'],
      [3, 1, 'prefer'],
      [3, 2, 'neutral'],
      [50, 10, 'prefer'],
      [4, 2, 'neutral'],
      [5, 2, 'prefer'],
      [0, 2, 'neutral'],
      [0, 3, 'suppress'],
      [0, 4, 'suppress'],
      [1, 3, 'suppress'],
      [1, 4, 'suppress'],
      [2, 3, 'neutral'],
      [2, 5, 'suppress'],
    ]
    for (const [accepted, dismissed, expected] of cases) {
      let adaptive: AdaptiveSettings = { enabled: true, entries: [] }
      for (let i = 0; i < accepted; i += 1) adaptive = recordAdaptiveFeedback(adaptive, FEEDBACK, 100 + i)
      for (let i = 0; i < dismissed; i += 1) adaptive = recordAdaptiveFeedback(adaptive, { ...FEEDBACK, outcome: 'dismissed' }, 200 + i)
      const entry = adaptive.entries[0]
      const effect = isSuggestionSuppressed(adaptive, 'notepad', { original: 'utilize', replacement: 'use', category: 'Style' })
        ? 'suppress'
        : learnedPreferences(adaptive, 'notepad', []).length > 0
          ? 'prefer'
          : 'neutral'
      assert.equal(effect, expected, `accepted=${accepted} dismissed=${dismissed}`)
    }
    assert.match(adaptiveEffectLabel({ accepted: 3, dismissed: 0, replacement: 'use' }), /guidance/)
    assert.match(adaptiveEffectLabel({ accepted: 3, dismissed: 0, replacement: '' }), /not sent as AI guidance/)
    assert.match(adaptiveEffectLabel({ accepted: 0, dismissed: 3, replacement: 'x' }), /Hidden/)
    assert.match(adaptiveEffectLabel({ accepted: 1, dismissed: 1, replacement: 'x' }), /Learning/)
  })

  await test('adaptive: learned preferences are per context, strongest first, and the style guide wins', () => {
    const adaptive: AdaptiveSettings = {
      enabled: true,
      entries: [
        { context: 'notepad', original: 'utilize', replacement: 'use', category: 'Style', accepted: 3, dismissed: 0, updatedAt: 1 },
        { context: 'notepad', original: 'very', replacement: '', category: 'Style', accepted: 4, dismissed: 0, updatedAt: 2 },
        { context: 'notepad', original: 'in order to', replacement: 'to', category: 'Clarity', accepted: 6, dismissed: 1, updatedAt: 3 },
        { context: 'notepad', original: 'teh', replacement: 'the', category: 'Spelling', accepted: 2, dismissed: 0, updatedAt: 4 },
        { context: 'winword', original: 'colour', replacement: 'color', category: 'Style', accepted: 7, dismissed: 0, updatedAt: 5 },
        { context: 'notepad', original: 'dismissed', replacement: 'x', category: 'Grammar', accepted: 0, dismissed: 4, updatedAt: 6 },
      ],
    }
    const all = learnedPreferences(adaptive, 'Notepad.exe', [])
    assert.deepEqual(all.map((item) => [item.original, item.replacement]), [
      ['in order to', 'to'],
      ['utilize', 'use'],
    ])
    assert.equal(learnedPreferences(adaptive, 'winword', []).length, 1)
    assert.equal(learnedPreferences(adaptive, 'other', []).length, 0)
    assert.equal(learnedPreferences(adaptive, '', []).length, 0)
    assert.equal(learnedPreferences({ ...adaptive, enabled: false }, 'notepad', []).length, 0)
    assert.equal(learnedPreferences(adaptive, 'notepad', [{ id: '1', from: 'Utilize', to: 'apply', note: '' }]).length, 1)
    const guide = learnedPreferences(adaptive, 'notepad', [{ id: '1', from: 'Utilize', to: 'apply', note: '' }])
    assert.equal(guide[0].original, 'in order to')
  })

  await test('adaptive: suppression needs the exact pair and category in the same context', () => {
    const adaptive: AdaptiveSettings = {
      enabled: true,
      entries: [
        { context: 'notepad', original: 'teh', replacement: 'the', category: 'Spelling', accepted: 0, dismissed: 3, updatedAt: 1 },
        { context: 'winword', original: 'teh', replacement: 'the', category: 'Spelling', accepted: 0, dismissed: 5, updatedAt: 2 },
      ],
    }
    assert.equal(isSuggestionSuppressed(adaptive, 'Notepad.exe', { original: 'Teh', replacement: 'the', category: 'Spelling' }), true)
    assert.equal(isSuggestionSuppressed(adaptive, 'notepad', { original: 'teh', replacement: 'The', category: 'Spelling' }), true)
    assert.equal(isSuggestionSuppressed(adaptive, 'notepad', { original: 'teh', replacement: 'tea', category: 'Spelling' }), false)
    assert.equal(isSuggestionSuppressed(adaptive, 'notepad', { original: 'teh', replacement: 'the', category: 'Grammar' }), false)
    assert.equal(isSuggestionSuppressed(adaptive, 'wordpad', { original: 'teh', replacement: 'the', category: 'Spelling' }), false)
    assert.equal(isSuggestionSuppressed({ ...adaptive, enabled: false }, 'notepad', { original: 'teh', replacement: 'the', category: 'Spelling' }), false)
    assert.equal(isSuggestionSuppressed(adaptive, 'notepad', { original: 'teh', replacement: 'the', category: 'Spelling' }) === false, false)
  })

  await test('adaptive: cap keeps the most-used entries and drops the weakest', () => {
    const entries = []
    for (let i = 0; i < 200; i += 1) {
      entries.push({ context: 'notepad', original: `w${i}`, replacement: 'fix', category: 'Spelling' as const, accepted: 1, dismissed: 0, updatedAt: i + 1 })
    }
    const adaptive: AdaptiveSettings = { enabled: true, entries }
    const next = recordAdaptiveFeedback(
      adaptive,
      { context: 'notepad', original: 'brand-new', replacement: 'new', category: 'Spelling', outcome: 'accepted' },
      9999,
    )
    assert.equal(next.entries.length, 200)
    assert.ok(next.entries.some((entry) => entry.original === 'brand-new'))
    assert.ok(!next.entries.some((entry) => entry.original === 'w0'))
    assert.ok(next.entries.some((entry) => entry.original === 'w1'))
  })

  await test('adaptive: export contains only the sanitized learning data', () => {
    const adaptive: AdaptiveSettings = {
      enabled: true,
      entries: [{ context: 'notepad', original: 'teh', replacement: 'the', category: 'Spelling', accepted: 3, dismissed: 0, updatedAt: 7 }],
    }
    const parsed = JSON.parse(exportAdaptiveJson(adaptive))
    assert.deepEqual(parsed, { format: 'pencraft-adaptive', version: 1, enabled: true, entries: adaptive.entries })
    assert.equal(exportAdaptiveJson({ enabled: false, entries: [{ ...adaptive.entries[0], accepted: 0, dismissed: 0 }] }).includes('teh'), false)
  })

  /* --------------------------------- Store --------------------------------- */

  await test('store: adaptive feedback persists, reloads and ignores decisions while off', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pencraft-adaptive-store-'))
    try {
      const store = new Store(dir, ['en'], crypto)
      const off = store.recordAdaptiveFeedback(FEEDBACK)
      assert.deepEqual(off.entries, [])
      store.updateSettings({ adaptive: { enabled: true, entries: [] } })
      for (let i = 0; i < 3; i += 1) store.recordAdaptiveFeedback(FEEDBACK)
      store.recordAdaptiveFeedback({ ...FEEDBACK, outcome: 'dismissed' })
      const saved = store.getSettings().adaptive
      assert.equal(saved.entries.length, 1)
      assert.equal(saved.entries[0].context, 'notepad')
      assert.equal(saved.entries[0].accepted, 3)
      assert.equal(saved.entries[0].dismissed, 1)
      const reloaded = new Store(dir, ['en'], crypto)
      assert.deepEqual(reloaded.getSettings().adaptive, saved)
      reloaded.updateSettings({ adaptive: { enabled: true, entries: [] } })
      const afterReset = new Store(dir, ['en'], crypto).getSettings().adaptive
      assert.deepEqual(afterReset.entries, [])
      assert.equal(afterReset.enabled, true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  /* ------------------------------ Live session ------------------------------ */

  await test('live: accept, sentence accept and dismiss record feedback only when learning is on', async () => {
    const events: AdaptiveFeedback[] = []
    const { session, live } = makeSession({ adaptive: { enabled: true, entries: [] }, recordFeedback: (event) => events.push(event) })

    live.active = activeField('Notepad.EXE', 'Teh cat jump over.')
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    const jump = makeIssue('i2', 'jump', 'jumps', 'Grammar', 8)
    live.issues = [teh, jump]
    live.coreIssues = [teh, jump]
    assert.equal(session.dismiss('i2').ok, true)
    assert.deepEqual(events, [{ context: 'notepad', original: 'jump', replacement: 'jumps', category: 'Grammar', outcome: 'dismissed' }])

    // Single accept
    events.length = 0
    live.active = activeField('Notepad.exe', 'Teh cat.')
    live.issues = [teh]
    live.coreIssues = [teh]
    const single = await session.accept('i1', targetOf(live))
    assert.equal(single.ok, true)
    assert.deepEqual(events, [{ context: 'notepad', original: 'Teh', replacement: 'The', category: 'Spelling', outcome: 'accepted' }])
    session.dispose()

    // Whole-sentence accept: one replacement, every fixed issue recorded.
    const second = makeSession({ adaptive: { enabled: true, entries: [] }, recordFeedback: (event) => events.push(event) })
    events.length = 0
    second.live.active = activeField('Notepad.exe', 'Teh cat jump over.')
    second.live.issues = [teh, jump]
    second.live.coreIssues = [teh, jump]
    const whole = await second.session.acceptSentence('i1', targetOf(second.live))
    assert.equal(whole.ok, true)
    assert.equal(whole.count, 2)
    assert.equal(second.uia.replaceCalls.length, 1)
    assert.deepEqual(
      events.map((event) => `${event.outcome}:${event.original}->${event.replacement}`).sort(),
      ['accepted:Teh->The', 'accepted:jump->jumps'],
    )
    second.session.dispose()

    // A failed replacement records nothing.
    events.length = 0
    const third = makeSession({
      adaptive: { enabled: true, entries: [] },
      recordFeedback: (event) => events.push(event),
      replaceResult: { ok: false, code: 'text_changed', error: 'The text changed.' },
    })
    third.live.active = activeField('Notepad.exe', 'Teh cat.')
    third.live.issues = [teh]
    third.live.coreIssues = [teh]
    const failed = await third.session.accept('i1', targetOf(third.live))
    assert.equal(failed.ok, false)
    assert.equal(events.length, 0)
    third.session.dispose()
  })

  await test('live: decisions are not recorded while adaptive learning is off', async () => {
    const events: AdaptiveFeedback[] = []
    const { session, live } = makeSession({ adaptive: { enabled: false, entries: [] }, recordFeedback: (event) => events.push(event) })
    live.active = activeField('Notepad.exe', 'Teh cat.')
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    live.issues = [teh]
    live.coreIssues = [teh]
    session.dismiss('i1')
    live.issues = [teh]
    live.coreIssues = [teh]
    await session.accept('i1', targetOf(live))
    assert.equal(events.length, 0)
    session.dispose()
  })

  await test('live: suppressed suggestion is hidden only in its app context and only while learning is on', () => {
    const adaptive: AdaptiveSettings = {
      enabled: true,
      entries: [
        { context: 'notepad', original: 'teh', replacement: 'the', category: 'Spelling', accepted: 0, dismissed: 3, updatedAt: 1 },
      ],
    }
    const { session, live } = makeSession({ adaptive })
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    live.active = activeField('Notepad.exe', 'Teh cat.')
    live.coreIssues = [teh]
    live.rebuildIssues()
    assert.equal(live.issues.length, 0, 'suppressed suggestion should be hidden in notepad')
    live.active = activeField('Winword.exe', 'Teh cat.')
    live.rebuildIssues()
    assert.equal(live.issues.length, 1, 'other apps keep the suggestion')
    const tehRenamed = makeIssue('i1', 'Teh', 'Tea', 'Spelling', 0)
    live.active = activeField('Notepad.exe', 'Teh cat.')
    live.coreIssues = [tehRenamed]
    live.rebuildIssues()
    assert.equal(live.issues.length, 1, 'a different replacement is not suppressed')
    session.dispose()

    const disabled = makeSession({ adaptive: { ...adaptive, enabled: false } })
    disabled.live.active = activeField('Notepad.exe', 'Teh cat.')
    disabled.live.coreIssues = [teh]
    disabled.live.rebuildIssues()
    assert.equal(disabled.live.issues.length, 1, 'learning off means no suppression')
    disabled.session.dispose()
  })

  /* ---------------------------- Rewrite safety ---------------------------- */

  const SOURCE =
    'Invoice INV-2026-014 for $1,250.50 (12% late fee) is due on December 24, 2026. Email ada@example.com or visit https://example.com/inv?id=7. Project "Atlas Phase Two" starts at 09:30 on 2026-12-31 with 3 owners and SKU_123.'
  const SAFE_REWRITE =
    'Please pay invoice INV-2026-014 for $1,250.50 plus a 12% late fee by December 24, 2026. Questions? Email ada@example.com or see https://example.com/inv?id=7. "Atlas Phase Two" begins at 09:30 on 2026-12-31 with 3 owners and SKU_123.'

  await test('safety: a rewrite that keeps every protected detail passes', () => {
    const result = checkRewriteSafety(SOURCE, SAFE_REWRITE, 'improve')
    assert.equal(result.ok, true, result.message)
    assert.equal(result.message, '')
  })

  await test('safety: changed or dropped amounts, dates, links, emails, identifiers, acronyms and quotes fail', () => {
    const cases: Array<[string, string, string]> = [
      [SOURCE.replace('$1,250.50', '$1,200.50'), 'improve', '$1,250.50'],
      [SOURCE.replace('December 24, 2026', 'December 25, 2026'), 'improve', 'December 24, 2026'],
      [SOURCE.replace('ada@example.com', 'bob@example.com'), 'improve', 'ada@example.com'],
      [SOURCE.replace('https://example.com/inv?id=7', 'https://example.com/inv?id=8'), 'improve', 'https://example.com/inv?id=7'],
      [SOURCE.replace('SKU_123', 'SKU_124'), 'improve', 'SKU_123'],
      [SOURCE.replace('INV-2026-014', 'INV-2026-015'), 'improve', 'INV-2026-014'],
      [SOURCE.replace('"Atlas Phase Two"', 'Atlas'), 'improve', 'Atlas Phase Two'],
    ]
    for (const [output, action, needle] of cases) {
      const result = checkRewriteSafety(SOURCE, output, action as any)
      assert.equal(result.ok, false, `expected failure for ${needle}`)
      assert.ok(result.message.includes(needle), `expected ${needle} in: ${result.message}`)
      assert.match(result.message, /protected details/)
      assert.match(result.message, /Nothing was changed/)
    }
    const acronym = checkRewriteSafety('NASA launched 2 rockets.', 'Nasa launched 2 rockets.', 'improve')
    assert.equal(acronym.ok, false)
    assert.ok(acronym.missing.some((item) => item.includes('NASA')))
    // Ordinary quoted words are not facts and may be edited normally.
    assert.equal(checkRewriteSafety('He said "hello" to me.', 'He greeted me.', 'improve').ok, true)
    assert.equal(checkRewriteSafety('We met the "Atlas Team" today.', 'We met the team today.', 'improve').ok, false)
    // Numbers, links, emails and identifiers changing in a protected rewrite all fail.
    const numbers = checkRewriteSafety('The total is 4 items at $19.99.', 'The total is 5 items at $19.99.', 'professional')
    assert.equal(numbers.ok, false)
    assert.ok(numbers.missing.some((item) => item.includes('4')))
    assert.ok(numbers.added.some((item) => item.includes('5')))
  })

  await test('safety: adding an invented figure or number in a rewrite fails; formatting commas is fine', () => {
    const added = checkRewriteSafety('The fee is 10%.', 'The fee is 10%, plus a 5% service charge.', 'concise')
    assert.equal(added.ok, false)
    assert.ok(added.added.some((item) => item.includes('5%')))
    const formatted = checkRewriteSafety('The total is $1,250.', 'The total is $1250.', 'improve')
    assert.equal(formatted.ok, true, formatted.message)
  })

  await test('safety: translation may localize numbers and dates but must keep figures, links and emails', () => {
    const source = 'Invoice 123 for $45.00 is due on December 24, 2026. See https://example.com/pay or email ada@example.com.'
    const translated = 'La facture 123 de 45,00 $ est due le 24 décembre 2026. Voir https://example.com/pay ou écrivez à ada@example.com.'
    const ok = checkRewriteSafety(source, translated, 'translate')
    assert.equal(ok.ok, true, ok.message)
    const lostEmail = checkRewriteSafety(source, translated.replace(' ada@example.com', ''), 'translate')
    assert.equal(lostEmail.ok, false)
    assert.ok(lostEmail.missing.some((item) => item.includes('ada@example.com')))
    const changedAmount = checkRewriteSafety(source, translated.replace('45,00', '46,00'), 'translate')
    assert.equal(changedAmount.ok, false)
    assert.ok(changedAmount.message.includes('$45.00'))
  })

  await test('safety: condensing actions allow dropping facts but reject invented amounts, percentages, dates and links', () => {
    const source = 'Revenue grew 12% to $4.2 million in 2026. Read https://example.com/report.'
    const ok = checkRewriteSafety(source, 'Revenue grew 12% to $4.2 million.', 'summarize')
    assert.equal(ok.ok, true, ok.message)
    const dropped = checkRewriteSafety(source, 'Revenue grew strongly.', 'bullets')
    assert.equal(dropped.ok, true, dropped.message)
    const inventedPercent = checkRewriteSafety(source, 'Revenue grew 15% to $4.2 million.', 'summarize')
    assert.equal(inventedPercent.ok, false)
    assert.ok(inventedPercent.added.some((item) => item.includes('15%')))
    assert.match(inventedPercent.message, /invented/)
    const inventedAmount = checkRewriteSafety(source, 'Revenue grew 12% to $9.9 million.', 'meeting')
    assert.equal(inventedAmount.ok, false)
    assert.ok(inventedAmount.added.some((item) => item.includes('$9.9')))
    const inventedDate = checkRewriteSafety('We met on Monday.', 'We met on Monday, January 5, 2027.', 'summarize')
    assert.equal(inventedDate.ok, false)
    const allowed = checkRewriteSafety('Total is 10 units.', 'Total 10 units; budget $900.', 'summarize', 'Mention the $900 budget.')
    assert.equal(allowed.ok, true, allowed.message)
  })

  await test('safety: generative tools and Custom are not blocked by the rewrite guard', () => {
    const source = 'Our budget is $500 and 3 people agreed.'
    for (const action of ['draft', 'reply', 'email', 'continue', 'title', 'outline', 'brainstorm', 'explain', 'react', 'grade', 'custom'] as const) {
      const result = checkRewriteSafety(source, 'A completely new answer with $900 and 12 people.', action)
      assert.equal(result.ok, true, `${action}: ${result.message}`)
    }
  })

  await test('safety: every action key is covered and empty input passes', () => {
    for (const action of WRITING_ACTIONS) {
      assert.equal(checkRewriteSafety('', 'anything', action.key).ok, true)
      assert.equal(checkRewriteSafety('anything', '   ', action.key).ok, true)
    }
  })

  /* ----------------------- Writing prompts + integration ----------------------- */

  let nextReply = 'ok'
  const captures: Array<{ body: any }> = []
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(chunk as Buffer))
    req.on('end', () => {
      let body: any = null
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        body = null
      }
      captures.push({ body })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ choices: [{ message: { content: nextReply } }], usage: { total_tokens: 20 } }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const endpoint = {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    model: 'test-model',
    apiKey: 'key-1',
    label: 'Test AI',
    authStyle: 'api-key' as const,
  }
  const lastSystem = () => String(captures[captures.length - 1]?.body?.messages?.[0]?.content ?? '')

  const adaptive: AdaptiveSettings = {
    enabled: true,
    entries: [
      { context: 'notepad', original: 'utilize', replacement: 'use', category: 'Style', accepted: 4, dismissed: 0, updatedAt: 1 },
      { context: 'notepad', original: 'colour', replacement: 'color', category: 'Spelling', accepted: 3, dismissed: 0, updatedAt: 2 },
      { context: 'winword', original: 'centre', replacement: 'center', category: 'Spelling', accepted: 5, dismissed: 0, updatedAt: 3 },
      { context: 'notepad', original: 'teh', replacement: 'the', category: 'Spelling', accepted: 0, dismissed: 4, updatedAt: 4 },
    ],
  }

  await test('writing: learned preferences from the same app context reach the prompt', async () => {
    nextReply = 'We use colour well.'
    await runWritingTask(endpoint, {
      action: 'improve',
      text: 'We utilize colour well.',
      learnContext: 'Notepad.exe',
      adaptive,
    })
    const system = lastSystem()
    assert.ok(system.includes('Use "use" instead of "utilize"'), system)
    assert.ok(system.includes('Use "color" instead of "colour"'), system)
    assert.ok(!system.includes('centre'), 'other app context must not leak')
    assert.ok(!system.includes('"teh"'), 'suppressed entries are not sent as guidance')
    assert.ok(system.includes('accepted 4 times'))
  })

  await test('writing: manual style guide takes priority over learned preferences', async () => {
    nextReply = 'We apply tools.'
    await runWritingTask(endpoint, {
      action: 'improve',
      text: 'We utilize tools.',
      learnContext: 'notepad',
      adaptive,
      styleRules: [{ id: 'r1', from: 'utilize', to: 'apply', note: '' }],
    })
    const system = lastSystem()
    assert.ok(system.includes('Use "apply" instead of "utilize".'), system)
    assert.ok(!system.includes('Use "use" instead of "utilize"'), system)
  })

  await test('writing: learned guidance is absent when learning is off or no context is given', async () => {
    nextReply = 'We use tools.'
    await runWritingTask(endpoint, { action: 'improve', text: 'We utilize tools.', learnContext: 'notepad', adaptive: { ...adaptive, enabled: false } })
    assert.ok(!lastSystem().includes('instead of "utilize"'))
    await runWritingTask(endpoint, { action: 'improve', text: 'We utilize tools.', adaptive })
    assert.ok(!lastSystem().includes('instead of "utilize"'))
    await runWritingTask(endpoint, { action: 'improve', text: 'We utilize tools.', learnContext: 'notepad', adaptive, compact: true })
    assert.ok(lastSystem().includes('Use "use" instead of "utilize"'))
  })

  await test('writing: runWritingTask rejects a rewrite that changes a protected detail', async () => {
    nextReply = 'Invoice 42 costs $29.99. It is due on 2027-01-05.'
    await assert.rejects(
      () =>
        runWritingTask(endpoint, {
          action: 'improve',
          text: 'Invoice 42 costs $19.99 and is due on 2027-01-05.',
        }),
      (error: unknown) =>
        error instanceof Error && /protected details/.test(error.message) && error.message.includes('$19.99') && error.message.includes('Nothing was changed'),
    )
    nextReply = 'Invoice 42 costs $19.99. It is due on 2027-01-05.'
    const ok = await runWritingTask(endpoint, {
      action: 'improve',
      text: 'Invoice 42 costs $19.99 and is due on 2027-01-05.',
    })
    assert.equal(ok.text, nextReply)
  })

  await test('writing: existing tools without protected details still pass through', async () => {
    nextReply = 'A clean, short sentence.'
    const result = await runWritingTask(endpoint, { action: 'concise', text: 'This is a sentence that is quite short already.' })
    assert.equal(result.text, nextReply)
    nextReply = '1. Title one\n2. Title two'
    const titles = await runWritingTask(endpoint, { action: 'title', text: 'Quarterly report' })
    assert.equal(titles.text, nextReply)
  })

  server.close()
  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

void main()
