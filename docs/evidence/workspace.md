# P4 — Local writing workspace (candidate 2.2.0)

Status: **delivered and checked on Linux** for a local-first plain-text document library, snapshots, backup/restore and an opt-in local writing log. Rich text, DOCX round-trip, collaboration and cloud sync are **not built**. The Write tab UI was exercised in Chromium against a mocked `window.pencraft` bridge; a real Electron window was **not** opened on this machine.

## What is delivered

- **Multiple local documents** in the Write tab (`desktop/src/renderer/WriteTab.tsx`): create, switch, rename, edit tags, duplicate, delete, search (title, tags and body), live word counts, timestamps. Stored in this window's `localStorage` under `pencraft.write.workspace.v1`; nothing is uploaded.
- **Migration without data loss** (`desktop/src/renderer/lib/workspace.ts`): when no workspace exists, the earlier single draft (`pencraft.write.draft.v1`) becomes the first document, titled "My draft" with the tag `migrated`. The old draft key is **kept untouched** as a rollback copy and is mirrored with the active document's text on save for recovery. If the workspace JSON is unreadable or partially invalid, the raw text is saved under `pencraft.write.workspace.v1.broken` before a fresh library opens.
- **Snapshots and compare**: up to 20 snapshots per document (manual label or automatic label); restore auto-saves the current text as a snapshot first; compare shows added/removed lines and a character delta from a snapshot to the current text (line diff with a 400-line display cap). Clear and AI replace/append/reply take a snapshot before applying.
- **Export and import**: a document exports exactly its text as `.md` or `.txt` (no added heading, no formatting), imports `.md`/`.txt` as a new document (a Markdown `# ` heading becomes the title, body kept byte-for-byte), and the whole workspace exports/imports as a validated JSON backup (`format: pencraft-workspace-backup`, version 1). Unsupported files, empty files, over-limit files and damaged backups are rejected with a message instead of dropping data. The UI states that only plain text is supported.
- **Writing log (authorship), local and opt-in per document**: off by default. When enabled, text added to that document is recorded as `typed`, `pasted` or `ai` characters, and applied fixes are recorded as a separate `fix` count; counts are stored with the document, capped at 500 events, never include document text, and stay isolated per document. The UI offers Copy report, Export JSON and Delete log. Reports say plainly that this is a local estimate, not proof of who wrote the text.
- **Visible limits**: the editor footer shows `chars / 100,000`; drafts over 20,000 characters show a notice that built-in checks cover only the first 20,000 characters (the previous silent slice is now disclosed); loaded documents over 100,000 characters show a warning and can still be shortened.
- **Undo** restores the previous text, applied-fix count and writing-log entries together. Moving to another document resets per-document view state (chat, AI output, originality result, compare and selected snapshot) so nothing leaks between documents.
- **Save handling**: text edits update the window state at once and persist with a 250 ms debounce; document switches, snapshots, imports and backups persist immediately; pending changes flush on unmount and `beforeunload`. If storage is blocked or full, an alert banner asks the user to copy important text instead of failing silently.

## Storage schema (version 1)

`pencraft.write.workspace.v1`:

```
{
  version: 1,
  activeId: string | null,
  migratedLegacy?: true,
  migrationNote?: string,
  docs: [{
    id, title, tags: string[], content,
    createdAt, updatedAt,
    snapshots: [{ id, at, label, content, reason: 'manual'|'restore'|'before-ai'|'before-clear'|'import' }],
    ledger: [{ id, at, kind: 'typed'|'pasted'|'ai'|'fix', chars, detail? }],
    tracking: boolean
  }]
}
```

Keys: workspace `pencraft.write.workspace.v1`; rollback draft `pencraft.write.draft.v1`; corrupt backup `pencraft.write.workspace.v1.broken`; voice context `pencraft.write.context.v1`.

Caps: 200 documents, 100,000 characters per edit (an already-loaded document can shrink from above the limit), 20 snapshots per document, 500 log events per document, 120-character title, 12 tags of 24 characters, 80-character snapshot label, 1,000,000-character stored-content sanity bound.

## What is NOT built or not proven

