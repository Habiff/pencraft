<p align="center">
  <img src="docs/brand/png/pencraft-mark-128.png" alt="Pencraft — lime tile with a pen mark" width="64" height="64">
</p>

<h1 align="center">Pencraft</h1>
<p align="center"><strong>Write better. Stay unmistakably you.</strong></p>
<p align="center">Free, open-source writing assistance for Windows, even offline.</p>
<p align="center">
  <a href="https://habiff.github.io/pencraft/"><strong>Website</strong></a> ·
  <a href="https://github.com/Habiff/pencraft/releases/tag/v2.1.3"><strong>Download v2.1.3</strong></a> ·
  <a href="#what-pencraft-does">Features</a> ·
  <a href="#install">Installation</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="LICENSE">MIT core</a>
</p>

<p align="center"><sub>A product by <a href="https://habiff.si">habiff.si</a></sub></p>

Pencraft helps you catch mistakes, polish drafts and choose the right tone without losing your voice. Its built-in spelling and grammar checks run on your computer. Review suggestions as you work in supported Windows text fields, or write in the app’s own editor. Add AI only if you want to.

Looking for a Grammarly alternative? Start with Pencraft’s free local core, even offline. There is no subscription required for built-in checks. The MIT-licensed core is free for individuals and businesses; optional hosted AI and commercial Teams are separate.

## What Pencraft does

| Writing assistance | What you'll get |
| --- | --- |
| **Live checking** | Built-in spelling and grammar suggestions in supported Windows text fields, with review, accept and dismiss controls. |
| **Write workspace** | An in-app editor, readability and tone insights, style guidance, snippets and draft feedback. |
| **Optional AI** | 26 writing tools, including rewriting, drafting, summarizing, translating and adjusting tone. Choose a configured local or hosted engine, or leave AI off. |
| **Browser extensions** | Published Chromium and Firefox packages bring writing assistance to supported editable web-page fields. Compatibility varies by browser and site. |
| **Your data, your choice** | Built-in checks are local. Optional engine requests, account use, downloads and update checks have different network and privacy requirements. |

## Screenshots

<p align="center"><img src="docs/assets/screenshot-live.jpg" alt="Earlier Pencraft interface showing the spelling suggestion card and underlined text in Notepad" width="80%"></p>

<p align="center"><strong>Review a correction without leaving your writing.</strong></p>

<table>
<tr>
<td width="50%"><img src="docs/assets/screenshot-write.jpg" alt="Pencraft Write tab, with a draft and suggestions"><br><strong>Write and review</strong><br>See corrections and writing insights in an editor.</td>
<td width="50%"><img src="docs/assets/screenshot-ai.jpg" alt="Pencraft optional AI settings"><br><strong>Choose your AI</strong><br>Configure an optional engine or use only built-in checks.</td>
</tr>
</table>

These are owned screenshots of earlier Pencraft interfaces, not screenshots of an unreleased candidate. The precise controls may differ in the published build. [Watch the existing product walkthrough](public/videos/explainer.mp4).

## Install

