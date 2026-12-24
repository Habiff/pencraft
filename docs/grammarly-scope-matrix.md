# Grammarly / Superhuman scope matrix for Pencraft 2.0

This document maps every Scope ID (`SC-01.01` to `SC-18.15`, 190 items) from the December 2026 Grammarly / Superhuman master scope review to what Pencraft 2.0 actually does.

**Status values**

- **Built** — available in Pencraft 2.0 and covered by code or checks in this repository.
- **Partial** — a real, working subset exists, with the limits stated in the notes.
- **Not built** — Pencraft does not provide this.
- **N/A** — the item belongs to a cloud service that Pencraft does not run (Pencraft has no servers, accounts or telemetry), or the item is superseded by the local design.

Pencraft is a local-first desktop app for Windows and macOS with a browser extension. It has no Pencraft account, no cloud editor, no admin console and no subscription. Items that depend on those services are marked **Not built** or **N/A** on purpose. Nothing below claims parity with Grammarly's cloud platform. Verification limits are listed at the end.

## D01 — Classic web editor

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-01.01 | Login, Google/Apple/SAML SSO, recovery | Not built | No Pencraft account. The AI tab signs in to GitHub Copilot, Claude or ChatGPT for AI access only. |
| SC-01.02 | Saved document grid, search, new/upload file | Not built | The Write tab keeps one local draft in window storage. No document library, upload or version history. |
| SC-01.03 | Trash with 30-day recovery | Not built | No server documents. |
| SC-01.04 | Left sidebar (documents, trash, account, upgrade, apps, support) | Partial | Sidebar has Home, Write, Languages, AI, Settings plus live status and GitHub link. |
| SC-01.05 | Rich-text editor toolbar (Quill/OT) | Not built | The Write tab editor is plain text. |
| SC-01.06 | Uploaded .doc/.docx round-trip | Not built | No file upload. |
| SC-01.07 | Clipboard export | Partial | Copy draft and AI result as plain text in the Write tab; no rich HTML copy. |
| SC-01.08 | Document menu, version history | Not built | No versions or snapshots. |
| SC-01.09 | Undo/redo with large-delete toast | Partial | Native textarea undo for typing. Applied fixes and AI results replace text programmatically and are not on the undo stack (the UI says so before an AI replace). |
| SC-01.10 | 100,000-character document cap | Partial | Draft keeps 100,000 characters. Checks cover the first 20,000 characters; AI proofreading covers 3,000; AI tools 8,000. The cap is silent, with no warning. |
| SC-01.11 | Five-colour underline taxonomy | Partial | Red spelling, red-orange grammar, blue clarity, purple style/tone (style-guide hits are purple, not grey). Underlines appear in Windows live checking and the extension; macOS uses a badge and list. |
| SC-01.12 | Card actions: accept, dismiss, learn more, turn off type, flag | Partial | Accept, Dismiss, Add to dictionary and a short explanation note. Category switches in Settings; no deep links, per-rule turn-off or flagging. |
| SC-01.13 | Sequential navigation mode with auto-jump | Not built | Fixes are a list; no guided next-alert mode. |
| SC-01.14 | Overall score, statistics and PDF report | Partial | Word/character/sentence counts, reading and speaking time, readability, tone, advice and 7-day insights. No single overall score or PDF export. |
| SC-01.15 | "Check for AI text & plagiarism" trigger | Partial | Local AI-style estimate and local originality comparison against pasted references. No web search. |
| SC-01.16 | Generative AI prompt box | Built | Write tab chat and 26 tools; the answer is in the app, not a web editor. |
| SC-01.17 | View settings (auto-jump, skip quotes, font size, colourblind mode) | Not built | Only the extension's tone indicator toggle exists. |
| SC-01.18 | Browser support matrix and warning | Partial | Chromium MV3 and Firefox 121+ builds exist. Safari is not built. The extension has not been run in a real browser here. |

