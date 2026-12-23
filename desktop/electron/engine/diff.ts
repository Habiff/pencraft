// Turns a model's corrected copy back into small, exact edits that can be
// shown one by one in the overlay.

import { diffArrays } from 'diff'
import type { IssueCategory, IssueSource } from '../../shared/types'
import { dedupeIssues, issueId, type RawIssue } from './rules'

interface Token {
  text: string
  start: number
  end: number
}

const TOKEN_RE = /\s+|[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  for (const match of text.matchAll(TOKEN_RE)) {
    if (match.index === undefined) continue
    tokens.push({ text: match[0], start: match.index, end: match.index + match[0].length })
  }
  return tokens
}

export interface RewriteDiff {
  issues: RawIssue[]
  /** Share of the original non-space characters that the model left alone. */
  similarity: number
}

export function diffRewrite(
  original: string,
  corrected: string,
  note: string,
  category: IssueCategory = 'Grammar',
  source: IssueSource = 'ai',
): RewriteDiff {
  const oldTokens = tokenize(original)
  const newTokens = tokenize(corrected)
  const parts = diffArrays(
    oldTokens.map((token) => token.text),
    newTokens.map((token) => token.text),
  )

  const raw: RawIssue[] = []
  let oldIndex = 0
  let newIndex = 0
  let unchangedChars = 0
  let changedOld: Token[] = []
  let changedNew: Token[] = []
  let oldStart = 0
  let newStart = 0

  const flush = () => {
    if (changedOld.length === 0 && changedNew.length === 0) return
    // Trim only whitespace at the edges so spacing edits stay readable.
    while (changedOld.length > 0 && changedNew.length > 0 && changedOld[0].text.trim() === '' && changedNew[0].text.trim() === '') {
      changedOld = changedOld.slice(1)
      changedNew = changedNew.slice(1)
    }
    while (
      changedOld.length > 0 &&
      changedNew.length > 0 &&
      changedOld[changedOld.length - 1].text.trim() === '' &&
      changedNew[changedNew.length - 1].text.trim() === ''
    ) {
      changedOld = changedOld.slice(0, -1)
      changedNew = changedNew.slice(0, -1)
    }
    const oldText = changedOld.map((token) => token.text).join('')
    const newText = changedNew.map((token) => token.text).join('')
    changedOld = []
    changedNew = []
    if (!oldText) return // pure insertion: skip rather than guess a caret slot
    if (oldText === newText) return
    if (oldText.trim() === '' ) return

    const start = changedOld[0]?.start ?? oldStart
    const end = changedOld[changedOld.length - 1]?.end ?? oldStart + oldText.length
    raw.push({
      start,
      end,
      original: original.slice(start, end),
      replacement: newText.replace(/^\s+|\s+$/g, ''),
      category,
      note,
    })
  }

  for (const part of parts) {
    if (part.added) {
      if (changedOld.length === 0 && changedNew.length === 0) newStart = newIndex
      for (let i = 0; i < part.value.length; i += 1) changedNew.push(newTokens[newIndex + i])
      newIndex += part.value.length
      continue
    }
    if (part.removed) {
      if (changedOld.length === 0 && changedNew.length === 0) {
        oldStart = oldTokens[oldIndex]?.start ?? original.length
        newStart = newIndex
      }
      for (let i = 0; i < part.value.length; i += 1) changedOld.push(oldTokens[oldIndex + i])
      oldIndex += part.value.length
      continue
    }
    flush()
    for (const token of part.value) unchangedChars += token.trim().length
    oldIndex += part.value.length
    newIndex += part.value.length
  }
  flush()

  const deduped = dedupeIssues(raw).slice(0, 30)
  const originalChars = original.replace(/\s+/g, '').length || 1
  const similarity = Math.min(1, unchangedChars / originalChars)
  return {
    issues: deduped.map((issue) => ({ ...issue, note: note || 'Suggested correction.' })),
    similarity,
  }
}
