# Grammarly / Superhuman scope matrix for Pencraft (2.2.0 candidate)

This document maps every Scope ID (`SC-01.01` to `SC-18.15`, 190 items) from the
December 2026 Grammarly / Superhuman master scope review to what the Pencraft
2.2.0 candidate source does.

**Baseline reconciled on 2026-12-24** against the merged candidate tree
(`463ddd7`: live `main` `287478c` + release tag `v2.1.3` `7902362`, plus later
candidate work recorded in [`docs/evidence/`](evidence/README.md)). The original
2.0 table is updated in place; changes are listed in “Reconciled 2026-12-24”
below. Labels describe repository source and synthetic checks, **not** installed
app behavior on Windows or macOS. See “Verification limits”.

**Status values**

- **Built** — available in the candidate source and covered by code or checks in this repository.
- **Partial** — a real, working subset exists, with the limits stated in the notes.
- **Not built** — Pencraft does not provide this.
- **N/A** — the item belongs to a product or service Pencraft does not run (for example the Superhuman Go product or legacy Office add-ins) or is superseded by the local design. Optional Pencraft Cloud now exists in source, so Cloud items are no longer marked N/A just because “Pencraft has no server”.

Pencraft is a local-first desktop app for Windows and macOS with a browser
extension and a static website. Built-in checking needs no account and no
server. Optional Pencraft Cloud (GitHub sign-in, Stripe credit packs, hosted AI
proxy) exists in source, and Pencraft Teams is a separately licensed commercial
module in `ee/` with a desktop stub. Nothing below claims parity with
Grammarly's cloud platform.

## Reconciled 2026-12-24

What changed since the 2.0 matrix:

- **Baseline and versions.** The live `main` line and release `v2.1.3` had
  diverged. The candidate merges them: desktop/extension 2.1.3 source, Cloud
  production merge, credits UX, sentence fix-all, ghost/background-text
  filtering, Windows sidecar fixes, plus `main`'s site work (prerender, WebP,
  web manifest, interactive fix demo, FAQ schema). Target version: 2.2.0.
- **Licensing.** Core is now MIT-licensed (`LICENSE`, `LICENSING.md`); `ee/`
  remains separately licensed for Teams. Older “PolyForm/non-commercial” wording
  no longer applies to the core.
- **Bubble everywhere.** A lime pen bubble appears in supported desktop fields
  and focused web fields (empty or not), with drag and remembered position,
  hover power/off controls, fix count, review card, sentence fix-all hover in
  the extension and an AI writer that previews drafts before Replace/Insert/Copy.
  Ghost/placeholder text is ignored (extension nodes, UIA Name/HelpText, shared
  ghost-text tests).
- **Cloud is source-implemented, not “Planned”.** Worker routes for GitHub
  OAuth (PKCE/state), credit balance, Stripe Checkout (test and live modes),
  signed webhooks, metered chat completion, reservations/settlement and rate
  limiting exist under `cloud/`. The site has a Cloud section; the desktop app
  defaults its origin to `https://pencraft-cloud.habiff.si`. Live deployment,
  OAuth and payment settlement were **not** verified in the candidate
  environment; see [`cloud-test-evidence.md`](evidence/cloud-test-evidence.md).
- **Teams.** `desktop/electron/teams.ts` is still an unavailable stub; `ee/`
  contains the commercial license, roadmap and interfaces. No admin, SSO or
  SCIM exists.
- **Site and downloads.** `main` pinned site downloads to v2.1.0; v2.1.3 has
  Windows and both extension ZIPs but no macOS ZIPs (the last macOS builds are
  on v2.1.0). Version/copy reconciliation for the candidate is recorded in the
  final candidate evidence.
- **Rows changed status in this reconciliation:** `SC-13.07` moved from N/A to
  Partial (optional one-time Cloud credit packs via Stripe). Other rows kept
  their status label where the capability is still partial or missing, with
  notes corrected for 2.1.3/Cloud facts.

