> **Latest (2026-12-25): final build `c2bfe15f...` results are in [`native-windows/final-build-results.md`](native-windows/final-build-results.md).** The text below describes the earlier state and is kept as history.\n\n# Pencraft 2.2.0 private candidate: execution summary

Date: 2026-12-24. Branch: `candidate/2.2.0` (local clone only). Base: merge of
live `main` (`287478c`) and release tag `v2.1.3` (`7902362`) at `57538de`, plus
Cloud SSR fix `463ddd7`. Final integration commit:
`77a21db130f8bc6e72ef0c8aa26161a13c78585b` (tree
`6d2e7ae4852a28dee6d819f63bd60129436fb182`). Commits after it on the branch are
review wording fixes, evidence text updates and one merge: live `main` advanced
to `07a5818` (“Remove the brand card from the repo”, README and `docs/brand/`
files) after the clone; that commit was fetched read-only and merged cleanly at
`a7ce5f5`, with README brand-card wording adjusted. The final review also fixed
multilingual numbers, updater and OAuth cookie wording in privacy claims,
Teams and sub-frame wording, and dictionary wording in the demo. This file is the index of what was built, what was verified,
and what remains blocked or untested.

**No live action was taken.** Nothing was pushed to `Habiff/pencraft`, no
release was published, the site was not deployed to `gh-pages`, Pencraft Cloud
was not deployed, no Stripe charge or OAuth sign-in was made, no binary was
signed and no external message was sent.

## Update 2026-12-25 (final candidate head)

The phase table and log below record the 2026-12-24 milestone. This block
supersedes them where they differ. Parent commit `e42f5f7`; this update and its
evidence are in the local child commit on `candidate/2.2.0`.

- **Final artifacts** (final rebuild 2026-12-25 05:23 UTC; SHA-256):
  `desktop/release/Pencraft-Setup.exe` 216,638,711 bytes
  `d00e496458f3d1d5ab355784a2acda324d668bc14945633f2efbc67b8af37e52`;
  `desktop/resources/pencraft-uia.exe` 65,894,167 bytes
  `9824e35ab087aaf6134f5854d51af9dc91a1b873b9c12b9903f96addcf0f2a1c`;
  `Pencraft-Extension.zip` 42,943 bytes
  `7fa6743ddefc21ddcc4ce038f757b6b90813a9f778937a826113f9453ba44e2e`;
  `Pencraft-Extension-Firefox.zip` 43,059 bytes
  `ae591a26f60f429a8e6057f7a6ef910ee4fc3b55c9547c4af460e87ecee7673a`.
  The earlier 04:13 UTC build (`85ed1c6e…`, sidecar `2815936d…`) passed the
  first VM proof; the final build adds the `EM_GETSEL` selection re-check and
  `SendMessageTimeout` in `native_edit` and mouse-down handlers on the card.
  **Open defect**: on the final build the first direct Fix sentence still
  worked with one-step undo, but repeated card-button clicks in the same VM
  run were ignored (no error shown); see `windows-installed-proof.md` and
  `checklist-evidence-matrix.md`.
  Installer unsigned (**BLOCKED**: no keys).
- **Windows VM proof (“installed” evidence).** Isolated QEMU/KVM Windows 11
  Enterprise VM, host desktop untouched. Silent install exit 0, per-user
  layout, hashes match. Direct hover-card **Fix sentence (2)** after editing a
  field fixed `Teh quick brown fox jump over the lazy dog. Then teh cat sleep.`
  to `The quick brown fox jumps over the lazy dog. Then teh cat sleep.` with no
  floater click; one Ctrl+Z restored the exact prior text; focus stayed in the
  field. Direct **Accept** in a Win32 Edit control changed only `Teh` → `The`
  and one Ctrl+Z restored it. A field named Password produced no pill/underline.
  Restart kept history (2 → 3) and live fixes worked. Uninstall `/S` removed
  the exe (settings kept), reinstall `/S` exit 0 and the app worked. Details,
  logs and screenshots: [`windows-installed-proof.md`](windows-installed-proof.md),
  [`native-windows/`](native-windows/). Still **NOT TESTED**: real Word/Outlook/
  Teams/Slack/VS Code/browsers, masked password boxes, IME, screen readers,
  high-DPI, clean-profile first run of the final build, mid-flight partial
  writes/focus loss on the VM.
- **Hover-card and undo fixes.** Sidecar `focus_field` (fast focus restore;
  PowerShell helper only as 9 s fallback), `native_edit` (`EM_SETSEL` +
  `EM_REPLACESEL(TRUE)` as one undo step), card-origin validation in
  `main.ts`, stale guards in `live-session.ts`, `onMouseDown preventDefault` in
  `card.tsx`. **NuLL commit `26657fd388c19fe22c75a971394315abcd457af5` via
  private Gitea: BLOCKED** (host and credentials not reachable from the
  sandbox); the equivalent fix was implemented directly and is not a reviewed
  diff of that commit.
