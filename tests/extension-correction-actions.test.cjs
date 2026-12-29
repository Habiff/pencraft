const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const source = fs.readFileSync(path.join(__dirname, '..', 'extension', 'content.js'), 'utf8')
const slice = (a,b) => source.slice(source.indexOf(a), source.indexOf(b))
const implementation = slice('  function mergeIssues(', '  function rebuildIssues()') +
  slice('  function correctionFieldMatches(', '  function dismissIssue(') +
  slice('  function beginActionPress(', '  function scheduleRender() {') +
  slice('  function rectsHit(', '  function placeBadgeOutsideField(') +
  slice('  function updateCorrectionAlert(', '  function render() {') +
  slice('  function onInputEvent(', '  /* -------------------------------- Events')
function setup(text = 'teh test. An eror.') {
  const events = [], reads = []
  const el = {
    value: text, isConnected: true, selectionStart: 0, selectionEnd: 0,
    focus() { ctx.focused = this }, setSelectionRange(a,b) { this.selectionStart = a; this.selectionEnd = b }
  }
  const target = { el, kind: 'input' }
  const issue = { id: 'b-0-3', start: 0, end: 3, original: 'teh', replacement: 'the', category: 'Spelling', source: 'built-in' }
  const ctx = {
    active: target, focused: el, currentText: text.slice(0,20000), MAX_CHARS: 20000,
    issues: [issue], coreIssues: [issue], aiIssues: [], aiText: '', checkSeq: 0,
    correctionBusy: false, correctionError: '', correctionSequence: 0, hoverIssueId: null,
    correctionAlert: { textContent: '', hidden: true, style:{}, offsetHeight:50 },
    IS_FIREFOX: false,
    window:{ innerWidth:800,innerHeight:600 }, PEN_SIZE:32, PEN_EDGE:6,
    clamp:(v,min,max)=>Math.max(min,Math.min(v,max)), expanding:false, snippetPicker:null,
    activate:()=>{}, fetchSnippets:async()=>{}, openSnippetPicker:()=>{events.push('picker');return true},
    maybeAutoExpand:()=>events.push('expand'), textChanged:t=>{ctx.currentText=t},
    bridgeConnected: true, siteOff: false, host: null,
    document: { hidden: false, hasFocus: () => true, execCommand(_cmd,_show,replacement) {
      events.push('exec')
      el.value = el.value.slice(0,el.selectionStart) + replacement + el.value.slice(el.selectionEnd)
      return true
    } },
    focusedElement: () => ctx.focused,
    isEditableElement: e => e === el ? target : null,
    editableFromTarget: e => e === el ? target : null,
    safeSend: event => events.push(event),
    cancelTimers: () => {}, rebuildIssues: () => {}, scheduleOffline: t => reads.push(t),
    readText: () => el.value.slice(0,20000),
    extractEditable: () => ({text:el.value}), setTimeout, clearTimeout,
    actionPress:null, actionPressTimer:null, scheduleRender: () => events.push('render')
  }
  vm.createContext(ctx)
  vm.runInContext(implementation,ctx)
  return {ctx,el,target,issue,events,reads}
}
test('single native correction exact readback and one receipt', async()=> {
  const {ctx,el,target,issue,events}=setup()
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),true)
  assert.equal(el.value,'the test. An eror.')
  assert.equal(events.filter(x=>x==='exec').length,1)
  assert.equal(events.filter(x=>x.type==='pc-fix-accepted').length,1)
})
test('wrong field untouched', async()=> {
  const {ctx,el,target,issue,events}=setup()
  ctx.focused={}
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.equal(el.value,'teh test. An eror.')
  assert.equal(events.filter(x=>x==='exec'||x.type==='pc-fix-accepted').length,0)
})
test('protected field untouched even if still focused', async()=> {
  const {ctx,el,target,issue,events}=setup()
  ctx.isEditableElement=()=>null
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.equal(el.value,'teh test. An eror.')
  assert.equal(events.filter(x=>x==='exec'||x.type==='pc-fix-accepted').length,0)
})
test('stale field text before click untouched',async()=> {
  const {ctx,el,target,issue,events}=setup()
  el.value='and test. An eror.'
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.equal(el.value,'and test. An eror.')
  assert.equal(events.filter(x=>x==='exec'||x.type==='pc-fix-accepted').length,0)
})
test('stale same id with changed suggestion cannot apply', async()=> {
  const {ctx,target,issue,events}=setup()
  ctx.issues=[{...issue,replacement:'then'}]
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.equal(events.filter(x=>x==='exec'||x.type==='pc-fix-accepted').length,0)
})
test('wrong text after native transaction never logs success or retries',async()=> {
  const {ctx,el,target,issue,events}=setup()
  ctx.document.execCommand=()=>{events.push('exec');el.value='wrong';return true}
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.equal(el.value,'wrong')
  assert.deepEqual(events,['exec'])
})
test('host rejects native transaction no setter fallback or false receipt', async()=> {
  const {ctx,el,target,issue,events}=setup()
  ctx.document.execCommand=()=>{events.push('exec');return true}
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.equal(el.value,'teh test. An eror.')
  assert.deepEqual(events,['exec'])
})
test('asynchronous immediate host revert is detected',async()=> {
  const {ctx,el,target,issue,events}=setup()
  const native=ctx.document.execCommand
  ctx.document.execCommand=(...args)=>{const result=native(...args);setTimeout(()=>{el.value='teh test. An eror.'},0);return result}
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.deepEqual(events,['exec'])
})
test('rapid duplicate activation logs exactly one edit',async()=> {
  const {ctx,target,issue,events}=setup()
  const text=ctx.currentText
  const a = ctx.acceptIssue(issue, target, text)
  const b = ctx.acceptSentence(issue, target, text, ctx.sentenceGroup(issue))
  assert.deepEqual(await Promise.all([a,b]),[true,false])
  assert.equal(events.filter(x=>x==='exec').length,1)
})
test('whole sentence applies in one transaction, preserves later sentence',async()=> {
  const {ctx,el,target,issue,events}=setup('teh eror. Leave this.')
  const second={...issue,id:'b-4-8',start:4,end:8,original:'eror',replacement:'error'}
  ctx.issues=[issue,second]
  assert.equal(await ctx.acceptSentence(issue,target,ctx.currentText,ctx.sentenceGroup(issue)),true)
  assert.equal(el.value,'the error. Leave this.')
  assert.equal(events.filter(x=>x==='exec').length,1)
  assert.equal(events.find(x=>x.type==='pc-fix-accepted').count,2)
})
test('mid-selection focus switch prevents native key insertion',async()=> {
  const {ctx,el,target,issue,events}=setup()
  el.setSelectionRange=(a,b)=>{el.selectionStart=a;el.selectionEnd=b;ctx.focused={}}
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.equal(events.filter(x=>x==='exec'||x.type==='pc-fix-accepted').length,0)
})
test('full document tail beyond check cap is preserved',async()=> {
  const tail='x'.repeat(22000)
  const {ctx,el,target,issue}=setup('teh '+tail)
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),true)
  assert.equal(el.value,'the '+tail)
})
test('pointer press preserves action transaction until matching release',()=> {
  const {ctx,events}=setup()
  ctx.beginActionPress({isPrimary:true,button:0,pointerId:0})
  assert.equal(ctx.actionPress,0)
  ctx.beginActionPress({isPrimary:true,button:0,pointerId:2})
  assert.equal(ctx.actionPress,0)
  ctx.finishActionPress({pointerId:2})
  assert.equal(ctx.actionPress,0)
  ctx.finishActionPress({pointerId:0})
  assert.equal(ctx.actionPress,null)
  assert.deepEqual(events,['render'])
})
test('render and assist rebuild both defer during press, release deferred after pointerup',()=>{
  assert.match(source,/if \(drag \|\| actionPress !== null\) return/)
  assert.match(source,/if \(!assistEl \|\| !assistParts \|\| actionPress !== null\) return/)
  assert.match(source,/setTimeout\(\(\) => finishActionPress\(event\), 0\)/)
})