## D01 — Classic web editor

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-01.01 | Login, Google/Apple/SAML SSO, recovery | Not built | No account for the core. Optional Pencraft Cloud adds GitHub sign-in for credits and hosted AI only (source; not live-verified). AI tab signs in to GitHub Copilot, Claude or ChatGPT for AI access only. |
| SC-01.02 | Saved document grid, search, new/upload file | Not built | Baseline 2.1.3: the Write tab keeps one local draft in window storage (`pencraft.write.draft.v1`); no document library, upload or version history. Any 2.2.0 candidate workspace work is recorded in [`workspace.md`](evidence/workspace.md). |
| SC-01.03 | Trash with 30-day recovery | Not built | No server documents. |
| SC-01.04 | Left sidebar (documents, trash, account, upgrade, apps, support) | Partial | Sidebar has Home, Write, Languages, AI and Settings plus live status and GitHub link. AI tab holds engine choice, account sign-in and optional Cloud credits. |
| SC-01.05 | Rich-text editor toolbar (Quill/OT) | Not built | The Write tab editor is plain text (subject to candidate workspace work; see [`workspace.md`](evidence/workspace.md)). |
| SC-01.06 | Uploaded .doc/.docx round-trip | Not built | No DOCX upload or round-trip. |
| SC-01.07 | Clipboard export | Partial | Copy draft and AI result as plain text in the Write tab; snippet and assistant results have Copy. No rich HTML copy. |
| SC-01.08 | Document menu, version history | Not built | No version history in the 2.1.3 baseline (candidate workspace snapshots are recorded in [`workspace.md`](evidence/workspace.md), if delivered). |
| SC-01.09 | Undo/redo with large-delete toast | Partial | Native textarea undo for typing. The Write tab adds one Undo button for the last correction, clear, or AI insertion/append; it is cleared by further typing. Applied fixes and AI replacements still bypass the textarea undo stack (the UI warns before an AI replace). |
| SC-01.10 | 100,000-character document cap | Partial | Draft keeps 100,000 characters; edits that exceed the cap now show a warning instead of silently trimming. Checks cover the first 20,000 characters, AI proofreading 3,000, AI tools 8,000; the check window is not stated before checking. |
| SC-01.11 | Five-colour underline taxonomy | Partial | Red spelling, red-orange grammar, blue clarity, purple style/tone (style-guide hits are purple, not grey). Underlines appear in Windows live checking and the extension; macOS uses a badge and fix list. The extension's sentence fix-all hover highlights every fix in the sentence. |
| SC-01.12 | Card actions: accept, dismiss, learn more, turn off type, flag | Partial | Accept, Dismiss, Add to dictionary and a short explanation note; sentence fix-all in the extension; AI drafts are previewed. Category switches in Settings; no deep links, per-rule turn-off or flagging. |
| SC-01.13 | Sequential navigation mode with auto-jump | Not built | Fixes are a list or hover card; no guided next-alert mode. |
| SC-01.14 | Overall score, statistics and PDF report | Partial | Word/character/sentence counts, reading and speaking time, readability, tone, advice, AI-style estimate and 7-day insights. No single overall score or PDF export. |
| SC-01.15 | "Check for AI text & plagiarism" trigger | Partial | Local AI-style estimate and local originality comparison against pasted references. No web search. |
| SC-01.16 | Generative AI prompt box | Built | Write tab chat and 26 tools; the desktop bubble and extension assist card add an AI writer that writes or rewrites the field and previews the draft before Replace, Insert at cursor or Copy. |
| SC-01.17 | View settings (auto-jump, skip quotes, font size, colourblind mode) | Not built | Only the extension's tone indicator toggle and the extension popup controls exist. |
| SC-01.18 | Browser support matrix and warning | Partial | Chromium MV3 and Firefox 121+ builds exist and pack as separate ZIPs. Chromium unpacked-extension results are in [`browser-matrix.md`](evidence/browser-matrix.md) when that file is present. Safari is not built; Firefox was not run in a real browser here. |

## D02 — Grammarly Docs

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-02.01 | Modern canvas with underlines, inline chat, agents panel | Partial | Write tab gives an editor with a suggestion list, chat and a tools panel; the desktop bubble/assist card overlays supported apps. Plain text only (candidate workspace work in [`workspace.md`](evidence/workspace.md)). |
| SC-02.02 | Slash command menu | Not built | Plain textarea. |
| SC-02.03 | Formatting toolbar, lists, tables, nested sections | Not built | No rich text. |
| SC-02.04 | Right-hand agents panel (Proofreader, Paraphraser, Reader Reactions, Citation Finder, AI Grader, Humanizer, AI Detector, Plagiarism, Word Counter, Resume Builder) | Partial | Write tab tools and bubble AI writer cover proofreading, paraphrasing/rewriting, reader reactions, AI grading, humanizing, AI-style estimate, local originality and live word counting. No citation finder or resume builder. One tool runs at a time. |
| SC-02.05 | Contextual AI chat | Built | Chat about the draft; editor text is sent as context; the app resends the last 12 turns (6 for Light AI). Stateless on the provider side per README. |
| SC-02.06 | Authorship mode inside docs | Partial | Opt-in local counters in the Write tab classify characters typed, pasted or inserted with AI. Not segment-level and not in external apps. Candidate phase changes (if any) are recorded in [`workspace.md`](evidence/workspace.md). |
| SC-02.07 | Admin toggle for Docs with agents | Not built | No admin console. |

