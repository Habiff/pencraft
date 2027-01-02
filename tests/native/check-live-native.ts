// SYNTHETIC HARNESS for the Windows live-card stale-target guards and the
// focus-restore source invariants. This does not run Windows, UI Automation,
// Electron or the installer. It exercises LiveSession with a stub UiaClient
// and reads the Windows sources as text.
//
// Bundle and run from desktop/:
//   npx esbuild ../tests/native/check-live-native.ts --bundle --platform=node --format=esm \
//     --outfile=scripts/.check-live-native.mjs \
//     --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
//   node scripts/.check-live-native.mjs
// Or from the repository root with `node scripts/run-tests.mjs` after the suite
// is registered there.

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { LiveSession } from '../../desktop/electron/live-session'
import type { AdaptiveSettings, Issue, IssueCategory, Settings } from '../../desktop/shared/types'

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
  replaceCalls: Array<{ start: number; end: number; expectedText: string; replacement: string; fieldId?: string; hwnd?: string; controlHwnd?: string; expectedFieldText: string }> = []
  rectCalls: Array<Array<{ id: string; start: number; end: number; text?: string }>> = []
  rects: Array<{ id: string; rects: Array<{ x: number; y: number; width: number; height: number }> }> = []
  async replaceSpan(payload: { start: number; end: number; expectedText: string; replacement: string; fieldId?: string; hwnd?: string; controlHwnd?: string; expectedFieldText: string }) {
    this.replaceCalls.push(payload)
    const next = payload.expectedFieldText.slice(0, payload.start) + payload.replacement + payload.expectedFieldText.slice(payload.end)
    return { ...this.replaceResult, text: this.replaceResult.ok ? (this.replaceResult.text ?? next) : this.replaceResult.text }
  }
  async getSpanRects(spans: Array<{ id: string; start: number; end: number; text?: string }>) {
    this.rectCalls.push(spans)
    return { rects: this.rects }
  }
  refresh() {}
}

