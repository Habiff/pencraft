// Workspace upgrade / rollback checks for the 2.2.0 document library.
// Bundled with esbuild and run with `node --test` by tests/migration/run.mjs.
// Covers the v2.1.x single draft (pencraft.write.draft.v1), corrupt and
// oversized data, and the rollback copy that older builds still read.

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  CORRUPT_BACKUP_KEY,
  LEGACY_CONTEXT_KEY,
  LEGACY_DRAFT_KEY,
  MAX_DOCUMENT_CHARS,
  MAX_STORED_CHARS,
  WORKSPACE_KEY,
  deleteDocument,
  exportWorkspaceBackup,
  importWorkspaceBackup,
  loadWorkspace,
  persistWorkspace,
  saveDocument,
  writeLegacyDraftBackup,
  type StorageLike,
} from '../../desktop/src/renderer/lib/workspace'

class MemoryStorage implements StorageLike {
  data = new Map<string, string>()
  failWrites = false
  failReads = false
  failKeys = new Set<string>()
  getItem(key: string): string | null {
    if (this.failReads) throw new Error('read blocked')
    return this.data.has(key) ? (this.data.get(key) as string) : null
  }
  setItem(key: string, value: string): void {
    if (this.failWrites || this.failKeys.has(key)) throw new Error('quota')
    this.data.set(key, String(value))
  }
  removeItem(key: string): void {
    this.data.delete(key)
  }
}

const OLD_DRAFT = 'Teh old draft stays as a backup.\nSecond line with an emoji 😀.'

test('v2.1.x single draft migrates once into the library and keeps the raw draft key', () => {
  const storage = new MemoryStorage()
  storage.setItem(LEGACY_DRAFT_KEY, OLD_DRAFT)
  storage.setItem(LEGACY_CONTEXT_KEY, 'message')

  const first = loadWorkspace(storage, 1_000)
  assert.equal(first.migratedLegacy, true)
  assert.equal(first.corruptBackup, false)
  assert.equal(first.storageError, '')
  assert.equal(first.workspace.version, 1)
  assert.equal(first.workspace.docs.length, 1)
  const doc = first.workspace.docs[0]
  assert.equal(doc.title, 'My draft')
  assert.deepEqual(doc.tags, ['migrated'])
  assert.equal(doc.content, OLD_DRAFT)
  assert.equal(doc.createdAt, 1_000)
  assert.equal(doc.updatedAt, 1_000)
  assert.equal(first.workspace.migratedLegacy, true)
  assert.match(first.workspace.migrationNote ?? '', /old draft copy stays/)
  // Rollback copy: the old key is never deleted or rewritten by loading.
  assert.equal(storage.getItem(LEGACY_DRAFT_KEY), OLD_DRAFT)
  assert.equal(storage.getItem(LEGACY_CONTEXT_KEY), 'message')
  assert.deepEqual(JSON.parse(storage.getItem(WORKSPACE_KEY) ?? '{}'), first.workspace)
  assert.equal(storage.getItem(CORRUPT_BACKUP_KEY), null)

  const second = loadWorkspace(storage, 2_000)
  assert.equal(second.migratedLegacy, false)
  assert.equal(second.workspace.docs.length, 1)
  assert.equal(second.workspace.docs[0].id, doc.id)
  assert.equal(second.workspace.docs[0].content, OLD_DRAFT)
  assert.equal(second.workspace.migratedLegacy, true, 'the saved migration flag is kept')
})

test('legacy draft longer than the storage cap is truncated into the library, raw draft stays whole', () => {
  const storage = new MemoryStorage()
  const huge = 'a'.repeat(MAX_STORED_CHARS - 1) + 'Z' + 'tail'
  storage.setItem(LEGACY_DRAFT_KEY, huge)

  const load = loadWorkspace(storage, 3_000)
  assert.equal(load.migratedLegacy, true)
  assert.equal(load.corruptBackup, false)
  assert.equal(load.workspace.docs.length, 1)
  assert.equal(load.workspace.docs[0].content.length, MAX_STORED_CHARS)
  assert.equal(load.workspace.docs[0].content.endsWith('Z'), true)
  // The full text (including the tail beyond the cap) is still in the old key.
  assert.equal(storage.getItem(LEGACY_DRAFT_KEY)?.length, huge.length)
  assert.equal(storage.getItem(LEGACY_DRAFT_KEY), huge)
  assert.equal(storage.getItem(CORRUPT_BACKUP_KEY), null)
})

