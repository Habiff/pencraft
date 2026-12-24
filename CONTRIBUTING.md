# Contributing to Pencraft

Thanks for your interest. Pencraft is a writing assistant for Windows and macOS with a light UI, a native Windows UI Automation sidecar, an optional local AI layer and a Manifest V3 browser extension.

## Ground rules

- Keep changes focused. One bug or feature per pull request is easiest to review.
- Never commit secrets, API keys, private writing, generated installers or the `.wineprefix` folder.
- Use issues first for large changes, so we can agree on the approach.
- By contributing, you agree that your code is released under the same license as the project (PolyForm Noncommercial 1.0.0, with the commercial license option described in `COMMERCIAL-LICENSE.md`).

## Set up

You need Node.js 20+ (22 recommended) and npm. The .NET 8 SDK is needed only to build the Windows sidecar (`pencraft-uia.exe`).

```sh
# desktop app
cd desktop
npm install
npm run build:sidecar    # optional: needs .NET 8 SDK; set DOTNET_EXE if dotnet is not on PATH
npm run fetch:assets     # downloads the 6 included Hunspell packs
npm run typecheck
npm run build

# website (from the repository root)
cd ..
npm install
npm run typecheck
npm run build
```

Running the desktop app needs Windows 10/11 (the macOS live helper runs on macOS 13+). Building the NSIS installer on Linux or macOS also needs Wine. Run the app with `npm run build && npm start` from `desktop/`.

## Tests and checks

- `cd desktop && npm run typecheck && npm run build` must pass.
- `npm run typecheck && npm run build` at the root must pass for website changes. The site is a static React + Vite build (`dist/`, base path `/pencraft/`) for GitHub Pages; there is no backend or worker.
- Preview the production build locally with `npm run preview` and open `http://localhost:4173/pencraft/`.
- The engine smoke test in `desktop/scripts/smoke.ts` runs the offline checker, language detection and the LLM client. See the README for the esbuild command and the optional local mock server.
- Most live UI Automation behavior needs a real Windows machine. Say clearly in your pull request what you tested and what you could not test.

## Code map

- `desktop/electron/main.ts`: windows, tray, IPC, live overlays and app wiring.
- `desktop/electron/live-session.ts`: debounce, paragraph cache, AI pass, filters and accepted fixes.
- `desktop/electron/uia.ts` and `desktop/sidecar/PencraftUia/`: the native UI Automation sidecar.
- `desktop/electron/extension-bridge.ts`: local HTTP and WebSocket bridge for the browser extension.
- `desktop/electron/updater.ts`: built-in updater (GitHub Releases, SHA-256 check, installer handoff).
- `desktop/electron/engine/`: Harper, Hunspell, rules, Light AI, AI detection, LLM client and storage.
- `desktop/src/renderer/`: light dashboard, tour, overlay, underline, pill and fix card windows.
- `desktop/scripts/pack-extension.mjs`: packs `extension/` into `release/Pencraft-Extension.zip`.
- `extension/`: Manifest V3 browser extension.
- `src/` and `public/`: static website (React + Vite) and demo videos.

## Style

- TypeScript, no `any` unless there is a good reason.
- Keep user-facing text short, clear and free of hype. Use plain words.
- Match the existing light palette and spacing tokens in `desktop/src/renderer/base.css`.
- Do not add telemetry, accounts or cloud calls. Built-in checks stay offline.

## Security

Report vulnerabilities privately as described in `SECURITY.md`. Do not open a public issue for a security problem.
