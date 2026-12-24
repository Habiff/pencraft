# Pencraft

<p>
  <a href="https://github.com/vyva360-byte/pencraft/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/vyva360-byte/pencraft?style=flat-square&label=release"></a>
  <a href="#install"><img alt="Platform: Windows and macOS" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-17694f?style=flat-square"></a>
  <a href="LICENSE"><img alt="License: PolyForm Noncommercial 1.0.0" src="https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-111413?style=flat-square"></a>
  <a href="https://github.com/vyva360-byte/pencraft/releases"><img alt="GitHub downloads" src="https://img.shields.io/github/downloads/vyva360-byte/pencraft/total?style=flat-square"></a>
</p>

<img src="docs/assets/banner.png" alt="Pencraft: write your best, everywhere you type. Fixes under your words as you type; hover to review, click to accept." width="100%">

**Pencraft** is a real-time writing assistant for Windows 10/11 and macOS 13+. Type normally in Notepad, Word, Outlook, Teams, Pages, Mail or any other app with a text box: Pencraft checks the field you are typing in, marks mistakes as you go, shows how many fixes are waiting in a small badge, and lets you accept a fix in place with one click. No selection, no keyboard shortcut and no clipboard needed.

- **Download (Windows):** [Pencraft-Setup.exe](https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-Setup.exe)
- **Download (macOS):** [Apple Silicon (arm64)](https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-mac-arm64.zip) · [Intel (x64)](https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-mac-x64.zip)
- **Browser extension:** [Pencraft-Extension.zip](https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-Extension.zip) (also included in the app under `resources\extension` on Windows or `Contents/Resources/extension` on macOS)
- **Releases:** https://github.com/vyva360-byte/pencraft/releases
- **Source:** https://github.com/vyva360-byte/pencraft
- **License:** PolyForm Noncommercial 1.0.0 — public source, free for non-commercial use, with a commercial license for business use. See [`LICENSE`](LICENSE) and [`COMMERCIAL-LICENSE.md`](COMMERCIAL-LICENSE.md).

> Neither build is code-signed yet. On Windows, SmartScreen may warn you the first time: choose **More info → Run anyway**. On macOS, right-click (or Control-click) Pencraft in Applications, choose **Open**, then **Open** again; the macOS builds are ad-hoc signed so Apple Silicon Macs can run them. Each release attaches SHA-256 files (`Pencraft-Setup.exe.sha256`, `Pencraft-mac-arm64.zip.sha256`, `Pencraft-mac-x64.zip.sha256`), and the Windows updater checks the installer hash before install.

## What Pencraft does

1. **Checks while you type.** Focus a text box in any app. About 280 ms after you stop typing (30 ms after a full stop, `!`, `?` or a new line), built-in checks run on your PC. On Windows, coloured underlines appear beneath the words that need attention. On macOS, the badge and the fix list carry the same suggestions.
2. **Shows a small badge.** A floating badge shows the number of fixes for the text box. Click it to open the review list, or hover an underline (Windows) to open a fix card.
3. **Fixes in place without stealing focus.** The card shows the correction (for example `Teh → The`) with **Accept**, **Dismiss** and **Add to dictionary**. Accept changes only that word in your app, leaves the rest of the text alone, never touches your clipboard, and keeps **Ctrl+Z** working.
4. **Adds AI only if you want it.** Built-in checks need no internet or account. Sign in to **GitHub Copilot**, **Claude** or **ChatGPT** in your browser with no API key, download the small optional **Light AI** (CPU only), or let Pencraft find AI you already have on your PC or in your environment variables.
5. **Covers the browser too.** A Manifest V3 extension in `extension/` brings underlines, the pill, the fix card and one-click fixes to Gmail, Google Docs, Notion and any web text box in Chromium browsers.
6. **Stays out of the way.** Pencraft lives in the tray. Pause all live checking or pause only the current app from the tray. A shortcut fallback (`Ctrl + Shift + Space` on selected text) remains available for apps where live checking is off or unsupported.
7. **Keeps itself up to date.** The built-in updater in **Settings → Software updates** checks GitHub Releases. On Windows it downloads the official installer, verifies it against the published SHA-256, then starts the installer and closes Pencraft so the update can finish. On macOS it tells you when a new version is out and links to the release page. A quiet check also runs after launch, and the tray or menu bar shows a note when an update is waiting.

