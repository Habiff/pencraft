# Pencraft candidate-specific packaging and installed acceptance matrix

Status: PREPARED / NOT RUN. No Windows installer, macOS archive, signing,
notarization, VM session or installed acceptance has been produced by this work.

## 1. Candidate identity and immutable baseline

Frozen candidate for this acceptance plan:

- Commit: `814349e77c3af6f5c4cbd368c18860a3058bac74`
- Tree: `39bc673a0766ee031ce9dc21ad8c46080a25feee`
- Parent: `159ec1f67abf0cae2d2269eec812b3482064e925`
- Private branch: `candidate/pencraft-reliability-seal-20261228-0543`
- Desktop/package version: `2.2.0`
- Electron: `45.8.2`; electron-builder: `26.18.0`
- The managed full source result at 06:15 is claimed/reported for this exact
  commit/tree: AWS job `c6e7181c-1427-4071-b634-e261a09d7a3d`, attempt 2,
  lane `i-091595a2dc9322f77`, SSM `0f678c45-f7e3-4212-b59d-ef296ef2d4f1`,
  install/assets/typecheck/full source exit 0, heldout clean 64/64 and
  security 26/26. This is source-level evidence only. It is not native
  installer evidence.
- The full log tail was reported truncated. Preserve exact job receipt and
  associated artifacts; do not infer extra native coverage.
- Original managed base evidence remains distinct: job
  `a4135568-955d-4ebc-8d52-7a650b0f5097` at 85/85 for the earlier privacy
  tree. Do not relabel it as a candidate-specific installer result.
- Original Build21 artifacts remain HOLD. The original installer pin remains
  `Pencraft-Setup.exe`, `216,654,994` bytes, SHA-256
  `405c33ea0535b5a025642a2631d3be3a3245921168c7a94ffeca2d6308e86d2d`.
  This pin is not re-verified here and must not be presented as the new
  candidate's hash. Original installer/sidecar/ASAR/extension/archive hashes
  are still missing and must be recovered separately.
- Historical Windows VM 112/112 and undo 6/6 evidence is historical only. Do
  not rerun, relabel or reuse it as acceptance for this frozen candidate.
- Existing release tags and assets are immutable. No release, tag, update to
  public download URLs, public site change or production deployment is part of
  this plan.

## 2. Source and packaging prerequisites

The source tree intentionally has no compiled sidecar, language packs,
installer, macOS zip or signed artifacts. Root must prepare all of them in the
managed lane from the exact frozen source.

### Common source bootstrap

```sh
# managed isolated workspace only
git clone --no-checkout <private candidate remote> /managed/pencraft-src
git -C /managed/pencraft-src checkout --detach 814349e77c3af6f5c4cbd368c18860a3058bac74
test "$(git -C /managed/pencraft-src rev-parse HEAD)" = 814349e77c3af6f5c4cbd368c18860a3058bac74
test "$(git -C /managed/pencraft-src rev-parse 'HEAD^{tree}')" = 39bc673a0766ee031ce9dc21ad8c46080a25feee
```

- Preserve the exact private-source provenance. Do not import public `main`,
  tag `v2.1.3` or unrelated history into the candidate.
- For the separate update/rollback compatibility comparison, use the
  read-only existing public tag `v2.1.3` commit
  `7902362d5912c2fe61040a5a895666877b7adaba` only as a test fixture. It is
  not part of the privacy-sealed candidate ancestry and must not be merged
  into it.
- `desktop/package.json` version `2.2.0` is source metadata; it does not prove
  that a 2.2.0 public release exists or that the old updater will discover it.
- Fetch language assets via `desktop/scripts/fetch-assets.mjs` from the pinned
  `wooorm/dictionaries` commit `8cfea406b505e4d7df52d5a19bce525df98c54ab`.
  Record every downloaded file's byte size and SHA-256 in the managed artifact
  directory. These downloads stay outside the Git source. The three German
  hashes used by the source gate must be carried forward, not silently
  recomputed under a different pin.
- Record Node, npm, .NET SDK, electron-builder, OS image and architecture.
- Build outputs, generated language packs, browser caches, VM screenshots and
  raw logs stay in the managed evidence store. They are not committed to the
  private candidate.

