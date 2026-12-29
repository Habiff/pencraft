# Market and validation hypotheses

Status: **hypotheses only.** No interviews, surveys, landing-page tests, pilot
conversations or outreach were run for this candidate. Every segment and pain
below is a reasoned hypothesis from the product's current design and public
competitor documentation. No numbers are invented.

## Method and limits

- What we have: the product source, the public Grammarly support documentation
  cited in the December 24 plan, and the existing comparison matrix.
- What we do not have: target-customer interviews, usage data, support volume,
  search demand, pricing research, conversion, retention or churn figures.
- Pencraft's site has no analytics and the app has no telemetry. Any validation
  must stay privacy-respecting and opt-in: email replies, public GitHub
  downloads, owner-led conversations and moderated tests. Do not add tracking
  pixels or hidden instrumentation to measure demand.
- No outreach, email or survey may be sent without the owner's explicit
  approval. This document only prepares the questions and experiments.

## Who might care, and why

| Segment | Situation | Likely pain | Pencraft angle | Proof needed before investment |
| --- | --- | --- | --- | --- |
| Privacy-sensitive knowledge workers (legal, health, finance, public sector, defence-adjacent) | Write in email, documents and internal tools under confidentiality rules | Cloud grammar tools send text to a vendor; off-the-record or air-gapped work cannot use them | Local Harper/Hunspell checks, optional Light AI on CPU, bring-your-own model, no account for offline checks | Real installations with IT review, offline proof, clear data-flow documents, procurement answers |
| Individual professional writers and email-heavy workers | Write reports, proposals, client email all day | Typos and tone slips cost credibility; subscriptions add up; several apps are not covered | Free MIT core, checks in native fields and web inputs, optional AI only when wanted | Usability tests in real apps (Word, Outlook, browser), reliable fix/undo behaviour, easy install |
| Students and researchers | Essays, reports, citations, literature notes; limited budgets | Citation mistakes, unclear writing, costly tools; AI detector claims are confusing | Free offline checking, AI-style and originality estimates with honest limits, citation formatting from verified metadata | Demand for citation/source support, trust that estimates are not sold as proof |
| Small teams and brands | Shared tone, terms, banned phrases; no admin staff | Style drift across writers; enterprise suites are heavy or expensive | Shared JSON style guide with brand-voice rules, dictionary and preferred terms; offline licence; later admin | Team pilot, measure setup effort and whether shared guide changes output enough to pay |
| IT-managed organisations | Must control AI provider use, updates, telemetry and deployment | Shadow AI, data leaving the network, manual installs | Policy flags (`AiProvider`, `DisableUpdater`, `TelemetryFree`), offline signed licence, MSI/policy deployment; no network telemetry by design | Security review, signed installer, licence lifecycle, admin console only if IT asks |
| Developers and technical writers | Write docs, changelogs, Markdown, API references | Generic checkers flag code identifiers and paths; IDE tools miss prose | Code-adjacent false-positive work, Markdown/plain workspace, dictation of company terms into the dictionary | Corpus evidence that identifier noise is reduced; Word/Docs/Markdown workflow fit |

Deliberate non-targets for now: enterprise feature parity, social media
management, meeting capture, mail clients, spreadsheets and web-scale
plagiarism databases. The scope matrix already marks those as not built or not
applicable.

## Jobs to be done

| When... | I want to... | So that... | Current alternatives people may use | Pencraft fit today |
| --- | --- | --- | --- | --- |
| I am typing in an app or web form | see a small number of real fixes without leaving the field | my text is clean before I send it | OS spellcheck, Microsoft Editor, Grammarly Free/Pro, LanguageTool, browser spellcheck | Core: local checks, bubble/underlines, one-click fixes, undo |
| I do not want my text sent to a grammar vendor | check locally or choose my own AI | confidentiality or policy rules are respected | Offline spellcheck, self-hosted tools, disabling checks | Core: local engines; optional Light AI; BYO model; Cloud opt-in |
| I am drafting a longer document | write, revise and keep versions in one local place | I can compare drafts and recover mistakes | Word/Google Docs, separate notes app, AI chat | Plain-text local workspace with documents, snapshots, export, opt-in writing log; no rich text or DOCX round-trip yet |
| I manage a small team | keep wording and brand terms consistent | our writing sounds like one company | Manual style guides, shared docs, enterprise plans | Shared style guide JSON through `ee/`; no admin console, seat enforcement or SSO yet |
| I write academic or sourced text | format citations and check quotes against sources | references are accurate and traceable | Reference managers, citation tools inside word processors, manual checks | Not built; see `document-ecosystem.md` |
| I work across two computers | keep drafts and settings in sync privately | I can continue on either machine | Cloud drives, emailing drafts, vendor cloud docs | Not built; see `sync-design.md` |

## Alternatives (descriptive, not an exhaustive market study)