Your text and settings stay on your PC. There is no Pencraft account, no telemetry and no Pencraft server.

## Screenshots

Scenes from the demo videos and light UI mockups below show the live flow. The videos in [`public/videos/`](public/videos/) show it in motion.

| | |
| --- | --- |
| ![Live underlines and count pill in Notepad](docs/assets/screenshot-live.jpg) **Live underlines and count pill.** Type in any Windows app. | ![Hover fix card with Accept, Dismiss and Add to dictionary](docs/assets/screenshot-fix-card.jpg) **Hover fix card.** Review a fix without leaving the field. |
| ![AI tab with account sign-in, Light AI and detected connectors](docs/assets/screenshot-ai.jpg) **AI tab (earlier layout).** Sign in, download Light AI, or use AI found on this PC. | ![Browser extension in Gmail with fix card](docs/assets/screenshot-extension.jpg) **Companion browser extension.** The same flow on web pages. |

## Install

Requirements: Windows 10 or 11 (64-bit), or macOS 13 or newer (Apple Silicon or Intel).

**Windows**

1. Download [Pencraft-Setup.exe](https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-Setup.exe) from GitHub Releases.
2. Run it. If Windows SmartScreen warns about an unknown publisher, choose **More info → Run anyway**.
3. Follow the installer. Pencraft starts after setup and shows a short first-run tour (four steps). You can reopen the tour later from **Settings → Shortcut, startup & tour → Take the tour**.
4. Pencraft stays in the notification area (tray). Closing the window keeps live checking running; use **Quit Pencraft** in the tray menu to exit.

**macOS**

1. Download the zip for your Mac: [Pencraft-mac-arm64.zip](https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-mac-arm64.zip) for Apple Silicon (M1 or newer) or [Pencraft-mac-x64.zip](https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-mac-x64.zip) for Intel.
2. Unzip it and move `Pencraft.app` to **Applications**.
3. The app is not notarized by Apple yet. Right-click (or Control-click) **Pencraft** in Applications, choose **Open**, then **Open** again in the dialog. You only need to do this once per download. If macOS still blocks it, run `xattr -cr /Applications/Pencraft.app` in Terminal.
4. The first time live checking starts, macOS asks for **Accessibility** access. Open **System Settings → Privacy & Security → Accessibility** and turn on **Pencraft**. The app then connects by itself; no restart is needed.
5. Pencraft lives in the menu bar. Closing the window keeps live checking running; use **Quit Pencraft** in the menu bar menu to exit.

## Use Pencraft

### Live checking in any app

- Open Notepad, Word, Outlook, Teams, a chat app or any window with an editable text box and start typing. For example: `Teh quick brown fox jump over the lazy dog.`
- Within about half a second, a small badge appears beside the text box with the number of fixes (2 for the example above). On Windows, underlines also appear under the words to fix.
- **Hover an underline** (Windows) to open the fix card, or **click the badge** to open the review list beside the app on Windows and macOS. The card does not take focus from your app. Press **Accept** to replace just that word, **Dismiss** to hide that suggestion for the current text, or **Add to dictionary** to ignore the word from now on.
- **Ctrl+Z** in your app undoes an accepted fix like any other edit. Your clipboard is not used.
- Underline colours (Windows): spelling is red, grammar is red-orange, clarity is blue and style/tone is purple. When AI contributes a fix, the card notes its source.

### Pause and privacy controls

- **Tray or menu bar:** **Pause live checking** turns live checking off everywhere; **Pause for &lt;current app&gt;** pauses only that app (for example Microsoft Word). Both are also available in **Settings**.
- **Tray menu → Check selected text (Ctrl + Shift + Space):** optional shortcut fallback. Select text in an app where live checking is off or unsupported, then press the shortcut to open the review overlay. Live checking itself never uses this shortcut.
- **Settings → Live checking:** **Check as I type**, **Show the floating badge**, **Show underlines**, **Paused apps** and **Personal dictionary** (one word per line; spelling suggestions for these words are hidden, including in the browser extension).
- **Home → Try it here:** paste or type text and run built-in checks in a test box without touching another app.
- **Settings → Privacy & data:** open the data folder. Settings, downloaded language packs, the optional Light AI and recent fix history live there (`%APPDATA%\Pencraft` on Windows, `~/Library/Application Support/Pencraft` on macOS). AI keys and account tokens are encrypted with the system keystore (Electron `safeStorage`).

