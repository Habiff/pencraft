# Build21 evidence manifest

Date: 2026-12-27 UTC. This manifest seals the exact source commits, installer
checksum, source hashes and evidence files for independent review.

## Commits

- Base candidate (frozen, unchanged): `5bfbf4114b2683da35c069c8edc75d291938888b`
  on `candidate/2.2.0` (HEAD before this work; includes build20 source
  `5e751e3d2032e2d9d45cbfaa8d90103d6966c805`, docs/evidence follow-ups,
  password-redaction commit `88e7d053cf27c20e24b3a083be1284ad5b7420c4`, and
  build20 docs seal `5bfbf4114b2683da35c069c8edc75d291938888b`).
- Build21 source + evidence commit: `045e5aad80113dbe8e5d0b90120589ba623f777c`
  (tree `4a21257d4e8fc877a5662240f79d34aa2ea0dda9`, parent `5bfbf4114b2683da35c069c8edc75d291938888b`;
  `136` files: build21 source/tests/fixtures, browser evidence
  updates, held-out snapshots, build21 native evidence directory, and site
  evidence directory `docs/evidence/site/build21/`).
- Docs seal commit: child of the build21 source + evidence commit; changes only
  the commit-hash text in `README.md` and `MANIFEST.md` (it is the final commit
  on `candidate/2.2.0` and is recorded by the git log).
- Preserved build20 security redaction: `88e7d053cf27c20e24b3a083be1284ad5b7420c4`
  (replaces the hard-coded test VM WinRM password in
  `docs/evidence/native-windows/fixed-build17/scripts/wr.py` with the
  `PENCRAFT_VM_WINRM_PASSWORD` environment variable; old value remains in
  earlier git history only and is not reused by the rotated VM).
- Build20 installer preserved and frozen:
  `78e8af99f21a8835949c055b4f1c6b7eef27970d27fb372146dcab9d477ad94c`;
  build16 through build20 installers under `preserved-installers/` were not
  modified.
- Site branches (local only, not changed in this run, not pushed/deployed):
  `main` `de9198c0cf89dc80d7715acccde15cd520d203e8`, `gh-pages`
  `973dd7692e7188e886fa4b91db2f49622d928086`; private candidate branch
  `b125a640aa74e4b031d5d25e1628a710a9d28b63` remains unmerged.
- Nothing was pushed, merged, released or deployed. The site's stale JSON-LD
  `softwareVersion` 2.0.0 (S9) remains an open site failure; it was not edited.

## Exact artifacts

| Artifact | SHA-256 | Bytes |
| --- | --- | --- |
| build21 installer `preserved-installers/Pencraft-Setup-build21.exe` | `405c33ea0535b5a025642a2631d3be3a3245921168c7a94ffeca2d6308e86d2d` | 216,654,994 |
| build21 installed sidecar `resources/pencraft-uia.exe` (1.4.6) | `b386511d321781676f7564e546d38d56cd7981fe8353da4a112e36949aedf184` | 65,903,161 |
| build21 installed `resources/app.asar` | `5224ab6d0f7ccdbc533eff7094d0424ecf7ab131a504e739ed08f870edefc5b` | 2,537,998 |
| build21 `content.js` (embedded in asar) | `57270551e55787f721b5d8382045ed66634b6a2b92bbbc4c86c76fa0554a6dfb` | 102,482 |
| build20 installer (preserved, unchanged) | `78e8af99f21a8835949c055b4f1c6b7eef27970d27fb372146dcab9d477ad94c` | 216,651,266 |

## Source files changed for build21

