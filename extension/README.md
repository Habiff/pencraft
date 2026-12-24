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

- `background.js` keeps one WebSocket to `ws://127.0.0.1:<port>/ws?token=<token>` and sends a heartbeat every 4 seconds. It forwards `check`, `check_ai` and `add_dictionary` requests from the tab.
- `content.js` finds the focused editable field, renders underlines and the badge in a closed Shadow DOM, and measures text with `Range.getClientRects()` (contenteditable) or a synced mirror element (textarea/input).
- Fixes use `document.execCommand('insertText')` after selecting only the issue range, with an `InputEvent` fallback. This keeps the browser's undo stack, React state and editors such as ProseMirror, Lexical and Gmail working.
- The token stays on this PC. Press **New token** in Pencraft Settings to revoke access; paste the new token into the popup.

## Files

- `manifest.json` — MV3 manifest.
- `background.js` — bridge client, request routing, heartbeat.
- `content.js` — editable detection, extraction, underlines, badge, fix card, review panel.
- `popup.html`, `popup.css`, `popup.js` — token and port settings with live status.
- `icons/` — toolbar and store icons.

## Limits

- Top frame only; fields inside cross-origin iframes are not handled.
- Very large text is limited to 20,000 characters per check.
- The AI pass only runs when the desktop app has an AI engine selected (Light AI downloaded, or a connector/custom model set).
- Chrome Web Store / Edge Add-ons listing is not set up; load the folder unpacked for now.

## License

The Pencraft browser extension is part of the [MIT-licensed core](../LICENSE).
