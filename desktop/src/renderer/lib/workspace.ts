// Local-first document workspace for the Write tab.
// Everything is stored in this window's localStorage; nothing is uploaded.

export const WORKSPACE_VERSION = 1 as const
export const WORKSPACE_KEY = 'pencraft.write.workspace.v1'
export const CORRUPT_BACKUP_KEY = `${WORKSPACE_KEY}.broken`
export const LEGACY_DRAFT_KEY = 'pencraft.write.draft.v1'
export const LEGACY_CONTEXT_KEY = 'pencraft.write.context.v1'

export const MAX_DOCUMENT_CHARS = 100_000
export const CHECK_CHAR_LIMIT = 20_000
export const MAX_STORED_CHARS = 1_000_000
export const MAX_DOCUMENTS = 200
export const MAX_TITLE_LENGTH = 120
export const MAX_TAGS = 12
export const MAX_TAG_LENGTH = 24
export const MAX_SNAPSHOTS = 20
export const MAX_SNAPSHOT_LABEL = 80
export const MAX_LEDGER_EVENTS = 500
export const MAX_DIFF_LINES = 400

export const DEFAULT_DOCUMENT_TITLE = 'Untitled draft'
export const DEFAULT_SNAPSHOT_LABEL = 'Snapshot'

const STORAGE_READ_ERROR = 'Local storage is not available in this window. Changes stay in memory only.'
const STORAGE_WRITE_ERROR =
  'Could not save to this PC. Local storage may be full or blocked. Copy any important text before closing.'
const SAVE_OVER_LIMIT =
  'The editor limit is 100,000 characters. This edit was not saved.'
const BACKUP_FORMAT = 'pencraft-workspace-backup'

export type ProvenanceKind = 'typed' | 'pasted' | 'ai' | 'fix'
export type SnapshotReason = 'manual' | 'restore' | 'before-ai' | 'before-clear' | 'import'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface ProvenanceEvent {
  id: string
  at: number
  kind: ProvenanceKind
  chars: number
  detail?: string
}

export interface DocumentSnapshot {
  id: string
  at: number
  label: string
  content: string
  reason: SnapshotReason
}

export interface WorkspaceDocument {
  id: string
  title: string
  tags: string[]
  content: string
  createdAt: number
  updatedAt: number
  snapshots: DocumentSnapshot[]
  ledger: ProvenanceEvent[]
  tracking: boolean
}

export interface WorkspaceState {
  version: typeof WORKSPACE_VERSION
  activeId: string | null
  docs: WorkspaceDocument[]
  migratedLegacy?: boolean
  migrationNote?: string
  /**
   * Optimistic-concurrency revision of the last persisted state this copy
   * derives from. persistWorkspace refuses to blindly overwrite a newer
   * revision saved by another window; see its conflict handling.
   */
  revision?: number
}

export interface PersistResult {
  ok: boolean
  error?: string
  /** True when storage held a newer revision than the copy being saved. */
  conflict?: boolean
  /** Plain-language note for the user when a conflict was merged. */
  warning?: string
  /** The workspace as persisted (adopt this; it carries the new revision). */
  workspace?: WorkspaceState
  revision?: number
}

export interface WorkspaceLoadResult {
  workspace: WorkspaceState
  migratedLegacy: boolean
  corruptBackup: boolean
  storageError: string
}

export interface WorkspaceChange {
  ok: boolean
  workspace: WorkspaceState
  error?: string
}

export interface DocumentChange extends WorkspaceChange {
  document?: WorkspaceDocument
}

export interface SnapshotChange extends WorkspaceChange {
  snapshot?: DocumentSnapshot
}

export interface SnapshotDiffLine {
  kind: 'same' | 'added' | 'removed'
  text: string
}

export interface SnapshotComparison {
  snapshotId: string
  label: string
  identical: boolean
  added: number
  removed: number
  deltaChars: number
  lines: SnapshotDiffLine[]
  truncated: boolean
}

export interface ProvenanceSummary {
  typed: number
  pasted: number
  ai: number
  fixes: number
  events: number
}

export interface DocumentExport {
  filename: string
  mime: string
  text: string
}

export interface ImportResult extends DocumentChange {
  warning?: string
}

const PROVENANCE_KINDS: ProvenanceKind[] = ['typed', 'pasted', 'ai', 'fix']
const SNAPSHOT_REASONS: SnapshotReason[] = ['manual', 'restore', 'before-ai', 'before-clear', 'import']

let idCounter = 0