test('legacy draft at the exact storage cap migrates without loss', () => {
  const storage = new MemoryStorage()
  const exact = 'b'.repeat(MAX_STORED_CHARS)
  storage.setItem(LEGACY_DRAFT_KEY, exact)
  const load = loadWorkspace(storage, 3_500)
  assert.equal(load.migratedLegacy, true)
  assert.equal(load.workspace.docs[0].content.length, MAX_STORED_CHARS)
  assert.equal(load.workspace.docs[0].content, exact)
})

test('whitespace-only legacy draft is not migrated and stays untouched', () => {
  const storage = new MemoryStorage()
  storage.setItem(LEGACY_DRAFT_KEY, ' \n\t  ')
  const load = loadWorkspace(storage, 4_000)
  assert.equal(load.migratedLegacy, false)
  assert.equal(load.workspace.docs.length, 1)
  assert.equal(load.workspace.docs[0].content, '')
  assert.equal(load.workspace.migratedLegacy, undefined)
  assert.equal(storage.getItem(LEGACY_DRAFT_KEY), ' \n\t  ')
  assert.notEqual(storage.getItem(WORKSPACE_KEY), null)
})

test('corrupt workspace JSON keeps a raw .broken backup and still recovers the legacy draft', () => {
  const storage = new MemoryStorage()
  const raw = '{"version":1,"docs":[{"content":'
  storage.setItem(WORKSPACE_KEY, raw)
  storage.setItem(LEGACY_DRAFT_KEY, 'Recover me.')
  const load = loadWorkspace(storage, 5_000)
  assert.equal(load.corruptBackup, true)
  assert.equal(storage.getItem(CORRUPT_BACKUP_KEY), raw)
  assert.equal(load.migratedLegacy, true)
  assert.equal(load.workspace.docs.length, 1)
  assert.equal(load.workspace.docs[0].content, 'Recover me.')
  assert.equal(storage.getItem(LEGACY_DRAFT_KEY), 'Recover me.')
})

test('workspace JSON from an unknown future version is backed up and not loaded', () => {
  const future = JSON.stringify({
    version: 2,
    activeId: 'd1',
    docs: [{ id: 'd1', title: 'Future doc', content: 'Created by a newer build', createdAt: 1, updatedAt: 1, snapshots: [], ledger: [], tracking: false }],
  })
  const withLegacy = new MemoryStorage()
  withLegacy.setItem(WORKSPACE_KEY, future)
  withLegacy.setItem(LEGACY_DRAFT_KEY, 'Legacy draft')
  const a = loadWorkspace(withLegacy, 6_000)
  assert.equal(a.corruptBackup, true)
  assert.equal(withLegacy.getItem(CORRUPT_BACKUP_KEY), future)
  assert.equal(a.workspace.docs[0].content, 'Legacy draft')

  const alone = new MemoryStorage()
  alone.setItem(WORKSPACE_KEY, future)
  const b = loadWorkspace(alone, 6_100)
  assert.equal(b.corruptBackup, true)
  assert.equal(alone.getItem(CORRUPT_BACKUP_KEY), future)
  assert.equal(b.workspace.docs.length, 1)
  assert.equal(b.workspace.docs[0].content, '')
})

test('partially invalid workspace keeps valid documents and the full raw backup', () => {
  const raw = JSON.stringify({
    version: 1,
    activeId: 'a',
    docs: [
      { id: 'a', title: 'Good A', content: 'alpha', createdAt: 1, updatedAt: 2 },
      { id: 'b', title: 'No content' },
      { id: 'c', title: 'Good C', content: 'gamma', createdAt: 3, updatedAt: 4 },
      'not a document',
    ],
  })
  const storage = new MemoryStorage()
  storage.setItem(WORKSPACE_KEY, raw)
  const load = loadWorkspace(storage, 7_000)
  assert.equal(load.corruptBackup, true)
  assert.equal(storage.getItem(CORRUPT_BACKUP_KEY), raw)
  assert.deepEqual(load.workspace.docs.map((doc) => doc.id), ['a', 'c'])
  assert.equal(load.workspace.activeId, 'a')
  // Keep original data in the backup, never rewrite the valid part over it.
  assert.equal(storage.getItem(WORKSPACE_KEY), raw)
})