| File | SHA-256 |
| --- | --- |
| `desktop/shared/badge-placement.js` | `2b26611d9f4248ce92792844c1605aa556c2fe9bee9729644c71f2cd88ba2f19` |
| `desktop/shared/badge-placement.d.ts` | `89565e05c0efd87907d31aaa3c3485e8ea9ded5aa7a8e2232c1de738ab1dfe31` |
| `desktop/shared/badge-placement.test.mjs` | `bdce9b553de7b2bec54f33c16e6aa38a90874b894d726844b503d151866d2046` |
| `desktop/electron/main.ts` | `0ceb421132947546fd7ccee0c5cf311fa49e9a0499f3d456358873be56773962` |
| `desktop/electron/live-session.ts` | `33dc65cb34450e3e2cb3a05fc5a0d95ce35d2e3610c28f32e91a338c17a769fe` |
| `desktop/shared/types.ts` | `952e6f3dcb1421c2836c3739c96bc257b0f052a8edfc1c13f179a3b940d404f0` |
| `desktop/src/renderer/pill.tsx` | `fe0214a9d588c9fb62121034c872cfd7fdf707882e3bccb8b92f3252011eef60` |
| `desktop/src/renderer/live.css` | `143ae23e0a593803d9bfe325f61a37ac160ea74e8cf818ba68b77cff496c496a` |
| `desktop/sidecar/PencraftUia/Program.cs` (1.4.6) | `df27b396fed02c3f9591cdd7dd1ec5ff6bd980d6320cc07e461ce0607d4ebe5b` |
| `extension/content.js` | `57270551e55787f721b5d8382045ed66634b6a2b92bbbc4c86c76fa0554a6dfb` |
| `tests/native/check-live-native.ts` (42 tests) | `e651e1b03675a7ac9d719301a402287bffdbd3dbcbe9a1c24cc3a01d84209d42` |
| `tests/browser/run.mjs` (88 checks) | `d234ec0d9acb15541a20df9e3f280d4c6da79d999eb264eaa8660a18f194af91` |
| `tests/browser/fixtures/chatgpt.html` | `f8e1061289dd0175c88e778b3318aaef9d99ad0a5287a8dadc3e7386acc9a7f3` |
| `tests/browser/fixtures/nospace.html` | `5e9c4c8ec562025fe1661fe3484a107bfb3d16cd2cca1021206ee8452f581327` |
| `tests/browser/fixtures/iframe-host.html` | `aacb9aeeb5d21eac546018d637b214e5f2cccbef7d9982373f3ef2a12ef4051e` |

Docs/test metadata also updated: `tests/native/README.md`,
`tests/browser/README.md`, `tests/browser/results/latest.json`,
`tests/heldout/results/*.json`, `docs/evidence/heldout-corpus.md`,
`docs/evidence/browser/*.png`. These do not change the installer.

## Evidence integrity

- `SHA256SUMS` (`100` files) SHA-256:
  `7b0f2849a2b7a00113f3e4cea04161eff39218ca7ea280eedc9f79ca57ee5232`. Verify from this directory with
  `sha256sum -c SHA256SUMS`.
- Site evidence `docs/evidence/site/build21/` has its own `SHA256SUMS`
  (6 files) and records the 15/16 Chromium result (S9 fails).
- Evidence addendum commit (child of the docs seal commit): replaces the
  zero-byte `typecheck.log` with a non-empty transcript (`COMMAND`/`UTC`/`EXIT=0`),
  regenerates this `SHA256SUMS` hash, and updates this manifest/README text.
- `SHA256SUMS` covers every file in this directory except `README.md`,
  `SHA256SUMS` and `MANIFEST.md`. `README.md` and `MANIFEST.md` are sealed by
  the git commits above; the docs-only seal commit replaces only the
  commit-hash text in those two files.
- Key evidence logs:
  - local: `full-suite.log` (18/18 suites, exit 0), `typecheck.log`,
    `shared-tests.log`, `browser-run.log` (88/88), `build21-installer-build.log`
  - VM: `reinstall-b21.log`; `chrome-setup-b21.log`, `chrome-ui-b21.log`
    (14/14), `vm-chrome-results.json` (8/8); `nohwnd-ambiguous-b21.log`
    (2/2) plus `nohwnd-ambiguous-b21-attempt1.log` (N2 timeout fail);
    `worker-gate-b21.log` (2/2); `keyboard-b21.log` (3 pass, 1 expected
    NOT_SUPPORTED), `keyboard-undo-b21.log` (6/6); `late-b21.log` (24/24);
    `edge8-b21.log` (8/8); `hardening-b21.log` (6/6) plus
    `hardening-b21-attempt1.log` (5/6 B1 timeout) and
    `hardening-b21-attempt2.log` (1/6 invalid fixture geometry);
    `mixed112-b21.log` (112/112), `matrix-run-trace*.log`;
    `notepad-125-b21.log` (3 pass, 1 expected NOT_SUPPORTED),
    `dpi-set1.log`, `dpi-set0.log`; `cold-b21-start.log`,
    `cold-b21-check.log` (3/3), `warm-b21-check.log` (3/3),
    `cold-b21-trace*.log`, `warm-b21-trace*.log`; `final-state-b21.log`
  - secrets: `pw-rotation-evidence.txt` (redacted, no password values);
    scan of all build21/site evidence found no old or new VM password.
- The final successful matrix has **0 app failures**; the only product failure
  is site S9 (JSON-LD `softwareVersion` 2.0.0), plus the two preserved
  transient first-attempt WPF UIA timeouts, one invalid harness-orientation
  retest, and expected `NOT_SUPPORTED` direct-Enter rows and unverified paths
  listed in `README.md`.