- **Tests.** `node scripts/run-tests.mjs`: **18 of 18 suites passed** —
  check-versions 33; desktop shared; cloud/stripe + worker; cloud logging 3;
  `v2-check` 32; adaptive 27; workspace 133; credentials 12; native safety 10;
  pause 14; engine fixes **12**; desktop Cloud client 5; egress 8; corpus
  evaluation report; **live-native 16**; **migration 44**; **cloud-testmode
  46**; **held-out corpus 202 rows** (final metrics 1.00/1.00/1.00, clean
  100 %, security canaries 26/26, after three defects the first held-out run
  exposed). New evidence: [`heldout-corpus.md`](heldout-corpus.md),
  [`migration-upgrade-rollback.md`](migration-upgrade-rollback.md),
  [`cloud-test-mode.md`](cloud-test-mode.md),
  [`browser-editor-matrix.md`](browser-editor-matrix.md) (Chromium 183/183,
  Firefox 41/41, old browser suite 76/76).
- **Requirement matrix.** [`checklist-evidence-matrix.md`](checklist-evidence-matrix.md)
  lists every requirement with its label and remaining limit. P7 remains
  design-only; no live deployment, spending or publication.

## Phase status

| Phase | Status | What was done | Main limits |
| --- | --- | --- | --- |
| **P0** Baseline, evidence, privacy | Done | Baseline manifest with pinned refs, release hashes and tool versions; 190-row scope matrix reconciled (25 Built, 71 Partial, 89 Not built, 5 N/A); data-flow and privacy map; UX and evidence contract; reproducible QA corpus | Scope counts are a source audit, not installed-app proof |
| **P1** Native field safety and reliability | Source fixes + compile; runtime **NOT TESTED** | Windows UIA sidecar excludes credential fields by role/name/type and clears disabled fields; macOS watcher skips secure and read-only fields; clipboard helper verifies the field key and reads back the value before reporting success; updater accepts only GitHub download and redirect hosts; one-hour pauses persist across restarts with tray remaining time and auto-expiry. Sidecar compiled for win-x64 with .NET 8 (65,892,765 bytes); 10 native-safety and 14 pause checks pass | No Windows or macOS machine: install, editors, Accessibility, undo and screen readers not run. Sidecar was compiled, not started |
| **P2** Browser extension | Done on Chromium harness; Firefox/Edge **NOT TESTED** | Sensitive fields (password, one-time-code, card, CVV, passcode, read-only, disabled) excluded by type, autocomplete, name, placeholder; snippet picker no longer closes itself; popup shows version, copies token-free diagnostics and uses `/health` to tell a wrong token from a closed bridge; background accepts messages only from extension pages. 76/76 checks in headless Chromium against a mock local bridge; manifests and zips at 2.2.0 | Mock bridge, not the Electron app or real sites; Firefox, Edge and Safari not run; store install not tested; heuristic field filter can miss unlabeled fields |
| **P3** Language quality and adaptive voice | Done | Corpus: 223 English passages, 24 dialect probes, 312 multilingual cases, security fixtures. Checker priority, noise filter and spelling-recall fixes: English precision/recall/F1 0.93/0.99/0.96 → 1.00/1.00/1.00, false positives 13 → 0, suggestions 172/172, clean 85/85; German recall 0.35 → 1.00. Opt-in local Adaptive writing (off by default): accepted/dismissed counts per app, no text stored, threshold 3 with clear majority, style guide wins, delete/copy/reset entries. 9 engine-fix and 27 adaptive-safety checks pass | Regional dialect flags (Indian, Canadian, Australian English) remain; multilingual grammar beyond core packs comes from AI; adaptive UI exercised in mocked Chromium only; no comparative study (P3-2) |
| **P4** Local document workspace | Done in source + mocked Chromium UI | Write tab now has a local document library: migration from the old draft key with raw backup, search, tags, snapshots with restore and compare, export/import (plain text, Markdown, JSON backup), per-document opt-in writing log, visible limits (20,000 characters checked, 100,000 kept). 133 workspace checks pass | No rich text or DOCX; text longer than 20,000 characters is not fully checked; no sync, trash or collaboration; not exercised in the Electron shell |
| **P5** AI, Cloud, credentials and trust | Done in source + mocks; live **BLOCKED** | Worker error paths and logs no longer include provider bodies, prompts, keys, tokens, OAuth codes or Stripe messages; refunds and dispute reversals with migration `0002_billing_reversals.sql`; desktop Cloud client strict HTTPS origin and Stripe-only checkout URL; legacy base64 secrets migrate once to Electron `safeStorage` with owner-only file mode and unchanged bytes if the keystore is unavailable. Tests: Worker+Stripe 22, Cloud logging 3, desktop Cloud client 5, offline egress/caps 8, credential migration 12 | No live GitHub OAuth, Stripe Checkout/webhooks, deployed Worker/D1 or real AI provider. Refund/dispute paths need migration `0002` applied before deploy. `safeStorage` not run on real Windows/macOS keychains |
| **P6** Integration, UX and release evidence | Done | Source version 2.2.0 everywhere (packages, lockfile, extension manifests, Codex header, csproj); site and README pin Windows and extension zips to public v2.1.3, macOS zips to v2.1.0 (no macOS zips exist on v2.1.3), with SHA-256 links and zero `/releases/latest/download` links; live demo fixed so "All clear" appears only when every fix is accepted (dismiss and Add to dictionary count as ignored, never as clean; mixed and dismissed states show honest summaries; reset works); Cloud, adaptive and workspace copy updated in site, FAQs, privacy page and README (removed "aggregate analytics" wording); CHANGELOG 2.2.0 + 2.1.3; `scripts/check-versions.mjs`, `scripts/run-tests.mjs`, CI test job. Built site verified in Chromium: 40/40 checks at 1440/390/320 px, screenshots in `docs/evidence/site/`; 10/10 pinned release and checksum URLs return HTTP 200 | No 2.2.0 installer or macOS zip was built, signed or notarized (no Wine/signing keys). Site was built and previewed locally, not published |
| **P7** Expansion research | Design only | `docs/expansion/`: market and validation, Safari and mobile, optional encrypted sync, Teams and admin, document ecosystem; `ee/ROADMAP.md` separates today's `ee/` facts from planned work | No P7 feature was built, no customer contacted, no prototype tested |

