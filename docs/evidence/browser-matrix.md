# Browser extension browser and editor matrix

Date: 24 December 2026

Candidate: private branch `candidate/2.2.0`, base commit `463ddd7` plus the working changes listed at the end of this file. The extension manifests now say version `2.2.0`; the zips were repacked after the bump and the hashes below are current for the private candidate.

## Status

**VERIFIED in real headless Chromium:** the unpacked extension from `extension/` ran in a Chromium persistent context against a mock local bridge on `127.0.0.1`. Two consecutive full runs passed **76 of 76 checks, 0 failed**.

Everything not listed as verified below is **NOT TESTED** or **NOT BUILT**. In particular, Firefox, Edge, Safari, real sites (Gmail, Google Docs, Notion), the real Pencraft desktop bridge and screen readers were not run.

- Raw results: [`tests/browser/results/latest.json`](../../tests/browser/results/latest.json) (generated `2026-12-24T22:43:36.779Z`).
- Runner and fixtures: [`tests/browser/`](../../tests/browser/).
- Screenshots from the real rendered overlay:
  - [`browser/fix-card.png`](browser/fix-card.png) — underline hover card with Accept, Dismiss, Add to dictionary and sentence group.
  - [`browser/assist-panel.png`](browser/assist-panel.png) — bubble review panel with the AI box.
  - [`browser/popup.png`](browser/popup.png) — popup status, settings, diagnostics and Cloud note.

## How it was run

```sh
# Playwright + Chromium installed (in this sandbox, /tmp/pw and ~/.cache/ms-playwright).
node tests/browser/run.mjs
```

- Browser: Playwright Chromium 1260, `HeadlessChrome/161.0.0.0`, Linux x86_64, persistent context, extension loaded with `--disable-extensions-except=extension --load-extension=extension`.
- Extension: unpacked `extension/` folder. Content script, background service worker and popup all loaded. The popup was opened as `chrome-extension://<id>/popup.html` (a real action popup cannot be opened headless).
- Bridge: [`tests/browser/bridge.mjs`](../../tests/browser/bridge.mjs), a local WebSocket server on `127.0.0.1` that speaks the same JSON messages as `desktop/electron/extension-bridge.ts`. It returns synthetic issues (`Teh → The`, `jump → jumps`, `recieve → receive`), three snippets, a `friendly` tone and synthetic AI text. No real desktop app, AI provider or external network is used. Text and tokens are synthetic; canary strings start with `CANARY_`.
- Sandbox setup only: this Linux image has no Chromium system libraries or fonts. They were extracted under `/tmp/chromium-root` and `/tmp/fonts`; `run.mjs` picks them up when present. On a normal desktop, install Chromium's runtime libraries as usual.

## Browser matrix

| Browser | Version | Install path | Result |
| --- | --- | --- | --- |
| Chromium (Chrome-for-Testing build) | 161.0.8219.4, headless | Unpacked extension via `--load-extension` | **VERIFIED** — 76/76 checks in two consecutive runs |
| Edge | Same Chromium MV3 package | Not run separately | **NOT TESTED** (same package as Chromium; no Edge-specific run) |
| Firefox | 121+ manifest (`manifest.firefox.json`, event-page background) | Not run | **NOT TESTED** — the Firefox zip packs, but no Firefox is installed here |
| Safari | No Safari web extension wrapper | — | **NOT BUILT** |
| Chrome Web Store / Edge Add-ons / Firefox AMO | No listing | — | **NOT TESTED** — side-load only; no submission made |

## Editor and surface matrix (Chromium only)