## D03 — Browser extensions

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-03.01 | Chrome MV3 extension | Built | `extension/manifest.json` (MV3, content script, service worker). Side-loaded ZIP on the v2.1.3 release, not a Chrome Web Store listing. Real Chromium harness results: [`browser-matrix.md`](evidence/browser-matrix.md). |
| SC-03.02 | Edge extension | Built | Same Chromium package; not listed in Edge Add-ons and not separately run in Edge. No Go side panel. |
| SC-03.03 | Firefox extension | Partial | `extension/manifest.firefox.json` (MV3 event-page background) packs as `Pencraft-Extension-Firefox.zip`. Not on AMO and not yet run in real Firefox or here. |
| SC-03.04 | Safari web extension | Not built | No Xcode wrapper. |
| SC-03.05 | Toolbar popup controls | Partial | Popup has bridge status, token, port, connect toggle, **Show tone indicator**, a list of sites turned off (to re-enable), Cloud credits links and a bridge diagnostic line. No per-site toggle for every site, Google Docs toggle, double-click mode or shortcut link. |
| SC-03.06 | Floating widget, counter, tone emoji, lightbulb | Partial | Bubble appears in every focused editable web field (empty or not) with fix count, drag and per-site off; tone chip next to the count; assist card offers AI write/rewrite. No inline selection rewrite bar. |
| SC-03.07 | Selection rewrite bar | Not built | No selection rewrite bar in the extension; the assist card rewrites the whole field. |
| SC-03.08 | Inline suggestion cards | Partial | Accept, Dismiss, Add to dictionary, review panel, sentence fix-all hover summary and AI preview. No learn-more, turn-off-type or flag. Accepted fixes count toward local insights. |
| SC-03.09 | Persistent side panel with chat and connectors | Not built | No side panel, attachments or connectors. |
| SC-03.10 | Double-click dictionary and synonyms | Not built | Dictionary is in Pencraft Settings; no synonyms lookup. |
| SC-03.11 | Snippet insertion shortcut | Partial | Type `\` at the start of a word in a textarea or text input to open a searchable snippet picker (arrow keys, Enter, Esc; Esc puts the backslash back). Symbol-prefixed triggers (`;`, `/`, `#`, `.`, `@`) expand as you type. Snippets reload when the picker opens. No custom hotkey and no contenteditable support. |
| SC-03.12 | Minimum 38-pixel input guardrail | Not built | Any editable field is eligible. |
| SC-03.13 | Three-thread MV3 architecture | Partial | Content script, background service worker (Chromium) or event page (Firefox), popup. No side-panel thread. |
| SC-03.14 | Non-destructive overlay rendering | Built | Closed Shadow DOM host with mirrored rectangles for inputs and Range rects for contenteditable; the host page fields are not modified for rendering. |
| SC-03.15 | Google Docs canvas annotation hook | Not built | No `_docs_annotate_canvas_by_ext` hook. |
| SC-03.16 | Web app compatibility | Partial | Generic content script on all http/https frames (manifest `all_frames: true`); works with standard inputs and contenteditable; Google Docs canvas, Sheets and some editors are not specially handled. Chromium harness evidence in [`browser-matrix.md`](evidence/browser-matrix.md); Firefox untested here. |
| SC-03.17 | Async typing buffer and frame-deduplicated geometry | Partial | Debounce (280 ms; 30 ms after sentence end) and requestAnimationFrame render scheduling; frame-deduplicated bridge replies. No measured INP results. |
| SC-03.18 | Chat file uploads (5 files, 7 MB / 30 MB) | Not built | No file uploads. |
| SC-03.19 | Desktop deduplication handshake | Partial | Desktop hides its own overlay in Chromium browser windows while the extension reports a focused web field; Firefox is not detected as a browser process and there is no Google Docs exception. Chromium checks in [`browser-matrix.md`](evidence/browser-matrix.md). |

## D04 — Desktop apps and Go

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-04.01 | Single tray Apps Manager icon | Not built | Pencraft has its own single tray icon, but no apps manager or multi-app updater. |
| SC-04.02 | Apps Manager launcher window | Not built | Not applicable to one app. |
| SC-04.03 | Tray submenus | Partial | Tray/menu bar has pause, pause current app, check selected text, open Pencraft, updates and quit. |
| SC-04.04 | Classic vs Go mutual exclusion | Not built | No Go product. |
| SC-04.05 | Floating widget and draggable snap anchors | Partial | The lime pen bubble appears in every tracked field (empty or not), can be dragged, remembers its spot per app, and shows hover controls: off in this app, off for an hour, reset position, settings. No draggable blue-dot anchors. |
| SC-04.06 | Inline underlines and cards | Built | Windows UIA underlines, hover card, Accept, Dismiss, Add to dictionary, sentence apply; macOS badge and fix list with Accessibility writes. Bubble and assist card open on click; AI drafts preview before insert. Installed native behavior is not re-tested by this candidate (source + prior release; see [`native-source-review.md`](evidence/native-source-review.md)). |
| SC-04.07 | Lightbulb inline compose and selection bar | Partial | Bubble AI writer writes or rewrites the active field (preview, then Replace text, Insert at cursor or Copy); shortcut overlay runs built-in plus optional AI proofreading on selected text. No prompt-based compose in external apps outside the bubble. |
| SC-04.08 | Tone detector emoji (150–2,000 characters) | Partial | Tone chip appears in the extension pill and review panel when local tone confidence is at least 0.35 and the tone is not neutral. Not shown by the desktop overlay. |
| SC-04.09 | Right-edge tab with AI chat and agents | Not built | No always-on right-edge tab. |
| SC-04.10 | Word 10-page list view | Not built | No Word-specific cursor window. |
| SC-04.11 | Mac desktop plagiarism and AI detector | Not built | No Pages/Word add-in. |
| SC-04.12 | Desktop settings window tabs | Partial | Settings covers live checking, pause, dictionary, languages/dialect, startup, shortcut, updates, privacy, browser-extension bridge token, writing preferences, style guide, voice profile and snippets; the AI tab holds engines, provider sign-in and Cloud credits. Bubble offers off for an hour. No admin block list or log collector. |
| SC-04.13 | Snippet trigger in desktop apps | Partial | Snippets are created in Settings and expand in the extension; the desktop bubble/overlay does not expand snippets. |
| SC-04.14 | Screen reader and keyboard mode | Partial | Native controls and ARIA labels; shortcut overlay has keyboard shortcuts; browser checks in [`browser-matrix.md`](evidence/browser-matrix.md). No dedicated keyboard mode and no VoiceOver/NVDA/JAWS testing. |
| SC-04.15 | Standalone Superhuman Go window | Not built | No Go. |
| SC-04.16 | Go global launcher shortcuts | Not built | No Go. |
| SC-04.17 | Right-edge Go tab and window grounding | Not built | No Go. |
| SC-04.18 | Multi-window Tauri stack | Not built | Pencraft is Electron with separate small windows. |
| SC-04.19 | Go crash and connection recovery | Not built | No Go. |

