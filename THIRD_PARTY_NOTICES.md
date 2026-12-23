# Third-party notices

Pencraft's own source code is released under the **PolyForm Noncommercial License 1.0.0** (see `LICENSE`), with a separate commercial license available for business use (see `COMMERCIAL-LICENSE.md`). It is public source, free for non-commercial use; it is not an OSI-approved open-source license.

The Windows installer, the website and the optional in-app downloads include or use the third-party components listed below. Their licenses apply to those components, not to Pencraft's original code. License names below were checked against the `license` field of each package's `package.json` at the pinned version, and against the license files noted. Where a component's license could not be confirmed from the files on hand, that is stated.

## Bundled in the Windows installer

### Harper grammar engine and English dictionary

- **Package:** `harper.js` 3.2.0 (`desktop/node_modules/harper.js`, unpacked in the installed app)
- **Source:** https://github.com/Automattic/harper
- **Copyright:** Automattic, Inc. and Harper contributors
- **License:** Apache License 2.0 (`package.json` license field and `LICENSE` in the package)

### Hunspell (WebAssembly build)

- **Package:** `hunspell-asm` 4.0.2 (`desktop/node_modules/hunspell-asm`, unpacked in the installed app), including its bundled `hunspell_asm.wasm`
- **Source:** https://github.com/niklasvh/hunspell-asm · Hunspell: https://github.com/hunspell/hunspell
- **License:** `hunspell-asm` is MIT (`package.json` license field and `LICENSE` in the package). The embedded Hunspell library is distributed upstream under the LGPL-2.1 / MPL-1.1 / GPL-2.0 tri-license; it is used here as a compiled WebAssembly library without modification.

### Core language packs bundled offline (Hunspell dictionaries)

The six core packs (`es`, `fr`, `de`, `pt`, `it`, `nl`) are downloaded at build time by `desktop/scripts/fetch-assets.mjs` from the pinned commit `8cfea406b505e4d7df52d5a19bce525df98c54ab` of https://github.com/wooorm/dictionaries (the build keeps only `index.aff` and `index.dic`; no license files are copied into `desktop/resources/language-packs`). The license shown for each pack in the app's catalog (`desktop/electron/engine/catalog.ts`) is:

| Pack | Language | Upstream dictionary | License listed in the catalog |
| --- | --- | --- | --- |
| `es` | Spanish | wooorm/dictionaries `es` | MPL-2.0 / LGPL-3.0 |
| `fr` | French | wooorm/dictionaries `fr` | MPL-2.0 |
| `de` | German | wooorm/dictionaries `de` | GPL-2.0 / LGPL-2.1 |
| `pt` | Portuguese (Brazil) | wooorm/dictionaries `pt` | LGPL-3.0 |
| `it` | Italian | wooorm/dictionaries `it` | GPL-3.0 / LGPL-3.0 |
| `nl` | Dutch | wooorm/dictionaries `nl` | BSD-3-Clause / LGPL-3.0 |

Each dictionary keeps its upstream license and copyright; the full license files are in the corresponding folder of the upstream repository. Where a dictionary lists more than one license, the catalog shows the alternatives as published upstream.

### Electron, Chromium and Node.js

- **Package:** `electron` 45.8.2, packaged as `Pencraft.exe` together with Electron/Chromium runtime files (`LICENSE.electron.txt`, `LICENSES.chromium.html`)
- **Source:** https://github.com/electron/electron · https://www.chromium.org
- **License:** Electron is MIT (`package.json` license field). Chromium and its third-party dependencies use BSD-style and other licenses listed in `LICENSES.chromium.html` inside the installed app. Node.js is MIT.

### Windows UI Automation sidecar

- **File:** `resources/pencraft-uia.exe` (single-file, self-contained) next to `Pencraft.exe` in the installed app
- **Source:** Pencraft's own C# source in `desktop/sidecar/PencraftUia/`
- **Contents:** Built with the .NET 8 SDK and bundles the Microsoft .NET 8 runtime and Windows Desktop runtime assemblies (`UIAutomationClient`, `UIAutomationTypes`, `WindowsBase`). .NET and those runtime assemblies are MIT-licensed by Microsoft Corporation.

### Browser extension

- **Folder:** `extension/` in this repository, also copied to `resources/extension` in the installed app
- **Source:** Pencraft's own code (Manifest V3). It loads no third-party JavaScript or libraries; the code calls only the local Pencraft bridge on `127.0.0.1`.

### Other runtime and UI libraries

| Component | Version | License | Source |
| --- | --- | --- | --- |
| `diff` (`jsdiff`) | 8.x | BSD-3-Clause | https://github.com/kpdecker/jsdiff |
| `fflate` | 0.8.x | MIT | https://github.com/101arrowz/fflate |
| React / React DOM | 19.x | MIT | https://github.com/facebook/react |
| `lucide-react` (UI icons) | 1.96.0 | ISC | https://github.com/lucide-icons/lucide |

License fields for these packages were read from `desktop/node_modules/<package>/package.json`.

### Fonts (dashboard and overlay UI)

| Font | License | Source |
| --- | --- | --- |
| Manrope | SIL Open Font License 1.1 | https://github.com/sharanda/manrope |
| Instrument Serif | SIL Open Font License 1.1 | https://github.com/Instrument/instrument-serif |

