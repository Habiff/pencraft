import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sameExactText } from './exact-text.js'

test('exact text comparison accepts only line-ending representation changes', () => {
  assert.equal(sameExactText('a\r\nb', 'a\nb'), true)
  assert.equal(sameExactText('a\rb', 'a\nb'), true)
  assert.equal(sameExactText('teh cat.', 'the cat.'), false)
  assert.equal(sameExactText('a\r\nb', 'a\nb\n'), false)
  assert.equal(sameExactText('same', 'same'), true)
})