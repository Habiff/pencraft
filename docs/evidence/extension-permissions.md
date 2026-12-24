# Extension permissions, bridge contract and token handling

Date: 24 December 2026
Scope: `extension/` on private branch `candidate/2.2.0` (manifest version 2.1.3; the 2.2.0 bump is pending).
Evidence: source inspection plus the real Chromium run recorded in [`browser-matrix.md`](browser-matrix.md). Linux only; Firefox, Edge and Safari were not run.

## Manifest permissions

| Item | `manifest.json` (Chromium / Edge) | `manifest.firefox.json` (Firefox 121+) |
| --- | --- | --- |
| Manifest | MV3 | MV3 |
| `permissions` | `storage` | `storage` |
| `host_permissions` | `http://127.0.0.1/*` | `http://127.0.0.1/*` |
| `content_scripts.matches` | `http://*/*`, `https://*/*` | `http://*/*`, `https://*/*` |
| `content_scripts.all_frames` | `true` | `true` |
| `content_scripts.match_about_blank` | `true` | `true` |
| `content_scripts.run_at` | `document_idle` | `document_idle` |
| Background | `service_worker: background.js` | `scripts: [background.js]` (event page) |
| Action | `popup.html`, title `Pencraft`, icons 16/48/128 | Same |
| `browser_specific_settings.gecko` | — | id `pencraft@pencraft.local`, `strict_min_version: 121.0` |

Not requested: `tabs`, `activeTab`, `scripting`, `webRequest`, `cookies`, `history`, `downloads`, `clipboardWrite`, `management`, `nativeMessaging`, optional permissions, `externally_connectable`, `web_accessible_resources`.

- `chrome.tabs.query` and `chrome.tabs.sendMessage` are used without the `tabs` permission. Chrome allows this; tab metadata is limited to what the extension has access to, and the extension only uses tab ids and sends internal messages.
- The popup reads the clipboard through `navigator.clipboard.writeText` from a button click; no clipboard read is performed.
- The extension has no remote code and loads no external resources. The popup links to the website and GitHub in new tabs.

### Content script scope and why `all_frames` stays

The content script is injected into every `http`/`https` frame, including `about:blank` frames whose parent is http(s). This is the same broad scope as the 2.1.3 release; no permission was added or removed in this work.

Keeping `all_frames: true` was a tested decision:

- In Chromium, fields inside same-origin and cross-origin iframes were checked and fixed in place (`docs/evidence/browser-matrix.md`, iframe scenario).
- The background service worker tracks the active field per `tabId/frameId`; each frame draws its own bubble only inside its viewport.
- Restricting to the top frame would break web editors and forms that live in iframes, and would not reduce the main privacy boundary: the content script only reads the focused editable element and only after it is allowed by the sensitive-field filter.

Residual scope risk: the script is present in pages where Pencraft is not used. It does not collect or send anything until the desktop bridge is connected and a non-sensitive editable field is focused. A future version could offer an optional per-site site-access request instead of a static all-sites content script, but that would change the install experience and was not done.

### Sensitive fields excluded before reading

`content.js` `isEditableElement()` and the new `isSensitiveField()` reject a field (or contenteditable root) when any of these match. This is checked before any text is read:

1. `el.closest('[aria-readonly="true"], [aria-disabled="true"], [contenteditable="false"]')`.
2. `autocomplete` tokens: `current-password`, `new-password`, `one-time-code`, any `cc-*` token, `password` (also a broader `/password|one-time-code|cc-/i` check).
3. Computed `-webkit-text-security` other than `none`.
4. `input` types other than `text`, `search`, `email`, `url`, `tel` or empty (so `password`, `number`, `hidden`, `date` and others are never checked).
5. `disabled` or `readOnly` inputs and textareas; `aria-disabled="true"` contenteditable roots.
6. **Added in this work:** common security tokens in `name`, `id`, `placeholder`, `aria-label` or `data-testid` (`password`, `passwd`, `passcode`, `pwd`, `otp`, `totp`, `mfa`, `2fa`, `cvv`, `cvc`, `csc`, `cardnumber`, `card-number`, `creditcard`, `debitcard`, `iban`, `routingnumber`, `securitycode`, `onetimecode`, `socialsecurity`, `ssn`), or common security wording in those attributes or in the field's `labels` / wrapping `<label>` text (`password`, `passcode`, `one-time code`, `verification code`, `security code`, `card number`, `credit card`, `debit card`, `cardholder`, `name on card`, `expiry/expiration date`, `cvv`, `cvc`, `iban`, `routing number`, `social security`, `ssn`).
7. Inside `contenteditable`, text nodes marked `aria-hidden="true"`, `data-placeholder`, `contenteditable="false"`, `aria-readonly="true"` or with placeholder/ghost classes (`placeholder`, `ghost-text`, `is-placeholder`, `ProseMirror-placeholder`) are skipped, and CSS-hidden text is skipped.