- **Built-in OS and word-processor tools:** spellcheck and some grammar help
  ship with Windows, macOS, Word and Google Docs. They are free with those
  systems and stay close to the document, but coverage and behaviour differ by
  app and platform.
- **Grammarly:** public documentation describes cloud processing, a free plan
  with limits and paid tiers, desktop and browser integrations, and a cloud
  docs surface. The site's comparison section cites public Grammarly sources;
  no private competitor testing was done for this lane.
- **Other checkers and AI chat tools:** LanguageTool and general AI assistants
  cover parts of the need (multilingual checks, rewriting, drafting) under
  their own terms and data policies. They are useful substitutes when a user
  prioritises breadth over local processing or control.

Pencraft's distinct position stays: **free MIT core, local built-in checks,
choice of AI (including none), and native field integration** — without
claiming accuracy or feature superiority that has not been measured.

## Validation experiments (cheap first, all opt-in)

| # | Experiment | Question answered | Signal | Cost | Guardrail |
| --- | --- | --- | --- | --- | --- |
| 1 | Public GitHub release download counts and issue/feature-request themes (already public) | Which platforms and features do users ask for? | Recurring request themes; platform mix in issues | None | Do not collect individual data |
| 2 | Owner-led 20-minute conversations with 5–8 people in two target segments | What blocks adoption? What do they use now? What would they pay for? | Same top pains repeated across participants | Small (time) | Consent, notes only, no recording without permission |
| 3 | Moderated task test with 5–8 users on a build (install, type in Word/Outlook/browser, fix, undo, pause, Write tab) | Can users finish without help? Where do they get stuck? | Task completion without help; confusion points | Small | Synthetic documents only; no real writing |
| 4 | Teams pilot conversation with 3–5 small organisations (no software changes first) | Is a shared style guide plus policy control worth paying for? Which admin tasks are required? | Agreement to a paid pilot or a written letter of intent | Small–medium (time) | No outreach without approval; no special pricing promises |
| 5 | Public roadmap / feedback thread with email reply option (no embedded analytics) | Which expansion (sync, Safari, citations, admin) gets the most concrete requests? | Specific, repeated requests with use cases | None–small | No tracking; owner approves wording |
| 6 | Opt-in prototype usability test for encrypted folder sync (two devices, conflict case) | Do users understand the recovery key and conflict copies? | Recovery succeeds; concept understood | Medium | Test accounts and dummy documents only |

Proposed decision thresholds (the owner should confirm or change them before
running experiments):

- Continue core polish only while task tests show users can finish the basic
  loop; any blocking confusion becomes a fix before expansion work.
- Start a Teams MVP only after at least 3 organisations agree to a paid pilot
  or sign a letter of intent, and name admin setup or seat management as a
  blocker.
- Prototype multi-device sync only after at least 5 target users put it in
  their top three pains and can explain a recovery scenario back.
- Do not fund mobile work before Safari on macOS works with real devices and at
  least a handful of users ask for phone/tablet writing.

## Pricing and packaging hypotheses (not validated)

Facts from source: Cloud's default credit packs are 500 credits for $5 and
2,500 credits for $20. `ee/` licences carry organization, seat count and an
expiry date, and the seat number is metadata only today. No price exists for
Teams.

Hypotheses to test, without inventing numbers:

- **Free core stays free** (MIT) and must remain useful with no account. This
  is a trust promise, not a funnel trick.
- **Cloud credits** suit individuals who want hosted AI without their own key;
  price sensitivity and usage are unknown.
- **Teams** could be priced per seat or per organisation, with a term licence
  and renewal. Buyers may prefer per-seat annual pricing; this is unknown.
- **User-owned encrypted sync** could be included with Teams or sold as a
  small paid add-on; it could also exist without any Pencraft server by using a
  folder the user already pays for. Do not require a paid Cloud account for
  basic sync.

Do not publish prices, discounts or "save X%" claims until there is evidence.

## Missing data to collect (only with consent and owner approval)

- Segment mix of actual users and the apps where checking matters most.
- Where users abandon installation, permissions or pairing.
- Feature requests by platform (Windows, macOS, Safari, mobile).
- Team buying process: who decides, what security review asks, what a pilot
  needs to show.
- Support themes and recurring confusion (from email replies, not tracking).
- Whether users would pay, and for which part: local checking is free, so the
  paid value must come from hosted AI, teams/admin, sync or integrations.

## Risks

- **Trust risk:** adding sync, accounts or telemetry carelessly would undermine
  the local-first promise. Keep every server feature optional and explicit.
- **Spread too thin:** Safari, mobile, sync, admin and citations are each large.
  Sequenced gates prevent building five half-products.
- **Platform review risk:** Apple and Google reviews for keyboards and
  extensions are slow and can reject designs that handle typing data. See
  `safari-and-mobile.md`.
- **Competitor parity trap:** matching feature lists does not create value;
  reliability in real editors and honest privacy do.
- **AI cost and provider changes:** BYO sign-ins and Cloud pricing depend on
  external providers; keep local checks independent of them.