test('stored document over the storage cap is truncated, and the full raw value is kept in a .broken backup', () => {
  const big = 'x'.repeat(MAX_STORED_CHARS + 50)
  const storage = new MemoryStorage()
  const raw = JSON.stringify({
    version: 1,
    activeId: 'big',
    docs: [{ id: 'big', title: 'Big', content: big, createdAt: 1, updatedAt: 1, snapshots: [], ledger: [], tracking: false }],
  })
  storage.setItem(WORKSPACE_KEY, raw)
  const load = loadWorkspace(storage, 8_000)
  assert.equal(load.workspace.docs.length, 1)
  assert.equal(load.workspace.docs[0].content.length, MAX_STORED_CHARS)
  assert.equal(load.corruptBackup, true, 'a cut at the storage cap must not lose data without a backup')
  assert.equal(storage.getItem(CORRUPT_BACKUP_KEY), raw)
  assert.equal(storage.getItem(WORKSPACE_KEY), raw)
})

test('stored document between the editor limit and the storage cap loads intact', () => {
  const content = 'y'.repeat(MAX_DOCUMENT_CHARS + 50_000)
  const storage = new MemoryStorage()
  storage.setItem(
    WORKSPACE_KEY,
    JSON.stringify({
      version: 1,
      activeId: 'mid',
      docs: [{ id: 'mid', title: 'Mid', content, createdAt: 1, updatedAt: 1, snapshots: [], ledger: [], tracking: false }],
    }),
  )
  const load = loadWorkspace(storage, 8_100)
  assert.equal(load.corruptBackup, false)
  assert.equal(load.workspace.docs[0].content.length, content.length)
  assert.equal(load.workspace.docs[0].content, content)
})

test('a corrupt backup write failure still opens a fresh library; a workspace write failure is reported', () => {
  const storage = new MemoryStorage()
  storage.setItem(WORKSPACE_KEY, 'not json at all')
  storage.failKeys.add(CORRUPT_BACKUP_KEY)
  const partial = loadWorkspace(storage, 9_000)
  assert.equal(partial.corruptBackup, false)
  assert.equal(storage.getItem(CORRUPT_BACKUP_KEY), null)
  assert.equal(partial.workspace.docs.length, 1)
  assert.equal(partial.storageError, '')
  assert.notEqual(storage.getItem(WORKSPACE_KEY), 'not json at all')

  const blocked = new MemoryStorage()
  blocked.setItem(WORKSPACE_KEY, 'not json at all')
  blocked.failWrites = true
  const failed = loadWorkspace(blocked, 9_100)
  assert.equal(failed.storageError.length > 0, true)
  assert.equal(failed.workspace.docs.length, 1)
  assert.equal(blocked.getItem(WORKSPACE_KEY), 'not json at all')
})

test('storage read failure reports an error and opens an in-memory workspace', () => {
  const storage = new MemoryStorage()
  storage.failReads = true
  const load = loadWorkspace(storage, 9_500)
  assert.match(load.storageError, /Local storage is not available/)
  assert.equal(load.migratedLegacy, false)
  assert.equal(load.workspace.docs.length, 1)
  assert.equal(persistWorkspace(null, load.workspace).ok, false)
})

