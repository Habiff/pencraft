# Pencraft candidate: UX and release evidence contract

Status: P0 contract for the private 2.2.0 candidate (2026-12-24). This file
states what Pencraft supports, how evidence is classified, what must be true
before anything is called released, and what claims the team must not make.

## 1. Product positioning and non-negotiables

**Positioning:** “A writing assistant that works where you write, keeps
built-in checking on your computer, and lets you choose the AI.”

- The core is free and source-available under the MIT License (`LICENSE`).
  Pencraft Teams is a separately licensed commercial module under `ee/`.
  Third-party components keep their own licenses.
- Built-in checking runs locally (Harper for English, Hunspell packs plus
  deterministic rules for other languages, local clarity/style rules). It
  needs no account, no network and no subscription.
- Optional AI is the user's choice: off/built-in, Light AI (local llama.cpp on
  Windows after a user-requested download), a local server or API key, a
  signed-in provider account (GitHub Copilot, Claude, ChatGPT), or optional
  Pencraft Cloud credits (GitHub sign-in + Stripe Checkout).
- The product must not copy Grammarly's proprietary code, assets, training data
  or extracted binaries. Public documentation and independent implementation
  only.
- **Be precise about licensing.** The core is open source under the MIT
  License (`LICENSE`): free for personal and commercial use. The Teams module
  in `ee/` is under a separate commercial license, and Pencraft Cloud is an
  optional paid service. Write “MIT-licensed core” when the scope could be
  unclear; never imply that `ee/` or all Cloud components are MIT-licensed.

Do not claim “every editor works”, “your text never leaves your device” while
an external AI engine or Cloud is selected, “web-scale plagiarism detection”,
“AI-detector accuracy”, or “full grammar” for non-English packs.

## 2. Supported platform matrix (as shipped/source at baseline)

| Platform | Status | Evidence at baseline |
| --- | --- | --- |
| Windows 10/11 x64 desktop app | Released as v2.1.3 (unsigned NSIS installer). Source includes Electron main/renderer + C#/.NET 8 UIA sidecar. | Artifact + SHA-256 on the v2.1.3 release (VERIFIED download metadata). Installed behavior NOT TESTED here (no Windows). Sidecar source compiles only with .NET SDK, not present here. |
| macOS 13+ (Apple Silicon arm64, Intel x64) | Release zips exist only on v2.1.0; v2.1.3 has no macOS assets. Ad-hoc signed, not notarized. Badge/fix list, no inline underlines. | v2.1.0 asset sizes verified via API. Behavior NOT TESTED here (no macOS). |
| Chromium browsers (Chrome, Edge, Brave, Arc, Opera) — extension | MV3, side-loaded ZIP (`Pencraft-Extension.zip`), not on any store. v2.1.3 asset published. | Unpacked extension and Chromium harness results are recorded in `browser-matrix.md` when present; store installation NOT TESTED. |
| Firefox 121+ — extension | MV3 event-page build (`Pencraft-Extension-Firefox.zip`), temporary add-on load, not on AMO. | ZIP metadata verified. Real Firefox run NOT TESTED at baseline. |
| Safari extension | Not built. | — |
| Linux desktop | Not built. | No Linux target; sandbox only runs builds/tests. |
| iOS / Android | Not built. | — |
| Website (GitHub Pages) | Static React + Vite build with prerendered HTML. Cloud section calls optional Cloud API. | Typecheck + build pass (VERIFIED). Visual/live checks: see final verification record. |
| Pencraft Cloud | Source present (Cloudflare Worker + D1 + Stripe test/live + upstream proxy); default origin in desktop is `https://pencraft-cloud.habiff.si`. Deployment state NOT VERIFIED here. | Source review + mocked Node tests only; no live Worker/Stripe/GitHub OAuth in this environment. |
| Pencraft Teams | Stub in desktop (`teams.ts` returns unavailable); `ee/` holds commercial license + roadmap; no production policy/admin/SSO/SCIM. | SOURCE ONLY. |

## 3. Evidence labels (required on every claim)

