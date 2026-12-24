# P7 expansion summary (design and research only)

Date: 2026-12-24. Private 2.2.0 candidate. **No P7 code was built, no customer
was contacted, nothing was deployed and no money was spent.** Everything in
this lane is research, design or a test proposal and must not be quoted as a
shipped feature.

## Documents written

| File | Purpose |
| --- | --- |
| [`../expansion/README.md`](../expansion/README.md) | Index, guardrails, current-state facts, staging and decision gates |
| [`../expansion/market-and-validation.md`](../expansion/market-and-validation.md) | Segments, jobs to be done, alternatives, hypotheses, opt-in validation experiments, missing data |
| [`../expansion/safari-and-mobile.md`](../expansion/safari-and-mobile.md) | Safari macOS/iOS extension path, iOS keyboard and Android IME constraints, proof requirements, external references |
| [`../expansion/sync-design.md`](../expansion/sync-design.md) | Optional E2EE multi-device sync: scope, threat model, keys, conflicts, lifecycle, staged prototype plan |
| [`../expansion/teams-and-admin.md`](../expansion/teams-and-admin.md) | Existing `ee/` facts, proposed admin/service phases, role matrix, test contracts, commercial readiness |
| [`../expansion/document-ecosystem.md`](../expansion/document-ecosystem.md) | Citation assistance, honest similarity limits, Word/Docs adapter options, least-privilege connectors |
| [`../../ee/ROADMAP.md`](../../ee/ROADMAP.md) | Updated to separate what exists in `ee/` today from planned, design-only work |

## What Pencraft actually has today (source facts)

- **Teams (`ee/`):** offline Ed25519 licence (organisation, seat count as
  metadata, expiry); managed policy flags for AI provider lock, updater off and
  telemetry-free; shared JSON style guide (dictionary, banned/preferred terms,
  brand-voice rules); MSI deployment notes. Build-gated by
  `PENCRAFT_TEAMS_PUBLIC_KEY`; the default desktop build uses the unavailable
  stub. No server, admin console, seat enforcement, SSO/SCIM, audit log,
  per-app policy or team analytics.
- **Cloud:** optional Worker + D1 with GitHub sign-in and Stripe test/live
  modes (source + mocked tests in this candidate; live deployment not verified
  here).
- **Core:** local-first MIT app for Windows/macOS, MV3 Chromium/Firefox
  extension with local bridge, local plain-text workspace with snapshots and
  opt-in writing log, local and optional AI writing tools.
- **Not built:** Safari extension, iOS/Android apps or keyboards, sync,
  citation finder, web-scale similarity/plagiarism, Word/Docs add-ins,
  connectors/MCP, admin service.

## Recommended staged next steps

1. **Finish the core candidate first.** P0–P6 evidence shows the app, extension
   and Cloud are the foundation; expansion work should not distract from
   release proof.
2. **Validate demand with opt-in, low-cost steps:** owner-led interviews,
   public download/issue themes, moderated task tests and Teams pilot
   conversations. No tracking added; no outreach without owner approval.
3. **Teams (if buyers exist):** harden and test the offline module (T0), then
   build the organisation/licence/policy service and admin console (T1) only
   after 3+ pilot commitments. SSO/SCIM, audit and opt-in aggregate analytics
   follow buyer requirements.
4. **Sync:** prototype a user-owned encrypted folder transport first (no
   Pencraft server); add a zero-knowledge service later only if demand and
   recovery tests justify it.
5. **Safari:** audit API/bridge gaps, then an Xcode wrapper around the existing
   extension for macOS Safari; test with the real desktop bridge before any
   store step.
6. **Document ecosystem:** start with offline citation formatting from user
   metadata and a verified quote lookup from a user-supplied source; avoid
   promising web-scale plagiarism, AI detection or Docs inline parity.
7. **Mobile (iOS keyboard / Android IME):** prototype only after Safari
   macOS works and demand is proven; budget for memory limits, full-access and
   store-review constraints.

## Decision points for the owner

- First buyer: individuals or small organisations?
- Teams: offline licence + MDM only, or hosted admin/identity service?
- Is customer research allowed, and with what time budget?
- Next platform after Windows/macOS: restore macOS artifacts, Safari, or sync?
- Budget for a paid Teams pilot and for any hosted sync/admin infrastructure.

## External references used

Apple documentation for Safari web extensions, Safari web extension
packaging/distribution, custom keyboard open access and keyboard creation;
Android input-method documentation; a third-party developer report on keyboard
memory limits (labelled as such). All links are listed in
`safari-and-mobile.md`. No competitor code, assets or private data was used.