## D05 — Mobile clients

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-05.01 | iOS bundle (app, keyboard extension, Safari extension, editor) | Not built | No mobile apps. |
| SC-05.02 | iOS keyboard features (layouts, swipe, speech, emoji, text replacement, multilingual) | Not built | No mobile apps. |
| SC-05.03 | iOS companion tabs and personal dictionary | Not built | No mobile apps. |
| SC-05.04 | App Store billing branch | Not built | No mobile apps. |
| SC-05.05 | Android IME and accessibility service | Not built | No mobile apps. |
| SC-05.06 | Android companion and sync | Not built | No mobile apps. |
| SC-05.07 | Go mobile chat home | Not built | No mobile apps. |
| SC-05.08 | Go mobile action approval gate | Not built | No connectors or actions. |
| SC-05.09 | Go mobile slide-out menu | Not built | No mobile apps. |
| SC-05.10 | Go mobile settings | Not built | No mobile apps. |

## D06 — Legacy Office add-ins and LMS

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-06.01 | Legacy Grammarly for Microsoft Office (VSTO/COM, end of life) | N/A | Pencraft never used a VSTO add-in; it checks Word and Outlook through the OS accessibility layer. |
| SC-06.02 | Legacy Word for Mac add-in (discontinued) | N/A | Pencraft uses the macOS accessibility watcher, not an Office.js add-in. |
| SC-06.03 | Outlook support | Partial | Works where the desktop accessibility layer exposes the compose field (Windows UIA; macOS AX). No Outlook-specific add-in. Installed Outlook behavior not tested here. |
| SC-06.04 | Canvas LMS authorship integration | Not built | No LTI integration. |
| SC-06.05 | Blackboard LMS authorship integration | Not built | No LTI integration. |
| SC-06.06 | Third-party website accessibility integration guide | Not built | No integration SDK or guide. |

## D07 — Linguistic engine, goals, tone, voice and languages

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-07.01 | Six document goals | Partial | Six goals (General, Academic, Business, Email, Casual, Creative) control style advice and AI prompt guidance. Built-in grammar rules themselves are not filtered per goal. |
| SC-07.02 | Audience, formality and intent axes | Partial | Audience and role are in the voice profile; tone is selectable per tool. No per-document intent axis. |
| SC-07.03 | Five English dialects | Partial | English (US) and English (UK) are built in. Canadian, Australian and Indian English are not separate engines; dialect-labelled evaluation is in [`multilingual.md`](evidence/multilingual.md). |
| SC-07.04 | 24+ non-English languages | Partial | 45+ Hunspell spelling packs (6 bundled, 39 downloadable) with a small set of high-confidence rules for core languages. Not full grammar engines. Evidence in [`multilingual.md`](evidence/multilingual.md). |
| SC-07.05 | Multilingual paragraph rewrites | Partial | AI rewrite tools work in any language the connected model handles, with no language-specific tuning; cap/truncation notices apply. |
| SC-07.06 | Inline translation (19 languages) | Partial | Translate tool in the Write tab asks the AI for a target language. Not available inline in the overlay or extension. |
| SC-07.07 | Tone detection and adjustment | Built | Local tone score across nine labels with confidence, tone advice and tone rewrite tools. Uses an English word list plus structure signals, so other languages usually get low confidence. Not limited to the 150–2,000 character Grammarly window. |
| SC-07.08 | Personalized voice profile (Documents vs Messages) | Partial | Editable profile with separate document/message tones, role, audience, traits and writing sample, applied to AI tools and chat. Traits are entered manually; the 2.1.3 baseline has no automatic learning. Any candidate opt-in accepted/dismissed learning is documented in the evidence index. |
| SC-07.09 | Personal dictionary | Built | Word list in Settings, used by live checking, the extension and the Write tab. Stored locally, not synced to an account. |
| SC-07.10 | Writing preference toggles | Built | Five category switches, long-sentence limit and goal in Settings, applied to every check. Stored locally. |

