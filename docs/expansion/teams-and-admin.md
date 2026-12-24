# Teams policy and admin roadmap

Status: **design only.** The existing `ee/` module is a small offline licence,
policy and shared-style-guide implementation. No admin console, seat service,
SSO, SCIM, analytics or audit log exists. Everything proposed below needs
owner approval, a build and tests before it can be claimed.

## What exists today (source facts)

| Piece | File | What it actually does | Limits |
| --- | --- | --- | --- |
| Licence key | `ee/teams.ts` `readLicense` | Verifies an Ed25519 signature over a base64url JSON payload with `organization`, `seats` (positive integer) and `expiresAt` (future ISO date); max key length 8,192 | Expiry checked locally against the system clock; no server, no revocation list, no renewal flow; seat count is metadata only and is not enforced |
| Build switch | `desktop/scripts/build-main.mjs` | When `PENCRAFT_TEAMS_PUBLIC_KEY` is set, bundles `ee/teams.ts` as the Teams module and defines `PENCRAFT_TEAMS_KEY`; otherwise the stub `desktop/electron/teams.ts` returns unavailable | Teams edition is a separate build, not in the MIT core build |
| Managed policy | `ee/teams.ts` `readPolicy` | Windows: reads `HKLM\SOFTWARE\Policies\Pencraft` (64-bit) via `reg query`. macOS: `plutil` reads `/Library/Managed Preferences/com.pencraft.desktop.plist`. Fields: `AiProvider` (`offline`, `light`, `custom`, `account`), `TelemetryFree`, `DisableUpdater`, `StyleGuideUrl`, `TeamsLicense` | Policy is read once when the Teams module initialises at app startup; docs say restart after policy changes; only these fields; no per-app policy, no admin UI |
| Shared style guide | `ee/teams.ts` `readGuide` | Loads JSON from an HTTPS URL or absolute local path (256 KiB cap, 5 s fetch timeout, no redirects) with `dictionary`, `bannedTerms`, `preferredTerms` and `brandVoiceRules`; builds literal case-insensitive phrase rules and dictionary words | Literal terms only, no regex; 1,000 entries each; errors fall back to empty; cached in `teams.json` (mode 0600) together with the licence key; no versioning/approval flow |
| Enforcement in the app | `desktop/electron/main.ts` | Locks AI provider selection, disables update checks/install and blocks updater actions, applies the shared dictionary and style-guide issues, adds `telemetryFree` to `TeamsInfo` | `telemetryFree` is reported in state; local insights collection is not fully disabled by it in source today (verify before claiming) |
| Documentation | `ee/ROADMAP.md`, `ee/docs/deploy.md`, `ee/LICENSE` | MSI build notes, silent install with Intune/GPO, policy values, offline activation format | No admin service, no certification, no support SLA |
| Planned interfaces | `ee/roadmap.ts` | Placeholder TypeScript interfaces for `AdminConsole.getOrganization`, `OrganizationIdentity.startSso`/`provisionMember`, `UsageAnalytics.getUsage` | Interfaces only; no implementation |

Commercial boundary: code in `ee/` is under the Pencraft Commercial License
(visible for review, evaluation allowed, production use needs a paid key;
redistribution needs written permission). Code outside `ee/` stays MIT.

## What buyers of team features usually need

The exact list must come from buyer conversations (see
`market-and-validation.md`). Typical requirements in this category:

1. Buy and renew seats without manual key emails forever.
2. Invite/remove members and deactivate leavers quickly.
3. Control which AI provider or local-only mode is allowed.
4. Publish a shared style guide/brand voice, with an owner/approver and a
   preview of what will be flagged.
5. Deploy through MDM (MSI/PKG, managed policy) without user action.
6. See only opt-in aggregate usage; never collect document text or keystrokes.
7. Answer security reviews: data flows, storage, access control, audit trail,
   deletion/export, vulnerability contact.

## Proposed roadmap

### Phase T0 — Harden and prove the existing offline module

No new backend. Make today's behaviour trustworthy and testable.

- Test contract for licence verification: valid, tampered payload, bad
  signature, expired, wrong key type, oversized key, missing fields, clock
  rollback handling (state limitation).
- Policy parsing: Windows registry and macOS plist fixtures; precedence
  `managed policy > manual activation > defaults`; invalid values ignored;
  restart requirement documented; `StyleGuideUrl` failure behaviour.
- Style guide validation: structure, limits, invalid JSON, huge files,
  redirects, TLS failure, local path checks; confirm the guide cannot inject
  code or bypass the 80-issue cap.
- Make `telemetryFree` actually stop local insights/adaptive recording when
  set (currently the flag is exposed; verify and implement if missing).
- Document that `seats` is informational and offline licences expire locally.
- Security review of `ee/teams.ts` file writes (atomic rename, 0600, symlink
  behaviour) and HTTPS fetching.

Estimate: small (days to 2 weeks). Gate: Teams pilots can start with signed
offline licences and MDM policy if buyers accept manual renewal.

### Phase T1 — Lightweight organisation and licence service

Paid, optional, separate from core. Minimal admin needed to sell and manage
seats.

- **Organisation model:** org ID, name, billing contact, plan, seat limit,
  licence term, status (active, past due, suspended), region/notes.
- **Members and seats:** invite by email/OIDC; roles; activate/deactivate;
  seat counting; device binding (optional: user may use up to N devices).
- **Licence issuance and renewal:** short-lived signed licence bundles
  (Ed25519, current format compatible) fetched by the desktop via browser
  OIDC PKCE sign-in or delivered by policy. Offline grace period (for example
  14 days) so checking works without network.
