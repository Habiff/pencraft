// Fictional native bridge fixtures. No real editor, provider or credential access.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { LiveSession } from '../electron/live-session'
import type { Issue, Settings } from '../shared/types'
import type { LiveFieldClient, UiaReplaceResult } from '../electron/uia'

type Request = Parameters<LiveFieldClient['replaceSpan']>[0]
const rect = { x: 1, y: 1, width: 100, height: 100 }
function sampleIssues(text: string): Issue[] {
  return [...text.matchAll(/\b(teh|jump)\b/g)].map((m) => ({
    id: m[0] + ':' + m.index, start: m.index!, end: m.index! + m[0].length,
    original: m[0], replacement: m[0] === 'teh' ? 'the' : 'jumps', category: 'Spelling', note: 'fixture', source: 'builtin',
  }))
}
class FakeUia extends EventEmitter implements LiveFieldClient {
  running = true
  calls: Request[] = []
  text = ''
  field = 'field-one'
  refreshes = 0
  mode: 'normal' | 'event-before-ack' | 'false-positive' | 'missing-text' | 'denied' | 'newer-edit' | 'focus-switch' | 'long' = 'normal'
  wait?: Promise<void>
  getSpanRects = async () => ({ rects: [] })
  refresh = () => { this.refreshes++ }
  focus(text: string, field = this.field) {
    this.text = text; this.field = field
    this.emit('focus_changed', { hwnd: '1', fieldId: field, processName: 'fixture.exe', text, controlRect: rect, clipRect: rect })
  }
  change(text: string, field = this.field) {
    this.text = text
    this.emit('text_changed', { hwnd: '1', fieldId: field, text, controlRect: rect })
  }
  async replaceSpan(payload: Request): Promise<UiaReplaceResult> {
    this.calls.push(payload)
    await this.wait
    if (payload.fieldId !== this.field || payload.expectedFieldText !== this.text ||
        this.text.slice(payload.start, payload.end) !== payload.expectedText)
      return { ok: false, code: 'field_changed' }
    if (this.mode === 'denied') return { ok: false, code: 'field_changed', error: 'Fixture focus denied' }
    if (this.mode === 'long') return { ok: false, code: 'field_limit' }
    const after = this.text.slice(0, payload.start) + payload.replacement + this.text.slice(payload.end)
    if (this.mode === 'false-positive') return { ok: true, text: 'wrong remaining content' }
    if (this.mode === 'missing-text') return { ok: true }
    if (this.mode === 'newer-edit') {
      const changed = after + ' NEW'
      this.text = after
      this.change(changed)
      // Sidecar accepted the expected field, but its read-back is the newer
      // user's field; the session must reject it and preserve that edit.
      return { ok: true, text: changed }
    }
    this.text = after
    if (this.mode === 'event-before-ack') this.change(after)
    if (this.mode === 'focus-switch') this.focus('unrelated', 'field-two')
    return { ok: true, text: after }
  }
}
const settings = { liveCheckingEnabled: true, pausedApps: [], personalDictionary: [], engineMode: 'offline', showInlineUnderlines: false } as unknown as Settings
async function fixture(text = 'teh fox jump.', field = 'field-one') {
  const uia = new FakeUia()
  const session = new LiveSession({
    uia, getSettings: () => settings, checkOffline: async input => ({ issues: sampleIssues(input), languageName: 'English' }),
    resolveAiEndpoint: async () => null, isExtensionCovered: () => false, addDictionaryWord: () => [], onState: () => {},
  })
  uia.emit('ready')
  uia.focus(text, field)
  await Promise.resolve()
  await Promise.resolve()
  const state = session.getState()
  assert.ok(state.issues.length)
  return { uia, session, state, issue: state.issues[0], target: state.correctionTarget }
}
test('single correction targets exact field and full snapshot, receives exact readback', async () => {
  const f = await fixture()
  try {
    assert.equal((await f.session.accept(f.issue.id, f.state.correctionTarget)).ok, true)
    assert.equal(f.session.getActiveText(), 'the fox jump.')
    assert.equal(f.uia.calls[0].fieldId, 'field-one')
    assert.equal(f.uia.calls[0].expectedFieldText, 'teh fox jump.')
    assert.equal(f.uia.calls.length, 1)
  } finally { f.session.dispose() }
})
test('sentence fixes use one atomic span and count two edits', async () => {
  const f = await fixture()
  try {
    const res = await f.session.acceptSentence(f.issue.id, f.state.correctionTarget)
    assert.equal(res.ok,true); assert.equal(res.count,2)
    assert.equal(f.session.getActiveText(),'the fox jumps.'); assert.equal(f.uia.calls.length,1)
    assert.equal(f.uia.calls[0].expectedText,'teh fox jump.')
  } finally { f.session.dispose() }
})
test('same issue in newly focused field cannot be corrected using stale card',async()=>{
  const f=await fixture()
  try {
    f.uia.focus('teh fox jump.','field-two'); await Promise.resolve(); await Promise.resolve()
    assert.notEqual(f.session.getState().correctionTarget,f.state.correctionTarget)
    assert.equal((await f.session.accept(f.issue.id,f.state.correctionTarget)).ok,false)
    assert.equal((await f.session.acceptSentence(f.issue.id,f.state.correctionTarget)).ok,false)
    assert.equal(f.uia.calls.length,0)
  } finally {f.session.dispose()}
})
test('same field changed outside issue invalidates old card',async()=>{
 const f=await fixture()
 try {f.uia.change('teh fox jump. user input'); assert.equal((await f.session.accept(f.issue.id,f.state.correctionTarget)).ok,false); assert.equal(f.uia.calls.length,0)} finally {f.session.dispose()}
})
test('old text event from same top window but different field is ignored',async()=>{
 const f=await fixture()
 try { f.uia.emit('text_changed',{hwnd:'1',fieldId:'other',text:'wrong'});assert.equal(f.session.getActiveText(),'teh fox jump.')} finally {f.session.dispose()}
})
for(const mode of ['false-positive','missing-text','denied','long'] as const) test(mode+' cannot report successful fix',async()=>{
 const f=await fixture()
 try{f.uia.mode=mode;assert.equal((await f.session.accept(f.issue.id,f.state.correctionTarget)).ok,false);assert.equal(f.session.getActiveText(),'teh fox jump.');assert.equal(f.uia.calls.length,1)}finally{f.session.dispose()}
})
test('text-change event before acknowledgement does not apply correction twice', async()=>{
 const f=await fixture('teh fox jump.')
 try{f.uia.mode='event-before-ack';assert.equal((await f.session.acceptSentence(f.issue.id,f.state.correctionTarget)).ok,true);assert.equal(f.session.getActiveText(),'the fox jumps.')}finally{f.session.dispose()}
})
test('newer user input after confirmed correction remains untouched',async()=>{
 const f=await fixture()
 try{
   f.uia.mode='newer-edit'
   const res=await f.session.accept(f.issue.id,f.state.correctionTarget)
   assert.equal(res.ok,false)
   assert.match(res.error??'',/did not confirm|text changed/i)
   assert.equal(f.session.getActiveText(),'the fox jump. NEW')
   assert.equal(f.uia.calls.length,1)
 }finally{f.session.dispose()}
})
test('focus switch after verified correction does not overwrite new field',async()=>{
 const f=await fixture()
 try{
   f.uia.mode='focus-switch'
   const res=await f.session.accept(f.issue.id,f.state.correctionTarget)
   assert.equal(res.ok,false)
   assert.equal(f.session.getActiveText(),'unrelated')
 }finally{f.session.dispose()}
})
test('100 rapid duplicate single and sentence actions result in one write',async()=>{
 const f=await fixture()
 let release!:()=>void
 f.uia.wait=new Promise<void>(r=>release=r)
 try {
   const pending=f.session.accept(f.issue.id,f.state.correctionTarget)
   const rest=await Promise.all(Array.from({length:100},(_,i)=>i%2?f.session.accept(f.issue.id,f.state.correctionTarget):f.session.acceptSentence(f.issue.id,f.state.correctionTarget)))
   assert.ok(rest.every(x=>!x.ok));assert.equal(f.uia.calls.length,1)
   release();assert.equal((await pending).ok,true)
   assert.equal((await f.session.accept(f.issue.id,f.state.correctionTarget)).ok,false)
   assert.equal(f.uia.calls.length,1)
 }finally{release();f.session.dispose()}
})
test('long, Unicode/CRLF sample preserves surrounding text',async()=>{
 const before='≡ƒÖé prior\r\n'+'x'.repeat(18_000)+' teh fox jump.'
 const f=await fixture(before)
 try{assert.equal((await f.session.accept(f.issue.id,f.state.correctionTarget)).ok,true);assert.equal(f.session.getActiveText(),before.replace('teh','the'))}finally{f.session.dispose()}
})
test('changed same-text suggestion set rejects previously rendered sentence button', async()=>{
 const f=await fixture()
 try {
   const internal=f.session as unknown as {coreIssues: Issue[]; rebuildIssues():void}
   // Simulate a second checker replacing its suggestions without changing the underlying field.
   internal.coreIssues=[f.issue]
   internal.rebuildIssues()
   assert.notEqual(f.session.getState().correctionTarget,f.state.correctionTarget)
   assert.equal((await f.session.acceptSentence(f.issue.id,f.state.correctionTarget)).ok,false)
   assert.equal(f.uia.calls.length,0)
 } finally {f.session.dispose()}
})