## Final verification log

Run on Linux (Node v24.22.1, npm 11.19.1) from the candidate clone on
2026-12-24. Commands are from the repository root unless noted.

| Check | Command | Result | Label |
| --- | --- | --- | --- |
| Site typecheck | `npm run typecheck` | pass | VERIFIED |
| Site build + prerender | `npm run build` | pass; prerendered HTML written | VERIFIED |
| Desktop typecheck | `npm run typecheck` (`desktop/`) | pass | VERIFIED |
| Desktop build | `npm run build` (`desktop/`) | pass (main, preload, renderer) | VERIFIED |
| Version and pin check | `node scripts/check-versions.mjs` | 33 pass, 0 fail | VERIFIED |
| Offline test runner | `node scripts/run-tests.mjs` | 14 of 14 suites pass | VERIFIED / SYNTHETIC HARNESS |
| — desktop shared tests | (inside runner) `node --test desktop/shared/*.test.mjs` | 9 pass | SYNTHETIC HARNESS |
| — Cloud Worker and Stripe | `node --test cloud/worker.test.mjs cloud/stripe.test.mjs` | 22 pass (in-memory SQLite, mocked fetch) | SYNTHETIC HARNESS |
| — Cloud logging | `node --test tests/security/cloud-logging.test.mjs` | 3 pass | SYNTHETIC HARNESS |
| — desktop writing/engine | `desktop/scripts/v2-check.ts` | 32 pass (Codex header now 2.2.0) | SYNTHETIC HARNESS |
| — adaptive safety | `desktop/scripts/check-adaptive-safety.ts` | 27 pass | SYNTHETIC HARNESS |
| — workspace | `desktop/scripts/check-workspace.ts` | 133 pass | SYNTHETIC HARNESS |
| — credentials | `desktop/scripts/check-credentials.ts` | 12 pass | SYNTHETIC HARNESS |
| — native safety | `desktop/scripts/check-native-safety.ts` | 10 pass | SOURCE ONLY (static checks) |
| — pause persistence | `desktop/scripts/check-pause.ts` | 14 pass | SYNTHETIC HARNESS |
| — engine fixes | `desktop/scripts/check-engine-fixes.ts` | 9 pass | SYNTHETIC HARNESS |
| — desktop Cloud client | `tests/security/cloud-desktop.test.ts` (electron stub) | 5 pass | SYNTHETIC HARNESS |
| — egress and AI caps | `tests/security/egress.test.ts` | 8 pass (fetch intercepted, loopback mock) | SYNTHETIC HARNESS |
| — corpus evaluation | `desktop/scripts/eval-corpus.ts --no-docs --out <temp>` | report only; English 1.00/1.00/1.00, 0 false positives, 172/172 suggestions, 85/85 clean; multilingual 312 cases | VERIFIED (corpus result) |
| Extension repack | `npm run pack:extension` (`desktop/`) | 2 zips, 11 files each, version 2.2.0 (Chromium 40,827 bytes sha256 `af22dc7e…`; Firefox 40,878 bytes sha256 `91b91578…`, full values in `browser-matrix.md`) | VERIFIED (local pack) |
| Extension browser checks | `PENCRAFT_PLAYWRIGHT=/tmp/pw node tests/browser/run.mjs` | 76/76 pass, 0 failed, no uncaught page errors | VERIFIED (headless Chromium, mock bridge) |
| Built site checks | served `dist/` with `vite preview`, driven by Playwright Chromium (temporary script, not committed; rerun steps: `npm run build`, `npx vite preview --port 4173 --strictPort`, then use Playwright from `/tmp/pw/node_modules/playwright`) | 40/40 pass: demo accept/dismiss/dictionary/reset, honest "All clear" and summary states, download pins, Cloud and adaptive FAQ, privacy page text, no horizontal overflow at 390/320 px, no page errors | VERIFIED (built site in Chromium) |
| Public release URLs | `curl -sIL` on 10 pinned asset and `.sha256` URLs | all 10 return HTTP 200 (Windows v2.1.3, macOS v2.1.0, extension v2.1.3) | VERIFIED (metadata only; files not downloaded here) |
| Sidecar compile | `dotnet publish` win-x64 (.NET 8 SDK in `/tmp`) | succeeded (65,892,765 bytes, sha256 `e34acfe7…`); not started | SOURCE ONLY |
| Installed Windows app, editors, undo, screen readers | — | not run (no Windows) | NOT TESTED / BLOCKED |
| Installed macOS app, Accessibility, secure fields | — | not run (no macOS) | NOT TESTED / BLOCKED |
| Real Firefox, Edge, Safari, store install, real web apps | — | not run | NOT TESTED / BLOCKED |
| Live GitHub OAuth, Stripe Checkout/webhooks, deployed Worker/D1, real AI providers | — | not run (no accounts/authorization) | NOT TESTED / BLOCKED |
| 2.2.0 installer and macOS zips, signing, notarization | — | not built (no Wine, no signing keys) | BLOCKED (owner decision) |