Verified with a Chromium fixture: password, one-time-code, cc-number, cc-name, name/placeholder-only card number, CVV, OTP, passcode, read-only input and textarea, disabled input, aria-readonly and aria-disabled contenteditable produced zero bridge messages and no bubble; a normal text field was still checked. See `browser-matrix.md`.

Limit: this is a heuristic. A field with none of these hints (for example a contenteditable labelled only by a nearby `<div>`) can still be checked. The filter intentionally errs toward excluding fields whose labels mention these terms.

## Local bridge protocol contract

Transport: loopback WebSocket `ws://127.0.0.1:<port>/ws?token=<token>`. The desktop bridge tries ports `47631` to `47642` (`desktop/electron/extension-bridge.ts`, `BASE_PORT = 47631`); the popup port field can be set to any port 1024–65535. Background connects, sends a heartbeat every 4 seconds, and reconnects every 3 seconds after a close or error. Message size is capped in the desktop bridge at 128 KiB; check text is sliced to 20,000 characters on both sides.

Messages are JSON objects. `id` is a per-request string chosen by the extension. The desktop sends `{type: "welcome", app: "Pencraft", version: 1}` on connect.

### Extension → desktop

| Type | Fields | Reply | Notes |
| --- | --- | --- | --- |
| `heartbeat` | — | none (desktop records `lastHeartbeat`, optional `url`) | Every 4 s while connected; keeps the desktop overlay dedup alive |
| `hello` | `url?` | none | Desktop handler exists; current background does not send it |
| `field-focus` | `active: boolean`, `url?` | none | Sent when an editable field is activated or left; desktop hides its own overlay in Chromium/Firefox windows for about 3.6 seconds after the last active report (`fieldUntil = now + 3600` ms, refreshed while active) |
| `check` | `text` | `check_result` with `id`, `issues`, `languageName`, `tone`, `stats` or `error` | Local built-in checks only |
| `check_ai` | `text` | `ai_result` with `id`, `issues`, `engineLabel` or `error` | Only when an AI engine is ready in the desktop app |
| `get_snippets` | — | `snippets_result` with `id`, `snippets` | Snippets come from desktop Settings |
| `add_dictionary` | `word` | `dictionary_result` with `id`, `ok`, `word` | Adds a word to the personal dictionary |
| `fix_accepted` | `count`, `category?` | none | Updates local 7-day fix insights on the desktop; no text is sent |
| `write` | `instruction`, `text` | `write_result` with `id`, `text` or `error` | AI draft for the bubble's Write box; preview shown before insert |

Internal `chrome.runtime` messages: content scripts send `pc-check`, `pc-check-ai`, `pc-add-dictionary`, `pc-write`, `pc-snippets`, `pc-fix-accepted` and `field-focus`, and read `status`; the popup sends only `status` and `config`; background replies with `pc-result`, `pc-bridge` and `pc-tone-pref`. Background handles no other message types.

### Desktop → extension (via background)

| Type | Fields | Meaning |
| --- | --- | --- |
| `check_result` | `id`, `issues[]`, `languageName?`, `tone?`, `stats?` or `error` | Built-in suggestions; each issue has `start`, `end`, `original`, `replacement`, `category`, `note`, `source` |
| `ai_result` | `id`, `issues[]`, `engineLabel?` or `error` | AI suggestions; merged after the built-in list |
| `snippets_result` | `id`, `snippets[]` | `id`, `trigger`, `expansion`, `note?` |
| `dictionary_result` | `id`, `ok`, `word` | Word accepted |
| `write_result` | `id`, `text?` or `error` | Draft returned for preview |
| `welcome` | `app`, `version` | Sent by the desktop bridge on upgrade; background ignores it |

Background resolves one pending request by `id`; unresolved requests time out after 20 seconds (90 seconds for `write`) with `{error: "timeout"}`. A closed socket fails pending requests with `{error: "offline"}`.

## Token handling