### Windows package prerequisites

- Windows managed build lane with .NET 8 SDK. Set `DOTNET_EXE` if needed.
- Build the sidecar exactly with:
  `cd desktop && npm run build:sidecar`
  This invokes `desktop/scripts/build-sidecar.mjs` with
  `dotnet publish ... -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:EnableWindowsTargeting=true -p:DebugType=none`.
- Verify `desktop/resources/pencraft-uia.exe` exists after the build and record
  its size/SHA-256. It is absent from the frozen source and must come from this
  exact source build, never copied from the old Build21 candidate.
- `desktop/scripts/fetch-assets.mjs --win` uses the same core language packs;
  there is no separate --win asset path in current `fetch-assets.mjs` beyond
  the script invocation. Record the actual invocation.
- Build/package only after explicit root authorization:
  `cd desktop && npm ci && npm run typecheck && npm run dist:win`
  This performs `npm run build` (main + renderer), electron-builder NSIS x64
  and `pack:extension`.
- Expected outputs (when a genuine build runs):
  - `desktop/release/Pencraft-Setup.exe`
  - `desktop/release/Pencraft-Extension.zip`
  - `desktop/release/Pencraft-Extension-Firefox.zip`
  - unpacked app and sidecar under `desktop/release/`
- Compute SHA-256 and byte sizes for the installer, both extension zips,
  unpacked `Pencraft.exe`, `resources/pencraft-uia.exe`, `app.asar`, and the
  extension files in both zips. Validate each zip path/prefix and compare the
  Chromium zip contents with exact `extension/` source. `pack-extension.mjs`
  adds `pencraft-extension/LICENSE` to each zip; account for that one file.
- The NSIS config is per-user, assisted, x64, `artifactName
  Pencraft-Setup.exe`, `deleteAppDataOnUninstall: false`. `identity: null` is
  configured only in the Mac section; Windows code signing is not established
  by this source. Record actual signature state, do not claim signed.
- The installer is built, not accepted. Native installation/acceptance needs a
  freshly created, disposable Windows guest, not Vyva-Work. Root must provide
  the guest, snapshot ID, host/VM identity and network isolation. If no genuine
  guest exists, every Windows installed row is NOT RUN.

### macOS package prerequisites

- Build on a real managed Apple macOS host; Linux cannot produce/sign/notarize
  or run a genuine macOS build. Root must supply x64 and arm64 capacity or one
  Apple Silicon host that can build both, plus the exact Xcode/SDK tooling.
- `npm run dist:mac` runs `npm run build` and:
  `CSC_IDENTITY_AUTO_DISCOVERY=false electron-builder --mac zip --x64 --arm64 --publish never`.
- `desktop/electron-builder.yml` specifies `Pencraft-mac-${arch}.zip`,
  `identity: null`, `hardenedRuntime: false`, `LSUIElement: false`, and the
  Apple Events usage string. This means the source currently plans
  unsigned/ad-hoc zips, not Developer ID signing or notarization.
- Expected output names only after a real build:
  `desktop/release/Pencraft-mac-x64.zip` and
  `desktop/release/Pencraft-mac-arm64.zip`.
- Record byte sizes/SHA-256 for both zips and app binaries, architecture via
  `lipo -info`, `Info.plist` version, bundled `mac-watch.js`,
  `mac-command.js`, language packs, extension files, and `codesign -dv --verbose=4`
  results. `identity: null` means expected unsigned/ad-hoc; do not call it
  signed.
- To claim a distribution-grade signed/notarized artifact, root needs a
  separate signing authorization/config and actual Apple credentials from the
  vault. Signing, notarization ticket, stapling and Gatekeeper assessment must
  be run and recorded; none is claimed here. If left at source defaults, mark
  Developer ID/notarization/stapling NOT RUN and test only the documented
  unsigned/ad-hoc path.
- The build job itself is a prerequisite for installation. A ZIP name or
  `--publish never` does not prove that a build exists.

## 3. Candidate artifacts that must exist before native acceptance

All hashes must be generated from the newly built outputs and written to a
managed `artifact-hashes.json`. The installed test must identify the exact
hashes it used; otherwise the run is invalid.

