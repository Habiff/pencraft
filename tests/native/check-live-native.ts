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
  replaceCalls: Array<{ start: number; end: number; expectedText: string; replacement: string; fieldId?: string; hwnd?: string; controlHwnd?: string }> = []
  rectCalls: Array<Array<{ id: string; start: number; end: number; text?: string }>> = []
  rects: Array<{ id: string; rects: Array<{ x: number; y: number; width: number; height: number }> }> = []
  async replaceSpan(payload: { start: number; end: number; expectedText: string; replacement: string; fieldId?: string; hwnd?: string; controlHwnd?: string }) {
    this.replaceCalls.push(payload)
    return this.replaceResult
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
  }
}

function textChange(text: string) {
  return { hwnd: 'h1', processName: 'Notepad.exe', text, controlRect: RECT, clipRect: RECT, supportsTextPattern: true }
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
  ]
  const found = candidates.find((candidate) => existsSync(candidate))
  if (!found) throw new Error(`Run from desktop/ or the repository root: ${relativeToDesktop} was not found.`)
  return readFileSync(found, 'utf8')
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
    const result = await session.accept('i1')
    assert.equal(result.ok, true, result.error)
    assert.equal(result.text, 'The cat.')
    assert.deepEqual(uia.replaceCalls, [{ start: 0, end: 3, expectedText: 'Teh', replacement: 'The', fieldId: 'f1', hwnd: 'h1', controlHwnd: 'h1' }])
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
    const changedResult = await changed.session.accept('i1')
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
    const movedResult = await moved.session.accept('i1')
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
    const result = await session.acceptSentence('i1')
    assert.equal(result.ok, true, result.error)
    assert.equal(result.count, 2)
    assert.equal(result.text, 'The cat jumps.')
    assert.equal(uia.replaceCalls.length, 1)
    assert.deepEqual(uia.replaceCalls[0], { start: 0, end: 13, expectedText: 'Teh cat jump.', replacement: 'The cat jumps.', fieldId: 'f1', hwnd: 'h1', controlHwnd: 'h1' })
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
    const changedResult = await changed.session.acceptSentence('i1')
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
    const movedResult = await moved.session.acceptSentence('i1')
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
    const result = await session.acceptSentence('i1')
    assert.equal(result.ok, true, result.error)
    assert.equal(result.text, 'The cat. Then teh dog.')
    assert.equal(live.active.text, 'The cat. Then teh dog.')
    assert.equal(live.issues.length, 1)
    assert.equal(live.issues[0].original, 'teh')
    assert.equal(live.issues[0].start, 14)
    assert.equal(live.issues[0].end, 17)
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
    const result = await session.acceptSentence('i1')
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
    live.handleText({ hwnd: 'h1', text: 'Teh cat.', supportsTextPattern: true, controlRect: RECT, clipRect: RECT })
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
    const freshResult = await fresh.session.acceptSentence('i1')
    assert.equal(freshResult.ok, true, freshResult.error)
    assert.equal(freshResult.count, 1)
    assert.equal(fresh.uia.replaceCalls.length, 1)
    fresh.session.dispose()

    const stale = makeSession()
    stale.live.active = activeField('Notepad.exe', 'X Teh cat.')
    stale.live.issues = [makeIssue('i1', 'Teh', 'The', 'Spelling', 0)]
    stale.live.coreIssues = [makeIssue('i1', 'Teh', 'The', 'Spelling', 0)]
    const staleResult = await stale.session.acceptSentence('i1')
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
    const sendAt = replace.indexOf('SendReplacement(act, replacement)')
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
    assert.ok(program.includes('internal const string Version = "1.4.3";'))
    assert.ok(replace.includes('target_mismatch'), 'replace_span must reject a different target field')
    assert.ok(replace.includes('wantField.Length > 0 && act.FieldId != wantField'), 'replace_span must compare the stable field ID')
  })

  await test('native-source: Program.cs SendReplacement checks focus before each chunk', () => {
    const send = between(
      program,
      'private static bool SendReplacement(ActiveControl act, string replacement)',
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
    assert.ok(restore.includes('TrySetWin32Focus(act, true)'), 'restore must focus the exact tracked control with Win32')
    assert.ok(restore.includes('return false;'), 'restore must fail closed')

    const win32Focus = between(program, 'private static bool TrySetWin32Focus(', 'private static bool TryBoundedUiaSetFocus(', 'TrySetWin32Focus')
    assert.ok(win32Focus.includes('FieldTargetStillValid(act, requireCurrent)'), 'Win32 focus must re-check target identity first')
    assert.ok(win32Focus.includes('GetForegroundWindow() != act.TopHwnd'), 'Win32 focus must require the tracked window in front')
    assert.ok(win32Focus.includes('AttachThreadInput(currentThread, controlThread, true)'), 'Win32 focus must attach the target input thread')
    assert.ok(win32Focus.includes('SetWin32Focus(act.ControlHwnd)'), 'Win32 focus must set focus on the exact tracked control handle')
    assert.ok(win32Focus.includes('AttachThreadInput(currentThread, controlThread, false)'), 'Win32 focus must detach in finally')
    assert.ok(program.includes('GetAncestor(act.ControlHwnd, 2 /* GA_ROOT */) != act.TopHwnd'), 'control identity must belong to the tracked top window')
    assert.ok(program.includes('private static extern IntPtr SetWin32Focus(IntPtr hWnd);'), 'bounded Win32 SetFocus P/Invoke must exist')

    const uiaFocus = between(program, 'private static bool TryBoundedUiaSetFocus(', '/// <summary>\n    /// Put keyboard focus back', 'TryBoundedUiaSetFocus')
    assert.ok(uiaFocus.includes('IsBackground = true'), 'UIA fallback thread must not keep the sidecar alive')
    assert.ok(uiaFocus.includes('done.Wait(waitMs)'), 'UIA fallback wait must be bounded')
    assert.ok(uiaFocus.includes('Math.Min(remaining, FocusUiaWaitMs)'), 'UIA fallback must clamp to the restore deadline')
    assert.ok(!restore.includes('hasFocus=true'), 'the old silent success must stay gone')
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
    const acceptAt = sentence.indexOf('live.acceptSentence(actionId)')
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
    assert.ok(!tail.includes('setBounds'), 'card re-show must not resize the window')
  })

  await test('native-source: sidecar keeps one field ID per edit control across focus changes', () => {
    const side = findSource('sidecar/PencraftUia/Program.cs')
    assert.ok(side.includes('private static readonly Dictionary<long, string> _fieldIds = new();'), 'field IDs must be remembered per control')
    assert.ok(side.includes('var fieldId = StableFieldId(ctrlHwnd.ToInt64());'), 'a new active control must reuse its stable field ID')
    assert.ok(side.includes('private static string StableFieldId(long controlHwnd)'), 'StableFieldId helper must exist')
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
    assert.ok(live.includes('if (this.rectInFlight) {\n      this.rectQueued = text\n      return\n    }'), 'new rect requests must queue only the latest text while one is in flight')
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
    assert.ok(src.includes('TryNativeEditReplace(act, start, end, expected, replacement)'), 'replace must try the native edit path first')
    assert.ok(src.indexOf('TryNativeEditReplace(act, start, end, expected, replacement)') < src.indexOf('var sent = SendReplacement(act, replacement)'))
    assert.ok(src.includes('0x00C2 /* EM_REPLACESEL */'), 'native path must use EM_REPLACESEL')
    assert.ok(src.includes('new IntPtr(1)'), 'EM_REPLACESEL must allow undo (wParam TRUE)')
    assert.ok(src.includes('0x00B0 /* EM_GETSEL */'), 'native path must re-check the live selection before writing')
    assert.ok(src.includes('SendMessageTimeout(hwnd, 0x00C2 /* EM_REPLACESEL */'), 'native write must use SendMessageTimeout with SMTO_ABORTIFHUNG')
    assert.ok(src.includes('SmtoAbortIfHung = 0x0002'), 'SendMessageTimeout must abort on a hung window')
    assert.ok(src.includes('GetClassName(hwnd, sb, sb.Capacity)'), 'only Edit/RichEdit class windows use the native path')
    assert.ok(src.includes('OkResult("native_edit", afterNative)'), 'native path must verify and report the new text')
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
    assert.ok(side.includes('var sameField = (act.ControlHwnd != IntPtr.Zero && winFocus == act.ControlHwnd) || element.Current.HasKeyboardFocus;'), 'invoke transition must require real keyboard focus on the tracked element')
    assert.ok(side.includes('if (!FieldFocusOkForEdit(act)) RestoreFieldFocus(act);'), 'post-Select focus check must use the shared guard')
    assert.ok(side.includes('if (!FieldFocusOkForEdit(act)) return false;'), 'typing chunk check must use the shared guard')
    assert.ok(!side.includes('&& !InvokeTransitionKeepsField(act)))'), 'the old split replace guard must be replaced by the shared guard')
    assert.ok(side.includes('var queuedLine = line;'), 'stdin reader must capture each line before queueing work')
    assert.ok(side.includes('ThreadPool.QueueUserWorkItem(_ => HandleLine(queuedLine));'), 'queued work must use the captured line, not the mutable loop variable')
    assert.ok(side.includes('The text did not change as expected. Pencraft will check it again.'), 'failed native read-back must return an error instead of retyping')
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
    assert.ok(src.includes("win.setAlwaysOnTop(true, 'screen-saver')\n    win.moveTop()"), 'card must re-assert topmost after show')
  })

  await test('native-source: live-session.ts keeps the stale span guards', () => {
    const sessionSrc = findSource('electron/live-session.ts')
    assert.ok(sessionSrc.includes('const stillMatches = (issue: Issue): boolean =>'))
    assert.ok(sessionSrc.includes('incoming.slice(issue.start, issue.end) === issue.original'))
    assert.ok(sessionSrc.includes('private expireStale(act: ActiveField, error: string)'))
    assert.ok(sessionSrc.includes('act.text.slice(issue.start, issue.end) !== issue.original'))
    assert.ok(sessionSrc.includes('const fresh = span.start >= 0 && span.end <= act.text.length && span.end > span.start &&'))
  })

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

void main()
