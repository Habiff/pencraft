// Live field controller. Watches the focused editable control reported by the
// UI Automation sidecar, checks it while the user types (debounced offline
// checks plus a slower AI pass with cancellation), keeps issue positions in
// sync with the screen, and applies single fixes without the clipboard.

import type { AdaptiveFeedback, Issue, LiveIssue, LiveRect, LiveState, LiveStatus, Settings } from '../shared/types'
import { mergeIssues, proofreadWithLlm, type LlmEndpoint } from './engine/llm'
import { configuredEngineFallback, liveProofreadAllowed } from '../shared/configured-engine.mjs'
import { isSuggestionSuppressed } from './engine/adaptive'
import type { LiveFieldClient } from './uia'
import { fixedSentenceText, sentenceIssues } from '../shared/sentence.js'
import { sameExactText } from '../shared/exact-text'
import { normalizeLearnContext } from '../shared/writing'

export interface LiveOfflineResult {
  issues: Issue[]
  languageName: string
}

export interface LiveSessionDeps {
  uia: LiveFieldClient
  getSettings: () => Settings
  checkOffline: (text: string) => Promise<LiveOfflineResult>
  resolveAiEndpoint: () => Promise<LlmEndpoint | null>
  isExtensionCovered: (processName: string) => boolean
  addDictionaryWord: (word: string) => string[]
  onState: (state: LiveState) => void
  /** Called with one accepted or dismissed fix when adaptive learning is enabled. */
  recordFeedback?: (event: AdaptiveFeedback) => void
}

interface ActiveField {
  hwnd: string
  fieldId: string
  controlHwnd: string
  processName: string
  title: string
  text: string
  controlRect: LiveRect
  clipRect: LiveRect
  supportsTextPattern: boolean
  /** Monotonic token for the field and visible suggestion generation. */
  correctionTarget: string
  /** Last rendered suggestion contract, used to invalidate stale cards. */
  correctionContract?: string
}

// Browser windows belong to the extension. Native tracking never attaches to a
// browser process (not the browser UI such as the Chrome omnibox, and not web
// text fields), even while the extension is disconnected.
const NATIVE_EXCLUDED_BROWSER_PROCESSES = new Set([
  'chrome.exe', 'msedge.exe', 'brave.exe', 'firefox.exe', 'opera.exe',
  'vivaldi.exe', 'arc.exe', 'chromium.exe', 'thorium.exe', 'iexplore.exe',
])

function isNativeExcludedBrowser(processName: string): boolean {
  return NATIVE_EXCLUDED_BROWSER_PROCESSES.has(processName.toLowerCase())
}

const OFFLINE_DEBOUNCE_MS = 280
const OFFLINE_IMMEDIATE_MS = 30
const AI_DEBOUNCE_MS = 1050
const MAX_LIVE_CHARS = 20_000

function splitParagraphs(text: string): Array<{ text: string; start: number }> {
  const out: Array<{ text: string; start: number }> = []
  const re = /[^\n]*\n|[^\n]+/g
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    out.push({ text: match[0], start: match.index })
    if (out.length > 400) break
  }
  return out
}

function contextHash(text: string, start: number, end: number): number {
  const ctx = `${text.slice(Math.max(0, start - 10), start)}|${text.slice(end, end + 10)}`
  let hash = 5381
  for (let i = 0; i < ctx.length; i++) hash = ((hash << 5) + hash + ctx.charCodeAt(i)) | 0
  return hash
}

function issueSignature(issue: Issue, text: string): string {
  return `${issue.category}|${issue.original}|${issue.replacement}|${contextHash(text, issue.start, issue.end)}`
}

function rectFrom(value: unknown): LiveRect | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const x = Number(raw.x)
  const y = Number(raw.y)
  const width = Number(raw.width)
  const height = Number(raw.height)
  if (![x, y, width, height].every((n) => Number.isFinite(n)) || width <= 0 || height <= 0) return null
  return { x, y, width, height }
}

export class LiveSession {
  private active: ActiveField | null = null
  private issues: LiveIssue[] = []
  private coreIssues: Issue[] = []
  private aiIssues: Issue[] = []
  private aiText = ''
  private languageName = ''
  private status: LiveStatus = 'clean'
  private aiPending = false
  private aiLabel = ''
  private aiFallback = ''
  private error = ''
  private panelOpen = false
  private activeIssueId: string | null = null
  private dismissed = new Set<string>()
  private paragraphCache = new Map<string, Issue[]>()
  private supportsUnderlines = false
  private lastRectRectsAt = 0
  private rectRetryTimer: ReturnType<typeof setTimeout> | null = null
  private rectRetryCount = 0
  private rectTrailingTimer: ReturnType<typeof setTimeout> | null = null
  private uiaAvailable = false
  private offlineTimer: NodeJS.Timeout | null = null
  private aiTimer: NodeJS.Timeout | null = null
  private aiAbort: AbortController | null = null
  private checkSeq = 0
  private aiRun = 0
  private rectSeq = 0
  private lastAiText = ''
  /** Invalidates stale rendered correction cards across text/field changes. */
  private targetEpoch = 0
  /** Only one native correction may mutate at a time. */
  private correcting = false