## D08 — Generative AI, chat and agents

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-08.01 | Inline compose and rewrite prompts (lightbulb, selection bar) | Partial | 26 prompt tools and chat in the Write tab; the desktop bubble and extension assist card add an AI writer (write/rewrite the field, preview before Replace/Insert/Copy); AI proofreading in the overlay and extension. No selection bar or lightbulb outside the bubble. |
| SC-08.02 | Prompt allowances (100/mo free, 2,000/mo, 1,000/day chat) | N/A | No Pencraft quotas for the core. Usage depends on the connected engine (Light AI is local; provider limits apply to signed-in accounts or API keys). Optional Cloud uses paid credits. |
| SC-08.03 | Session memory model | Built | The provider keeps no Pencraft-side memory: the app resends the last 12 chat turns (6 for Light AI); clearing the window forgets them. The voice profile persists. |
| SC-08.04 | Proofreader (Grammarly agent) | Built | Built-in checks in every surface; optional AI proofreading via overlay, extension, Home test box, Write tab and bubble when an engine is active (automatic idle pass after about 1.05 s of paused typing, cancelled on typing). Cloud credits apply when Cloud is selected. |
| SC-08.05 | Paraphraser | Built | Improve, Shorten, Expand, Simplify, Professional, Casual, Confident, Friendly, Persuasive and Academic tools. |
| SC-08.06 | Reader Reactions | Built | Reader reactions tool with optional reader or audience description. |
| SC-08.07 | Citation Finder | Not built | No web access or citation lookup. |
| SC-08.08 | AI Grader | Built | Grade tool with optional rubric or goal; returns a grade and feedback. |
| SC-08.09 | Humanizer | Built | Humanize tool that varies rhythm, removes stock phrases and uses plain words while keeping meaning. |
| SC-08.10 | AI Detector | Partial | Local heuristic AI-style estimate with score, label and explained signals. Not a trained classifier and not Grammarly's detector. |
| SC-08.11 | Plagiarism Checker | Partial | Local originality check against reference text the user pastes in (shared runs of five or more words). No web index. |
| SC-08.12 | Translate and Explain It agents | Built | Translate and Explain tools in the Write tab. |
| SC-08.13 | Word Counter agent | Built | Live word, character, sentence and paragraph counts, reading time, and Shorten/Expand tools. |
| SC-08.14 | Resume Builder | Not built | No resume builder. |
| SC-08.15 | Go conversational agent with active-window grounding, attachments and tools | Partial | Write-tab chat and the bubble/extension AI writer see the draft or active field text. No active-window capture beyond the focused field, file uploads or tool calling. |
| SC-08.16 | Custom Agents and Agent Store | Partial | One-off Custom instruction tool. No saved agents, store, allowlists or connectors. |

## D09 — Authorship, originality and authenticity

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-09.01 | Authorship tracker (human, AI, pasted, edited segments) | Partial | Local opt-in counters in the Write tab classify added characters as typed, pasted or inserted with AI. Not segment-level; applied fixes and deletions are not attributed; not a forensic or authenticity proof. Candidate per-document ledger work (if any) is in [`workspace.md`](evidence/workspace.md). |
| SC-09.02 | Local-first consent model | Built | Counts stay local; nothing is shared unless the user presses **Copy report**. |
| SC-09.03 | Supported Authorship surfaces (Google Docs, Word, Write, LMS) | Partial | Write tab only. |
| SC-09.04 | GPTZero integration layer (detection, citations, Replay) | Not built | No GPTZero integration. |

## D10 — Connectors, MCP and developer platform

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-10.01 | Gmail, Outlook and Calendar connectors | Not built | No connectors or mailbox access. |
| SC-10.02 | Productivity and knowledge connectors | Not built | No connectors. |
| SC-10.03 | CRM, BI and meeting connectors | Not built | No connectors. |
| SC-10.04 | Enterprise connector governance | Not built | No admin console. |
| SC-10.05 | Legacy inline app actions | Not built | No inline app actions. |
| SC-10.06 | Superhuman Mail MCP | Not built | No MCP server. |
| SC-10.07 | Superhuman Docs MCP | Not built | No MCP server. |
| SC-10.08 | Agents SDK and Plugins SDK | Not built | No SDK. |
| SC-10.09 | REST and Admin APIs | Not built | No public developer API. The extension bridge is a local-only WebSocket with a per-install token; the optional Cloud Worker has app/site endpoints for auth, account, checkout and chat, not a documented REST/Admin API. |
| SC-10.10 | Deprecated Grammarly Text Editor SDK | Built | Pencraft has no dependency on the discontinued SDK. |

## D11 — Broader Superhuman suite

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-11.01 | Superhuman Docs (collaboration, agents, version history) | Not built | No collaborative docs. |
| SC-11.02 | Superhuman Databases and Rows | Not built | No databases or spreadsheets. |
| SC-11.03 | Superhuman Mail and Calendar | Not built | No mail or calendar client. |
| SC-11.04 | Fathom meeting intelligence | Not built | No meeting capture. The Meeting notes tool only reformats text the user provides. |
| SC-11.05 | Cross-suite identity and billing | Not built | No Superhuman account. Optional Pencraft Cloud has its own GitHub sign-in, credit balance and Stripe Checkout for hosted AI; it is not cross-suite identity or billing. |

