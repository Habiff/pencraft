import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  History,
  Languages,
  Loader2,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'

import type { CheckRunResult } from '../../shared/api'
import type { AppState, Issue, OriginalityResult, WritingAnalysis } from '../../shared/types'
import {
  WRITING_ACTIONS,
  WRITING_ACTION_MAP,
  WRITING_GROUPS,
  makeWritingId,
  type WritingActionKey,
} from '../../shared/writing'
import {
  CHECK_CHAR_LIMIT,
  DEFAULT_DOCUMENT_TITLE,
  LEGACY_CONTEXT_KEY,
  MAX_DOCUMENT_CHARS,
  MAX_SNAPSHOT_LABEL,
  MAX_TITLE_LENGTH,
  browserStorage,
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
  persistWorkspace,
  provenanceReport,
  provenanceSummary,
  recordProvenance,
  renameDocument,
  restoreDocumentDraft,
  restoreSnapshot,
  saveDocument,
  searchDocuments,
  setDocumentTags,
  setDocumentTracking,
  slugifyTitle,
  WORKSPACE_KEY,
  wordCount as countWords,
  writeLegacyDraftBackup,
  type ProvenanceEvent,
  type ProvenanceKind,
  type SnapshotReason,
  type WorkspaceState,
} from './lib/workspace'
import './workspace.css'
import { AiStylePanel, AnalysisPanel, ToneChip } from './Analysis'
import { applyChecked } from './ui'
import type { TabKey } from './ui'

