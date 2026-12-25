<img src="docs/brand/png/pencraft-mark-128.png" alt="Pencraft logo: a pen drawn as one line on a lime tile" width="64" height="64">

# Pencraft

<p>
  <a href="https://github.com/Habiff/pencraft/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Habiff/pencraft?style=flat-square&labelColor=111413&color=17694f&label=release"></a>
  <a href="https://habiff.github.io/pencraft/"><img alt="Website: habiff.github.io/pencraft" src="https://img.shields.io/badge/website-habiff.github.io%2Fpencraft-17694f?style=flat-square&labelColor=111413"></a>
  <a href="#install"><img alt="Platform: Windows and macOS" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-17694f?style=flat-square&labelColor=111413"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-111413?style=flat-square&labelColor=111413"></a>
  <a href="https://github.com/Habiff/pencraft/releases"><img alt="GitHub downloads" src="https://img.shields.io/github/downloads/Habiff/pencraft/total?style=flat-square&labelColor=111413&color=17694f"></a>
</p>

<img src="docs/assets/social-preview.png" alt="Pencraft, a product of habiff.si: Write your best, everywhere you type. Spelling, grammar and AI rewrites on Windows and macOS." width="100%">

**Pencraft** is an open-source, local-first writing assistant for Windows 10/11 and macOS 13+. Built-in checks run on your computer and suggest fixes you can accept in supported text fields. Source version 2.2.0 is a **private candidate, not released**: it adds adaptive writing, a local document workspace, persisted pauses, safer credentials and Cloud billing hardening on top of the 2.1.3 release. The download links below point to the latest public releases: **v2.1.3** for Windows and the extension zips, **v2.1.0** for macOS (v2.1.3 has no macOS zips).

