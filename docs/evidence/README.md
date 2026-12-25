# Pencraft candidate evidence

This folder holds the evidence for the private 2.2.0 candidate build of
Pencraft (2026-12-24). It records what was verified, how, and what was not. It
is **not** a release announcement and it grants no permission to deploy, spend
or publish.

**Working rules**

- The private clone lives only in this chat workspace; nothing here was pushed
  to the live repository, deployed or published.
- Every claim carries a label: **VERIFIED** (observed here, with command and
  result), **SOURCE ONLY** (read in the source, not run as installed software),
  **SYNTHETIC HARNESS** (Node/browser test with mocks or sample text),
  **NOT TESTED**, or **BLOCKED** (needs hardware/OS/keys/accounts/owner
  decision).
- A source-only or synthetic result is never written up as installed-app proof.
  Live OAuth, live Stripe payments, live Cloud deployment, Windows/macOS
  installed tests, code signing and Firefox/Edge/Safari runs were not performed.

## Start here

| File | What it records |
| --- | --- |
| [`execution-summary.md`](execution-summary.md) | P0–P7 status table, final verification log for the candidate head, blockers, known gaps and owner-only merge-to-live steps. |
| [`manifest-2026-12-24.md`](manifest-2026-12-24.md) | Pinned refs (`main` `287478c`, tag `v2.1.3` `7902362`, merge `57538de`, baseline candidate `463ddd7`), release assets and SHA-256 values, environment/tool versions, baseline checks. |
| [`../grammarly-scope-matrix.md`](../grammarly-scope-matrix.md) | All 190 Scope IDs reconciled against the merged candidate source (25 Built, 71 Partial, 89 Not built, 5 N/A at baseline), with change list and verification limits. |
| [`data-flow-and-privacy.md`](data-flow-and-privacy.md) | Trust boundaries, interfaces, data classes, storage locations, network egress table, user controls, privacy threat model and gaps. |
| [`ux-and-evidence-contract.md`](ux-and-evidence-contract.md) | Supported platform matrix, evidence labels, release gates, UX/accessibility contract, allowed vs forbidden claims, conditions before merging to live. |

## Phase evidence

| File | Phase | Covers |
| --- | --- | --- |
| [`qa-corpus.md`](qa-corpus.md) | P0 / P3 | Reproducible QA corpus: 223 English passages (138 with issues, 85 clean controls), 24 regional dialect probes, 312 multilingual cases (6 languages, 52 each), security fixtures. |
| [`benchmark.md`](benchmark.md) | P3 | Methodology and latest corpus results: English precision 1.00, recall 1.00, F1 1.00; 172/172 suggestions matched; 85/85 clean passages still clean; latency. |
| [`multilingual.md`](multilingual.md) | P3 | Six bundled languages and unsupported-language fallback, detection and spelling/grammar results, native-review limits. |
| [`engine-fixes.md`](engine-fixes.md) | P3 | Checker priority, noise-filter and spelling-recall changes made from the baseline corpus results, with before/after numbers and remaining dialect limits. |
| Adaptive voice evidence (see [`execution-summary.md`](execution-summary.md) and `desktop/scripts/check-adaptive-safety.ts`) | P3 | Opt-in accepted/dismissed learning, rewrite fact-preservation guard, 27 checks. No separate phase file was written by the worker; the code, script and summary cover it. |
| [`browser-matrix.md`](browser-matrix.md), [`extension-permissions.md`](extension-permissions.md) | P2 | Chromium unpacked-extension harness results (76/76), bridge protocol, permission/content-script audit, onboarding diagnostics, zips repacked at version 2.2.0, Firefox/Edge/Safari status. |
| [`browser/`](browser/) | P2 | Screenshots of the rendered extension UI from the headless Chromium run. |
| [`workspace.md`](workspace.md), [`workspace-ui.png`](workspace-ui.png) | P4 | Local document workspace: migration, search, tags, snapshots, export/import, writing log, 133 checks, limits (20,000-character check window, no rich text/DOCX). |
| [`cloud-test-evidence.md`](cloud-test-evidence.md) | P5 | Worker/Stripe mocked tests (test/live modes, sign-in, credits, webhooks, 402/429, refunds and dispute reversals), migration `0002_billing_reversals.sql`, reconciliation, gaps. |
| [`credential-review.md`](credential-review.md) | P5 | Credential storage, legacy base64 to `safeStorage` migration, 12 checks, desktop Cloud client, offline egress/cap canaries. |
| [`native-source-review.md`](native-source-review.md) | P1 | Windows UIA sidecar and macOS JXA source review, source fixes, sidecar compile status (win-x64, not run), installed-behavior blockers. |
| [`pause-persistence.md`](pause-persistence.md) | P1 | Persistent one-hour pause: settings fields, timer restore, tray remaining time, expiry clear, 14 checks. |
| [`site/`](site/) | P6 | Screenshots of the built website at 1440, 390 and 320 px plus the privacy page; runtime checks recorded in `execution-summary.md`. |
| [`../expansion/`](../expansion/), [`expansion-summary.md`](expansion-summary.md) | P7 | Customer/market map, Safari/mobile feasibility, optional encrypted sync design, Teams roadmap boundaries, document ecosystem. Sources are cited; no claimed builds. |

## Final checks (for reference)

See [`execution-summary.md`](execution-summary.md) for the exact commands and
outputs on the final candidate head. In short:

- Site and desktop typechecks and builds pass.
- `node scripts/run-tests.mjs`: 14 of 14 suites pass (check-versions 33,
  desktop shared 9, Cloud Worker/Stripe 22, Cloud logging 3, v2-check 32,
  adaptive safety 27, workspace 133, credentials 12, native safety 10, pause
  persistence 14, engine fixes 9, desktop Cloud client 5, egress 8, corpus
  evaluation report).
- `PENCRAFT_PLAYWRIGHT=/tmp/pw node tests/browser/run.mjs`: 76/76 checks pass
  and extension zips are repacked at 2.2.0.
- Built site checked in Chromium at 1440/390/320 px: 40/40 checks pass; all ten
  pinned public release asset and checksum URLs return HTTP 200.

## Ownership / privacy

- Evidence uses synthetic text only. No real user writing, credentials, OAuth
  grants, card data or production secrets were used.
- No Cloud deployment, Stripe charge, release upload, `git push` or site
  publish was performed from this candidate. Those remain owner-approved steps.