| Artifact | Platform | Required before acceptance |
|---|---|---|
| `Pencraft-Setup.exe` | Windows x64 | New build from frozen source, size+SHA-256, signature status |
| `Pencraft-Extension.zip` | Windows app resource/browser | New build, size+SHA-256, exact source comparison |
| `Pencraft-Extension-Firefox.zip` | Browser extension package | New build, size+SHA-256, manifest/source comparison |
| `Pencraft.exe` | Windows unpacked | New build, size+SHA-256 |
| `pencraft-uia.exe` | Windows sidecar | Built from exact `Program.cs`, size+SHA-256 |
| `app.asar` | Windows/macOS | New build, size+SHA-256 |
| `win-helper.ps1` | Windows helper | New build, size+SHA-256 |
| language pack files | All | Pinned URL, bytes, SHA-256 per file, core packs en/es/fr/de/pt/it/nl as applicable |
| `Pencraft-mac-x64.zip` | macOS Intel/Rosetta | Real Mac build, size+SHA-256, arch/signature status |
| `Pencraft-mac-arm64.zip` | macOS Apple Silicon | Real Mac build, size+SHA-256, arch/signature status |
| `Pencraft.app` | macOS | Extracted from each zip separately, `lipo`, entitlements/signature/notarization |

## 4. Windows installed acceptance matrix

Prerequisites for every row:

- Fresh disposable Windows 11 guest, with snapshot restored from a clean base.
  Record guest build (`winver`), host/VM/lane, time, architecture, DPI/scaling,
  keyboard layout, installed browser versions, and network isolation.
- Install the exact candidate `Pencraft-Setup.exe`; record its hash before
  launch. No old Build21 installer, old app directory or retained profile.
- Verify installed `Pencraft.exe`, sidecar, helper, `app.asar`, extension and
  language pack hashes against managed build outputs. Verify app version
  `2.2.0` and that no external live provider is configured.
- Record installer launch/install destination, per-user scope, shortcuts,
  uninstall entry, app running state and firewall prompts. Do not upload
  personal data; use only synthetic text.
- Run with offline/network-disabled mode for offline checks, then a separately
  controlled loopback/bridge scenario. Native browser exclusion must be
  verified with the actual browser process, not just a static source check.
- Every failed row must include exact screenshot/video from the disposable
  guest, app/sidecar logs from managed evidence storage, event order, field
  process/class/control type, expected/actual text, and hashes. Do not include
  secrets, personal document content or live tokens.

### W-INSTALL: build/install/package integrity

- `PC-WIN-PKG-001`: installer hash/size matches managed build output.
- `PC-WIN-PKG-002`: install succeeds on a clean guest; app launches once.
- `PC-WIN-PKG-003`: per-user install (no admin requirement unless OS policy);
  expected install dir and Start/Desktop shortcuts.
- `PC-WIN-PKG-004`: installed resources match recorded hashes, including
  `pencraft-uia.exe`, extension, language packs, `app.asar`, `win-helper.ps1`.
- `PC-WIN-PKG-005`: userData/settings are under the user profile, not the
  install directory. Capture path only, not contents.
- `PC-WIN-PKG-006`: uninstall entry exists; `deleteAppDataOnUninstall=false`
  behavior is separately tested in W-UPGRADE.
- `PC-WIN-PKG-007`: no unhandled crash, zero window or modal loop on first
  launch, at 100%/125%/150% DPI.
- `PC-WIN-PKG-008`: offline startup and engine checks use local assets; no
  external provider request is made without explicit configuration.
- `PC-WIN-PKG-009`: browser extension packed with the app matches the exact
  candidate extension source and its own hash manifest.

### W-NATIVE: real editor and correction behavior

Test each editor with synthetic `Teh quick fox jump.` and one expected fix,
then repeated corrections and exact undo:

- Notepad (Win32 Edit)
- WordPad/RichEdit if present on the guest; otherwise record NOT AVAILABLE
- WPF test app (no-HWND / UIA RuntimeId path), supplied as a test-only managed
  fixture
- WinUI test app if available, with identity fields
- Chrome/Edge/Brave/Firefox web fields (extension-owned, not native)
- Native Chrome/Edge address bar (omnibox), browser search box and browser UI
- Password fields, Windows credential/UAC secure desktop, OTP/card-like fields
- Read-only/disabled fields