function makeSession() {
  const uia = new FakeUia()
  const settings = makeSettings({ enabled: false, entries: [] })
  const session = new LiveSession({
    uia: uia as any,
    getSettings: () => settings,
    checkOffline: async () => ({ issues: [], languageName: 'English (US)' }),
    resolveAiEndpoint: async () => null,
    isExtensionCovered: () => false,
    addDictionaryWord: () => [],
    onState: () => {},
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
    supportsTextPattern: true,
    correctionTarget: '1',
  }
}

function textChange(text: string) {
  return { hwnd: 'h1', fieldId: 'f1', processName: 'Notepad.exe', text, controlRect: RECT, clipRect: RECT, supportsTextPattern: true }
}

function targetOf(live: any): string {
  return live.active?.correctionTarget ?? ''
}

function findSource(relativeToDesktop: string): string {
  // Test-only override so the focus regression can be run against the old
  // Program.cs to prove it fails before the fix and passes after.
  if (relativeToDesktop === 'sidecar/PencraftUia/Program.cs' && process.env.PENCRAFT_PROGRAM_CS) {
    return readFileSync(process.env.PENCRAFT_PROGRAM_CS, 'utf8')
  }
  const candidates = [
    resolve(process.cwd(), relativeToDesktop),
    resolve(process.cwd(), 'desktop', relativeToDesktop),
    resolve(process.cwd(), '..', relativeToDesktop),
  ]
  const found = candidates.find((candidate) => existsSync(candidate))
  if (!found) throw new Error(`Run from desktop/ or the repository root: ${relativeToDesktop} was not found.`)
  // Source assertions must be portable across Windows CRLF and Unix LF
  // checkouts. Normalize once here rather than weakening individual checks.
  return readFileSync(found, 'utf8').replace(/\r\n/g, '\n')
}

function between(source: string, start: string, end: string, label: string): string {
  const from = source.indexOf(start)
  assert.ok(from >= 0, `${label}: start marker not found: ${start}`)
  const to = source.indexOf(end, from + start.length)
  assert.ok(to > from, `${label}: end marker not found: ${end}`)
  return source.slice(from, to)
}

async function main() {
  /* ----------------------------- LiveSession ----------------------------- */

  await test('native-session: accept sends the exact span for a matching issue', async () => {
    const { session, uia, live } = makeSession()
    live.active = activeField('Notepad.exe', 'Teh cat.')
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    live.issues = [teh]
    live.coreIssues = [teh]
    const result = await session.accept('i1', targetOf(live))
    assert.equal(result.ok, true, result.error)
    assert.equal(result.text, 'The cat.')
    assert.deepEqual(uia.replaceCalls, [{ start: 0, end: 3, expectedText: 'Teh', expectedFieldText: 'Teh cat.', replacement: 'The', fieldId: 'f1', hwnd: 'h1', controlHwnd: 'h1' }])
    assert.equal(live.active.text, 'The cat.')
    assert.equal(live.issues.length, 0)
    session.dispose()
  })

  await test('native-session: accept rejects a stale issue and does not call replaceSpan', async () => {
    const changed = makeSession()
    changed.live.active = activeField('Notepad.exe', 'Tah cat.')
    const staleChanged = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    changed.live.issues = [staleChanged]
    changed.live.coreIssues = [staleChanged]
    const changedResult = await changed.session.accept('i1', targetOf(changed.live))
    assert.equal(changedResult.ok, false)
    assert.match(changedResult.error ?? '', /text changed/i)
    assert.equal(changed.uia.replaceCalls.length, 0)
    assert.equal(changed.live.active.text, 'Tah cat.')
    changed.session.dispose()

    const moved = makeSession()
    moved.live.active = activeField('Notepad.exe', 'X Teh cat.')
    const staleMoved = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    moved.live.issues = [staleMoved]
    moved.live.coreIssues = [staleMoved]
    const movedResult = await moved.session.accept('i1', targetOf(moved.live))
    assert.equal(movedResult.ok, false)
    assert.match(movedResult.error ?? '', /text changed/i)
    assert.equal(moved.uia.replaceCalls.length, 0)
    moved.session.dispose()
  })

  await test('native-session: acceptSentence sends one span for a fresh sentence', async () => {
    const { session, uia, live } = makeSession()
    live.active = activeField('Notepad.exe', 'Teh cat jump.')
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    const jump = makeIssue('i2', 'jump', 'jumps', 'Grammar', 8)
    live.issues = [teh, jump]
    live.coreIssues = [teh, jump]
    const result = await session.acceptSentence('i1', targetOf(live))
    assert.equal(result.ok, true, result.error)
    assert.equal(result.count, 2)
    assert.equal(result.text, 'The cat jumps.')
    assert.equal(uia.replaceCalls.length, 1)
    assert.deepEqual(uia.replaceCalls[0], { start: 0, end: 13, expectedText: 'Teh cat jump.', expectedFieldText: 'Teh cat jump.', replacement: 'The cat jumps.', fieldId: 'f1', hwnd: 'h1', controlHwnd: 'h1' })
    assert.equal(live.active.text, 'The cat jumps.')
    session.dispose()
  })

  await test('native-session: acceptSentence rejects stale sentence spans and does not call replaceSpan', async () => {
    const changed = makeSession()
    changed.live.active = activeField('Notepad.exe', 'Tah cat jump.')
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    const jump = makeIssue('i2', 'jump', 'jumps', 'Grammar', 8)
    changed.live.issues = [teh, jump]
    changed.live.coreIssues = [teh, jump]
    const changedResult = await changed.session.acceptSentence('i1', targetOf(changed.live))
    assert.equal(changedResult.ok, false)
    assert.equal(changedResult.count, 0)
    assert.match(changedResult.error ?? '', /text changed/i)
    assert.equal(changed.uia.replaceCalls.length, 0)
    assert.equal(changed.live.active.text, 'Tah cat jump.')
    changed.session.dispose()

    const moved = makeSession()
    moved.live.active = activeField('Notepad.exe', 'X Teh cat jump.')
    moved.live.issues = [teh, jump]
    moved.live.coreIssues = [teh, jump]
    const movedResult = await moved.session.acceptSentence('i1', targetOf(moved.live))
    assert.equal(movedResult.ok, false)
    assert.equal(movedResult.count, 0)
    assert.match(movedResult.error ?? '', /text changed/i)
    assert.equal(moved.uia.replaceCalls.length, 0)
    moved.session.dispose()
  })

  await test('native-session: verified text_changed before the replace response keeps exact state and remaining issues', async () => {
    const { session, uia, live } = makeSession()
    live.active = activeField('Notepad.exe', 'Teh cat. Then teh dog.')
    const first = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    const second = makeIssue('i2', 'teh', 'the', 'Spelling', 14)
    live.issues = [first, second]
    live.coreIssues = [first, second]
    const originalReplace = uia.replaceSpan.bind(uia)
    uia.replaceSpan = async (payload: any) => {
      const result = await originalReplace(payload) as any
      const current = live.active.text
      const nextText = current.slice(0, payload.start) + payload.replacement + current.slice(payload.end)
      // The sidecar emits the verified text_changed event before its response.
      live.active.text = nextText
      uia.emit('text_changed', { hwnd: 'h1', fieldId: 'f1', controlHwnd: 'h1', processName: 'Notepad.exe', text: nextText, controlRect: RECT, clipRect: RECT, supportsTextPattern: true })
      return { ok: true, text: nextText }
    }
    const result = await session.acceptSentence('i1', targetOf(live))
    assert.equal(result.ok, true, result.error)
    assert.equal(result.text, 'The cat. Then teh dog.')
    assert.equal(live.active.text, 'The cat. Then teh dog.')
    assert.equal(live.issues.length, 1)
    assert.equal(live.issues[0].original, 'teh')
    assert.equal(live.issues[0].start, 14)
    assert.equal(live.issues[0].end, 17)
    session.dispose()
  })

  await test('native-session: an external edit during accept is rejected with no second write or feedback', async () => {
    const feedback: string[] = []
    const uia = new FakeUia()
    const session = new LiveSession({
      uia: uia as any, getSettings: () => makeSettings({ enabled: false, entries: [] }),
      checkOffline: async () => ({ issues: [], languageName: 'English (US)' }),
      resolveAiEndpoint: async () => null, isExtensionCovered: () => false, addDictionaryWord: () => [],
      onState: () => {}, recordFeedback: event => feedback.push(event.outcome),
    })
    const live = session as any
    live.active = activeField('Notepad.exe', 'Teh cat.')
    const issue = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    live.issues = [issue]
    live.coreIssues = [issue]
    let replacementCalls = 0
    uia.replaceSpan = async () => {
      replacementCalls += 1
      const current = 'The cat. User edit.'
      live.active.text = current
      uia.emit('text_changed', { hwnd: 'h1', fieldId: 'f1', controlHwnd: 'h1', processName: 'Notepad.exe', text: current, controlRect: RECT, clipRect: RECT, supportsTextPattern: true })
      return { ok: true, text: current }
    }
    const result = await session.accept('i1', targetOf(live))
    assert.equal(result.ok, false)
    assert.match(result.error ?? '', /text changed/i)
    assert.equal(live.active.text, 'The cat. User edit.')
    assert.equal(replacementCalls, 1)
    assert.deepEqual(live.issues, [])
    assert.equal(live.activeIssueId, null)
    assert.deepEqual(feedback, [])
    session.dispose()
  })

  await test('native-session: an external edit during replace is rejected, not guessed', async () => {
    const { session, uia, live } = makeSession()
    live.active = activeField('Notepad.exe', 'Teh cat. Then teh dog.')
    const first = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    const second = makeIssue('i2', 'teh', 'the', 'Spelling', 14)
    live.issues = [first, second]
    live.coreIssues = [first, second]
    uia.replaceSpan = async () => {
      const nextText = 'The cat. Then teh dog. X'
      live.active.text = nextText
      uia.emit('text_changed', { hwnd: 'h1', fieldId: 'f1', controlHwnd: 'h1', processName: 'Notepad.exe', text: nextText, controlRect: RECT, clipRect: RECT, supportsTextPattern: true })
      return { ok: true, text: nextText }
    }
    const result = await session.acceptSentence('i1', targetOf(live))
    assert.equal(result.ok, false)
    assert.match(result.error ?? '', /text changed/i)
    assert.equal(live.active.text, 'The cat. Then teh dog. X')
    session.dispose()
  })

  await test('native-session: supportsTextPattern recovery refreshes underlines for unchanged text', async () => {
    const { session, uia, settings, live } = makeSession()
    settings.showInlineUnderlines = true
    live.uiaAvailable = true
    live.active = activeField('Notepad.exe', 'Teh cat.')
    live.active.supportsTextPattern = false
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    live.issues = [teh]
    live.coreIssues = [teh]
    uia.rects = [{ id: 'i1', rects: [RECT] }]
    live.handleText({ hwnd: 'h1', fieldId: 'f1', text: 'Teh cat.', supportsTextPattern: true, controlRect: RECT, clipRect: RECT })
    await new Promise((resolve) => setTimeout(resolve, 25))
    assert.equal(live.active.supportsTextPattern, true)
    assert.equal(uia.rectCalls.length, 1)
    assert.equal(live.issues[0].rects.length, 1)
    session.dispose()
  })

  await test('native-session: acceptSentence falls back to accept for one issue and rejects stale text', async () => {
    const fresh = makeSession()
    fresh.live.active = activeField('Notepad.exe', 'Teh cat.')
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    fresh.live.issues = [teh]
    fresh.live.coreIssues = [teh]
    const freshResult = await fresh.session.acceptSentence('i1', targetOf(fresh.live))
    assert.equal(freshResult.ok, true, freshResult.error)
    assert.equal(freshResult.count, 1)
    assert.equal(fresh.uia.replaceCalls.length, 1)
    fresh.session.dispose()

    const stale = makeSession()
    stale.live.active = activeField('Notepad.exe', 'X Teh cat.')
    stale.live.issues = [makeIssue('i1', 'Teh', 'The', 'Spelling', 0)]
    stale.live.coreIssues = [makeIssue('i1', 'Teh', 'The', 'Spelling', 0)]
    const staleResult = await stale.session.acceptSentence('i1', targetOf(stale.live))
    assert.equal(staleResult.ok, false)
    assert.equal(staleResult.count, 0)
    assert.match(staleResult.error ?? '', /text changed/i)
    assert.equal(stale.uia.replaceCalls.length, 0)
    stale.session.dispose()
  })

  await test('native-session: handleText drops issues whose original text moved or changed and clears the active issue', async () => {
    const moved = makeSession()
    moved.live.active = activeField('Notepad.exe', 'Teh cat.')
    const tehMoved = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    moved.live.issues = [tehMoved]
    moved.live.coreIssues = [tehMoved]
    moved.live.activeIssueId = 'i1'
    moved.uia.emit('text_changed', textChange('X Teh cat.'))
    assert.equal(moved.live.active.text, 'X Teh cat.')
    assert.deepEqual(moved.live.issues, [])
    assert.deepEqual(moved.live.coreIssues, [])
    assert.equal(moved.live.getState().activeIssueId, null)
    moved.session.dispose()

    const changed = makeSession()
    changed.live.active = activeField('Notepad.exe', 'Teh cat.')
    const tehChanged = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    changed.live.issues = [tehChanged]
    changed.live.coreIssues = [tehChanged]
    changed.live.activeIssueId = 'i1'
    changed.uia.emit('text_changed', textChange('Tah cat.'))
    assert.equal(changed.live.active.text, 'Tah cat.')
    assert.deepEqual(changed.live.issues, [])
    assert.deepEqual(changed.live.coreIssues, [])
    assert.equal(changed.live.getState().activeIssueId, null)
    changed.session.dispose()
  })

  await test('native-session: handleText keeps an issue whose span is unchanged', async () => {
    const { session, uia, live } = makeSession()
    live.active = activeField('Notepad.exe', 'Teh cat.')
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    live.issues = [teh]
    live.coreIssues = [teh]
    live.activeIssueId = 'i1'
    uia.emit('text_changed', textChange('Teh cat!'))
    assert.equal(live.active.text, 'Teh cat!')
    assert.equal(live.issues.length, 1)
    assert.equal(live.issues[0].id, 'i1')
    assert.equal(live.getState().activeIssueId, 'i1')
    session.dispose()
  })

  await test('native-session: setActiveIssue accepts a valid id and rejects a stale id', async () => {
    const { session, live } = makeSession()
    live.active = activeField('Notepad.exe', 'Teh cat.')
    const teh = makeIssue('i1', 'Teh', 'The', 'Spelling', 0)
    live.issues = [teh]
    live.coreIssues = [teh]
    session.setActiveIssue('i1')
    assert.equal(session.getState().activeIssueId, 'i1')
    session.setActiveIssue(null)
    assert.equal(session.getState().activeIssueId, null)

    const stale = makeSession()
    stale.live.active = activeField('Notepad.exe', 'Tah cat.')
    stale.live.issues = [makeIssue('i1', 'Teh', 'The', 'Spelling', 0)]
    stale.live.coreIssues = stale.live.issues
    stale.session.setActiveIssue('i1')
    assert.equal(stale.session.getState().activeIssueId, null)
    stale.session.dispose()
    session.dispose()
  })

  /* ------------------------- Source invariants ------------------------- */

  const program = findSource('sidecar/PencraftUia/Program.cs')

  await test('native-source: Program.cs restores field focus before typing and never skips the send silently', () => {
    const replace = between(
      program,
      'private static Dictionary<string, object?> HandleReplaceSpan(JsonElement root',
      'private static bool VerifyReplaced(',
      'HandleReplaceSpan',
    )
    assert.ok(replace.includes('OwnOverlayOwnsFocus(act)'), 'HandleReplaceSpan must accept Pencraft overlay focus')
    const guardAt = replace.indexOf('if (!FieldFocusOkForEdit(act) && !RestoreFieldFocus(act) && !FieldFocusOkForEdit(act))')
    assert.ok(guardAt >= 0, 'HandleReplaceSpan must restore field focus before it reads or types')
    assert.ok(replace.includes('return ErrorResult("focus_failed"'), 'a lost focus must return focus_failed')
    const sendAt = replace.indexOf('SendReplacement(act, replacement, writeDeadline)')
    assert.ok(sendAt > guardAt, 'SendReplacement must come after the focus restore and guard')
    assert.ok(replace.includes('if (!FieldFocusOkForEdit(act)) RestoreFieldFocus(act);'), 'focus is checked again after selecting the range')
    assert.equal(
      replace.includes('if (HasCurrentFieldFocus(act)) SendReplacement(replacement);'),
      false,
      'the old silent skip before typing must be gone',
    )
    assert.equal(
      program.includes('(!HasCurrentFieldFocus(act) && !OwnOverlayHasFocus(act))'),
      false,
      'the old overlay guard must be replaced by OwnOverlayOwnsFocus',
    )
    assert.ok(program.includes('private static bool RestoreFieldFocus(ActiveControl act)'))
    assert.ok(program.includes('private static bool OwnOverlayOwnsFocus(ActiveControl act)'))
    assert.ok(program.includes('private static bool TrySetForeground(IntPtr hwnd)'))
    assert.ok(program.includes('internal const string Version = "1.4.6";'))
    assert.ok(replace.includes('target_mismatch'), 'replace_span must reject a different target field')
    assert.ok(replace.includes('wantField.Length > 0 && act.FieldId != wantField'), 'replace_span must compare the stable field ID')
  })

  await test('native-source: Program.cs SendReplacement checks focus before each chunk', () => {
    const send = between(
      program,
      'private static bool SendReplacement(ActiveControl act, string replacement, long writeDeadline)',
      'private static void AddKey(',
      'SendReplacement',
    )
    const loopAt = send.indexOf('for (var i = 0; i < inputs.Count; i += chunkSize)')
    assert.ok(loopAt >= 0, 'SendReplacement must keep its chunk loop')
    const focusAt = send.indexOf('if (!FieldFocusOkForEdit(act)) return false;')
    assert.ok(focusAt > loopAt, 'SendReplacement must check focus inside the chunk loop')
    const inputAt = send.indexOf('SendInput(')
    assert.ok(inputAt > focusAt, 'SendReplacement must check focus before SendInput')
    assert.ok(send.includes('!= (uint)count) return false;'), 'SendReplacement must report a rejected SendInput')
    assert.ok(send.includes('return true;'))
  })

  await test('native-source: Program.cs can bring the target window back without stealing from another app', () => {
    const own = between(program, 'private static bool OwnOverlayOwnsFocus(ActiveControl act)', 'private static bool TrySetForeground(IntPtr hwnd)', 'OwnOverlayOwnsFocus')
    assert.ok(own.includes('if (fg == act.TopHwnd) return OwnOverlayHasFocus(act);'))
    assert.ok(own.includes('OwnPids.Contains((int)fgPid)'))
    assert.ok(own.includes('return _hold || title is "Pencraft suggestion" or "Pencraft status" or "Pencraft writer";'))
    const restore = between(program, 'private static bool RestoreFieldFocus(ActiveControl act)', 'private static bool IsIgnoredProcess(int pid)', 'RestoreFieldFocus')
    assert.ok(restore.includes('if (!OwnOverlayOwnsFocus(act)) { Trace("restore no-own-overlay') && restore.includes('return false;'), 'RestoreFieldFocus must refuse when another app is in front')
    assert.ok(program.includes('[DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);'))
  })

  await test('native-source: cold-start RestoreFieldFocus is bounded, attaches Win32 focus and fails closed', () => {
    const restore = between(program, 'private static bool RestoreFieldFocus(ActiveControl act)', 'private static bool IsIgnoredProcess(int pid)', 'RestoreFieldFocus')
    assert.equal(restore.includes('el.SetFocus();'), false, 'the unbounded UIA el.SetFocus() call must not be in the restore path')
    assert.ok(program.includes('private const int FocusRestoreBudgetMs = 4200;'), 'restore budget must stay below the app 6000 ms deadline')
    assert.ok(program.includes('private const int FocusRestoreAttempts = 3;'), 'restore retries must be bounded')
    assert.ok(restore.includes('var deadline = started + FocusRestoreBudgetMs;'), 'restore must compute one wall-clock deadline')
    assert.ok(restore.includes('for (var attempt = 0; attempt < FocusRestoreAttempts && Environment.TickCount64 < deadline; attempt++)'), 'retry loop must stop at attempts or deadline')
    assert.ok(restore.includes('WaitForFieldFocus(act, Math.Min(deadline'), 'every readiness wait must clamp to the restore deadline')
    assert.ok(restore.includes('OwnOverlayOwnsFocus(act)'), 'restore must keep refusing to steal from another app')
    assert.ok(restore.includes('TrySetForeground(act.TopHwnd)'), 'restore must bring only the tracked target window forward')
    assert.ok(restore.includes('TrySetWin32Focus(act, true, deadline)'), 'restore must focus the exact tracked control with Win32 inside the deadline')
    assert.ok(restore.includes('return false;'), 'restore must fail closed')

    const win32Focus = between(program, 'private static bool TrySetWin32Focus(', 'private static bool TryBoundedUiaSetFocus(', 'TrySetWin32Focus')
    assert.ok(win32Focus.includes('FieldTargetStillValid(act, requireCurrent)'), 'Win32 focus must re-check target identity first')
    assert.ok(win32Focus.includes('GetForegroundWindow() != act.TopHwnd'), 'Win32 focus must require the tracked window in front')
    assert.ok(win32Focus.includes('AttachThreadInput(currentThread, controlThread, true)'), 'Win32 focus must attach the target input thread')
    assert.ok(win32Focus.includes('SetWin32Focus(act.ControlHwnd)'), 'Win32 focus must set focus on the exact tracked control handle')
    assert.ok(win32Focus.includes('AttachThreadInput(currentThread, controlThread, false)'), 'Win32 focus must detach in finally')
    assert.ok(win32Focus.includes('TryRunFocusWorker("win32-focus", waitMs'), 'Win32 focus must run inside the bounded single-flight worker')
    assert.ok(program.includes('GetAncestor(act.ControlHwnd, 2 /* GA_ROOT */) != act.TopHwnd'), 'control identity must belong to the tracked top window')
    assert.ok(program.includes('private static extern IntPtr SetWin32Focus(IntPtr hWnd);'), 'bounded Win32 SetFocus P/Invoke must exist')

    const uiaFocus = between(program, 'private static bool TryBoundedUiaSetFocus(', 'private static bool RestoreFieldFocus(', 'TryBoundedUiaSetFocus')
    assert.ok(uiaFocus.includes('TryRunFocusWorker("uia-focus", waitMs'), 'UIA fallback must use the same bounded single-flight worker')
    assert.ok(uiaFocus.includes('if (state.Cancelled)'), 'UIA fallback must check cancellation before SetFocus')
    assert.ok(uiaFocus.indexOf('if (state.Cancelled)') < uiaFocus.indexOf('el.SetFocus();'), 'cancellation must be checked before the UIA SetFocus call')
    assert.ok(uiaFocus.includes('Math.Min(remaining, FocusUiaWaitMs)'), 'UIA fallback must clamp to the restore deadline')
    assert.ok(!restore.includes('hasFocus=true'), 'the old silent success must stay gone')
  })

  await test('native-source: focus workers are single-flight, cancellable and never report a late call as success', () => {
    const worker = between(program, 'private static bool TryRunFocusWorker(', '// Attach a bounded worker thread', 'TryRunFocusWorker')
    assert.ok(worker.includes('if (_focusWorker != null)'), 'only one focus worker may run at a time')
    assert.ok(worker.includes('Trace("focus worker busy kind="'), 'a busy worker must refuse instead of stacking threads')
    assert.ok(worker.includes('Name = "pencraft-focus-" + kind'), 'focus worker threads must be named')
    assert.ok(worker.includes('IsBackground = true'), 'focus workers must not keep the sidecar alive')
    assert.ok(worker.includes('state.Done.Wait(waitMs)'), 'worker wait must be bounded')
    const abandonedAt = worker.indexOf('if (!finished)')
    assert.ok(abandonedAt > 0, 'a timed-out worker must take the abandoned path')
    const abandoned = worker.slice(abandonedAt, worker.indexOf('var result = state.Result;', abandonedAt))
    assert.ok(abandoned.includes('state.Cancelled = true;'), 'timeout must mark the worker cancelled')
    assert.ok(abandoned.includes('Trace("focus worker abandoned'), 'timeout must be traced')
    assert.ok(abandoned.includes('return false;'), 'a timed-out worker must never report success')
    assert.ok(worker.includes('if (state.Cancelled) Trace("focus worker cancelled-before-start'), 'a cancelled worker must not start its call')
    assert.ok(worker.includes('if (ReferenceEquals(_focusWorker, state)) _focusWorker = null;'), 'the worker must release the single-flight slot')
    assert.ok(worker.includes('try { state.Done.Set(); } catch { }'), 'the worker must signal completion')
    assert.equal(worker.includes('Done.Dispose'), false, 'an abandoned worker event must not be disposed')
    assert.equal(program.includes('using var done = new ManualResetEventSlim'), false, 'the old disposed-event UIA fallback must be gone')

    const win32Focus = between(program, 'private static bool TrySetWin32Focus(', 'private static bool TryBoundedUiaSetFocus(', 'TrySetWin32Focus')
    const attachAt = win32Focus.indexOf('AttachThreadInput(currentThread, controlThread, true)')
    const cancelBeforeAttach = win32Focus.indexOf('if (state.Cancelled) { Trace("focus worker cancelled kind=win32-focus before-attach")')
    assert.ok(cancelBeforeAttach >= 0 && cancelBeforeAttach < attachAt, 'Win32 focus must check cancellation before attaching')
    const setAt = win32Focus.indexOf('SetWin32Focus(act.ControlHwnd)')
    const cancelBeforeSet = win32Focus.indexOf('if (state.Cancelled) { Trace("focus worker cancelled kind=win32-focus after-attach")')
    assert.ok(cancelBeforeSet > attachAt && cancelBeforeSet < setAt, 'Win32 focus must check cancellation after attach and before SetFocus')
    assert.ok(win32Focus.includes('FieldTargetStillValid(act, requireCurrent) || GetForegroundWindow() != act.TopHwnd'), 'Win32 focus must re-validate the target inside the worker')
    assert.ok(win32Focus.includes('finally'), 'Win32 focus must detach in finally')

    const foreground = between(program, 'private static bool TrySetForeground(IntPtr hwnd)', 'private const int FocusRestoreBudgetMs', 'TrySetForeground')
    assert.ok(foreground.includes('!IsHungAppWindow(fg)'), 'the foreground switch must not attach to a hung foreground thread')
    assert.ok(foreground.includes('if (attached) AttachThreadInput(curThread, fgThread, false);'), 'the foreground switch must detach only when attached')
    assert.ok(program.includes('[DllImport("user32.dll")] private static extern bool IsHungAppWindow(IntPtr hWnd);'), 'hung-window check P/Invoke must exist')
  })

  await test('native-source: focus_field runs off the shared thread pool and polls do not stack on a hung target', () => {
    assert.ok(program.includes('private static bool IsFocusCommand(string line)'), 'the stdin loop must detect focus_field without the pool')
    assert.ok(program.includes('if (IsFocusCommand(queuedLine))'), 'focus_field must take the dedicated dispatch path')
    assert.ok(program.includes('lock (FocusCommandGate) HandleLine(focusLine, focusAt);'), 'focus commands must be serialized on their own thread')
    assert.ok(program.includes('Name = "pencraft-focus-cmd",'), 'focus commands must run on a named background thread')
    assert.ok(program.includes('if (Interlocked.CompareExchange(ref _pollBusy, 1, 0) != 0) return false;'), 'poll work must skip while one callback is blocked')
    assert.ok(program.includes('try { RunPollExclusive(PollRead); }'), 'scheduled reads must use the non-stacking poll guard')
    assert.ok(program.includes('RunPollExclusive(PollCore);'), 'the 150 ms poll timer must use the non-stacking poll guard')
    assert.ok(program.includes('if (Interlocked.CompareExchange(ref _focusRefreshBusy, 1, 0) != 0)'), 'focus refresh work must not stack')
    assert.ok(program.includes('if (Interlocked.CompareExchange(ref _rectBusy, 1, 0) != 0) return;'), 'rect refresh work must not stack')
  })

  await test('native-source: no-HWND fields prove UIA focus and keep separate field identities', () => {
    const win32Check = between(program, 'private static bool HasWin32FieldFocus(ActiveControl act)', '// Confirm the tracked top window', 'HasWin32FieldFocus')
    assert.ok(win32Check.includes('if (!act.OwnHwnd || act.ControlHwnd == IntPtr.Zero) return false;'), 'Win32 focus may only prove a field with its own HWND')
    const wait = between(program, 'private static bool WaitForFieldFocus(ActiveControl act', '// One focus-changing call at a time', 'WaitForFieldFocus')
    assert.ok(wait.includes('if (!act.OwnHwnd && HasCurrentFieldFocus(act)) return true;'), 'no-HWND readiness must come from UIA focus')
    const current = between(program, 'private static bool HasCurrentFieldFocus(ActiveControl act)', 'private static Dictionary<string, object?> HandlePasteAtField', 'HasCurrentFieldFocus')
    assert.ok(current.includes('if (act.OwnHwnd && act.ControlHwnd != IntPtr.Zero && winFocus != IntPtr.Zero && winFocus == act.ControlHwnd) return true;'), 'the Win32 focus fast path must require a real control HWND')
    assert.ok(current.includes('var editable = FindEditable(focused);'), 'no-HWND focus must compare the real focused UIA element')
    const restore = between(program, 'private static bool RestoreFieldFocus(ActiveControl act)', 'private static bool IsIgnoredProcess(int pid)', 'RestoreFieldFocus')
    assert.ok(restore.includes('if (act.OwnHwnd)'), 'restore must choose the Win32 path only for a real control HWND')
    assert.ok(restore.includes('(act.OwnHwnd ? HasWin32FieldFocus(act) : HasCurrentFieldFocus(act))'), 'restore must verify focus with the matching oracle')
    assert.ok(program.includes('private static IntPtr ElementNativeHandle(AutomationElement element)'), 'the native handle helper must distinguish a real control HWND from the top window')
    assert.ok(program.includes('var identityKey = ownHwnd'), 'field identity must use the real HWND when present')
    assert.ok(program.includes('"uia:" + fgKey + ":" + (runtimeKey.Length > 0 ? runtimeKey : "pid:" + pid + ":" + controlType)'), 'no-HWND field identity must not collapse to the top window')
    assert.ok(program.includes('var stableIdentity = ownHwnd || runtimeKey.Length > 0;'), 'identity must distinguish stable HWND/RuntimeId fields from type-only fallback fields')
    assert.ok(program.includes('(!ownHwnd && !_active.OwnHwnd && SameElement(_active.Element, el))'), 'same-field detection must keep a stable identity for no-HWND elements')
    assert.ok(program.includes('OwnHwnd = ownHwnd,'), 'the active control must record whether it owns its HWND')
    assert.ok(program.includes('if (!act.OwnHwnd || !IsNativeEditControl(hwnd)) return false;'), 'native EM_REPLACESEL must require a real edit control HWND')
    assert.ok(program.includes('private static bool SameElement(AutomationElement? a, AutomationElement? b)'), 'safe UIA element comparison helper must exist')
  })

  await test('native-source: no-RuntimeId no-HWND controls fail closed when a same-type sibling could be confused', () => {
    assert.ok(program.includes('private static int CountNoHwndCandidates(IntPtr fg, AutomationElement focused)'), 'no-HWND ambiguity counter must exist')
    assert.ok(program.includes('if (!ownHwnd && runtimeKey.Length == 0)'), 'the ambiguity check must run only for no-HWND controls without a RuntimeId')
    const ambiguousAt = program.indexOf('var candidates = CountNoHwndCandidates(fg, el);')
    assert.ok(ambiguousAt > 0, 'the ambiguity check must count same-type no-HWND controls')
    const ambiguous = program.slice(ambiguousAt, program.indexOf('var identityKey = ownHwnd', ambiguousAt))
    assert.ok(ambiguous.includes('if (candidates != 1)'), 'identity must fail closed unless exactly one same-type no-HWND control exists')
    assert.ok(ambiguous.includes('ClearActiveLocked("blur", "ambiguous-no-runtime-id'), 'ambiguous identity must clear the active field instead of guessing')
    assert.ok(ambiguous.includes('return;'), 'ambiguous identity must stop tracking the field')
    const sameAt = program.indexOf('var stableIdentity = ownHwnd || runtimeKey.Length > 0;')
    assert.ok(sameAt > 0, 'the same-field check must separate stable identities from type-only fallback keys')
    const same = program.slice(sameAt, program.indexOf('if (!same)', sameAt))
    assert.ok(same.includes('(stableIdentity && _active.IdentityKey == identityKey)'), 'a stable identity may match by key')
    assert.ok(same.includes('(!ownHwnd && !_active.OwnHwnd && SameElement(_active.Element, el))'), 'a fallback identity must also require the same UIA element')
    const runtimeKey = between(program, 'private static string RuntimeIdKey(AutomationElement el)', 'private static string StableFieldId(', 'RuntimeIdKey')
    assert.ok(runtimeKey.includes('PENCRAFT_UIA_TEST_EMPTY_RUNTIME_ID'), 'the empty-RuntimeId provider must be simulated only through the test-only environment hook')
    assert.ok(runtimeKey.includes('try { return string.Join(".", el.GetRuntimeId()); } catch { return ""; }'), 'production runtime keys must still come from the provider')
    assert.ok(runtimeKey.indexOf('PENCRAFT_UIA_TEST_EMPTY_RUNTIME_ID') < runtimeKey.indexOf('try { return string.Join'), 'the test hook must return empty before asking the provider')
    const candidates = between(program, 'private static int CountNoHwndCandidates(IntPtr fg, AutomationElement focused)', 'private static string WindowTitle(IntPtr hwnd)', 'CountNoHwndCandidates')
    assert.ok(candidates.includes('AutomationElement.ControlTypeProperty, type'), 'candidates must be limited to the same control type')
    assert.ok(candidates.includes('if (ElementNativeHandle(candidate) != IntPtr.Zero) continue;'), 'controls with their own HWND are not ambiguous no-HWND siblings')
    assert.ok(candidates.includes('return 0;'), 'a provider that cannot enumerate must fail closed')
    assert.ok(candidates.includes('catch'), 'a provider that cannot enumerate must fail closed')
  })

  await test('native-source: focus workers pass a test-only cancellation gate that skips cancelled work', () => {
    assert.ok(program.includes('private static bool WaitTestFocusGate(FocusWorkerState state, string kind)'), 'test-only focus gate helper must exist')
    assert.ok(program.includes('PENCRAFT_UIA_TEST_FOCUS_GATE'), 'the focus gate must be opt-in through the environment')
    assert.ok(program.includes('if (!WaitTestFocusGate(state, kind))'), 'workers must pass through the cancellation gate before doing work')
    const gateIdx = program.indexOf('if (!WaitTestFocusGate(state, kind))')
    assert.ok(program.indexOf('else ok = work(state);', gateIdx) > gateIdx, 'work must only run after the gate and cancellation check')
    assert.ok(program.indexOf('Trace("focus worker cancelled-after-gate kind=" + kind);', gateIdx) > gateIdx, 'a worker cancelled while held must be traced and skipped')
    const gateFn = between(program, 'private static bool WaitTestFocusGate(FocusWorkerState state, string kind)', 'private static bool TryRunFocusWorker(', 'WaitTestFocusGate')
    assert.ok(gateFn.includes('return !state.Cancelled;'), 'the gate must refuse to continue a cancelled worker')
    assert.ok(gateFn.includes('var gate = Environment.GetEnvironmentVariable("PENCRAFT_UIA_TEST_FOCUS_GATE");'), 'the gate must read its trigger path from the environment')
    assert.ok(gateFn.includes('if (string.IsNullOrEmpty(gate) || !System.IO.File.Exists(gate)) return true;'), 'the gate must be a no-op unless the trigger file exists')
  })

  await test('native-source: native edit verification emits exact Win32 read-back immediately instead of waiting', () => {
    assert.ok(program.includes('private static bool TryReadNativeEditText(IntPtr hwnd, long writeDeadline, out string text)'), 'bounded native read-back helper must exist')
    const nativeFast = between(program, 'var expectedText = current.Substring(0, start) + replacement + current.Substring(end);', 'var nativeBudget =', 'native fast read-back')
    assert.ok(nativeFast.includes('TryReadNativeEditText(act.ControlHwnd, writeDeadline, out var nativeText) && nativeText == expectedText'), 'the fast path must require the exact expected Win32 text')
    assert.ok(nativeFast.indexOf('EmitTextChanged(act);') < nativeFast.indexOf('return OkResult("native_edit", nativeText);'), 'the verified text must be emitted before the response returns')
    assert.ok(nativeFast.includes('OkResult("native_edit", nativeText)'), 'the fast path must report the verified text')
    const fastRead = between(program, 'private static bool TryReadNativeEditText(IntPtr hwnd, long writeDeadline, out string text)', 'private static bool SendReplacement(ActiveControl act', 'TryReadNativeEditText')
    assert.ok(fastRead.includes('0x000E /* WM_GETTEXTLENGTH */'), 'native read-back must ask the control for its length')
    assert.ok(fastRead.includes('0x000D /* WM_GETTEXT */'), 'native read-back must read the control text')
    assert.ok(fastRead.includes('BudgetedSendTimeout(writeDeadline, 300)'), 'native read-back must be bounded by the write budget')
    assert.ok(program.includes('SendMessageTimeout(IntPtr hWnd, uint msg, IntPtr wParam, StringBuilder lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult)'), 'bounded StringBuilder SendMessageTimeout overload must exist')
  })

  await test('native-source: edit guards require real field focus, never overlay focus', () => {
    const guard = between(program, 'private static bool FieldFocusOkForEdit(ActiveControl act)', 'private static bool HasCurrentFieldFocus', 'FieldFocusOkForEdit')
    assert.ok(guard.includes('return HasCurrentFieldFocus(act) || InvokeTransitionKeepsField(act);'), 'edit focus guard must require real field focus or the invoke transition')
    assert.equal(guard.includes('OwnOverlayOwnsFocus(act)'), false, 'own overlay focus must never permit typing')
    const replace = between(program, 'private static Dictionary<string, object?> HandleReplaceSpan(JsonElement root', 'private static bool VerifyReplaced(', 'HandleReplaceSpan')
    assert.ok(replace.includes('var ownsNow = OwnOverlayOwnsFocus(act);'), 'overlay focus may only authorize the restore attempt')
    assert.ok(replace.includes('if (!FieldFocusOkForEdit(act) && !RestoreFieldFocus(act) && !FieldFocusOkForEdit(act))'), 'replace must restore before reading or selecting')
    const native = between(program, 'private static bool TryNativeEditReplace(ActiveControl act', 'private static bool SendReplacement(ActiveControl act', 'TryNativeEditReplace')
    const checks = native.split('FieldTargetStillValid(act, requireCurrent: true) || !FieldFocusOkForEdit(act)').length - 1
    assert.ok(checks >= 2, 'native edit must re-check exact target and real field focus before EM_GETSEL and EM_REPLACESEL')
    const focus = between(program, 'private static Dictionary<string, object?> HandleFocusField(JsonElement root', 'private static bool HasCurrentFieldFocus', 'HandleFocusField')
    assert.ok(focus.includes('FieldTargetStillValid(act, requireCurrent: true)'), 'focus_field must validate the exact target before restoring')
    assert.ok(focus.includes('return ErrorResult("focus_failed"'), 'a failed bounded restore must return focus_failed')
  })

  const main = findSource('electron/main.ts')

  await test('native-source: main.ts keeps a card hold while the hover card is visible', () => {
    assert.ok(main.includes('let cardHolding = false'))
    const sync = between(main, 'async function syncFieldHold(force = false)', 'async function setFieldHold(on: boolean)', 'syncFieldHold')
    assert.ok(sync.includes('const on = assistHolding || cardHolding'))
    assert.ok(sync.includes("uia.request('hold', { hold: on }"))
    const update = between(main, 'async function updateCardWindow(state: LiveState)', 'function positionLivePanel(', 'updateCardWindow')
    assert.ok(update.includes('if (cardHolding !== visible)'))
    assert.ok(update.includes('cardHolding = visible'))
    assert.ok(update.includes('void syncFieldHold()'))
    const state = between(main, 'function handleLiveState(state: LiveState)', 'function positionOverlay(', 'handleLiveState')
    assert.ok(state.includes('cardHolding = false'))
    assert.ok(state.includes('void syncFieldHold()'))
  })

  await test('native-source: main.ts live:accept-sentence validates the card sender and restores focus', () => {
    const sentence = between(main, "ipcMain.handle('live:accept-sentence'", "ipcMain.handle('bubble:drag-start'", 'live:accept-sentence')
    const expiredAt = sentence.indexOf("trace('main', cid, 'sentence:reject', { reason: 'expired' })")
    assert.ok(expiredAt >= 0, 'live:accept-sentence must reject a missing or inactive issue')
    const fromCardAt = sentence.indexOf("const fromCard = cardWin && !cardWin.isDestroyed() && _event.sender === cardWin.webContents")
    assert.ok(fromCardAt > expiredAt, 'live:accept-sentence must detect the hover card sender')
    assert.ok(sentence.includes("if (fromCard && process.platform === 'win32')"))
    assert.ok(sentence.includes('await focusOriginalField(before.hwnd, cid)'))
    assert.ok(main.includes("uia.request<{ ok?: boolean; code?: string; error?: string }>('focus_field', { hwnd, cid }, 6000)"), 'focus restore must use the running sidecar first')
    assert.ok(main.includes("helper?.run('focus', { hwnd }, 9000)"), 'the PowerShell helper is a slower fallback')
    assert.ok(findSource('sidecar/PencraftUia/Program.cs').includes('case "focus_field":'), 'the sidecar must answer focus_field')
    const fieldCheckAt = sentence.indexOf('let nowState = live.getState()')
    const acceptAt = sentence.indexOf('live.acceptSentence(actionId, target?.correctionTarget')
    assert.ok(fieldCheckAt > fromCardAt, 'live:accept-sentence must check the active field after restoring focus')
    assert.ok(acceptAt > fieldCheckAt, 'live.acceptSentence must run after the sender and field checks')
    assert.ok(sentence.includes("return { ok: false, error: 'Click the original field and try again.' }"))
  })

  await test('native-source: card.tsx buttons act on click only (mouse and keyboard), never on pointer down', () => {
    const card = findSource('src/renderer/card.tsx')
    assert.ok(card.includes('`Fix sentence (${sentenceIssuesCount(state)})`'))
    assert.ok(card.includes('onClick={() => { void acceptSentence() }}'), 'Fix sentence must act on click (mouse and keyboard)')
    assert.ok(card.includes('onClick={() => { void dismiss() }}'), 'Dismiss must act on click')
    assert.ok(card.includes('onClick={() => { void accept() }}'), 'Accept must act on click')
    assert.ok(!card.includes('onMouseDown=') && !card.includes('onPointerDown='), 'no card button may bind a pointer-down handler')
    assert.ok(card.includes('onClick={() => void addToDictionary()}'), 'Add to dictionary must act on click')
    for (const fn of ['accept', 'acceptSentence', 'dismiss', 'addToDictionary']) {
      assert.ok(card.includes(`async function ${fn}(`), `${fn} handler must exist`)
    }
  })

  await test('native-source: card window avoids the Electron Windows hide/show click bug (electron/electron#56379)', () => {
    const mainSrc = findSource('electron/main.ts')
    assert.ok(mainSrc.includes('electron/electron#56379'), 'the card window options must name the Electron bug they avoid')
    assert.ok(mainSrc.includes('function liveWindowOptions(width: number, height: number)'), 'liveWindowOptions must keep default backgroundThrottling for live overlays')
    const liveOptions = between(mainSrc, 'function liveWindowOptions(width: number, height: number)', 'function ensureLiveWindow(', 'liveWindowOptions')
    assert.ok(!liveOptions.includes('backgroundThrottling'), 'no live overlay may disable backgroundThrottling')
    assert.ok(mainSrc.includes('new BrowserWindow(liveWindowOptions(width, height))'), 'live overlays must not disable backgroundThrottling')
    assert.ok(!mainSrc.includes('Math.max(1, width - 1)'), 'no 1 px resize workaround may remain')
    const showAt = mainSrc.indexOf('if (!wasVisible) {\n    // No resize workaround')
    assert.ok(showAt >= 0, 'card re-show must use plain showInactive')
    const tail = mainSrc.slice(showAt, mainSrc.indexOf("trace('main', '-', 'card:update'", showAt))
    assert.ok(tail.includes('win.showInactive()'), 'card must still be shown inactive so focus stays in the field')
    assert.ok(tail.includes("win.setAlwaysOnTop(true, 'screen-saver')"), 'card must re-assert topmost after show')
    assert.ok(tail.includes('win.moveTop()'), 'card must move above normal windows')
    assert.ok(!tail.includes('setBounds'), 'card re-show must not resize the window')
  })

  await test('native-source: sidecar keeps one field ID per edit control across focus changes', () => {
    const side = findSource('sidecar/PencraftUia/Program.cs')
    assert.ok(side.includes('private static readonly Dictionary<string, string> _fieldIds = new();'), 'field IDs must be remembered per field identity')
    assert.ok(side.includes('var fieldId = StableFieldId(identityKey);'), 'a new active control must reuse its stable field ID')
    assert.ok(side.includes('private static string StableFieldId(string identityKey)'), 'StableFieldId helper must exist')
    assert.ok(!side.includes('FieldId = Guid.NewGuid().ToString("N")'), 'a fresh field ID for the same control must not be created')
  })

  await test('native-source: sidecar tracks Win32 focus so field switches work when UIA focus is stale', () => {
    const side = findSource('sidecar/PencraftUia/Program.cs')
    assert.ok(side.includes('GetGUIThreadInfo(tid, ref info)'), 'sidecar must read the Win32 focus control of the foreground window')
    assert.ok(side.includes('poll win32-focus-moved'), 'poll must switch fields when Win32 focus moves to another control')
    assert.ok(side.includes('AutomationElement.FromHandle(winFocus)'), 'focus refresh must prefer the element for the Win32 focused control')
    assert.ok(side.includes('winFocus == act.ControlHwnd) return true'), 'focus restore check must accept the Win32 focused control')
    assert.ok(side.includes('if (_active != null) return;'), 'accessibility focus on an own overlay must keep the tracked field')
    assert.ok(!side.includes('_active.TopHwndKey == fgKey) return;'), 'overlay focus must not clear the field when the overlay owns the foreground window')
  })

  await test('native-source: live actions wait for a briefly detached field to re-attach', () => {
    const main = findSource('electron/main.ts')
    assert.ok(main.includes('const waitForSuggestion = async (issueId: unknown, wantHwnd: string, ms: number, target: ExpectedTarget | null = null) => {'), 'a helper must wait for the suggestion to re-attach')
    assert.ok((main.match(/waitForSuggestion\(issueId, activeFieldWindow, 1800, target\)/g) ?? []).length === 2, 'accept and accept-sentence must wait for a transiently detached field')
    assert.ok((main.match(/while \(Date\.now\(\) < deadline && activeFieldId === field\)/g) ?? []).length === 2, 'both actions must wait for the same field to re-attach after focus restore')
    assert.ok((main.match(/!nowState\.active \|\| nowState\.hwnd !== before\.hwnd/g) ?? []).length >= 4, 'both actions must reject only after the wait when the field is truly gone')
    assert.ok(main.includes('interface ExpectedTarget'), 'actions must carry the expected target identity')
    assert.ok(main.includes('const pinCardError = (hwnd: string, issueId: unknown, target: ExpectedTarget | null) =>'), 'failed actions must pin the card open with the error')
    assert.ok((main.match(/verify-failed/g) ?? []).length >= 2, 'both actions must trace verification failures')
    assert.ok(main.includes('Pencraft could not verify the final text. Check the field and undo if needed.'), 'a failed read-back must show an actionable error')
    assert.ok(main.includes('const verified = result.ok && result.text === expectedText && live.getActiveText() === expectedText'), 'actions must require exact read-back text before reporting success')
    const side = findSource('sidecar/PencraftUia/Program.cs')
    assert.ok(side.includes('new Dips(x / scale, y / scale, w / scale, h / scale)'), 'sidecar must return control and clip bounds in DIP')
    assert.ok(side.includes('new Dips(rect.X / scale, rect.Y / scale, rect.Width / scale, rect.Height / scale)'), 'sidecar must return underline rects in DIP')
    assert.ok(!main.includes('function physicalToDipRect(rect: LiveRect): LiveRect'), 'main must not convert sidecar DIP rectangles again')
    assert.ok(!main.includes('screen.screenToDipRect('), 'main must not double-convert sidecar DIP rectangles')
    assert.ok(!main.includes('state = displayState(state)'), 'handleLiveState must keep sidecar DIP rectangles unchanged')
    assert.ok(main.includes('cardPin = found.id'), 'a failed action must pin the issue id for the card')
    assert.ok(main.includes('if (actionIssueId && state.activeIssueId !== actionIssueId && !pinningIssue &&'), 'an in-flight action must keep the card open')
    assert.ok(findSource('electron/live-session.ts').includes('const committed = this.commitEdit('), 'accept paths must commit through exact read-back')
    assert.ok(findSource('electron/live-session.ts').includes('private commitEdit('), 'commitEdit helper must exist')
    assert.ok(findSource('src/renderer/card.tsx').includes('errorKeyRef'), 'the card must keep an error for the same pinned suggestion')
    assert.ok(findSource('src/renderer/underline.tsx').includes('pointerRef'), 'the underline layer must resend hover after a state refresh')
    assert.ok(findSource('src/renderer/underline.tsx').includes('hit !== hoveredRef.current'), 'hover resend must compare the current hit target')
  })

  await test('native-source: live-session coalesces span rectangle requests during fast typing', () => {
    const live = findSource('electron/live-session.ts')
    assert.ok(live.includes('private rectInFlight = false'), 'rect requests must be tracked as single-flight')
    assert.ok(live.includes('if (this.rectInFlight) {'))
    assert.ok(live.includes('this.rectQueued = text'), 'new rect requests must queue only the latest text while one is in flight')
    assert.ok(live.includes('if (changed && this.issues.length > 0) {'), 'rect polls must not ask for underline rectangles unless the control moved or resized')
    assert.ok(live.includes('const wait = 600 - (now - this.lastRectRectsAt)'), 'rect-driven underline refreshes must be rate limited')
    assert.ok(live.includes('this.rectTrailingTimer = setTimeout('), 'a trailing refresh must keep a throttled rect change')
    assert.ok(live.includes('private scheduleRectRetry(text: string)'), 'unmatched or failed rect answers must schedule a bounded retry')
    assert.ok(live.includes('this.rectRetryCount >= 3'), 'rect retries must be bounded')
    assert.ok(live.includes('if (next !== null && this.active && this.active.text === next) void this.updateRects(next)'), 'the latest queued rect request must run after the in-flight one')
    const main = findSource('electron/main.ts')
    assert.ok(main.includes("'focus_field', { hwnd, cid }, 6000"), 'focus_field must allow for a slow sidecar without failing a correct action')
  })

  await test('native-source: action trace is opt-in and never required for behavior', () => {
    const traceSrc = findSource('electron/trace.ts')
    assert.ok(traceSrc.includes("process.env.PENCRAFT_TRACE !== '1'"), 'trace must stay off unless PENCRAFT_TRACE=1')
    assert.ok(findSource('electron/main.ts').includes('if (uiaTracePath) process.env.PENCRAFT_UIA_TRACE = uiaTracePath'), 'sidecar trace env must be set only when enabled')
  })

  await test('native-source: Program.cs replaces spans in Win32 edit controls as one undo step', () => {
    const src = findSource('sidecar/PencraftUia/Program.cs')
    assert.ok(src.includes('TryNativeEditReplace(act, start, end, current, expected, replacement, writeDeadline, out var selectionChanged, out var nativeAttempted)'), 'replace must try the native edit path first')
    assert.ok(src.indexOf('TryNativeEditReplace(act, start, end, current, expected, replacement, writeDeadline, out var selectionChanged, out var nativeAttempted)') < src.indexOf('var sent = SendReplacement(act, replacement, writeDeadline)'))
    assert.ok(src.includes('0x00C2 /* EM_REPLACESEL */'), 'native path must use EM_REPLACESEL')
    assert.ok(src.includes('new IntPtr(1)'), 'EM_REPLACESEL must allow undo (wParam TRUE)')
    assert.ok(src.includes('0x00B0 /* EM_GETSEL */'), 'native path must re-check the live selection before writing')
    assert.ok(src.includes('NormalizeNewlines(current) != NormalizeNewlines(expectedFieldText)'), 'native prefix must derive from the freshly validated full-field snapshot')
    assert.ok(src.includes('NativeEditSelectionMatches(hwnd, selStart, selLen, expectedNorm, NativePrefixLength(current, start))'), 'native selection position must use the explicitly passed snapshot, including its CRLF prefix')
    assert.ok(src.includes('SendMessageTimeout(hwnd, 0x00C2 /* EM_REPLACESEL */'), 'native write must use SendMessageTimeout with SMTO_ABORTIFHUNG')
    assert.ok(src.includes('SmtoAbortIfHung = 0x0002'), 'SendMessageTimeout must abort on a hung window')
    assert.ok(src.includes('GetClassName(hwnd, sb, sb.Capacity)'), 'only Edit/RichEdit class windows use the native path')
    assert.ok(src.includes('OkResult("native_edit", nativeAfter)'), 'native path must verify and report the new text')
    assert.ok(src.includes('if (nativeAttempted)'), 'a native attempt must stop before typed fallback')
    assert.ok(src.includes('if (selectionChanged)'), 'a changed selection must stop before any mutation')
    assert.ok(src.includes('Never fall through to ValuePattern.'), 'TextPattern exception must not reach ValuePattern')
    assert.ok(src.includes('var sent = SendReplacement(act, replacement, writeDeadline);'), 'typed path must be a single call')
    assert.ok(src.includes('if (!sent) return ErrorResult("send_failed"'), 'failed typed input must stop before ValuePattern')
    assert.ok(src.includes('WaitForExactReadback(current, start, end, replacement, act, writeDeadline, typedBudget'), 'typed input must require exact full-field read-back')
  })

  await test('native-source: Program.cs focus_field stays lock-free and checks the hwnd key', () => {
    const src = findSource('sidecar/PencraftUia/Program.cs')
    const focusAt = src.indexOf('private static Dictionary<string, object?> HandleFocusField')
    const focusBody = src.slice(focusAt, src.indexOf('private static bool HasCurrentFieldFocus'))
    assert.ok(!focusBody.includes('lock (Gate)'), 'focus_field must not hold Gate across UIA focus calls (VM stall)')
    assert.ok(focusBody.includes('want != act.TopHwndKey'), 'focus_field must reject a different top window')
    assert.ok(src.includes('private const uint SmtoAbortIfHung = 0x0002;'))
  })

  await test('native-source: Program.cs verifies exact replacement text and stable same-field focus', () => {
    const side = findSource('sidecar/PencraftUia/Program.cs')
    assert.ok(side.includes('private static string NormalizeNewlines(string value)'), 'newline normalization helper must exist')
    assert.ok(side.includes('if (after == before.Substring(0, start) + replacement + before.Substring(end)) return true;'), 'VerifyReplaced must require exact prefix/replacement/suffix equality')
    assert.ok(side.includes('return NormalizeNewlines(after) == normalized;'), 'VerifyReplaced must compare the full normalized document')
    assert.ok(!side.includes('.Contains(normReplacement, StringComparison.Ordinal)'), 'the loose replacement-presence fallback must be gone')
    assert.ok(side.includes('private static string RuntimeIdKey(AutomationElement el)'), 'runtime key helper must exist for controls without an HWND')
    assert.ok(side.includes('var same = _active != null && _active.TopHwnd == fg && _active.Pid == pid &&'), 'same-field detection must compare stable identity first')
    assert.ok(!side.includes('Automation.Compare(_active.Element, el) && _active.TopHwnd == fg'), 'same-field detection must not depend on a UIA proxy compare')
    assert.ok(side.includes('["fieldId"] = act.FieldId,'), 'text_changed must carry the field ID')
    assert.ok(side.includes('private static string CanonicalTextPattern(string text)'), 'TextPattern reads must canonicalize the terminal paragraph mark')
    assert.ok(side.includes('return CanonicalTextPattern(tpText);'), 'ReadText must return canonical TextPattern text')
    assert.ok(side.includes('valueText = vp.Current.Value ?? "";'), 'ReadText must fall back to ValuePattern when TextPattern is empty')
    assert.ok(side.includes('private static long _emptyFgSince;'), 'empty-foreground grace timestamp must exist')
    assert.ok(side.includes('if (tick - _emptyFgSince < 1000) return;'), 'empty foreground must keep a held field for a bounded grace period')
    const readAt = side.indexOf('private static string ReadText(')
    const readBody = side.slice(readAt, side.indexOf('private static string CanonicalTextPattern'))
    assert.ok(!readBody.includes('FocusedElement'), 'ReadText must never substitute another focused element for the tracked control')
    assert.ok(!side.includes('readtext-fresh-used'), 'the cross-field fresh-element diagnostic fallback must stay removed')
    assert.ok(side.includes('Only this element'), 'ReadText must document that only the tracked element supplies text')
    assert.ok(side.includes('private static bool InvokeTransitionKeepsField(ActiveControl act)'), 'UIA invoke transition helper must exist')
    assert.ok(side.includes('private static bool FieldFocusOkForEdit(ActiveControl act)'), 'one shared edit focus guard must exist')
    assert.ok(side.includes('return HasCurrentFieldFocus(act) || InvokeTransitionKeepsField(act);'), 'shared edit focus guard must require strict field or invoke-transition focus')
    assert.ok(side.includes('if (now - _emptyFgSince > 1000) return false;'), 'invoke transition must be time-bounded')
    assert.ok(side.includes('var sameField = (act.OwnHwnd && act.ControlHwnd != IntPtr.Zero && winFocus == act.ControlHwnd) || element.Current.HasKeyboardFocus;'), 'invoke transition must require real keyboard focus on the tracked element')
    assert.ok(side.includes('if (!FieldFocusOkForEdit(act)) RestoreFieldFocus(act);'), 'post-Select focus check must use the shared guard')
    assert.ok(side.includes('if (!FieldFocusOkForEdit(act)) return false;'), 'typing chunk check must use the shared guard')
    assert.ok(!side.includes('&& !InvokeTransitionKeepsField(act)))'), 'the old split replace guard must be replaced by the shared guard')
    assert.ok(side.includes('var queuedLine = line;'), 'stdin reader must capture each line before queueing work')
    assert.ok(side.includes('ThreadPool.QueueUserWorkItem(_ => HandleLine(queuedLine, queuedAt));'), 'queued work must use the captured line and arrival time, not the mutable loop variable')
    assert.ok(side.includes('The text did not change as expected. Pencraft will check it again.'), 'failed native read-back must return an error instead of retyping')
  })

  await test('native-source: replace_span write budget refuses a late edit after main has timed out', () => {
    const side = findSource('sidecar/PencraftUia/Program.cs')
    assert.ok(side.includes('private const int ReplaceWriteBudgetMs = 5000;'), 'replace write budget must end before main\'s 7 s replace deadline')
    assert.ok(side.includes('private static void HandleLine(string line, long receivedAt = 0)'), 'commands must carry their stdin arrival time')
    assert.ok(side.includes('var receivedAt = Environment.TickCount64;'), 'stdin reader must stamp arrival before queueing')
    assert.ok(side.includes('ThreadPool.QueueUserWorkItem(_ => HandleLine(queuedLine, queuedAt));'), 'queued work must receive its arrival time')
    assert.ok(side.includes('HandleReplaceSpan(root, cid, receivedAt)'), 'replace_span must receive the arrival time')
    assert.ok(side.includes('private static Dictionary<string, object?> HandleReplaceSpan(JsonElement root, string cid, long receivedAt)'))
    assert.ok(side.includes('var started = receivedAt > 0 ? receivedAt : Environment.TickCount64;'), 'budget must start at arrival so gate waits count')
    assert.ok(side.includes('var writeDeadline = started + ReplaceWriteBudgetMs;'))
    assert.ok(side.includes('if (!WithinWriteBudget(writeDeadline, 300)) return WriteBudgetExhausted(cid, "enter", started);'), 'a replace queued past its budget must not read or write')
    assert.ok(side.includes('if (!WithinWriteBudget(writeDeadline, 300)) return WriteBudgetExhausted(cid, "before_select", started);'), 'a hung ReadText or Select must not fall through to a write')
    assert.ok(side.includes('if (!WithinWriteBudget(writeDeadline, 250)) return WriteBudgetExhausted(cid, "before_native", started);'))
    assert.ok(side.includes('TryNativeEditReplace(act, start, end, current, expected, replacement, writeDeadline, out var selectionChanged, out var nativeAttempted)'))
    assert.ok(side.includes('if (!WithinWriteBudget(writeDeadline, 300)) return WriteBudgetExhausted(cid, "before_typed", started);'))
    assert.ok(side.includes('SendReplacement(act, replacement, writeDeadline)'))
    assert.ok(side.includes('return ErrorResult("native_undo_unavailable", "This control cannot keep native undo for the correction. The text was not changed.");'), 'controls without a native undo path must be refused without mutation')
    assert.equal(side.includes('vp.SetValue(newValue)'), false, 'ValuePattern must never replace the whole field and drop native undo')
    assert.ok(side.includes('private static bool TryNativeEditReplace(ActiveControl act, int start, int end, string current, string expected, string replacement, long writeDeadline, out bool selectionChanged, out bool nativeAttempted)'))
    assert.ok(side.includes('Trace("native_edit refused write-budget stage=getsel");'), 'native edit must refuse when its budget is gone')
    assert.ok(side.includes('var getSelTimeout = BudgetedSendTimeout(writeDeadline, 1500);'), 'native GETSEL wait must be clamped to the budget')
    assert.ok(side.includes('Trace("native_edit target-lost-before-write write-budget");'), 'native edit must recheck the budget immediately before EM_REPLACESEL')
    assert.ok(side.includes('var replaceTimeout = BudgetedSendTimeout(writeDeadline, 1500);'), 'EM_REPLACESEL wait must be clamped to the budget')
    assert.ok(side.includes('private static bool SendReplacement(ActiveControl act, string replacement, long writeDeadline)'))
    assert.ok(side.includes('Trace("typed replace write-budget-exhausted");'), 'typed chunks must stop when the budget is gone')
    assert.ok(side.includes('private static bool WithinWriteBudget(long writeDeadline, int marginMs)'))
    assert.ok(side.includes('private static int BudgetedSendTimeout(long writeDeadline, int maxMs)'))
  })

  await test('native-source: hung targets are probed before foreground activation so SetForegroundWindow cannot block the focus command', () => {
    const side = findSource('sidecar/PencraftUia/Program.cs')
    assert.ok(side.includes('private static bool IsWindowResponsive(IntPtr hwnd, int timeoutMs)'), 'bounded responsiveness probe must exist')
    assert.ok(side.includes('SendMessageTimeout(hwnd, 0 /* WM_NULL */, IntPtr.Zero, IntPtr.Zero, SmtoAbortIfHung, (uint)Math.Max(1, timeoutMs), out _)'), 'probe must use a bounded WM_NULL SendMessageTimeout')
    assert.ok(side.includes('if (probeTarget && !IsWindowResponsive(hwnd, 150))'), 'TrySetForeground must probe the target before activating it')
    assert.ok(side.includes('Trace("set-foreground target-unresponsive hwnd=" + hwnd.ToInt64());'), 'unresponsive targets must be traced')
    assert.ok(side.includes('private static bool TrySetForeground(IntPtr hwnd) => TrySetForeground(hwnd, true);'), 'single-argument TrySetForeground must keep probing by default')
    assert.ok(side.includes('private static bool TrySetForeground(IntPtr hwnd, bool probeTarget)'), 'probe must be switchable for internal callers only')
    const restore = side.slice(side.indexOf('private static bool RestoreFieldFocus(ActiveControl act)'), side.indexOf('// ------------------------------------------------------------------ Commands'))
    assert.ok(restore.includes('TrySetForeground(act.TopHwnd)'), 'restore must use the probing foreground switch')
    assert.ok(restore.includes('TryRunFocusWorker("foreground", activateWait, state =>'), 'restore must run foreground activation inside the bounded focus worker')
    assert.ok(restore.includes('Trace("focus worker cancelled kind=foreground after-activate"); return false;'), 'a late activation must check cancellation before reporting focus')
    assert.ok(restore.includes('if (Environment.TickCount64 >= deadline) break;'), 'an abandoned activation must end the restore loop at its deadline')
  })

  await test('native-source: main reconciles hover from the cursor when overlays appear under a still pointer', () => {
    const src = findSource('electron/main.ts')
    assert.ok(src.includes('function reconcileHoverFromCursor()'), 'cursor hover reconcile helper must exist')
    assert.ok(src.includes('function issueAtPoint(state: LiveState, point'), 'main must hit-test issues at the cursor')
    assert.ok(src.includes('function cardIssueAtPoint(state: LiveState, point'), 'main must hit-test the visible card at the cursor')
    assert.ok(src.includes('let nextUnderline: string | null = null'), 'card hover must take priority over underline hover under the pointer')
    assert.ok(src.includes('underlineWin && !underlineWin.isDestroyed() && underlineWin.isVisible()'), 'underline hover reconciliation must require the visible underline window')
    assert.ok(src.includes('nextUnderline = issueAtPoint(state, cursor)'), 'underline hover must use the cursor hit-test only inside the visible underline bounds')
    assert.ok(src.includes('setInterval(reconcileHoverFromCursor, 80).unref?.()'), 'hover reconciliation must poll while overlays can appear under a stationary pointer')
    assert.ok(src.includes("win.setAlwaysOnTop(true, 'screen-saver')"), 'card must re-assert topmost after show')
    assert.ok(src.includes('win.moveTop()'), 'card must move above normal windows')
  })

  await test('native-source: live-session.ts keeps the stale span guards', () => {
    const sessionSrc = findSource('electron/live-session.ts')
    assert.ok(sessionSrc.includes('const stillMatches = (issue: Issue): boolean =>'))
    assert.ok(sessionSrc.includes('incoming.slice(issue.start, issue.end) === issue.original'))
    assert.ok(sessionSrc.includes('private expireStale(act: ActiveField, error: string)'))
    assert.ok(sessionSrc.includes('act.text.slice(issue.start, issue.end) !== issue.original'))
    assert.ok(sessionSrc.includes('const fresh = span.start >= 0 && span.end <= act.text.length && span.end > span.start &&'))
  })

  await test('native-source: Program.cs never captures browser UI or web fields', () => {
    assert.ok(program.includes('private static readonly HashSet<string> BrowserProcesses'), 'Program.cs must define the hard browser process set')
    for (const proc of ['chrome.exe', 'msedge.exe', 'brave.exe', 'firefox.exe', 'opera.exe', 'vivaldi.exe', 'arc.exe', 'chromium.exe', 'thorium.exe', 'iexplore.exe']) {
      assert.ok(program.includes(`"${proc}"`), `browser set must include ${proc}`)
    }
    assert.ok(program.includes('private static bool IsBrowserProcessName(string proc)'), 'browser helper must exist')
    const refresh = between(program, 'private static void RefreshFocusLocked(bool force)', 'private static bool TrySetForeground(IntPtr hwnd)', 'RefreshFocusLocked')
    assert.ok(refresh.includes('if (IsBrowserProcessName(fgProc))'), 'foreground browser must be excluded')
    assert.ok(refresh.includes('browser-excluded proc='), 'browser exclusion must be traced')
    assert.ok(refresh.includes('if (IsBrowserProcessName(focusProc))'), 'focused browser elements must be excluded')
    const findEditable = between(program, 'private static AutomationElement? FindEditable(AutomationElement focused)', '// Ghost/placeholder text', 'FindEditable')
    assert.ok(findEditable.includes('if (IsBrowserProcess(focused)) return null;'), 'FindEditable must reject browser elements')
    const fallbackLine = program.split('\n').find((line) => line.includes('return proc is "winword.exe"') && line.includes('notepad.exe')) || ''
    assert.ok(fallbackLine.length > 0, 'document fallback process list must exist')
    assert.ok(!/chrome\.exe|msedge\.exe|brave\.exe|firefox\.exe/.test(fallbackLine), 'document fallback must not list browser processes')
    const replace = between(program, 'private static Dictionary<string, object?> HandleReplaceSpan(JsonElement root', 'private static bool VerifyReplaced(', 'HandleReplaceSpan')
    assert.ok(replace.includes('browser_excluded'), 'replace_span must refuse browser fields')
    const paste = between(program, 'private static Dictionary<string, object?> HandlePasteAtField', 'private static bool SendControlKey', 'HandlePasteAtField')
    assert.ok(paste.includes('browser_excluded'), 'paste_at_field must refuse browser fields')
    const focus = between(program, 'private static Dictionary<string, object?> HandleFocusField', '// The Win32 focus control of the foreground window', 'HandleFocusField')
    assert.ok(focus.includes('browser_excluded'), 'focus_field must refuse browser fields')
  })

  await test('native-source: live-session hard-excludes browser processes from native tracking', () => {
    const sessionSrc = findSource('electron/live-session.ts')
    assert.ok(sessionSrc.includes('const NATIVE_EXCLUDED_BROWSER_PROCESSES = new Set(['), 'browser hard-exclusion set must exist')
    for (const proc of ["'chrome.exe'", "'msedge.exe'", "'brave.exe'", "'firefox.exe'", "'opera.exe'", "'vivaldi.exe'", "'arc.exe'", "'chromium.exe'", "'thorium.exe'", "'iexplore.exe'"]) {
      assert.ok(sessionSrc.includes(proc), `live-session browser set must include ${proc}`)
    }
    assert.ok(sessionSrc.includes('function isNativeExcludedBrowser(processName: string): boolean'), 'browser predicate must exist')
    const shouldTrack = between(sessionSrc, 'private shouldTrack(', '/* ----------------------------- UIA events', 'shouldTrack')
    assert.ok(shouldTrack.includes('if (isNativeExcludedBrowser(proc)) return false'), 'shouldTrack must exclude browsers even when extension is disconnected')
    assert.ok(shouldTrack.includes('if (this.deps.isExtensionCovered(proc)) return false'), 'extension-covered apps must remain excluded')
  })

  await test('native-source: main.ts uses collision-aware external badge placement only', () => {
    const src = findSource('electron/main.ts')
    assert.ok(src.includes('placeBadgeOutsideField,'), 'main must import the shared placement module')
    assert.ok(!src.includes('BUBBLE_INSET'), 'inside-field inset constant must be gone')
    assert.ok(!src.includes('function bubbleAnchor('), 'inside-field anchor helper must be gone')
    assert.ok(!src.includes('function bubbleBounds('), 'inside-field bounds helper must be gone')
    const placement = between(src, 'function bubblePlacement(state: LiveState, control: LiveRect)', 'function setBubbleInteractive', 'bubblePlacement')
    assert.ok(placement.includes('placeBadgeOutsideField(field, BUBBLE_BADGE, options)'), 'bubblePlacement must use the shared external placement')
    assert.ok(placement.includes('placeBadgeAt(field, BUBBLE_BADGE, auto.x + saved.dx, auto.y + saved.dy'), 'saved offsets must be revalidated against collisions')
    assert.ok(src.includes('bubbleFlip = placement.flip'), 'flip state must be tracked')
    assert.ok(src.includes("win.webContents.send('live:state', { ...state, bubbleFlip: placement.flip })"), 'flip state must be sent to the renderer')
    assert.ok(src.includes('function setBubbleInteractive(on: boolean)'), 'interactive hit region must be flip-aware')
  })

  await test('native-source: extension places its badge outside the field and avoids composer controls', () => {
    const content = findSource('extension/content.js')
    assert.ok(!content.includes('function pillPosition('), 'inside-field pill positioning must be gone')
    assert.ok(content.includes('function placeBadgeOutsideField('), 'extension must use external anchors')
    assert.ok(content.includes("const BADGE_SIDES = ['right', 'left', 'below', 'above']"), 'extension must try all four external sides')
    assert.ok(content.includes('function collectComposerObstacles('), 'composer controls must be obstacles')
    assert.ok(content.includes('if (rectsHit(win, field)) return null'), 'badge window must never intersect the field')
    assert.ok(content.includes("const selector = 'button, [role=\"button\"], input[type=\"submit\"], input[type=\"button\"], [role=\"combobox\"]'"), 'send/voice controls must be collected as obstacles')
    assert.ok(content.includes('if (node !== el &&'), 'placeholder exclusion must not skip the editable root itself')
    assert.ok(content.includes('new ResizeObserver(() => scheduleRender())'), 'composer growth must trigger badge re-placement')
    assert.ok(content.includes('new MutationObserver(onLayoutChange)'), 'composer control changes must trigger badge re-placement')
    assert.ok(content.includes('clearLayoutObservers()'), 'layout observers must be cleaned up when a field changes')
    assert.ok(content.includes("node.hasAttribute?.('data-placeholder')"), 'descendant placeholder nodes must still be skipped')
    assert.ok(content.includes('return null') && content.includes('activePlacement = null'), 'placement must be able to hide the badge')
    assert.ok(content.includes('.bwrap.ctls-left .bctls { right: 100%; top: 0; }'), 'controls must anchor outward on the left')
    assert.ok(content.includes('.bwrap.ctls-right .bctls { left: 100%; top: 0; }'), 'controls must anchor outward on the right')
    assert.ok(content.includes('.bwrap.ctls-above .bctls { bottom: 100%; left: 0; }'), 'controls must anchor outward above')
    assert.ok(content.includes('.bwrap.ctls-below .bctls { top: 100%; left: 0; }'), 'controls must anchor outward below')
    assert.ok(content.includes('if (drag.placement && !badgePlacementAt('), 'drag must be validated against field and controls')
    assert.ok(content.includes('placeBadgeOutsideField(rectFromClient(control)'), 'tone badge must use external placement')
  })

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

void main()