interface Props {
  state: AppState
  notify: (message: string, tone?: 'ok' | 'error') => void
  onNavigate: (tab: TabKey) => void
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

interface RunOutput {
  source: string
  action: WritingActionKey
  label: string
  text: string
  truncated: boolean
  durationMs: number
}

const CONTEXT_KEY = LEGACY_CONTEXT_KEY

interface EditorChangeOptions {
  record?: { kind: ProvenanceKind; chars: number; detail?: string }
  fixes?: Array<{ count: number; category?: string }>
  snapshot?: { label: string; reason?: SnapshotReason }
  clearLedger?: boolean
}

function formatWhen(at: number): string {
  try {
    return new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function downloadTextFile(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function loadContext(): 'document' | 'message' {
  try {
    return localStorage.getItem(CONTEXT_KEY) === 'message' ? 'message' : 'document'
  } catch {
    return 'document'
  }
}

function fixCounts(issues: Issue[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const issue of issues) counts.set(issue.category, (counts.get(issue.category) ?? 0) + 1)
  return counts
}

export function WriteTab({ state, notify, onNavigate }: Props) {
  const [storage] = useState(() => browserStorage())
  const [initialLoad] = useState(() => loadWorkspace(storage))
  const [workspace, setWorkspace] = useState<WorkspaceState>(initialLoad.workspace)
  const [storageError, setStorageError] = useState(initialLoad.storageError)
  const [libraryNotice, setLibraryNotice] = useState(() => {
    const notes: string[] = []
    if (initialLoad.migratedLegacy) {
      notes.push('Your earlier single draft is now a document in this library. The old draft copy stays in local storage as a backup.')
    }
    if (initialLoad.corruptBackup) {
      notes.push('The saved document library could not be read in full. A backup was kept and a fresh library was opened.')
    }
    return notes.join(' ')
  })
  const [context, setContext] = useState<'document' | 'message'>(loadContext)
  const [docSearch, setDocSearch] = useState('')
  const [titleText, setTitleText] = useState('')
  const [tagText, setTagText] = useState('')
  const [snapLabel, setSnapLabel] = useState('')
  const [selectedSnapshotId, setSelectedSnapshotId] = useState('')
  const [compareTarget, setCompareTarget] = useState<{ snapshotId: string; label: string } | null>(null)
  const [result, setResult] = useState<CheckRunResult | null>(null)
  const [checkedText, setCheckedText] = useState('')
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState('')
  const [applied, setApplied] = useState(0)
  const [group, setGroup] = useState<(typeof WRITING_GROUPS)[number]>('Rewrite')
  const [action, setAction] = useState<WritingActionKey>('improve')
  const [instruction, setInstruction] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')
  const [cloudCredits, setCloudCredits] = useState<number | null>(null)
  const usingCloud = state.cloudAvailable && state.customModel?.model === 'pencraft-cloud' && state.customModel.hasApiKey
  useEffect(() => {
    if (!usingCloud) { setCloudCredits(null); return }
    let alive = true
    void window.pencraft.cloud('balance')
      .then((r) => { if (alive && r.account) setCloudCredits(r.account.credits) })
      .catch(() => { if (alive) setCloudCredits(null) })
    return () => { alive = false }
  }, [usingCloud, aiBusy])
  const [output, setOutput] = useState<RunOutput | null>(null)
  const [references, setReferences] = useState('')
  const [originality, setOriginality] = useState<OriginalityResult | null>(null)
  const [origBusy, setOrigBusy] = useState(false)
  const [origError, setOrigError] = useState('')
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [chatBusy, setChatBusy] = useState(false)
  const [chatError, setChatError] = useState('')
  const [undo, setUndo] = useState<{ text: string; applied: number; ledger: ProvenanceEvent[] } | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)
  const backupInputRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const checkSeq = useRef(0)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const notifyRef = useRef(notify)
  notifyRef.current = notify
  const latestWorkspace = useRef(workspace)
  const latestLegacy = useRef<string | null>(null)
  const saveTimer = useRef<number | null>(null)

  const activeDoc = workspace.docs.find((doc) => doc.id === workspace.activeId) ?? workspace.docs[0] ?? null
  const activeId = activeDoc?.id ?? null
  const text = activeDoc?.content ?? ''
  const activeTitle = activeDoc?.title ?? ''
  const tagsText = activeDoc?.tags.join(', ') ?? ''
  const visibleDocs = useMemo(() => searchDocuments(workspace, docSearch), [workspace, docSearch])
  const snapshotsNewest = useMemo(() => (activeDoc ? [...activeDoc.snapshots].reverse() : []), [activeDoc])
  const selectedSnapshot =
    activeDoc?.snapshots.find((snapshot) => snapshot.id === selectedSnapshotId) ??
    activeDoc?.snapshots[activeDoc.snapshots.length - 1] ??
    null
  const compareResult = useMemo(() => {
    if (!activeDoc || !compareTarget) return null
    const snapshot = activeDoc.snapshots.find((item) => item.id === compareTarget.snapshotId)
    return snapshot ? compareSnapshot(snapshot, activeDoc.content) : null
  }, [activeDoc, compareTarget])
  const prov = useMemo(() => provenanceSummary(activeDoc), [activeDoc])
  const tracking = activeDoc?.tracking === true
  const authorship = { human: prov.typed, pasted: prov.pasted, ai: prov.ai }
  const authorshipTotal = authorship.human + authorship.pasted + authorship.ai
  const authorShare = (count: number) => (authorshipTotal > 0 ? Math.round((count / authorshipTotal) * 100) : 0)
  const overDraftLimit = text.length > MAX_DOCUMENT_CHARS
  const checkLimitReached = text.length > CHECK_CHAR_LIMIT

  useEffect(() => {
    setTitleText(activeTitle)
  }, [activeId, activeTitle])

  useEffect(() => {
    setTagText(tagsText)
  }, [activeId, tagsText])

  const flushPending = useCallback(() => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    const saved = persistWorkspace(storage, latestWorkspace.current)
    setStorageError(saved.ok ? '' : saved.error || 'Could not save to this PC\'s local storage.')
    if (saved.ok && saved.workspace) {
      // Adopt the persisted copy (new revision, or the merged library when
      // another window saved first) so the next save is not stale.
      latestWorkspace.current = saved.workspace
      setWorkspace(saved.workspace)
      if (saved.conflict) {
        setLibraryNotice(saved.warning || 'This library was also changed in another Pencraft window. The newer drafts were kept.')
        const mergedActive =
          saved.workspace.docs.find((doc) => doc.id === saved.workspace?.activeId) ?? saved.workspace.docs[0] ?? null
        if (mergedActive) writeLegacyDraftBackup(storage, mergedActive.content)
        latestLegacy.current = null
        return
      }
    }
    if (latestLegacy.current !== null) {
      writeLegacyDraftBackup(storage, latestLegacy.current)
      latestLegacy.current = null
    }
  }, [storage])

  useEffect(() => {
    const flushOnUnload = () => {
      const saved = persistWorkspace(storage, latestWorkspace.current)
      // On conflict the merge already preserved both sides in storage; never
      // overwrite the legacy rollback copy with this window's stale text.
      if (!saved.conflict && latestLegacy.current !== null) {
        writeLegacyDraftBackup(storage, latestLegacy.current)
      }
    }
    window.addEventListener('beforeunload', flushOnUnload)
    return () => {
      window.removeEventListener('beforeunload', flushOnUnload)
      flushOnUnload()
    }
  }, [storage])

  // Another Pencraft window saved a newer library: adopt it when this window
  // has no unsaved edit pending, so it never edits (or overwrites) a stale copy.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== WORKSPACE_KEY || saveTimer.current !== null) return
      const loaded = loadWorkspace(storage)
      const incomingRevision = loaded.workspace.revision ?? 0
      const currentRevision = latestWorkspace.current.revision ?? 0
      if (incomingRevision <= currentRevision) return
      latestWorkspace.current = loaded.workspace
      setWorkspace(loaded.workspace)
      setLibraryNotice('This library was updated in another Pencraft window. The newer drafts are shown here.')
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [storage])

  function commitWorkspace(next: WorkspaceState, options: { legacyText?: string | null; defer?: boolean } = {}): void {
    latestWorkspace.current = next
    setWorkspace(next)
    if (options.legacyText !== undefined && options.legacyText !== null) latestLegacy.current = options.legacyText
    if (options.defer) {
      if (saveTimer.current === null) {
        saveTimer.current = window.setTimeout(() => {
          saveTimer.current = null
          flushPending()
        }, 250)
      }
      return
    }
    flushPending()
  }

  function rememberDraft() {
    setUndo({
      text,
      applied,
      ledger: activeDoc ? activeDoc.ledger.map((event) => ({ ...event })) : [],
    })
  }

  function resetDocumentUi() {
    setUndo(null)
    setApplied(0)
    setResult(null)
    setCheckedText('')
    setCheckError('')
    setOutput(null)
    setOriginality(null)
    setReferences('')
    setOrigError('')
    setChat([])
    setChatInput('')
    setChatError('')
    setAiError('')
    setCompareTarget(null)
    setSelectedSnapshotId('')
    setSnapLabel('')
  }

  function applyEditorChange(nextText: string, change: EditorChangeOptions = {}): boolean {
    if (!activeDoc) return false
    const now = Date.now()
    const docId = activeDoc.id
    let next = latestWorkspace.current
    if (change.snapshot && activeDoc.content !== nextText) {
      const snapshot = createSnapshot(next, docId, change.snapshot.label, now, change.snapshot.reason ?? 'manual')
      if (snapshot.ok) next = snapshot.workspace
    }
    if (change.clearLedger) next = clearProvenance(next, docId).workspace
    const saved = saveDocument(next, docId, nextText, now)
    if (!saved.ok) {
      notifyRef.current(saved.error || 'The edit could not be saved.', 'error')
      return false
    }
    next = saved.workspace
    if (change.fixes) {
      for (const fix of change.fixes) {
        next = recordProvenance(next, docId, { kind: 'fix', chars: fix.count, detail: fix.category }, now).workspace
      }
    }
    if (change.record) next = recordProvenance(next, docId, change.record, now).workspace
    commitWorkspace(next, { legacyText: nextText, defer: true })
    return true
  }

  function newDocument() {
    const created = createDocument(latestWorkspace.current, {}, Date.now())
    if (!created.ok || !created.document) {
      notifyRef.current(created.error || 'Could not create a document.', 'error')
      return
    }
    commitWorkspace(created.workspace, { legacyText: created.document.content })
    resetDocumentUi()
    setDocSearch('')
    notifyRef.current('New document created.')
    window.setTimeout(() => titleRef.current?.select(), 0)
  }

  function openDoc(id: string) {
    if (!activeDoc || id === activeDoc.id) return
    const next = openDocument(latestWorkspace.current, id)
    const target = next.docs.find((doc) => doc.id === id)
    if (!target) return
    commitWorkspace(next, { legacyText: target.content })
    resetDocumentUi()
  }

  function commitTitle() {
    if (!activeDoc) return
    const res = renameDocument(latestWorkspace.current, activeDoc.id, titleText, Date.now())
    if (!res.ok) {
      notifyRef.current(res.error || 'Could not rename the document.', 'error')
      return
    }
    commitWorkspace(res.workspace)
    setTitleText(res.workspace.docs.find((doc) => doc.id === activeDoc.id)?.title ?? '')
  }

  function commitTags() {
    if (!activeDoc) return
    const res = setDocumentTags(latestWorkspace.current, activeDoc.id, tagText, Date.now())
    if (!res.ok) {
      notifyRef.current(res.error || 'Could not save the tags.', 'error')
      return
    }
    commitWorkspace(res.workspace)
    setTagText(res.workspace.docs.find((doc) => doc.id === activeDoc.id)?.tags.join(', ') ?? '')
  }

  function duplicateActive() {
    if (!activeDoc) return
    const res = duplicateDocument(latestWorkspace.current, activeDoc.id, Date.now())
    if (!res.ok || !res.document) {
      notifyRef.current(res.error || 'Could not duplicate the document.', 'error')
      return
    }
    const copy = res.document
    commitWorkspace(res.workspace, { legacyText: copy.content })
    resetDocumentUi()
    notifyRef.current(`Duplicated as “${copy.title}”.`)
  }

  function deleteActive() {
    if (!activeDoc) return
    const title = activeDoc.title || DEFAULT_DOCUMENT_TITLE
    if (!window.confirm(`Delete “${title}”? Its snapshots and writing log are removed too. This cannot be undone.`)) return
    const res = deleteDocument(latestWorkspace.current, activeDoc.id)
    if (!res.ok) {
      notifyRef.current(res.error || 'Could not delete the document.', 'error')
      return
    }
    let next = res.workspace
    if (next.docs.length === 0) {
      const created = createDocument(next, {}, Date.now())
      if (created.ok) next = created.workspace
    }
    const nextActive = next.docs.find((doc) => doc.id === next.activeId) ?? next.docs[0] ?? null
    commitWorkspace(next, { legacyText: nextActive?.content ?? '' })
    resetDocumentUi()
    notifyRef.current('Document deleted.')
  }

  function exportActive(format: 'md' | 'txt') {
    if (!activeDoc) return
    const file = exportDocument(activeDoc, format)
    downloadTextFile(file.filename, file.text, file.mime)
    notifyRef.current(`Exported ${file.filename}. Plain text only: formatting is not included.`)
  }

  async function importDocumentFromFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const content = await file.text()
      const res = importDocumentFile(latestWorkspace.current, { name: file.name, text: content }, Date.now())
      if (!res.ok || !res.document) {
        notifyRef.current(res.error || 'Could not import the file.', 'error')
        return
      }
      commitWorkspace(res.workspace, { legacyText: res.document.content })
      resetDocumentUi()
      notifyRef.current(`Imported “${res.document.title}”. ${res.warning ?? ''}`.trim())
    } catch {
      notifyRef.current('Could not read that file.', 'error')
    }
  }

  function backupAll() {
    const day = new Date().toISOString().slice(0, 10)
    downloadTextFile(`pencraft-workspace-${day}.json`, exportWorkspaceBackup(workspace), 'application/json;charset=utf-8')
    notifyRef.current('Workspace backup downloaded. It contains your documents, snapshots and writing logs.')
  }

  async function restoreBackupFromFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const content = await file.text()
      if (!window.confirm('Replace all documents, snapshots and writing logs in this window with this backup?')) return
      const res = importWorkspaceBackup(content, Date.now())
      if (!res.ok) {
        notifyRef.current(res.error || 'Could not read the backup.', 'error')
        return
      }
      const nextActive = res.workspace.docs.find((doc) => doc.id === res.workspace.activeId) ?? res.workspace.docs[0] ?? null
      commitWorkspace(
        { ...res.workspace, revision: latestWorkspace.current.revision ?? 0 },
        { legacyText: nextActive?.content ?? '' },
      )
      resetDocumentUi()
      setDocSearch('')
      notifyRef.current('Backup restored.')
    } catch {
      notifyRef.current('Could not read that file.', 'error')
    }
  }

  function saveSnapshotNow() {
    if (!activeDoc) return
    const label = snapLabel.trim() || `Snapshot ${formatWhen(Date.now())}`.slice(0, MAX_SNAPSHOT_LABEL)
    const res = createSnapshot(latestWorkspace.current, activeDoc.id, label, Date.now(), 'manual')
    if (!res.ok || !res.snapshot) {
      notifyRef.current(res.error || 'Could not save a snapshot.', 'error')
      return
    }
    commitWorkspace(res.workspace)
    setSnapLabel('')
    setSelectedSnapshotId(res.snapshot.id)
    setCompareTarget(null)
    notifyRef.current('Snapshot saved.')
  }

  function restoreSelectedSnapshot() {
    if (!activeDoc || !selectedSnapshot) return
    if (!window.confirm(`Restore the snapshot “${selectedSnapshot.label}”? The current text is saved as a snapshot first.`)) return
    const res = restoreSnapshot(latestWorkspace.current, activeDoc.id, selectedSnapshot.id, Date.now())
    if (!res.ok) {
      notifyRef.current(res.error || 'Could not restore the snapshot.', 'error')
      return
    }
    const restored = res.workspace.docs.find((doc) => doc.id === activeDoc.id)
    commitWorkspace(res.workspace, { legacyText: restored?.content ?? '' })
    resetDocumentUi()
    setSelectedSnapshotId(selectedSnapshot.id)
    notifyRef.current('Snapshot restored. The previous text was saved as a new snapshot.')
  }

  function toggleCompare() {
    if (!selectedSnapshot) return
    setCompareTarget((current) =>
      current?.snapshotId === selectedSnapshot.id ? null : { snapshotId: selectedSnapshot.id, label: selectedSnapshot.label },
    )
  }

  function toggleTracking() {
    if (!activeDoc) return
    const res = setDocumentTracking(latestWorkspace.current, activeDoc.id, !tracking)
    if (!res.ok) {
      notifyRef.current(res.error || 'Could not change the tracking setting.', 'error')
      return
    }
    commitWorkspace(res.workspace)
    notifyRef.current(
      tracking
        ? 'Writing log off. Existing entries stay until you delete them.'
        : 'Writing log on for this document. It stays on this PC.',
    )
  }

  function deleteWritingLog() {
    if (!activeDoc || prov.events === 0) return
    if (!window.confirm(`Delete the writing log for “${activeDoc.title || DEFAULT_DOCUMENT_TITLE}”? This cannot be undone.`)) return
    const res = clearProvenance(latestWorkspace.current, activeDoc.id)
    commitWorkspace(res.workspace)
    setUndo(null)
    notifyRef.current('Writing log deleted.')
  }

  function exportWritingLog() {
    if (!activeDoc) return
    downloadTextFile(
      `pencraft-writing-log-${slugifyTitle(activeDoc.title)}.json`,
      exportProvenanceJson(activeDoc),
      'application/json;charset=utf-8',
    )
    notifyRef.current('Writing log downloaded.')
  }

  const def = WRITING_ACTION_MAP.get(action) ?? WRITING_ACTIONS[0]
  const analysis: WritingAnalysis | null = result?.offline.analysis ?? null
  // Results apply only to the exact text that was checked. Any edit clears them
  // until the next check finishes, so a fix can never target stale offsets.
  const issues = result && checkedText === text ? result.issues : []
  const charCount = text.length
  const aiReady =
    state.settings.engineMode !== 'offline' &&
    (state.settings.engineMode === 'light'
      ? state.light.available
      : state.settings.engineMode === 'account'
        ? Boolean(state.account)
        : state.customConfigured)
  const aiName =
    state.settings.engineMode === 'light'
      ? state.light.available
        ? 'Light AI'
        : 'Light AI (not downloaded)'
      : state.settings.engineMode === 'account'
        ? state.account?.provider === 'anthropic'
          ? 'Claude'
          : state.account?.provider === 'openai'
            ? 'ChatGPT'
            : 'Copilot'
        : state.settings.engineMode === 'offline'
          ? 'AI off'
          : state.customModel?.model || 'AI'

  useEffect(() => {
    try {
      localStorage.setItem(CONTEXT_KEY, context)
    } catch {
      // ignore
    }
  }, [context])

  const runCheck = useCallback(async (inputText: string) => {
    const seq = ++checkSeq.current
    if (!inputText.trim()) {
      setResult(null)
      setCheckedText('')
      setChecking(false)
      setCheckError('')
      return
    }
    setChecking(true)
    setCheckError('')
    try {
      const res = await window.pencraft.checkText({ text: inputText.slice(0, CHECK_CHAR_LIMIT), allowAi: false })
      if (seq !== checkSeq.current) return
      setResult(res)
      setCheckedText(inputText)
    } catch (error) {
      if (seq === checkSeq.current) setCheckError(error instanceof Error ? error.message : 'The check did not finish.')
    } finally {
      if (seq === checkSeq.current) setChecking(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void runCheck(text), 520)
    return () => window.clearTimeout(timer)
  }, [text, runCheck])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: 'nearest' })
  }, [chat, chatBusy])

  function onEditorChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const next = event.target.value
    if (next.length > MAX_DOCUMENT_CHARS && next.length >= text.length) {
      return notify('The editor limit is 100,000 characters. Paste a smaller section.', 'error')
    }
    setUndo(null)
    const delta = next.length - text.length
    let record: EditorChangeOptions['record']
    if (tracking && delta > 0) {
      const inputType = event.nativeEvent instanceof InputEvent ? event.nativeEvent.inputType : ''
      if (inputType === 'insertFromPaste' || inputType === 'insertFromDrop' || (inputType === '' && delta > 12) || delta > 40) {
        record = { kind: 'pasted', chars: delta }
      } else {
        record = { kind: 'typed', chars: delta }
      }
    }
    applyEditorChange(next, record ? { record } : {})
  }

  function applyOne(issue: Issue) {
    if (issues.length === 0) return
    const index = issues.findIndex((item) => item.id === issue.id)
    if (index < 0) return
    const outcome = applyChecked(text, issues, new Set([String(index)]))
    if (outcome.applied.length === 0) return
    rememberDraft()
    if (!applyEditorChange(outcome.text, { fixes: [{ count: outcome.applied.length, category: issue.category }] })) return
    setApplied((value) => value + outcome.applied.length)
    void window.pencraft.writing.recordFixes(outcome.applied.length, issue.category)
  }

  function applyAll() {
    if (issues.length === 0) return
    const outcome = applyChecked(text, issues)
    if (outcome.applied.length === 0) return
    const counts = fixCounts(outcome.applied)
    let total = 0
    const fixes: Array<{ count: number; category?: string }> = []
    for (const [category, count] of counts) {
      total += count
      fixes.push({ count, category })
      void window.pencraft.writing.recordFixes(count, category)
    }
    rememberDraft()
    if (!applyEditorChange(outcome.text, { fixes })) return
    setApplied((value) => value + total)
    notifyRef.current(`Applied ${total} fix${total === 1 ? '' : 'es'}.`)
  }

  function chooseAction(next: WritingActionKey) {
    setAction(next)
    const nextDef = WRITING_ACTION_MAP.get(next)
    if (nextDef) setGroup(nextDef.group)
    setAiError('')
  }

  async function runTool() {
    if (aiBusy) return
    const trimmedInstruction = instruction.trim()
    if (def.needsInstruction && !trimmedInstruction) {
      const message = action === 'translate' ? 'Add the language you want to translate into.' : 'Add an instruction first.'
      setAiError(message)
      return
    }
    if (def.needsText && !text.trim()) {
      setAiError('Add some text in the editor first.')
      return
    }
    setAiBusy(true)
    setAiError('')
    try {
      const res = await window.pencraft.writing.run({
        action,
        text,
        instruction: trimmedInstruction || undefined,
        context,
      })
      if (!res.ok || typeof res.text !== 'string') {
        setAiError(res.error || 'The AI request did not finish.')
        return
      }
      setOutput({
        source: text,
        action,
        label: def.label,
        text: res.text,
        truncated: res.truncated === true,
        durationMs: res.durationMs ?? 0,
      })
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'The AI request did not finish.')
    } finally {
      setAiBusy(false)
    }
  }

  function replaceWithOutput() {
    if (!output) return
    if (output.source !== text || output.truncated || !output.text.trim() || output.text.length > MAX_DOCUMENT_CHARS) {
      return notify('Cannot safely replace this draft. Copy the result or run the tool again.', 'error')
    }
    rememberDraft()
    const next = output.text
    const changed = applyEditorChange(next, {
      snapshot: { label: 'Before AI replace', reason: 'before-ai' },
      record: { kind: 'ai', chars: Math.max(0, next.length - text.length) },
    })
    if (!changed) return
    setOutput(null)
    notify('Draft replaced.')
  }

  function appendOutput() {
    if (!output) return
    const base = text
    const addition = base ? 2 + output.text.length : output.text.length
    if (base.length + addition > MAX_DOCUMENT_CHARS) return notify('This result will not fit. Copy it instead.', 'error')
    rememberDraft()
    const next = base ? `${base}\n\n${output.text}` : output.text
    const changed = applyEditorChange(next, {
      snapshot: { label: 'Before AI append', reason: 'before-ai' },
      record: { kind: 'ai', chars: addition },
    })
    if (!changed) return
    setOutput(null)
    notify('Added to the editor.')
  }

  async function copyText(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      notify(`${label} copied.`)
    } catch {
      notify('Could not copy to the clipboard.', 'error')
    }
  }

  async function runOriginality() {
    if (origBusy) return
    if (text.trim().length < 30) {
      setOrigError('Add at least a few words in the editor first.')
      return
    }
    if (references.trim().length < 30) {
      setOrigError('Paste reference text to compare with.')
      return
    }
    setOrigBusy(true)
    setOrigError('')
    try {
      const res = await window.pencraft.writing.originality(text, references)
      setOriginality(res)
    } catch (error) {
      setOrigError(error instanceof Error ? error.message : 'The comparison did not finish.')
    } finally {
      setOrigBusy(false)
    }
  }

  async function sendChat(preset?: string) {
    if (chatBusy) return
    const content = (preset ?? chatInput).trim()
    if (!content) return
    const userMessage: ChatMessage = { id: makeWritingId('m'), role: 'user', content }
    const nextHistory = [...chat, userMessage]
    setChat(nextHistory)
    setChatInput('')
    setChatBusy(true)
    setChatError('')
    try {
      const res = await window.pencraft.writing.chat({
        messages: nextHistory.slice(-12).map((message) => ({ role: message.role, content: message.content })),
        text: text.slice(0, CHECK_CHAR_LIMIT),
        context,
      })
      if (!res.ok || typeof res.reply !== 'string') {
        setChatError(res.error || 'The AI did not answer.')
        return
      }
      setChat([...nextHistory, { id: makeWritingId('m'), role: 'assistant', content: res.reply }])
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'The AI did not answer.')
    } finally {
      setChatBusy(false)
    }
  }

  const groupedActions = useMemo(() => WRITING_ACTIONS.filter((item) => item.group === group), [group])
  const clean = Boolean(result && issues.length === 0 && !checking)
  const hasEditorText = Boolean(text.trim())

  return (
    <div className="stack write-tab">
      <section className="card card-pad ws-panel" aria-labelledby="ws-library-title">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <BookOpen aria-hidden />
            </span>
            <div>
              <h3 id="ws-library-title">Documents</h3>
              <p>Saved on this PC only. Switch, back up or restore your local drafts.</p>
            </div>
          </div>
          <div className="ws-toolbar">
            <button type="button" className="btn btn-ghost btn-sm" onClick={backupAll}>
              <Download /> Backup all
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => backupInputRef.current?.click()}>
              <Upload /> Restore backup
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={newDocument}>
              <Plus /> New document
            </button>
            <input
              ref={backupInputRef}
              className="ws-file"
              type="file"
              accept=".json,application/json"
              aria-label="Restore workspace backup file"
              tabIndex={-1}
              onChange={(event) => void restoreBackupFromFile(event)}
            />
          </div>
        </div>
        {libraryNotice && (
          <div className="notice info ws-notice" role="status">
            <span>{libraryNotice}</span>
            <button type="button" className="mini-link" onClick={() => setLibraryNotice('')}>
              Dismiss
            </button>
          </div>
        )}
        {storageError && (
          <p className="ws-alert" role="alert">
            {storageError}
          </p>
        )}
        <div className="ws-grid">
          <div className="ws-col">
            <div className="ws-search">
              <Search aria-hidden />
              <input
                className="input"
                value={docSearch}
                onChange={(event) => setDocSearch(event.target.value)}
                placeholder="Search documents"
                aria-label="Search documents"
              />
            </div>
            <ul className="ws-list" aria-label="Document list">
              {visibleDocs.length === 0 ? (
                <li className="ws-empty">No documents match “{docSearch}”.</li>
              ) : (
                visibleDocs.map((doc) => (
                  <li key={doc.id}>
                    <button
                      type="button"
                      className={`ws-item${doc.id === activeId ? ' on' : ''}`}
                      onClick={() => openDoc(doc.id)}
                      aria-current={doc.id === activeId ? 'true' : undefined}
                    >
                      <span className="ws-item-title">{doc.title || DEFAULT_DOCUMENT_TITLE}</span>
                      <span className="ws-item-meta">
                        {countWords(doc.content).toLocaleString()} words
                        {doc.tags.length > 0 ? ` · ${doc.tags.map((tag) => `#${tag}`).join(' ')}` : ''} · {formatWhen(doc.updatedAt)}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
            <p className="ws-count">
              {workspace.docs.length} document{workspace.docs.length === 1 ? '' : 's'} · Saved in this window only
            </p>
          </div>
          <div className="ws-col">
            {activeDoc ? (
              <>
                <div className="ws-fields">
                  <label className="ws-field">
                    <span>Title</span>
                    <input
                      ref={titleRef}
                      className="input"
                      value={titleText}
                      maxLength={MAX_TITLE_LENGTH}
                      placeholder={DEFAULT_DOCUMENT_TITLE}
                      onChange={(event) => setTitleText(event.target.value)}
                      onBlur={commitTitle}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          commitTitle()
                          event.currentTarget.blur()
                        }
                      }}
                    />
                  </label>
                  <label className="ws-field">
                    <span>Tags (comma separated)</span>
                    <input
                      className="input"
                      value={tagText}
                      placeholder="client, report"
                      onChange={(event) => setTagText(event.target.value)}
                      onBlur={commitTags}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          commitTags()
                          event.currentTarget.blur()
                        }
                      }}
                    />
                  </label>
                </div>
                <div className="ws-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={duplicateActive}>
                    <Copy /> Duplicate
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={deleteActive}>
                    <Trash2 /> Delete
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => exportActive('md')}>
                    <Download /> Export .md
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => exportActive('txt')}>
                    <Download /> Export .txt
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => importInputRef.current?.click()}>
                    <Upload /> Import .md or .txt
                  </button>
                  <input
                    ref={importInputRef}
                    className="ws-file"
                    type="file"
                    accept=".md,.markdown,.txt,text/plain,text/markdown"
                    aria-label="Import a plain text or Markdown file"
                    tabIndex={-1}
                    onChange={(event) => void importDocumentFromFile(event)}
                  />
                </div>
                <div className="ws-snapshots">
                  <div className="ws-snap-head">
                    <strong>Versions</strong>
                    <span className="faint">Up to 20 snapshots per document</span>
                  </div>
                  <div className="ws-snap-row">
                    <input
                      className="input"
                      value={snapLabel}
                      maxLength={MAX_SNAPSHOT_LABEL}
                      placeholder="Snapshot label (optional)"
                      aria-label="Snapshot label"
                      onChange={(event) => setSnapLabel(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          saveSnapshotNow()
                        }
                      }}
                    />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={saveSnapshotNow}>
                      <History /> Save snapshot
                    </button>
                  </div>
                  {snapshotsNewest.length > 0 ? (
                    <div className="ws-snap-row">
                      <select
                        className="input ws-select"
                        value={selectedSnapshot?.id ?? ''}
                        aria-label="Choose a snapshot"
                        onChange={(event) => setSelectedSnapshotId(event.target.value)}
                      >
                        {snapshotsNewest.map((snapshot) => (
                          <option key={snapshot.id} value={snapshot.id}>
                            {snapshot.label} · {formatWhen(snapshot.at)}
                          </option>
                        ))}
                      </select>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={restoreSelectedSnapshot}>
                        <RotateCw /> Restore
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={toggleCompare}
                        aria-pressed={Boolean(compareTarget && selectedSnapshot && compareTarget.snapshotId === selectedSnapshot.id)}
                      >
                        <BookOpen /> {compareTarget && selectedSnapshot && compareTarget.snapshotId === selectedSnapshot.id ? 'Hide compare' : 'Compare'}
                      </button>
                    </div>
                  ) : (
                    <p className="faint ws-hint">No snapshots yet. Save one before a big rewrite or AI change.</p>
                  )}
                  {compareResult && (
                    <div className="ws-compare" aria-live="polite">
                      <div className="ws-compare-head">
                        <strong>Changes since “{compareResult.label}”</strong>
                        <span className="faint">
                          {compareResult.identical
                            ? 'No text changes.'
                            : `${compareResult.added} line${compareResult.added === 1 ? '' : 's'} added, ${compareResult.removed} removed`}
                        </span>
                      </div>
                      {!compareResult.identical && (
                        <ul className="ws-diff" aria-label="Line changes since the snapshot">
                          {compareResult.lines.map((line, index) => (
                            <li key={`${index}-${line.kind}`} className={`ws-diff-line ${line.kind}`}>
                              <span aria-hidden>{line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ' '}</span>
                              <code>{line.text || ' '}</code>
                            </li>
                          ))}
                        </ul>
                      )}
                      {compareResult.truncated && (
                        <p className="faint ws-hint">Showing the first {compareResult.lines.length} lines of the comparison.</p>
                      )}
                    </div>
                  )}
                </div>
                <p className="ws-hint">
                  Plain text only. Export and import use .md or .txt with no formatting, images or tables. Rich text, DOCX and cloud sync are not built.
                </p>
              </>
            ) : (
              <p className="muted">Create a document to start writing.</p>
            )}
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <div className="card-head">
          <div className="card-head-title">
            <span className="ic">
              <BookOpen aria-hidden />
            </span>
            <div>
              <h3>Editor</h3>
              <p>Each document stays in this window. Built-in checks cover the first {CHECK_CHAR_LIMIT.toLocaleString()} characters of a draft.</p>
            </div>
          </div>
          <div className="write-head-tools">
            <span className="seg" role="group" aria-label="Voice context">
              <button type="button" className={context === 'document' ? 'on' : ''} onClick={() => setContext('document')}>
                Documents
              </button>
              <button type="button" className={context === 'message' ? 'on' : ''} onClick={() => setContext('message')}>
                Messages
              </button>
            </span>
            {analysis && <ToneChip tone={analysis.tone} />}
            <span className={`pill${aiReady ? ' accent' : ''}`}>
              <span className={`dot ${aiReady ? 'green' : 'grey'}`} /> {aiName}
            </span>
          </div>
        </div>

        <textarea
          className="write-input"
          value={text}
          onChange={onEditorChange}
          placeholder="Start writing, or paste text here…"
          spellCheck={false}
          aria-label="Writing editor"
        />

        {overDraftLimit && (
          <div className="test-line warn" role="status">
            <AlertTriangle aria-hidden />
            <span>
              This document is over the {MAX_DOCUMENT_CHARS.toLocaleString()} character limit. Shorten it before adding new text.
            </span>
          </div>
        )}
        {checkLimitReached && !overDraftLimit && (
          <div className="test-line info" role="status">
            <AlertTriangle aria-hidden />
            <span>
              Built-in checks cover the first {CHECK_CHAR_LIMIT.toLocaleString()} characters of this {charCount.toLocaleString()} character draft. Later text is kept but not checked here.
            </span>
          </div>
        )}
        <div className="write-foot">
          {undo && <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
            if (!activeDoc) return
            const res = restoreDocumentDraft(latestWorkspace.current, activeDoc.id, undo.text, undo.ledger, Date.now())
            if (!res.ok) {
              notifyRef.current(res.error || 'Could not undo.', 'error')
              return
            }
            commitWorkspace(res.workspace, { legacyText: undo.text })
            setApplied(undo.applied)
            setUndo(null)
          }}>Undo</button>}
          <span className="tag">{countWords(text).toLocaleString()} words</span>
          <span className="tag">{charCount.toLocaleString()} / {MAX_DOCUMENT_CHARS.toLocaleString()} chars</span>
          {checking ? (
            <span className="tag">
              <Loader2 className="spin" style={{ width: 12, height: 12 }} /> Checking…
            </span>
          ) : result && analysis ? (
            <span className="tag">
              <Languages aria-hidden style={{ width: 12, height: 12 }} /> {result.offline.language.name}
            </span>
          ) : null}
          {applied > 0 && <span className="tag">{applied} fixed</span>}
          <span className="spacer" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyText(text, 'Draft')} disabled={!text}>
            <Copy /> Copy
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (!text) return
              rememberDraft()
              if (!applyEditorChange('', { snapshot: { label: 'Before clear', reason: 'before-clear' }, clearLedger: true })) return
              setOutput(null)
              setApplied(0)
            }}
            disabled={!text}
          >
            <Trash2 /> Clear
          </button>
        </div>
        {checkError && (
          <div className="test-line warn">
            <AlertTriangle aria-hidden />
            <span>{checkError}</span>
          </div>
        )}
      </section>

      {result && hasEditorText && (
        <section className="card card-pad">
          <div className="card-head">
            <div className="card-head-title">
              <span className="ic">
                <CheckCircle2 aria-hidden />
              </span>
              <div>
                <h3>{clean ? 'No fixes needed' : `${issues.length} suggestion${issues.length === 1 ? '' : 's'}`}</h3>
                <p>Built-in checks for your goal and style guide. Nothing leaves this PC.</p>
              </div>
            </div>
            {issues.length > 0 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={applyAll}>
                <Check /> Apply all
              </button>
            )}
          </div>
          {issues.length > 0 && (
            <div className="test-issues">
              {issues.map((issue) => (
                <div key={issue.id} className="dash-issue">
                  <div className="dash-issue-main">
                    <div className="dash-issue-top">
                      <span className={`cat-chip ${issue.category.toLowerCase()}`}>{issue.category}</span>
                      <span className="src-chip">Built-in</span>
                    </div>
                    <div className="dash-change">
                      <span className="old">{issue.original}</span>
                      <ArrowRight className="arrow" aria-hidden />
                      {issue.replacement ? <span className="new">{issue.replacement}</span> : <span className="new empty">remove</span>}
                    </div>
                    <div className="dash-note">{issue.note}</div>
                  </div>
                  <button type="button" className="issue-apply" onClick={() => applyOne(issue)} title="Apply this fix">
                    <Check aria-hidden /> Apply
                  </button>
                </div>
              ))}
            </div>
          )}
          {clean && (
            <p className="muted" style={{ fontSize: 13 }}>
              The editor looks clean for spelling, grammar, clarity and your style guide.
            </p>
          )}
        </section>
      )}

      <div className="write-grid">
        <div className="stack">
          <section className="card card-pad">
            <div className="card-head">
              <div className="card-head-title">
                <span className="ic">
                  <Sparkles aria-hidden />
                </span>
                <div>
                  <h3>Writing tools</h3>
                  <p>Rewrite, draft, summarize, translate, react and grade with your AI engine.</p>
                </div>
              </div>
            </div>

            {!aiReady && (
              <div className="notice info" style={{ marginBottom: 12 }}>
                <AlertTriangle aria-hidden />
                <span>
                  AI is off. Turn on Light AI or connect a model to use these tools.{' '}
                  <button type="button" className="link-btn" onClick={() => onNavigate('ai')}>
                    Open AI settings
                  </button>
                </span>
              </div>
            )}

            <div className="tool-tabs" role="tablist" aria-label="Tool groups">
              {WRITING_GROUPS.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={group === name}
                  className={`tool-tab${group === name ? ' on' : ''}`}
                  onClick={() => setGroup(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="tool-chips">
              {groupedActions.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`tool-chip${action === item.key ? ' on' : ''}`}
                  title={item.hint}
                  onClick={() => chooseAction(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <p className="tool-hint">{def.hint}</p>

            {(def.instructionLabel || def.needsInstruction || action === 'custom' || action === 'react' || action === 'grade') && (
              <label className="field-label" style={{ display: 'block', marginTop: 10 }}>
                {def.instructionLabel ?? 'Extra instruction (optional)'}
                <input
                  className="input"
                  style={{ marginTop: 5 }}
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value.slice(0, 600))}
                  placeholder={def.instructionPlaceholder ?? 'Optional direction for the AI'}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void runTool()
                  }}
                />
              </label>
            )}

            {usingCloud && (
              <div className="test-line" style={{ marginTop: 10 }} role="status">
                <Sparkles aria-hidden />
                <span>
                  Pencraft Cloud AI uses credits.{' '}
                  {cloudCredits !== null ? <strong>{cloudCredits} credits left.</strong> : 'Balance unavailable.'}
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('ai')}>
                  Buy credits
                </button>
              </div>
            )}
            <div className="ai-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-primary" onClick={() => void runTool()} disabled={aiBusy}>
                {aiBusy ? <Loader2 className="spin" /> : <Sparkles />}
                {aiBusy ? 'Working…' : `${def.label}`}
              </button>
              <span className="faint" style={{ fontSize: 12, alignSelf: 'center' }}>
                {context === 'document' ? 'Uses your Documents voice profile.' : 'Uses your Messages voice profile.'}
              </span>
            </div>

            {aiError && (
              <div className="test-line warn" style={{ marginTop: 10 }}>
                <AlertTriangle aria-hidden />
                <span>{aiError}</span>
                {/insufficient|credits/i.test(aiError) && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('ai')}>
                    Buy credits
                  </button>
                )}
              </div>
            )}

            {output && (
              <div className="output-card">
                <div className="output-head">
                  <strong>{output.label} result</strong>
                  <span className="faint" style={{ fontSize: 12 }}>
                    {output.durationMs > 0 ? `${(output.durationMs / 1000).toFixed(1)}s` : ''}
                  </span>
                  <span className="spacer" />
                  <button type="button" className="icon-btn" aria-label="Close result" onClick={() => setOutput(null)}>
                    <X aria-hidden />
                  </button>
                </div>
                {output.truncated && (
                  <div className="test-line info">
                    <AlertTriangle aria-hidden />
                    <span>Only the first part of the editor text was used. Light AI has a smaller input limit than connected models.</span>
                  </div>
                )}
                <div className="output-text">{output.text}</div>
                <div className="ai-actions" style={{ marginTop: 10 }}>
                  {(output.action === 'continue' ? [{ key: 'append' as const, label: 'Append to editor' }] : [
                    { key: 'replace' as const, label: 'Replace editor' },
                    { key: 'append' as const, label: 'Append to editor' },
                  ]).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => (item.key === 'replace' ? replaceWithOutput() : appendOutput())}
                    >
                      {item.label}
                    </button>
                  ))}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyText(output.text, 'Result')}>
                    <Copy /> Copy
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void runTool()} disabled={aiBusy}>
                    <RotateCw /> Try again
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="card card-pad">
            <div className="card-head">
              <div className="card-head-title">
                <span className="ic">
                  <BookOpen aria-hidden />
                </span>
                <div>
                  <h3>Originality check</h3>
                  <p>Compare the draft with reference text you paste here. Local only: no web search.</p>
                </div>
              </div>
              {originality && <span className="pill">{originality.coverage}% shared</span>}
            </div>
            <textarea
              className="write-refs"
              value={references}
              onChange={(event) => setReferences(event.target.value)}
              placeholder="Paste source text, an earlier draft or another document to compare against…"
              spellCheck={false}
              aria-label="Reference text for originality"
            />
            <div className="ai-actions" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void runOriginality()} disabled={origBusy}>
                {origBusy ? <Loader2 className="spin" /> : <CheckCircle2 />}
                {origBusy ? 'Comparing…' : 'Compare'}
              </button>
              {originality && (
                <span className="faint" style={{ fontSize: 12, alignSelf: 'center' }}>
                  {originality.matches.length} matching passage{originality.matches.length === 1 ? '' : 's'} · 5+ word runs
                </span>
              )}
            </div>
            {origError && (
              <div className="test-line warn" style={{ marginTop: 10 }}>
                <AlertTriangle aria-hidden />
                <span>{origError}</span>
              </div>
            )}
            {originality && (
              <div className="originality-result">
                <p className="faint" style={{ fontSize: 12 }}>{originality.note}</p>
                {originality.matches.length === 0 ? (
                  <p style={{ fontSize: 13 }}>No runs of five or more matching words found.</p>
                ) : (
                  <ul className="match-list">
                    {originality.matches.map((match, index) => (
                      <li key={index}>
                        <blockquote>{match.text}</blockquote>
                        <span className="faint" style={{ fontSize: 12 }}>{match.words} words</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        </div>

        <div className="stack">
          {analysis && hasEditorText && (
            <section className="card card-pad">
              <div className="card-head">
                <div className="card-head-title">
                  <span className="ic">
                    <Sparkles aria-hidden />
                  </span>
                  <div>
                    <h3>Writing insights</h3>
                    <p>Counts, readability, tone and style advice for your goal.</p>
                  </div>
                </div>
                {analysis.tone.confidence > 0 && <ToneChip tone={analysis.tone} />}
              </div>
              <AnalysisPanel analysis={analysis} />
            </section>
          )}

          {analysis && hasEditorText && (
            <details className="card fold">
              <summary>AI-style estimate</summary>
              <div className="fold-body">
                <div className="fold-section">
                  <AiStylePanel analysis={analysis} />
                </div>
              </div>
            </details>
          )}

          <section className="card card-pad">
            <div className="card-head">
              <div className="card-head-title">
                <span className="ic">
                  <Sparkles aria-hidden />
                </span>
                <div>
                  <h3>Chat about this text</h3>
                  <p>The assistant sees the editor text as context. Each chat starts fresh.</p>
                </div>
              </div>
              {chat.length > 0 && (
                <button type="button" className="mini-link" onClick={() => setChat([])} disabled={chatBusy}>
                  Clear chat
                </button>
              )}
            </div>

            {chat.length === 0 && !chatBusy && (
              <div className="chat-suggestions">
                {['What is unclear in this draft?', 'Make this shorter without losing key points', 'Give me 3 stronger openings'].map((preset) => (
                  <button key={preset} type="button" className="tool-chip" onClick={() => void sendChat(preset)}>
                    {preset}
                  </button>
                ))}
              </div>
            )}

            {chat.length > 0 && (
              <div className="chat-list" aria-live="polite">
                {chat.map((message) => (
                  <div key={message.id} className={`chat-bubble ${message.role}`}>
                    <div className="chat-content">{message.content}</div>
                    {message.role === 'assistant' && (
                      <div className="chat-actions">
                        <button
                          type="button"
                          className="mini-link"
                          onClick={() => {
                            const base = text
                            if (base.length + (base ? 2 : 0) + message.content.length > MAX_DOCUMENT_CHARS) {
                              return notify('This reply will not fit. Copy it instead.', 'error')
                            }
                            rememberDraft()
                            const next = base ? `${base}\n\n${message.content}` : message.content
                            applyEditorChange(next, {
                              snapshot: { label: 'Before AI reply', reason: 'before-ai' },
                              record: { kind: 'ai', chars: base ? 2 + message.content.length : message.content.length },
                            })
                          }}
                        >
                          Append to editor
                        </button>
                        <button type="button" className="mini-link" onClick={() => void copyText(message.content, 'Reply')}>
                          <Copy /> Copy
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {chatBusy && (
                  <div className="chat-bubble assistant">
                    <Loader2 className="spin" style={{ width: 14, height: 14, color: 'var(--accent)' }} />
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            )}

            {chatError && (
              <div className="test-line warn" style={{ marginTop: 10 }}>
                <AlertTriangle aria-hidden />
                <span>{chatError}</span>
              </div>
            )}

            <div className="chat-compose">
              <textarea
                className="chat-input"
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void sendChat()
                  }
                }}
                placeholder="Ask about your text or request a change…"
                rows={2}
                aria-label="Chat message"
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void sendChat()} disabled={chatBusy || !chatInput.trim()}>
                {chatBusy ? <Loader2 className="spin" /> : <Sparkles />}
                {chatBusy ? '…' : 'Send'}
              </button>
            </div>
          </section>

          <section className="card card-pad">
            <div className="card-head">
              <div className="card-head-title">
                <span className="ic">
                  <CheckCircle2 aria-hidden />
                </span>
                <div>
                  <h3>Writing log (local, opt-in)</h3>
                  <p>Tracks text added to this document as typed, pasted or AI-assisted, plus fixes you apply. Stored with the document on this PC only.</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={tracking}
                aria-label="Track writing activity for this document"
                className={`switch${tracking ? ' on' : ''}`}
                onClick={toggleTracking}
              />
            </div>
            {tracking || prov.events > 0 ? (
              <>
                <div className="authorship-bar" aria-hidden>
                  <span className="author-human" style={{ width: `${authorShare(authorship.human)}%` }} />
                  <span className="author-pasted" style={{ width: `${authorShare(authorship.pasted)}%` }} />
                  <span className="author-ai" style={{ width: `${authorShare(authorship.ai)}%` }} />
                </div>
                <ul className="authorship-legend">
                  <li>
                    <span className="author-key human" aria-hidden /> Typed by me: {authorship.human.toLocaleString()} chars ({authorShare(authorship.human)}%)
                  </li>
                  <li>
                    <span className="author-key pasted" aria-hidden /> Pasted: {authorship.pasted.toLocaleString()} chars ({authorShare(authorship.pasted)}%)
                  </li>
                  <li>
                    <span className="author-key ai" aria-hidden /> Inserted with AI: {authorship.ai.toLocaleString()} chars ({authorShare(authorship.ai)}%)
                  </li>
                  <li>
                    <span className="author-key fixed" aria-hidden /> Fixes applied while tracking: {prov.fixes.toLocaleString()} (counted separately)
                  </li>
                </ul>
                <p className="faint" style={{ fontSize: 11.5 }}>
                  Counts start when you turn tracking on for this document. Deletions and applied fixes are not attributed to the typed, pasted or AI shares. This is a local estimate, not proof of who wrote the text. Nothing is shared unless you export it.
                </p>
                <div className="ai-actions" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={prov.events === 0}
                    onClick={() => activeDoc && void copyText(provenanceReport(activeDoc), 'Writing log')}
                  >
                    <Copy /> Copy report
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={prov.events === 0} onClick={exportWritingLog}>
                    <Download /> Export JSON
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={prov.events === 0} onClick={deleteWritingLog}>
                    <Trash2 /> Delete log
                  </button>
                </div>
              </>
            ) : (
              <p className="muted" style={{ fontSize: 13 }}>
                Turn on the writing log to see a local estimate of what you typed, pasted and inserted with AI in this document. It stays in this window. Off by default.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