function makeId(prefix: string): string {
  idCounter += 1
  let random = ''
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      random = Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, '0')).join('')
    }
  } catch {
    random = ''
  }
  if (!random) random = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0')
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${random}`
}

function stamp(now: number): number {
  return typeof now === 'number' && Number.isFinite(now) ? Math.round(now) : Date.now()
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : ''
}

function cleanTitle(value: unknown): string {
  return cleanText(value, MAX_TITLE_LENGTH).trim()
}

function cleanTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const tag = item.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH)
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= MAX_TAGS) break
  }
  return out
}

/** Parse a comma-separated tag field into clean, unique tags. */
export function parseTags(input: string): string[] {
  if (typeof input !== 'string') return []
  return cleanTags(input.split(/[,\n]/))
}

/** Turn a title into a safe file name stem. */
export function slugifyTitle(title: string): string {
  const slug = (typeof title === 'string' ? title : '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || 'pencraft-draft'
}

/** Count words the same way the editor does: runs of non-whitespace characters. */
export function wordCount(text: string): number {
  if (typeof text !== 'string') return 0
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

function cleanEvent(raw: unknown): ProvenanceEvent | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (!PROVENANCE_KINDS.includes(record.kind as ProvenanceKind)) return null
  if (typeof record.chars !== 'number' || !Number.isFinite(record.chars) || record.chars <= 0) return null
  const event: ProvenanceEvent = {
    id: cleanText(record.id, 80) || makeId('ev'),
    at: finiteNumber(record.at, 0),
    kind: record.kind as ProvenanceKind,
    chars: Math.round(record.chars),
  }
  const detail = cleanText(record.detail, 120).trim()
  if (detail) event.detail = detail
  return event
}

function cleanProvenance(raw: unknown): ProvenanceEvent[] {
  if (!Array.isArray(raw)) return []
  const out: ProvenanceEvent[] = []
  for (const item of raw) {
    const event = cleanEvent(item)
    if (event) out.push(event)
  }
  return out.slice(-MAX_LEDGER_EVENTS)
}

function cleanSnapshot(raw: unknown, now: number): DocumentSnapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (typeof record.content !== 'string') return null
  const reason = SNAPSHOT_REASONS.includes(record.reason as SnapshotReason)
    ? (record.reason as SnapshotReason)
    : 'manual'
  return {
    id: cleanText(record.id, 80) || makeId('snap'),
    at: finiteNumber(record.at, now),
    label: cleanText(record.label, MAX_SNAPSHOT_LABEL).trim() || DEFAULT_SNAPSHOT_LABEL,
    content: record.content,
    reason,
  }
}

function cleanSnapshots(raw: unknown, now: number): DocumentSnapshot[] {
  if (!Array.isArray(raw)) return []
  const out: DocumentSnapshot[] = []
  for (const item of raw) {
    const snapshot = cleanSnapshot(item, now)
    if (snapshot) out.push(snapshot)
  }
  // Keep the newest snapshots by time; stable sort keeps insertion order for ties.
  return out
    .map((snapshot, index) => ({ snapshot, index }))
    .sort((a, b) => a.snapshot.at - b.snapshot.at || a.index - b.index)
    .slice(-MAX_SNAPSHOTS)
    .map((entry) => entry.snapshot)
}

function cleanDocument(raw: unknown, now: number): WorkspaceDocument | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (typeof record.content !== 'string') return null
  const createdAt = finiteNumber(record.createdAt, stamp(now))
  return {
    id: cleanText(record.id, 80) || makeId('doc'),
    title: cleanTitle(record.title),
    tags: cleanTags(record.tags),
    content: record.content.slice(0, MAX_STORED_CHARS),
    createdAt,
    updatedAt: finiteNumber(record.updatedAt, createdAt),
    snapshots: cleanSnapshots(record.snapshots, now),
    ledger: cleanProvenance(record.ledger),
    tracking: record.tracking === true,
  }
}

function cleanWorkspace(raw: unknown, now: number): WorkspaceState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (record.version !== WORKSPACE_VERSION || !Array.isArray(record.docs)) return null
  const docs: WorkspaceDocument[] = []
  const seen = new Set<string>()
  for (const item of record.docs) {
    const doc = cleanDocument(item, now)
    if (!doc) continue
    if (seen.has(doc.id)) doc.id = makeId('doc')
    seen.add(doc.id)
    docs.push(doc)
  }
  const activeId =
    typeof record.activeId === 'string' && docs.some((doc) => doc.id === record.activeId)
      ? record.activeId
      : docs[0]?.id ?? null
  const workspace: WorkspaceState = { version: WORKSPACE_VERSION, activeId, docs }
  if (typeof record.revision === 'number' && Number.isFinite(record.revision) && record.revision >= 0) {
    workspace.revision = Math.floor(record.revision)
  }
  if (record.migratedLegacy === true) workspace.migratedLegacy = true
  const migrationNote = cleanText(record.migrationNote, 300).trim()
  if (migrationNote) workspace.migrationNote = migrationNote
  return workspace
}

function makeDocument(
  input: { title: string; content: string; tags: string[] },
  now: number,
): WorkspaceDocument {
  const at = stamp(now)
  return {
    id: makeId('doc'),
    title: cleanTitle(input.title) || DEFAULT_DOCUMENT_TITLE,
    tags: cleanTags(input.tags),
    content: input.content,
    createdAt: at,
    updatedAt: at,
    snapshots: [],
    ledger: [],
    tracking: false,
  }
}

function freshWorkspace(now: number, withBlankDocument = true): WorkspaceState {
  if (!withBlankDocument) return { version: WORKSPACE_VERSION, activeId: null, docs: [], revision: 0 }
  const doc = makeDocument({ title: DEFAULT_DOCUMENT_TITLE, content: '', tags: [] }, now)
  return { version: WORKSPACE_VERSION, activeId: doc.id, docs: [doc], revision: 0 }
}

function replaceDoc(workspace: WorkspaceState, next: WorkspaceDocument): WorkspaceState {
  return { ...workspace, docs: workspace.docs.map((doc) => (doc.id === next.id ? next : doc)) }
}

function fail(workspace: WorkspaceState, error: string): WorkspaceChange {
  return { ok: false, workspace, error }
}

/** The browser localStorage when available (Electron renderer), else null. */
export function browserStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

/**
 * Read the workspace. If nothing is saved yet, migrate the earlier single draft
 * (keeping the old draft key untouched as a rollback copy). If the saved data is
 * unreadable, keep a raw backup under a `.broken` key and open a fresh library.
 */
export function loadWorkspace(storage: StorageLike | null = browserStorage(), now = Date.now()): WorkspaceLoadResult {
  let readError = ''
  let raw: string | null = null
  let parsed: WorkspaceState | null = null
  let corruptBackup = false

  if (storage) {
    try {
      raw = storage.getItem(WORKSPACE_KEY)
    } catch {
      readError = STORAGE_READ_ERROR
    }
    if (!readError && raw !== null) {
      try {
        const json: unknown = JSON.parse(raw)
        parsed = cleanWorkspace(json, now)
        if (parsed && Array.isArray((json as Record<string, unknown>).docs)) {
          const sourceDocs = (json as Record<string, unknown>).docs as unknown[]
          const oversized = sourceDocs.some((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return false
            const content = (item as Record<string, unknown>).content
            return typeof content === 'string' && content.length > MAX_STORED_CHARS
          })
          if (parsed.docs.length < sourceDocs.length || oversized) {
            // Some entries were unusable, or an entry was cut at the storage
            // cap. Keep the original data before continuing.
            try {
              storage?.setItem(CORRUPT_BACKUP_KEY, raw)
              corruptBackup = true
            } catch {
              // ignore backup failure; the library still opens
            }
          }
        }
      } catch {
        parsed = null
      }
      if (!parsed) {
        try {
          storage.setItem(CORRUPT_BACKUP_KEY, raw)
          corruptBackup = true
        } catch {
          // ignore backup failure
        }
      }
    }
  }

  let legacy: string | null = null
  if (storage) {
    try {
      legacy = storage.getItem(LEGACY_DRAFT_KEY)
    } catch {
      readError = readError || STORAGE_READ_ERROR
    }
  }

  let workspace: WorkspaceState
  let migratedLegacy = false
  if (parsed) {
    // A saved workspace key is authoritative even when it holds zero
    // documents: never bring the old single draft back over it.
    workspace = parsed.docs.length > 0 ? parsed : freshWorkspace(now)
  } else if (legacy !== null && legacy.trim().length > 0) {
    const doc = makeDocument(
      { title: 'My draft', content: legacy.slice(0, MAX_STORED_CHARS), tags: ['migrated'] },
      now,
    )
    workspace = {
      version: WORKSPACE_VERSION,
      activeId: doc.id,
      docs: [doc],
      migratedLegacy: true,
      migrationNote: 'Moved from the earlier single draft. The old draft copy stays in local storage.',
      revision: 0,
    }
    migratedLegacy = true
  } else {
    workspace = freshWorkspace(now)
  }

  const needsSave = !parsed || parsed.docs.length === 0
  let writeError = ''
  if (needsSave) {
    // First save / migration / corruption recovery: the raw data (if any) was
    // already backed up above, so this write replaces it deliberately.
    const saved = persistWorkspace(storage, workspace, { force: true })
    if (!saved.ok) writeError = saved.error ?? STORAGE_WRITE_ERROR
    else if (saved.workspace) workspace = saved.workspace
  }

  return {
    workspace,
    migratedLegacy,
    corruptBackup,
    storageError: readError || writeError,
  }
}

function workspaceRevision(workspace: WorkspaceState): number {
  return typeof workspace.revision === 'number' && Number.isFinite(workspace.revision) && workspace.revision >= 0
    ? Math.floor(workspace.revision)
    : 0
}

function sameWorkspaceContent(a: WorkspaceState, b: WorkspaceState): boolean {
  return a.activeId === b.activeId && JSON.stringify(a.docs) === JSON.stringify(b.docs)
}

/**
 * Merge a stale window's copy into the newer stored workspace without losing
 * either side: stored documents win in place, documents only the stale copy
 * has are kept, and a document edited in both windows keeps the newer text in
 * place plus the stale text as a clearly named conflict copy.
 */
function mergeStaleWorkspace(stored: WorkspaceState, incoming: WorkspaceState): WorkspaceState {
  const docs = [...stored.docs]
  for (const doc of incoming.docs) {
    const existing = docs.find((item) => item.id === doc.id)
    if (!existing) {
      const isBlankStarter = doc.content === '' && (!doc.title || doc.title === DEFAULT_DOCUMENT_TITLE)
      if (isBlankStarter && docs.some((item) => item.content === '')) continue
      if (docs.length < MAX_DOCUMENTS) docs.push(doc)
      continue
    }
    if (existing.content === doc.content) continue
    const copyTitle = `${doc.title || DEFAULT_DOCUMENT_TITLE} (conflict copy)`.slice(0, MAX_TITLE_LENGTH)
    const alreadyPreserved = docs.some((item) => item.content === doc.content && item.title === copyTitle)
    if (!alreadyPreserved && docs.length < MAX_DOCUMENTS) {
      docs.push({ ...doc, id: makeId('doc'), title: copyTitle, snapshots: [...doc.snapshots], ledger: [...doc.ledger] })
    }
  }
  return { ...stored, docs }
}

/**
 * Save the workspace, detecting simultaneous writes from another window.
 *
 * Every persisted state carries a revision. A copy derived from an older
 * revision than the one in storage is stale: instead of overwriting the
 * newer drafts, it is merged into them (see mergeStaleWorkspace) and the
 * result is returned with `conflict: true` so the caller can adopt the
 * merged workspace and tell the user. Callers must adopt `result.workspace`
 * (it carries the new revision) or their next save will conflict again.
 */
export function persistWorkspace(
  storage: StorageLike | null,
  workspace: WorkspaceState,
  options: { force?: boolean } = {},
): PersistResult {
  if (!storage) return { ok: false, error: STORAGE_WRITE_ERROR }
  try {
    let toSave = workspace
    let conflict = false
    let baseRevision = workspaceRevision(workspace)
    if (!options.force) {
      let stored: WorkspaceState | null = null
      try {
        const raw = storage.getItem(WORKSPACE_KEY)
        if (raw !== null) stored = cleanWorkspace(JSON.parse(raw), Date.now())
      } catch {
        stored = null
      }
      if (stored) {
        const storedRevision = workspaceRevision(stored)
        if (storedRevision !== baseRevision) {
          if (sameWorkspaceContent(stored, workspace)) {
            // This exact state is already saved (e.g. a repeated flush from a
            // caller that did not adopt the returned revision).
            return { ok: true, workspace: stored, revision: storedRevision }
          }
          conflict = true
          toSave = mergeStaleWorkspace(stored, workspace)
          baseRevision = storedRevision
          if (sameWorkspaceContent(stored, toSave)) {
            // Nothing new to preserve (e.g. a repeated stale flush): keep the
            // stored revision so windows that adopted it stay current.
            return {
              ok: true,
              conflict: true,
              warning:
                'This library was also changed in another Pencraft window. The newer drafts were kept.',
              workspace: stored,
              revision: storedRevision,
            }
          }
        }
      }
    }
    const revision = baseRevision + 1
    const saved: WorkspaceState = { ...toSave, revision }
    storage.setItem(WORKSPACE_KEY, JSON.stringify(saved))
    return {
      ok: true,
      conflict,
      warning: conflict
        ? 'This library was also changed in another Pencraft window. The newer drafts were kept and edits from this window were preserved as conflict copies where they differed.'
        : undefined,
      workspace: saved,
      revision,
    }
  } catch {
    return { ok: false, error: STORAGE_WRITE_ERROR }
  }
}

/** Keep the earlier single-draft key as a rollback copy of the active document. */
export function writeLegacyDraftBackup(storage: StorageLike | null, text: string): boolean {
  if (!storage) return false
  try {
    storage.setItem(LEGACY_DRAFT_KEY, typeof text === 'string' ? text : '')
    return true
  } catch {
    return false
  }
}

/** Documents matching every word of the query in title, tags or text, newest first. */
export function searchDocuments(workspace: WorkspaceState, query: string): WorkspaceDocument[] {
  const tokens = (typeof query === 'string' ? query : '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  const sorted = [...workspace.docs].sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title))
  if (tokens.length === 0) return sorted
  return sorted.filter((doc) => {
    const haystack = `${doc.title}\n${doc.tags.join(' ')}\n${doc.content}`.toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
}

export function createDocument(
  workspace: WorkspaceState,
  input: { title?: string; content?: string; tags?: string[] | string } = {},
  now = Date.now(),
): DocumentChange {
  if (workspace.docs.length >= MAX_DOCUMENTS) {
    return fail(workspace, `This library already has ${MAX_DOCUMENTS} documents. Delete one before adding another.`)
  }
  const content = typeof input.content === 'string' ? input.content : ''
  if (content.length > MAX_DOCUMENT_CHARS) return fail(workspace, SAVE_OVER_LIMIT)
  const tags = typeof input.tags === 'string' ? parseTags(input.tags) : cleanTags(input.tags)
  const title = cleanTitle(input.title) || DEFAULT_DOCUMENT_TITLE
  const document = makeDocument({ title, content, tags }, now)
  const next: WorkspaceState = {
    ...workspace,
    docs: [...workspace.docs, document],
    activeId: document.id,
  }
  return { ok: true, workspace: next, document }
}

function updateDoc(
  workspace: WorkspaceState,
  id: string,
  change: (doc: WorkspaceDocument) => WorkspaceDocument,
): WorkspaceChange {
  const doc = workspace.docs.find((item) => item.id === id)
  if (!doc) return fail(workspace, 'Document not found.')
  return { ok: true, workspace: replaceDoc(workspace, change(doc)) }
}

export function openDocument(workspace: WorkspaceState, id: string): WorkspaceState {
  if (!workspace.docs.some((doc) => doc.id === id)) return workspace
  if (workspace.activeId === id) return workspace
  return { ...workspace, activeId: id }
}

export function saveDocument(
  workspace: WorkspaceState,
  id: string,
  content: string,
  now = Date.now(),
): WorkspaceChange {
  const doc = workspace.docs.find((item) => item.id === id)
  if (!doc) return fail(workspace, 'Document not found.')
  if (typeof content !== 'string') return fail(workspace, 'The new text is not valid.')
  // An over-limit document that was loaded from storage may still shrink.
  if (content.length > MAX_DOCUMENT_CHARS && content.length >= doc.content.length) {
    return fail(workspace, SAVE_OVER_LIMIT)
  }
  if (content === doc.content) return { ok: true, workspace }
  return { ok: true, workspace: replaceDoc(workspace, { ...doc, content, updatedAt: stamp(now) }) }
}

/** Restore text and its writing log together (used by the editor's Undo button). */
export function restoreDocumentDraft(
  workspace: WorkspaceState,
  id: string,
  content: string,
  ledger: ProvenanceEvent[],
  now = Date.now(),
): WorkspaceChange {
  const doc = workspace.docs.find((item) => item.id === id)
  if (!doc) return fail(workspace, 'Document not found.')
  if (typeof content !== 'string' || content.length > MAX_DOCUMENT_CHARS) {
    return fail(workspace, SAVE_OVER_LIMIT)
  }
  return {
    ok: true,
    workspace: replaceDoc(workspace, {
      ...doc,
      content,
      ledger: cleanProvenance(ledger),
      updatedAt: stamp(now),
    }),
  }
}

export function renameDocument(
  workspace: WorkspaceState,
  id: string,
  title: string,
  now = Date.now(),
): WorkspaceChange {
  const nextTitle = cleanTitle(title)
  return updateDoc(workspace, id, (doc) =>
    doc.title === nextTitle ? doc : { ...doc, title: nextTitle, updatedAt: stamp(now) },
  )
}

export function setDocumentTags(
  workspace: WorkspaceState,
  id: string,
  tags: string[] | string,
  now = Date.now(),
): WorkspaceChange {
  const nextTags = typeof tags === 'string' ? parseTags(tags) : cleanTags(tags)
  return updateDoc(workspace, id, (doc) => {
    if (doc.tags.length === nextTags.length && doc.tags.every((tag, index) => tag === nextTags[index])) return doc
    return { ...doc, tags: nextTags, updatedAt: stamp(now) }
  })
}

export function duplicateDocument(workspace: WorkspaceState, id: string, now = Date.now()): DocumentChange {
  const source = workspace.docs.find((doc) => doc.id === id)
  if (!source) return fail(workspace, 'Document not found.')
  if (workspace.docs.length >= MAX_DOCUMENTS) {
    return fail(workspace, `This library already has ${MAX_DOCUMENTS} documents. Delete one before adding another.`)
  }
  const at = stamp(now)
  const copy: WorkspaceDocument = {
    id: makeId('doc'),
    title: `${source.title || DEFAULT_DOCUMENT_TITLE} copy`.slice(0, MAX_TITLE_LENGTH),
    tags: [...source.tags],
    content: source.content,
    createdAt: at,
    updatedAt: at,
    snapshots: [],
    ledger: [],
    tracking: false,
  }
  const next: WorkspaceState = { ...workspace, docs: [...workspace.docs, copy], activeId: copy.id }
  return { ok: true, workspace: next, document: copy }
}

export function deleteDocument(workspace: WorkspaceState, id: string): WorkspaceChange {
  const index = workspace.docs.findIndex((doc) => doc.id === id)
  if (index < 0) return fail(workspace, 'Document not found.')
  const docs = workspace.docs.filter((doc) => doc.id !== id)
  let activeId = workspace.activeId
  if (activeId === id) {
    activeId = docs[index]?.id ?? docs[index - 1]?.id ?? null
  }
  return { ok: true, workspace: { ...workspace, docs, activeId } }
}

export function setDocumentTracking(
  workspace: WorkspaceState,
  id: string,
  enabled: boolean,
): WorkspaceChange {
  return updateDoc(workspace, id, (doc) => (doc.tracking === Boolean(enabled) ? doc : { ...doc, tracking: Boolean(enabled) }))
}

export function createSnapshot(
  workspace: WorkspaceState,
  id: string,
  label: string,
  now = Date.now(),
  reason: SnapshotReason = 'manual',
): SnapshotChange {
  const doc = workspace.docs.find((item) => item.id === id)
  if (!doc) return fail(workspace, 'Document not found.')
  const at = stamp(now)
  const snapshot: DocumentSnapshot = {
    id: makeId('snap'),
    at,
    label: cleanText(label, MAX_SNAPSHOT_LABEL).trim() || DEFAULT_SNAPSHOT_LABEL,
    content: doc.content,
    reason: SNAPSHOT_REASONS.includes(reason) ? reason : 'manual',
  }
  const snapshots = [...doc.snapshots, snapshot].slice(-MAX_SNAPSHOTS)
  return { ok: true, workspace: replaceDoc(workspace, { ...doc, snapshots }), snapshot }
}

export function restoreSnapshot(
  workspace: WorkspaceState,
  id: string,
  snapshotId: string,
  now = Date.now(),
): WorkspaceChange {
  const doc = workspace.docs.find((item) => item.id === id)
  if (!doc) return fail(workspace, 'Document not found.')
  const snapshot = doc.snapshots.find((item) => item.id === snapshotId)
  if (!snapshot) return fail(workspace, 'Snapshot not found.')
  if (snapshot.content === doc.content) return { ok: true, workspace }
  const at = stamp(now)
  const saved = createSnapshot(workspace, id, `Before restore: ${snapshot.label}`, at, 'restore')
  if (!saved.ok) return saved
  const current = saved.workspace.docs.find((item) => item.id === id)
  if (!current) return fail(workspace, 'Document not found.')
  return {
    ok: true,
    workspace: replaceDoc(saved.workspace, { ...current, content: snapshot.content, updatedAt: at }),
  }
}

function splitLines(text: string): string[] {
  if (!text) return []
  return text.replace(/\r\n?/g, '\n').split('\n')
}

function diffMiddle(before: string[], after: string[]): SnapshotDiffLine[] {
  const m = before.length
  const n = after.length
  if (m === 0) return after.map((text) => ({ kind: 'added', text }))
  if (n === 0) return before.map((text) => ({ kind: 'removed', text }))
  if (m * n > 250_000) {
    // Too large for a full table; report the block as removed and added.
    return [
      ...before.map((text): SnapshotDiffLine => ({ kind: 'removed', text })),
      ...after.map((text): SnapshotDiffLine => ({ kind: 'added', text })),
    ]
  }
  const table: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1))
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      table[i][j] = before[i] === after[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }
  const out: SnapshotDiffLine[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (before[i] === after[j]) {
      out.push({ kind: 'same', text: before[i] })
      i += 1
      j += 1
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      out.push({ kind: 'removed', text: before[i] })
      i += 1
    } else {
      out.push({ kind: 'added', text: after[j] })
      j += 1
    }
  }
  while (i < m) {
    out.push({ kind: 'removed', text: before[i] })
    i += 1
  }
  while (j < n) {
    out.push({ kind: 'added', text: after[j] })
    j += 1
  }
  return out
}

/** Line-level comparison from a snapshot (before) to the current text (after). */
export function compareSnapshot(snapshot: DocumentSnapshot, currentContent: string): SnapshotComparison {
  const before = splitLines(snapshot.content)
  const after = splitLines(currentContent)
  let prefix = 0
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix += 1
  let suffix = 0
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1
  }
  const middle = diffMiddle(
    before.slice(prefix, before.length - suffix),
    after.slice(prefix, after.length - suffix),
  )
  let added = 0
  let removed = 0
  for (const line of middle) {
    if (line.kind === 'added') added += 1
    else if (line.kind === 'removed') removed += 1
  }
  const sameLine = (text: string): SnapshotDiffLine => ({ kind: 'same', text })
  const lines = [
    ...before.slice(0, prefix).map(sameLine),
    ...middle,
    ...after.slice(after.length - suffix).map(sameLine),
  ]
  const truncated = lines.length > MAX_DIFF_LINES
  return {
    snapshotId: snapshot.id,
    label: snapshot.label,
    identical: added === 0 && removed === 0,
    added,
    removed,
    deltaChars: currentContent.length - snapshot.content.length,
    lines: truncated ? lines.slice(0, MAX_DIFF_LINES) : lines,
    truncated,
  }
}

export function recordProvenance(
  workspace: WorkspaceState,
  id: string,
  input: { kind: ProvenanceKind; chars: number; detail?: string },
  now = Date.now(),
): WorkspaceChange {
  const doc = workspace.docs.find((item) => item.id === id)
  if (!doc) return fail(workspace, 'Document not found.')
  if (!doc.tracking) return { ok: true, workspace }
  if (!PROVENANCE_KINDS.includes(input.kind)) return { ok: true, workspace }
  const chars = Math.round(Number(input.chars))
  if (!Number.isFinite(chars) || chars <= 0) return { ok: true, workspace }
  const event: ProvenanceEvent = {
    id: makeId('ev'),
    at: stamp(now),
    kind: input.kind,
    chars,
  }
  const detail = cleanText(input.detail, 120).trim()
  if (detail) event.detail = detail
  const ledger = [...doc.ledger, event].slice(-MAX_LEDGER_EVENTS)
  return { ok: true, workspace: replaceDoc(workspace, { ...doc, ledger }) }
}

export function replaceProvenance(
  workspace: WorkspaceState,
  id: string,
  events: ProvenanceEvent[],
): WorkspaceChange {
  return updateDoc(workspace, id, (doc) => ({ ...doc, ledger: cleanProvenance(events) }))
}

export function clearProvenance(workspace: WorkspaceState, id: string): WorkspaceChange {
  return updateDoc(workspace, id, (doc) => (doc.ledger.length === 0 ? doc : { ...doc, ledger: [] }))
}

export function provenanceSummary(doc: WorkspaceDocument | null | undefined): ProvenanceSummary {
  const summary: ProvenanceSummary = { typed: 0, pasted: 0, ai: 0, fixes: 0, events: 0 }
  if (!doc) return summary
  summary.events = doc.ledger.length
  for (const event of doc.ledger) {
    if (event.kind === 'typed') summary.typed += event.chars
    else if (event.kind === 'pasted') summary.pasted += event.chars
    else if (event.kind === 'ai') summary.ai += event.chars
    else if (event.kind === 'fix') summary.fixes += event.chars
  }
  return summary
}

function share(count: number, total: number): number {
  return total > 0 ? Math.round((count / total) * 100) : 0
}

/** Human-readable local writing log. Never claims to prove who wrote the text. */
export function provenanceReport(doc: WorkspaceDocument | null | undefined): string {
  if (!doc) return 'No document is open.'
  const summary = provenanceSummary(doc)
  const total = summary.typed + summary.pasted + summary.ai
  const lines = [
    'Local writing log (Pencraft) — a local estimate, not proof of authorship.',
    `Document: ${doc.title || DEFAULT_DOCUMENT_TITLE}`,
    'Stored on this PC only. Counts start when tracking is turned on; deletions and applied fixes are not attributed to the typed, pasted or AI shares.',
    `Typed by me: ${summary.typed} chars (${share(summary.typed, total)}%)`,
    `Pasted: ${summary.pasted} chars (${share(summary.pasted, total)}%)`,
    `Inserted with AI: ${summary.ai} chars (${share(summary.ai, total)}%)`,
    `Fixes applied (counted separately): ${summary.fixes}`,
    `Events recorded: ${summary.events}`,
  ]
  return lines.join('\n')
}

/** Machine-readable export of the opt-in writing log (local only until the user exports it). */
export function exportProvenanceJson(doc: WorkspaceDocument): string {
  return JSON.stringify(
    {
      format: 'pencraft-writing-log',
      version: 1,
      exportedAt: new Date().toISOString(),
      document: { id: doc.id, title: doc.title || DEFAULT_DOCUMENT_TITLE },
      summary: provenanceSummary(doc),
      events: doc.ledger,
    },
    null,
    2,
  )
}

/** Plain-text/Markdown export. The text is exported exactly as typed (no formatting is added). */
export function exportDocument(doc: WorkspaceDocument, format: 'md' | 'txt'): DocumentExport {
  const extension = format === 'md' ? 'md' : 'txt'
  return {
    filename: `${slugifyTitle(doc.title)}.${extension}`,
    mime: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
    text: doc.content,
  }
}

export function importDocumentFile(
  workspace: WorkspaceState,
  file: { name?: string; text?: string },
  now = Date.now(),
): ImportResult {
  const name = typeof file?.name === 'string' ? file.name : ''
  const text = typeof file?.text === 'string' ? file.text : ''
  const lower = name.toLowerCase()
  const isMarkdown = lower.endsWith('.md') || lower.endsWith('.markdown')
  const isText = lower.endsWith('.txt')
  if (!isMarkdown && !isText) {
    return { ...fail(workspace, 'Only .md and .txt files can be imported as documents.'), document: undefined }
  }
  if (text.length > MAX_DOCUMENT_CHARS) {
    return { ...fail(workspace, `This file is longer than the ${MAX_DOCUMENT_CHARS.toLocaleString('en-US')} character draft limit.`), document: undefined }
  }
  if (!text.trim()) return { ...fail(workspace, 'The file is empty.'), document: undefined }
  let title = name.replace(/\.(md|markdown|txt)$/i, '').replace(/[_-]+/g, ' ').trim()
  if (isMarkdown) {
    const heading = text.match(/^\s*#\s+(.+)$/m)
    if (heading?.[1]?.trim()) title = heading[1].trim()
  }
  const created = createDocument(
    workspace,
    { title: title.slice(0, MAX_TITLE_LENGTH) || 'Imported draft', content: text, tags: ['imported'] },
    now,
  )
  return {
    ...created,
    warning: 'Imported as plain text. Formatting, images and tables are not imported.',
  }
}

export function exportWorkspaceBackup(workspace: WorkspaceState): string {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      workspace: {
        version: WORKSPACE_VERSION,
        activeId: workspace.activeId,
        docs: workspace.docs,
        ...(typeof workspace.revision === 'number' ? { revision: workspace.revision } : {}),
        ...(workspace.migratedLegacy ? { migratedLegacy: true } : {}),
        ...(workspace.migrationNote ? { migrationNote: workspace.migrationNote } : {}),
      },
    },
    null,
    2,
  )
}

function invalidBackup(now: number, error: string): WorkspaceChange {
  return { ok: false, workspace: freshWorkspace(now), error }
}

/**
 * Validate and load a workspace backup. Every document must be valid; a damaged
 * backup is rejected instead of silently dropping data. The caller decides how
 * to replace the current workspace.
 */
export function importWorkspaceBackup(json: string, now = Date.now()): WorkspaceChange {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return invalidBackup(now, 'This file is not valid JSON.')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return invalidBackup(now, 'This file is not a Pencraft workspace backup.')
  }
  const envelope = parsed as Record<string, unknown>
  const source =
    envelope.format === BACKUP_FORMAT
      ? envelope.workspace
      : envelope
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return invalidBackup(now, 'This file is not a Pencraft workspace backup.')
  }
  const record = source as Record<string, unknown>
  if (record.version !== WORKSPACE_VERSION || !Array.isArray(record.docs)) {
    return invalidBackup(now, 'This file is not a Pencraft workspace backup.')
  }
  for (const item of record.docs) {
    if (!item || typeof item !== 'object') return invalidBackup(now, 'The backup contains an invalid document.')
    const doc = item as Record<string, unknown>
    if (typeof doc.content !== 'string') return invalidBackup(now, 'The backup contains an invalid document.')
    if (doc.content.length > MAX_STORED_CHARS) return invalidBackup(now, 'A document in this backup is too large to load.')
  }
  const cleaned = cleanWorkspace(record, now)
  if (!cleaned) return invalidBackup(now, 'This file is not a Pencraft workspace backup.')
  if (cleaned.docs.length !== record.docs.length) {
    return invalidBackup(now, 'The backup contains an invalid document.')
  }
  const workspace = cleaned.docs.length > 0
    ? cleaned
    : freshWorkspace(now)
  return { ok: true, workspace }
}

/** A copy of the workspace with consistent active document selection. */
export function normalizeWorkspace(workspace: WorkspaceState): WorkspaceState {
  const activeId =
    workspace.activeId && workspace.docs.some((doc) => doc.id === workspace.activeId)
      ? workspace.activeId
      : workspace.docs[0]?.id ?? null
  return { ...workspace, activeId }
}
