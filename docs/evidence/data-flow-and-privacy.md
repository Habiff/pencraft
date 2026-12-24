# Pencraft candidate: data-flow map and privacy threat model

Status: **P0 source inventory** for the private 2.2.0 candidate. Unless a row
says otherwise, everything here is **SOURCE ONLY** (read in the repository at
baseline `463ddd7`). Line numbers are from that baseline and can move as later
phase commits land; function and symbol names are the stable pointers. Live
network capture, installed Windows/macOS behavior and real-browser behavior are
listed under “Not verified” at the end.

The goal is to state exactly where user text goes, what is stored where, which
controls exist, and where risks remain. It is not a legal privacy notice.

## 1. Trust boundaries (overview)

```
              OPTIONAL EXTERNAL SERVICES (only after user action/config)
  ┌───────────────────────────────┐  ┌──────────────────────────────────────┐
  │ AI provider chosen by user    │  │ Pencraft Cloud Worker (optional)     │
  │ · GitHub Copilot / Claude /   │  │ · GitHub OAuth sign-in               │
  │   ChatGPT account (OAuth)     │  │ · D1: accounts, credits, purchases,  │
  │ · user API key or local server│  │   sessions hashes, completions       │
  │ · user-configured endpoint    │  │ · Stripe (test or live mode)         │
  └───────────────▲───────────────┘  │ · upstream AI proxy                  │
                  │                  └──────────────▲───────────────────────┘
  ┌───────────────┴──────────────────┐              │ HTTPS
  │  USER'S COMPUTER                 │              │
  │  Electron main process           │──────────────┘
  │  · settings.json + safeStorage   │   also: GitHub Releases updater,
  │  · Store, engine, live-session   │   pinned language packs, Light AI
  │  · local 127.0.0.1 bridge (:47631+)│  downloads (all user-triggered or
  │  · local llama-server (Light AI) │   update check)
  │        ▲ NDJSON stdio            │
  │  ┌─────┴──────────────┐          │
  │  │ Windows UIA sidecar│          │
  │  │ macOS JXA watcher  │          │
  │  └────────────────────┘          │
  │  Overlay windows + dashboard     │
  │  (renderer; IPC via preload)     │
  │        ▲ chrome.runtime          │
  │  Browser extension (MV3)         │
  │        ▲ isolated content script │
  │  Web pages in tabs               │
  └──────────────────────────────────┘
```

## 2. Components and interfaces