  constructor(private readonly deps: LiveSessionDeps) {
    const uia = deps.uia
    uia.on('ready', () => {
      this.uiaAvailable = true
      this.emit()
    })
    uia.on('permission', (payload) => {
      const trusted = payload.trusted === true
      if (trusted !== this.uiaAvailable) {
        this.uiaAvailable = trusted
        if (!trusted) this.clearActive()
        this.emit()
      }
    })
    uia.on('focus_changed', (payload) => this.handleFocus(payload))
    uia.on('text_changed', (payload) => this.handleText(payload))
    uia.on('rect_changed', (payload) => this.handleRect(payload))
    uia.on('blur', () => this.clearActive())
    uia.on('window_hidden', () => this.clearActive())
    uia.on('exit', () => {
      this.uiaAvailable = false
      this.clearActive()
    })
  }

  setAvailable(available: boolean) {
    this.uiaAvailable = available
    this.emit()
  }

  getState(): LiveState {
    const settings = this.deps.getSettings()
    const active = this.active
    return {
      active: Boolean(active),
      available: this.uiaAvailable,
      enabled: settings.liveCheckingEnabled,
      processName: active?.processName ?? '',
      title: active?.title ?? '',
      hwnd: active?.hwnd ?? '',
      languageName: this.languageName,
      issues: this.issues,
      dismissedCount: this.dismissed.size,
      status: active ? this.status : 'clean',
      aiPending: this.aiPending,
      aiLabel: this.aiLabel,
      aiFallback: this.aiFallback,
      error: this.error,
      panelOpen: this.panelOpen,
      activeIssueId: this.activeIssueId,
      sentenceIssueIds: this.sentenceIssueIds(),
      controlRect: active?.controlRect ?? null,
      clipRect: active?.clipRect ?? null,
      correctionTarget: active?.correctionTarget ?? '',
      // The bubble is always shown in a tracked field so people know Pencraft is there.
      showFloatingPill: true,
      showInlineUnderlines: settings.showInlineUnderlines,
      supportsUnderlines: this.supportsUnderlines,
    }
  }

  private emit() {
    this.deps.onState(this.getState())
  }

  private shouldTrack(processName: string): boolean {
    const settings = this.deps.getSettings()
    if (!settings.liveCheckingEnabled) return false
    const proc = processName.toLowerCase()
    if (settings.pausedApps.some((item) => item === proc)) return false
    // The extension owns browsers exclusively; native never duplicates it.
    if (isNativeExcludedBrowser(proc)) return false
    if (this.deps.isExtensionCovered(proc)) return false
    return true
  }

  /* ----------------------------- UIA events ----------------------------- */

  private handleFocus(payload: Record<string, unknown>) {
    const hwnd = typeof payload.hwnd === 'string' ? payload.hwnd : ''
    const processName = typeof payload.processName === 'string' ? payload.processName : ''
    const controlRect = rectFrom(payload.controlRect)
    const clipRect = rectFrom(payload.clipRect) ?? controlRect
    if (!hwnd || !controlRect) return
    if (!this.shouldTrack(processName)) {
      this.clearActive()
      return
    }
    const text = typeof payload.text === 'string' ? payload.text.slice(0, MAX_LIVE_CHARS) : ''
    this.cancelTimers()
    this.active = {
      hwnd,
      fieldId: typeof payload.fieldId === 'string' ? payload.fieldId : '',
      controlHwnd: typeof payload.controlHwnd === 'string' ? payload.controlHwnd : hwnd,
      processName,
      title: typeof payload.title === 'string' ? payload.title : '',
      text,
      controlRect,
      clipRect: clipRect ?? controlRect,
      supportsTextPattern: payload.supportsTextPattern === true,
      correctionTarget: String(++this.targetEpoch),
    }
    this.dismissed.clear()
    this.paragraphCache.clear()
    this.coreIssues = []
    this.aiIssues = []
    this.aiText = ''
    this.lastAiText = ''
    this.aiPending = false
    this.aiLabel = ''
    this.error = ''
    this.activeIssueId = null
    this.languageName = ''
    this.status = 'checking'
    this.emit()
    const seq = ++this.checkSeq
    void this.runOffline(this.active.text, seq)
  }