## D12 — Standalone web tools and growth surfaces

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-12.01 | Free SEO and utility tools (grammar, plagiarism, AI detector, translator, counters and more) | Not built | The website is a product page plus an optional Cloud sign-in/buy section. Writing tools run in the desktop app, not as web tools. |
| SC-12.02 | Content hubs, blog, academy, status page, community | Partial | The site has product sections, use cases and an expanded FAQ. No blog, academy, status page or community. |

## D13 — Account, personalization, billing and lifecycle

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-13.01 | Profile settings (name, email, password, deletion) | Partial | No Pencraft profile for the core. Optional Cloud account is a GitHub numeric id with credits and purchase records (no profile UI, no self-serve deletion in source). AI accounts can be switched or signed out in the AI tab; local data is removed by deleting the data folder or uninstalling. |
| SC-13.02 | Language and dialect settings | Built | Default language, detection, enabled packs and dialect (US/UK English) in Settings/Languages, shared by overlay, renderer and extension. |
| SC-13.03 | Feature customization (preferences, shortcuts, Go toggle) | Partial | Suggestion categories, long-sentence limit, writing goal and shortcut recording. No snippet hotkey assignment and no Go switch. |
| SC-13.04 | Personal snippets library | Built | Create, delete and search snippets in Settings; used by the extension picker and symbol auto-expansion. No folders, duplicate action or frequency sorting. |
| SC-13.05 | Voice profile manager | Built | Edit document/message tones, role, audience, traits and writing sample. No auto-detected traits to remove. |
| SC-13.06 | Weekly progress reports and insights | Built | Local 7-day card: streak, words checked, fixes applied, AI actions, checks and daily bars. Words checked counts new words added to checked drafts in the app (idle rechecks and extension checks are not added). No email reports or vocabulary percentile. |
| SC-13.07 | Subscriptions, receipts and trials | Partial | Optional Pencraft Cloud sells one-time credit packs (500 credits for $5, 2,500 for $20) through Stripe Checkout; source supports test and live modes. No subscriptions, trials, receipts portal or recurring billing. Core has no subscription. Live billing is not verified here (mocked test evidence only). |
| SC-13.08 | Privacy and data controls | Partial | No Pencraft AI training (built-in core collects nothing). Optional Cloud stores GitHub account id, credits, purchases and completion usage in D1 (no message content column). AI provider data use follows the provider the user connects. Sign-out removes stored account tokens; local data is deleted by removing the data folder. No self-serve DSAR/account deletion workflow. |

## D14 — Enterprise admin console, RBAC, writing ops and analytics

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-14.01 | Five role tiers | Not built | Single-user local app plus personal Cloud account; no organization roles. Teams is a stub in `desktop/electron/teams.ts`; `ee/` holds the commercial roadmap/interfaces. |
| SC-14.02 | Organization name setting | Not built | No organization model. |
| SC-14.03 | Member invites and seats | Not built | No member management. |
| SC-14.04 | Groups and CSV import | Not built | No groups. |
| SC-14.05 | Subscription and cost centers | Not built | No organization billing or cost centers. |
| SC-14.06 | SAML SSO, SCIM, session timeouts, BYOK/EKM | Not built | No Pencraft organization identity service. AI provider and Cloud sign-ins are per-user. |
| SC-14.07 | Feature access page (10 toggles) | Not built | Each user controls their own local Settings. |
| SC-14.08 | Manage Go page | Not built | No Go. |
| SC-14.09 | Agents access page | Not built | No admin governance. |
| SC-14.10 | Connectors access page | Not built | No connectors. |
| SC-14.11 | Admin app/URL blocklist | Not built | Users can pause apps locally; there is no admin list. |
| SC-14.12 | Organization style guides and rules | Partial | One personal preferred-terms list (replace term A with term B) shown as Style suggestions and sent to AI rewrites. No uploaded guides, groups, grey alerts or admin deployment. |
| SC-14.13 | Brand tones | Not built | Voice profile tones are personal, not team-managed. |
| SC-14.14 | Org writing preferences and preference sets | Not built | Writing preferences are personal only. |
| SC-14.15 | Snippets: unlimited, CSV import, org/group collections, Advanced Snippets with five variables | Partial | Up to 100 personal static snippets. No CSV import, collections or variables. |
| SC-14.16 | Knowledge Share | Not built | No internal document surfacing. |
| SC-14.17 | Strategic Suggestions | Not built | Style advice reacts to the text, not to organization audience-impact data. |
| SC-14.18 | Team usage analytics, CSV export, sessionizer | Not built | Only personal local counts (checks, fixes, words, AI actions) with no export. |
| SC-14.19 | Audit Logs API | Not built | No audit service. |

