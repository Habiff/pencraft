const fs=require('node:fs')
const path=require('node:path')
const out=process.argv[2]; if(!out) throw Error('Usage: node tests/extension-native-dom-fixture.cjs <output.html> [--simulate-headless-focus]')
const source=fs.readFileSync(path.join(__dirname,'..','extension','content.js'),'utf8')
const slice=(a,b)=>{const x=source.indexOf(a),y=source.indexOf(b,x);if(x<0||y<x)throw Error('source boundary');return source.slice(x,y)}
const helpers=slice('  function focusedElement()', '  /* --------------------------- Rect measurement')+slice('  function correctionFieldMatches(', '  function dismissIssue(')
const script=`
const MAX_CHARS=20000, INPUT_TYPES=new Set(['text','search','email','url','tel','']), BLOCK_TAGS=new Set(['DIV','P','LI','H1','BR','SECTION','ARTICLE','UL','OL','TABLE','TBODY']);
let active=null,ui=null,host=null,bridgeConnected=true,siteOff=false,currentText='',correctionBusy=false,correctionSequence=0,correctionError='',hoverIssueId=null,checkSeq=0,aiIssues=[],coreIssues=[],issues=[],aiText='';
const results=[], events=[]; function safeSend(e){events.push(e)} function cancelTimers(){} function rebuildIssues(){} function scheduleOffline(){} function scheduleRender(){}
`+helpers+`
const root=document.getElementById('test-root')
function fixture(tag,text,attrs={}){root.replaceChildren();const el=document.createElement(tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(tag==='INPUT'||tag==='TEXTAREA')el.value=text;else {el.contentEditable='true';el.innerHTML=text}root.append(el);el.focus();active=isEditableElement(el);currentText=active?fullCorrectionText(active).slice(0,MAX_CHARS):'';return el}
function issue(word='teh',replacement='the',start=0){return {id:'a',start,end:start+word.length,original:word,replacement,category:'Spelling',source:'builtin'}}
async function test(name,fn){try{const ok=await fn();results.push({name,pass:!!ok})}catch(e){results.push({name,pass:false,error:String(e.message).slice(0,80)})}}
async function run(){
 await test('actual input native edit and undo',async()=>{const el=fixture('INPUT','teh fox');const pass=await applyIssue(issue(),active,currentText);const changed=el.value==='the fox';document.execCommand('undo');return pass&&changed&&el.value==='teh fox'});
 await test('actual textarea sentence one edit and undo',async()=>{const el=fixture('TEXTAREA','teh fox jump. other');const text=currentText;const a=issue(),b=issue('jump','jumps',8);b.id='b';issues=[a,b];const shown=sentenceGroup(a);const pass=await acceptSentence(a,active,text,shown);const changed=el.value==='the fox jumps. other';document.execCommand('undo');return pass&&changed&&el.value==='teh fox jump. other'});
 await test('actual plain contenteditable native edit and undo',async()=>{const el=fixture('DIV','teh fox');const original=el.innerHTML;const pass=await applyIssue(issue(),active,currentText);const changed=el.textContent==='the fox';document.execCommand('undo');return pass&&changed&&el.innerHTML===original});
 await test('actual rich single-node edit and undo preserves markup',async()=>{const el=fixture('DIV','<b>teh</b> fox');const original=el.innerHTML;const pass=await applyIssue(issue(),active,currentText);const changed=el.innerHTML==='<b>the</b> fox';document.execCommand('undo');return pass&&changed&&el.innerHTML===original});
 await test('focus switch denies wrong field',async()=>{const el=fixture('INPUT','teh fox');const oth=document.createElement('input');oth.value='teh other';root.append(oth);oth.focus();return !(await applyIssue(issue(),active,currentText))&&el.value==='teh fox'&&oth.value==='teh other'});
 await test('password and OTP rejected',async()=>{const el=fixture('INPUT','teh secret',{type:'password'});const rejectA=!active;fixture('INPUT','teh token',{autocomplete:'one-time-code'});return rejectA&&!active&&el.value==='teh secret'});
 await test('stale same-position text rejected',async()=>{const el=fixture('INPUT','teh fox');el.value='and fox';return !(await applyIssue(issue(),active,currentText))&&el.value==='and fox'});
 await test('unsupported email input safely unchanged',async()=>{const el=fixture('INPUT','teh@example.test',{type:'email'});return !(await applyIssue(issue(),active,currentText))&&el.value==='teh@example.test'});
 await test('deletion only native edit and undo',async()=>{const el=fixture('TEXTAREA','teh fox');const pass=await applyIssue(issue('teh',''),active,currentText);const changed=el.value===' fox';document.execCommand('undo');return pass&&changed&&el.value==='teh fox'});
 await test('formatted cross-node sentence fails safe rather than flattening markup',async()=>{const el=fixture('DIV','<b>teh</b> fox <i>jump</i>.');const original=el.innerHTML;const a=issue(),b=issue('jump','jumps',8);b.id='b';issues=[a,b];const shown=sentenceGroup(a);return !(await acceptSentence(a,active,currentText,shown))&&el.innerHTML===original});
 document.getElementById('results').textContent=JSON.stringify({focus:document.hasFocus(),total:results.length,passed:results.filter(r=>r.pass).length,results});document.title='DONE'
}
run().catch(e=>document.getElementById('results').textContent=JSON.stringify({fatal:e.message}));
`
const html='<!doctype html><html><head><meta charset="utf-8"><title>Fixture</title></head><body><div id="test-root"></div><pre id="results">RUNNING</pre><script>'+script.replace(/<\/script/gi,'<\\/script')+'</script></body></html>'
const output=process.argv.includes('--simulate-headless-focus') ? html.replace('const MAX_CHARS=20000,', '/* Synthetic headless document focus only; actual element identity is not mocked. */ Object.defineProperty(document, "hasFocus", {value:()=>document.activeElement!==null}); const MAX_CHARS=20000,') : html; fs.writeFileSync(out,output)