- The desktop generates the per-install token in `Store` (`randomBytes(24).toString("hex")`, 48 hex characters, validated as 32–96 hex on load) and exposes **Copy** / **New token** in Settings → Browser extension.
- The token is sent to the bridge as the `token` query parameter of the loopback WebSocket URL. The desktop bridge compares it in constant time (`timingSafeEqual`) and rejects a missing or wrong token with `HTTP 401` before upgrading. In Chromium this shows as a failed WebSocket; the popup now distinguishes it from a closed app using `GET /health`.
- The extension stores the token, port, `enabled` and `showTone` in `chrome.storage.local`. It is not stored in page storage, cookies, the page DOM or logs.
- Background `status` returns `token` only to extension pages (`chrome-extension://<own id>/...`) or to senders with no tab (the real popup and the service worker). Content scripts on http(s) pages receive `token: undefined`; `config` is ignored from them. This was tightened-code-reviewed and tested: a web page cannot access `chrome.runtime` at all, and the hostile fixture could not read the token.
- The popup shows the token in an `input type="password"` field. **Copy diagnostics** includes version, status, port, auto-connect, tone preference, last error and turned-off sites, and explicitly excludes the token (`extension/popup.js`, tested).
- On token rotation the desktop closes the active bridge client (`disconnectClients`); the extension's next reconnect fails with a rejected token until the new token is pasted into the popup.
- The token is a bearer secret for the local bridge. Anything that can read the extension's own storage (a local process with access to the browser profile, or someone with the unlocked browser) can read it. This is the normal Chrome extension storage model; no attempt is made to claim OS-keychain protection for it. The desktop keeps its own token in `settings.json` (not encrypted; it only guards loopback access).

## Storage keys (extension side)

| Key | Written by | Contents |
| --- | --- | --- |
| `port`, `token`, `enabled`, `showTone` | popup → background `config` | Bridge settings; defaults `47631`, empty, `true`, `true` |
| `pcOffSites` | content script power control, popup "Turn on" | Array of hostnames where the bubble is off |
| `pcBubble` | content script drag/menu | Map of hostname → `{dx, dy}` bubble offsets |

No checked text, suggestions, drafts or dictionary words are stored by the extension. Text is passed through memory to the local bridge only.

## Popup and diagnostics changes

- `popup.html` now shows the manifest version in the subtitle and has a **Copy diagnostics** button after the status message.
- `popup.js` builds the diagnostics report (no token), copies it, confirms, and listens for `pcOffSites` storage changes so the turned-off list updates while the popup is open.
- `background.js` `diagnoseFailure()` probes `http://127.0.0.1:<port>/health` with a 1.5 s timeout after a failed connection to tell "token rejected" from "app not reachable". It never puts the token in an error string or a health request.
- `background.js` trusts extension pages for `status`/`config` as described above; no new permission is needed because `sender.url` is set by Chrome.
- `content.js` keeps one snippet-picker element alive in its shadow root while open and adds a capture-phase Escape handler, so renders cannot drop focus or strand the picker.

## Residual risks and open items

- **Token in query string:** loopback only and masked from pages, but it appears in the WebSocket URL (visible in extension DevTools and potentially local endpoint logs). A future version could move to a subprotocol header or a short-lived nonce. Not changed now to keep the desktop bridge wire-compatible with 2.1.3.
- **Any local process can reach the bridge port:** it gets `HTTP 401` on the WebSocket without the token and can read `GET /health` (app name only). The bridge does not check `Origin`, because the caller is a browser extension service worker (its Origin is `chrome-extension://<id>`); the token is the access control. No text is returned on `/health`.
- **Broad content-script injection:** required for live checking; see above. Sensitive-field filtering is heuristic.
- **Open shadow root:** the page can inspect the extension's overlay DOM (it contains suggestion text derived from the page's own text, no token and no other page's data). Chrome does not offer a closed shadow root as a confidentiality boundary against the host page in a meaningful way; noted as low risk.
- **Firefox untested:** the event-page manifest packs but its background lifecycle and `browser`/`chrome` Promise differences were not run in Firefox.
- **No store listing:** side-loading requires developer mode; Chrome Web Store and Firefox AMO review were not attempted.
- **Popup tested as a tab:** the real toolbar popup cannot be opened in headless Chromium, so the popup was loaded at `chrome-extension://<id>/popup.html`. With the extension-page trust change it behaves as in the toolbar; toolbar sizing/overflow at 100% and 200% zoom remains untested.