- **Website:** [habiff.github.io/pencraft](https://habiff.github.io/pencraft/) · [Privacy policy](https://habiff.github.io/pencraft/privacy/)
- **Download (Windows, v2.1.3):** [Pencraft-Setup.exe](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe) · [SHA-256](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe.sha256)
- **Download (macOS, v2.1.0):** [Apple Silicon (arm64)](https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-arm64.zip) · [Intel (x64)](https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-x64.zip) · [arm64 SHA-256](https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-arm64.zip.sha256) · [Intel SHA-256](https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-x64.zip.sha256)
- **Browser extension (v2.1.3):** [Chrome/Edge/Brave/Arc/Opera (Pencraft-Extension.zip)](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension.zip) · [Firefox (Pencraft-Extension-Firefox.zip)](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension-Firefox.zip) · [Chromium SHA-256](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension.zip.sha256) · [Firefox SHA-256](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension-Firefox.zip.sha256) (also included in the app under `resources\extension` on Windows or `Contents/Resources/extension` on macOS)
- **Write tab and writing tools:** a local document library and editor inside the app with live checking, tone, readability, style advice, local originality and authorship views, and 26 AI writing tools. Your voice profile, style guide and snippets live in Settings. See [Write tab](#write-tab) below.
- **Releases:** https://github.com/Habiff/pencraft/releases
- **Source:** https://github.com/Habiff/pencraft
- **License:** The [MIT-licensed core](LICENSE) is free for everyone, including companies. See [licensing](LICENSING.md) and the [changelog](CHANGELOG.md).

| Offering | What it includes | Availability |
| --- | --- | --- |
| Free core | Desktop app, browser extension, local writing checks and your choice of AI provider | Available under MIT |
| Pencraft Cloud | Optional hosted AI credits (Cloudflare Worker, D1, Stripe) | Source in [`cloud/`](cloud/); live deployment not tested here |
| Pencraft Teams | Source-only module in `ee/` (offline licence, managed policy flags, shared style guide); no server, admin console, SSO or SCIM | See [`ee/ROADMAP.md`](ee/ROADMAP.md) and [`docs/expansion/teams-and-admin.md`](docs/expansion/teams-and-admin.md) |

> No build is code-signed yet. On Windows, SmartScreen may warn you the first time: choose **More info → Run anyway**. On macOS, right-click (or Control-click) Pencraft in Applications, choose **Open**, then **Open** again; the macOS builds are ad-hoc signed so Apple Silicon Macs can run them. Each release attaches SHA-256 files for the Windows installer, both macOS zips and both extension zips. The Windows updater checks the installer hash before install, and accepts downloads from GitHub hosts only.

## What Pencraft does

The bubble and its AI drafting controls are part of the 2.1.x desktop app. Items marked *new in 2.2.0* exist in the private candidate source only.

1. **Checks while you type.** Focus a supported text box. About 280 ms after you stop typing (30 ms after a full stop, `!`, `?` or a new line), built-in checks run on your PC. On Windows, coloured underlines appear beneath the words that need attention. On macOS, the badge and the fix list carry the same suggestions.
2. **Puts a bubble in the field.** The Pencraft bubble (the lime tile with the pen) sits in the corner of every text box Pencraft tracks, empty or not, and shows the number of fixes. Hover an underline (Windows) to open a fix card, or click the bubble to review every suggestion. Drag the bubble anywhere around the field; Pencraft remembers the spot for each app. Hover it to turn Pencraft off in that app or for an hour.
3. **Fixes in place without taking focus.** The card shows the correction (for example `Teh → The`) with **Accept**, **Dismiss** and **Add to dictionary**. Accept changes only that word in your app, leaves the rest of the text alone, never touches your clipboard, and keeps **Ctrl+Z** working.
4. **Adds AI only if you want it.** Built-in checks need no internet or account. With an AI engine set up, the bubble card can write or rewrite the field: you see the draft first, then choose **Replace text**, **Insert at cursor** or **Copy**. For AI, sign in to **GitHub Copilot**, **Claude** or **ChatGPT** in your browser with no API key, download the small optional **Light AI** (CPU only), buy optional **Pencraft Cloud** credits, or let Pencraft find AI you already have on your PC or in your environment variables.
5. **Covers the browser too.** A Manifest V3 extension in `extension/` brings the same bubble (with the AI box and a per-site off switch), underlines, the fix card, one-click fixes and a tone indicator to Gmail, Google Docs, Notion and other web text boxes in Chromium browsers and Firefox. A snippet picker works in standard text areas and inputs, not in contenteditable editors.
6. **Gives you a Write tab, a local document library and writing tools.** The **Write** tab in the app now holds several local documents with search and tags, snapshots you can restore or compare, and export/import (plain text, Markdown, JSON backup) — *new in 2.2.0*. It checks the first 20,000 characters as you write and shows writing goal, readability, tone, style advice, an AI-style estimate, local originality comparison, and 26 AI tools (improve, shorten, expand, simplify, tone rewrites, humanize, draft, reply, email, summarize, key points, meeting notes, outline, translate, explain, reader reactions, grade and more). Chat with the AI about your draft. Keep an opt-in local writing log per document of what you typed, pasted and inserted with AI. Everything is off by default or on this PC only.
7. **Stays out of the way.** Pencraft lives in the tray. Pause all live checking or only the current app from the tray, or turn it off for an app from the bubble. A shortcut fallback (`Ctrl + Shift + Space` on selected text) remains available for apps where live checking is off or unsupported.
8. **Keeps itself up to date.** The built-in updater in **Settings → Software updates** checks GitHub Releases. On Windows it downloads the official installer, verifies it against the published SHA-256, then starts the installer and closes Pencraft so the update can finish. On macOS it tells you when a new version is out and links to the release page. A quiet check also runs after launch, and the tray or menu bar shows a note when an update is waiting.
9. **Learns from your fixes only if you ask.** Optional **Adaptive writing** (*new in 2.2.0*, off by default, local only) counts accepted and dismissed fixes per app without storing your text. After three matching decisions with a clear majority, an accepted fix guides AI rewrites in that app, and a repeatedly dismissed suggestion is hidden there. The style guide always takes priority. You can delete one entry, copy the learned data or reset it in Settings.

Your text and settings stay on your PC unless you connect an AI provider or turn on optional Pencraft Cloud (GitHub sign-in; credits buy hosted AI: 500 for $5, 2,500 for $20 in the current Cloud configuration). No telemetry, and built-in checks need no account and no subscription. Pencraft Cloud is source-complete in `cloud/` and was tested with mocks and in-memory SQLite only; no live Cloud deployment, OAuth flow or Stripe payment was run for this candidate. See [`docs/evidence/execution-summary.md`](docs/evidence/execution-summary.md) and [`docs/evidence/cloud-test-evidence.md`](docs/evidence/cloud-test-evidence.md).

> **How close is this to Grammarly?** See [`docs/grammarly-scope-matrix.md`](docs/grammarly-scope-matrix.md) for a capability-by-capability map of all 190 items in the Grammarly / Superhuman scope review. It lists what Pencraft builds, what is partial and what is not built (for example enterprise admin, SSO, mobile keyboards, connectors and a web-scale plagiarism index). The website has a [side-by-side comparison](https://habiff.github.io/pencraft/#compare) with sources for the Grammarly facts.

## Screenshots

The screenshots below come from the real Pencraft 2.0 interface (the Pencraft renderer with sample text and real built-in checker output). The overlay screenshot uses the real Notepad window with the Pencraft underline and fix card; it still shows the 2.0 count pill, as it appeared before the 2.1.1 bubble. The videos in [`public/videos/`](public/videos/) show the same flow in motion.

| | |
| --- | --- |
| ![Live fix card over Notepad: spelling "Teh" and grammar "jump" underlined, a 2-fixes pill, and a card offering Teh to The](docs/assets/screenshot-live.jpg) **Fix as you type.** Real Harper output: `Teh → The` and `jump → jumps`, with Accept, Dismiss and Add to dictionary. | ![Pencraft Write tab with a draft to Maya, five built-in suggestions, writing insights and 26 AI writing tools](docs/assets/screenshot-write.jpg) **Write tab.** An editor with live checks, insights, 26 tools and chat. |
| ![Pencraft AI tab with account sign-in, Light AI on this PC, local models and an option to keep AI off](docs/assets/screenshot-ai.jpg) **AI on your terms.** Sign in with your own account, run Light AI on your CPU, use a local model or key, or keep AI off. | ![Pencraft Home tab with the Try it here box, five suggestions and a Your last 7 days card](docs/assets/screenshot-home.jpg) **Home.** Try built-in checks in the app and see local 7-day progress. |
| ![Pencraft Settings tab with writing preferences, style guide, voice profile, live checking and updates](docs/assets/screenshot-settings.jpg) **Settings.** Live checking per app, voice profile, style guide, dictionary, keys, snippets and updates. | ![Pencraft Languages tab with English (US), English (UK), Spanish, French, German and more language packs](docs/assets/screenshot-languages.jpg) **Languages.** English in full; 45 more languages with Hunspell packs. |

The social preview image (1280×640) is [`docs/assets/social-preview.png`](docs/assets/social-preview.png), and the Open Graph image (1200×630) is [`public/og-image.png`](public/og-image.png). The older banner is [`docs/assets/banner.png`](docs/assets/banner.png).

## Brand

The Pencraft logo is a leaf pen drawn as one line in ink (`#111413`) on a lime tile (`#c8f169`). The same mark is the app icon, the tray icon, the extension icons, the favicon and the bubble.

- Vector files: [`pencraft-mark.svg`](docs/brand/pencraft-mark.svg) (tile and pen), [`pencraft-pen.svg`](docs/brand/pencraft-pen.svg) and [`pencraft-pen-white.svg`](docs/brand/pencraft-pen-white.svg) (pen only), [`pencraft-wordmark.svg`](docs/brand/pencraft-wordmark.svg) and [`pencraft-wordmark-on-dark.svg`](docs/brand/pencraft-wordmark-on-dark.svg).
- PNG files: [`docs/brand/png/`](docs/brand/png/) has the mark at 16 to 1024 px and the wordmark.
- [`docs/brand/build.py`](docs/brand/build.py) builds every logo file from the one mark: app and tray icons, extension icons, favicon, touch icon, Open Graph image and the GitHub social preview.

## Install

Requirements: Windows 10 or 11 (64-bit), or macOS 13 or newer (Apple Silicon or Intel).

**Windows**

1. Download [Pencraft-Setup.exe](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe) from the v2.1.3 GitHub release (checksum: [Pencraft-Setup.exe.sha256](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe.sha256)).
2. Run it. If Windows SmartScreen warns about an unknown publisher, choose **More info → Run anyway**.
3. Follow the installer. Pencraft starts after setup and shows a short first-run tour (four steps). You can reopen the tour later from **Settings → Shortcut, startup & tour → Take the tour**.
4. Pencraft stays in the notification area (tray). Closing the window keeps live checking running; use **Quit Pencraft** in the tray menu to exit.

**macOS**

1. Download the zip for your Mac from the v2.1.0 release (the latest release with macOS builds): [Pencraft-mac-arm64.zip](https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-arm64.zip) for Apple Silicon (M1 or newer) or [Pencraft-mac-x64.zip](https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-x64.zip) for Intel. Checksums: [arm64](https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-arm64.zip.sha256), [Intel](https://github.com/Habiff/pencraft/releases/download/v2.1.0/Pencraft-mac-x64.zip.sha256).
2. Unzip it and move `Pencraft.app` to **Applications**.
3. The app is not notarized by Apple yet. Right-click (or Control-click) **Pencraft** in Applications, choose **Open**, then **Open** again in the dialog. You only need to do this once per download. If macOS still blocks it, run `xattr -cr /Applications/Pencraft.app` in Terminal.
4. The first time live checking starts, macOS asks for **Accessibility** access. Open **System Settings → Privacy & Security → Accessibility** and turn on **Pencraft**. The app then connects by itself; no restart is needed.
5. Pencraft lives in the menu bar. Closing the window keeps live checking running; use **Quit Pencraft** in the menu bar menu to exit.

## Use Pencraft

### Live checking in any app

- Open Notepad, Word, Outlook, Teams, a chat app or any window with an editable text box and start typing. For example: `Teh quick brown fox jump over the lazy dog.`
- Within about half a second, the bubble in the corner of the text box shows the number of fixes (2 for the example above). On Windows, underlines also appear under the words to fix.
- **Drag the bubble** if it covers something; Pencraft remembers the spot for that app. Hover it for a power button (turn Pencraft off in this app) and options (off for an hour, reset position, settings).
- **Hover an underline** (Windows) to open the fix card, or **click the bubble** to open its card on Windows and macOS: accept or dismiss suggestions, or ask your AI to write or rewrite the field and preview the draft before it goes in. The card does not take focus from your app. Press **Accept** to replace just that word, **Dismiss** to hide that suggestion for the current text, or **Add to dictionary** to ignore the word from now on.
- **Ctrl+Z** in your app undoes an accepted fix like any other edit. Your clipboard is not used.
- Underline colours (Windows): spelling is red, grammar is red-orange, clarity is blue and style/tone is purple. When AI contributes a fix, the card notes its source.

### Pause and privacy controls

- **Tray or menu bar:** **Pause live checking** turns live checking off everywhere; **Pause for &lt;current app&gt;** pauses only that app (for example Microsoft Word). Both are also available in **Settings**, and the bubble's power button pauses the app it sits in.
- **Tray menu → Check selected text (Ctrl + Shift + Space):** optional shortcut fallback. Select text in an app where live checking is off or unsupported, then press the shortcut to open the review overlay. Live checking itself never uses this shortcut.
- **Settings → Live checking:** **Check as I type**, **Underlines**, **Paused apps** and **Personal dictionary** (one word per line; spelling suggestions for these words are hidden, including in the browser extension).
- **Home → Try it here:** paste or type text and run built-in checks in a test box without touching another app.
- **Settings → Privacy & data:** open the data folder. Settings, downloaded language packs, the optional Light AI and recent fix history live there (`%APPDATA%\Pencraft` on Windows, `~/Library/Application Support/Pencraft` on macOS). AI keys and account tokens are encrypted with the system keystore (Electron `safeStorage`).

### Browser extension (Chrome, Edge, Firefox, Brave, Arc, Opera)

The desktop app serves a local bridge on `127.0.0.1` (starting at port `47631`) that needs a per-install token.

1. Keep Pencraft running. Get the extension in one of two ways: download [Pencraft-Extension.zip](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension.zip) for Chrome, Edge, Brave, Arc and Opera (or [Pencraft-Extension-Firefox.zip](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension-Firefox.zip) for Firefox) and unzip it, or use the `extension` folder that ships inside the app (`resources\extension` next to `Pencraft.exe` on Windows, `Contents/Resources/extension` inside `Pencraft.app` on macOS). **Settings → Browser extension → Open folder** opens it for you. Checksums: [Chromium](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension.zip.sha256), [Firefox](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension-Firefox.zip.sha256).
2. **Chrome or Edge:** open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and choose the unzipped `pencraft-extension` folder (or `resources\extension`). **Firefox 121+:** unzip the Firefox build, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick `manifest.json` inside the folder. The Firefox manifest is `manifest.firefox.json` in the source; the pack script uses it for the Firefox zip.
3. In Pencraft, open **Settings → Browser extension** and click **Copy** for the local bridge token. **New token** revokes the old one.
4. Click the Pencraft icon in the browser toolbar, paste the token and press **Save & connect**.
5. Type in Gmail, Notion or a web text box. Hover an underline for the fix card, or click the bubble to review fixes or use the AI box (write or rewrite, preview, then replace the field, insert at the cursor or copy). The bubble shows in focused web fields even before the extension connects, remembers its spot for each site, and can be turned off for a site from its hover controls; turn the site back on from the extension popup.

In the 2.2.0 candidate (source only, not released): sensitive fields are excluded by type, autocomplete, name and placeholder (their text never reaches the local bridge), the snippet picker is stable while typing, the popup shows the version and diagnostics and tells a wrong token apart from a missing desktop bridge, and the background accepts messages only from extension pages. 76 headless Chromium checks cover these paths against a mocked bridge ([`docs/evidence/browser-matrix.md`](docs/evidence/browser-matrix.md)). Firefox, Edge and real sites were not run.

New in 2.0 for the extension:

- **Snippets:** define shortcuts in **Pencraft → Settings → Snippets**. In a text area or text input, type `\` at the start of a word to open a searchable snippet picker (arrow keys, Enter, Esc). Shortcuts that start with a symbol (`;`, `/`, `#`, `.`, `@`) expand as you type. Snippets in contenteditable pages (such as Gmail's message body and Google Docs) are not expanded.
- **Tone indicator:** for text with a detected tone, a small emoji chip appears beside the count pill and in the review panel. Turn it off in the extension popup under **Show tone indicator**.
- **Insights:** accepting a fix in the extension counts toward your local 7-day progress in the app.

The extension popup also shows whether the local bridge is connected. When the extension reports a focused field, the desktop app stands down for that browser window so you do not see two overlays. The extension talks only to the Pencraft app on `127.0.0.1`; it makes no cloud calls itself. It handles pages and sub-frames (`all_frames: true`), and the AI pass runs only when an AI engine is selected in the desktop app.

### Write tab

Open **Write** in the app sidebar. Documents and snapshots are kept in the local browser storage of the app window (so they survive closing the window) and are never uploaded.

- **Document library (new in 2.2.0):** keep several documents with titles, search and tags. Save snapshots, then restore or compare one with the current text. Export the current document as plain text or Markdown, and import text, Markdown or a JSON backup. A small footer shows the limits: the current document is checked up to 20,000 characters and keeps up to 100,000; export is local only. Rich text and DOCX are not supported.
- **Editor and checks:** type or paste up to 20,000 characters (the draft keeps up to 100,000). Built-in checks run about half a second after you pause. Suggestions show their category and source, with **Apply** and **Apply all**. Applied fixes count toward your local progress. Adaptive writing, when turned on, records accept and dismiss counts per app in the local settings file.
- **Documents / Messages switch:** chooses which tone in your voice profile the AI tools and chat use.
- **Writing insights:** word, character, sentence, paragraph, average sentence, reading time, speaking time, readability (Flesch reading ease for English; sentence-length label for other languages), detected tone with confidence and up to three tone scores, and style advice. Advice follows your **writing goal** from Settings (General, Academic, Business, Email, Casual, Creative).
- **AI-style estimate:** a local, transparent score from sentence rhythm, common AI phrases, linking words, dashes, contractions and hedging. It explains the signals that raised or lowered the score, and it is not proof of AI use. It is not connected to Grammarly's or anyone else's detector.
- **Writing tools:** a 26-tool grid in four groups:
  - **Rewrite:** Improve, Shorten, Expand, Simplify, Professional, Casual, Confident, Friendly, Persuasive, Academic, Humanize.
  - **Write:** Draft, Reply, Email, Continue, Titles, Outline, Brainstorm.
  - **Understand:** Summarize, Key points, Meeting notes, Translate, Explain.
  - **Specialist:** Reader reactions, Grade, Custom.

  Each tool sends the editor text (up to 8,000 characters; longer text is marked as truncated) to your selected AI engine with a focused instruction, your voice profile and your style-guide terms. Results can replace the editor text, append to it, or be copied. No draft text is sent while no AI engine is selected.
- **Chat about this text:** ask questions or request changes. The assistant sees the editor text as context. Each chat is stateless on the provider side: the app sends the last 12 turns with every request; clearing the chat removes them. The app records no chat history to disk.
- **Originality check (local):** paste reference text (a source, an earlier draft) and compare. It marks shared runs of five or more words, shows coverage and passages, and says clearly that it does not search the web.
- **Authorship and writing log (local, opt-in):** turn on tracking to classify text added in the window as typed, pasted or inserted with AI. It shows counts and a bar, and **Copy report** copies a short report to the clipboard. Each document keeps its own log; counts start when tracking is turned on, deletions and applied fixes are not attributed, and nothing is shared automatically.

Settings has these sections for writing: **Writing preferences** (goal, suggestion categories, long-sentence limit, and **Adaptive writing** with its learned entries and reset/copy controls), **Style guide** (preferred terms such as `utilize → use`; shown as style suggestions and passed to AI rewrites and always taking priority over adaptive learning), **Voice profile** (document and message tones, role, audience, traits, optional writing sample), and **Snippets**.

Writing preferences, style guide and voice profile also affect live checking, writing tools and chat. Snippets are used by the browser extension. The **Home** tab shows the same insights and analysis for the test box, plus a **Your last 7 days** card with days active, words checked, fixes applied and AI actions. Words checked counts new words added to checked drafts in the app; idle rechecks do not add to it. All progress data stays in the local settings file.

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
- **Pencraft Cloud (optional, source only in this candidate):** sign in with GitHub in the AI tab and buy credits (500 for $5, 2,500 for $20 in the current Cloud configuration) through Stripe Checkout. AI requests to Cloud tools send your text to Pencraft Cloud and use credits. The Worker and D1 schema live in `cloud/`; the desktop client is `desktop/electron/cloud.ts`. Live OAuth, checkout, webhooks and deployment were not tested; see `docs/evidence/cloud-test-evidence.md` for the mocked coverage and the migration that must be applied before live use.
- **Local model or API key (under “Use a local model or an API key instead”):** Pencraft scans for local AI servers you already run (Ollama, LM Studio, llama.cpp server, vLLM, Jan, GPT4All, KoboldCpp, text-generation-webui) and for API keys in your environment variables (OpenAI/GPT, Claude, Gemini, Grok, Groq, OpenRouter, DeepSeek, Mistral, Together AI, Cerebras). It also lists installed AI desktop apps. Press **Use** to connect a discovered provider, or enter any OpenAI-compatible base URL, model name and key by hand.
- **How AI is used:** the AI pass runs about 1.05 s after you stop typing, only for the active text box, and is cancelled when you keep typing. It returns small exact fixes that merge with the built-in list; overlapping built-in fixes are replaced by the AI version. Text is sent only to the provider you choose.
- **AI writing tools and chat:** the **Write** tab uses the same selected engine through one shared chat-completion client (`engine/llm.ts → chatCompletion`). OpenAI-compatible servers, Anthropic (API key or Claude browser sign-in), GitHub Copilot and ChatGPT (Codex Responses over SSE) are supported. Light AI starts with a 4,096-token context, so writing tools and chat send a smaller input budget to it (1,800 characters of editor text for tools, 1,500 for chat, and the last 6 chat turns). Connected models get up to 8,000 characters for tools and 6,000 for chat context. Each tool has its own instruction and token limit. The proofreader keeps its original single-message input shape.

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
  ├─ electron/engine/            Harper + Hunspell + rules, advanced style rules and style guide,
  │                              analysis + tone + AI-style estimate, local originality, writing
  │                              tools and chat, Light AI manager/installer, AI detection,
  │                              account sign-in (ai-auth.ts), LLM client, store + insights
  └─ sidecar/PencraftUia/        C#/.NET 8 native Windows UI Automation helper
```

- **UI Automation sidecar (Windows):** `pencraft-uia.exe` is a persistent C#/.NET 8 self-contained single-file executable (it bundles the Windows desktop runtime, so it needs no .NET install) that uses Windows UI Automation to watch the focused text field, read its text, track the caret and control rectangle, and replace an exact text span. It speaks newline-delimited JSON over stdin/stdout (`focus_changed`, `text_changed`, `rect_changed`, `blur`, `window_hidden`, `ready` events; request/response commands for text spans, rectangles, replacement and `hold`, which keeps the current field while the assist card has focus). Clicks on Pencraft's own overlays do not end the session, and a browser page is never taken for a text field; only the text box inside it is. There is no PowerShell call per check, and live capture does not use Ctrl+C or Ctrl+V. If the helper exits, the Electron client restarts it with backoff. While no field is tracked, the main process re-checks the foreground window every 450 ms so a text box that gains focus is picked up again.
- **macOS live helper:** `mac-watch.js` is a JXA script run by `/usr/bin/osascript`. It uses System Events to read the focused UI element (`AXTextArea`, `AXTextField`, `AXComboBox`, `AXSearchField` or any element reporting `AXEditable`) and emits the same NDJSON events (`ready`, `permission`, `focus_changed`, `text_changed`, `blur`). It reads text through the Accessibility API, so macOS gets the badge and fix list rather than inline underlines (`supportsTextPattern: false`), and fixing a span writes the new text back through the element's value. `mac-command.js` handles clipboard capture and paste for the shortcut overlay. Both need Accessibility permission (System Settings → Privacy & Security → Accessibility).
- **Overlay windows:** small always-on-top, non-activating Electron windows show the underlines (`underline`), the bubble (`pill`) and the fix card (`card`). Clicking the bubble opens the assist card (`assist`) with the suggestion list and the AI box; it takes keyboard focus only when you click into the AI box, and inserting a draft returns focus to your app. The bubble window lets clicks through except over the tile and its controls, and bubble positions are saved per app in `bubble-positions.json` in the data folder.
- **Live session:** `desktop/electron/live-session.ts` debounces text changes by 280 ms (30 ms after `. ! ?` or a newline), checks per paragraph with a paragraph cache, drops suggestions for your personal dictionary and dismissed items, requests element rectangles for the current fixes, and pushes state to the overlay windows. When an AI engine is selected it starts an AI pass after 1050 ms of idle typing with an `AbortController`; typing again cancels the request and clears stale AI fixes. Accepting a fix calls the sidecar to replace only that span, then adjusts the remaining offsets.
- **Offline engine:** Harper (`harper.js`, WebAssembly) for English grammar and spelling, Hunspell (`hunspell-asm`, WebAssembly) for other languages, plus deterministic clarity, grammar and universal rules. Language detection uses Unicode scripts and stop-word scoring. Built-in checks never leave your PC.
- **Light AI:** `light-ai-installer.ts` downloads the pinned llama.cpp runtime and Qwen2.5 model with SHA-256 checks and progress; `light-ai.ts` starts and stops `llama-server.exe` on `127.0.0.1` when needed. The model and runtime are not part of the installer.
- **AI connectors:** `ai-detect.ts` probes the standard local-server ports, reads provider API-key environment variables, and scans installed AI apps. A connector becomes the active AI engine only when you press **Use**. Your own keys are stored with Electron `safeStorage`.
- **AI account sign-in:** `engine/ai-auth.ts` runs the sign-in flows: GitHub device flow for Copilot followed by the Copilot API token, OAuth with PKCE for Claude (code pasted from the Claude page), and OAuth with PKCE for ChatGPT (local callback on `127.0.0.1:1455` or `1457`). `engine/llm.ts` then sends requests with the matching auth style: Copilot headers to `api.githubcopilot.com`, a Bearer token with `anthropic-beta: oauth-2025-04-20` to Claude, or the Codex Responses API over SSE for ChatGPT. Tokens live only in the main process and are stored encrypted in `settings.json`; expired access tokens refresh automatically before a request.
- **Built-in updater:** `updater.ts` reads the latest public GitHub release and compares versions. On Windows it downloads `Pencraft-Setup.exe` to a temp folder with progress, checks it against the release's `.sha256` asset, then starts the installer and quits. Downloads are only accepted from GitHub hosts, and a checksum mismatch deletes the file. On macOS and other systems it reports that a new version is available and points to the release page; install is manual.
- **Browser extension:** `extension/` uses Manifest V3 for Chromium and Firefox (event-page background in `manifest.firefox.json`). `content.js` finds the focused editable field, mirrors its layout for textarea/input or measures ranges for contenteditable, renders underlines, the pill, the fix card, the review panel, the tone chip and the snippet picker in a Shadow DOM, and applies fixes with `insertText`. `background.js` keeps one WebSocket to `ws://127.0.0.1:<port>/ws?token=<token>` with a heartbeat and forwards `check`, `check_ai`, `add_dictionary`, `get_snippets` and `fix_accepted` messages. The desktop app hides its own UIA overlay in Chromium windows while the extension is connected.
- **Pause persistence (new in 2.2.0):** `electron/pause.ts` saves timed pauses (one hour) to `settings.json`, restores active pause timers on launch, clears expired pauses and shows the remaining time in the tray. App-targeted pauses and the all-apps pause both persist.
- **Document workspace (new in 2.2.0):** `src/renderer/lib/workspace.ts` stores documents, snapshots and per-document writing logs in the app window's local storage, with validation, size limits and JSON backup import/export. `WriteTab.tsx` renders the library and editor.
- **Credential migration (new in 2.2.0):** `electron/credential-migration.ts` upgrades legacy base64 secrets in `settings.json` once to Electron `safeStorage` encryption, keeps bytes unchanged when the keychain is unavailable and never leaves plaintext or temp files behind.
- **Writing analysis:** `engine/analysis.ts` computes counts, reading and speaking time, Flesch reading ease (English only), a heuristic tone score across nine tone labels, style advice for the active goal, and calls `engine/ai-style.ts` for the AI-style estimate. `engine/originality.ts` compares five-word runs against pasted reference text. Both run locally on every check and are attached to the `CheckResponse`. `engine/writing.ts` builds the prompts for the 26 tools and chat. `engine/store.ts` validates the new settings, keeps up to 90 days of aggregate insights (`checks`, `fixes`, `words`, `aiActions`, `byCategory`) and flushes them to `settings.json` without blocking typing.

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
npm run dist:win             # builds release/Pencraft-Setup.exe (NSIS, x64, unsigned) and both extension zips
npm run pack:extension       # packs extension/ into release/Pencraft-Extension.zip and release/Pencraft-Extension-Firefox.zip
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
- **Writing engine check (v2.0):** `desktop/scripts/v2-check.ts` runs 30 checks against the writing engine with a local mock HTTP server: analysis (including CJK sentences), tone, AI-style estimate, originality, style rules and style guide, settings sanitization, insights, prompt routing for tools and chat (including the smaller Light AI input budget), OpenAI/Anthropic/Codex request shapes, stale-fix protection, and the proofreader paths. It uses a temporary folder and removes it, and it makes no outbound requests. Bundle and run it from `desktop/`:

  ```sh
  npx esbuild scripts/v2-check.ts --bundle --platform=node --format=esm --outfile=scripts/.v2-check.mjs \
    --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
  node scripts/.v2-check.mjs
  ```

### Website

The website in this repository is a static React + Vite site published on GitHub Pages at **https://habiff.github.io/pencraft/**. The marketing site has no backend, no analytics and no cookies. Pencraft Cloud (GitHub sign-in, credits and Stripe) runs on a separate Cloudflare Worker in `cloud/`; its GitHub sign-in sets a short-lived HttpOnly `__Host-pencraft_oauth` cookie, and this candidate did not deploy it and the site's Cloud section says so when no Cloud origin is configured.

```sh
npm install
npm run dev                  # Vite dev server at http://localhost:5173/pencraft/
npm run typecheck            # TypeScript check
npm run build                # static site in dist/ (base path /pencraft/, .nojekyll included)
npm run preview              # serve the production build at http://localhost:4173/pencraft/
```

From the repository root (Node.js 24+ and installed `desktop/node_modules`):

```sh
node scripts/check-versions.mjs              # candidate versions and public download pins agree
npm test                                     # offline check suites (bundles desktop scripts with esbuild into a temp folder)
PENCRAFT_PLAYWRIGHT=/path/to/playwright npm run test:browser   # headless Chromium extension checks
```

Publishing copies the contents of `dist/` to the `gh-pages` branch; GitHub Pages serves that branch at https://habiff.github.io/pencraft/. The page uses the same palette, fonts (Manrope and Instrument Serif), lime-tile pen mark and ink primary buttons as the app.

- **Product Hunt launch switch:** in `src/content.ts`, set `productHunt.live` to `true` and check that `postUrl` points at the live Product Hunt post; set `productHunt.offer` to a short line if there is a launch-day offer. The badge and offer slot stay hidden while `live` is `false`.
- **Campaign links:** inbound `?utm_source=producthunt|reddit|hn|x|linkedin` is stored for the tab and added to download, release and GitHub links; footer share links carry per-channel UTM tags. See `src/lib/campaign.ts`.
- **Content:** the comparison table, FAQs, writing tool groups, install and uninstall steps, use cases and site metadata live in `src/content.ts`; section prose lives in `src/sections/*.tsx`. Shared components are in `src/components/`, and styles are in `src/styles.css`.
- **Assets:** real app screenshots are in `public/screenshots/` (source copies in `docs/assets/`). Demo videos, posters and their metadata live in `public/videos/`; the narration script, voice generator and renderer live in `scripts/videos/` (`scenes.json`, `narrate.py` and `render.cjs`). Narration is an optional step that needs `edge-tts` and network access; the rendered MP4s are committed. The banner and social preview are in `docs/assets/`, the favicon and OG image in `public/`, and the logo files in `docs/brand/` (built by `docs/brand/build.py`).
- **SEO:** title, meta description, canonical URL, Open Graph and Twitter card tags and JSON-LD are in `index.html`; `public/robots.txt`, `public/sitemap.xml` and `public/404.html` complete the set.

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
│  │  ├─ shared/types.ts     shared types (settings, engine mode, account sign-in, writing analysis)
│  │  ├─ shared/writing.ts   writing tool catalog, goals, voice tones and defaults (main + renderer)
│  │  ├─ updater.ts          built-in updater: GitHub Releases, SHA-256 check, installer handoff
│  │  ├─ preload.ts          typed window.pencraft bridge
│  │  ├─ engine/             checker, Harper, Hunspell, rules, Light AI, AI detection, ai-auth.ts, LLM client, store
│  │  └─ win-helper.ps1      Windows fallback capture/replace helper for the shortcut overlay
│  ├─ sidecar/PencraftUia/   C#/.NET 8 UI Automation sidecar (pencraft-uia.exe)
│  ├─ src/renderer/          dashboard (Home, Write, Languages, AI, Settings), tour, bubble, assist card, overlay windows
│  │  ├─ WriteTab.tsx        editor, writing tools, chat, originality, authorship, insights
│  │  ├─ Analysis.tsx        shared insights, analysis, AI-style and progress components
│  │  └─ WritingSettings.tsx writing preferences, style guide, voice profile and snippets
│  ├─ scripts/               build-main, build-sidecar, fetch-assets, pack-extension, verify-languages, smoke.ts, eval-corpus.ts and check-*.ts suites
│  ├─ resources/             generated at build time (not in git): core dictionaries, sidecar, icons
│  ├─ build/entitlements.mac.plist  macOS Electron entitlements
│  └─ electron-builder.yml   NSIS x64 installer -> Pencraft-Setup.exe; macOS zips -> Pencraft-mac-<arch>.zip
├─ extension/                Manifest V3 browser extension (Chrome, Edge, Firefox, Brave, Arc, Opera)
├─ cloud/                    Pencraft Cloud Worker, Stripe billing, D1 migrations and mocked tests
├─ ee/                       Pencraft Teams commercial module (separate license; design roadmap in ee/ROADMAP.md)
├─ tests/                    QA corpus, security checks and headless Chromium browser tests
├─ docs/grammarly-scope-matrix.md  status of all 190 items in the Grammarly / Superhuman scope review
├─ docs/evidence/            candidate evidence: execution summary, manifests, benchmark, browser matrix, Cloud/credential review, native review, workspace
├─ docs/expansion/           P7 design research: market, Safari/mobile, sync, Teams/admin, document formats
├─ scripts/run-tests.mjs     offline test runner; scripts/check-versions.mjs checks version and download pins
├─ docs/assets/              banner, social preview, app screenshots, README media
├─ docs/brand/               logo files (SVG, PNG) and build.py
├─ index.html                website entry (SEO, Open Graph, Twitter card, JSON-LD)
├─ public/                   static site assets: screenshots, videos, posters, fonts, favicon, og-image, robots.txt, sitemap.xml, 404.html
├─ src/                      website source (React + TypeScript + Vite, static build for GitHub Pages)
│  ├─ content.ts             site copy, comparison rows, FAQs, feature lists, Product Hunt switch
│  ├─ sections/              Hero, Compare, Features, Videos, Privacy, UseCases, Install, Uninstall, Community, Faq, FinalCta, Footer, Nav
│  ├─ components/            Logo, Button, AppWindow, LiveFixDemo, ProductHuntBadge, StarButton, VideoCard, SectionHead, Icons
│  ├─ lib/                   campaign.ts (UTM), github.ts (live stars), videos.ts, cx.ts
│  └─ styles.css             app palette tokens and layout styles
├─ scripts/videos/           video narration scenes, voice generator, renderer, bundled OFL fonts
├─ .github/                  CI workflow, issue forms and pull request template
├─ SECURITY.md               how to report a vulnerability privately
├─ CONTRIBUTING.md           build, test and pull request notes
├─ LICENSE                   MIT license for the core
├─ LICENSING.md              Core, Cloud and Teams licensing
├─ ee/LICENSE                Pencraft Teams commercial license
├─ LICENSING.md              licensing and product options
└─ THIRD_PARTY_NOTICES.md    third-party components, licenses and sources
```

Assets excluded from git: `desktop/resources/pencraft-uia.exe`, `desktop/resources/language-packs/`, `desktop/resources/light-ai/`, build output (`dist/`), and the `.wineprefix` used for cross-building.

## Verification status

The current source targets 2.2.0 (private candidate, unreleased). Everything below was run on Linux on 2026-12-24 and is listed in [`docs/evidence/execution-summary.md`](docs/evidence/execution-summary.md).

- **Passing here:** site and desktop typechecks and builds; `scripts/check-versions.mjs`; desktop shared tests (9); `v2-check` (32); adaptive safety (27); workspace (133); credentials (12); native safety source review (10); pause persistence (14); engine fixes (12); Cloud Worker and Stripe mocked tests (22); Cloud logging (3); desktop Cloud client (5); offline egress and AI caps (8); headless Chromium extension checks (76/76 on a mocked local bridge); editor-type matrix in Chromium (183/183) and Firefox (41/41); built-site checks in Chromium (40/40, including the fixed interactive demo and privacy page); held-out corpus (202 rows, all metrics 1.00 after fixes), migration/rollback (44 checks), Cloud test-mode flows (46 checks); `node scripts/run-tests.mjs` 18 of 18 suites; installed Windows 11 VM proof of direct hover-card Fix sentence/Accept and one-step Ctrl+Z undo, restart and uninstall/reinstall (see `docs/evidence/windows-installed-proof.md`).
- **Baseline and corpus:** the built-in checker scores precision 1.00, recall 1.00, F1 1.00 on the English QA corpus (223 passages, 85 clean controls, 172/172 suggestions) and 312 multilingual cases cover detection, spelling and core grammar in six languages (Portuguese detection recall 0.93 and Dutch 0.97, spelling suggestion accuracy 0.56–0.88; labels are project-authored with no native review); regional dialect flags remain. See [`docs/evidence/benchmark.md`](docs/evidence/benchmark.md) and [`docs/evidence/multilingual.md`](docs/evidence/multilingual.md).
- **Not tested (blocked here):** macOS behavior; real Word, Outlook, Teams, Slack, VS Code, browser and IME editing; screen readers, high-DPI and performance; a clean-profile first run of the final installer; masked password boxes; a signed/notarized build; live GitHub OAuth, live Stripe Checkout and webhooks, a deployed Cloud Worker/D1, and real AI provider accounts. The private Gitea route to NuLL commit `26657fd…` was unreachable, so that commit was not reviewed; the equivalent fix is in this tree. These are labelled NOT TESTED or BLOCKED in `docs/evidence/checklist-evidence-matrix.md`.
- **Source only:** Windows UI Automation sidecar changes (compiled for win-x64, not run), macOS JXA watcher changes, Firefox/Edge builds, and all P7 expansion topics (Safari, mobile, sync, Teams, document formats) which are design docs only.

Before distributing a build, verify click, drag, correction, insertion and undo in real Windows and macOS editors. Test the unpacked extension in each supported browser. Signing, notarization and live provider checks are separate release steps.

## Contributing

Issues and pull requests are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for build and test steps, and [`SECURITY.md`](SECURITY.md) to report a vulnerability privately. Keep changes small, run the typechecks and builds, and do not commit secrets, generated assets or the `.wineprefix` folder.

## License

The Pencraft core is [MIT-licensed](LICENSE) and free for personal and commercial use. [Pencraft Teams licensing](LICENSING.md) covers the separate commercial module in `ee/`.

Third-party components keep their own licenses; see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for Harper, Hunspell and dictionaries, Electron, React, `diff`, `fflate`, Lucide icons, fonts, the .NET runtime, and the optional AI runtime and model that the app downloads (llama.cpp, MIT; Qwen2.5 1.5B Instruct, Apache-2.0; neither is distributed by Pencraft).

Pencraft is a product of [habiff.si](https://habiff.si). More local-first tools from Habiff include [Rume](https://github.com/Habiff/rume) for local chat with coding agents.

Support at support@habiff.si · General inquiries at hello@habiff.si · Privacy at privacy@habiff.si · Licensing at licenses@habiff.si.
