# Browser extension tests

These checks load the unpacked extension from `extension/` into headless Chromium and talk to a mock local bridge on `127.0.0.1`. They use synthetic text and canary tokens only. Nothing leaves the machine and no Pencraft desktop app is needed.

## Run

```sh
# Playwright with Chromium must be installed. Point PENCRAFT_PLAYWRIGHT at a
# folder that has node_modules/playwright, or install playwright in the repo.
PENCRAFT_PLAYWRIGHT=/path/to/folder node tests/browser/run.mjs
```

In the Linux build sandbox there are no system Chromium libraries or fonts. They were extracted under `/tmp/chromium-root` and `/tmp/fonts`; `run.mjs` picks those up when they exist. Elsewhere, install Chromium's normal runtime libraries (`npx playwright install-deps chromium`) and run the command as-is.

The runner writes:

- `tests/browser/results/latest.json` — every check with pass/fail and details.
- `docs/evidence/browser/*.png` — screenshots of the real rendered extension UI.

## What is covered

- Popup onboarding: version, missing token, wrong-token rejection with a clear message, correct token, diagnostics copy without the token, tone toggle, turned-off site list.
- Standard `textarea` and `input`: bubble count, underlines, hover fix card, Accept (span only), Dismiss, review panel, Add to dictionary, sentence fix-all, AI draft preview before Replace, snippet picker (`\`), symbol snippets, drag position saved per site, per-site off and re-enable.
- `contenteditable`: issues, Accept, ghost/placeholder text exclusion, no snippet expansion.
- Secure/protected fields (`type=password`, `autocomplete` one-time-code/cc-*, name/placeholder-only card, CVV, OTP, passcode fields, read-only, disabled, aria-readonly, aria-disabled): text must never reach the mock bridge and no bubble may appear.
- Hostile page fixture: forged `postMessage` results cannot create or change suggestions; the page cannot read the token.
- Iframes: same-origin and cross-origin editable fields with the `all_frames` content script.
- Bridge restart: popup shows unreachable, extension reconnects, checks resume, one overlay only.
- External badge placement (build21): one badge and one host, anchored beside/above/below the field and never inside it; hover controls stay outside the field and clear of send/voice/attach controls; relocates right/left/below/above when space or obstacles require it; hides when no safe space exists and reappears when space returns; ChatGPT-style multiline composer growth, 125% zoom, simulated 150% DPI, and wrong-target isolation (the decoy field is unchanged).

## Files

- `ws.mjs` — minimal RFC 6455 WebSocket server (text frames).
- `bridge.mjs` — mock bridge using the same JSON messages as `desktop/electron/extension-bridge.ts`.
- `fixtures/` — local HTML pages with synthetic fields and canary strings.
- `run.mjs` — Playwright runner and assertions.

## Not covered

- Firefox, Edge, Safari, store installs, real Google Docs canvas, real Gmail/Docs pages, real desktop bridge integration beyond the message shapes above, screen readers and keyboard-only navigation. These are listed as NOT TESTED in `docs/evidence/browser-matrix.md`.
