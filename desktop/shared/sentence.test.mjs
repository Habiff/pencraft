import assert from 'node:assert/strict'
import test from 'node:test'
import { fixedSentenceText, sentenceIssues, sentenceSpans } from './sentence.js'

const issue = (id, start, end, replacement) => ({ id, start, end, replacement })

test('abbreviations and initials do not split sentences', () => {
  const text = 'Dr. Smith met J. Lopez at 3.30 p.m. They talked.'
  const spans = sentenceSpans(text)
  assert.equal(spans.length, 2)
  assert.equal(text.slice(spans[0].start, spans[0].end), 'Dr. Smith met J. Lopez at 3.30 p.m.')
})

test('multiple sentences and paragraph breaks', () => {
  const text = 'First one here. Second one!\nThird line no period'
  const spans = sentenceSpans(text)
  assert.deepEqual(spans.map((s) => text.slice(s.start, s.end)), ['First one here.', 'Second one!', 'Third line no period'])
})

test('sentence issues groups only same-sentence fixes', () => {
  const text = 'I recieve teh mail tomorow. She dont know.'
  const issues = [
    issue('a', 2, 9, 'receive'), issue('b', 10, 13, 'the'),
    issue('c', 19, 26, 'tomorrow'), issue('d', 32, 36, "doesn't"),
  ]
  const grouped = sentenceIssues(text, issues, issues[1])
  assert.deepEqual(grouped.issues.map((i) => i.id), ['a', 'b', 'c'])
  assert.equal(fixedSentenceText(text, grouped.span, grouped.issues), 'I receive the mail tomorrow.')
})

test('overlapping fixes: earliest longest wins', () => {
  const text = 'They was going home.'
  const issues = [issue('x', 0, 8, 'They were'), issue('y', 5, 8, 'were')]
  const grouped = sentenceIssues(text, issues, issues[1])
  assert.deepEqual(grouped.issues.map((i) => i.id), ['x'])
  assert.equal(fixedSentenceText(text, grouped.span, grouped.issues), 'They were going home.')
})

test('quotes and question marks end sentences', () => {
  const text = 'She asked "why not?" He left.'
  assert.equal(sentenceSpans(text).length, 2)
})
