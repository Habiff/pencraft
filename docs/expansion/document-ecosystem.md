# Document ecosystem and research integration

Status: **research and design only.** No citation finder, web source search,
connector, Word add-in, Google Docs add-on or similarity index exists in this
candidate. The current app has 26 local/AI writing tools in the Write tab, a
local originality comparison against pasted reference text (five-word runs),
an AI-style estimate, and OS-accessibility integration with apps such as Word
and Outlook through the Windows UIA layer / macOS Accessibility watcher. The
browser extension handles standard inputs and contenteditable pages; it has no
Google Docs canvas adapter.

## Current limits to state plainly

- **No web-scale plagiarism check.** The local originality view compares text
  with references the user pastes in. It does not search the web, a paper
  index or other users' documents.
- **No AI-detector certainty.** The AI-style estimate is a transparent
  heuristic with explained signals, not a trained detector and not proof of AI
  authorship. Do not market it as detection.
- **No connectors.** The app does not read mailboxes, cloud drives, calendars,
  CRMs or meeting tools. No MCP server or developer SDK exists.
- **No dedicated Word/Docs add-ins.** Word and Outlook work only where the OS
  accessibility layer exposes the editable field. Google Docs' canvas editor is
  not specifically supported.

## Opportunity 1: citation and reference assistance

### User value

Students, researchers, analysts and proposal writers need correct citations
and quotes. A local-first assistant can help format references and check
quotes without uploading the document. This is useful even offline for the
formatting part.

### Proposed safe slices

1. **Offline citation formatter (small):**
   - The user enters or pastes metadata (author, title, year, publisher, URL,
     DOI, access date).
   - Pencraft formats a reference in a chosen style (for example APA, MLA,
     Chicago, IEEE, Harvard) using deterministic local rules and inserts it at
     the cursor.
   - No network, no model needed. Tests use synthetic metadata and format
     fixtures. Clearly label that the user must verify the metadata.
2. **Quote verifier from a user-supplied source (medium):**
   - The user pastes a source URL or loads a local text file; the main process
     fetches the page only after explicit action, with SSRF protections
     (https only, block private IPs/localhost, redirect limits, size cap,
     timeout), extracts text, and checks whether a quoted sentence appears.
   - Shows the matched snippet and source URL/DOI plus access time. If the fetch
     fails or the quote is not found, say so; never invent a source.
3. **Scholarly metadata lookup (medium, optional online):**
   - Query public scholarly APIs only after the user enters a DOI/title or
     clicks search. Candidates include Crossref, OpenAlex, PubMed/Europe PMC
     and Semantic Scholar (verify licences, rate limits and terms before use).
   - Send only the DOI/title/author query, never the whole document. Show
     candidates; the user chooses what to cite. No automatic insertion.
4. **Inline citation suggestions:** only after the slices above are proven.

### Anti-claims

- Do not call this a plagiarism checker.
- Do not claim every source is verifiable online; paywalled and offline
  sources need user-provided files.
- Do not auto-insert citations without user confirmation; a wrong citation is
  worse than none.

## Opportunity 2: honest similarity and originality

- Keep the local reference comparison and describe its limits.
- **Licensed similarity retrieval (research only):** a real web-scale or
  corpus-wide similarity check needs a licensed index or search API, incurs
  per-query cost and creates data-egress and copyright questions. If pursued,
  it must be explicit per action (send only the checked text or excerpts to a
  named service), show which index was searched, cite matching sources with
  links, and never present results as exhaustive.
- **No scraping third-party sites or search engines.** Use only services whose
  terms allow programmatic access, or a licensed index.
- **No AI-detector certainty.** If an external detector is offered later,
  present it as an estimate from a named provider with its own limits; do not
  mix it with authorship evidence.

## Opportunity 3: Word and Google Docs adapters

### Microsoft Word / Outlook

- **Current:** Windows UIA sidecar handles editable fields exposed by Word,
  Outlook and similar apps; macOS gets a badge and fix list through
  Accessibility. This covers many writing flows with no add-in.
- **Option A — Office.js web add-in (recommended if deeper integration is
  needed):** runs in Word on Windows, Mac and web; manifest-based sideload or
  AppSource listing later; can read selection, insert text and show a task
  pane. Requires a web hosting surface and an add-in manifest; how it talks to
  the local app needs a clear design (local bridge + user consent) and must
  not leak document text.