## D02 — Grammarly Docs

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-02.01 | Modern canvas with underlines, inline chat, agents panel | Partial | Write tab gives an editor with underlines-as-list, chat and a tools panel; plain text only. |
| SC-02.02 | Slash command menu | Not built | Plain textarea. |
| SC-02.03 | Formatting toolbar, lists, tables, nested sections | Not built | No rich text. |
| SC-02.04 | Right-hand agents panel (Proofreader, Paraphraser, Reader Reactions, Citation Finder, AI Grader, Humanizer, AI Detector, Plagiarism, Word Counter, Resume Builder) | Partial | Write tab tools cover proofreading, paraphrasing/rewriting, reader reactions, AI grading, humanizing, AI-style estimate, local originality and live word counting. No citation finder or resume builder. One tool runs at a time. |
| SC-02.05 | Contextual AI chat | Built | Chat about the draft; editor text is sent as context; last 12 turns are resent by the app. |
| SC-02.06 | Authorship mode inside docs | Partial | Opt-in local counters in the Write tab: characters typed, pasted and inserted with AI. Not segment-level and not available in external apps. |
| SC-02.07 | Admin toggle for Docs with agents | Not built | No admin console. |

## D03 — Browser extensions

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-03.01 | Chrome MV3 extension | Built | `extension/manifest.json` (MV3, content script, service worker). Distribution is a side-loaded zip, not a Chrome Web Store listing. |
| SC-03.02 | Edge extension | Built | Same Chromium package; not listed in Edge Add-ons. No Go side panel. |
| SC-03.03 | Firefox extension | Partial | `extension/manifest.firefox.json` (MV3 event-page background) packed as a separate zip. Not listed on AMO; not yet run in real Firefox. |
| SC-03.04 | Safari web extension | Not built | No Xcode wrapper. |
| SC-03.05 | Toolbar popup controls | Partial | Popup has bridge status, token, port, connect toggle and **Show tone indicator**. No per-site toggle, Google Docs toggle, double-click mode or shortcut link. |
| SC-03.06 | Floating widget, counter, tone emoji, lightbulb | Partial | Count pill and tone chip/badge. No inline generative-AI launcher. |
| SC-03.07 | Selection rewrite bar | Not built | No selection rewrite bar in the extension. |
| SC-03.08 | Inline suggestion cards | Partial | Accept, Dismiss, Add to dictionary and the review panel. No learn-more, turn-off-type or flag. Accepted fixes count toward local insights. |
| SC-03.09 | Persistent side panel with chat and connectors | Not built | No side panel, attachments or connectors. |
| SC-03.10 | Double-click dictionary and synonyms | Not built | Dictionary is in Pencraft Settings; no synonyms lookup. |
| SC-03.11 | Snippet insertion shortcut | Partial | Type `\` at the start of a word in a textarea or text input to open a searchable snippet picker (arrow keys, Enter, Esc; Esc puts the backslash back). Symbol-prefixed triggers (`;`, `/`, `#`, `.`, `@`) expand as you type. The picker reloads snippets when it opens. No custom hotkey and no contenteditable support. |
| SC-03.12 | Minimum 38-pixel input guardrail | Not built | Any editable field is eligible. |
| SC-03.13 | Three-thread MV3 architecture | Partial | Content script, background service worker (Chromium) or event page (Firefox), popup. No side-panel thread. |
| SC-03.14 | Non-destructive overlay rendering | Built | Shadow DOM host with mirrored rectangles for inputs and Range rects for contenteditable; host fields are not modified for rendering. |
| SC-03.15 | Google Docs canvas annotation hook | Not built | No `_docs_annotate_canvas_by_ext` hook. |
| SC-03.16 | Web app compatibility | Partial | Generic content script on all http/https top frames. Works with standard inputs and contenteditable; Google Docs canvas, Sheets and some editors are not specially handled. Not tested in real browsers here. |
| SC-03.17 | Async typing buffer and frame-deduplicated geometry | Partial | Debounce (280 ms; 30 ms after sentence end) and requestAnimationFrame render scheduling. No measured INP results. |
| SC-03.18 | Chat file uploads (5 files, 7 MB / 30 MB) | Not built | No file uploads. |
| SC-03.19 | Desktop deduplication handshake | Partial | Desktop hides its own overlay in Chromium browser processes while the extension is connected. No `docs.google.com` exception and Firefox is not covered. |