| Boundary | Where (baseline) | What crosses it | Notes |
| --- | --- | --- | --- |
| Windows UIA sidecar | `desktop/sidecar/PencraftUia/Program.cs`; client `desktop/electron/uia.ts` | NDJSON over stdin/stdout: focused element text, caret, rectangle, focus/blur/ready events; replacement request and result. | Only focused editable controls are read (`IsEditable`, line 670); `IsPassword` is rejected in `IsEditable` and `PollRead` (lines 287, 675); `StripPlaceholder` removes ghost/placeholder text compared with element Name/HelpText (lines 795–815); own overlays and processes are excluded (`OwnPids`, line 33; `_hold`, line 38; lines 428, 467); replacement writes an exact span (`HandleReplaceSpan`, line 1252; uses ValuePattern/TextPattern2). No network APIs were found in `Program.cs`. The sidecar never uses the clipboard (header comment). |
| macOS watcher | `desktop/electron/mac-watch.js`, `mac.ts`; command helper `desktop/electron/mac-command.js` | JXA via `osascript`: focused AX editable element text, role, frame; same NDJSON event names. | Editable roles `AXTextArea/AXTextField/AXComboBox/AXSearchField` or `AXEditable` (lines 24, 69–70); `AXSecureTextField` is skipped (line 72); own and ignored processes skipped (line 170). No inline underlines on macOS. The optional shortcut overlay (`mac-command.js`) reads the selection and pastes via the system clipboard — the clipboard is used only for that fallback flow, not for live fixes. |
| Electron main and live session | `desktop/electron/main.ts` (windows, tray, IPC, updater, cloud), `desktop/electron/live-session.ts` (check pipeline), `desktop/electron/extension-bridge.ts` | Renderer IPC via `preload.ts` (`window.pencraft.*`); sidecar events; settings; network only for the selected engine/updates/Cloud. | Live session debounces text changes, filters dictionary/dismissed items, requests rectangles and AI passes, cancels AI with `AbortController` when text changes, and sends replacement spans to the active watcher. Baseline live-session.ts references: debounce timers around lines 295 and 439, dictionary/dismiss filter 306–309, `AbortController` 460–464. |
| Bridge for the extension | `desktop/electron/extension-bridge.ts` | Local HTTP + WebSocket on `127.0.0.1`, base port `47631` (line 26; listens on `127.0.0.1`, line 153). Extension sends `check`, `check_ai`, `write`, `add_dictionary`, `get_snippets`, `fix_accepted`, `heartbeat`, `field-focus`; app returns results/fixes. | Every WebSocket upgrade must present the per-install token in the query string (`ws://127.0.0.1:<port>/ws?token=…`, lines 174–176); comparison uses `timingSafeEqual` (line 78). Token is generated in `Store.newToken()` (`randomBytes(24).toString('hex')`) and stored in `settings.json`; “New token” regenerates and closes the active connection. |
| Browser extension | `extension/manifest.json`, `manifest.firefox.json`, `background.js`, `content.js`, `popup.html/js` | Page DOM in focused editable fields; text sent to the local bridge only; results rendered in a closed Shadow DOM. | Permissions: `storage`; host permission `http://127.0.0.1/*`. Content scripts match `http://*/*` and `https://*/*` with `all_frames: true` and `match_about_blank: true`. Background opens `ws://127.0.0.1:<port>/ws?token=…` (line 135), sends a 4-second heartbeat (lines 105–110), retries with a timer (lines 190–205), forwards requests per tab+frame (lines 197–244) and returns the stored token only to the extension popup (line 261). Content script restricts input types to text/search/email/url/tel/empty (line 19) and excludes password, one-time-code and cc-* autocomplete fields, `webkitTextSecurity`, disabled/readonly, `aria-readonly/disabled` and `contenteditable=false` (lines 239–250); ghost/placeholder nodes are skipped. |
| Renderer windows | `desktop/src/renderer/*` (`dashboard`, `overlay`, `card`, `assist`, `pill`, `underline`) | IPC only through `window.pencraft` (`preload.ts`); no direct network calls were found in renderer code. | Write tab stores draft and context in `localStorage` keys `pencraft.write.draft.v1` and `pencraft.write.context.v1` at baseline (`WriteTab.tsx` lines 56–65, 152, 161); later workspace work may replace this with a multi-document key. Overlay windows are always-on-top and non-activating; the assist card takes focus only for its own AI box. |
| Built-in engine | `desktop/electron/engine/checker.ts`, `spelling.ts`, `rules.ts`, `analysis.ts`, `ai-style.ts`, `originality.ts` | No network. Harper/Hunspell WASM plus deterministic rules, local analysis and local originality comparison. | Runs offline; optional AI fixes merge only when an engine is active. |
| Light AI | `desktop/electron/engine/light-ai.ts`, `light-ai-installer.ts` | Local `llama-server` spawned on `127.0.0.1` with an ephemeral free port (binding logic lines 34–37), model under user data (`userData/light-ai`, lines 73–77). | Windows app path; download is one-click and not bundled. Uses pinned sources with SHA-256 checks per README; runtime/model files are stored locally. Input budgets are smaller (README: 1,800 chars tools, 1,500 chat, 6 chat turns). |
| AI detection and connectors | `desktop/electron/engine/ai-detect.ts` | Probes common local AI server ports on `127.0.0.1` (`/models`), reads provider API-key environment variables, lists installed AI apps. | A connector becomes the active engine only after the user presses **Use**. Layout of probed local ports: lines 19–26; probe fetch at line 264; env key names are checked in `process.env` (around lines 392–395). |
| AI accounts and keys | `desktop/electron/engine/ai-auth.ts`, `llm.ts`, `store.ts` | OAuth device/PKCE flows with external providers; requests carrying text to the selected provider. | Endpoints (baseline lines 37–49): GitHub device/token/user/copilot endpoints and `api.githubcopilot.com`; Claude `claude.com/cai/oauth/authorize`, `platform.claude.com/v1/oauth/token`, `api.anthropic.com/v1`; ChatGPT `auth.openai.com`, `chatgpt.com/backend-api/codex`, local callback ports 1455/1457. These are the providers' public CLI OAuth clients, not formally documented third-party integrations; providers can change them. Keys/tokens are stored encrypted through `safeStorage` (`enc:` prefix). `llm.ts` sends a version header (`2.1.3` at baseline, line 374) and detects Anthropic endpoints by host (lines 46–52). |
| Optional Pencraft Cloud | `cloud/worker.mjs`, `cloud/stripe.mjs`, `cloud/simulated-upstream.mjs`, `cloud/migrations/0001_cloud.sql`, `cloud/cloudflare.config.ts`; desktop client `desktop/electron/cloud.ts`; website `src/sections/Cloud.tsx` | HTTPS JSON from the desktop app (`PENCRAFT_CLOUD_ORIGIN`, default `https://pencraft-cloud.habiff.si`, `cloud.ts` line 6) or the website (direct `fetch` to the same origin, `Cloud.tsx` line 6). Worker calls GitHub OAuth, Stripe API and the upstream AI proxy. | Routes: `GET /auth/github/start?challenge=…`, `GET /auth/github/callback`, `POST /auth/session`, `POST /stripe/webhook`, `GET /checkout/success|cancel`, `GET /v1/account`, `POST /v1/checkout`, `POST /v1/chat/completions`. CORS is allowed only for `WEB_ORIGIN = https://habiff.github.io` and only on `/auth/session`, `/v1/account` and `/v1/checkout` (chat and webhooks are non-CORS). Sign-in uses PKCE S256, a random `state` in an `__Host-pencraft_oauth` cookie (`Secure; HttpOnly; SameSite=Lax; Max-Age=600`), a 10-minute login row and a 30-day HMAC session token whose SHA-256 hash is stored in D1. Credits are reserved before the upstream call and settled from upstream `usage.total_tokens`; upstream timeout 90 s; per-account rate limit default 30 requests/minute (`REQUESTS_PER_MINUTE`). Cloudflare config defaults `UPSTREAM_URL` to `https://proxy.habiff.si/v1/chat/completions` and `UPSTREAM_MODEL` to `ergo`; secrets are Worker secrets. Stripe code requires `STRIPE_MODE` (`test` or `live`), a matching key prefix, a verified account id via `GET /v1/account`, Checkout sessions with metadata and idempotency key, and signed webhooks (HMAC, 300 s timestamp window) that grant credits exactly once. |
| Updater | `desktop/electron/updater.ts` | HTTPS to `api.github.com` for the latest release and to GitHub download hosts for `Pencraft-Setup.exe` and its `.sha256`. | API URL line 13; host allowlist `github.com`, `objects.githubusercontent.com`, `*.githubusercontent.com` (line 99); SHA-256 verified while downloading (line 365); Windows installer handoff, macOS points to the release page. Binaries are unsigned. |
| Website | `src/`, `index.html`, `public/` | Static assets served by GitHub Pages; the Cloud section makes direct browser requests to the Cloud origin; session token in `sessionStorage`. | `src/sections/Cloud.tsx` stores the Cloud bearer token under `pencraft.cloud.token` in `sessionStorage` (lines 5, 27, 59, 134); sign-in opens GitHub, polls `/auth/session` with the PKCE verifier, redirects to Stripe Checkout for purchases. No analytics script tag is present in `index.html` or `src/` (searched for gtag/plausible/analytics/cookie), but `public/privacy/index.html` line 94 says the site “may use privacy-respecting aggregate analytics” — a contradiction to reconcile. |