IDs and expected results:

- `PC-WIN-NAT-001`: native Notepad field tracked only when editable; text is
  read/visible in the correct field identity.
- `PC-WIN-NAT-002`: accepting a spelling issue changes exact span only;
  sidecar returns exact read-back; one receipt.
- `PC-WIN-NAT-003`: one Ctrl+Z restores exact pre-correction text. This is a
  fresh candidate test, not the historical 6/6.
- `PC-WIN-NAT-004`: Fix sentence applies two fixes in one native transaction;
  one receipt count 2; one Ctrl+Z restores exact sentence.
- `PC-WIN-NAT-005`: repeat Accept/Fix sentence after undo at least twice; each
  action operates on current text with correct target/generation; no duplicate
  write.
- `PC-WIN-NAT-006`: external edit during replace preserves newer user text; no
  second write; no success feedback.
- `PC-WIN-NAT-007`: missing ACK after a native attempt does not fall through to
  typed input, ValuePattern or a second mutation.
- `PC-WIN-NAT-008`: TextPattern exception returns failure immediately; no
  setter fallback after a possible mutation.
- `PC-WIN-NAT-009`: field switch during replace does not write/report against
  the new field.
- `PC-WIN-NAT-010`: stale card/generation cannot mutate a newer revision.
- `PC-WIN-NAT-011`: native badge is outside field, not over text/caret, and
  avoids nearby controls; hides when no safe space.
- `PC-WIN-NAT-012`: WPF no-HWND field works with exact identity and read-back.
- `PC-WIN-NAT-013`: WPF field with RuntimeId absent fails closed if multiple
  candidates exist; one candidate may be tested only with the documented
  test-only hook and fresh build evidence.
- `PC-WIN-NAT-014`: focus restore returns to the exact field and does not
  steal focus from an unrelated app; bounded timeout produces no late write.
- `PC-WIN-NAT-015`: browser processes are never native-tracked even when the
  extension is disconnected; no native overlay in a browser.
- `PC-WIN-NAT-016`: actual Chrome/Edge address bar/omnibox receives keyboard
  input and possibly synthetic suggestion text; native Pencraft shows no
  badge, card, underline, clipboard action or replace/paste/focus operation.
  The browser's own UI may change; Pencraft must not touch it.
- `PC-WIN-NAT-017`: secure/read-only fields never reach native bridge output
  and show no badge; UAC/secure desktop is not captured.
- `PC-WIN-NAT-018`: selection/caret is exact before mutation; wrong selection
  fails closed; CRLF and LF fields preserve surrounding text and read-back.
- `PC-WIN-NAT-019`: 20,000-character boundary and over-limit rejection are
  honest; no partial mutation.
- `PC-WIN-NAT-020`: rapid duplicate Accept and Fix sentence actions produce
  exactly one transaction/receipt.

For the web rows, install/load the exact candidate extension in a separate
clean disposable browser profile. Test eligible fields and protected fields,
badge placement and repeated Accept/Fix sentence/undo. These can be native
Windows browser tests even though the browser itself is not native-tracked.

### W-RESTART / upgrade / rollback / uninstall

- `PC-WIN-UPG-001`: restart app; settings and per-site extension state persist
  according to source design; no duplicate sidecar/overlay.
- `PC-WIN-UPG-002`: installed candidate upgrade path from a prior candidate
  build only when a genuine prior candidate artifact is available. Preserve
  userData and settings. Do not use old Build21 to invent candidate upgrade
  evidence.
- `PC-WIN-UPG-003`: upgrade from public v2.1.3 is a separate migration test
  using the immutable v2.1.3 installer and an isolated profile. It is not
  proof of a published 2.2.0 update.
- `PC-WIN-UPG-004`: updater only accepts newer versions, GitHub HTTPS download
  and published checksum, and cannot auto-downgrade. Live updater behavior
  requires network and release authorization; otherwise NOT RUN.
- `PC-WIN-UPG-005`: uninstall then reinstall candidate; user data remains when
  `deleteAppDataOnUninstall: false` unless the user explicitly deletes it.