## D15 — Platform architecture, macOS and Windows parity

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-15.01 | OS version matrix | Partial | Windows 10/11 64-bit and macOS 13+ (Apple Silicon and Intel). Not Windows x86/Server or macOS 11–12. |
| SC-15.02 | UI and host stack | Partial | Electron main/renderer; Windows helper is C#/.NET 8 UIA, macOS helper is JXA. Different stack from Grammarly's Swift/AppKit/WPF/Tauri apps, same roles. |
| SC-15.03 | Text access IDL (focus, text change, geometry, get/apply with OT) | Partial | Windows UIA and macOS AX watchers report focus, text and rectangles and replace an exact span. Custom NDJSON protocol; no OT or delta protocol. |
| SC-15.04 | Click-through overlay and event proxy | Partial | Non-activating, always-on-top Electron windows for underlines, bubble, card and assist panel; the bubble is draggable and remembers its position. No OS-level event tap or tracking-area DAO. |
| SC-15.05 | OS permissions and TCC handling | Partial | macOS prompts for Accessibility and opens the right Settings pane. No separate PostEvent permission and no macOS 27 Device Control guidance. |
| SC-15.06 | Installers, registry and plist footprints | Partial | Windows: NSIS per-user installer with optional folder and shortcuts. macOS: zip with ad-hoc signing, moved to Applications by hand; no DMG, quarantine stripping or onboarding flag. v2.1.3 has no macOS assets. |
| SC-15.07 | MDM deployment (Jamf, Intune, SCCM, Ninite) | Not built | No MDM packages or PPPC profiles. |
| SC-15.08 | Auto-updates | Partial | Windows updater checks GitHub Releases, downloads `Pencraft-Setup.exe`, verifies its published SHA-256 and hands off to the installer. Binaries are not code-signed. macOS only shows an update notice. |
| SC-15.09 | App parity deltas (Safari, Apple Mail/Pages, Teams, screen readers) | Partial | Windows gets inline underlines; macOS gets a badge and fix list. Both get the bubble and assist card. No Safari extension and no dedicated Apple Mail/Pages integration. Screen readers not tested. |
| SC-15.10 | Uninstall edge cases | Partial | Uninstall steps documented; data folder is kept unless deleted by hand. Not exercised on real Windows or macOS here. |

## D16 — Shared overlay core, network, sync, ML and orchestration

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-16.01 | Three-layer core and scoped DI plugin tree | Partial | Main process, overlay/renderer windows and extension content script share types and messages. No `AsyncDisposableStack` scope registry or plugin host. |
| SC-16.02 | Partial entanglement with MessagePort | Not built | Electron IPC and `chrome.runtime` messaging; no MessagePort entanglement. |
| SC-16.03 | Firewall allowlist endpoints (Grammarly domains, WSS) | N/A | No Grammarly endpoints. Pencraft uses `127.0.0.1` for its bridge and Light AI. Optional external hosts: the AI endpoint the user selects, `pencraft-cloud.habiff.si` (and the configured Cloud upstream proxy), GitHub OAuth/API/Releases/download hosts, and Stripe Checkout for Cloud purchases. |
| SC-16.04 | Proxy and SSE compatibility | Partial | Codex SSE responses from the provider are parsed; the local bridge is plain loopback WebSocket; Cloud chat is non-streaming. No proxy diagnostic tool. |
| SC-16.05 | Collaborative OT/Delta sync | Not built | Single-user local documents; no sync. |
| SC-16.06 | On-device ML runtime (Rust T5-GEC, Metal/MLX) | Partial | On-device AI is optional Light AI (llama.cpp Qwen2.5 1.5B, CPU, about 1 GB download, Windows) plus Harper/Hunspell WASM. Light AI uses a 4,096-token context, so tools/chat send smaller budgets. Not a sub-300 MB Rust GEC model and no GPU kernels. |
| SC-16.07 | Agent orchestration router with embedding tool shortlisting | Partial | Deterministic action-to-prompt planner with voice, goal and style-guide injection; 26 tools, chat and bubble AI writer. No model tool calling or embedding shortlister. |

## D17 — Security, privacy, compliance and legal

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-17.01 | AWS infrastructure, WAF, AES-256 at rest, BYOK/EKM | Partial | No AWS infrastructure. The optional Pencraft Cloud is a Cloudflare Worker + D1 + Stripe + upstream proxy in source (not deployed or verified here). Local secrets (API keys, OAuth tokens, Cloud session) are encrypted with the OS keystore through Electron `safeStorage`; legacy `b64:` decode remains (see [`credential-review.md`](evidence/credential-review.md)). |
| SC-17.02 | Data handling and subprocessor policy | Built | No Pencraft telemetry or data sale. Built-in checks and analysis run locally; text goes only to the AI endpoint the user selects or to optional Pencraft Cloud when enabled. Cloud D1 keeps account id, credits, purchases, hashed sessions and completion usage (no message text column). Provider retention follows that provider. Site privacy text and README need the analytics/Cloud contradiction reconciled. |
| SC-17.03 | Certifications (SOC 2, ISO 27001/42001, HIPAA and others) | Not built | No certifications for Pencraft. |
| SC-17.04 | Security operations (OWASP, IAPP, HackerOne, access reviews, signed binaries) | Partial | Private vulnerability reporting in `SECURITY.md`; local least-privilege design; release checksums published; signed webhooks and secret checks in Cloud source. No bug bounty, memberships, access reviews, SBOM or code signing. |
| SC-17.05 | Legal entities and policies | Partial | `LICENSE` (MIT core), `LICENSING.md`, `ee/LICENSE` (Teams commercial), `THIRD_PARTY_NOTICES.md`, `SECURITY.md`, `CONTRIBUTING.md`, public privacy page (`public/privacy/index.html`, effective 2026-12-24). No Terms, DPA or Cookie policy; site Cloud sign-in/checkout and the privacy page's analytics mention conflict with README “no analytics”. |

