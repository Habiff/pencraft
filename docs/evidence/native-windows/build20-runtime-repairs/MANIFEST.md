# Build20 evidence manifest

Date: 2026-12-26 UTC. This manifest seals the exact source commits, installer
checksum and evidence files for independent review.

## Commits

- Base candidate (frozen, unchanged): `265ba6096930fdc4ea8f5e2da6a197a0b9684c91`
  on `candidate/2.2.0`.
- Build20 source + evidence commit: `5e751e3d2032e2d9d45cbfaa8d90103d6966c805`
  (tree `a9a94fc3ba9014420a803e9904486dc642b38776`, parent
  `265ba6096930fdc4ea8f5e2da6a197a0b9684c91`; 83 files: 3 source files and
  this directory).
- Docs seal commit: `86345b4c91e27eeff096716c1c3b97bb6fb75a96`.
- Security redaction commit: `88e7d053cf27c20e24b3a083be1284ad5b7420c4`.
  Replaces the hard-coded test VM WinRM password in
  `docs/evidence/native-windows/fixed-build17/scripts/wr.py` (added in commit
  `13d1c04`, present on `origin/candidate/2.2.0`) with the
  `PENCRAFT_VM_WINRM_PASSWORD` environment variable (user and URL are optional
  overrides). The old value remains in git history: it is reported privately as
  exposed and must be rotated or purged from history if that matters.
- Evidence update commit: `45ef7c2e8c4db0af114497454c1705cd1a622888`
  (README/MANIFEST corrections, existing-draft keyboard log and script,
  updated site inventory, regenerated `SHA256SUMS`). The follow-up docs-only
  seal commit (child of that commit) changes only the commit-hash text in
  `README.md` and `MANIFEST.md`.
- Site `main` commit (local, not pushed):
  `de9198c0cf89dc80d7715acccde15cd520d203e8` — removes the missing macOS
  download links and buttons, sets the release label to 2.1.3.
- Site `gh-pages` commit (local, not pushed/deployed):
  `973dd7692e7188e886fa4b91db2f49622d928086` — syncs the rebuilt `dist/`.
- Earlier site candidate branch `private/site-buyer-path`: commit
  `b125a640aa74e4b031d5d25e1628a710a9d28b63` (verified only).
- Nothing was pushed to any remote.

## Exact artifacts

| Artifact | SHA-256 | Bytes |
| --- | --- | --- |
| build20 installer `preserved-installers/Pencraft-Setup-build20.exe` | `78e8af99f21a8835949c055b4f1c6b7eef27970d27fb372146dcab9d477ad94c` | 216,651,266 |
| build20 installed sidecar `resources/pencraft-uia.exe` | `691187a64dad383d5228d8667e45e601a9c9935f0a9f6a5fb2b07bf617a98704` | 65,903,050 |
| build20 installed `resources/app.asar` (unchanged from r4) | `E395318954268C28CC59791B28FA7F86ECA342A58033A462BCA6C3227F3E810D` | 2,532,248 |
| build19r4 installer (preserved, replaced on the VM) | `d55c0ad7cc81ce853f148b0f3d483de5be19c56417afe076c22f6b2ff1422645` | 216,648,779 |
| build19r4 sidecar | `4eaf3db4511d92cc12dff5f0bcff24dda2b8366aef95c25497e3f21f9fcfbd15` | 65,902,110 |

## Source files (build20 change)

| File | SHA-256 |
| --- | --- |
| `desktop/sidecar/PencraftUia/Program.cs` (1.4.5) | `9c0de8f3555d9683f9a2d2c8ac9b3b629280ce4d728166292fb766178fd4875e` |
| `tests/native/check-live-native.ts` | `a26ed91999e5d8322d50faaa51271878d3b4c49cf1c0a7297a702aaa435726ec` |
| `tests/native/README.md` | `596e7ca5fa73f519b3344464568fdbf98ed0a8910446ed4e42b4134354a538f9` |

## Site files (root worktree main `de9198c`, gh-pages `973dd76`, local only)

| File | SHA-256 |
| --- | --- |
| `src/content.ts` (main) | `2fda974df01a21a167190f1c1a80b1c781e4360d889e7445e31b042cb7b68afd` |
| `README.md` (main) | `5a70a4bf8c92dbd804882a3dad9175f9358a9b513458b8808ef9a0226d2f64a4` |
| `dist/index.html` = gh-pages `index.html` | `774f3e9cf9b0581867a317dc2e836b26cdc386058142951ccbd046a5cdfd79a1` |
| `dist/assets/index-Dp65Y4H7.js` = gh-pages asset | `1d27c1e6437c9ec93ad7b6b552c4a74cb626bdbb125d02da7ba7010355d8b517` |
| `dist/assets/index-CNOLCZzS.css` = gh-pages asset | `946188542e49d948cd66c6c18056b0793b14271bac63a5986e5fe22eed3ff8d1` |

`diff -rq --exclude=.git /tmp/gh-pages-site dist` reported no differences
(both 32 files). Earlier candidate hashes (`private-site-candidate` at
`b125a64`) are kept in `site-inventory-private-candidate-b125a64.log`.

## Evidence integrity

- `SHA256SUMS` (80 files) SHA-256:
  `c57b84cb3fabff9496011f0dcfc16c9c6855b1aaa7a0e1e91bde0fd172a702ae`.
  Verify from this directory with `sha256sum -c SHA256SUMS`.
- `README.md` at the evidence-update commit `45ef7c2` SHA-256:
  `3be6a7b2dc1b468b5f55f9cbf669476c93c55cfc129ca561e2c6d4e6d5da41a7`
  (the docs-only seal commit edits only the commit-hash text).
- `SHA256SUMS` covers every file in this directory except `README.md`,
  `SHA256SUMS` and `MANIFEST.md`. `README.md` and `MANIFEST.md` are sealed by
  the git commits listed above.
- Key evidence logs:
  - regression: `regression-old-source.log` (34 passed, 4 failed),
    `regression-new-source.log` (38 passed, 0 failed)
  - full suite: `full-suite.log` (18/18 suites, exit 0), `typecheck.log`
  - VM: `b20-reinstall.log`, `nohwnd-ambiguous-b20.log`,
    `worker-gate-b20.log`, `keyboard-b20.log` (plus attempts 1 and 2),
    `keyboard-draft-b20.log` (existing draft: Editor A pass, Editor B
    control-native undo grouping fail), `late-close-b20.log`, `edge8-b20.log`,
    `hardening-b20.log`, `mixed112-b20.log`, `cold-b20-start.log`,
    `cold-b20-check.log`, `warm-b20-check.log`, `notepad-125-b20.log` (plus
    attempt 1), `dpi-set1-b20.log`, `dpi-set0-b20.log`, `final-state-b20.log`
  - site: `site-inventory.log` (PASS on local main `de9198c` + gh-pages
    `973dd76`; not pushed/deployed),
    `site-inventory-private-candidate-b125a64.log` (earlier candidate check)
- Public-evidence scan: all logs in this directory contain synthetic fixture
  data only. One real exposure exists outside this directory and is reported
  privately (value not printed): `docs/evidence/native-windows/fixed-build17/scripts/wr.py`
  (added in `13d1c04`, present on `origin/candidate/2.2.0`) stored the test VM
  WinRM password. Commit `88e7d05` redacts it; the value remains in git
  history. No other tracked file in `pencraft-private` or the root site
  repository contained that value.