| Label | Meaning | Example |
| --- | --- | --- |
| **VERIFIED (installed)** | Seen in the real installed app on the named OS/app version, with steps and result. | Accept a fix in Word on Windows 11 23H2 and undo it. |
| **VERIFIED (real browser)** | Seen in the named browser with the exact packaged extension and a real or local bridge. | Unpacked Chromium extension against mock bridge on a local test page. |
| **SYNTHETIC HARNESS** | Automated test with mocks/fixtures (Node harness, SQLite mock, Playwright test page, mock provider). Cannot be reported as “the app works”. | `v2-check.ts`, `cloud/*.test.mjs`, mock LLM tests. |
| **SOURCE ONLY** | Confirmed by reading the exact source; no runtime verification. | “Sidecar rejects `IsPassword` controls.” |
| **NOT TESTED** | No evidence collected. | Windows/macOS installed flows; live OAuth; live Stripe. |
| **BLOCKED** | Requires a resource not available (hardware, OS, signing key, account, owner decision). | Code signing, notarization, live Cloud deployment, spending. |

Every evidence row must include the exact commit/tree, environment, command or
steps, expected vs observed, and proof or a short blocker. Mock data must be
labelled synthetic; simulated providers must be labelled simulated.

## 4. Release evidence rules (before any live merge/release)

The following are gates for calling a build release-ready. Nothing here
authorizes a deployment, a release, spending, or an external message.

1. **Exact candidate:** record branch, commit and tree; rerun all checks on that
   exact head; never carry over results from an older head.
2. **Clean installation and first run** on a disposable Windows 10/11 x64 VM
   (and macOS 13+ only if a Mac is available): install, no-account first run,
   offline start, tray/menu bar, tour, uninstall; upgrade from the previous
   release while keeping settings; rollback path documented.
3. **Real editors:** Notepad, Word, Outlook, Teams/Slack, VS Code, browser
   fallback; verify exact editable-field targeting, secure-field exclusion,
   focus switches, no ghost overlays, accept/dismiss/dictionary, sentence
   apply, undo exact bytes, caret/selection preservation, IME/emoji.
4. **Real browsers:** load the exact packaged extension in Chromium and
   Firefox; check secure fields, snippets, per-site off, reconnect, hostile
   pages, no duplicate bubble with the desktop app. Google Docs canvas support
   is not claimed unless actually built and tested.
5. **Privacy and egress:** network capture on a default install (built-in
   checks only) shows no outbound traffic other than the known update check;
   secrets never appear in logs or diagnostics; canary text is absent from
   logs; per-app/site pause works; provider/Cloud selection shows what is sent
   where; CANARY tests pass.
6. **AI providers and Cloud:** real OAuth sign-in tested with isolated test
   accounts; 401/403/429/402 handled; Stripe **test mode** checkout + signed
   webhooks + duplicate/out-of-order events + reservation/settlement
   reconciliation verified with receipts; live mode not exercised unless the
   owner explicitly approves and funds it. No production deployment or charge
   without the owner's explicit word.
7. **Site and downloads:** every download link is pinned to the exact release
   that includes the asset; missing macOS assets for v2.1.3 are labelled, not
   linked through `/releases/latest`; links return HTTP 200; checksums shown;
   version strings consistent across app, extension, package files, README,
   site, changelog and schema; privacy and licensing statements match the
   code; demo behaves honestly (see §5).
8. **Artifacts:** exact Windows installer (unsigned status stated), extension
   ZIPs and SHA-256 for the candidate, SBOM/license/vulnerability audit, and
   updater SHA-256 validation. macOS artifacts only when built and ad-hoc
   signed/notarized status is stated honestly. Archival manifests, no fake
   checksums.
9. **Independent review:** a reviewer who did not build the candidate reruns
   the relevant tests in a clean environment with synthetic fixtures, separates
   installed/real-browser/synthetic/source evidence, and lists remaining
   limitations and a rollback plan. This is verification, not a production
   launch authorization.
10. **Rollback:** never destroy user data on upgrade/uninstall by default;
    keep the previous release tag/assets immutable; document how to revert the
    site (previous `gh-pages` commit) and the app (previous installer); flag
    any data-format migrations with a rollback path (keep the original draft
    data until migration is verified).

## 5. UX contract

**Look and feel.** Calm, premium, paper-and-ink: paper `#f7f8f5`, surface
`#fff`, ink `#111413`, muted `#5f6661`, faint `#8b918b`, forest accent
`#17694f`, accent-ink `#0f4b39`, accent-soft `#e7f1ec`, lime `#c8f169`;
Manrope + Instrument Serif italic (JetBrains Mono only in media). The logo is
the leaf pen in ink on a lime tile; app/browser icons use the app icon
artwork. No glow, fake badges, decorative cards or invented proof.

**Honest states.**