- **Option B — VSTO/COM add-in (Windows only):** deeper integration historically
  but heavier install, Windows-only, and legacy lifecycle. Not recommended.
- **Option C — keep relying on UIA** and invest in reliability tests in real
  Word/Outlook versions. Cheapest; no extra deployment.
- **Proof needed:** real Word versions on Windows and Mac, sidebar UX,
  protected fields, undo behaviour, cursor/selection, document content
  boundaries.

### Google Docs

- **Current:** no special support. Editing surfaces are a canvas-like
  contenteditable structure; generic contenteditable handling is unreliable
  for underlines and replacements.
- **Option A — Google Workspace Add-on (official path):** Apps Script-based
  sidebar add-on, works in Docs and can read selection and insert text via
  Google APIs. Distribution requires OAuth verification and, for restricted
  scopes, Google's CASA security assessment; review time and cost are real.
  Inline underlines are not what a sidebar add-on provides.
- **Option B — browser extension canvas hook:** relies on internal Google Docs
  behaviour that can change without notice. The current candidate avoids this
  (the plan explicitly says not to claim support based on simple
  contenteditable). Research only; not a committed path.
- **Recommendation:** do not chase inline Docs parity. Offer an official
  sidebar add-on later only if team/education buyers need it, and continue
  supporting standard web inputs and contenteditable pages in the extension.

### Other document round-trip

- Rich text and DOCX import/export are **not** built in the local workspace;
  exports are plain text/Markdown only and say so. Safe DOCX/Markdown round-trip
  is a separate project with formatting-loss warnings and fixtures.
- Local Markdown-first workflows are a lower-risk next step for developers and
  technical writers than full DOCX.

## Opportunity 4: connectors and developer platform (least privilege)

If connectors or MCP-style tools are considered later:

- Read-only, explicit per-action consent; no background scanning of mail or
  drives; no auto-send or auto-share.
- Each connector shows what it will read, sends only what is needed for the
  chosen action, and logs no content by default.
- Store tokens in the OS keystore, support revoke, and exclude connectors from
  the MIT core unless a simple local example is appropriate; enterprise
  governance belongs in Teams.
- Never give a model free tool access without user confirmation of side
  effects (send, delete, purchase, share).
- No SDK, MCP server or REST API exists today; do not claim one.

## Staged plan and gates

| Stage | Scope | Estimate | Gate |
| --- | --- | --- | --- |
| D0 | Offline citation formatter from pasted metadata (one or two styles) with fixtures | Small | Users in validation ask for citation help; format fixtures reviewed |
| D1 | Verified quote lookup from a user-supplied URL/local file with SSRF-safe fetch and clear "not found" states | Medium | Security review of fetch and egress; 5-user test shows value |
| D2 | Scholarly metadata lookup (DOI/title) with terms/rate-limit review; user confirms | Medium | D1 passes; owners approve each external API's terms |
| D3 | Word Office.js add-in prototype (task pane, read selection, insert with consent) | Medium–large | Buyer demand for Word sidebar beyond UIA; hosting plan |
| D4 | Google Workspace add-on feasibility (OAuth verification, CASA scope) | Large | Education/team demand proven; owner accepts review cost/time |
| D5 | Licensed similarity retrieval | Large, ongoing cost | Business case with clear pricing and data-egress terms |

## Test and privacy requirements

- Synthetic metadata, fake sources and local fixture pages only; no scraping of
  live sites in tests.
- Fetch guard tests: HTTPS only, block localhost/private ranges, redirect cap,
  timeout, body-size cap, content-type checks, no cookies from the browser.
- Clear separation between offline tools and network actions in the UI; an
  offline mode must never make a request.
- Every network action shows what is sent and to which host; results cite the
  exact source or say "not found".
- No claim of originality, authorship or detection certainty from any of
  these features.

## References

- The December 24 execution plan's source register cites public Grammarly
  support pages for Docs, Authorship, plagiarism and citations, and admin
  controls. Those URLs are external references only; they were not re-fetched
  for this lane. Do not copy competitor text, assets or code.
- Scholarly APIs named above (Crossref, OpenAlex, PubMed/Europe PMC, Semantic
  Scholar) are candidates to evaluate; their terms, licences and usage limits
  must be checked before any integration.