| Surface | Result | Evidence from the run |
| --- | --- | --- |
| `textarea` | **PASS** | Text sent to the bridge; 2-issue bubble; spelling and grammar underlines; tone badge; one overlay |
| `input type="text"` | **PASS** | Sentence fix-all, AI draft preview then Replace, symbol snippet expansion, drag position saved |
| `input type="search"` | **PASS** | Backslash snippet picker, Escape restores the backslash, filter + Enter insert |
| `contenteditable` (`role="textbox"`) | **PASS** | Checked, Accept applied in place twice; sentence grouping shown; no snippet expansion |
| Ghost / placeholder span inside `contenteditable` | **PASS** | `aria-hidden`, `data-placeholder`, `ghost-text` text excluded (`CANARY_GHOST` never sent); real text still checked |
| Same-origin `iframe` `textarea` | **PASS** | Content script runs in the frame; own bubble; Accept works in place |
| Cross-origin `iframe` `textarea` | **PASS** | Checked; own bubble in the frame |
| Password (`type="password"`, `autocomplete="current-password"`) | **PASS (excluded)** | No bridge message, no bubble |
| One-time code (`autocomplete="one-time-code"`) | **PASS (excluded)** | No bridge message, no bubble |
| Card fields (`autocomplete="cc-number"`, `cc-name`) | **PASS (excluded)** | No bridge message, no bubble |
| Card / CVV / OTP / passcode fields named only by `name`, `id`, `placeholder` or label | **PASS (excluded)** | No bridge message, no bubble (bug fixed; see below) |
| Read-only / disabled `input` and `textarea` | **PASS (excluded)** | No bridge message, no bubble |
| `aria-readonly` contenteditable and `aria-disabled` wrapper | **PASS (excluded)** | No bridge message, no bubble |
| Hostile page (forged `postMessage`, storage/runtime probing) | **PASS** | Page has no `chrome.runtime`; no token in storage or overlay DOM; forged issues never appear; real fix still applies |
| Bridge down, then restarted | **PASS** | Popup shows "not reachable", reconnects on its own, checks resume, one overlay |
| Popup onboarding | **PASS** | Version shown; empty token guidance; wrong token rejected with a clear message; correct token connects; status shows port |
| Popup diagnostics copy | **PASS** | Report has version, status, port, error and off-sites; does **not** contain the bridge token |
| Tone indicator toggle | **PASS** | Turning it off from the popup hides the badge; turning it on restores it |
| Per-site off / re-enable | **PASS** | Power control hides the bubble and stores the site; popup lists it; "Turn on" restores the bubble |
| Bubble drag | **PASS** | Dragging 50 x 28 px saves `pcBubble["127.0.0.1"] = {dx: 50, dy: 28}` |
| AI box in the extension | **PASS (mock provider)** | Draft is previewed in the panel; field changes only after "Replace text"; the bridge `write` request is recorded |
| Real Gmail, Google Docs, Notion, Slack, Outlook web, other rich editors | **NOT TESTED** | No real site sessions used; Google Docs canvas has no special adapter |
| Real desktop bridge (`ExtensionBridge` in Electron) | **NOT TESTED** | Message shapes were read from `desktop/electron/extension-bridge.ts`; the bridge here is a mock. Desktop not run on Linux |
| Screen reader, full keyboard-only pass, browser zoom levels, real toolbar popup | **NOT TESTED** | The snippet picker is keyboard driven (arrows, Enter, Esc) and tested in Chromium; nothing else was reviewed with assistive tech |
| Store install / update | **NOT TESTED** | Side-load only |

## Check summary

76 checks, all passing:

- **Popup onboarding and diagnostics:** version, no saved token, guidance text, wrong-token rejection (HTTP 401 on the upgrade; popup says "The bridge token was rejected"), correct connection, connected port, diagnostics content and token exclusion, copy confirmation.
- **Standard inputs:** text reached bridge, bubble count, underlines, tone badge, single overlay, hover card content, Accept (single span, one reported fix), Dismiss (no text change, no fix reported), review panel, Add to dictionary, sentence grouping and "Fix sentence (2)", AI draft preview and replace, snippet picker open/Escape/filter/Enter, symbol auto-expand, tone toggle, per-site off/re-enable, drag persistence.
- **Contenteditable:** two in-place fixes, reported fixes, no snippet expansion, ghost text exclusion, real text still checked.
- **Secure fields:** control field checked; 13 protected fields each checked for zero bridge messages and no bubble; aggregate canary check.
- **Hostile page:** runtime isolation, storage, overlay DOM, forged suggestion immunity, applied fix stays correct.
- **Iframes:** same-origin check + assist + fix; cross-origin check + bubble.
- **Reconnect:** unreachable status, automatic reconnect, checks resume, one overlay.
- **Page errors:** none in any fixture.

## Defects found and fixed during this work