test('an empty persisted workspace with a legacy key does not re-migrate the draft', () => {
  const storage = new MemoryStorage()
  storage.setItem(WORKSPACE_KEY, JSON.stringify({ version: 1, activeId: null, docs: [] }))
  storage.setItem(LEGACY_DRAFT_KEY, 'Older draft still in the rollback key')
  const load = loadWorkspace(storage, 10_000)
  assert.equal(load.migratedLegacy, false)
  assert.equal(load.corruptBackup, false)
  assert.equal(load.workspace.docs.length, 1)
  assert.equal(load.workspace.docs[0].content, '')
  assert.equal(load.workspace.migratedLegacy, undefined)
  // The old draft stays only in its rollback key, not in the saved workspace.
  assert.equal(storage.getItem(LEGACY_DRAFT_KEY), 'Older draft still in the rollback key')
  assert.equal(JSON.parse(storage.getItem(WORKSPACE_KEY) ?? '{}').docs[0].content, '')
  const reloaded = loadWorkspace(storage, 10_100)
  assert.equal(reloaded.migratedLegacy, false)
  assert.equal(reloaded.workspace.docs[0].content, '')
  // Delete-last in the UI creates a blank document instead of saving zero docs
  // (WriteTab.tsx deleteActive), so zero saved documents only come from outside the UI.
  const current = load.workspace
  const last = deleteDocument(current, current.docs[0].id)
  assert.equal(last.workspace.docs.length, 0)
})

test('backup export/import keeps migration flags; plain draft text and future backups are rejected', () => {
  const storage = new MemoryStorage()
  storage.setItem(LEGACY_DRAFT_KEY, OLD_DRAFT)
  const loaded = loadWorkspace(storage, 11_000).workspace

  const exported = exportWorkspaceBackup(loaded)
  const imported = importWorkspaceBackup(exported, 11_100)
  assert.equal(imported.ok, true)
  assert.equal(imported.workspace.docs.length, 1)
  assert.equal(imported.workspace.docs[0].content, OLD_DRAFT)
  assert.equal(imported.workspace.migratedLegacy, true)
  assert.match(imported.workspace.migrationNote ?? '', /old draft copy stays/)

  const bare = importWorkspaceBackup(JSON.stringify(loaded), 11_200)
  assert.equal(bare.ok, true)
  assert.equal(bare.workspace.docs[0].content, OLD_DRAFT)

  const plain = importWorkspaceBackup(OLD_DRAFT, 11_300)
  assert.equal(plain.ok, false)
  assert.match(plain.error ?? '', /not valid JSON/)

  const future = importWorkspaceBackup(
    JSON.stringify({ format: 'pencraft-workspace-backup', version: 1, workspace: { version: 2, docs: [] } }),
    11_400,
  )
  assert.equal(future.ok, false)
  assert.match(future.error ?? '', /not a Pencraft workspace backup/)

  const tooBig = importWorkspaceBackup(
    JSON.stringify({ format: 'pencraft-workspace-backup', version: 1, workspace: { version: 1, docs: [{ id: 'a', content: 'x'.repeat(MAX_STORED_CHARS + 1) }] } }),
    11_500,
  )
  assert.equal(tooBig.ok, false)
  assert.match(tooBig.error ?? '', /too large to load/)

  const large = importWorkspaceBackup(
    JSON.stringify({ version: 1, activeId: 'l', docs: [{ id: 'l', content: 'z'.repeat(150_000) }] }),
    11_600,
  )
  assert.equal(large.ok, true)
  assert.equal(large.workspace.docs[0].content.length, 150_000)
})

test('editing in 2.2.0 updates the legacy draft backup so a v2.1.x rollback still sees the text', () => {
  const storage = new MemoryStorage()
  storage.setItem(LEGACY_DRAFT_KEY, OLD_DRAFT)
  const loaded = loadWorkspace(storage, 12_000)
  const id = loaded.workspace.activeId as string
  const saved = saveDocument(loaded.workspace, id, 'Edited in 2.2.0', 12_100)
  assert.equal(saved.ok, true)
  assert.equal(writeLegacyDraftBackup(storage, 'Edited in 2.2.0'), true)
  persistWorkspace(storage, saved.workspace)
  // A v2.1.3 build reads only LEGACY_DRAFT_KEY and gets the last active text.
  assert.equal(storage.getItem(LEGACY_DRAFT_KEY), 'Edited in 2.2.0')
  assert.equal(JSON.parse(storage.getItem(WORKSPACE_KEY) ?? '{}').docs[0].content, 'Edited in 2.2.0')
})
