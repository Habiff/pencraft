# Private site candidate — P0 public buyer path (2026-12-25)

Status: **PUSHED BRANCH, NOT DEPLOYED.** Branch `private/site-buyer-path` in
worktree `/workspace/chats/8842a9275d2b1914c4804c83/private-site-candidate`
(base `0e4687980f90b222df7b7481d9e491d5342093a1`). It was pushed to
`origin/private/site-buyer-path` on 2026-12-26 after verification; no merge,
release, deploy or spend. The public site remains the live `gh-pages` build.

## Verified public facts (not the private candidate)

- Public live site source: `origin/review/pencraft-2.1` =
  `0e4687980f90b222df7b7481d9e491d5342093a1` ("Site: GTM-WPLSMQC2 analytics +
  download/cloud/PH/video dataLayer events").
- `origin/gh-pages` = `1dc69c3dba29b5d745062f1fa9fde74fc41ae410` (live page
  `public-github-verification/live-gh-pages.html`, sha256
  `36dfada9a70c84ea6366a5290f47ad3878012a0f1c6af833c03863cb81f62638`; it
  contains `GTM-WPLSMQC2`).
- `origin/main` = `07a5818c21119ba33d89d75b5090a0e8162589ad` is stale: local
  package/desktop/extension were 2.1.1. Do not use main as the site source.
- Tag `v2.1.3` = `7902362d5912c2fe61040a5a895666877b7adaba`; release API
  `tag_name=v2.1.3`, target `7902362...`, published 2026-12-24T20:44:09Z.
  Desktop and extension manifests are 2.1.3.
- Latest release assets only: Windows installer + checksum, Chromium extension
  zip + checksum, Firefox extension zip + checksum. **No macOS assets.**
  - `Pencraft-Setup.exe` size 216,590,550,
    digest `sha256:fc777dbd4fb987132327fbb84a29c1c151a75d44e0ee91fb8ee86d3f19a2d0ab`.
  - `Pencraft-Setup.exe.sha256` response content
    `fc777dbd4fb987132327fbb84a29c1c151a75d44e0ee91fb8ee86d3f19a2d0ab  Pencraft-Setup.exe`
    (file sha256 `967eaef8cd369a2bf0fee5279f9fdc7fd1f2bb1ec08e263be6cdb7546863783c`).
  - `Pencraft-Extension.zip` size 37,744,
    digest `sha256:0e5a456b73b9d49d01efd67a0f1b050de720a207509fd9301f71046b2611414b`;
    manifest `Pencraft — writing assistant` version `2.1.3`, MV3
    (extracted manifest sha256 `cad791f5ee618790eadf11da8bb49905518d6a29f20a908b20270285801416ae`).
  - `Pencraft-Extension-Firefox.zip` size 37,796,
    digest `sha256:533a4bc3c7b2132b3c8261b65c66b480c314fb5fceb1c86b69e74ca684490b0e`;
    manifest version `2.1.3`, MV3
    (extracted manifest sha256 `60090da6eb316f9817b158cc622f7a92b7feea10b000c0511332ef9cdf8176f0`).
  - `releases/latest/download/Pencraft-mac-arm64.zip` and
    `releases/latest/download/Pencraft-mac-x64.zip` return HTTP 404. Older
    v2.1.0 Mac zips are stale and were not used.
- API/tag/checksum/live evidence is preserved in
  `public-github-verification/`.

## What changed in the private site candidate

- **Mac buyer path:** removed all Mac ZIP download links and claims; every
  `Download for Windows` and extension link is pinned to the exact `v2.1.3`
  assets; Hero, Install, Final CTA, Footer, README, Use Cases, Uninstall and
  metadata clearly state macOS is unavailable in v2.1.3 because no tested
  macOS artifacts exist. Brand (Pencraft logo/colors/type/layout) is preserved.
- **Demo dispositions:** `LiveFixDemo` now tracks `pending | accepted |
  dismissed | dictionary` separately. `Dismiss` and `Add to dictionary` no
  longer remove/accept a suggestion: they stay in the reviewed count and the
  sentence is unchanged. Summary counts accepted, dismissed and added to
  dictionary separately. Only all-accepted shows `2 of 2 fixes accepted`,
  `clean` and `All clear`; any dismissed/dictionary item shows `Reviewed` and
  `Review complete.` with an explicit "not accepted; text was not changed"
  note. Reset clears all disposition state.
- **Privacy/Cloud/BYOK/telemetry/licensing copy:** distinguishes the MIT local
  core (outside `ee/`), optional BYOK hosted AI (text sent only to the chosen
  provider), optional Pencraft Cloud account + credits (GitHub sign-in, Stripe
  Checkout, account identifier, upstream provider, sessionStorage), website
  Google Tag Manager `GTM-WPLSMQC2` + Google Analytics events, and commercial
  Pencraft Teams in `ee/`. Removed unqualified `No telemetry`, `No account
  needed`, `Planned`, and "only Cloud sends text" contradictions from site,
  privacy page, README, LICENSING and metadata.
- Regression suite: `tests/site/run.mjs` (Playwright Chromium against
  `vite preview`, port 4187) asserts the above and checks all public download
  links/release page with HEAD requests. `package.json` exposes `test:site`.

## Failing-before (base `0e46879`, unmodified live source)

Command: `node tests/site/run.mjs` with Playwright Chromium on the base
worktree. Result: **passed=17 failed=40**, exit 1.

- `failing-before.log` sha256
  `6e09b5884db9f5d74571438b5def5616c21e6f05d73183cdc5cb41c4318675fc`
- `failing-before.json` sha256
  `d8d2010c503a38cbd8323d4729218d6ea17c6b2dd0ea5866fdbabfbfd47bf68d`

Representative base failures: Mac arm64/x64 download URLs HTTP 404; demo
reported clean/count after Dismiss/Add dictionary; privacy/Cloud copy
contradicted BYOK/Cloud/telemetry; JSON-LD said 2.1.0; README linked 404 Mac
zips.

## Passing-after (exact private candidate build, release-gate follow-up)

Parent accepted commit: `2e90f5f8799c288816d4c624f18aa616c91079e2`
("Close audit copy and test-hygiene findings on private site candidate"). The
release-gate follow-up in this tree is a separate commit on
`private/site-buyer-path`; it does not modify the accepted native installer.

- **Licensing details link:** `src/content.ts` now points the buyer
  `Licensing details` link at the hosted `/pencraft/licensing/` page;
  `src/sections/Footer.tsx` opens external links in a new tab and keeps the
  local licensing link in-page; `public/sitemap.xml` lists the licensing URL.
- **Hosted licensing page:** `public/licensing/index.html` sha256
  `9968683bec445dc16ebe12be88297d2b8956bddda2b182cf31bd960ab85a5f60`
  mirrors the accurate license terms (MIT core outside `ee/`, optional BYOK,
  optional paid Cloud credits, commercial Teams, no `Planned`, no public
  candidate `2.2.0` claim).
- **Test evidence paths/logging:** `tests/site/run.mjs` final sha256
  `5f2023d6b0f706dfa5a55395771a94dee9a8202c1cd083d322da973a4c263935`
  writes default runs to `/tmp/pencraft-site-results/` (`latest.json` +
  `latest.log`, screenshots) so tracked evidence stays untouched;
  `PENCRAFT_SAVE_EVIDENCE=1` refreshes `passing-after.json`,
  `passing-after.log` and screenshots in this folder. It adds 17 checks for
  the hosted licensing link/page; existing assertions are unchanged. The
  unused `tests/site/results/` ignore entry was removed from `.gitignore`.
- `npm run typecheck` (site): exit 0.
- `npm run build`: exit 0. Built outputs:
  - `dist/index.html` sha256
    `126d1fdbf2189ec777768394d7ac0a20d364a8ed82a849a2b42a11a12f0d2600`
  - `dist/assets/index-Ckamfhod.js` sha256
    `e2d53975955ac1e414e1c2b298ec45c35dc5cab4b290cbabbe1b036827a9b437`
  - `dist/assets/index-BYg1tyHm.css` sha256
    `40312836daeacd0fd52e9652323ef0b23c0b83f692dd6348891c50371eaf2fd6`
- **Fresh default-mode browser suite:** `passed=74 failed=0`, exit 0,
  ranAt `2026-12-26T03:49:03.668Z`; archived as `default-mode.json` sha256
  `ed75d21acc04f6f9592a0be4b122d1855ff63bdb50d618fba291f1a55adffb48`
  and `default-mode.log` sha256
  `fdcfc4594b7d177a97b29cc785991431cc572ee9c36f60dfbafb67a5340b64ae`.
- **Fresh evidence-mode browser suite:** `passed=74 failed=0`, exit 0,
  ranAt `2026-12-26T04:08:10.405Z`; `passing-after.json` sha256
  `b5d160295b4c881c895ecb81fc1797763743bc9d231c762e0c6b7742210497a9`
  and `passing-after.log` sha256
  `6ceb4d1b313bbed1a13e3a746a401011a4f118f4735e99d4ae72aca60bdc4c97`.
- The 17 added browser checks verify the two buyer licensing links resolve to
  the hosted `/pencraft/licensing/` page, the page states MIT core outside
  `ee/`, optional BYOK, optional paid Cloud credits and commercial Teams,
  does not describe Cloud/Teams as `Planned`, makes no public candidate
  `2.2.0` claim, and keeps JSON-LD `softwareVersion` at `2.1.3`.
- The failing-before suite revision had sha256
  `2367f55608d25741de016d93d51323c3829c664116b028ea9b7901a68f9fe5d1`;
  output-path handling and the licensing checks are the only test changes.
  The prior 57-check passing results quoted below remain history.
- Actual browser proof (Playwright Chromium, screenshots in this folder):
  - `01-demo-dismissed-not-clean.png`: both suggestions dismissed; text still
    `Teh quick brown fox jump over the lazy dog.`; pill `Reviewed`; summary
    `0 accepted · 2 dismissed · 0 added to dictionary. 2 suggestions were not
    accepted; the text was not changed for them.`; no clean claim.
  - `02-demo-dictionary-not-clean.png`: `Teh` added to dictionary, `jump`
    accepted; text `Teh quick brown fox jumps over the lazy dog.`; `Reviewed`;
    `1 accepted · 0 dismissed · 1 added to dictionary`; no clean claim.
  - `03-demo-all-accepted-clean.png`: both accepted; text
    `The quick brown fox jumps over the lazy dog.`; `All clear`;
    `2 of 2 fixes accepted. The sentence is clean.`
  - `04-privacy-copy.png`: Privacy section shows local core, BYOK hosted AI,
    Cloud account + credits, website Google Analytics/Google Tag Manager and
    MIT core vs commercial Teams.
  - `05-install-mac-unavailable.png`: Install section has only the Windows
    v2.1.3 download; `MACOS 13+ · UNAVAILABLE IN V2.1.3` explains no macOS ZIP
    assets and links all releases.
  - `06-privacy-policy.png`: `/privacy/` policy with effective December 25,
    2026 covers local core, extension, BYOK, Cloud account/credits, GitHub,
    Stripe, account identifier, upstream provider, GTM/Google Analytics events,
    MIT core and commercial Teams.
  - `07-licensing-page.png` sha256
    `7371362fc5802aca770f59c2d9d9e4e314d99a1df97ab3a274b062addd1f5fa3`:
    hosted `/pencraft/licensing/` page rendered by the browser suite in the
    fresh 74-check evidence run.
  - Browser assertions also verified every download link and the releases page
    returned HTTP 200, no Mac ZIP/Apple Silicon/Intel Mac anchors exist, all
    `/download/` links are pinned to v2.1.3, JSON-LD reports `2.1.3`, GTM
    `GTM-WPLSMQC2` + `dataLayer` events are present, and no page script errors
    occurred.

## Independent audit follow-up (same day, private branch only)

A single read-only independent audit reviewed the exact site candidate and the
final native installer. It reported PASS on core buyer-path behavior, demo,
privacy/Cloud/BYOK copy, release pinning, 57/0 rerun, and native artifact
identity/evidence. Its copy-consistency gaps were fixed in the accepted
follow-up commit `2e90f5f`:

- `src/sections/Features.tsx`: the macOS in-field indicator bullet is now
  qualified as source-only with no tested v2.1.3 macOS build.
- `README.md`: macOS uninstall steps are marked source-build-only/untested;
  the macOS build section is marked source-only; removed the claim that
  published zips are ad-hoc signed because v2.1.3 publishes no Mac ZIPs.
- `package.json`: site package version aligned to `2.1.3`.
- `src/lib/analytics.ts`: removed dead `mac-arm64`/`mac-x64` tracking branches.
- `tests/site/run.mjs`: default runs write results/screenshots to
  `/tmp/pencraft-site-results/`; `PENCRAFT_SAVE_EVIDENCE=1` writes this
  evidence folder. Removed the duplicate tracked
  `tests/site/results/latest.json`.
- Re-ran `npm run typecheck` (exit 0), `npm run build` (exit 0), default
  browser suite (57/0) and evidence-mode browser suite (57/0).

## Preserved native installer evidence (separate from the site candidate)

Native candidate branch `candidate/2.2.0` (kept local during verification;
pushed to `origin` on 2026-12-26); full
reports in `pencraft-private/docs/evidence/native-windows/fixed-build17/`,
`build17-stress/`, `build18-focus-fix/` and `build19-focus-workers/`.

- build16 preserved installer
  `preserved-installers/Pencraft-Setup-build16.exe` sha256
  `6b3700cc7279ea5523a8a502a09e24fa91fc9738e0b3fb94deeac83c88002851`
  (216,645,606 bytes).
- build17 final installer
  `preserved-installers/Pencraft-Setup-build17.exe` sha256
  `eeba2280821b04b55f10cddd54b0e2a95fd7f31d67fa9e0b6d3ea5ec8cc24a00`
  (216,645,581 bytes).
- build17 installed `app.asar` sha256
  `e395318954268c28cc59791b28fa7f86eca342a58033a462bca6c3227f3e810d`;
  installed sidecar `pencraft-uia.exe` sha256
  `9f07c64f6699d42b33209e82c6185ad3edd9221946a907a28a04811fde553051`.
- Build17 stress reran the native suites: specials 6/6, mixed 112/112, UIA
  28/28, edge 8/8, restart 2/2, reinstall PASS, warmed post-reboot 3/3,
  Notepad 125% 3/3, keyboard typing/undo 2/2, DPI 125% tested. It also exposed
  a real cold-start UIA focus timeout (restore 7,985 ms against the app's
  6,000 ms deadline on the first UIA card action).
- Build18 fix commit `12589b6986323f0d29b8c0edd8a8f6e7934b384d` bounds field
  focus restore to 4.2 s with retries and fail-closed target/edit guards
  without changing the 6,000 ms app timeout. Rebuilt installer preserved at
  `preserved-installers/Pencraft-Setup-build18.exe`, sha256
  `759fa671ad9795776f1e8a397d984b6bc20dd8325ea0b53c772b08763eef3946`
  (216,648,699 bytes) and remains unchanged by the build19 rebuilds; installed `app.asar` remains
  `e395318954268c28cc59791b28fa7f86eca342a58033a462bca6c3227f3e810d`;
  installed sidecar `0268be8d43927b78bfc0a4d45d353a7627d24a1fddd5dc986eb71e47cb334529`
  (65,899,577 bytes).
- Build18 exact-installer checks: build17 uninstall and build18 install exit 0
  with matching hashes (reinstall attempt 2 PASS including its post-install
  action with an 8 s first-hover wait; attempt 1's 4.2 s first-hover timeout
  and card-open screenshot are preserved). Clean fresh-boot first-launch trace
  (boot 08:30:08, no earlier Pencraft process, fixture ready) cold check 3/3
  PASS with restore 1,406 ms via foreground; earlier-boot cold check 3/3 with
  3,344 ms restore; warmed checks 3/3 PASS on both boots; runtime edge suite
  8/8 PASS (stale typing, field switch, password, repeated/fast/delayed);
  mixed actions 112/112 PASS, hoverMiss=0. Build16 logs/report untouched. No
  public candidate 2.2.0 claim.
- Build19 focus robustness commits `5e9b0438db8252dee91e11bf8dc0afc8c7c5d69d`
  (bounded single-flight focus workers, bounded `focus_field` dispatch, UIA
  focus proof for no-HWND WPF fields, `replace_span` 5 s write budget,
  responsiveness probe) and `6f8ffecfcbdf3a373a2dd4f17ee42d4128ae6898`
  (foreground activation inside the bounded worker), both on
  `candidate/2.2.0` (pushed to `origin` on 2026-12-26 after verification).
  Build18 source regression: 24 passed, 11 failed;
  final build19 source: 35 passed, 0 failed.
- Build19 preserved installers: iter1 `Pencraft-Setup-build19.exe` sha256
  `bd497eab4c5ff10948b7ea5c89a705ad538de51c325bd9add65abd00dafd943d`
  (216,648,253 bytes), r2 `Pencraft-Setup-build19r2.exe`
  `84562cdb7a966dc4773ca4c2c88823bcadc5358d68ec77ebef886206b29a01e7`
  (216,650,811), r3 `Pencraft-Setup-build19r3.exe`
  `6152003fbb5a6e7663578b5fbee07921aeb1d653d1893321d9dada5ebf2418d4`
  (216,651,098), final r4 `Pencraft-Setup-build19r4.exe`
  `d55c0ad7cc81ce853f148b0f3d483de5be19c56417afe076c22f6b2ff1422645`
  (216,648,779). Final installed `app.asar` remains
  `e395318954268c28cc59791b28fa7f86eca342a58033a462bca6c3227f3e810d`;
  installed sidecar `4eaf3db4511d92cc12dff5f0bcff24dda2b8366aef95c25497e3f21f9fcfbd15`
  (65,902,110 bytes).
- Build19 r3 checks (reinstall r2 -> r3 PASS; exact r3 installed): hardening
  6/6 PASS and edge 8/8 PASS, mixed 108/112 (4 focus-timeout fails under
  concurrent host polling, trace showed a 5,250 ms unbounded foreground
  restore; fixed in `6f8ffecf`). Iteration failures (iter1 hardening 3/5, r2
  4/6, r3 mixed 108/112) are preserved.
- Build19r4 exact-installer checks on the final artifact: r3 -> r4 uninstall and
  install exit 0 with matching hashes, post-install action PASS; hardening 6/6
  PASS (hung target fails closed fast unresponsive to late edits, foreign
  foreground refused, WPF no-HWND field focused via UIA proof); edge8 8/8 PASS;
  mixed 110/112 (both misses were mouse-Accept actions with exact text and undo
  where the card hid just after the harness's 900 ms close window; hoverMiss=0);
  cold first launch after reboot 3/3 PASS (trace restores 26 ms and 1,633 ms);
  warmed 3/3 PASS; Notepad at DPI 125% 3 pass + 1 keyboard-card NOT_SUPPORTED
  (attempt 1 hit `document-not-found` on first slow start), DPI restored to
  100%; final VM state hashes match, AutoAdminLogon restored to 0 and
  DefaultPassword removed. Build17/build18 installers, all prior logs and
  build16 report untouched.

## Remaining genuine gaps

- **macOS:** no v2.1.3 Mac ZIP assets exist; no Mac VM/testing available in
  this session. Site now omits links and marks it unavailable; source build
  steps are unverified on a Mac.
- **Native limitations:** 150% DPI unsupported by the VM display (max 125%);
  multi-monitor unsupported (one monitor/controller); Windows PowerShell ISE
  script pane not run; keyboard activation of suggestion-card buttons is
  unsupported by design (mouse and UIA InvokePattern pass); NuLL commit check
  blocked by GitHub API 422 (no Gitea retry). Build17 stress reran the
  build16 suites listed above; build18 reran the focused cold/warm/mixed,
  runtime edge and exact installer checks. Build19 reran hardening (including a
  live hung-target forced fail-closed and late-edit refusal, foreign-foreground
  refusal and WPF no-HWND UIA focus), edge8, mixed, cold/warm, Notepad DPI 125%
  and exact-installer checks on the final r4 artifact. On build19r4 the
  keyboard typing/undo harness failed 3 runs: synthetic key delivery was late on
  the loaded host, text was exact when awaited, but Ctrl+Z did not clear in 8
  steps (same `undoSteps=8` flake as an earlier build17 log), so there is no
  clean live keyboard typing/undo proof on r4. The worker-abandonment path was
  not triggered at runtime (responsiveness probe short-circuits first) and is
  covered by source tests only; after an abandon the single-flight focus-worker
  slot stays busy until the blocked provider call returns, and later
  `focus_field` calls fail closed within budget while it is stuck. When a
  no-HWND UIA RuntimeId is empty the identity fallback is
  `uia:<fg>:pid:<pid>:<controlType>`, so two same-type no-HWND fields in one
  window could share a key; live coverage is one WPF document field. Build17
  keyboard typing/undo is 2/2 on clean trials.
- **Private site/live gaps:** this site candidate is not committed to public
  branches, not deployed, and `gh-pages` remains the old live build. Live GTM
  network delivery, Cloud GitHub OAuth, Stripe checkout, Cloud credits and
  upstream provider calls were not exercised by a candidate deploy; the site
  uses the existing public GTM container and production URLs.
- The privacy policy is updated for this private candidate only; the live
  GitHub Pages policy remains unchanged until an authorized deploy.
