# Browser/editor compatibility matrix (extension, candidate 2.2.0)

Date: 2026-12-25. Candidate branch `candidate/2.2.0` (HEAD `e42f5f7` plus this
evidence and test files). Linux build sandbox only. **All tests use local
synthetic fixtures and the mock bridge on `127.0.0.1`. No real Gmail, Slack,
Outlook, Google Docs, Notion or other external site was used.**

Labels: **VERIFIED (real browser)** means the check ran in a real browser engine
against the built extension artifact; **SOURCE-CONFIRMED** means read in the
extension source; **SYNTHETIC** means a DOM/page harness without a real browser
or real site; **NOT TESTED** means not run.

## Artifacts under test

| Artifact | SHA-256 | Notes |
| --- | --- | --- |
| `desktop/release/Pencraft-Extension.zip` (42,943 bytes) | `7fa6743ddefc21ddcc4ce038f757b6b90813a9f778937a826113f9453ba44e2e` | Chromium/Edge manifest 2.2.0; unpacked from the zip and loaded in Chromium. Every file in the zip matches `extension/` source (LICENSE matches repository LICENSE). |
| `desktop/release/Pencraft-Extension-Firefox.zip` (43,059 bytes) | `ae591a26f60f429a8e6057f7a6ef910ee4fc3b55c9547c4af460e87ecee7673a` | Firefox manifest 2.2.0 (`browser_specific_settings.gecko.id = pencraft@pencraft.local`, `background.scripts`, `content_security_policy.extension_pages` with `connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:*`). Extracted and installed as a temporary add-on in Firefox 162.0.1. |

The matrix below ran against the 04:04 UTC repack of the same extension source
(Chromium SHA-256 `56c9702a8366d68cf419507a322280a58f32fec25bf3c96e75f1f6ad27bb150c`,
Firefox `969281619051c1678d41fe0fa4cea2180bfbd01ae9ee8d533dd24bc2151922ca`).
The 04:14 UTC repack by `dist:win` was compared file by file with the tested
zips and with `extension/`: all 11 files are byte-identical; only the zip
metadata and therefore the SHA-256 values differ. The table quotes the final
05:23 UTC zips (same sizes, 42,943 and 43,059 bytes). The extension sources
were not changed after the matrix run; the matrix was not re-run on the final
zips.

Chromium: Playwright 1.66.1 `channel: chromium`, headless
`HeadlessChrome/161.0.0.0`. Firefox: Playwright Firefox 162.0.1, headless,
driven through WebDriver BiDi (real DOM and real pointer/key input actions).

## Result summary

| Browser | Checks | Passed | Failed | Raw results |
| --- | --- | --- | --- | --- |
| Chromium (exact zip unpacked) | 183 | 183 | 0 | `tests/browser/editors/results/chromium-latest.json` |
| Firefox 162 (exact zip files, temporary add-on) | 41 | 41 | 0 | `tests/browser/editors/results/firefox-latest.json` |

Before the fixes in this pass the same matrix recorded Chromium 178/182 (4
failed) and Firefox 36/40 (4 failed). All eight failures were fixed in the
extension source and both matrices now pass with zero failures. The older
browser suite (`node tests/browser/run.mjs`) also passes, 76/76 checks.

## What changed in this pass

| Finding | Fix (source) | Verified result |
| --- | --- | --- |
| F1 Fix sentence flattened `<b>/<i>/<a>` in contenteditable | `extension/content.js` `acceptSentence`/`buildSentenceHtml`: when a sentence spans inline elements, the replacement is built from the cloned range node-for-node and applied as one `insertHTML` edit. Plain text spans keep the single range replacement; spans that cannot be mapped cleanly fall back to right-to-left per-fix edits. | Chromium and Firefox: Fix sentence text is correct, `<b>`, `<i>` and `<a href>` survive, one `Ctrl+Z` restores the exact original text and original HTML. |
| F2 Shipped Firefox manifest blocked the local WebSocket | `extension/manifest.firefox.json` adds `content_security_policy.extension_pages` with `connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:*`. | Firefox: the shipped manifest zip connects to the mock bridge (`connections=1`) and shows the two suggestions with no CSP change. |
| F3 Keyboard-only flow lost the session on Tab, Enter on the bubble and Escape | `extension/content.js`: one persistent bubble node is updated in place instead of being rebuilt on each render; Tab in a field with suggestions focuses the bubble button; Enter/Space on the bubble opens the review panel and keeps the field session; Escape closes the panel and returns focus to the field without ending the session; the review panel keeps focus on the focused button when its list is rebuilt; with no suggestions Tab keeps normal next-field behaviour. | Chromium keyboard checks pass: Tab reaches the bubble with count 2, Enter opens the panel and keeps the bubble and session, Escape closes only the panel, panel Accept works with Enter, Tab with no suggestions moves to the next field. |
| F4 Firefox contenteditable Accept turned the following space into U+00A0 | `extension/content.js` `applyIssue`: on Firefox, when the span ends before a plain space in the same text node, the space is included in the same single `insertHTML` edit so it stays U+0020 while Undo still restores the original HTML. | Firefox `#ce-rich`: raw `textContent` is byte-identical (`The quick …`), markup is kept and Undo restores exact original HTML. |