The font files are shipped in `desktop/src/renderer/fonts/`.

## Downloaded by the app at runtime (not in the installer)

The installer does not contain any AI model or AI runtime. Light AI is optional and is downloaded only when you press the download button in the **AI model** tab.

### llama.cpp CPU runtime

- **Files:** downloaded from the pinned release `b13662` asset `llama-b13662-bin-win-cpu-x64.zip` of https://github.com/ggml-org/llama.cpp (for example `llama-server.exe` and its DLLs). The app saves the files in its data folder (`%APPDATA%\Pencraft\light-ai`), not in the installation folder.
- **Source:** https://github.com/ggml-org/llama.cpp
- **License:** MIT (`LICENSE-llama.cpp.txt`, saved alongside the runtime). The runtime also includes LLVM's OpenMP library (`libomp.dll`), licensed under Apache-2.0 with LLVM Exceptions (`LICENSE-LLVM-OpenMP`, saved alongside the runtime).
- **Integrity:** the download is pinned by URL and verified against a SHA-256 hash in `desktop/electron/engine/light-ai-installer.ts`.

### Qwen2.5 1.5B Instruct model (GGUF, Q4_K_M)

- **File:** `qwen2.5-1.5b-instruct-q4_k_m.gguf` from https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF, downloaded on demand into the app's data folder
- **Copyright:** Alibaba Cloud / Qwen team
- **License:** Apache License 2.0 (the upstream `LICENSE` is fetched alongside the model). The model weights are used unmodified.
- **Integrity:** the download is pinned by URL and verified against a SHA-256 hash before use.
- Pencraft does not distribute the model or the runtime in its installer or repository.

### Downloadable language packs

The language catalog (`desktop/electron/engine/catalog.ts`) lists 39 additional Hunspell packs that you can download on demand from pinned public commits. They are not bundled in the installer.

- **wooorm/dictionaries** (30 packs, commit `8cfea406b505e4d7df52d5a19bce525df98c54ab`): https://github.com/wooorm/dictionaries
- **LibreOffice/dictionaries** (9 packs, commit `79195b017e6d70151337856c59e7d13d311d6630`): https://github.com/LibreOffice/dictionaries

Licenses differ by language (for example MPL-2.0, LGPL-2.1/3.0, GPL-2.0/3.0, BSD-3-Clause and others). The license string recorded for each language is shown next to it in the app's **Languages** screen and in `catalog.ts`. Only the dictionary's `.aff` and `.dic` files are downloaded. Review the upstream folder and its license files before redistributing a pack separately.

## Website (`src/`)

The website is a static React site built with Vite (it has no Pencraft backend). Its dependencies use these licenses, read from the installed packages' `package.json`:

| Package | License |
| --- | --- |
| React, React DOM | MIT |
| Vite, `@vitejs/plugin-react` | MIT |
| Tailwind CSS, `@tailwindcss/vite` | MIT |
| Motion (`motion`) | MIT |
| Lucide icons (`lucide-react`) | ISC |
| Hono | MIT |
| `@cloudflare/vite-plugin` | MIT |
| `@cloudflare/workers-types` | MIT OR Apache-2.0 |
| Wrangler | MIT OR Apache-2.0 |
| TypeScript | Apache-2.0 |
| Manrope, Instrument Serif (web fonts in `public/fonts/`) | SIL Open Font License 1.1 |

The site's demo images and videos are produced by Pencraft's own build scripts (`scripts/videos/`). The voiceover in the demo videos is synthesized speech generated with a text-to-speech tool at build time; no third-party music, footage or stock art is included.

## Build and packaging tools

These are used at build time only and are not part of Pencraft's source license:

- **electron-builder** 26.x — MIT (`desktop/node_modules/electron-builder/package.json`)
- **NSIS** (used by electron-builder for the Windows installer) — zlib/libpng license
- **esbuild** — MIT
- **Vite**, **`@vitejs/plugin-react`**, **React**, **TypeScript** (Apache-2.0), **`@types/*`** (MIT)
- **.NET 8 SDK** (used to build the C# sidecar) — MIT

## Notes

- License fields were verified from the metadata of the versions installed in this repository: `harper.js` 3.2.0 (Apache-2.0), `hunspell-asm` 4.0.2 (MIT), `diff` 8.0.4 (BSD-3-Clause), `fflate` 0.8.4 (MIT), `electron` 45.8.2 (MIT), `electron-builder` 26.18.0 (MIT), `lucide-react` 1.96.0 (ISC), `react`/`react-dom` 19.3.1 (MIT), `vite` 8.4.5 (MIT), `tailwindcss` 4.3.5 (MIT), `hono` 4.13.28 (MIT), `motion` 14.14.0 (MIT), `esbuild` 0.27.7 (MIT), `@cloudflare/vite-plugin` 1.72.3 (MIT), `wrangler` 4.177.0 (MIT OR Apache-2.0), `typescript` 5.9.3 (Apache-2.0).
- The Hunspell library's tri-license and the dictionary licenses were taken from the upstream projects and from the strings recorded in `desktop/electron/engine/catalog.ts`; the corresponding license files are not copied into `desktop/resources/language-packs`.
- What a license permits for the third-party components is governed by their own texts, which control over this summary.
- If you believe a component is missing or misattributed, open an issue at https://github.com/vyva360-byte/pencraft/issues.
