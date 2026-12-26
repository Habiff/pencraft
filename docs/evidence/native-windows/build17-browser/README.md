# Build17 browser extension regression

- Source commit tested: `13d1c046a3e70372b475b3ade8a73eaded56b382` (branch `candidate/2.2.0`).
- Command: `PENCRAFT_PLAYWRIGHT=/tmp/pw LD_LIBRARY_PATH=/tmp/chromium-root/usr/lib/x86_64-linux-gnu:/tmp/chromium-root/lib/x86_64-linux-gnu FONTCONFIG_FILE=/tmp/fonts/fonts.conf PENCRAFT_TEST_LIBS_READY=1 node tests/browser/run.mjs`
- Result: **76/76 checks passed, 0 failed**, exit 0. Fresh run (2026-12-26).
- Raw log: `browser-build17.log`, sha256 `6fa21f2e47f75df75e7ae79ef0ac581efef2a37a306f5724f10d02e1f14c511b`.
- Result JSON copy: `browser-results.json`, sha256 `235513be4d924a25a276603218590f65845c9c96f3e1cb973e5cd490290a851d`.
- Screenshots preserved: `assist-panel.png`, `fix-card.png`, `popup.png`.
- The runner's tracked outputs under `tests/browser/results/` and `docs/evidence/browser/` were restored after copying here, so this folder is the only change from this test.