## D04 — Desktop apps and Go

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-04.01 | Single tray Apps Manager icon | Not built | Pencraft has its own single tray icon, but no apps manager or multi-app updater. |
| SC-04.02 | Apps Manager launcher window | Not built | Not applicable to one app. |
| SC-04.03 | Tray submenus | Partial | Tray/menu bar has pause, pause current app, check selected text, open Pencraft, updates and quit. |
| SC-04.04 | Classic vs Go mutual exclusion | Not built | No Go product. |
| SC-04.05 | Floating widget and draggable snap anchors | Partial | Pill and card follow the focused field. No draggable blue-dot anchors saved per app. |
| SC-04.06 | Inline underlines and cards | Built | Windows: UIA underlines, hover card, Accept, Dismiss, Add to dictionary. macOS: badge and fix list; fixes write the new value back through the element. |
| SC-04.07 | Lightbulb inline compose and selection bar | Partial | Shortcut overlay runs built-in plus optional AI proofreading on selected text. No prompt-based compose there; prompt tools live in the Write tab. |
| SC-04.08 | Tone detector emoji (150–2,000 characters) | Partial | Tone chip appears in the extension pill and review panel when the local tone confidence is at least 0.35 and the tone is not neutral. Not shown by the desktop overlay. |
| SC-04.09 | Right-edge tab with AI chat and agents | Not built | No always-on right-edge tab. |
| SC-04.10 | Word 10-page list view | Not built | No Word-specific cursor window. |
| SC-04.11 | Mac desktop plagiarism and AI detector | Not built | No Pages/Word add-in. |
| SC-04.12 | Desktop settings window tabs | Partial | Settings covers live checking, pause, dictionary, languages/dialect, startup, shortcut, updates and privacy, plus the new writing sections. No 1-hour pause timer, admin block list or log collector. |
| SC-04.13 | Snippet trigger in desktop apps | Partial | Snippets are created in Settings and expand in the extension; the desktop overlay does not expand snippets. |
| SC-04.14 | Screen reader and keyboard mode | Partial | Native controls and ARIA labels; shortcut overlay has keyboard shortcuts. No dedicated keyboard mode and no VoiceOver/NVDA/JAWS testing. |
| SC-04.15 | Standalone Superhuman Go window | Not built | No Go. |
| SC-04.16 | Go global launcher shortcuts | Not built | No Go. |
| SC-04.17 | Right-edge Go tab and window grounding | Not built | No Go. |
| SC-04.18 | Multi-window Tauri stack | Not built | Pencraft is Electron with separate small windows. |
| SC-04.19 | Go crash and connection recovery | Not built | No Go. |

## D05 — Mobile clients

| ID | Capability | Status | Notes in Pencraft 2.0 |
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

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-06.01 | Legacy Grammarly for Microsoft Office (VSTO/COM, end of life) | N/A | Pencraft never used a VSTO add-in; it checks Word and Outlook through the OS accessibility layer. |
| SC-06.02 | Legacy Word for Mac add-in (discontinued) | N/A | Pencraft uses the macOS accessibility watcher, not an Office.js add-in. |
| SC-06.03 | Outlook support | Partial | Works where the desktop accessibility layer exposes the compose field (Windows UIA; macOS AX). No Outlook-specific add-in. |
| SC-06.04 | Canvas LMS authorship integration | Not built | No LTI integration. |
| SC-06.05 | Blackboard LMS authorship integration | Not built | No LTI integration. |
| SC-06.06 | Third-party website accessibility integration guide | Not built | No integration SDK or guide. |