1. **Protected fields could leak text (high).** Fields that identify themselves only by name, id, placeholder or label (for example `name="cardnumber"`, `name="cvv"`, `name="otp"`, `name="passcode"`, `placeholder="Card number"`) were read and sent to the local bridge, because only `autocomplete` tokens and `type="password"` were checked. `extension/content.js` now also excludes fields whose `name`, `id`, `placeholder`, `aria-label`, `data-testid` or label text uses common security wording/tokens (card number, CVV/CVC/CSC, OTP/one-time code, passcode, password, IBAN, routing number, SSN, expiry date and similar). The check is conservative and documented in [`extension-permissions.md`](extension-permissions.md). Re-tested: 13 protected fields produce zero bridge messages and no bubble; a normal text field still gets checked.
2. **Snippet picker could close itself (medium).** The picker was rebuilt on every render. A trailing `keyup` after typing `\` cleared the overlay layer, removed the focused picker input, and the focus-out handler deactivated the field. `extension/content.js` now keeps one picker element in the shadow root while it is open and only positions it on render; Escape also closes the picker before its search box has focus. Re-tested with immediate typing after clicking the field; picker opens, filters, inserts and closes reliably.
3. **Popup could not save settings when opened outside the toolbar popup (medium, testability and diagnostics).** `extension/background.js` only returned the token and accepted config from senders with no tab, so the popup page opened in a tab (and any future extension page) could not read status or save. Extension pages (`chrome-extension://<own id>/...`) are now treated as trusted for status/config. Content scripts on http(s) pages still do not qualify: `sender.url` is the page URL, so they get no token and their config attempts are ignored. Tested: the popup connects and saves; the page fixture cannot reach the runtime at all.
4. **Wrong token looked like a closed app (low).** The popup always said "Pencraft is not reachable…" for a rejected token. `background.js` now probes `GET /health` on `127.0.0.1:<port>` after a failed WebSocket and reports "The bridge token was rejected. Copy the current token from Pencraft Settings." when the bridge is up but the token is wrong, or the unreachable message when nothing answers. Tested for both cases.
5. **Popup diagnostics and stale limitations (low).** The popup now shows its version, has a **Copy diagnostics** action (no token), and updates its turned-off site list live. `extension/README.md` said "top frame only", but the manifest uses `all_frames: true` and iframe tests pass; the README now describes the real behavior.

## Packaging evidence

Built with `cd desktop && npm run pack:extension` from the candidate tree after the version bump (extension manifest version 2.2.0):

| File | Size | SHA-256 |
| --- | --- | --- |
| `desktop/release/Pencraft-Extension.zip` | 40,827 bytes | `af22dc7e219cc06ea30ae3eca8c6c3f4574ba7b2709e21dbe76ae611bd2a5d53` |
| `desktop/release/Pencraft-Extension-Firefox.zip` | 40,878 bytes | `91b9157870791426e9dc3a7d3b59247f50f07edf738cc78d6ddf7734dbd0e580` |

- Each zip has 11 entries under `pencraft-extension/` and no mismatches against the files in `extension/` plus `LICENSE`. The Firefox zip replaces `manifest.json` with the contents of `extension/manifest.firefox.json`.
- The Chromium manifest keeps `permissions: ["storage"]`, `host_permissions: ["http://127.0.0.1/*"]`, and one content script on `http://*/*` and `https://*/*`.
- The zips were not submitted to any store. The unpacked directory was tested, not the zip; contents were verified byte-identical.

Tested extension file hashes (SHA-256):

| File | SHA-256 |
| --- | --- |
| `extension/content.js` | `56459adee223f03a3bfb306ad48075877a8f0029a5ae192065b7624c1f94f45d` |
| `extension/background.js` | `ab5f5f8d58dadf80e4ecbe81aa3bdae7ed5e76206d236cc474a112a12913038c` |
| `extension/popup.js` | `bfed372e05f970bb0b61c4a9e2508fc691a5c91069ca0fd9d78b82ef2df56136` |
| `extension/popup.html` | `bbcb1d399700efcb58e604dfc459255901d4c3a9214207e9162eae6b4dcae310` |
| `extension/popup.css` | `3061e67dc4d4110ff9e10216bce1cc11ae3b99ce57e40f557621d3b4e10a77da` |
| `extension/manifest.json` | `4b8d1f6ca02432d5f77bda904e1eaa38a57aca5e6cca76197a571d2b01e4bb1a` |
| `extension/manifest.firefox.json` | `485155871426f6f6f5a2b301299f36a2c3c3e2dc259774cd6946b6da6acdd5b3` |

These are local candidate zips, not store submissions and not release assets. The 76/76 run was repeated after the bump against the unpacked `extension/` directory with manifest 2.2.0.

## Limits and remaining gaps

- Real Firefox, Edge, Safari, mobile browsers, real sites and the real Electron bridge were not tested. Firefox needs a real 121+ run; Edge needs a separate run on Windows; Safari is not built.
- The test bridge is a mock built from the message types in `desktop/electron/extension-bridge.ts`; a contract drift between the mock and the real bridge would not be caught here.
- The sensitive-field filter is a heuristic. Fields with no standard type, autocomplete, name/id, placeholder, aria-label or label wording can still be checked. Payment iframes that use opaque identifiers should be reviewed on real sites.
- The content script still runs in every http/https frame because iframe fields are supported and verified. See `extension-permissions.md` for why this was kept.
- No real screen reader, full keyboard-only, zoom or high-contrast pass was done. The popup screenshot was taken with the popup page opened in a tab at a 1000 px viewport; the real toolbar popup was not opened.
- No AI provider, desktop token rotation, Chrome Web Store update flow or Firefox AMO signing was tested.