  private handleText(payload: Record<string, unknown>) {
    const hwnd = typeof payload.hwnd === 'string' ? payload.hwnd : ''
    const act = this.active
    const fieldId = typeof payload.fieldId === 'string' ? payload.fieldId : ''
    if (!act || hwnd !== act.hwnd || (act.fieldId && fieldId !== act.fieldId)) return
    if (!this.shouldTrack(act.processName)) {
      this.clearActive()
      return
    }
    const controlRect = rectFrom(payload.controlRect)
    const clipRect = rectFrom(payload.clipRect)
    if (controlRect) act.controlRect = controlRect
    if (clipRect) act.clipRect = clipRect
    // The sidecar reports the real TextPattern support on every text event. A
    // first read can miss it and later recover; refresh it even when the text is
    // unchanged so underlines are not hidden for the whole field.
    const becameUnderlined = payload.supportsTextPattern === true && !act.supportsTextPattern
    if (payload.supportsTextPattern === true) act.supportsTextPattern = true
    const incoming = typeof payload.text === 'string' ? payload.text.slice(0, MAX_LIVE_CHARS) : ''
    if (incoming === act.text) {
      if (becameUnderlined) this.rebuildIssues()
      return
    }
    act.text = incoming
    act.correctionTarget = String(++this.targetEpoch)
    this.error = ''
    const wasAiPending = this.cancelAi()
    this.cancelOfflineTimer()
    // A suggestion is only valid while its exact source text still sits at its
    // old offsets. Drop anything the edit moved or changed right away so a
    // click on a stale card never applies the wrong span to the new text.
    const stillMatches = (issue: Issue): boolean =>
      issue.start >= 0 && issue.end >= issue.start && issue.end <= incoming.length &&
      incoming.slice(issue.start, issue.end) === issue.original
    const dropped = this.issues.some((issue) => !stillMatches(issue))
    if (dropped) {
      this.coreIssues = this.coreIssues.filter(stillMatches)
      this.aiIssues = this.aiIssues.filter(stillMatches)
      this.issues = this.issues.filter(stillMatches)
      if (this.activeIssueId && !this.issues.some((issue) => issue.id === this.activeIssueId)) this.activeIssueId = null
    }
    const hadStaleAi = this.aiText !== '' && this.aiText !== incoming
    if (hadStaleAi) {
      this.aiText = ''
      this.aiIssues = []
      this.issues = this.issues.filter((issue) => issue.source !== 'ai')
      this.coreIssues = this.coreIssues.filter(stillMatches)
      if (this.activeIssueId && !this.issues.some((issue) => issue.id === this.activeIssueId)) this.activeIssueId = null
    }
    if (wasAiPending || hadStaleAi || dropped) {
      this.status = this.issues.length > 0 ? 'ready' : 'clean'
      this.emit()
    }
    const immediate = /[.!?\n]\s*$/.test(incoming)
    this.scheduleOffline(incoming, immediate ? OFFLINE_IMMEDIATE_MS : OFFLINE_DEBOUNCE_MS)
  }

  private handleRect(payload: Record<string, unknown>) {
    const hwnd = typeof payload.hwnd === 'string' ? payload.hwnd : ''
    const act = this.active
    if (!act || hwnd !== act.hwnd) return
    const fieldId = typeof payload.fieldId === 'string' ? payload.fieldId : ''
    if (act.fieldId && fieldId !== act.fieldId) return
    const controlRect = rectFrom(payload.controlRect)
    const clipRect = rectFrom(payload.clipRect)
    if (!controlRect) return
    const changed =
      controlRect.x !== act.controlRect.x ||
      controlRect.y !== act.controlRect.y ||
      controlRect.width !== act.controlRect.width ||
      controlRect.height !== act.controlRect.height
    const clipChanged =
      Boolean(clipRect) &&
      (clipRect!.x !== act.clipRect.x || clipRect!.y !== act.clipRect.y || clipRect!.width !== act.clipRect.width || clipRect!.height !== act.clipRect.height)
    act.controlRect = controlRect
    if (clipRect) act.clipRect = clipRect
    if (changed || clipChanged) this.emit()
    // Only a moved or resized control needs new underline rectangles. Asking for
    // them on every rect poll cancelled the previous answer as stale and kept the
    // sidecar busy while the text was static.
    if (changed && this.issues.length > 0) {
      const text = act.text
      const now = Date.now()
      const wait = 600 - (now - this.lastRectRectsAt)
      if (wait <= 0) {
        this.lastRectRectsAt = now
        void this.updateRects(text)
      } else if (!this.rectTrailingTimer) {
        // Keep a trailing refresh so a move within the throttle window is not lost.
        this.rectTrailingTimer = setTimeout(() => {
          this.rectTrailingTimer = null
          const liveAct = this.active
          if (liveAct && liveAct.text === text && this.issues.length > 0) {
            this.lastRectRectsAt = Date.now()
            void this.updateRects(text)
          }
        }, wait)
      }
    }
  }

  /* ----------------------------- Checking ----------------------------- */