- **Policy bundles:** signed, versioned JSON containing today's flags plus
  `pausedApps`, allowed/blocked apps, `localOnly` policy, brand style guide
  and future writing defaults. Desktop downloads, verifies signature, caches
  last good bundle, and keeps working offline until expiry.
- **Admin console:** web UI for org, members, seats, licence, style guide
  (edit, preview, publish, history, rollback), policy bundle versions, audit
  log view.
- **Audit log:** who changed what and when (metadata only, no document text):
  licence issued/renewed/revoked, member invited/removed/role changed, policy
  published/rolled back, style guide published, sign-in failures.
- **Role matrix (proposal):** Owner (billing, delete org, all), Admin
  (members, policy, guides), Editor (style guides and drafts), Member (uses
  app), Auditor (read-only audit/usage). Enforce on every API; test cross- org
  access.
- **Identity:** OIDC first (for example GitHub/Google/Microsoft), SAML only if
  a buyer requires it; SCIM 2.0 for member provisioning/deprovisioning after
  OIDC is stable. Deprovisioning must revoke sessions and future licence
  renewal; offline devices keep cached policy until bundle expiry.

Estimate: medium (roughly a quarter of focused work for a small team,
estimate). Requires backend hosting, security review and legal/privacy terms.

### Phase T2 — Teams analytics (opt-in and aggregate only)

Only if pilot buyers require it and accept the privacy design.

- **Explicit opt-in** at org and user level; no collection when disabled;
  existing local-only default remains.
- **Aggregate counters only:** active seats, checks run, fixes accepted, AI
  actions, by day/category. No document text, no prompts, no keystrokes, no
  per-user writing samples, no location. Minimum group size (for example 5)
  before showing a slice; no covert employee monitoring; user-visible notice.
- Collection and upload happen from the app only to the org's endpoint, with
  org/user ids pseudonymised; retention window and deletion path documented.
- `telemetryFree` policy overrides and stops upload and local collection.

### Phase T3 — Policy depth

- Per-app policy: allow/block lists, forced pause, default pause for specified
  processes; validate policy schema and fail safe (unknown app names do not
  crash).
- Writing defaults: organsation preferred terms, banned terms, brand tones,
  preferred dictionary, writing goal; merge order `managed policy > org guide
  > user style guide > learned preferences` (manual user guide may be locked
  by policy if the org chooses).
- Auto-update channels controlled by org; release channel pinning.
- macOS PKG/notarized builds and signed Windows installers (blocked: no
  signing certificates in this sandbox; owner decision).

## Architecture and licensing boundaries

- Keep the MIT core independent: the desktop app must still run and check
  offline with no org, licence, network or Teams code. `ee/teams.ts` stays
  build-gated; admin backend and console code belong under `ee/` or a separate
  private repository.
- Desktop evaluates policy locally. Server only issues signed bundles, manages
  accounts/billing and stores audit/aggregate data. No document content goes
  to the admin service by default.
- Signed bundles reuse the Ed25519 approach; include key ID, version, issued
  at, expiry, org ID and payload hash. Desktop refuses expired/tampered
  bundles and falls back to the last valid cached bundle until its expiry.
- Cloud and Teams are separate optional products; do not make Teams depend on
  Cloud or vice versa. Both remain off unless configured.
- Privacy terms, DPA and subprocessor list are required before selling to
  organisations. Do not claim SOC 2, ISO 27001, HIPAA or similar certifications
  — none exist.

## Test contracts (must pass before release)

| Area | Required tests |
| --- | --- |
| Licence | Signature verify, tamper, expiry, wrong key, clock skew/rollback, renewal, revoke, device limit |
| Policy | Registry/plist fixtures, precedence, invalid values, offline cache, expiry, rollback, fail-safe, per-app allow/block, pause |
| Style guide | Schema validation, limits, literal matching, case, dictionary merge, publish/rollback, fetch failure, no code execution |
| Roles and isolation | Permission matrix for every endpoint/action; tenant A cannot read or change tenant B; IDOR attempts; seat limits |
| SSO/SCIM | OIDC state/nonce/PKCE, callback errors, session expiry, SCIM create/update/deactivate, duplicate emails, deprovision revokes access |
| Audit | Every admin/write action logged with actor/time/org; no document content in logs; log export access control |
| Analytics (if built) | Off means zero upload; aggregate-only schema; minimum group size; opt-out; retention delete; no text fields |
| Lifecycle | Install, activate via policy, policy update, offline use, renew, expiry, uninstall with data kept/deleted, machine transfer |
| Accessibility | Admin console keyboard/focus/contrast/screen-reader checks; desktop settings unchanged |

All tests use synthetic org data and local mocks; no real customer data or
production credentials.

## Commercial readiness checklist

- Signed installers and notarized macOS build (blocked: certificates/Apple
  account; owner decision).
- Security questionnaire answers and architecture diagram.
- Privacy notice, DPA, subprocessor list, retention/deletion policy.
- Pricing, order form, licence terms, refund/cancellation process.
- Support channel and response expectations.
- Procurement and pilot success criteria.
- Honest documentation of offline limits, seat metadata versus enforcement,
  and what is not certified.

## Open questions for the owner

- Is the first Teams offer offline-only (licence key + MDM policy), or should
  the admin service be built before selling?
- What identity providers must be supported first (Microsoft Entra ID, Google
  Workspace, GitHub, generic OIDC, SAML)?
- Is seat counting per named user, per active device or per organisation?
- Should the org be able to lock the AI provider to `offline`? Should users be
  able to keep personal settings alongside policy?
- Who owns billing, refunds, support and data-processing agreements?