- `PC-WIN-UPG-006`: frozen source rollback guidance is followed only in a
  disposable lane; old tag/assets stay unchanged; no automatic downgrade is
  claimed.
- `PC-WIN-UPG-007`: uninstall removes app binaries/shortcuts but preserves
  userData by default; explicit data deletion is a separate authorized action.

## 5. macOS build/install/acceptance matrix

Prerequisite: genuine managed macOS hardware or VM with Apple-compatible
hosting. Record macOS version/build, hardware model, CPU architecture, Xcode /
command-line tools, Gatekeeper status, FileVault state only if relevant (no
secrets), display scaling and network isolation. Use separate clean local
users/VMs for x64 and arm64 paths.

### M-PKG: build and package integrity

- `PC-MAC-PKG-001`: real `dist:mac` build completes for x64 and arm64 from the
  frozen source; logs and tool versions recorded.
- `PC-MAC-PKG-002`: both ZIPs exist with expected names, new hashes/sizes;
  `Pencraft-mac-x64.zip` and `Pencraft-mac-arm64.zip` are not fabricated.
- `PC-MAC-PKG-003`: x64 app binary reports x86_64; arm64 app reports arm64.
  Test Apple Silicon native launch for arm64; Rosetta only as a separate x64
  row, not as arm64 acceptance.
- `PC-MAC-PKG-004`: `Info.plist` version 2.2.0, bundle identifier
  `com.pencraft.desktop`, LSUIElement false and Apple Events description.
- `PC-MAC-PKG-005`: `mac-watch.js`, `mac-command.js`, language packs and
  extension resources match source/new build hashes.
- `PC-MAC-PKG-006`: `codesign -dv --verbose=4`, `spctl -a -vv` and
  `stapler validate` accurately record unsigned/ad-hoc/signed/notarized status.
  Source defaults are unsigned/ad-hoc; absence of notarization is reported
  plainly, not hidden.
- `PC-MAC-PKG-007`: if signed/notarized artifacts are built, verify the exact
  ZIP/app hashes after signing and after stapling; keep a separate pre/post
  hash record. No signing claim without Apple evidence.

### M-INSTALL: Gatekeeper, permissions, offline and lifecycle

- `PC-MAC-INS-001`: unzip on a clean user/VM without modifying the original
  zip; verify downloaded/quarantined state is accurately recorded.
- `PC-MAC-INS-002`: for unsigned/ad-hoc builds, document the actual Gatekeeper
  block and any user override required. Do not instruct a bypass as if it were
  normal acceptance. Signed/notarized builds must open without a bypass.
- `PC-MAC-INS-003`: first launch requests Accessibility (AXIsProcessTrusted)
  and Apple Events/System Events permissions as needed; app reports
  permission state honestly and does not capture text when denied.
- `PC-MAC-INS-004`: grant Accessibility and automation only in the disposable
  test user; verify the permission UI and relaunch behavior.
- `PC-MAC-INS-005`: offline startup uses bundled language assets and performs
  no unexpected network request. Live provider calls remain off.
- `PC-MAC-INS-006`: app data lives in the user Application Support/profile
  location, not inside the signed app bundle; reinstall preserves it unless
  explicitly removed.
- `PC-MAC-INS-007`: quit/reopen, permission revoke/regrant and app restart do
  not leave a stale watcher or duplicate overlay.

### M-NATIVE: watcher/correction/undo

Use TextEdit plain/rich text, a synthetic text area, Safari/Chrome/Edge web
fields only where the browser extension is separately loaded, secure fields,
and a second native app for focus switching. Synthetic text only.

- `PC-MAC-NAT-001`: watcher sees only focused editable `AXTextArea`,
  `AXTextField`, `AXComboBox`, `AXSearchField` or `AXEditable` fields.
- `PC-MAC-NAT-002`: secure `AXSecureTextField`, disabled/read-only and
  sensitive-labelled fields are never tracked.
- `PC-MAC-NAT-003`: native single Accept changes the exact span and reads back
  the exact resulting value; one receipt.
- `PC-MAC-NAT-004`: one Cmd+Z restores exact text in a native undo-capable app.
  If the app/API path cannot produce one-step undo, mark FAIL or
  NOT SUPPORTED with evidence, not pass.