  private cancelTimers() {
    if (this.rectRetryTimer) clearTimeout(this.rectRetryTimer)
    this.rectRetryTimer = null
    if (this.rectTrailingTimer) clearTimeout(this.rectTrailingTimer)
    this.rectTrailingTimer = null
    this.rectRetryCount = 0
    this.cancelOfflineTimer()
    if (this.aiTimer) clearTimeout(this.aiTimer)
    this.aiTimer = null
    this.aiAbort?.abort()
    this.aiAbort = null
    this.aiPending = false
  }

  private cancelOfflineTimer() {
    if (this.offlineTimer) clearTimeout(this.offlineTimer)
    this.offlineTimer = null
  }

  private cancelAi(): boolean {
    if (this.aiTimer) clearTimeout(this.aiTimer)
    this.aiTimer = null
    this.aiAbort?.abort()
    this.aiAbort = null
    const wasPending = this.aiPending
    this.aiPending = false
    this.aiRun += 1
    return wasPending
  }

  private scheduleOffline(text: string, delay: number) {
    this.cancelOfflineTimer()
    const seq = ++this.checkSeq
    this.offlineTimer = setTimeout(() => {
      this.offlineTimer = null
      void this.runOffline(text, seq)
    }, delay)
  }

  private isCurrent(seq: number, text: string): boolean {
    return seq === this.checkSeq && this.active !== null && this.active.text === text
  }

  /** Lowercased app name that scopes adaptive learning for the tracked field. */
  private learnContext(): string {
    return normalizeLearnContext(this.active?.processName ?? '')
  }

  private recordFeedback(issue: Issue, outcome: 'accepted' | 'dismissed'): void {
    const settings = this.deps.getSettings()
    if (!settings.adaptive?.enabled) return
    if (issue.source !== 'builtin') return
    const context = this.learnContext()
    if (!context || !issue.original.trim() || !this.deps.recordFeedback) return
    try {
      this.deps.recordFeedback({
        context,
        original: issue.original,
        replacement: issue.replacement,
        category: issue.category,
        outcome,
      })
    } catch {
      // Learning must never break accepting or dismissing a fix.
    }
  }

  private applyFilters(issues: Issue[], text: string): Issue[] {
    const settings = this.deps.getSettings()
    const dictionary = new Set(settings.personalDictionary.map((word) => word.toLowerCase()))
    const context = this.learnContext()
    return issues.filter((issue) => {
      if (issue.category === 'Spelling' && dictionary.has(issue.original.trim().toLowerCase())) return false
      if (this.dismissed.has(issueSignature(issue, text))) return false
      if (isSuggestionSuppressed(settings.adaptive, context, issue)) return false
      return issue.start >= 0 && issue.end >= issue.start && issue.end <= text.length
    })
  }

  private rebuildParagraphCache(text: string, issues: Issue[]) {
    const paragraphs = splitParagraphs(text)
    const cache = new Map<string, Issue[]>()
    for (const paragraph of paragraphs) {
      const end = paragraph.start + paragraph.text.length
      const local = issues
        .filter((issue) => issue.start >= paragraph.start && issue.end <= end)
        .map((issue) => ({ ...issue, start: issue.start - paragraph.start, end: issue.end - paragraph.start }))
      if (!cache.has(paragraph.text)) cache.set(paragraph.text, local)
    }
    if (cache.size > 400) return
    this.paragraphCache = cache
  }

  private async runOffline(text: string, seq: number): Promise<void> {
    try {
      let languageName = this.languageName
      let core: Issue[] = []
      const paragraphs = splitParagraphs(text)
      const canUseCache = this.paragraphCache.size > 0 && paragraphs.length > 1 && text.length >= 400
      const changed = canUseCache ? paragraphs.filter((paragraph) => !this.paragraphCache.has(paragraph.text)) : paragraphs
      if (!canUseCache || changed.length === 0 || changed.length > Math.max(2, paragraphs.length / 2)) {
        const result = await this.deps.checkOffline(text)
        if (!this.isCurrent(seq, text)) return
        languageName = result.languageName
        core = result.issues
        this.rebuildParagraphCache(text, result.issues)
      } else {
        // Only re-check paragraphs that are not in the cache (paragraph-relative issues).
        const freshLocal = new Map<string, Issue[]>()
        for (const paragraph of changed) {
          if (!paragraph.text.trim()) {
            freshLocal.set(paragraph.text, [])
            continue
          }
          const result = await this.deps.checkOffline(paragraph.text)
          if (!this.isCurrent(seq, text)) return
          languageName = result.languageName || languageName
          freshLocal.set(
            paragraph.text,
            result.issues.filter((issue) => issue.start >= 0 && issue.end <= paragraph.text.length),
          )
        }
        const nextCache = new Map<string, Issue[]>()
        for (const paragraph of paragraphs) {
          const local = freshLocal.get(paragraph.text) ?? this.paragraphCache.get(paragraph.text) ?? []
          if (!nextCache.has(paragraph.text)) nextCache.set(paragraph.text, local)
          for (const issue of local) {
            core.push({ ...issue, start: issue.start + paragraph.start, end: issue.end + paragraph.start })
          }
        }
        this.paragraphCache = nextCache
      }
      if (!this.isCurrent(seq, text)) return
      this.error = ''
      this.languageName = languageName
      this.coreIssues = core
      this.rebuildIssues()
      this.scheduleAi(text)
    } catch (error) {
      if (!this.isCurrent(seq, text)) return
      this.error = error instanceof Error ? error.message : 'The built-in check failed.'
      this.status = this.issues.length > 0 ? 'ready' : 'error'
      this.emit()
    }
  }

