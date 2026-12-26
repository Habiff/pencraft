# Build20 evidence manifest

Date: 2026-12-26 UTC. This manifest seals the exact source commits, installer
checksum and evidence files for independent review.

## Commits

- Base candidate (frozen, unchanged): `265ba6096930fdc4ea8f5e2da6a197a0b9684c91`
  on `candidate/2.2.0`.
- Build20 source + evidence commit: `5e751e3d2032e2d9d45cbfaa8d90103d6966c805`
  (tree `a9a94fc3ba9014420a803e9904486dc642b38776`, parent
  `265ba6096930fdc4ea8f5e2da6a197a0b9684c91`; 83 files: 3 source files and
  this directory). The follow-up docs-only seal commit records this hash in
  `README.md` and this manifest. Nothing was pushed.
- Site candidate branch `private/site-buyer-path`: commit
  `b125a640aa74e4b031d5d25e1628a710a9d28b63` (no tracked change needed; site
  build and inventory verified).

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

## Site candidate files (private-site-candidate, b125a64, verified only)

| File | SHA-256 |
| --- | --- |
| `src/content.ts` | `aabc64fe391616ba560a87c433ca5049a2abe295ea7ecededda3c7eff285207c` |
| `README.md` | `1558c3efe3065e473e5fdee59cd07a794aa7ae9012a6ac56011d45bb1e3e5e7a` |
| `dist/index.html` | `126d1fdbf2189ec777768394d7ac0a20d364a8ed82a849a2b42a11a12f0d2600` |
| `dist/assets/index-BYg1tyHm.css` | `40312836daeacd0fd52e9652323ef0b23c0b83f692dd6348891c50371eaf2fd6` |
| `dist/assets/index-Ckamfhod.js` | `e2d53975955ac1e414e1c2b298ec45c35dc5cab4b290cbabbe1b036827a9b437` |

## Evidence integrity

- `SHA256SUMS` (77 files) SHA-256:
  `1b4315a7d22c7b366c182588d5ef835e5c363cd72dfaa53823632cdc086fbda6`.
  Verify from this directory with `sha256sum -c SHA256SUMS`.
- `README.md` (first version, before commit recording) SHA-256:
  `1d7c73875dea0b6317ae92b81c21983f842be1b2cc103d5502001a24e657197f`.
- `SHA256SUMS` covers every file in this directory except `README.md`,
  `SHA256SUMS` and `MANIFEST.md`. `README.md` and `MANIFEST.md` are sealed by
  the git commits below.
- Key evidence logs:
  - regression: `regression-old-source.log` (34 passed, 4 failed),
    `regression-new-source.log` (38 passed, 0 failed)
  - full suite: `full-suite.log` (18/18 suites, exit 0), `typecheck.log`
  - VM: `b20-reinstall.log`, `nohwnd-ambiguous-b20.log`,
    `worker-gate-b20.log`, `keyboard-b20.log` (plus attempts 1 and 2),
    `late-close-b20.log`, `edge8-b20.log`, `hardening-b20.log`,
    `mixed112-b20.log`, `cold-b20-start.log`, `cold-b20-check.log`,
    `warm-b20-check.log`, `notepad-125-b20.log` (plus attempt 1),
    `dpi-set1-b20.log`, `dpi-set0-b20.log`, `final-state-b20.log`
  - site: `site-inventory.log` (PASS)
- Public-evidence scan: all logs contain synthetic fixture data only. No
  credentials, tokens, email addresses or private keys were found in this
  directory or elsewhere in `docs/evidence`. No sensitive exposure was found
  to report privately.