## D07 — Linguistic engine, goals, tone, voice and languages

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-07.01 | Six document goals | Partial | Six goals (General, Academic, Business, Email, Casual, Creative) control style advice and AI prompt guidance. Built-in grammar rules themselves are not filtered per goal. |
| SC-07.02 | Audience, formality and intent axes | Partial | Audience and role are in the voice profile; tone is selectable per tool. No per-document intent axis. |
| SC-07.03 | Five English dialects | Partial | English (US) and English (UK) are built in. Canadian, Australian and Indian English are not separate engines. |
| SC-07.04 | 24+ non-English languages | Partial | 45+ Hunspell spelling packs (6 bundled, 39 downloadable) with a small set of high-confidence rules for core languages. Not full grammar engines. |
| SC-07.05 | Multilingual paragraph rewrites | Partial | AI rewrite tools work in any language the connected model handles, with no language-specific tuning. |
| SC-07.06 | Inline translation (19 languages) | Partial | Translate tool in the Write tab asks the AI for any target language. Not available inline in the overlay or extension. |
| SC-07.07 | Tone detection and adjustment | Built | Local tone score across nine labels with confidence, tone advice and tone rewrite tools. Uses an English word list plus structure signals, so other languages usually get low confidence. Not limited to the 150–2,000 character Grammarly window. |
| SC-07.08 | Personalized voice profile (Documents vs Messages) | Partial | Editable profile with separate document/message tones, role, audience, traits and writing sample, applied to AI tools and chat. Traits are entered manually; there is no automatic learning from past writing. |
| SC-07.09 | Personal dictionary | Built | Word list in Settings, used by live checking, the extension and the Write tab. Stored locally, not synced to an account. |
| SC-07.10 | Writing preference toggles | Built | Five category switches, long-sentence limit and goal in Settings, applied to every check. Stored locally. |

## D08 — Generative AI, chat and agents

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-08.01 | Inline compose and rewrite prompts (lightbulb, selection bar) | Partial | 26 prompt tools and chat in the Write tab; AI proofreading in the overlay. No inline lightbulb compose in other apps. |
| SC-08.02 | Prompt allowances (100/mo free, 2,000/mo, 1,000/day chat) | N/A | No Pencraft quotas. Usage depends on the connected engine (Light AI is local; provider limits apply to signed-in accounts or API keys). |
| SC-08.03 | Session memory model | Built | The provider keeps no Pencraft-side memory: the app resends the last 12 chat turns; clearing the window forgets them. The voice profile persists. |
| SC-08.04 | Proofreader (Grammarly agent) | Built | Built-in checks in every surface; AI proofreading via overlay, extension, Home test box and Write tab. |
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
| SC-08.15 | Go conversational agent with active-window grounding, attachments and tools | Partial | Chat sees the Write-tab editor text. No active-window capture, file uploads or tool calling. |
| SC-08.16 | Custom Agents and Agent Store | Partial | One-off Custom instruction tool. No saved agents, store, allowlists or connectors. |

## D09 — Authorship, originality and authenticity

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-09.01 | Authorship tracker (human, AI, pasted, edited segments) | Partial | Local opt-in counters in the Write tab classify added characters as typed, pasted or inserted with AI. Not segment-level; applied fixes and deletions are not attributed. |
| SC-09.02 | Local-first consent model | Built | Counts stay in the window; nothing is shared unless the user presses **Copy report**. |
| SC-09.03 | Supported Authorship surfaces (Google Docs, Word, Write, LMS) | Partial | Write tab only. |
| SC-09.04 | GPTZero integration layer (detection, citations, Replay) | Not built | No GPTZero integration. |

## D10 — Connectors, MCP and developer platform

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-10.01 | Gmail, Outlook and Calendar connectors | Not built | No connectors or mailbox access. |
| SC-10.02 | Productivity and knowledge connectors | Not built | No connectors. |
| SC-10.03 | CRM, BI and meeting connectors | Not built | No connectors. |
| SC-10.04 | Enterprise connector governance | Not built | No admin console. |
| SC-10.05 | Legacy inline app actions | Not built | No inline app actions. |
| SC-10.06 | Superhuman Mail MCP | Not built | No MCP server. |
| SC-10.07 | Superhuman Docs MCP | Not built | No MCP server. |
| SC-10.08 | Agents SDK and Plugins SDK | Not built | No SDK. |
| SC-10.09 | REST and Admin APIs | Not built | No Pencraft API. The extension bridge is a local-only WebSocket with a per-install token. |
| SC-10.10 | Deprecated Grammarly Text Editor SDK | Built | Pencraft has no dependency on the discontinued SDK. |

## D11 — Broader Superhuman suite

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-11.01 | Superhuman Docs (collaboration, agents, version history) | Not built | No collaborative docs. |
| SC-11.02 | Superhuman Databases and Rows | Not built | No databases or spreadsheets. |
| SC-11.03 | Superhuman Mail and Calendar | Not built | No mail or calendar client. |
| SC-11.04 | Fathom meeting intelligence | Not built | No meeting capture. The Meeting notes tool only reformats text the user provides. |
| SC-11.05 | Cross-suite identity and billing | Not built | No accounts or billing. |

