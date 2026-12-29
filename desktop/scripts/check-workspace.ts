// Local writing-workspace checks. Run from desktop/:
//   npx esbuild scripts/check-workspace.ts --bundle --platform=node --format=esm --outfile=/tmp/pencraft-workspace-check.mjs && node /tmp/pencraft-workspace-check.mjs
import {
  CHECK_CHAR_LIMIT,
  CORRUPT_BACKUP_KEY,
  DEFAULT_DOCUMENT_TITLE,
  LEGACY_DRAFT_KEY,
  MAX_DOCUMENT_CHARS,
  MAX_LEDGER_EVENTS,
  MAX_SNAPSHOTS,
  WORKSPACE_KEY,
  clearProvenance,
  compareSnapshot,
  createDocument,
  createSnapshot,
  deleteDocument,
  duplicateDocument,
  exportDocument,
  exportProvenanceJson,
  exportWorkspaceBackup,
  importDocumentFile,
  importWorkspaceBackup,
  loadWorkspace,
  openDocument,
  parseTags,
  persistWorkspace,
  provenanceReport,
  provenanceSummary,
  recordProvenance,
  renameDocument,
  replaceProvenance,
  restoreDocumentDraft,
  restoreSnapshot,
  saveDocument,
  searchDocuments,
  setDocumentTags,
  setDocumentTracking,
  slugifyTitle,
  wordCount,
  writeLegacyDraftBackup,
  type StorageLike,
  type WorkspaceState,
} from '../src/renderer/lib/workspace'

class MemoryStorage implements StorageLike {
  data = new Map<string, string>()
  failWrites = false
  failReads = false
  getItem(key: string): string | null {
    if (this.failReads) throw new Error('read blocked')
    return this.data.has(key) ? (this.data.get(key) as string) : null
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('quota')
    this.data.set(key, String(value))
  }
  removeItem(key: string): void {
    this.data.delete(key)
  }
}

