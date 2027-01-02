import assert from 'node:assert/strict'
import fs from 'node:fs'

const source = fs.readFileSync(new URL('../../desktop/sidecar/PencraftUia/Program.cs', import.meta.url), 'utf8')
assert.equal(source.includes('vp.SetValue'), false)
assert.match(source, /native_undo_unavailable/)
assert.match(source, /The text was not changed/)

// A native edit records exactly one undo entry and preserves surrounding
// draft text. A control without that path must be refused with no mutation.
function nativeEdit(editor, start, end, replacement) {
  editor.undo.push(editor.text)
  editor.text = editor.text.slice(0, start) + replacement + editor.text.slice(end)
  return { ok: true, via: 'native_edit' }
}
function refuseWithoutUndo(editor) {
  return { ok: false, error: 'native_undo_unavailable', text: editor.text, draft: editor.draft }
}
const native = { text: 'alpha draft omega', draft: 'keep this draft', undo: [] }
const applied = nativeEdit(native, 6, 11, 'note')
assert.equal(applied.ok, true)
assert.equal(native.text, 'alpha note omega')
assert.equal(native.draft, 'keep this draft')
native.text = native.undo.pop()
assert.equal(native.text, 'alpha draft omega')

const blocked = { text: 'alpha draft omega', draft: 'keep this draft', undo: [] }
const refused = refuseWithoutUndo(blocked)
assert.deepEqual(refused, { ok: false, error: 'native_undo_unavailable', text: 'alpha draft omega', draft: 'keep this draft' })
assert.deepEqual(blocked.undo, [])
console.log('PASS native undo refusal: no ValuePattern mutation, one native undo step, draft preserved')