  private rebuildIssues() {
    const act = this.active
    if (!act) return
    const text = act.text
    const ai = this.aiText === text ? this.aiIssues : []
    const merged = this.applyFilters(mergeIssues(this.coreIssues, ai), text).sort(
      (a, b) => a.start - b.start || b.end - a.end - (a.end - a.start),
    )
    this.issues = merged.map((issue) => ({ ...issue, rects: [] }))
    const contract = this.issues.map((issue) =>
      `${issue.id}|${issue.start}|${issue.end}|${issue.original}|${issue.replacement}|${issue.category}|${issue.source}`,
    ).join('\n')
    if (act.correctionContract !== contract) {
      act.correctionContract = contract
      act.correctionTarget = String(++this.targetEpoch)
    }
    this.supportsUnderlines = false
    this.status = this.issues.length > 0 ? 'ready' : this.aiPending ? 'checking' : this.error ? 'error' : 'clean'
    if (this.activeIssueId && !this.issues.some((issue) => issue.id === this.activeIssueId)) {
      this.activeIssueId = null
    }
    this.emit()
    if (this.issues.length > 0) void this.updateRects(text)
  }

  private rectInFlight = false
  private rectQueued: string | null = null

  // Coalesce rectangle requests: the sidecar answers one request at a time.
  // Without this, fast typing queues one get_span_rects request per check and
  // later action requests (focus_field) or hover rects wait behind the queue.
  private async updateRects(text: string) {
    if (this.rectInFlight) {
      this.rectQueued = text
      return
    }
    this.rectInFlight = true
    try {
      await this.updateRectsOnce(text)
    } finally {
      this.rectInFlight = false
      const next = this.rectQueued
      this.rectQueued = null
      if (next !== null && this.active && this.active.text === next) void this.updateRects(next)
    }
  }

  private async updateRectsOnce(text: string) {
    const act = this.active
    if (!act) return
    const seq = ++this.rectSeq
    const settings = this.deps.getSettings()
    if (!settings.showInlineUnderlines || !this.uiaAvailable || !act.supportsTextPattern) {
      this.supportsUnderlines = false
      return
    }
    const current = this.issues
    if (current.length === 0) return
    try {
      const result = await this.deps.uia.getSpanRects(
        current.map((issue) => ({ id: issue.id, start: issue.start, end: issue.end, text: issue.original })),
      )
      if (seq !== this.rectSeq || !this.active || this.active.text !== text) return
      const byId = new Map(result.rects.map((item) => [item.id, item.rects]))
      let any = false
      let matched = 0
      const issueCount = this.issues.length
      this.issues = this.issues.map((issue) => {
        const rects = byId.get(issue.id) ?? []
        if (byId.has(issue.id)) matched += 1
        if (rects.length > 0) any = true
        return { ...issue, rects }
      })
      this.supportsUnderlines = any
      if (any) this.rectRetryCount = 0
      this.emit()
      // If none of the answers matched the current issues (the list was rebuilt
      // while the request was in flight), try again shortly so underlines and
      // repeated corrections do not stay hidden after an action.
      if (!any && issueCount > 0) this.scheduleRectRetry(text)
    } catch {
      // Underlines are optional; the pill and panel still work. Retry briefly.
      this.scheduleRectRetry(text)
    }
  }

  private scheduleRectRetry(text: string) {
    if (this.rectRetryTimer || this.rectRetryCount >= 3) return
    this.rectRetryCount += 1
    this.rectRetryTimer = setTimeout(() => {
      this.rectRetryTimer = null
      if (this.active && this.active.text === text && this.issues.length > 0) void this.updateRects(text)
    }, 700)
  }

