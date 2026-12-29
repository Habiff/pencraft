# Changelog

## 2.2.0

Public release on GitHub (Windows installer and browser extension zips; macOS zips remain on v2.1.0). The Windows installer is not code-signed; the in-app updater verifies the published SHA-256 before installing.

### Built-in checks and language quality

- Reworked checker priority and noise filters: filler words, prose fragments, domain words and repeated words no longer raise false fixes in running prose; fixed real recall gaps in English spelling and grammar rules.
- English benchmark on the QA corpus improved from precision 0.93 / recall 0.99 / F1 0.96 to 1.00 / 1.00 / 1.00 (13 false positives to 0, 172 of 172 suggestions matched, 85 of 85 clean passages still clean). German recall improved from 0.35 to 1.00. Regional dialect flags (Indian, Canadian, Australian English) remain documented limits.
- Added 223 English passages with gold annotations, 85 clean negative controls, 24 dialect probes and 312 multilingual cases (6 languages, 52 per language) under `tests/corpus/`, plus `desktop/scripts/eval-corpus.ts` to reproduce the results.
- Added opt-in **Adaptive writing** (off by default, stored on this PC only): counts accepted and dismissed fixes per app without storing text; after three matching decisions with a clear majority, an accepted fix guides AI rewrites in that app and a repeatedly dismissed suggestion is hidden there. Settings can delete one entry, copy the learned data as JSON or reset it. The style guide takes priority.

### Native field safety (source changes; installed behavior not tested)

- Windows UI Automation sidecar: skip password, card, OTP and other credential fields; clear text from disabled fields.
- macOS watchers and clipboard helper: skip secure and read-only fields; verify the field key before replacing text; read back the value after a fix before reporting success.
- Updater: download and redirect hosts must stay on GitHub hosts before the SHA-256 check and install.
- Timed pauses (one hour) now survive app restarts: the pause is saved to settings, the timer is restored, the tray shows the remaining time and an expired pause clears itself.

### Browser extension

- Exclude sensitive fields (password, one-time-code, card numbers, CVV, passcode, read-only and disabled inputs) by type, autocomplete, name and placeholder; their text never reaches the local bridge.
- Stabilise the snippet picker while typing; popup now shows version, runs diagnostics without leaking the token, and tells a wrong token apart from a missing desktop bridge using the `/health` probe.
- Background accepts messages only from extension pages.
- 76 headless Chromium checks added under `tests/browser/` (unpacked extension against a mocked local bridge).

### Write tab and local document workspace

- Write tab is now a local document library: several documents with search and tags, snapshots with restore and compare, export and import (plain text, Markdown, JSON backup), an opt-in local writing log per document, and visible limits (20,000 characters checked, 100,000 kept).
- 140 workspace checks added; UI exercised in a mocked Chromium harness only.
- Simultaneous windows: a stale window can no longer overwrite newer drafts. Workspace saves carry a revision; a save based on an older revision is detected and merged, keeping the newer drafts in place and preserving the stale window's differing edits as clearly named conflict copies. A window with no unsaved edit also adopts a newer library saved by another window.

### AI, Cloud and credentials

- Pencraft Cloud Worker: refund and dispute reversal handling with a new migration `0002_billing_reversals.sql`; payment intent stored; error paths and logs no longer include provider bodies, prompts, keys, tokens, OAuth codes or Stripe error messages.
- Desktop Cloud client: strict HTTPS origin checks, checkout opens only `https://checkout.stripe.com`, PKCE sign-in polling hardened.
- Credential migration: legacy base64 secrets in `settings.json` upgrade once to Electron `safeStorage` encryption, owner-only file mode, unchanged bytes if the keystore is unavailable, no plaintext or temp files left behind.
- Tests: 22 Cloud Worker/Stripe tests, 3 Cloud logging tests, 5 desktop Cloud client checks, 8 offline egress/cap checks and 12 credential migration checks. All use mocks or in-memory SQLite; no live OAuth, Stripe payment or deployed Worker was run.

### Site, documentation and tooling

- Website content now matches the real releases: Windows installer and extension zips pinned to v2.2.0, macOS zips pinned to v2.1.0 (the latest release with macOS builds), SHA-256 links added, Cloud and adaptive learning covered in the comparison, FAQs and privacy page, and the "aggregate analytics" wording removed from the privacy page.
- Interactive demo now tracks accepted and dismissed fixes separately: "All clear" appears only when every fix is accepted; a dismissed fix shows a review summary with the remaining count. Reset works at any time after a change.
- Added `README` and `CHANGELOG` updates, `scripts/check-versions.mjs`, `scripts/run-tests.mjs` and a CI test job.
- Added evidence in `docs/evidence/` (`execution-summary.md`, manifests, privacy map, benchmark, browser matrix, Cloud/credential review, native review, pause persistence, engine fixes, workspace) and expansion design docs in `docs/expansion/` for Safari, mobile, optional sync, Teams and document formats. These are research and design only; none of those features were built.

### Known limits in this candidate

- Installed Windows and macOS behavior, real editors, screen readers and performance were not tested (Linux sandbox only).
- The Windows installer is unsigned (SmartScreen may warn). No macOS zip was built for 2.2.0; macOS downloads remain v2.1.0.
- Live GitHub OAuth, live Stripe Checkout/webhooks, deployed Cloud Worker/D1 and real AI providers were not tested.
- Firefox, Edge and Safari were not run; the Safari build, mobile apps, sync and rich-text/DOCX support are designs only.

## 2.1.3

Public release on GitHub. Release source includes the Cloud production source and extension sentence fix-all with ghost/placeholder text exclusion.

- Pencraft Cloud: GitHub sign-in and credit packs (500 credits for $5, 2,500 credits for $20 in the current Cloud configuration), Stripe Checkout and webhooks.
- Browser extension: fix every suggestion in a sentence in one click; ignore ghost/placeholder text in contenteditable fields.
- Author byline updates and Cloud section on the website.

## 2.1.1 (not released as a separate tag)

- Show the leaf pen in supported empty fields and reveal settings on hover.
- Move the bubble away from short fields and remember its position per app or site.
- Preview drafts before insertion and check the focused Windows field before pasting.
- License the desktop app, browser extension and site under MIT, including commercial use.
- Document Pencraft Cloud credits and the commercial license for Pencraft Teams.
- Update site copy, extension metadata and package versions to reflect the open-source core.

### Writing and recovery

- Undo the last correction, clear, or AI insertion before typing again.
- Keep newer draft edits when an earlier rewrite arrives. Oversized edits now show a warning instead of cutting off text.
- Save draft changes without a delay and warn when local storage fails.

### Optional integrations under review

- Add GitHub sign-in, a credit balance and Stripe test checkout for configured Cloud installations.
- Add offline Teams activation, shared writing rules and managed settings for builds with a verification key.
- Keep saved AI credentials tied to their original endpoint.