## Chromium editor matrix (VERIFIED in headless Chromium)

Every row was driven through the real extension UI: type or focus the fixture,
wait for the bubble count and underlines, hover the underline, click the hover
card button, read the field, press `Ctrl+Z` with real key events. "Fix sentence"
uses the **hover card** button (not only the review panel). All rows also
verified one extension host and one bubble (no duplicate overlay) and that
underlines exist for spelling and grammar.

| Editor fixture | Accept from card | Undo (exact text) | Fix sentence from card | Undo (one step) | Notes |
| --- | --- | --- | --- | --- | --- |
| Plain `textarea` | PASS | PASS | PASS | PASS | Caret lands at offset 3 after Accept (`selectionStart/End`); Dismiss; Add to dictionary; snippet picker `\` → filter `sig` → Enter; Escape restores the backslash. |
| Plain `input[type=text]` | PASS | PASS | PASS | PASS | Snippet picker inserts a snippet. |
| React 19 controlled `textarea` and `input` | PASS | PASS | PASS | PASS | DOM value and React state (`#react-state`) both change; Ctrl+Z restores both to the original text. |
| Rich `contenteditable` (`Teh <b>quick</b> brown <i>fox</i> jump over the <a href>lazy</a> dog.`) | PASS | PASS | PASS | PASS | Single Accept and Fix sentence both keep `<b>`, `<i>` and `<a>` and the exact original HTML after Undo. |
| Gmail-like compose (`contenteditable` with block lines and ghost placeholder) | PASS | PASS | PASS | PASS | Ghost `CANARY_GHOST_GMAIL_PLACEHOLDER` never reaches the bridge; trailing block whitespace normalized in comparisons. |
| Slack-like composer (`role=textbox`, `data-lexical-editor`, `<p>`) | PASS | PASS | PASS | PASS | Snippets do not open in contenteditable (documented limit, verified). |
| Outlook-like compose (`contenteditable` with `<div>` lines and `<br>`) | PASS | PASS | PASS | PASS | Same. |
| ProseMirror-like editor (`.ProseMirror`, placeholder element) | PASS | PASS | PASS | PASS | Placeholder `CANARY_GHOST_PROSE` never reaches the bridge. |
| `contenteditable="plaintext-only"` | PASS | PASS | PASS | PASS | Same. |
| ARIA combobox input (`role=combobox`, listbox present) | PASS | PASS | PASS | PASS | Text checked, fixed and undone. |
| Open shadow-DOM `textarea` inside a custom element | PASS | PASS | not run | PASS | Detected, checked (bubble count 2), Accept changes the shadow field, Undo restores it. Fix sentence not run as a separate step for this fixture. |
| Same-origin iframe `textarea` | PASS | PASS | not run | PASS | Hover card appears inside the frame; Accept and Undo work. |
| Cross-origin iframe `textarea` and `contenteditable` | PASS | PASS (both) | PASS (contenteditable) | PASS | Each frame has its own single overlay/bubble; sentence fix and undo work inside the cross-origin frame. |
| Canvas-only surface (Google-Docs-like, no DOM text) | NOT SUPPORTED | — | — | — | Canvas content and typed keys never reach the bridge; no bubble is shown. The extension has no canvas adapter; this is an explicit gap, not a false claim. |
| Secure/protected fields (16 fixtures: password, `autocomplete` one-time-code/cc-*, name/placeholder-only card, CVV, OTP, passcode, read-only, disabled, read-only textarea, `aria-readonly`, `aria-disabled` wrapper, contenteditable labelled Password, textarea labelled One-time code, input in "Security code" label) | Excluded | — | — | — | For every field: no bridge check text containing the field text or canary, and no bubble. Control field still checked. Verified in Chromium and (4 fields) in Firefox. |

Other Chromium checks:

| Area | Result | Detail |
| --- | --- | --- |
| Stale results (out-of-order check responses) | PASS | Mock bridge held the old `check` response, a newer text produced a newer result, then the old response was released; bubble count stayed 1 and the card showed the `recieve → receive` fix, not the old `Teh` text. |
| Stale Accept while the field changed (review panel open) | PASS | Field changed programmatically (old span moved); Accept was rejected, the field was unchanged and no `fix_accepted` was reported; accepting after the fresh check changed only the current span. |
| Focus switch to another field | PASS | Old field text unchanged; new field became the active target; old review panel closed. |
| Viewport clipping 320×640, 390×844, 1440×900 | PASS | Bubble, hover card and review panel stay inside the viewport at all three widths; the overlay adds no horizontal page overflow. Screenshots: `results/chromium-card-320.png`, `chromium-panel-320.png`. |
| Built site (`dist/`) at 320 / 390 / 1440 | PASS | No horizontal overflow (`scrollWidth == innerWidth`), heading and live demo present with styles loaded at all widths. Supplemental check against the current `dist/` build (not rebuilt here). |
| Keyboard / accessibility | PASS | Bubble is a focusable button. Tab from a field with suggestions focuses the bubble and keeps the count; Enter on the focused bubble opens the review panel and keeps the field session; Escape closes the panel without ending the session and returns focus to the field; Escape inside the AI box closes the panel and keeps the session; the panel Accept button is focusable and works with Enter; Tab with no suggestions moves to the next field. |
| Page errors | PASS | No uncaught page errors in any fixture. |