## 3. Data inventory and storage

| Data | Where it lives | Protection / notes |
| --- | --- | --- |
| Writing text being checked | In memory in the focused app, sidecar/watcher, main process, extension, renderer. Sent to the chosen AI engine only when an AI engine is active; sent to Pencraft Cloud only when Cloud is active. | Built-in checks are local. The AI pass can send the focused field text about 1.05 s after typing stops when an external engine is selected (README). No Pencraft telemetry. |
| Settings, dictionary, style rules, voice profile, snippets, writing preferences, insights (90 days of aggregate daily counters) | `settings.json` in Electron `userData` (`%APPDATA%\Pencraft` on Windows, `~/Library/Application Support/Pencraft` on macOS per README; `main.ts` line 542). Atomic write via temp file + rename; corrupt file renamed `.broken` and defaults restored (`store.ts`). | Plain JSON; may contain personal dictionary words, style-guide terms, voice sample (up to `MAX_VOICE_SAMPLE`), snippets. No encryption for these. |
| Extension bridge token | `settings.json` (`extensionToken`) | Random 48 hex chars; sent to extension when user copies it; regenerated in Settings. Shared secret for the localhost bridge. |
| AI API keys and account tokens | `settings.json` encrypted fields (`custom.apiKeyEnc`, `account.accessTokenEnc`, `account.refreshTokenEnc`) | `makeCrypto()` in `main.ts` lines 176–191: `enc:` uses `safeStorage.encryptString`; if encryption is unavailable, new writes throw (“fail closed”, `main.ts` line 2442 for Cloud sign-in); decrypt accepts legacy `b64:` values by plain base64 decode (line 188) with no automatic migration at baseline. |
| Cloud session token (desktop) | Stored through the same custom-provider slot as `model: 'pencraft-cloud'` (`main.ts` lines 2442–2448), encrypted. | Requires `safeStorage` availability before sign-in. `PENCRAFT_CLOUD_ORIGIN=off` disables the origin. |
| Cloud account data (server) | D1 tables (`cloud/migrations/0001_cloud.sql`): `accounts(id, credits)` keyed `github:<numeric id>`; `logins` (state, challenge, GitHub verifier, account, expiry); `sessions` (HMAC token SHA-256 hash, account, expiry); `purchases` (id, account, credits, amount_cents, stripe_session, paid_at); `completions` (id, account, reserved, charged, total_tokens, created); `rate_limits` (account, minute, requests). | No chat message content column exists in the schema. Stripe session ids and payment timestamps are stored. D1 is Cloudflare-managed; live retention/backup settings were not inspected. |
| Browser extension data | `chrome.storage.local`: port, token, enabled, showTone; per-site off switch and bubble positions (content script storage); snippet list held in memory/background; `pending` map in background memory. | Extension storage is local to the browser profile. Token is shown only in the extension popup; status messages return it only when `sender.tab` is absent (popup). |
| Bubble positions | `bubble-positions.json` in userData (`main.ts` line 1023). | Per-app/site positions only. |
| Light AI runtime/model | `userData/light-ai` (`light-ai.ts` lines 73–77), logs in `userData/logs`. | Downloaded only on user request; local server binds 127.0.0.1. |
| Language packs | Six core packs ship in `resources/language-packs`; additional packs download to the app's user data folder (`language-manager.ts`: temp folder then rename, size/hash checks per README). | Only on user action in the Languages tab. |
| Website Cloud session | `sessionStorage` key `pencraft.cloud.token` in the browser tab. | Cleared when the tab closes, on Sign out, or when `/v1/account` fails. Exposed to XSS on the site origin; the site has no third-party scripts in `index.html`, but its own JS is the only script. |

