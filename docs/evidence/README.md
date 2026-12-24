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

## P0 baseline and contracts

| File | What it records |
| --- | --- |
| [`manifest-2026-12-24.md`](manifest-2026-12-24.md) | Pinned refs (`main` `287478c`, tag `v2.1.3` `7902362`, merge commit `57538de`, baseline candidate `463ddd7`), release assets and SHA-256 values, environment/tool versions, source-to-release mapping, baseline checks and known discrepancies, prior REA facts. |
| [`../grammarly-scope-matrix.md`](../grammarly-scope-matrix.md) | All 190 Scope IDs reconciled against the merged candidate source (25 Built, 71 Partial, 89 Not built, 5 N/A at baseline), with a “Reconciled 2026-12-24” change list and updated verification limits. |
| [`data-flow-and-privacy.md`](data-flow-and-privacy.md) | Trust boundaries, interfaces, data classes, storage locations, network egress table, user controls, privacy threat model and gaps. |
| [`ux-and-evidence-contract.md`](ux-and-evidence-contract.md) | Supported platform matrix, evidence labels, release gates, UX/accessibility contract, allowed vs forbidden claims, conditions before merging to live. |

## Phase evidence (parallel workers)

These files are produced by the separate phase workers. If a file is not
present when you read this, treat that area as source-only / not tested and do
not cite it. The lead updates this index at final integration.

| Expected file | Phase | Covers |
| --- | --- | --- |
| `benchmark.md`, `qa-corpus.md` | P3 / P0 corpus | Reproducible English corpus (200+ passages, gold annotations, negative controls), evaluation method, precision/recall/F1, latency, limitations. |
| `multilingual.md` | P3 | Spelling/grammar proof for the six bundled languages and unsupported-language fallback; native review status. |
| `browser-matrix.md`, `extension-permissions.md` | P2 | Chromium unpacked-extension harness results, bridge protocol, permission/content-script audit, onboarding diagnostics; Firefox/Edge/Safari status. |
| `cloud-test-evidence.md`, `credential-review.md` | P5 | Worker/Stripe mocked tests (test/live modes, sign-in, credits, webhooks, 402/429, reconciliation), credential storage and legacy migration review, egress/canary checks. |
| `workspace.md` | P4 | Local document workspace work (migration, search, snapshots, export, provenance), tests and limits. |
| `native-source-review.md` | P1 | Windows UIA sidecar and macOS JXA source review against the plan checklist, compile status, installed-behavior blockers. |
| Adaptive voice evidence (name chosen by the P3 worker; see this index when updated) | P3 | Opt-in accepted/dismissed learning, rewrite fact-preservation guard, tests and limits. |
| `../expansion/` docs | P7 | Customer/market map, Safari/mobile feasibility, optional encrypted sync design, Teams roadmap boundaries. Sources are cited; no claimed builds. |

## Baseline checks (for reference)

At baseline `463ddd7` on 2026-12-24:

- `npm run typecheck` and `npm run build` pass for the site (root) and desktop
  (`desktop/`), with the Cloud section prerender fix included.
- `node --test desktop/shared/*.test.mjs`: 9 pass, 0 fail.
- `node --test cloud/stripe.test.mjs`: 6 pass, 0 fail (in-memory SQLite, mocked
  fetch).
- Desktop `scripts/v2-check.ts`: 30 pass, 2 fail — both failing checks assert a
  stale Codex `version` header of `2.1.1` while the engine sends `2.1.3`.
- `desktop/scripts/smoke.ts` is exploratory and not deterministic (downloads a
  language pack over the network and needs a local LLM on `127.0.0.1:3940`).
- Extension packing: `npm run pack:extension` produces local Chromium and
  Firefox ZIPs from `extension/`.

See [`manifest-2026-12-24.md`](manifest-2026-12-24.md) for exact commands,
outputs, release asset hashes and the list of untested platforms.

## Ownership / privacy

- Evidence uses synthetic text only. No real user writing, credentials, OAuth
  grants, card data or production secrets were used.
- No Cloud deployment, Stripe charge, release upload, `git push` or site
  publish was performed from this candidate. Those remain owner-approved steps.