## D18 — Limits, failure modes and QA

| ID | Capability | Status | Notes in Pencraft 2.2.0 candidate |
| --- | --- | --- | --- |
| SC-18.01 | No offline mode (graceful failure) | Built | Built-in checks work offline; AI errors show a clear message and built-in results remain; AI tools show the error and keep the draft. The Write draft persists in window storage. Cloud is optional and its failure does not block built-in checks. |
| SC-18.02 | 100k editor cap warning | Partial | Write draft stops at 100,000 characters and an over-cap edit now shows a warning; checks still cover only the first 20,000 characters without an explicit limit label. Candidate workspace work is in [`workspace.md`](evidence/workspace.md). |
| SC-18.03 | Desktop Word 10-page window | Not built | Full field text is checked (up to the AI character limits). |
| SC-18.04 | Tone detector 150–2,000 character range | Not built | Tone runs for any non-empty text; the chip appears above the confidence threshold, not a character range. |
| SC-18.05 | Go `<38px` input threshold | Not built | No height filter. |
| SC-18.06 | Go chat file upload caps | Not built | No uploads. |
| SC-18.07 | Google Docs canvas edge cases | Not built | No canvas hook, so these cases do not apply yet. |
| SC-18.08 | Desktop + extension conflict | Partial | The extension reports the focused web field and the desktop stands down in Chromium browser windows; no Google Docs exception and Firefox is not detected. Chromium harness evidence in [`browser-matrix.md`](evidence/browser-matrix.md). |
| SC-18.09 | macOS 27 PostEvent missing state | N/A | Pencraft does not use PostEvent on macOS; it writes the new value through Accessibility. Untested on macOS 27. |
| SC-18.10 | Enterprise/Edu desktop AI chat exclusion | Not built | No organization policies; each user turns AI on or off. |
| SC-18.11 | Corporate WebSocket inspection or block | Partial | The extension popup and overlay report when `127.0.0.1` is unreachable and reconnect automatically; popup shows a last-error line. No `/wstest`-style diagnostic. |
| SC-18.12 | Multi-brand and legacy migration QA | Not built | No legacy install base, admin console or migration paths; candidate credential migration review is in [`credential-review.md`](evidence/credential-review.md). |
| SC-18.13 | Accessibility and screen reader QA | Partial | Semantic buttons, labels, focus rings and keyboard handling in the dashboard and Write tab; Chromium keyboard checks in [`browser-matrix.md`](evidence/browser-matrix.md). Not tested with VoiceOver, NVDA or JAWS. Overlay bubble controls are pointer-first. |
| SC-18.14 | Cross-client sync latency and conflicts | Partial | One local settings file feeds overlay, renderer and extension; changes broadcast immediately; snippets refresh when the extension reconnects or the picker opens. Cloud credits show in app and site; no multi-device settings sync or conflict handling. |
| SC-18.15 | Connector action safety (`Ask for approval`) | Not built | No connectors or actions. |

## Status count (reconciled baseline)

| Status | Count |
| --- | --- |
| Built | 25 |
| Partial | 71 |
| Not built | 89 |
| N/A | 5 |
| **Total** | **190** |

Counts were computed from the `Status` column of the 190 rows above. They are a
source inventory, not a completion score and not a parity claim.

## Verification limits

- All automated checks ran on Linux. Pencraft was not launched on Windows or
  macOS in this environment; the Windows UIA sidecar was not compiled (.NET SDK
  absent) and no installed-app behavior is proven.
- The baseline harnesses: desktop/site typechecks and builds pass; shared
  tests 9 pass; Cloud Stripe accounting test 6 pass (in-memory SQLite, mocked
  fetch); desktop `v2-check` 30 pass / 2 fail only on stale `2.1.1` version
  assertions (engine sends 2.1.3). See [`manifest-2026-12-24.md`](evidence/manifest-2026-12-24.md).
- Later candidate results live in the other evidence files: corpus benchmark
  and multilingual proof (`benchmark.md`, `multilingual.md`), Chromium extension
  harness (`browser-matrix.md`, `extension-permissions.md`), Cloud and
  credential evidence (`cloud-test-evidence.md`, `credential-review.md`),
  workspace (`workspace.md`), native review (`native-source-review.md`). Those
  labels are synthetic harness, source-only or NOT TESTED as stated there.
- Real AI provider sign-ins were not run; provider requests were tested against
  local mock servers only. Real Firefox/Edge/Safari, Google Docs canvas, mobile,
  screen readers, code signing/notarization, live Cloud deployment and real
  Stripe payments were not tested.
- Prior REA evidence (AWS Linux loopback WebSocket check, Harper five
  corrections, Hunspell Italian, Windows UIA crashing under Wine; no macOS or
  competitor binary testing) is prior bounded evidence only and is not
  re-classified here.

## Count check

18 domains: 18 + 7 + 19 + 19 + 10 + 6 + 10 + 16 + 4 + 10 + 5 + 2 + 8 + 19 + 10 + 7 + 5 + 15 = 190 Scope IDs.