- `PC-MAC-NAT-005`: Fix sentence applies all displayed fixes in one native
  replacement, one receipt count 2, and one Cmd+Z restores the sentence.
- `PC-MAC-NAT-006`: repeated corrections after undo work without duplicate
  writes or stale issue IDs.
- `PC-MAC-NAT-007`: field switch/focus changes prevent mutation of the old
  field; no focus stealing.
- `PC-MAC-NAT-008`: current helper uses AXValue with a secondary setter and
  verifies non-null read-back; external-edit/empty-readback/setter-fallback
  behavior must be recorded honestly. Documented risk in `mac-command.js`:
  current code permits the AXValue setter path and treats a null read-back as
  failure, but this path is not equivalent to Windows `EM_REPLACESEL` and must
  be tested for undo, formatting and host compatibility.
- `PC-MAC-NAT-009`: external edit/field-switch during replace cannot produce
  success feedback or overwrite the new field.
- `PC-MAC-NAT-010`: missing/mismatched read-back fails closed and makes no
  second mutation.
- `PC-MAC-NAT-011`: browser processes use the extension only; native watcher
  does not capture browser UI/web fields. If the current Mac watcher lacks a
  hard browser-process exclusion, this row is expected to expose that product
  gap; do not substitute the Windows static checks.
- `PC-MAC-NAT-012`: secure/native password fields and accessibility-denied
  states emit no text or overlay.
- `PC-MAC-NAT-013`: long text/CRLF normalization preserves all other
  characters; no loss of tail beyond 20,000 characters.
- `PC-MAC-NAT-014`: one-step undo and exact text after repeated corrections,
  at 100%/200% display scaling and with a non-US keyboard layout.

### M-UPGRADE / rollback

- `PC-MAC-UPG-001`: replace app manually with another candidate build in a
  disposable profile; userData and extension state follow documented behavior.
- `PC-MAC-UPG-002`: macOS updater only reports a newer release and opens the
  release page; it must not auto-install. Live release feed requires separate
  authorization, otherwise NOT RUN.
- `PC-MAC-UPG-003`: frozen source rollback keeps old release assets immutable;
  no downgrade claim.
- `PC-MAC-UPG-004`: uninstall removes app bundle only after explicit user
  action; userData is not silently deleted.

## 6. Historical artifact gap / Build21 HOLD

- Do not use the original Build21 installer/sidecar/ASAR/extension/archive
  hashes for this candidate. They remain unrecovered and HOLD.
- The original installer's known pin is `216,654,994` bytes and SHA-256
  `405c33ea0535b5a025642a2631d3be3a3245921168c7a94ffeca2d6308e86d2d`.
  Keep it as historical reference only.
- Recover/verify the original artifacts only in a separate historical task.
  The current managed run must use newly built, hash-verified outputs.
- If root cannot supply a genuine Windows guest or macOS host, the matrix is
  explicitly NOT RUN for that platform. No Linux simulation, unit test or
  source assertion may substitute.
- No release, public asset change, tag, marketing site change or production
  update is authorized or claimed.

## 7. Evidence package root should require

- `source-identity.json`: commit/tree, private mirror readback and source
  cleanliness.
- `toolchain.json`: exact OS, Node, npm, .NET, Electron, builder, Xcode and
  dependency/asset versions.
- `artifact-hashes.json`: relative path, byte size, SHA-256, architecture and
  signature state for every required artifact.
- `asset-hashes.json`: exact pinned asset URLs, bytes and SHA-256.
- `windows-acceptance.json`: each Windows ID, PASS/FAIL/NOT RUN/BLOCKED,
  observed expected/actual, guest snapshot, timestamps and references to
  screenshots/logs.
- `macos-acceptance.json`: x64 and arm64 rows separately, each with host,
  architecture, Gatekeeper/signature state, permissions and references.
- `not-run.json`: explicit reasons for missing native hosts, authenticated
  services, signing/notarization and live updater/release rows.
- `failures/`: synthetic-only diagnostics, no personal content, raw tokens or
  live credentials.

A platform can be marked accepted only when every required row has a real
observed result, all artifacts are hash-bound to the frozen candidate, and the
independent final audit signs off. Root owns admission and sequencing.