test('sentence group changing while button held never applies unseen suggestion',async()=> {
  const {ctx,el,target,issue,events}=setup('teh eror. Leave this.')
  const second={...issue,id:'b-4-8',start:4,end:8,original:'eror',replacement:'error'}
  ctx.issues=[issue,second]
  const rendered=ctx.sentenceGroup(issue)
  ctx.issues=[issue,{...second,replacement:'fault'}]
  assert.equal(await ctx.acceptSentence(issue,target,ctx.currentText,rendered),false)
  assert.equal(el.value,'teh eror. Leave this.')
  assert.equal(events.filter(x=>x==='exec'||x.type==='pc-fix-accepted').length,0)
  assert.match(ctx.correctionError,/changed/)
})
test('sentence group disappearance while held never falls back to single',async()=> {
  const {ctx,el,target,issue,events}=setup('teh eror. Leave this.')
  const second={...issue,id:'b-4-8',start:4,end:8,original:'eror',replacement:'error'}
  ctx.issues=[issue,second]
  const rendered=ctx.sentenceGroup(issue)
  ctx.issues=[issue]
  assert.equal(await ctx.acceptSentence(issue,target,ctx.currentText,rendered),false)
  assert.equal(el.value,'teh eror. Leave this.')
  assert.equal(events.filter(x=>x==='exec'||x.type==='pc-fix-accepted').length,0)
})
test('failed-action alert is attached to the Shadow DOM before it can be shown',()=> {
  const ensure = source.slice(source.indexOf('  function ensureUi() {'), source.indexOf('  function focusedElement()'))
  assert.match(ensure, /shadow\.append\(style, underlay, layer, correctionAlert\)/)
  assert.doesNotMatch(ensure, /shadow\.append\(style, underlay, layer\)/)
})