## D12 — Standalone web tools and growth surfaces

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-12.01 | Free SEO and utility tools (grammar, plagiarism, AI detector, translator, counters and more) | Not built | The website is a product page. Writing tools run in the desktop app, not as web tools. |
| SC-12.02 | Content hubs, blog, academy, status page, community | Partial | The site has product sections, use cases and an expanded FAQ. No blog, academy, status page or community. |

## D13 — Account, personalization, billing and lifecycle

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-13.01 | Profile settings (name, email, password, deletion) | Partial | No Pencraft profile. AI accounts can be switched or signed out in the AI tab; local data is removed by deleting the data folder or uninstalling. |
| SC-13.02 | Language and dialect settings | Built | Default language, detection, enabled packs and dialect (US/UK English) in Settings/Languages, shared by overlay, renderer and extension. |
| SC-13.03 | Feature customization (preferences, shortcuts, Go toggle) | Partial | Suggestion categories, long-sentence limit, writing goal and shortcut recording. No snippet hotkey assignment and no Go switch. |
| SC-13.04 | Personal snippets library | Built | Create, delete and search snippets in Settings; used by the extension picker and symbol auto-expansion. No folders, duplicate action or frequency sorting. |
| SC-13.05 | Voice profile manager | Built | Edit document/message tones, role, audience, traits and writing sample. No auto-detected traits to remove. |
| SC-13.06 | Weekly progress reports and insights | Built | Local 7-day card: streak, words checked, fixes applied, AI actions, checks and daily bars. Words checked counts new words added to checked drafts in the app (idle rechecks and extension checks are not added). No email reports or vocabulary percentile. |
| SC-13.07 | Subscriptions, receipts and trials | N/A | Pencraft has no subscriptions or billing; licensing is PolyForm Noncommercial 1.0.0 with an optional commercial license. |
| SC-13.08 | Privacy and data controls | Partial | No Pencraft AI training (nothing is collected). AI provider data use follows the provider the user connects. Sign-out removes stored account tokens; local data is deleted by removing the data folder. No formal DSAR workflow. |

## D14 — Enterprise admin console, RBAC, writing ops and analytics

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-14.01 | Five role tiers | Not built | Single-user local app; no roles. |
| SC-14.02 | Organization name setting | Not built | No organization model. |
| SC-14.03 | Member invites and seats | Not built | No member management. |
| SC-14.04 | Groups and CSV import | Not built | No groups. |
| SC-14.05 | Subscription and cost centers | Not built | No billing or cost centers. |
| SC-14.06 | SAML SSO, SCIM, session timeouts, BYOK/EKM | Not built | No Pencraft identity service. AI provider sign-ins are per provider. |
| SC-14.07 | Feature access page (10 toggles) | Not built | Each user controls their own local Settings. |
| SC-14.08 | Manage Go page | Not built | No Go. |
| SC-14.09 | Agents access page | Not built | No admin governance. |
| SC-14.10 | Connectors access page | Not built | No connectors. |
| SC-14.11 | Admin app/URL blocklist | Not built | Users can pause apps locally; there is no admin list. |
| SC-14.12 | Organization style guides and rules | Partial | One personal preferred-terms list (replace term A with term B) shown as Style suggestions and sent to AI rewrites. No uploaded guides, groups or grey alerts. |
| SC-14.13 | Brand tones | Not built | Voice profile tones are personal, not team-managed. |
| SC-14.14 | Org writing preferences and preference sets | Not built | Writing preferences are personal only. |
| SC-14.15 | Snippets: unlimited, CSV import, org/group collections, Advanced Snippets with five variables | Partial | Up to 100 personal static snippets. No CSV import, collections or variables. |
| SC-14.16 | Knowledge Share | Not built | No internal document surfacing. |
| SC-14.17 | Strategic Suggestions | Not built | Style advice reacts to the text, not to an organization's audience impact data. |
| SC-14.18 | Team usage analytics, CSV export, sessionizer | Not built | Only personal local counts (checks, fixes, words, AI actions) with no export. |
| SC-14.19 | Audit Logs API | Not built | No audit service. |