let passed = 0
let failed = 0
function ok(condition: unknown, name: string, detail = '') {
  if (condition) {
    passed += 1
    console.log(`ok   ${name}`)
  } else {
    failed += 1
    console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`)
  }
}
function equal(actual: unknown, expected: unknown, name: string) {
  ok(actual === expected, name, `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}
function active(ws: WorkspaceState) {
  return ws.docs.find((doc) => doc.id === ws.activeId) ?? null
}

/* ---------- load, migration, corruption ---------- */

{
  const storage = new MemoryStorage()
  const load = loadWorkspace(storage, 1_000)
  equal(load.workspace.docs.length, 1, 'load: empty storage opens one blank document')
  equal(load.workspace.activeId, load.workspace.docs[0].id, 'load: blank document is active')
  equal(load.workspace.docs[0].title, DEFAULT_DOCUMENT_TITLE, 'load: default title')
  equal(load.migratedLegacy, false, 'load: nothing migrated')
  ok(storage.getItem(WORKSPACE_KEY) !== null, 'load: fresh workspace is persisted')
  equal(storage.getItem(LEGACY_DRAFT_KEY), null, 'load: legacy draft key untouched when absent')
}

{
  const storage = new MemoryStorage()
  storage.setItem(LEGACY_DRAFT_KEY, 'Teh old draft stays as a backup.')
  const load = loadWorkspace(storage, 2_000)
  equal(load.migratedLegacy, true, 'migration: legacy draft reported')
  equal(load.workspace.docs.length, 1, 'migration: legacy draft becomes a document')
  equal(load.workspace.docs[0].content, 'Teh old draft stays as a backup.', 'migration: content preserved exactly')
  equal(load.workspace.docs[0].title, 'My draft', 'migration: document title')
  ok(load.workspace.docs[0].tags.includes('migrated'), 'migration: tag added')
  equal(storage.getItem(LEGACY_DRAFT_KEY), 'Teh old draft stays as a backup.', 'migration: legacy key kept for rollback')
  ok(load.workspace.migratedLegacy === true && Boolean(load.workspace.migrationNote), 'migration: workspace records the migration')
  const again = loadWorkspace(storage, 3_000)
  equal(again.workspace.docs.length, 1, 'migration: second load does not duplicate the document')
  equal(again.migratedLegacy, false, 'migration: no repeat migration')
}

{
  const storage = new MemoryStorage()
  storage.setItem(LEGACY_DRAFT_KEY, 'Latest text from the old draft.')
  storage.setItem(WORKSPACE_KEY, '{"version":1,"docs":[{"content":')
  const load = loadWorkspace(storage, 4_000)
  equal(load.corruptBackup, true, 'corruption: raw backup taken')
  equal(storage.getItem(CORRUPT_BACKUP_KEY), '{"version":1,"docs":[{"content":', 'corruption: raw data kept in .broken key')
  equal(load.workspace.docs.length, 1, 'corruption: fresh library with one document')
  equal(load.workspace.docs[0].content, 'Latest text from the old draft.', 'corruption: legacy draft recovered into the new library')
}

{
  const storage = new MemoryStorage()
  storage.setItem(WORKSPACE_KEY, 'not json at all')
  const load = loadWorkspace(storage, 5_000)
  equal(load.corruptBackup, true, 'corruption: invalid JSON backed up')
  equal(load.workspace.docs[0].content, '', 'corruption: blank draft opened without legacy data')
  equal(load.storageError, '', 'corruption: no storage error when backup worked')
}

{
  const storage = new MemoryStorage()
  storage.setItem(
    WORKSPACE_KEY,
    JSON.stringify({ version: 1, activeId: 'doc-b', docs: [{ id: 'doc-a', title: 'Good', content: 'hello' }, { id: 'doc-b', title: 7 }] }),
  )
  const load = loadWorkspace(storage, 6_000)
  equal(load.corruptBackup, true, 'corruption: partially invalid workspace keeps a backup')
  equal(load.workspace.docs.length, 1, 'corruption: valid documents survive')
  ok(storage.getItem(CORRUPT_BACKUP_KEY)?.includes('doc-b'), 'corruption: backup includes the dropped entry')
}

{
  const storage = new MemoryStorage()
  storage.failReads = true
  const load = loadWorkspace(storage, 7_000)
  ok(load.storageError.length > 0, 'storage: read failure is reported')
  equal(load.workspace.docs.length, 1, 'storage: in-memory workspace still opens')
  storage.failWrites = true
  const saved = persistWorkspace(storage, load.workspace)
  ok(!saved.ok && Boolean(saved.error), 'storage: write failure is reported')
  const throwing: StorageLike = {
    getItem: () => null,
    setItem: () => {
      throw new Error('full')
    },
    removeItem: () => undefined,
  }
  equal(loadWorkspace(throwing, 7_500).storageError.length > 0, true, 'storage: failed first save is reported')
}

/* ---------- CRUD, search, limits ---------- */

let base = loadWorkspace(new MemoryStorage(), 10_000).workspace
{
  const created = createDocument(base, { title: 'Quarterly report', content: 'First draft', tags: ['client', 'Q4', 'client'] }, 11_000)
  ok(created.ok && Boolean(created.document), 'create: document created')
  base = created.workspace
  const doc = created.document as NonNullable<typeof created.document>
  equal(active(base)?.title, 'Quarterly report', 'create: new document becomes active')
  equal(parseTags('client, q4 , client,, urgent').join('|'), 'client|q4|urgent', 'tags: parsed, trimmed and deduplicated')
  ok(base.docs.length === 2, 'create: library now holds two documents')

  const renamed = renameDocument(base, doc.id, '  Annual report  ', 12_000)
  base = renamed.workspace
  equal(active(base)?.title, 'Annual report', 'rename: title trimmed')
  equal(active(base)?.updatedAt, 12_000, 'rename: timestamp updated')
  const renamedEmpty = renameDocument(base, doc.id, '', 12_100)
  equal(active(renamedEmpty.workspace)?.title, '', 'rename: empty title allowed while editing')
  base = renameDocument(renamedEmpty.workspace, doc.id, 'Annual report', 12_200).workspace

  const tagged = setDocumentTags(base, doc.id, 'finance, board')
  base = tagged.workspace
  equal(active(base)?.tags.join(','), 'finance,board', 'tags: set from text')
  const saved = saveDocument(base, doc.id, 'First draft with more detail.', 13_000)
  ok(saved.ok, 'save: content saved')
  base = saved.workspace
  equal(active(base)?.content, 'First draft with more detail.', 'save: content updated')
  equal(active(base)?.updatedAt, 13_000, 'save: updatedAt changed')
  const same = saveDocument(base, doc.id, active(base)?.content ?? '', 14_000)
  equal(active(same.workspace)?.updatedAt, 13_000, 'save: identical content does not bump updatedAt')

  const opened = openDocument(base, base.docs[0].id)
  equal(opened.activeId, base.docs[0].id, 'open: active document changes')
  equal(openDocument(opened, 'missing').activeId, base.docs[0].id, 'open: unknown id is ignored')
  base = openDocument(opened, doc.id)

  const found = searchDocuments(base, 'board finance')
  equal(found.length, 1, 'search: matches tags and title')
  equal(found[0].id, doc.id, 'search: returns the right document')
  equal(searchDocuments(base, 'detail').length, 1, 'search: matches body text')
  equal(searchDocuments(base, 'nothing-here').length, 0, 'search: no false matches')
  equal(searchDocuments(base, '').length, 2, 'search: empty query lists all documents')
  equal(searchDocuments(base, 'ANNUAL').length, 1, 'search: case-insensitive')

  const big = saveDocument(base, doc.id, 'x'.repeat(MAX_DOCUMENT_CHARS + 1), 15_000)
  ok(!big.ok && Boolean(big.error), 'limit: over 100k rejected')
  equal(active(big.workspace)?.content, active(base)?.content, 'limit: rejected edit leaves text unchanged')

  const overlongDoc = { ...active(base)!, content: 'y'.repeat(MAX_DOCUMENT_CHARS + 10) }
  const overlongWs: WorkspaceState = { ...base, docs: base.docs.map((d) => (d.id === overlongDoc.id ? overlongDoc : d)) }
  const shrink = saveDocument(overlongWs, overlongDoc.id, 'short', 15_500)
  ok(shrink.ok, 'limit: an over-limit loaded document can be shortened')
  const grow = saveDocument(overlongWs, overlongDoc.id, 'z'.repeat(MAX_DOCUMENT_CHARS + 20), 15_600)
  ok(!grow.ok, 'limit: an over-limit loaded document cannot grow')

  const dup = duplicateDocument(base, doc.id, 16_000)
  ok(dup.ok && Boolean(dup.document), 'duplicate: copy created')
  equal(dup.document?.title, 'Annual report copy', 'duplicate: title suffix')
  equal(dup.workspace.activeId, dup.document?.id, 'duplicate: copy opens')
  equal(dup.document?.ledger.length, 0, 'duplicate: copy has a fresh writing log')
  base = dup.workspace

  const removed = deleteDocument(base, dup.document!.id)
  ok(removed.ok, 'delete: document removed')
  ok(!removed.workspace.docs.some((d) => d.id === dup.document!.id), 'delete: document is gone')
  ok(removed.workspace.activeId !== dup.document!.id, 'delete: active document moves to another document')
  const only = removed.workspace.docs[0]
  const removingLast = deleteDocument({ ...removed.workspace, activeId: only.id, docs: [only] }, only.id)
  equal(removingLast.workspace.docs.length, 0, 'delete: last document leaves an empty library')
  equal(removingLast.workspace.activeId, null, 'delete: no active document after deleting all')
  ok(!deleteDocument(base, 'missing').ok, 'delete: unknown id reports an error')
}

/* ---------- snapshots and compare ---------- */

{
  base = loadWorkspace(new MemoryStorage(), 20_000).workspace
  const doc = base.docs[0]
  for (let i = 0; i < 25; i += 1) {
    const res = createSnapshot(base, doc.id, `Snap ${i}`, 20_100 + i * 10)
    if (!res.ok) throw new Error(res.error)
    base = res.workspace
  }
  const snapshots = active(base)?.snapshots ?? []
  equal(snapshots.length, MAX_SNAPSHOTS, 'snapshots: capped at 20')
  equal(snapshots[0].label, 'Snap 5', 'snapshots: oldest five dropped')
  equal(snapshots[snapshots.length - 1].label, 'Snap 24', 'snapshots: newest kept')

  base = saveDocument(base, doc.id, 'line one\nline two\nline three', 21_000).workspace
  const snap = createSnapshot(base, doc.id, 'Before edits', 21_100).workspace
  base = snap
  const beforeSnap = active(base)!.snapshots[active(base)!.snapshots.length - 1]
  base = saveDocument(base, doc.id, 'line one\nline TWO\nline three\nline four', 21_200).workspace
  const current = active(base)!
  const diff = compareSnapshot(beforeSnap, current.content)
  equal(diff.identical, false, 'compare: detects changes')
  equal(diff.added, 2, 'compare: two lines added')
  equal(diff.removed, 1, 'compare: one line removed')
  equal(diff.deltaChars, current.content.length - beforeSnap.content.length, 'compare: character delta')
  ok(diff.lines.some((l) => l.kind === 'removed' && l.text === 'line two'), 'compare: removed line shown')
  ok(diff.lines.some((l) => l.kind === 'added' && l.text === 'line TWO'), 'compare: added line shown')
  const same = compareSnapshot(beforeSnap, beforeSnap.content)
  ok(same.identical && same.lines.every((l) => l.kind === 'same'), 'compare: identical text has no changes')

  const restored = restoreSnapshot(base, doc.id, beforeSnap.id, 21_300)
  ok(restored.ok, 'restore: snapshot restored')
  equal(active(restored.workspace)?.content, beforeSnap.content, 'restore: content matches the snapshot')
  const auto = active(restored.workspace)?.snapshots[active(restored.workspace)!.snapshots.length - 1]
  ok(Boolean(auto && auto.label.startsWith('Before restore:')), 'restore: current text saved as a snapshot first')
  equal(auto?.content, 'line one\nline TWO\nline three\nline four', 'restore: auto snapshot keeps the replaced text')
  base = restored.workspace
  ok(!restoreSnapshot(base, doc.id, 'missing').ok, 'restore: unknown snapshot reports an error')
  const noop = restoreSnapshot(restored.workspace, doc.id, beforeSnap.id, 21_400)
  equal(active(noop.workspace)?.snapshots.length, active(restored.workspace)?.snapshots.length, 'restore: identical content does not add a snapshot')
}

/* ---------- export and import ---------- */

{
  base = loadWorkspace(new MemoryStorage(), 30_000).workspace
  const doc = active(base)!
  equal(slugifyTitle('  My Report: Q4 / Final!  '), 'my-report-q4-final', 'export: slug from title')
  equal(slugifyTitle('???'), 'pencraft-draft', 'export: empty slug fallback')
  base = renameDocument(base, doc.id, 'My Report: Q4', 30_100).workspace
  base = saveDocument(base, doc.id, 'Body with * no markdown changes.\nSecond line.', 30_200).workspace
  const current = active(base)!
  const md = exportDocument(current, 'md')
  equal(md.filename, 'my-report-q4.md', 'export: markdown file name')
  equal(md.text, current.content, 'export: markdown text is exact (no added title)')
  equal(exportDocument(current, 'txt').filename, 'my-report-q4.txt', 'export: text file name')

  const importedMd = importDocumentFile(base, { name: 'notes.md', text: '# Meeting notes\n\nAction items here.' }, 30_300)
  ok(importedMd.ok && Boolean(importedMd.document), 'import: markdown file imported')
  equal(importedMd.document?.title, 'Meeting notes', 'import: markdown heading becomes the title')
  equal(importedMd.document?.content, '# Meeting notes\n\nAction items here.', 'import: imported text is not rewritten')
  ok(importedMd.document?.tags.includes('imported'), 'import: imported tag added')
  ok(Boolean(importedMd.warning), 'import: warning explains plain-text limits')
  const importedTxt = importDocumentFile(base, { name: 'old_draft.txt', text: 'Plain text body' }, 30_400)
  equal(importedTxt.document?.title, 'old draft', 'import: text file title from name')
  ok(!importDocumentFile(base, { name: 'image.png', text: 'x' }).ok, 'import: unsupported extension rejected')
  ok(!importDocumentFile(base, { name: 'empty.md', text: '   \n' }).ok, 'import: empty file rejected')
  ok(!importDocumentFile(base, { name: 'big.txt', text: 'x'.repeat(MAX_DOCUMENT_CHARS + 1) }).ok, 'import: over-limit file rejected')

  const roundTrip = importDocumentFile(base, { name: md.filename, text: md.text }, 30_500)
  equal(roundTrip.document?.content, current.content, 'import: exported body round-trips exactly')

  const backup = exportWorkspaceBackup(importedMd.workspace)
  const parsedBackup = JSON.parse(backup)
  equal(parsedBackup.format, 'pencraft-workspace-backup', 'backup: format marker')
  const restoredBackup = importWorkspaceBackup(backup, 31_000)
  ok(restoredBackup.ok, 'backup: exported backup imports')
  equal(restoredBackup.workspace.docs.length, importedMd.workspace.docs.length, 'backup: all documents restored')
  equal(active(restoredBackup.workspace)?.content, '# Meeting notes\n\nAction items here.', 'backup: active document restored')
  ok(!importWorkspaceBackup('not json', 31_100).ok, 'backup: invalid JSON rejected')
  ok(!importWorkspaceBackup(JSON.stringify({ format: 'pencraft-workspace-backup', version: 1, workspace: { version: 1, docs: [{ id: 'a', title: 'bad' }] } }), 31_200).ok, 'backup: document without text rejected')
  ok(!importWorkspaceBackup(JSON.stringify({ version: 1, docs: 'nope' }), 31_300).ok, 'backup: wrong shape rejected')
  const emptyBackup = importWorkspaceBackup(JSON.stringify({ format: 'pencraft-workspace-backup', version: 1, workspace: { version: 1, activeId: null, docs: [] } }), 31_400)
  ok(emptyBackup.ok && emptyBackup.workspace.docs.length === 1, 'backup: empty backup opens a blank document')
}

/* ---------- provenance (opt-in writing log) ---------- */

{
  base = loadWorkspace(new MemoryStorage(), 40_000).workspace
  const doc = active(base)!
  equal(doc.tracking, false, 'ledger: tracking is off by default')
  const ignored = recordProvenance(base, doc.id, { kind: 'typed', chars: 10 }, 40_100)
  ok(ignored.ok, 'ledger: ignored write reports ok')
  equal(provenanceSummary(active(ignored.workspace)).events, 0, 'ledger: nothing recorded while off')

  base = setDocumentTracking(base, doc.id, true).workspace
  ok(active(base)?.tracking === true, 'ledger: tracking can be turned on per document')
  base = recordProvenance(base, doc.id, { kind: 'typed', chars: 12 }, 40_200).workspace
  base = recordProvenance(base, doc.id, { kind: 'pasted', chars: 30 }, 40_300).workspace
  base = recordProvenance(base, doc.id, { kind: 'ai', chars: 18, detail: 'Improve' }, 40_400).workspace
  base = recordProvenance(base, doc.id, { kind: 'fix', chars: 2, detail: 'Spelling' }, 40_500).workspace
  base = recordProvenance(base, doc.id, { kind: 'typed', chars: 0 }, 40_600).workspace
  const summary = provenanceSummary(active(base))
  equal(summary.typed, 12, 'ledger: typed characters summed')
  equal(summary.pasted, 30, 'ledger: pasted characters summed')
  equal(summary.ai, 18, 'ledger: AI characters summed')
  equal(summary.fixes, 2, 'ledger: fixes counted separately')
  equal(summary.events, 4, 'ledger: zero-size events dropped')
  const report = provenanceReport(active(base))
  ok(report.includes('Typed by me: 12 chars (20%)'), 'ledger: report shares', report)
  ok(report.includes('Fixes applied (counted separately): 2'), 'ledger: report counts fixes')
  ok(report.toLowerCase().includes('not proof of authorship'), 'ledger: report avoids forensic claims')
  const logJson = JSON.parse(exportProvenanceJson(active(base)!))
  equal(logJson.format, 'pencraft-writing-log', 'ledger: JSON export format')
  equal(logJson.events.length, 4, 'ledger: JSON export includes events')
  ok(!JSON.stringify(logJson).includes('Body'), 'ledger: export does not include document text')

  const other = createDocument(base, { title: 'Other doc', content: 'no log' }, 40_700)
  const otherDoc = other.workspace.docs.find((d) => d.id === other.document!.id)!
  equal(provenanceSummary(otherDoc).events, 0, 'ledger: logs stay per document')
  base = recordProvenance(other.workspace, other.document!.id, { kind: 'typed', chars: 3 }, 40_800).workspace
  equal(provenanceSummary(active(base)).events, 0, 'ledger: untracked document stays empty')

  // Undo restores content and log together.
  const target = base.docs.find((d) => d.id === doc.id)!
  const undo = restoreDocumentDraft(base, doc.id, 'restored text', target.ledger.slice(0, 2), 40_900)
  ok(undo.ok, 'ledger: undo restores content and log')
  equal(active(undo.workspace)?.id, other.document!.id, 'ledger: undo keeps the active document')
  const restoredDoc = undo.workspace.docs.find((d) => d.id === doc.id)!
  equal(restoredDoc.content, 'restored text', 'ledger: undo restores text')
  equal(restoredDoc.ledger.length, 2, 'ledger: undo restores log length')
  const replaced = replaceProvenance(undo.workspace, doc.id, target.ledger)
  equal(replaced.workspace.docs.find((d) => d.id === doc.id)?.ledger.length, target.ledger.length, 'ledger: replaceProvenance restores entries')
  const cleared = clearProvenance(undo.workspace, doc.id)
  equal(provenanceSummary(cleared.workspace.docs.find((d) => d.id === doc.id)).events, 0, 'ledger: clear deletes the log')

  // Cap: older events are dropped, newest kept.
  let capped = base
  for (let i = 0; i < MAX_LEDGER_EVENTS + 5; i += 1) {
    capped = recordProvenance(capped, target.id, { kind: 'typed', chars: 1 }, 41_000 + i).workspace
  }
  const cappedDoc = capped.docs.find((d) => d.id === target.id)!
  equal(cappedDoc.ledger.length, MAX_LEDGER_EVENTS, 'ledger: event cap enforced')
  equal(cappedDoc.ledger[cappedDoc.ledger.length - 1].at, 41_000 + MAX_LEDGER_EVENTS + 4, 'ledger: newest events kept')

  // Storage rollback copy helper.
  const storage = new MemoryStorage()
  ok(writeLegacyDraftBackup(storage, 'rollback text'), 'legacy: backup helper writes')
  equal(storage.getItem(LEGACY_DRAFT_KEY), 'rollback text', 'legacy: backup key holds the text')
  storage.failWrites = true
  equal(writeLegacyDraftBackup(storage, 'blocked'), false, 'legacy: write failure returns false')
}

/* ---------- simultaneous windows: stale write must not overwrite newer draft ---------- */

{
  const storage = new MemoryStorage()
  const windowA = loadWorkspace(storage, 50_000).workspace
  const docId = windowA.docs[0].id
  // Window B opens the same library and saves a newer draft first.
  const windowB = loadWorkspace(storage, 50_100).workspace
  const bSaved = saveDocument(windowB, docId, 'Newer draft from window B.', 50_200).workspace
  const bPersist = persistWorkspace(storage, bSaved)
  ok(bPersist.ok, 'simultaneous: window B save succeeds')
  // Window A still holds the stale copy and now saves its own edit.
  const aSaved = saveDocument(windowA, docId, 'Stale-window edit from window A.', 50_300).workspace
  const aPersist = persistWorkspace(storage, aSaved)
  ok(aPersist.ok, 'simultaneous: stale window save is handled without data loss')
  ok((aPersist as { conflict?: boolean }).conflict === true, 'simultaneous: stale write is detected as a conflict')
  const stored = loadWorkspace(storage, 50_400).workspace
  const contents = stored.docs.map((d) => d.content)
  ok(contents.includes('Newer draft from window B.'), 'simultaneous: newer draft is not overwritten', contents.join(' | '))
  ok(contents.includes('Stale-window edit from window A.'), 'simultaneous: stale edit is preserved as a copy', contents.join(' | '))
  // Repeating the same stale flush (e.g. beforeunload) must not pile up copies.
  persistWorkspace(storage, aSaved)
  const afterRepeat = loadWorkspace(storage, 50_500).workspace
  equal(
    afterRepeat.docs.filter((d) => d.content === 'Stale-window edit from window A.').length,
    1,
    'simultaneous: repeated stale flush does not duplicate the preserved copy',
  )
  // A window that adopts the returned workspace can keep saving normally.
  const adopted = (aPersist as { workspace?: WorkspaceState }).workspace ?? stored
  const nextEdit = saveDocument(adopted, adopted.docs[0].id, 'Follow-up edit after conflict.', 50_600).workspace
  const nextPersist = persistWorkspace(storage, nextEdit)
  ok(nextPersist.ok && !(nextPersist as { conflict?: boolean }).conflict, 'simultaneous: adopted workspace saves without conflict')
}

equal(wordCount('  one two\nthree  '), 3, 'words: count matches whitespace runs')
equal(wordCount(''), 0, 'words: empty text has zero words')
ok(CHECK_CHAR_LIMIT === 20_000 && MAX_DOCUMENT_CHARS === 100_000, 'limits: exported limit constants')

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
