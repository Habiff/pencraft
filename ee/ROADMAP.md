# Pencraft Teams roadmap

Pencraft Teams is a separate commercial module for company features. It is
visible for review under the [Pencraft Commercial License](LICENSE); the
MIT-licensed core outside `ee/` stays free and does not require Teams.

## Available in `ee/` today (source only, no server)

- Offline Ed25519-signed licence key with organization name, seat count
  (metadata only; not enforced) and expiry date.
- Managed policy on Windows (`HKLM\SOFTWARE\Policies\Pencraft`) and macOS
  (`/Library/Managed Preferences/com.pencraft.desktop.plist`): lock the AI
  provider, disable the in-app updater, mark telemetry-free, and point to a
  shared style guide.
- Shared JSON style guide (dictionary, banned terms, preferred terms,
  brand-voice rules) loaded from a managed HTTPS URL or local path, with size
  and entry limits.
- MSI deployment and silent-install notes in [`docs/deploy.md`](docs/deploy.md).

Not available today: admin console, organisation/seat service, seat
enforcement, SSO/SCIM, per-app policy, audit log, role management, team usage
analytics and revocation. `roadmap.ts` holds placeholder interfaces only.

## Planned (design only — see repository `docs/expansion/teams-and-admin.md`)

1. **Harden the offline module:** test contract for licence, policy and style
   guide; make the telemetry-free flag stop local activity counters; document
   offline limits.
2. **Organisation and licence service:** members, roles, seats, signed licence
   and policy bundles, OIDC sign-in, audit log; optional SSO/SAML and SCIM for
   directory provisioning and deprovisioning.
3. **Admin console:** manage members, licences, style guides and brand tones
   with versioning, preview and rollback.
4. **Opt-in aggregate analytics only:** no document text, prompts or
   keystrokes; minimum group size; turned off by policy.
5. **Per-app policy:** allow/block lists, default pause and AI provider lock;
   signed policy bundles with offline cache and expiry.

Commercial boundaries:

- New organisation services, admin consoles and enterprise integrations stay
  in `ee/` or a separate private repository under the commercial licence.
- The desktop app must keep working offline without Teams; the MIT core is
  never gated by a Teams licence key.
- Signed installers, notarization, a DPA, privacy terms and security
  questionnaires are prerequisites for selling to organisations. No
  certifications exist today.

The [service interfaces](roadmap.ts) describe initial contracts for future
work; they are not implemented.