## D15 — Platform architecture, macOS and Windows parity

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-15.01 | OS version matrix | Partial | Windows 10/11 64-bit and macOS 13+ (Apple Silicon and Intel). Not Windows x86/Server or macOS 11–12. |
| SC-15.02 | UI and host stack | Partial | Electron main/renderer; Windows helper is C#/.NET 8 UIA, macOS helper is JXA. Different stack from Grammarly's Swift/AppKit/WPF/Tauri apps, same roles. |
| SC-15.03 | Text access IDL (focus, text change, geometry, get/apply with OT) | Partial | Windows UIA and macOS AX watchers report focus, text and rectangles and replace an exact span. Custom NDJSON protocol; no OT or delta protocol. |
| SC-15.04 | Click-through overlay and event proxy | Partial | Non-activating, always-on-top Electron windows for underlines, pill, card and panel. No OS-level event tap or tracking-area DAO. |
| SC-15.05 | OS permissions and TCC handling | Partial | macOS prompts for Accessibility and opens the right Settings pane. No separate PostEvent permission and no macOS 27 Device Control guidance. Windows needs no accessibility prompt. |
| SC-15.06 | Installers, registry and plist footprints | Partial | Windows: NSIS per-user installer with optional folder and shortcuts. macOS: zip with ad-hoc signing, moved to Applications by hand. No DMG, quarantine stripping or onboarding flag. |
| SC-15.07 | MDM deployment (Jamf, Intune, SCCM, Ninite) | Not built | No MDM packages or PPPC profiles. |
| SC-15.08 | Auto-updates | Partial | Windows updater checks GitHub Releases, downloads `Pencraft-Setup.exe`, verifies its published SHA-256 and hands off to the installer. Binaries are not code-signed. macOS only shows an update notice. |
| SC-15.09 | App parity deltas (Safari, Apple Mail/Pages, Teams, screen readers) | Partial | Windows gets inline underlines; macOS gets a badge and fix list. No Safari extension and no dedicated Apple Mail/Pages integration. Screen readers not tested. |
| SC-15.10 | Uninstall edge cases | Partial | Uninstall steps documented; data folder is kept unless deleted by hand. Not exercised on real Windows or macOS here. |

## D16 — Shared overlay core, network, sync, ML and orchestration

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-16.01 | Three-layer core and scoped DI plugin tree | Partial | Main process, overlay/renderer windows and extension content script share types and messages. No `AsyncDisposableStack` scope registry or plugin host. |
| SC-16.02 | Partial entanglement with MessagePort | Not built | Electron IPC and `chrome.runtime` messaging; no MessagePort entanglement. |
| SC-16.03 | Firewall allowlist endpoints (Grammarly domains, WSS) | N/A | No Grammarly endpoints. Pencraft uses `127.0.0.1` for its own bridge and llama.cpp, plus the AI endpoint the user selects. |
| SC-16.04 | Proxy and SSE compatibility | Partial | Codex SSE responses to the provider are parsed; the local bridge is a plain loopback WebSocket. No proxy diagnostic tool. |
| SC-16.05 | Collaborative OT/Delta sync | Not built | Single-user local drafts; no sync. |
| SC-16.06 | On-device ML runtime (Rust T5-GEC, Metal/MLX) | Partial | On-device AI is optional Light AI (llama.cpp Qwen2.5 1.5B, CPU, about 1 GB download) plus Harper/Hunspell WASM. Light AI uses a 4,096-token context, so writing tools and chat send a smaller input budget to it. Not a sub-300 MB Rust GEC model and no GPU kernels. |
| SC-16.07 | Agent orchestration router with embedding tool shortlisting | Partial | Deterministic action-to-prompt planner with voice, goal and style-guide injection. No model tool calling or embedding shortlister. |