**Latest published release: [v2.1.3](https://github.com/Habiff/pencraft/releases/tag/v2.1.3)** (December 24, 2026). These download links are pinned to the actual files in that release.

| Platform | Status | Download |
| --- | --- | --- |
| Windows 10 / 11 | Published installer | [Pencraft-Setup.exe](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe) · [SHA-256](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Setup.exe.sha256) |
| Chromium (Chrome, Edge, Brave and compatible browsers) | Published manual-install ZIP | [Pencraft-Extension.zip](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension.zip) · [SHA-256](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension.zip.sha256) |
| Firefox | Published manual-install ZIP | [Pencraft-Extension-Firefox.zip](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension-Firefox.zip) · [SHA-256](https://github.com/Habiff/pencraft/releases/download/v2.1.3/Pencraft-Extension-Firefox.zip.sha256) |
| macOS | In development | Stay tuned. No macOS installer is published with v2.1.3. |
| Linux / mobile | No published installers | No download is offered. |
| Browser document workspace | In development | Stay tuned. No authenticated public document workspace is available yet. |

### Windows: verify before installing

Download the installer and its SHA-256 file into the same folder. In PowerShell, run:

```powershell
$actual = (Get-FileHash .\Pencraft-Setup.exe -Algorithm SHA256).Hash.ToLowerInvariant()
$expected = ((Get-Content .\Pencraft-Setup.exe.sha256 -Raw).Trim() -split '\s+')[0].ToLowerInvariant()
if ($actual -ne $expected) { throw 'Checksum mismatch. Do not install.' }
'Checksum matches published release.'
```

Verify that you obtained both files from the exact [official release](https://github.com/Habiff/pencraft/releases/tag/v2.1.3). The Windows installer is **not code-signed**; Windows may show a SmartScreen warning. A matching hash verifies integrity against the published asset, not a digital publisher signature. Do not bypass security controls unless you have independently established the source and understand the risk.

### Browser extension (Chrome, Edge, Firefox, Brave, Arc, Opera)

1. Download the appropriate extension ZIP and matching checksum from the table above. Verify its SHA-256 before extraction.
2. Extract the archive into its own folder. Inspect the manifest and review the permissions.
3. In a Chromium browser, open its extension-management page, enable Developer mode if permitted, then select **Load unpacked** and choose the extracted extension folder.
4. The published Firefox package is a ZIP, not a guaranteed permanent store installation. Follow Firefox's [temporary extension installation documentation](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) for development testing. Do not disable a browser's signing policy.

The source contains a local desktop bridge; check the [technical reference](README-TECHNICAL.md#browser-extension-chrome-edge-firefox-brave-arc-opera) for the original bridge and setup notes. No browser-store availability or universal context compatibility is claimed.

## Use Pencraft

<a name="live-checking-in-any-app"></a>

### Live checking as you write

In supported editable fields, Pencraft checks writing as you type. Inspect each suggestion, choose which changes to apply and review the result in context. Not every app or editable surface behaves identically. Test the contexts you actually use.

### Write tab

Draft inside the app, review live checks and writing insights, and choose optional AI tools for specific revisions. Use the free local checker without activating an AI provider. The 26 writing tools need an appropriate configured AI engine; they are not unlimited hosted inference included with the MIT core. The public release and ongoing development branches contain different feature revisions.

### Languages

The core uses Harper and Hunspell-based checking. Language capabilities differ; spelling dictionaries are not equivalent to full grammar support in every language. See the [language and engine notes](README-TECHNICAL.md#languages) and third-party notices for details.

### AI: sign in with an account, Light AI, or AI you already have

AI is optional. The app includes settings for Light AI/local models and configured providers; available engines, credentials, downloads, and provider behavior may vary. If you enable an external provider, the text sent for that request is subject to its terms and data handling. Never paste keys into public issues or repositories.

## Free core, Cloud and Teams

| Offering | What it means |
| --- | --- |
| **Free core** | MIT-licensed desktop and extension source; local writing checks with no subscription. |
| **Optional Pencraft Cloud** | Published v2.1.3 release notes describe GitHub sign-in and optional hosted credit packs of 500 credits for $5 or 2,500 for $20. Actual live sign-in, checkout, credit balance and provider availability are separate operational checks. |
| **Pencraft Teams** | Separate commercial licensing; not part of the free MIT core. Contact licensing for actual availability. |

[Licensing terms](LICENSING.md) · [Cloud architecture and test setup](cloud/README.md)

### Pause and privacy controls

Built-in checking is local. Optional AI, update checks, model downloads and accounts may require a connection. The app provides pause and configuration controls; choose whether text is sent to an external service. Local processing is not a blanket guarantee about optional hosted features. Read the [Privacy policy](https://habiff.github.io/pencraft/privacy/) and [Security policy](SECURITY.md).

### Optional shortcut fallback

See the [shortcut and live-checking details](README-TECHNICAL.md#optional-shortcut-fallback) for the original implementation notes. Confirm the actual keyboard mapping for your installed version.

## How it works

Pencraft is built with Electron, a native Windows UI Automation sidecar, a local checker and a browser extension. Harper provides English linting; Hunspell and local rules provide additional checking paths. Optional AI is kept separate from built-in checking. The detailed architecture, data paths, updater and known limitations live in the technical reference.

### Comparing Pencraft with Grammarly

Choose Pencraft for a free, local-first writing workflow: built-in checks work offline, the core is MIT-licensed, and you control which suggestions to apply. Add any of the 26 optional AI writing tools when you need them, using a configured engine, or keep AI off. [Compare Pencraft and Grammarly](https://habiff.github.io/pencraft/compare/grammarly/) to decide what fits your workflow. For the engineering detail, the [Grammarly scope matrix](docs/grammarly-scope-matrix.md) records the historical capability review, including partial and unimplemented items. No independent speed, accuracy or feature-parity claim is implied.

## Build from source

The repository contains the desktop app, native Windows sidecar, extension, optional Cloud Worker, website and documentation. Use **Node.js 22** and npm; the Windows sidecar requires .NET 8. Follow the [contribution guide](CONTRIBUTING.md) and the original [build instructions](README-TECHNICAL.md#build-from-source) for each platform. Use a clean checkout; keep tokens and generated artifacts out of version control.

### Windows app

See the [Windows build instructions](README-TECHNICAL.md#windows-app) for dependencies, sidecar, tests and packaging. Running TypeScript or a Linux build is not equivalent to installed Windows acceptance.

### macOS app

macOS work remains development scope. See the [historical source-build notes](README-TECHNICAL.md#macos-app); they are not a published download, runtime or notarization guarantee.

### Website

See the [website source-build notes](README-TECHNICAL.md#website). The canonical public site is [habiff.github.io/pencraft](https://habiff.github.io/pencraft/). The public website is independently maintained and its release is pinned to an approved version on the `gh-pages` branch. Routine product work on `main` should not modify the approved website or its deployment. Website changes require a separately reviewed, approved publication; they do not establish desktop, cloud or installer acceptance.

## Repository layout

| Path | Purpose |
| --- | --- |
| [desktop/](desktop/) | Electron app, checker, UI Automation, renderer and packaging |
| [extension/](extension/) | Browser extension |
| [cloud/](cloud/) | Optional hosted AI Worker and test environment |
| [src/](src/) · [public/](public/) | Website source and assets |
| [docs/](docs/) | Technical documentation, comparison, brand assets and screenshots |
| [ee/](ee/) | Separately licensed Teams source |

## Technical reference and verification status

**[Read the full previous technical README →](README-TECHNICAL.md)**

The earlier README has been retained **byte for byte**, in the repository root so its original relative links and internal section anchors continue to work. It contains the complete install and uninstall walkthroughs, commands, architecture, language support, editor and AI notes, verification details and contribution instructions. It describes an earlier source/candidate snapshot, including some superseded availability claims and historical download URLs. Use this README and [the published release](https://github.com/Habiff/pencraft/releases/tag/v2.1.3) for current downloads and release status; do not treat archived text as current runtime verification.

<a name="verification-status"></a>
The published release is distinct from later development candidates. This README does not claim that an unshipped build, native installation, payment flow, provider or website deployment has passed acceptance. [Previous verification notes](README-TECHNICAL.md#verification-status).

## Uninstall

Use Windows Settings → Installed apps to remove the desktop app. Remove browser extensions through your browser's extension-management page. Export any important local documents or preferences first. See the [original uninstall instructions](README-TECHNICAL.md#uninstall) for additional historical notes.

## Brand

Pencraft’s logo, wordmark and brand files are in [docs/brand/](docs/brand/). Use the existing assets with the documented brand treatment. [Original brand notes](README-TECHNICAL.md#brand).

## Contributing

Issues and focused pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before starting. For security concerns, use the private reporting channel in [SECURITY.md](SECURITY.md), not a public issue. Share reproduction steps and the version; redact personal writing, credentials and private account data.

## License

The Pencraft core is [MIT-licensed](LICENSE), including personal and commercial use under that license. The Teams module has separate [commercial licensing](LICENSING.md). Dependencies keep their own licenses: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

<p align="center"><strong>Pencraft by <a href="https://habiff.si">habiff.si</a></strong><br>
<a href="https://habiff.github.io/pencraft/">Website</a> · <a href="https://github.com/Habiff/pencraft/releases">Releases</a> · <a href="https://github.com/Habiff/pencraft/issues">Issues</a> · <a href="mailto:support@habiff.si">Support</a></p>