test('persistent failed-action alert remains visible with all issues cleared',async()=> {
  const {ctx,target,issue}=setup()
  ctx.document.execCommand=()=>false
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.equal(ctx.issues.length,0)
  // Render supplies activePlacement and activeObstacles in the real extension.
  // Exercise the actual collision-aware helpers, not a stub accepting all placements.
  ctx.activePlacement={field:{x:100,y:200,width:160,height:100},window:{x:300,y:200,width:32,height:32},pad:{}}
  ctx.activeObstacles=[]
  ctx.updateCorrectionAlert({x:300,y:200})
  assert.equal(ctx.correctionAlert.hidden,false)
  assert.match(ctx.correctionAlert.textContent,/Could not safely/)
  ctx.updateCorrectionAlert({x:300,y:200})
  assert.equal(ctx.correctionAlert.hidden,false)
  // The failure stays recorded but no alert may overlap obstacles.
  ctx.activeObstacles=[{x:0,y:0,width:800,height:600}]
  ctx.updateCorrectionAlert({x:300,y:200})
  assert.equal(ctx.correctionAlert.hidden,true)
  assert.match(ctx.correctionAlert.textContent,/Could not safely/)
  ctx.activeObstacles=[]
  ctx.updateCorrectionAlert({x:300,y:200})
  assert.equal(ctx.correctionAlert.hidden,false)
  ctx.active=null
  ctx.updateCorrectionAlert(null)
  assert.equal(ctx.correctionAlert.hidden,true)
  assert.equal(ctx.correctionAlert.textContent,'')
})
test('correction input event cannot trigger snippet expansion or backslash picker',async()=> {
  const {ctx,el,events}=setup()
  ctx.correctionBusy=true
  el.value='teh ;snippet'
  ctx.onInputEvent({target:el,composedPath:()=>[el],inputType:'insertText',data:';'})
  el.value='teh \\'
  ctx.onInputEvent({target:el,composedPath:()=>[el],inputType:'insertText',data:'\\'})
  await new Promise(r=>setTimeout(r,0))
  assert.equal(events.filter(x=>x==='picker'||x==='expand').length,0)
  assert.equal(ctx.currentText,el.value)
})
test('pending snippet picker cannot open after a correction starts and completes',async()=> {
  const {ctx,el,events}=setup()
  let resolveFetch
  ctx.fetchSnippets=()=>new Promise(r=>{resolveFetch=r})
  el.value='teh \\'
  ctx.onInputEvent({target:el,composedPath:()=>[el],inputType:'insertText',data:'\\'})
  assert.equal(typeof resolveFetch,'function')
  ctx.correctionSequence++
  resolveFetch()
  await new Promise(r=>setTimeout(r,0))
  assert.equal(events.filter(x=>x==='picker').length,0)
})

function richSetup(crossNode=false) {
  const result=setup('teh test')
  const {ctx,el,target,issue}=result
  target.kind='ce'
  const first={nodeType:3}, second=crossNode?{nodeType:3}:first
  ctx.rangeFromMap=(_map,start,end)=>({startContainer:first,endContainer:second,start,end,toString:()=>el.value.slice(start,end)})
  ctx.extractEditable=()=>({text:el.value,map:[]})
  ctx.window.getSelection=()=>({removeAllRanges(){},addRange(range){el.selectionStart=range.start;el.selectionEnd=range.end}})
  return result
}
test('same text-node rich correction uses native edit transaction',async()=> {
  const {ctx,el,target,issue,events}=richSetup()
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),true)
  assert.equal(el.value,'the test')
  assert.equal(events.filter(x=>x==='exec').length,1)
})
test('cross-node rich correction refuses to flatten formatting or remove islands',async()=> {
  const {ctx,el,target,issue,events}=richSetup(true)
  assert.equal(await ctx.acceptIssue(issue,target,ctx.currentText),false)
  assert.equal(el.value,'teh test')
  assert.equal(events.filter(x=>x==='exec'||x.type==='pc-fix-accepted').length,0)
  assert.match(ctx.correctionError,/formatting boundaries/)
})
test('zero-length rich insertion is not offered; direct stale attempt fails safely',async()=> {
  const {ctx,el,target,issue,events}=richSetup()
  const insert={...issue,start:1,end:1,original:'',replacement:'n'}
  assert.equal(ctx.mergeIssues([insert],[]).length,0)
  ctx.issues=[insert]
  assert.equal(await ctx.acceptIssue(insert,target,ctx.currentText),false)
  assert.equal(el.value,'teh test')
  assert.equal(events.filter(x=>x==='exec'||x.type==='pc-fix-accepted').length,0)
  assert.match(ctx.correctionError,/manual insertion/)
})