## Firefox 162 matrix (VERIFIED in real Firefox, headless temporary add-on)

The temporary add-on was built from the exact Firefox zip files. One test-only
background script (`fx-test-config.js`, added to `background.scripts` in the
temporary copy) injects the mock bridge port/token because WebDriver BiDi does
not allow navigating to `moz-extension://` pages, so the popup storage form
cannot be driven in Firefox here.

| Check group | Result | Detail |
| --- | --- | --- |
| Shipped Firefox manifest: content script | PASS | Content script loads; bubble appears. |
| Shipped Firefox manifest: bridge WebSocket | PASS | With the shipped `content_security_policy.extension_pages` the background event page connects to the mock bridge (`connections=1`). |
| Shipped Firefox manifest: suggestions | PASS | Two suggestions appear with the shipped manifest; no test-only CSP is added. |
| `textarea`: Accept, Undo, Fix sentence, Undo, Add to dictionary, snippet picker open/filter/Enter | PASS | Real content fixed in the field; `fix_accepted` counts 1 and 2; `Ctrl+Z` restores exact original text after both; one overlay/bubble; underlines drawn. |
| Rich `contenteditable`: Accept | PASS | Visible text and `<b>/<i>/<a>` markup preserved; raw `textContent` is byte-identical (regular U+0020 space, not U+00A0). |
| Rich `contenteditable`: Undo after Accept | PASS | Exact original HTML restored. |
| Rich `contenteditable`: Fix sentence | PASS | Text is corrected, `<b>/<i>/<a>` are preserved and one Undo restores the original HTML. |
| Gmail-like ghost text | PASS | Ghost placeholder never reaches the bridge; real compose text is checked. |
| Secure fields `#pw`, `#otp`, `#card`, contenteditable labelled Password | PASS | No bridge text containing field text/canary; no bubble. |
| Canvas-only surface | PASS | Canvas text never read/sent; no bubble. |
| Stale check (delayed old response) | PASS | Old response released after a newer result was applied; count stayed 1 and card showed the current `recieve` fix. |

Not tested in Firefox here: popup UI/storage form, iframes, keyboard-only and
screen readers, viewport clipping, drag/off-site toggles, AI/draft flows, real
sites. Chromium covers the fixtures listed above; absence of a Firefox run is a
gap, not a pass.

## Coverage limits

- Real Gmail, Google Docs, Notion, Slack web, Outlook web and other live sites
  were **NOT TESTED**. The fixtures model their DOM shapes only.
- Google Docs canvas has no adapter: not supported, and no bubble is shown.
- Edge, Brave, Arc, Opera and Safari were **NOT TESTED** in a real browser. The
  Chromium zip is the same Manifest V3 package used by Chromium/Edge; only
  Chromium ran here.
- Screen readers, high-contrast/forced-colors, IME composition, drag/move and
  per-site toggle in matrix fixtures, AI/draft preview flows, and the popup in
  Firefox were not part of this matrix (the first four are partly covered by
  `tests/browser/run.mjs` in Chromium; the Firefox popup could not be opened via
  WebDriver BiDi).
- Firefox was run as a temporary add-on from the extracted Firefox zip with
  only the test config script described above; Firefox iframes, keyboard-only
  flow, viewport clipping and real sites were not run.
- All checks use synthetic text and a mock bridge. No real desktop app, real
  token or real account was involved.
- The F4 Firefox space fix is verified for the rich-contenteditable fixture
  (span ending before a plain space in the same text node); other boundary
  shapes were not separately tested.

## Reproduce

```sh
# Chromium (from the repo root; libs as in tests/browser/README.md)
PENCRAFT_PLAYWRIGHT=/tmp/pw node tests/browser/editors/run-chromium.mjs
# Firefox (Playwright Firefox build + libs under /tmp/ffroot; see tests/browser/editors/README.md)
node tests/browser/editors/run-firefox.mjs
# The older browser suite (unpacked extension/ source, Chromium)
PENCRAFT_PLAYWRIGHT=/tmp/pw node tests/browser/run.mjs
```

Raw results:

- `tests/browser/editors/results/chromium-latest.json`
- `tests/browser/editors/results/firefox-latest.json`
- Screenshots in `tests/browser/editors/results/` (`chromium-card-320.png`,
  `chromium-panel-320.png`, `chromium-site-320.png`,
  `chromium-keyboard-panel.png`, `chromium-textarea-snippet.png`).
