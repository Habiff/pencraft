import assert from 'node:assert/strict'
import test from 'node:test'
import { checkSpelling } from '../electron/engine/spelling.ts'

// Fake dictionary: only common words correct; everything else gets a suggestion.
const known = new Set(['the','message','send','please','type','here','i','recieve','receive','teh'])
const checker = {
  correct: (w) => known.has(w.toLowerCase()),
  suggest: (w) => ['receive'],
  close: () => {},
}
const flagged = (text) => checkSpelling(text, checker).map((i) => i.original)

test('proper nouns mid-sentence are not flagged', () => {
  assert.deepEqual(flagged('Please send Habiff Pencraft Taliyah'), [])
})
test('identifier/path/version tokens are not flagged', () => {
  assert.deepEqual(flagged('Please send pencraft-cloud.habiff.si v2.1.2 file.ts'), [])
})
test('real lowercase typos still flagged', () => {
  // recieve/teh are in fake dict as correct forms removed below
  const c2 = { correct: (w) => ['please','the','message'].includes(w.toLowerCase()), suggest: () => ['receive'], close: () => {} }
  assert.deepEqual(checkSpelling('Please recieve teh message', c2).map((i) => i.original), ['recieve', 'teh'])
})
test('sentence-initial capitalized typo still flagged', () => {
  const c2 = { correct: (w) => ['please'].includes(w.toLowerCase()), suggest: () => ['receive'], close: () => {} }
  assert.deepEqual(checkSpelling('Recieve please', c2).map((i) => i.original), ['Recieve'])
})