  private scheduleAi(text: string) {
    if (this.aiTimer) clearTimeout(this.aiTimer)
    this.aiTimer = null
    const settings = this.deps.getSettings()
    if (!liveProofreadAllowed(settings.engineMode) || !text.trim()) {
      this.aiPending = false
      this.aiFallback = ''
      return
    }
    if (this.lastAiText === text) return
    const run = ++this.aiRun
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null
      void this.runAi(text, run)
    }, AI_DEBOUNCE_MS)
  }

  private async runAi(text: string, run: number) {
    if (!this.active || this.active.text !== text) return
    let endpoint: LlmEndpoint | null = null
    let failure = ''
    try {
      endpoint = await this.deps.resolveAiEndpoint()
    } catch (error) {
      endpoint = null
      failure = error instanceof Error ? error.message : 'The selected engine is not available.'
    }
    if (!this.active || this.active.text !== text || run !== this.aiRun) return
    if (!endpoint) {
      this.aiPending = false
      this.aiLabel = ''
      this.aiFallback = configuredEngineFallback(this.deps.getSettings().engineMode, null, failure)
      this.emit()
      return
    }
    this.aiFallback = ''
    this.aiAbort?.abort()
    const controller = new AbortController()
    this.aiAbort = controller
    this.aiPending = true
    this.aiLabel = endpoint.label
    this.emit()
    try {
      const result = await proofreadWithLlm(text, endpoint, { signal: controller.signal })
      if (controller.signal.aborted || run !== this.aiRun || !this.active || this.active.text !== text) return
      this.aiIssues = result.issues
      this.aiText = text
      this.lastAiText = text
      this.aiPending = false
      this.rebuildIssues()
    } catch (error) {
      if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) return
      if (!this.active || this.active.text !== text) return
      // AI is an extra layer; keep built-in results and stay quiet about transient errors.
      this.aiPending = false
      this.lastAiText = text
      this.emit()
    } finally {
      if (this.aiAbort === controller) this.aiAbort = null
    }
  }

  /* ----------------------------- User actions ----------------------------- */

  private expireStale(act: ActiveField, error: string): { ok: false; error: string } {
    this.paragraphCache.clear()
    const seq = ++this.checkSeq
    void this.runOffline(act.text, seq)
    return { ok: false, error }
  }

  async accept(issueId: string, target = ''): Promise<{ ok: boolean; error?: string; text?: string }> {
    const act = this.active
    const issue = this.issues.find((item) => item.id === issueId)
    if (!act || !issue) return { ok: false, error: 'That fix is no longer available.' }
    if (!target || target !== act.correctionTarget) return { ok: false, error: 'That fix is no longer available. Open it again.' }
    if (this.correcting) return { ok: false, error: 'A correction is already in progress.' }
    if (issue.start < 0 || issue.end < issue.start || issue.end > act.text.length ||
        act.text.slice(issue.start, issue.end) !== issue.original) {
      return this.expireStale(act, 'The text changed. Pencraft will check it again.')
    }
    const originalText = act.text
    const beforeCore = this.coreIssues
    const beforeAi = this.aiIssues
    this.correcting = true
    try {
      const result = await this.deps.uia.replaceSpan({
        start: issue.start,
        end: issue.end,
        expectedText: issue.original,
        expectedFieldText: originalText,
        replacement: issue.replacement,
        fieldId: act.fieldId,
        hwnd: act.hwnd,
        controlHwnd: act.controlHwnd,
      })
      if (!result.ok) {
        if (result.code === 'text_changed' || result.code === 'range_mismatch' || result.code === 'field_changed') {
          this.paragraphCache.clear()
          const seq = ++this.checkSeq
          void this.runOffline(act.text, seq)
        }
        return { ok: false, error: result.error || 'Could not replace the text.' }
      }
      const expectedText = originalText.slice(0, issue.start) + issue.replacement + originalText.slice(issue.end)
      if (!result.text || !sameExactText(result.text, expectedText)) {
        // A success without exact read-back is not success. It may have failed,
        // or a newer user edit may have landed; either way, do not mutate state.
        this.paragraphCache.clear()
        const current = act.text
        const currentDiverged = !sameExactText(current, originalText) && !sameExactText(current, expectedText)
        if (currentDiverged) {
          this.coreIssues = []
          this.aiIssues = []
          this.activeIssueId = null
          this.status = 'checking'
          this.rebuildIssues()
          this.scheduleOffline(current, 30)
          return { ok: false, error: 'The text changed in the editor. Pencraft will check it again.' }
        }
        return { ok: false, error: 'The editor did not confirm the exact correction. Check the text before trying again.' }
      }
      const committed = this.commitEdit(
        act,
        originalText,
        beforeCore,
        beforeAi,
        { start: issue.start, end: issue.end },
        issue.replacement,
        new Set([issue.id]),
      )
      if (committed === null) return { ok: false, error: 'The text changed. Pencraft will check it again.' }
      if (!sameExactText(committed, result.text)) return { ok: false, error: 'The editor did not confirm the exact correction. Try again.' }
      this.recordFeedback(issue, 'accepted')
      return { ok: true, text: committed }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not replace the text.' }
    } finally {
      this.correcting = false
    }
  }

  /**
   * Commit a replacement after the sidecar verified it. The sidecar emits the
   * verified text_changed event before its replace response, so act.text may
   * already hold the new text, still hold the old text, or hold a different
   * external edit. Only the exact expected text counts as success. Remaining
   * issues are re-anchored from the pre-edit snapshot and checked against the
   * read-back text; stale ones are dropped. The fresh offline check then
   * rebuilds the list for the new field revision, and updateRects refreshes
   * the underlines so the next correction can open without retyping.
   */
  private commitEdit(
    act: ActiveField,
    originalText: string,
    beforeCore: Issue[],
    beforeAi: Issue[],
    span: { start: number; end: number },
    replacement: string,
    fixedIds: Set<string>,
  ): string | null {
    const expected = originalText.slice(0, span.start) + replacement + originalText.slice(span.end)
    if (this.active !== act) return null
    const current = act.text
    // The native verifier accepts a CRLF/LF representation change, so the
    // session must use the same equality rule without accepting other edits.
    if (!sameExactText(current, originalText) && !sameExactText(current, expected)) {
      // Another edit landed during the replacement. Do not guess positions.
      this.paragraphCache.clear()
      this.coreIssues = []
      this.aiIssues = []
      this.activeIssueId = null
      this.status = 'checking'
      this.rebuildIssues()
      this.scheduleOffline(current, 30)
      return null
    }
    act.text = expected
    const delta = replacement.length - (span.end - span.start)
    const shift = (item: Issue): Issue => {
      if (item.end <= span.start) return item
      if (item.start >= span.end) return { ...item, start: item.start + delta, end: item.end + delta }
      return item
    }
    const adjust = (list: Issue[]): Issue[] =>
      list
        .filter((item) => !fixedIds.has(item.id) && !(item.start < span.end && item.end > span.start))
        .map(shift)
        .filter((item) =>
          item.start >= 0 && item.end >= item.start && item.end <= expected.length &&
          expected.slice(item.start, item.end) === item.original)
    this.coreIssues = adjust(beforeCore)
    this.aiIssues = adjust(beforeAi)
    this.paragraphCache.clear()
    this.lastAiText = ''
    this.aiText = ''
    this.activeIssueId = null
    this.status = 'checking'
    this.rebuildIssues()
    this.scheduleOffline(expected, 420)
    return expected
  }

  private sentenceIssueIds(): string[] {
    const act = this.active
    const issue = this.activeIssueId ? this.issues.find((item) => item.id === this.activeIssueId) : null
    if (!act || !issue) return []
    return sentenceIssues(act.text, this.issues, issue).issues.map((item) => item.id)
  }

  /** Apply every fix in the active issue's sentence as ONE replacement,
   *  so the host app sees a single edit (one undo step where supported). */
  async acceptSentence(issueId: string, target = ''): Promise<{ ok: boolean; error?: string; count?: number; text?: string }> {
    const act = this.active
    const issue = this.issues.find((item) => item.id === issueId)
    if (!act || !issue) return { ok: false, error: 'That fix is no longer available.' }
    if (!target || target !== act.correctionTarget) return { ok: false, error: 'That fix is no longer available. Open it again.' }
    const { span, issues } = sentenceIssues(act.text, this.issues, issue)
    if (issues.length <= 1) {
      const single = await this.accept(issueId, target)
      return { ...single, count: single.ok ? 1 : 0 }
    }
    if (this.correcting) return { ok: false, error: 'A correction is already in progress.', count: 0 }
    const fresh = span.start >= 0 && span.end <= act.text.length && span.end > span.start &&
      issues.every((item) => item.start >= span.start && item.end <= span.end && item.end > item.start &&
        act.text.slice(item.start, item.end) === item.original)
    if (!fresh) return { ...this.expireStale(act, 'The text changed. Pencraft will check it again.'), count: 0 }
    const replacement = fixedSentenceText(act.text, span, issues)
    const originalText = act.text
    const beforeCore = this.coreIssues
    const beforeAi = this.aiIssues
    this.correcting = true
    try {
      const result = await this.deps.uia.replaceSpan({
        start: span.start,
        end: span.end,
        expectedText: originalText.slice(span.start, span.end),
        expectedFieldText: originalText,
        replacement,
        fieldId: act.fieldId,
        hwnd: act.hwnd,
        controlHwnd: act.controlHwnd,
      })
      if (!result.ok) {
        if (result.code === 'text_changed' || result.code === 'range_mismatch' || result.code === 'field_changed') {
          this.paragraphCache.clear()
          const seq = ++this.checkSeq
          void this.runOffline(act.text, seq)
        }
        return { ok: false, error: result.error || 'Could not replace the text.' }
      }
      const expectedText = originalText.slice(0, span.start) + replacement + originalText.slice(span.end)
      if (!result.text || !sameExactText(result.text, expectedText)) {
        // A success without exact read-back is not success. It may have failed,
        // or a newer user edit may have landed; either way, do not mutate state.
        this.paragraphCache.clear()
        const current = act.text
        const currentDiverged = !sameExactText(current, originalText) && !sameExactText(current, expectedText)
        if (currentDiverged) {
          this.coreIssues = []
          this.aiIssues = []
          this.activeIssueId = null
          this.status = 'checking'
          this.rebuildIssues()
          this.scheduleOffline(current, 30)
          return { ok: false, count: 0, error: 'The text changed in the editor. Pencraft will check it again.' }
        }
        return { ok: false, count: 0, error: 'The editor did not confirm the exact correction. Check the text before trying again.' }
      }
      const committed = this.commitEdit(
        act,
        originalText,
        beforeCore,
        beforeAi,
        span,
        replacement,
        new Set(issues.map((item) => item.id)),
      )
      if (committed === null) return { ok: false, error: 'The text changed. Pencraft will check it again.', count: 0 }
      if (!sameExactText(committed, result.text)) return { ok: false, error: 'The editor did not confirm the exact sentence correction. Try again.', count: 0 }
      for (const item of issues) this.recordFeedback(item, 'accepted')
      return { ok: true, count: issues.length, text: committed }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not replace the text.' }
    } finally {
      this.correcting = false
    }
  }

  dismiss(issueId: string): { ok: boolean } {
    const act = this.active
    const issue = this.issues.find((item) => item.id === issueId)
    if (!act || !issue) return { ok: false }
    this.dismissed.add(issueSignature(issue, act.text))
    this.recordFeedback(issue, 'dismissed')
    this.coreIssues = this.coreIssues.filter((item) => item.id !== issueId)
    this.aiIssues = this.aiIssues.filter((item) => item.id !== issueId)
    if (this.activeIssueId === issueId) this.activeIssueId = null
    this.rebuildIssues()
    return { ok: true }
  }

  addToDictionary(issueId: string): { ok: boolean; error?: string } {
    const issue = this.issues.find((item) => item.id === issueId)
    if (!issue) return { ok: false, error: 'That fix is no longer available.' }
    const word = issue.original.trim()
    if (!word) return { ok: false, error: 'There is no word to add.' }
    this.deps.addDictionaryWord(word)
    this.rebuildIssues()
    return { ok: true }
  }

  /** The full text of the tracked field, for the bubble's AI writer. */
  getActiveText(): string {
    return this.active?.text ?? ''
  }

  setActiveIssue(issueId: string | null) {
    const act = this.active
    const next = issueId && act && this.issues.some((issue) =>
      issue.id === issueId && issue.end <= act.text.length && act.text.slice(issue.start, issue.end) === issue.original,
    ) ? issueId : null
    if (next === this.activeIssueId) return
    this.activeIssueId = next
    this.emit()
  }

  openPanel(): boolean {
    if (!this.active) return false
    this.panelOpen = true
    this.emit()
    return true
  }

  closePanel() {
    if (!this.panelOpen) return
    this.panelOpen = false
    this.emit()
  }

  /* ----------------------- Settings + external state ----------------------- */

  refreshSettings() {
    const act = this.active
    if (!act) {
      // Turning live checking back on with no tracked field should look at the
      // current app right away instead of waiting for the next focus change.
      const settings = this.deps.getSettings()
      if (settings.liveCheckingEnabled && this.uiaAvailable) this.deps.uia.refresh()
      return
    }
    if (!this.shouldTrack(act.processName)) {
      this.clearActive()
      return
    }
    if (this.deps.getSettings().engineMode === 'offline') {
      this.cancelAi()
      this.aiIssues = []
      this.aiText = ''
      this.lastAiText = ''
    } else if (this.aiText !== act.text && !this.aiPending) {
      this.scheduleAi(act.text)
    }
    this.rebuildIssues()
    if (this.deps.getSettings().showInlineUnderlines && this.issues.length > 0 && !this.supportsUnderlines) {
      void this.updateRects(act.text)
    }
  }

  /** Call when extension heartbeats or browser focus change suppression state. */
  handleExternalChange() {
    const act = this.active
    const settings = this.deps.getSettings()
    if (act) {
      if (!this.shouldTrack(act.processName)) this.clearActive()
      else if (settings.showInlineUnderlines && this.issues.length > 0 && !this.supportsUnderlines) {
        void this.updateRects(act.text)
      }
      return
    }
    if (settings.liveCheckingEnabled && this.uiaAvailable) this.deps.uia.refresh()
  }

  clearActive() {
    if (!this.active && !this.panelOpen && this.issues.length === 0) return
    this.cancelTimers()
    this.cancelOfflineTimer()
    this.active = null
    this.issues = []
    this.coreIssues = []
    this.aiIssues = []
    this.aiText = ''
    this.dismissed.clear()
    this.paragraphCache.clear()
    this.panelOpen = false
    this.activeIssueId = null
    this.supportsUnderlines = false
    this.languageName = ''
    this.error = ''
    this.status = 'clean'
    this.emit()
  }

  dispose() {
    this.cancelTimers()
    this.cancelOfflineTimer()
    this.clearActive()
  }
}