## 4. Network egress (external destinations)

| Destination | When | What is sent | Source of truth |
| --- | --- | --- | --- |
| Selected AI provider endpoint (for example `api.githubcopilot.com`, `api.anthropic.com`, `chatgpt.com/backend-api/codex`, user's local/remote OpenAI-compatible endpoint) | Only when the user has selected that engine (or enabled Cloud) and an AI action runs: idle proofreading on the focused field, Write-tab tools/chat, bubble AI writer, or extension AI request. | User text (bounded by engine/tool limits), prompts, chat turns, model name, auth headers/token. For local endpoints, text does not leave the machine. | `engine/llm.ts`, `engine/writing.ts`, `live-session.ts`, `cloud.ts`, `README.md` |
| `https://pencraft-cloud.habiff.si` | Only when Cloud is selected in the app or the user signs in on the site. | Sign-in challenge/verifier, bearer token, chat messages (`/v1/chat/completions`), pack id for checkout. | `desktop/electron/cloud.ts`, `src/sections/Cloud.tsx`, `cloud/worker.mjs` |
| GitHub OAuth (`github.com/login/oauth/*`, `api.github.com/user`) | User starts Cloud sign-in. | OAuth code/verifier, client id, redirect uri; GitHub returns an access token and numeric user id (Worker keeps only `github:<id>`). | `cloud/worker.mjs` |
| Stripe (`api.stripe.com`, browser redirect to `checkout.stripe.com`) | User clicks Buy credits on the site or in the app. | Pack id, amount, purchase metadata; Stripe-hosted checkout handles card data (Pencraft never receives card numbers). Webhooks to the Worker carry payment status. | `cloud/stripe.mjs` |
| Worker upstream proxy (`UPSTREAM_URL`, default `https://proxy.habiff.si/v1/chat/completions`) | Cloud chat/Write-tool request with sufficient credits. | Chat messages, model, max_tokens, temperature; usage tokens come back. | `cloud/worker.mjs`, `cloud/cloudflare.config.ts` |
| `https://api.github.com/repos/Habiff/pencraft/releases/latest`, GitHub download hosts | Update check (quiet check after launch and manual check); Windows installer download. | Standard HTTPS request; no user text. Installer hash checked before execution. | `desktop/electron/updater.ts` |
| Pinned language-pack URLs; pinned llama.cpp and Qwen2.5 sources | User downloads a pack or Light AI; `npm run fetch:assets` during build. | Standard HTTPS download; no user text. | `scripts/fetch-assets.mjs`, `language-manager.ts`, `light-ai-installer.ts`, `README.md` |
| AI provider OAuth endpoints listed in §2 | User clicks Sign in for Copilot, Claude or ChatGPT. | OAuth requests; tokens returned to the local app. | `engine/ai-auth.ts` |
| Local loopback (not external): `127.0.0.1:47631+` bridge, `127.0.0.1:<ephemeral>` Light AI, connector probe ports 11434/1234/8080/8000/1337/4891/5001/5000 | Extension use, Light AI use, AI detection. | Text/strings stay on localhost. | `extension-bridge.ts`, `light-ai.ts`, `ai-detect.ts` |

Built-in spelling, grammar, clarity, style, tone, readability, AI-style and
local originality features make no external network calls. There is no
analytics or telemetry endpoint in the desktop, extension or site source.

## 5. Controls for the user (as implemented at baseline)

- **AI off / built-in only:** the AI tab exposes “Turn AI off”; with built-in
  checks only, no AI provider request is made. Store default is `light`, but
  Light AI is unavailable until downloaded (`main.ts` lines 553–557, 1739–1746,
  2086–2108), so a fresh install stays on built-in checks until the user
  downloads Light AI or connects another engine.
- **Model choice:** one engine at a time; local servers and environment keys
  are listed only after detection and activate only on **Use**.
- **Per-app pause:** tray/menu bar “Pause live checking” (global), “Pause for
  <current app>” and per-app list in Settings (`pausedApps`); the bubble hover
  power button turns Pencraft off in that app/for an hour; bubble positions
  remembered per app.
- **Per-site pause:** extension bubble hover turns it off for a site; the popup
  lists turned-off sites to re-enable; per-site position remembered.
- **Desktop/extension dedup:** when the extension reports a focused web field,
  the desktop hides its own overlay in that browser window (README); tested at
  source level and in the Chromium harness when present.
- **Secure-field exclusions:** Windows `IsPassword`, read-only checks and
  placeholder stripping; macOS `AXSecureTextField` skip; extension input-type
  and autocomplete/`webkitTextSecurity`/readonly/disabled checks; ghost and
  placeholder nodes skipped in content script; Write/AI ghost-text tests in
  `desktop/shared/ghost-text.test.mjs`.
- **Secret display:** extension popup is the only receiver of the stored token
  (status message omits token for tab senders); tokens are encrypted at rest
  for AI providers and Cloud; Cloud checkout keeps card data at Stripe.
- **Clipboard:** live checking and accepting fixes never use the clipboard.
  The optional shortcut overlay (`Ctrl/Cmd+Shift+Space`) reads the selection
  through the helper/clipboard and pastes a replacement; the bubble AI draft
  offers **Copy** only on explicit click. Extension fixes use `insertText`
  and keep the browser undo stack.
- **Reversible changes:** live corrections replace one span and keep the app's
  undo working; Write tab has a single last-operation Undo; AI output is shown
  before replace/insert/copy.
- **Data export/removal:** Settings opens the data folder; deleting it removes
  local settings, dictionary and downloads. Cloud sign-in can be cleared in
  the app (sign out) and the site tab; there is no self-serve Cloud account
  deletion endpoint at baseline.

## 6. Privacy threat model (baseline)

| Risk | Current control | Gap / what to verify | Label |
| --- | --- | --- | --- |
| Hidden egress of writing text | Built-in engine local; no telemetry code; external AI needs engine selection; Cloud is opt-in and off unless configured; updater/downloads are explicit or known checks. | Confirm no outbound requests in default install with a network canary test (Linux harness can cover main-engine paths; installed app on Windows/macOS NOT TESTED). Idle AI proofreading sends active field text when an external engine is selected — needs an explicit in-app disclosure (P5-1). | SOURCE ONLY / NOT TESTED |
| Legacy plaintext secrets | New credentials require `safeStorage` (`enc:`); saving fails closed when unavailable. | `makeCrypto().decrypt` still decodes `b64:` legacy values; no automatic re-encryption/migration found at baseline (`main.ts` line 188). Candidate phase work should add safe migration and tests. | SOURCE ONLY (gap) |
| Bridge token leaked or misused | Random per-install token; 127.0.0.1 bind; `timingSafeEqual`; token never returned to content scripts; revoke via New token. | Token is carried in the WebSocket query string (can appear in local logs/proxies); any local process that learns it can connect; no expiry. Token storage in extension is `chrome.storage.local`, not encrypted. Real-browser hostile-page tests pending. | SOURCE ONLY |
| Broad extension content-script scope | Content script runs in an isolated world, renders in closed Shadow DOM, reads only the focused editable field, filters secure fields, sends text only over the bridge. | Manifest injects on all `http(s)` pages, `all_frames: true`, `match_about_blank: true`; README says top-frame only (inconsistent). A page can still observe extension DOM overlays/behaviour; test cross-origin frames, shadow DOM, hostile page scripts, and consider narrowing `all_frames` if not needed. | SOURCE ONLY |
| Wrong field or protected field read | Windows `IsPassword`/IsEnabled/readonly checks, own-window exclusion, `StripPlaceholder`; macOS `AXSecureTextField`; extension type/autocomplete filtering; tests for stale offsets and ghost text. | Card/OTP/secure fields on custom web components rely on attributes/types; real editor tests (Word, Outlook, browser apps) NOT TESTED. | SOURCE ONLY / SYNTHETIC HARNESS |
| AI provider privacy | Keys encrypted; requests sent only to the selected endpoint; cancellation aborts AI on typing; chat sends last 12 turns (6 for Light AI); tool/context caps. | Provider OAuth clients are unofficial CLI flows; provider data use is governed by that provider; live sign-in NOT TESTED. Idle proofread is automatic when an external engine is active (`autoAiOnCapture` default true) — user must be able to see and stop it. | SOURCE ONLY |
| Cloud sign-in hijack / session theft | PKCE S256 challenge, random state cookie compare, 10-minute login expiry, 30-day HMAC session, session hash stored, 401 on bad/expired tokens, no-redirect fetch helper. | Website stores bearer token in `sessionStorage` (XSS exposure); no server-side logout/revocation route found (sessions expire after 30 days); account deletion absent. Live OAuth and Worker deployment NOT TESTED. | SOURCE ONLY / SYNTHETIC HARNESS |
| Cloud billing abuse / duplicate credits | Signed webhook with 5-minute timestamp window; checks livemode, account, metadata, currency, payment status, session prefix; `paid_at IS NULL` guard + trigger grants once; reservation before upstream; 402/429 paths; test/live mode key checks; account identity check. | Refunds/disputes not handled by the Worker (README: operator reconciliation); 5xx/timeout leaves credits reserved until reconciliation; live mode source supported but not exercised; Stripe live key must never be used in tests. | SOURCE ONLY / SYNTHETIC HARNESS |
| Prompt injection / model misuse | No tool calls, no connectors/MCP, no shell access from model output; AI results are previewed before replace/insert; only exact-span fixes merge into live suggestions. | A user can still paste or apply model output; prompts include editor text by design. Document clearly that writers should review AI output. | SOURCE ONLY |
| Supply chain / update tampering | Updater allows only GitHub hosts, verifies SHA-256 before running installer; release checksums published; lockfile pinned; third-party notices exist. | Windows binaries unsigned; macOS ad-hoc, not notarized; `npm audit`/SBOM not in baseline; Electron and dependency updates need review. | SOURCE ONLY |
| Local data exposure on shared PC | Data in per-user app data folder; AI secrets encrypted; settings/style/dictionary plain JSON. | No app-level lock; deleting the folder is manual; no “clear all local data” button (only providers sign-out and per-feature resets). | SOURCE ONLY |
| Website privacy contradiction | Site source has no analytics script; no cookies set by the site code; Cloud token in sessionStorage; Worker CORS is restricted to `WEB_ORIGIN` (`https://habiff.github.io`) for web routes. | `public/privacy/index.html` line 94 mentions possible aggregate analytics, conflicting with README “no analytics”; fix the copy and verify the deployed Worker version matches the reviewed source. | SOURCE ONLY (gap) |

## 7. Not verified here

- No live traffic capture in an installed Windows or macOS app; no VirusTotal,
  firewall or proxy inspection.
- No real external AI account sign-in, no real Cloud OAuth, no Stripe test or
  live checkout performed from this sandbox.
- No real browser extension run recorded in this document. The sibling
  browser-harness report (`docs/evidence/browser-matrix.md`, when present)
  records Chromium synthetic results; Firefox/Edge/Safari remain untested.
- No Cloudflare deployment, D1 retention, or operator reconciliation receipts.
- Evidence for P5-specific fixes is recorded in
  [`cloud-test-evidence.md`](cloud-test-evidence.md) and
  [`credential-review.md`](credential-review.md) when present.