- Suggestion counts always match open, unresolved suggestions. Accepting a fix
  updates the text and lowers the count. Dismissing a fix removes that
  suggestion from the current text without pretending the sentence is clean;
  the demo and app must never say “All clear” or “The sentence is clean” when
  a dismissed error is still present in the text. The site demo must be
  retested: current `LiveFixDemo` shows “The sentence is clean” after dismiss
  (fixed count 0 of 2) — fix it in P6 and verify in the built site.
- No fake status: “connected” only when the bridge is actually connected;
  AI-ready state only when an engine is configured and reachable; “clean”
  only when the checked text has zero suggestions.
- Errors are explicit and recoverable; draft/storage failures warn and never
  silently truncate; limits are visible (100,000-character draft cap, 20,000-
  character check window, AI tool/chat caps, image/model download sizes).
- AI output is previewed before replacing or inserting; replace is blocked if
  the text changed while the request was running; “Turn AI off” always works.
- Cloud shows credit balance, price per pack, sign-in state and errors
  plainly; “Built-in checks stay free and offline” stays prominent.

**Accessibility (target WCAG 2.2 AA where practical).** Keyboard reachable
controls and visible focus, semantic buttons/labels/landmarks, dialogs named,
sufficient contrast for text and controls, no keyboard trap, reduced-motion
respected on site/videos, works at 320/390/1440 px widths and 200% zoom,
high-DPI clarity, screen-reader labels on bubble/tone chips. Native overlay
pointer interactions must have keyboard alternatives (fallback overlay, app
dashboard). Real NVDA/VoiceOver testing is NOT TESTED and must be labelled so.

**Privacy and choice UX.** Per-app and per-site pause discoverable; AI engine
choice and data destination visible; automatic idle proofreading explained
when an external engine is active; clear where settings/dictionary/history are
stored; data folder openable; sign-out clears AI/Cloud tokens; no telemetry.

**Site-specific UX checks (P6).** Interactive demo honest after accept,
dismiss, dictionary and reset; download cards pin exact versions and show
checksum links; macOS absence on v2.1.3 labelled and v2.1.0 macOS build clearly
linked as the latest macOS build; Cloud copy describes only verified behavior
(source-backed; live deployment not claimed); privacy page consistent with the
README about analytics/cookies/Cloud; FAQ answers match source (no “2.1.1
preview” where 2.1.3 is current); screenshots and videos show current branding
and bubble.

## 6. Claims checklist: allowed vs not allowed

| Allowed once verified | Not allowed |
| --- | --- |
| Local spelling/grammar/clarity checks run offline with no account. | “Works in every app/editor.” (UIA/AX depends on the app exposing fields.) |
| 190-item scope matrix with built/partial/not-built labels. | “Full Grammarly parity”, “all 190 done”, or a percentage parity claim. |
| 45+ languages have Hunspell spelling packs; English has the full grammar engine; core 6 packs bundle. | Counting a spelling pack as full grammar, or claiming native-reviewed accuracy for other languages. |
| Optional AI sends text to the provider you choose while that engine is active. | “Your text never leaves your device” when an external engine or Cloud is on. |
| Local heuristic AI-style estimate and local similarity check against pasted references. | “AI detector”, “plagiarism checker” as web search, or proof of authorship. |
| Windows and macOS builds exist on listed releases, unsigned/ad-hoc status stated. | Saying both are code-signed/notarized, or that v2.1.3 has a macOS build. |
| Cloud source supports GitHub sign-in, credit packs and Stripe test/live modes; live capability recorded only with receipts. | Calling Cloud “live”, “verified payments”, or “free hosted AI”. |
| Teams is a separately licensed commercial module under `ee/`; admin/SSO is roadmap. | Implying Teams features are available in the free core. |

## 7. What must be true before the private candidate is merged to live

- All automated checks on the exact candidate head pass; any known failing
  check is documented with cause and not hidden.
- The site builds and the demo defect is fixed; the built site is checked in a
  browser at 320, 390 and 1440 px widths with real interactions for the demo
  and comparison; the site preview is shared with the owner.
- README, CHANGELOG, scope matrix, privacy page, licensing and site copy agree
  on versions, licensing, Cloud availability, data flows and limits.
- Private branch commits are reviewed; the owner decides when and how to
  publish (`main` merge, `gh-pages` deploy, release tag/assets, Cloud deploy).
- Owner-only actions remain untouched until explicitly requested: pushing to
  the live repo, publishing releases or the site, deploying Cloud, spending
  money, signing binaries, external communication.