## D17 — Security, privacy, compliance and legal

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-17.01 | AWS infrastructure, WAF, AES-256 at rest, BYOK/EKM | Partial | No Pencraft servers. Local secrets (API keys, OAuth tokens) are encrypted with the OS keystore through Electron `safeStorage` when available. |
| SC-17.02 | Data handling and subprocessor policy | Built | No Pencraft account, telemetry or data sale. Checks and analysis run locally; text goes only to the AI endpoint the user selects (or nowhere when AI is off). Provider retention is governed by that provider. |
| SC-17.03 | Certifications (SOC 2, ISO 27001/42001, HIPAA and others) | Not built | No certifications for Pencraft. |
| SC-17.04 | Security operations (OWASP, IAPP, HackerOne, access reviews, signed binaries) | Partial | Private vulnerability reporting in `SECURITY.md`; local least-privilege design; release checksums published. No bug bounty program, memberships or code signing. |
| SC-17.05 | Legal entities and policies | Partial | `LICENSE` (PolyForm Noncommercial 1.0.0), `COMMERCIAL-LICENSE.md`, `THIRD_PARTY_NOTICES.md`, `SECURITY.md`, `CONTRIBUTING.md`. No Terms, Privacy Policy, DPA or Cookie pages (the site has no accounts, payments or tracking cookies). |

## D18 — Limits, failure modes and QA

| ID | Capability | Status | Notes in Pencraft 2.0 |
| --- | --- | --- | --- |
| SC-18.01 | No offline mode (graceful failure) | Built | Built-in checks work offline; AI errors show a clear message and built-in results remain; AI tools show the error and keep the draft. The Write draft persists in window storage. |
| SC-18.02 | 100k editor cap warning | Partial | Write draft stops at 100,000 characters and checks cover 20,000, with no explicit warning message. |
| SC-18.03 | Desktop Word 10-page window | Not built | Full field text is checked (up to the AI character limits). |
| SC-18.04 | Tone detector 150–2,000 character range | Not built | Tone runs for any non-empty text; the chip appears above the confidence threshold, not a character range. |
| SC-18.05 | Go `<38px` input threshold | Not built | No height filter. |
| SC-18.06 | Go chat file upload caps | Not built | No uploads. |
| SC-18.07 | Google Docs canvas edge cases | Not built | No canvas hook, so these cases do not apply yet. |
| SC-18.08 | Desktop + extension conflict | Partial | Chromium browsers are covered while the extension is connected; the desktop overlay stays off in those windows. No Google Docs exception; Firefox is not detected. |
| SC-18.09 | macOS 27 PostEvent missing state | N/A | Pencraft does not use PostEvent on macOS; it writes the new value through Accessibility. Untested on macOS 27. |
| SC-18.10 | Enterprise/Edu desktop AI chat exclusion | Not built | No organization policies; each user turns AI on or off. |
| SC-18.11 | Corporate WebSocket inspection or block | Partial | The extension popup and overlay report when `127.0.0.1` is unreachable and reconnect automatically. No `/wstest`-style diagnostic. |
| SC-18.12 | Multi-brand and legacy migration QA | Not built | No legacy install base, admin console or migration paths. |
| SC-18.13 | Accessibility and screen reader QA | Partial | Semantic buttons, labels, focus rings and keyboard handling in the dashboard and Write tab. Not tested with VoiceOver, NVDA or JAWS. The extension overlay is pointer-driven. |
| SC-18.14 | Cross-client sync latency and conflicts | Partial | One local settings file feeds overlay, renderer and extension; changes broadcast immediately, snippets refresh when the extension reconnects or the picker opens. No multi-device sync or conflict handling. |
| SC-18.15 | Connector action safety (`Ask for approval`) | Not built | No connectors or actions. |

## Verification limits

- All automated checks ran on Linux. Pencraft was not launched on Windows or macOS in this environment.
- UI changes (Write tab, writing settings, analysis panels, insights card, extension snippet picker and tone chip) pass typecheck and build, but were not viewed or clicked through in a running app or browser.
- AI provider requests were tested against local mock servers only (OpenAI-compatible chat, Anthropic API key and OAuth shapes, Codex SSE). Real provider sign-ins were not re-tested.
- The extension was syntax-checked and packed; it was not loaded in Chrome, Edge or Firefox. Firefox support is new and untested in a real browser.
- No cloud, admin, mobile, connector or LMS capability exists to test.

## Count check

18 domains: 18 + 7 + 19 + 19 + 10 + 6 + 10 + 16 + 4 + 10 + 5 + 2 + 8 + 19 + 10 + 7 + 5 + 15 = 190 Scope IDs.