### Browser extension (Chrome, Edge, Brave, Arc, Opera)

The desktop app serves a local bridge on `127.0.0.1` (starting at port `47631`) that needs a per-install token.

1. Keep Pencraft running. Get the extension in one of two ways: download [Pencraft-Extension.zip](https://github.com/vyva360-byte/pencraft/releases/latest/download/Pencraft-Extension.zip) and unzip it, or use the `extension` folder that ships inside the app (`resources\extension` next to `Pencraft.exe` on Windows, `Contents/Resources/extension` inside `Pencraft.app` on macOS). **Settings → Browser extension → Open folder** opens it for you.
2. In Chrome or Edge, open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and choose the unzipped `pencraft-extension` folder (or `resources\extension`).
3. In Pencraft, open **Settings → Browser extension** and click **Copy** for the local bridge token. **New token** revokes the old one.
4. Click the Pencraft icon in the browser toolbar, paste the token and press **Save & connect**.
5. Type in Gmail, Google Docs, Notion or any web text box. Hover an underline for the fix card, or click the corner pill to open the list.

While the extension is connected, Pencraft hides its desktop underlines for Chromium windows so you do not see two overlays. The extension talks only to the Pencraft app on `127.0.0.1`; it makes no cloud calls itself. It handles top-frame pages only, and the AI pass runs only when an AI engine is selected in the desktop app.

### Languages

- **English (US and UK):** full offline grammar and spelling with [Harper](https://github.com/Automattic/harper) plus clarity rules (for example “in order to → to”).
- **45 more languages:** Hunspell spelling from pinned open dictionaries, plus safe grammar rules for the core languages (for example Spanish `a sido → ha sido`, French `a cause de → à cause de`, Dutch `Het word → Het wordt`).
  - **6 core packs are bundled** in the installer: Spanish, French, German, Portuguese (Brazil), Italian and Dutch.
  - **39 more packs download in the app** from the **Languages** tab (Polish, Russian, Ukrainian, Greek, Turkish, Vietnamese, Arabic, Hindi, Indonesian, Korean and more). Turn packs on or off, or remove them again.
- **Detection:** automatic language detection across Latin-script languages and Unicode scripts. You can turn detection off and pick a default language in **Languages**, or filter by language in the **Home** test box.
- The offline packs give spelling and a small set of high-confidence rules. Deeper grammar in other languages comes from AI when you enable it.

### AI: sign in with an account, Light AI, or AI you already have

**Built-in only** is the default; live checking works fully offline with it. Open the **AI** tab to choose an engine. Only one engine is active at a time.

- **Sign in with your AI account (no API key):** choose **GitHub Copilot**, **Claude** or **ChatGPT** and press **Sign in**. Pencraft opens the provider page in your browser. GitHub shows a short code to enter on the GitHub page and connects by itself when you finish. Claude asks you to paste the code shown on its page back into Pencraft. ChatGPT returns to Pencraft through a local callback on `127.0.0.1` (port 1455 or 1457) and connects by itself. Each needs a plan that includes that provider's AI: Copilot through GitHub, Claude Pro or Max, or a paid ChatGPT plan. Tokens are stored encrypted on your PC. These sign-ins use the same public OAuth clients as the providers' own command-line tools; they are not formally documented for third-party apps, so a provider can change or restrict them at any time. If a sign-in stops working, use an API key, a local model or Light AI instead.
- **Light AI (optional download, not bundled):** in the **AI** tab, press download. Pencraft fetches the llama.cpp CPU runtime (`b13662`, about 27 MB) and the Qwen2.5 1.5B Instruct model (Q4_K_M, about 1.1 GB) from their pinned sources, shows progress, and lets you cancel or remove them later. Both are saved in your Pencraft data folder, never in the installer. The server listens on `127.0.0.1` only and uses your CPU, not your GPU. The model is small: it catches common slips but is not a large model.
- **Local model or API key (under “Use a local model or an API key instead”):** Pencraft scans for local AI servers you already run (Ollama, LM Studio, llama.cpp server, vLLM, Jan, GPT4All, KoboldCpp, text-generation-webui) and for API keys in your environment variables (OpenAI/GPT, Claude, Gemini, Grok, Groq, OpenRouter, DeepSeek, Mistral, Together AI, Cerebras). It also lists installed AI desktop apps. Press **Use** to connect a discovered provider, or enter any OpenAI-compatible base URL, model name and key by hand.
- **How AI is used:** the AI pass runs about 1.05 s after you stop typing, only for the active text box, and is cancelled when you keep typing. It returns small exact fixes that merge with the built-in list; overlapping built-in fixes are replaced by the AI version. Text is sent only to the provider you choose.

### Optional shortcut fallback

For apps where live checking is paused or unsupported, select text and press `Ctrl + Shift + Space` (configurable in **Settings → Shortcut, startup & tour**). A review overlay opens beside your work without taking focus; tick the fixes you want and press **Replace in app**. `Ctrl + Shift + Enter` replaces and `Ctrl + Shift + Backspace` closes the overlay. This fallback captures the selection through the Windows helper (`win-helper.ps1`) or, on macOS, the clipboard helper (`mac-command.js` via `osascript`) and replaces it in place.

## How it works

```
desktop/ (Electron main + React renderer)
  ├─ electron/main.ts            tray, windows, IPC, tray pause, overlay + live panel
  ├─ electron/live-session.ts    live controller: debounce, paragraph cache, AI, filters, fixes
  ├─ electron/uia.ts             NDJSON client for pencraft-uia.exe (Windows), auto-restart
  ├─ electron/mac.ts             macOS live client and clipboard helper (spawns osascript)
  ├─ electron/mac-watch.js       JXA watcher: focused text field text, role and frame (macOS)
  ├─ electron/mac-command.js     JXA commands: copy selection, paste (macOS)
  ├─ electron/extension-bridge.ts  local HTTP + WebSocket bridge for the browser extension
  ├─ electron/engine/            Harper + Hunspell + rules, Light AI manager/installer,
  │                              AI detection, account sign-in (ai-auth.ts), LLM client, store
  └─ sidecar/PencraftUia/        C#/.NET 8 native Windows UI Automation helper
```

- **UI Automation sidecar (Windows):** `pencraft-uia.exe` is a persistent C#/.NET 8 single-file executable that uses Windows UI Automation to watch the focused text field, read its text, track the caret and control rectangle, and replace an exact text span. It speaks newline-delimited JSON over stdin/stdout (`focus_changed`, `text_changed`, `rect_changed`, `blur`, `window_hidden`, `ready` events; request/response commands for text spans, rectangles and replacement). There is no PowerShell call per check, and live capture does not use Ctrl+C or Ctrl+V. If the helper exits, the Electron client restarts it with backoff. While no field is tracked, the main process re-checks the foreground window every 450 ms so a text box that gains focus is picked up again.
- **macOS live helper:** `mac-watch.js` is a JXA script run by `/usr/bin/osascript`. It uses System Events to read the focused UI element (`AXTextArea`, `AXTextField`, `AXComboBox`, `AXSearchField` or any element reporting `AXEditable`) and emits the same NDJSON events (`ready`, `permission`, `focus_changed`, `text_changed`, `blur`). It reads text through the Accessibility API, so macOS gets the badge and fix list rather than inline underlines (`supportsTextPattern: false`), and fixing a span writes the new text back through the element's value. `mac-command.js` handles clipboard capture and paste for the shortcut overlay. Both need Accessibility permission (System Settings → Privacy & Security → Accessibility).
- **Overlay windows:** three small always-on-top, non-activating Electron windows show the underlines (`underline`), the corner pill (`pill`) and the fix card (`card`). Clicking the pill opens the live review panel in the app's overlay window. None of them takes focus from your app.
- **Live session:** `desktop/electron/live-session.ts` debounces text changes by 280 ms (30 ms after `. ! ?` or a newline), checks per paragraph with a paragraph cache, drops suggestions for your personal dictionary and dismissed items, requests element rectangles for the current fixes, and pushes state to the overlay windows. When an AI engine is selected it starts an AI pass after 1050 ms of idle typing with an `AbortController`; typing again cancels the request and clears stale AI fixes. Accepting a fix calls the sidecar to replace only that span, then adjusts the remaining offsets.
- **Offline engine:** Harper (`harper.js`, WebAssembly) for English grammar and spelling, Hunspell (`hunspell-asm`, WebAssembly) for other languages, plus deterministic clarity, grammar and universal rules. Language detection uses Unicode scripts and stop-word scoring. Built-in checks never leave your PC.
- **Light AI:** `light-ai-installer.ts` downloads the pinned llama.cpp runtime and Qwen2.5 model with SHA-256 checks and progress; `light-ai.ts` starts and stops `llama-server.exe` on `127.0.0.1` when needed. The model and runtime are not part of the installer.
- **AI connectors:** `ai-detect.ts` probes the standard local-server ports, reads provider API-key environment variables, and scans installed AI apps. A connector becomes the active AI engine only when you press **Use**. Your own keys are stored with Electron `safeStorage`.
- **AI account sign-in:** `engine/ai-auth.ts` runs the sign-in flows: GitHub device flow for Copilot followed by the Copilot API token, OAuth with PKCE for Claude (code pasted from the Claude page), and OAuth with PKCE for ChatGPT (local callback on `127.0.0.1:1455` or `1457`). `engine/llm.ts` then sends requests with the matching auth style: Copilot headers to `api.githubcopilot.com`, a Bearer token with `anthropic-beta: oauth-2025-04-20` to Claude, or the Codex Responses API over SSE for ChatGPT. Tokens live only in the main process and are stored encrypted in `settings.json`; expired access tokens refresh automatically before a request.
- **Built-in updater:** `updater.ts` reads the latest public GitHub release and compares versions. On Windows it downloads `Pencraft-Setup.exe` to a temp folder with progress, checks it against the release's `.sha256` asset, then starts the installer and quits. Downloads are only accepted from GitHub hosts, and a checksum mismatch deletes the file. On macOS and other systems it reports that a new version is available and points to the release page; install is manual.
- **Browser extension:** `extension/` uses Manifest V3. `content.js` finds the focused editable field, mirrors its layout for textarea/input or measures ranges for contenteditable, renders underlines, the pill, the fix card and the review panel in a Shadow DOM, and applies fixes with `insertText`. `background.js` keeps one WebSocket to `ws://127.0.0.1:<port>/ws?token=<token>` with a heartbeat and forwards `check`, `check_ai` and `add_dictionary` requests. The desktop app hides its own UIA overlay in Chromium windows while the extension is connected.

## Uninstall

1. Quit Pencraft from the tray or menu bar menu (**Quit Pencraft**).
2. **Windows:** open **Settings → Apps → Installed apps**, find **Pencraft**, choose **Uninstall**, and follow the uninstaller. **macOS:** drag **Pencraft** from Applications to the Trash and empty the Trash.
3. Optional: delete your local data (settings, personal dictionary, downloaded language packs and Light AI) by removing `%APPDATA%\Pencraft` on Windows or `~/Library/Application Support/Pencraft` on macOS. The Windows installer leaves this folder in place so you do not lose your settings by accident.
4. Optional, if you loaded the browser extension: open `chrome://extensions` (or `edge://extensions`) and choose **Remove** on Pencraft.

## Build from source

Requirements: Node.js 20+ (22 recommended), npm, Git. The .NET 8 SDK is needed to build the Windows sidecar (set `DOTNET_EXE` if `dotnet` is not on your PATH). Running the Windows app needs Windows 10/11 (the UIA sidecar is Windows-only); running the macOS app needs macOS 13+. The macOS live helper is JXA, so it needs no compiler. Building the NSIS installer on Linux or macOS also needs Wine (electron-builder runs the generated uninstaller once with Wine).

### Windows app

```sh
cd desktop
npm install
npm run build:sidecar        # dotnet publish -> resources/pencraft-uia.exe (needs .NET 8 SDK)
npm run fetch:assets         # downloads the 6 core Hunspell packs into resources/language-packs
npm run typecheck
npm run build                # esbuild main/preload + Vite renderer
npm start                    # runs the built app (Windows)
npm run dist:win             # builds release/Pencraft-Setup.exe (NSIS, x64, unsigned) and release/Pencraft-Extension.zip
npm run pack:extension       # packs extension/ into release/Pencraft-Extension.zip
```

### macOS app

```sh
cd desktop
npm install
npm run build
npm run dist:mac             # packs release/Pencraft-mac-x64.zip and release/Pencraft-mac-arm64.zip (unsigned/ad-hoc)
```

- electron-builder packages the `.app` on Linux, but code signing only runs on macOS. The published zips are ad-hoc signed with [`rcodesign`](https://github.com/indygreg/apple-platform-rs) and carry `desktop/build/entitlements.mac.plist` (JIT and unsigned executable memory for Electron) so Apple Silicon Macs accept them. On a Mac with Xcode tools you can instead sign locally with `codesign --force --deep --sign - release/mac-arm64/Pencraft.app` before zipping.
- A Developer ID signature and Apple notarization are not set up yet, so macOS shows the usual “unidentified developer” prompt on first open (right-click → Open).
- The macOS build needs the core dictionary packs in `resources/language-packs` (`npm run fetch:assets`) and `resources/tray.png`; it embeds `mac-watch.js` and `mac-command.js` from `desktop/electron/` into `Pencraft.app/Contents/Resources/`.

- If your npm blocks lifecycle scripts, run `node node_modules/esbuild/install.js` and `node node_modules/electron/install.js` once.
- `npm run dev` is not configured; use `npm run build && npm start`.
- Light AI is not downloaded or bundled at build time. The app downloads it in the **AI** tab when the user asks.
- `npm run verify:languages` checks every catalog download URL.
- **Engine smoke test:** `desktop/scripts/smoke.ts` exercises the offline checker, language detection, spelling and the LLM client. Bundle and run it from `desktop/` with a local OpenAI-compatible server on `127.0.0.1:3940` (`PENCRAFT_TEST_PORT` overrides):

  ```sh
  npx esbuild scripts/smoke.ts --bundle --platform=node --format=esm --outfile=scripts/.smoke.mjs \
    --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
  node scripts/.smoke.mjs
  ```

### Website

```sh
npm install
npm run dev                  # Vite dev server with the Cloudflare plugin
npm run build                # static site build (dist/client) and worker bundle
```

The site's download button points at the latest GitHub release of `Pencraft-Setup.exe`. Demo videos, posters and their metadata live in `public/videos/`; the narration script, voice generator and renderer live in `scripts/videos/` (`scenes.json`, `narrate.py` and `render.cjs`). Narration is an optional step that needs `edge-tts` and network access; the rendered MP4s are committed.

## Repository layout

```
.
├─ desktop/                  desktop app for Windows and macOS (Electron + TypeScript + React + Vite)
│  ├─ electron/
│  │  ├─ main.ts             windows, tray/menu bar, IPC, pause controls, overlay + live panel
│  │  ├─ live-session.ts     live debounce, AI pass, filters, accept/dismiss/dictionary
│  │  ├─ uia.ts              Windows sidecar client (NDJSON over stdin/stdout, auto-restart)
│  │  ├─ mac.ts              macOS client + clipboard helper (osascript)
│  │  ├─ mac-watch.js        JXA watcher for the focused text field (macOS)
│  │  ├─ mac-command.js      JXA copy/paste commands (macOS)
│  │  ├─ extension-bridge.ts local HTTP + WebSocket bridge for the extension
│  │  ├─ shared/types.ts     shared types (settings, engine mode, account sign-in)
│  │  ├─ updater.ts          built-in updater: GitHub Releases, SHA-256 check, installer handoff
│  │  ├─ preload.ts          typed window.pencraft bridge
│  │  ├─ engine/             checker, Harper, Hunspell, rules, Light AI, AI detection, ai-auth.ts, LLM client, store
│  │  └─ win-helper.ps1      Windows fallback capture/replace helper for the shortcut overlay
│  ├─ sidecar/PencraftUia/   C#/.NET 8 UI Automation sidecar (pencraft-uia.exe)
│  ├─ src/renderer/          dashboard, tour, overlay, underline/pill/card windows, light theme
│  ├─ scripts/               build-main, build-sidecar, fetch-assets, pack-extension, verify-languages, smoke.ts
│  ├─ resources/             generated at build time (not in git): core dictionaries, sidecar, icons
│  ├─ build/entitlements.mac.plist  macOS Electron entitlements
│  └─ electron-builder.yml   NSIS x64 installer -> Pencraft-Setup.exe; macOS zips -> Pencraft-mac-<arch>.zip
├─ extension/                Manifest V3 browser extension (Chrome, Edge, Brave, Arc, Opera)
├─ src/                      website (React + Vite + Cloudflare Worker)
├─ public/videos/            demo MP4s, posters and videos.json
├─ scripts/videos/           video narration scenes, voice generator, renderer, bundled OFL fonts
├─ docs/assets/              README banner, social preview and screenshots
├─ .github/                  CI workflow, issue forms and pull request template
├─ SECURITY.md               how to report a vulnerability privately
├─ CONTRIBUTING.md           build, test and pull request notes
├─ LICENSE                   PolyForm Noncommercial 1.0.0
├─ COMMERCIAL-LICENSE.md     commercial licensing for business use
└─ THIRD_PARTY_NOTICES.md    third-party components, licenses and sources
```

Assets excluded from git: `desktop/resources/pencraft-uia.exe`, `desktop/resources/language-packs/`, `desktop/resources/light-ai/`, build output and the `.wineprefix` used for cross-building.

## Verification status

Checks run in the Linux build environment used to prepare this release (v1.3.0):

- Desktop TypeScript typecheck and production build (main, preload and the renderer pages, including the underline, pill and card windows). The site typecheck and build also pass.
- Sidecar build with the .NET 8 SDK produced `desktop/resources/pencraft-uia.exe` (single-file, win-x64, v1.3.0) with the focus-retry fix.
- A temporary Node harness with local mock providers ran 45 checks: encrypted account storage round-trip and reload, model selection, Copilot device flow end to end (pending poll, token, model list, chat), Claude PKCE code exchange with state mismatch rejection and refresh, ChatGPT loopback callback, account id from the id token, model list and refresh, LLM auth headers for all three providers, Codex SSE parsing, and updater behavior on win32 vs darwin.
- `mac-watch.js` and `mac-command.js` pass `node --check` (JXA syntax).
- electron-builder packaged `Pencraft-mac-x64.zip` and `Pencraft-mac-arm64.zip` on Linux. Both `.app` bundles were ad-hoc signed with `rcodesign` using `desktop/build/entitlements.mac.plist`; the main executable carries an `ADHOC` code directory. Both zips pass `unzip -t` and keep framework symlinks.
- The Windows NSIS installer (`Pencraft-Setup.exe`, x64, unsigned) and `Pencraft-Extension.zip` were built, and the installer SHA-256 file was written.
- An updater harness with a mocked GitHub release feed checked version comparison, download progress, SHA-256 verification, bad-checksum rejection, untrusted download host rejection, non-installed app handling, up-to-date detection and offline errors in earlier releases; the platform selection change is covered by the check above.
- The real GitHub release feed was probed by the updater module for versions 1.1.9 and 1.3.0 (see the release notes).

What was **not** checked: Pencraft was not run on Windows or macOS in this environment. On Windows, live UI Automation events from real apps (Notepad, Word, Outlook, Teams), the foreground-focus retry fix, overlay focus behaviour, in-place replacement, Ctrl+Z in the target app, clipboard behaviour, the tray menu, the extension in a real browser, the Light AI download/start flow, the installer handoff from the built-in updater, and installer install/uninstall remain to be tried on a real machine. On macOS, the app has not been launched: the JXA watcher, the Accessibility permission prompt, the badge and fix list, text replacement through the element value, the menu bar, and Gatekeeper first-open behaviour are untested. Account sign-in was tested only against mocks, not against the real GitHub, Claude or OpenAI services; those endpoints use the providers' CLI-style public OAuth clients and may change. Both installers are unsigned, and the macOS builds are not notarized.

## Contributing

Issues and pull requests are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for build and test steps, and [`SECURITY.md`](SECURITY.md) to report a vulnerability privately. Keep changes small, run the typechecks and builds, and do not commit secrets, generated assets or the `.wineprefix` folder.

## License

Pencraft's source is public under the **PolyForm Noncommercial License 1.0.0**: free to use, modify and share for non-commercial purposes. Commercial or business use needs a commercial license — see [`COMMERCIAL-LICENSE.md`](COMMERCIAL-LICENSE.md). This is not an OSI-approved open-source license.

Third-party components keep their own licenses; see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for Harper, Hunspell and dictionaries, Electron, React, `diff`, `fflate`, Lucide icons, fonts, the .NET runtime, and the optional AI runtime and model that the app downloads (llama.cpp, MIT; Qwen2.5 1.5B Instruct, Apache-2.0; neither is distributed by Pencraft).