- **Rich-text editor, DOCX/HTML round-trip, images, tables** — not built. The editor is plain text; Markdown/plain exports carry no formatting. A warning says so at the export/import area.
- **Long-document chunked checking** — not built. Built-in checks still cover the first 20,000 characters; the limit is now visible instead of silent. AI tools and chat keep their existing input limits (8,000 / 6,000 characters; 1,800 / 1,500 for Light AI).
- **Cloud sync, multi-device sync, collaboration, trash/restore after delete, automatic version history** — not built. Delete is permanent after a confirmation prompt; snapshots are manual or taken before restore/clear/AI edits. Storage stays in the app window's local storage.
- **Real Electron app window, real file save dialogs, high-DPI, screen readers, keyboard-only pass, 320/390 px layouts** — not exercised. The UI was built and typechecked, unit-checked, and driven in headless Chromium with a mocked bridge; download/upload paths were exercised through browser download and file-input events.
- **Local storage quota**: snapshots store full text copies, so many large snapshots can exceed the browser quota. A failed write shows the alert banner and keeps the text in memory; it does not corrupt or drop existing workspace data.

## Checks run

From `desktop/` on Linux (Node 24.22.1):

| Check | Command | Result |
| --- | --- | --- |
| Workspace module checks | `npx esbuild scripts/check-workspace.ts --bundle --platform=node --format=esm --outfile=/tmp/pencraft-workspace-check.mjs && node /tmp/pencraft-workspace-check.mjs` | **133 passed, 0 failed** |
| TypeScript | `npx tsc --noEmit` | **pass** |
| Renderer build | `npm run build` | **pass** (Vite built dashboard and overlay windows) |
| UI flow in Chromium (mock bridge) | temporary Playwright script; screenshot saved below | **pass, 0 page errors** |

The workspace module checks cover: empty load, legacy migration (content exact, legacy key kept, no duplicate on reload), corrupt JSON and partially invalid workspace backups, storage read/write failures, CRUD, search, 100,000-character limit (reject growth; allow shrink from over-limit), duplicates, delete switching active document and deleting the last document, 20-snapshot cap, restore auto-snapshot, compare stats/lines, Markdown/text export, Markdown/text import round-trip and rejections, JSON backup round-trip and damaged-backup rejection, writing-log opt-in, per-document isolation, shares, report text, JSON export without document text, undo restore, clearing, 500-event cap, rollback-draft helper and word count.

Chromium UI flow (headless Chromium 161, mocked `window.pencraft`, viewport 1440×1200; script kept outside the repo):

- legacy draft migrated into "My draft"; migration notice shown; old key still present;
- New document, title committed with Enter, text typed, two mock suggestions shown, **Apply all** changed `Teh … jump …` to `The … jumps …`;
- **Export .txt** downloaded `second-note.txt` with text equal to the editor content;
- **Import .md** created "Imported note" with heading title and byte-exact body;
- **Save snapshot** ("Before edits") listed in the version select; edit + **Compare** showed "1 line added, 1 removed"; **Restore** restored the text and added `Before restore: Before edits`;
- writing log switched on, typing " More" recorded `Typed by me: 5 chars (100%)` for that document only;
- search found one matching document; switching documents loaded each document's own text;
- **Backup all** downloaded `pencraft-workspace-2026-12-24.json` with 3 documents; **Restore backup** restored all 3 documents and the active text;
- no uncaught page errors.

Screenshot: [`docs/evidence/workspace-ui.png`](workspace-ui.png) (Documents panel, editor, snapshot controls; the toast stack is from the last actions in the scripted flow).

## Files

- `desktop/src/renderer/lib/workspace.ts` — storage schema, migration, CRUD, snapshots/diff, provenance, export/import, backup validation.
- `desktop/src/renderer/WriteTab.tsx` — Documents panel, persistence and undo wiring, visible limits, writing-log controls.
- `desktop/src/renderer/workspace.css` — styles for the Documents panel using the app palette.
- `desktop/scripts/check-workspace.ts` — node: check script (133 assertions).
- `docs/evidence/workspace-ui.png` — screenshot from the mock-bridge Chromium run.
