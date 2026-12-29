# P7 expansion: research and design

Status: **design and research only** (private 2.2.0 candidate, 2026-12-24).
Nothing in this folder is a shipped feature. No P7 code was built, no customer
contact was made, no deployment happened and no money was spent.

This folder covers the P7 lane of the execution plan: customer need and market
validation, Safari and mobile feasibility, optional encrypted multi-device sync,
Teams policy and admin, and document-ecosystem integrations. It also records
what already exists in the repository today so plans do not overclaim.

## Guardrails used for every proposal

1. The MIT-licensed core outside `ee/` stays free, open and usable without an
   account, a server or telemetry. Built-in checking stays local and offline.
2. Commercial work stays clearly separate under `ee/` and the Pencraft
   Commercial License; it must not be required for core writing checks.
3. Everything new is opt-in, with visible controls for export, deletion and
   turning it off. No hidden typing capture, no covert employee monitoring.
4. No competitor proprietary code, assets or private data. Public product
   documentation may be cited; behaviour is implemented independently.
5. Claims follow evidence. Source, prototype, real-device proof and store
   approval are separate labels. No launch, price, outreach or spend without
   the owner's explicit approval.

## What exists today (source facts)

| Area | Today in the repository | Label |
| --- | --- | --- |
| Core app | Electron desktop app for Windows and macOS; Windows UIA sidecar, macOS JXA watcher; local Harper/Hunspell checks; Light AI on CPU; optional BYO model/key/account sign-in; Write tab with a local plain-text workspace (migration, snapshots, export, opt-in writing log) | Built; installed Windows/macOS behaviour not tested here |
| Browser extension | MV3 Chromium and Firefox builds; local bridge to `127.0.0.1` with a per-install token; snippets, per-site off, protected-field filtering | Built; Chromium verified in a harness; Firefox/Edge/Safari not run |
| Cloud | Optional `cloud/` Worker + D1 + Stripe test/live modes; GitHub sign-in; credit packs default to 500 credits for $5 and 2,500 for $20 in source; site Cloud section | Source + mocked tests; live deployment not verified here |
| Teams (`ee/`) | Ed25519-signed offline licence key with `organization`, `seats` (metadata only), `expiresAt`; managed policy from Windows registry or macOS managed plist (`AiProvider`, `TelemetryFree`, `DisableUpdater`, `StyleGuideUrl`, `TeamsLicense`); shared JSON style guide (dictionary, banned terms, preferred terms, brand-voice rules); MSI deployment notes | Source only; commercial licence; no server, admin console, SSO/SCIM, seat enforcement, audit log or team analytics |
| Expansion interfaces | `ee/roadmap.ts` has three placeholder interfaces (`AdminConsole`, `OrganizationIdentity`, `UsageAnalytics`); `desktop/electron/teams.ts` is the unavailable stub when built without a Teams key | Placeholder only |
| Site | Static product site, FAQ, comparison, privacy page, Cloud section | Built and prerendered |

## Documents in this folder

| File | Covers |
| --- | --- |
| [`market-and-validation.md`](market-and-validation.md) | Customer segments, jobs to be done, alternatives, hypotheses, low-cost validation experiments and missing data. No interviews or surveys were run. |
| [`safari-and-mobile.md`](safari-and-mobile.md) | Safari web extension path, iOS/iPadOS extension and keyboard constraints, Android IME constraints, proof requirements and anti-claims. |
| [`sync-design.md`](sync-design.md) | Optional local-first end-to-end encrypted multi-device sync: scope, threat model, keys, conflict handling, lifecycle, staged prototype plan. |
| [`teams-and-admin.md`](teams-and-admin.md) | What `ee/` does today versus a proposed admin/policy roadmap, role matrix, test contracts and commercial boundaries. |
| [`document-ecosystem.md`](document-ecosystem.md) | Citation assistance with verified sources, honest similarity limits, Word/Docs adapter options, least-privilege connectors. |

A short index and decision summary is in
[`../evidence/expansion-summary.md`](../evidence/expansion-summary.md).

## Recommended order and decision gates

The plan says to prioritise customer need over feature-for-feature parity. The
order below keeps investment small until a gate is passed. Gates are proposals
for the owner to set, not commitments.

| Stage | Work | Pass gate before the next stage | Estimate |
| --- | --- | --- | --- |
| 0. Now | Finish and review the core candidate (P0–P6): offline checks, workspace, browser harness, Cloud tests, honest docs | Core release proof is ready; known failures are fixed or recorded | Already in this candidate |
| 1. Teams, offline-first | Harden the existing `ee/` licence and policy module with a real test contract; document seat metadata and renewal | At least 3 target organisations agree to a paid pilot or letter of intent after owner-led conversations | Small (weeks) |
| 2. Teams admin MVP | Org/seat/licence service, policy bundles, brand style guide admin, audit log, role matrix; SSO/SCIM only after the MVP is proven | Pilot feedback shows admin setup and seat management are the blockers, not checker features | Medium (1–2 quarters, estimate) |
| 3. User-owned encrypted sync | Encrypted container plus a user-chosen folder (iCloud Drive, OneDrive, Dropbox, Syncthing, NAS) prototype on two machines | 5+ target users confirm multi-device writing is a top-3 pain; conflict and recovery tests pass | Medium (estimate) |
| 4. Safari on macOS | Xcode wrapper around the existing extension using Apple's packager; verify local bridge and protected fields in Safari | Real macOS Safari tests pass; users on Safari ask for it; App Store path is acceptable | Small–medium (estimate) |
| 5. Document ecosystem slices | Offline citation formatting from user metadata; optional verified quote lookup from a user-supplied URL; Word add-in research | Users ask for citations or Word integration more than other features; privacy review passes | Small for first slice; large for add-ins |
| 6. Mobile | iOS Safari extension and iOS keyboard / Android IME prototypes only after stages 1–4 | Real-device prototypes meet memory, privacy and store requirements; demand is proven | Large (estimate) |

## Open owner decisions

- Which buyer is first: individuals (free core plus Cloud credits) or small
  organisations (paid Teams)?
- Is Teams sold as a local, offline-managed module, or with a hosted admin
  console and identity provider? The second needs a backend, SSO/SCIM work and
  data-processing terms.
- May the owner run customer interviews and pilot conversations? This lane did
  not contact anyone.
- Which platforms are in scope for the next release: Windows-only again,
  macOS builds restored, Safari, or mobile?
- What is the budget and time box for a paid pilot before building an admin
  service?

All effort ranges in this folder are engineering estimates, not delivery
promises. No pricing, conversion, retention or willingness-to-pay numbers were
measured.
