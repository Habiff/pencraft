# Pencraft browser extension

Live underlines, a corner badge and one-click fixes for web text boxes in Chrome and Edge (Manifest V3): Gmail, Google Docs, Notion, and any `textarea`, text `input` or `contenteditable`.

The extension does **not** call any cloud service. It sends text over a localhost WebSocket to the Pencraft desktop app on the same PC (`127.0.0.1`) using your local bridge token, and the app runs the same built-in Harper/Hunspell checks and your chosen AI engine. When the extension is connected, Pencraft hides its desktop underlines for Chromium windows so you do not see two badges.

## Install (load unpacked)

1. Get the extension files in one of two ways:
   - Download `Pencraft-Extension.zip` from the latest Pencraft GitHub release and unzip it. It contains one folder: `pencraft-extension/`.
   - Or use the folder bundled with the installed app: `resources\extension` next to `Pencraft.exe`. In Pencraft, **Settings → Browser extension → Open extension folder** opens it for you.
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge, Brave, Arc, Opera).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the `pencraft-extension` folder (or `resources\extension`).
5. Open the Pencraft desktop app: **Settings → Browser extension**. Click **Copy** for the local bridge token (and check the port, default `47631`).
6. Click the Pencraft icon in the browser toolbar, paste the token, and press **Save & connect**.
7. Type in Gmail, Google Docs, Notion or any web text box. Hover an underline to see the fix card, or click the corner badge to open the list.

Pencraft updates itself from GitHub Releases through **Settings → Software updates** in the desktop app. After an update, reload the extension on the browser extensions page if the browser shows it as outdated.

## How it works

- `background.js` keeps one WebSocket to `ws://127.0.0.1:<port>/ws?token=<token>` and sends a heartbeat every 4 seconds. It forwards `check`, `check_ai`, `add_dictionary`, `get_snippets` and `write` requests from tabs, reports connection status to content scripts and the popup, and reconnects every 3 seconds when the bridge closes.
- `content.js` finds the focused editable field, renders underlines and the badge in a Shadow DOM, and measures text with `Range.getClientRects()` (contenteditable) or a synced mirror element (textarea/input). It runs in every http/https frame, so fields in iframes get their own bubble.
- Fixes use `document.execCommand('insertText')` after selecting only the issue range, with an `InputEvent` fallback. This keeps the browser's undo stack, React state and editors such as ProseMirror, Lexical and Gmail working. A sentence with several fixes can be applied in one step.
- Password fields, one-time-code and card autocomplete fields, read-only/disabled fields, and fields whose name, id, placeholder, aria-label or label uses common security wording (card number, CVV, OTP, passcode and similar) are never read or sent. Ghost and placeholder text inside contenteditable editors is skipped.
- The token stays on this PC. Press **New token** in Pencraft Settings to revoke access; paste the new token into the popup.

## Files

- `manifest.json` — MV3 manifest (Chromium/Edge). `manifest.firefox.json` is the Firefox 121+ event-page variant used for the Firefox zip.
- `background.js` — bridge client, request routing, heartbeat, reconnect, failure diagnosis.
- `content.js` — editable and sensitive-field detection, extraction, underlines, badge, fix card, review panel, AI box, snippet picker.
- `popup.html`, `popup.css`, `popup.js` — token and port settings with live status, version, diagnostics copy (no token) and turned-off site list.
- `icons/` — toolbar and store icons.

## Diagnostics

Open the popup to see whether the bridge is connected. **Copy diagnostics** copies the extension version, connection status, port, preferences, last error and turned-off sites; it never includes the bridge token. If the token is wrong, the popup says the token was rejected (the bridge answered health but refused the WebSocket). Wrong tokens are rejected by the desktop bridge with an HTTP 401 on the upgrade.

## Tests

Real headless Chromium tests for this extension live in [`tests/browser/`](../tests/browser/). They load the unpacked folder, use a mock local bridge and synthetic canary text, and cover onboarding, standard inputs, contenteditable, secure fields, a hostile page, iframes, snippets, drag, per-site off and reconnect. Results and limits are in [`docs/evidence/browser-matrix.md`](../docs/evidence/browser-matrix.md) and [`docs/evidence/extension-permissions.md`](../docs/evidence/extension-permissions.md).

## Limits

- The content script matches all http/https frames. Fields in same-origin and cross-origin iframes work in Chromium tests, but real sites such as Gmail, Google Docs and Notion have not been tested here. Google Docs canvas has no special adapter.
- Very large text is limited to 20,000 characters per check.
- The AI pass only runs when the desktop app has an AI engine selected (downloaded Light AI, or a connector/custom model set). The AI box shows a draft first; it changes the field only after **Replace text** or **Insert**.
- Snippets work in standard textareas and text inputs, not in contenteditable editors.
- Sensitive-field exclusion is a heuristic. A field with none of the usual type, autocomplete, name, id, placeholder, aria-label or label hints can still be checked.
- Chrome Web Store / Edge Add-ons / Firefox AMO listings are not set up; load the folder unpacked or as a temporary add-on for now. Firefox, Edge and Safari were not tested in this work.

## License

The Pencraft browser extension is part of the [MIT-licensed core](../LICENSE).
