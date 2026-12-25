# Editor compatibility matrix (browser extension)

This folder extends `tests/browser/run.mjs` with an editor-focused matrix for the
built Pencraft extension (candidate 2.2.0). It uses only local synthetic fixture
pages and the mock local bridge in `tests/browser/bridge.mjs`. No real Gmail,
Slack, Outlook or Google accounts and no external sites are used.

## Files

- `fixtures/matrix.html` — plain textarea/input, rich contenteditable (bold,
  italic, link), Gmail-like compose with ghost placeholder, Slack-like (Lexical
  attributes), Outlook-like, ProseMirror-like, plaintext-only contenteditable,
  ARIA combobox, open shadow-DOM textarea, page-edge textarea.
- `fixtures/react.html` + `react-app.jsx` (bundled to `react-app.js` with the
  desktop `esbuild` and React 19) — controlled input and textarea.
- `fixtures/secure.html` — protected/credential fields including contenteditable
  labelled Password and textarea labelled One-time code.
- `fixtures/canvas.html` — canvas-only Google-Docs-like surface (no DOM text).
- `fixtures/iframe-host.html` / `iframe-child.html` — same-origin and
  cross-origin iframe editors.
- `run-chromium.mjs` — loads the extension **unpacked from the exact built zip**
  `desktop/release/Pencraft-Extension.zip` in headless Chromium (Playwright),
  runs 183 checks and writes `results/chromium-latest.json` plus screenshots.
- `run-firefox.mjs` — loads the exact built Firefox zip
  (`desktop/release/Pencraft-Extension-Firefox.zip`) into real headless Firefox
  162 through WebDriver BiDi as a temporary add-on, runs 41 checks and writes
  `results/firefox-latest.json`. See the deviations noted below.
- `results/` — raw JSON results and screenshots.

Evidence write-up: [`docs/evidence/browser-editor-matrix.md`](../../../docs/evidence/browser-editor-matrix.md).

## Run

```sh
# Chromium (Playwright with Chromium installed)
PENCRAFT_PLAYWRIGHT=/path/to/playwright-folder \
  node tests/browser/editors/run-chromium.mjs

# Firefox (Playwright Firefox build; libs extracted as in the build sandbox)
PENCRAFT_FIREFOX_BIN="$HOME/.cache/ms-playwright/firefox-1589/firefox/firefox" \
  node tests/browser/editors/run-firefox.mjs
```

In the bare Linux build sandbox set
`LD_LIBRARY_PATH=/tmp/chromium-root/usr/lib/x86_64-linux-gnu:/tmp/chromium-root/lib/x86_64-linux-gnu`
and `FONTCONFIG_FILE=/tmp/fonts/fonts.conf`. The Firefox script also adds
`/tmp/ffroot/usr/lib/x86_64-linux-gnu` (GTK3, cairo-gobject, gdk-pixbuf and
friends extracted from Ubuntu 24.04 packages). If Firefox or those libraries are
missing, the script records `NOT TESTED` in its JSON and exits 0.

## Firefox harness deviations

- WebDriver BiDi does not allow navigating to `moz-extension://` pages, so the
  popup form cannot be used to store the bridge token/port in Firefox here. A
  test-only background script (`fx-test-config.js`) injects the mock bridge port
  and token into `chrome.storage.local` in the temporary copy. The popup storage
  form itself is covered in Chromium only.
- The shipped Firefox manifest carries `content_security_policy.extension_pages`
  with `connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:*`, so the local
  bridge connects with the exact zip manifest. The only test-only addition is
  `fx-test-config.js` in `background.scripts`.
- The Firefox run covers textarea, contenteditable, ghost text, secure fields,
  canvas-only, snippets and stale results. Firefox iframes, keyboard-only,
  viewport clipping, popup UI, real sites and screen readers are not covered
  here.