## Known gaps and limits

- **P1:** sidecar restart gives up after 8 attempts; browser document UIA edge
  cases and TextPattern-only accept under assist focus are not handled; AI
  insertion has no post-insert read-back verification; nothing native was run.
- **P3:** regional dialect false positives remain documented; non-English
  grammar is limited to core deterministic rules plus Hunspell spelling;
  P3-2 same-input comparative study was not done.
- **P4:** no rich text, DOCX, sync, collaboration or trash; documents over
  20,000 characters are checked only up to the limit; workspace UI was tested
  only in a mocked Chromium render, not the Electron shell.
- **P5:** refunds, disputes and payment-intent storage need migration
  `0002_billing_reversals.sql` applied to D1 before live use; live services and
  real OS keystores were not exercised.
- **P2:** sensitive-field filtering is a heuristic; extension tests use a mock
  bridge on local fixture pages.
- **P6:** the 2.2.0 source has no installer or signed/notarized artifacts; the
  site and README keep public downloads on v2.1.3 and v2.1.0 until a 2.2.0
  release exists.
- **P7:** research and design only.

## Merge-to-live checklist (owner approval required)

Nothing below was done. Do these only after the review you plan to run.

1. Review the private clone at `pencraft-private/` on branch `candidate/2.2.0`
   (`git log --oneline main..candidate/2.2.0`, `git diff --stat main..HEAD`).
2. Re-run locally: `npm install --no-audit --no-fund --no-package-lock`,
   `npm run typecheck`, `npm run build`, `npm --prefix desktop ci`,
   `npm --prefix desktop run typecheck`, `npm --prefix desktop run build`,
   `npm --prefix desktop run fetch:assets`, `node scripts/run-tests.mjs`, and
   the browser checks with Playwright.
3. On a Windows VM and a Mac: build and test the 2.2.0 apps, run the release
   gates in `ux-and-evidence-contract.md` section 4, and sign/notarize if keys
   are available.
4. Push `candidate/2.2.0` (or a review branch) to the live repository, open a
   pull request and merge after CI passes. Do not force-push or overwrite
   `main`.
5. Tag and build release artifacts from the merged commit; publish release
   assets and their `.sha256` files; then update `src/content.ts`, `index.html`
   and the README to the new release tag (Windows and extension to the new tag,
   macOS to the latest release that actually contains macOS zips).
6. Publish the site by copying `dist/` to `gh-pages` only after the site build
   passes on the merged commit.
7. For Cloud: apply `cloud/migrations/0002_billing_reversals.sql` to D1, set
   secrets in the Cloudflare dashboard, deploy with Wrangler and test with
   Stripe test mode before any live charge. Live money movement needs explicit
   owner approval.
8. Keep rollback ready: previous release tag and assets stay immutable, and the
   site can revert to the previous `gh-pages` commit.
