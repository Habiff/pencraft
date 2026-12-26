# Build19 focus robustness, no-HWND focus and worker bounding evidence

Date: 2026-12-26 UTC. Isolated Windows 11 QEMU VM (4 vCPU, 4 GB, 1280x800,
interactive user `tester`). The completed build17/build18 cold-start fix and
their evidence stay unchanged; this directory records the build19 focus robustness
changes, every iteration (including failed logs), the final rebuilt installer, and
its exact-installer VM results.

## Exact artifacts

All paths are relative to the workspace root. Installers are preserved under
`preserved-installers/`.

| Build | Installer sha256 | Bytes | Installed sidecar sha256 | Sidecar bytes | Source |
| --- | --- | --- | --- | --- | --- |
| build19 (iter1) | `bd497eab4c5ff10948b7ea5c89a705ad538de51c325bd9add65abd00dafd943d` | 216,648,253 | `a045b519254d835208843a3174f8edeb3b283eb714233618db0a6b88fd01f045` | 65,901,081 | working tree before commits (see iteration history) |
| build19r2 | `84562cdb7a966dc4773ca4c2c88823bcadc5358d68ec77ebef886206b29a01e7` | 216,650,811 | `a6c7176e8f45ba403537f2cbb8b5a235a7e53aaf30be275b22a9be6121534aa7` | 65,901,584 | working tree before commits |
| build19r3 | `6152003fbb5a6e7663578b5fbee07921aeb1d653d1893321d9dada5ebf2418d4` | 216,651,098 | `6f6625502a8fd2dbd53528d9c89f71a0133a7e167a32821871ce478fcf0998d0` | 65,901,755 | commit `5e9b0438db8252dee91e11bf8dc0afc8c7c5d69d` |
| **build19r4 (final)** | `d55c0ad7cc81ce853f148b0f3d483de5be19c56417afe076c22f6b2ff1422645` | 216,648,779 | `4eaf3db4511d92cc12dff5f0bcff24dda2b8366aef95c25497e3f21f9fcfbd15` | 65,902,110 | commit `6f8ffecfcbdf3a373a2dd4f17ee42d4128ae6898` (HEAD) |

- Installed `resources/app.asar` stayed
  `E395318954268C28CC59791B28FA7F86ECA342A58033A462BCA6C3227F3E810D`
  (2,532,248 bytes) in every iteration.
- Source commits on `candidate/2.2.0` (kept local during verification; pushed to
  `origin` on 2026-12-26):
  - `5e9b0438db8252dee91e11bf8dc0afc8c7c5d69d` (tree
    `efc7355e833f9c1faac1923ed427de8ed8b94cb7`, parent
    `926ae2036cee63b3ffffd443780db97f2e473e21`): bounded single-flight focus
    workers, bounded focus dispatch, UIA focus proof for no-HWND fields, replace
    write budget, responsiveness probe. 3 files changed (`Program.cs` 406 lines,
    `tests/native/check-live-native.ts`, `tests/native/README.md`).
  - `6f8ffecfcbdf3a373a2dd4f17ee42d4128ae6898` (tree
    `fe9e1b39682ec183219b66515dcf1e3bcd82e55d`): foreground activation and its
    auto-focus wait now run inside the bounded single-flight worker. 3 files
    changed (54 insertions, 12 deletions).
- Preserved unchanged: build17 installer
  `eeba2280821b04b55f10cddd54b0e2a95fd7f31d67fa9e0b6d3ea5ec8cc24a00`
  (216,645,581 bytes) and build18 installer
  `759fa671ad9795776f1e8a397d984b6bc20dd8325ea0b53c772b08763eef3946`
  (216,648,699 bytes); build17/build18 evidence directories untouched.
- Site source commit `5b3537c` history preserved; site HEAD at test time was
  `a0285dc31625c2fd4055503fd14c003f04863326` (docs-only updates after).

## Fix summary

`desktop/sidecar/PencraftUia/Program.cs` (version 1.4.4):

- Bounded single-flight focus workers (`FocusWorkerState`, `TryRunFocusWorker`,
  `FocusWorkerSync`, `_focusWorker`) run Win32 `SetFocus` and UIA `SetFocus`.
  `focus_field` dispatches on a dedicated `pencraft-focus-cmd` thread. Poll/read/
  rect/focus refresh guards no longer stack. `TrySetForeground` checks
  `IsHungAppWindow` and probes a target window with a bounded 150 ms `WM_NULL`
  `SendMessageTimeout` before `SetForegroundWindow`.
- `RestoreFieldFocus` keeps its 4.2 s budget (app timeout stays 6,000 ms). In
  `6f8ffecf`, foreground activation and the auto-focus wait run inside the same
  bounded worker with cancellation checks; an abandoned activation is never
  reported as success and the restore loop ends at its deadline.
- No-HWND fields (WPF document/control with `controlHwnd=0`) use UIA focus proof:
  `ElementNativeHandle`, `OwnHwnd`, `IdentityKey` (`hwnd:` vs
  `uia:<fg>:<runtimeKey>`), `StableFieldId`, `SameElement`; UIA focus proof in
  `HasCurrentFieldFocus`, `WaitForFieldFocus`, `RestoreFieldFocus`,
  `InvokeTransitionKeepsField`. `TryNativeEditReplace` requires `act.OwnHwnd`.
- `replace_span` carries its stdin arrival time (`HandleLine(line, receivedAt)`,
  `HandleReplaceSpan`) into a 5,000 ms write budget (`ReplaceWriteBudgetMs`,
  `WithinWriteBudget`, `BudgetedSendTimeout`, `WriteBudgetExhausted`). A hung
  target never receives a late edit after main's 7 s timeout; stages `select`,
  `native`, `typed`, `value` and the loops in `TryNativeEditReplace` /
  `SendReplacement` re-check the budget.
- Regression in `tests/native/check-live-native.ts` with a test-only
  `PENCRAFT_PROGRAM_CS` override: build18 source gives **24 passed, 11 failed**
  (`regression-old-source.log`); build19r4 source gives **35 passed, 0 failed**
  (`regression-new-source.log`).

## Build toolchain

`.NET SDK 8.0.428` under `$HOME/.dotnet`; `npm run build:sidecar` (exit 0,
`resources/pencraft-uia.exe` 65,902,110 bytes, sha `4eaf3db4...`); electron-builder
26.18.0 `npx electron-builder --win nsis --x64 --publish never
-c.directories.output=release-focus` with the ignored local `NsisTarget.js`
temporarily patched to use the pure-JS `UninstallerReader` on Linux and restored
after each build (`diff -q` vs original). Build logs:
`electron-builder-build19*.log`. Typecheck/build/pack:extension ran earlier on
this tree; the later commits change only `Program.cs`, a test file and two
READMEs.

## Iteration history (all failed logs preserved)

| Build | Hardening | Edge8 | Mixed/other | Outcome |
| --- | --- | --- | --- | --- |
| build19 (iter1) | 3/5, B2 + B3 FAIL (`hardening-iter1-build19.log`): B2 accepted a UIA card action into a foreign-foreground state; B3 accepted a late edit after main's 7 s timeout | not run | not run | Exposed missing wrong-target refusal and unbounded replace write; led to write budget and target guards. |
| build19r2 | 4/6 (`hardening-r2-build19r2.log`, `r2-*.log`): B2 harness race (card accepted before `focus_field`), B3a `focus_field` blocked 8.2 s inside `SetForegroundWindow` | not run | Reinstall PASS (`reinstall-r2.log`) | Exposed unbounded foreground activation inside `focus_field`; led to `IsHungAppWindow` + 150 ms responsiveness probe (`TrySetForeground(hwnd, probeTarget)`). |
| build19r3 | **6/6 PASS** (`hardening-r3.log`, `hardening.log`; traces `r3-b2*`, `r3-b3*`) | **8/8 PASS** (`edge8-r3.log`) | Reinstall PASS (`reinstall-r3.log`); mixed 108/112 (`mixed112-r3.log`: Editor A 52/56 fails i=17,18,19,21; Editor B 56/56; hoverMiss=0) | The 4 mixed fails happened while the host polled WinRM concurrently; trace `r3-mixed-window-1039-trace.log` shows `restore ok via=foreground attempt=0 ms=5250` and main 6 s `focus:uia-error`. Restore was not bounded inside a worker for foreground activation; led to `6f8ffecf`. |
| **build19r4** | **6/6 PASS** (`hardening-r4.log`, `runner-hardening-r4.log`) | **8/8 PASS** (`edge8-r4.log`, `runner-edge8-r4.log`) | Reinstall PASS (`reinstall-r4.log`); mixed **110/112** (`mixed112-r4.log`, 2 close-window misses); cold 3/3; warm 3/3; Notepad 125% 3 pass + 1 not supported; keyboard typing harness FAIL (timing); final state PASS | Final exact artifact, see below. |

Logs for the r3 mixed window are preserved as `r3-mixed-window-1039-trace.log`
and `r3-mixed-window-uia.log` (extracted while r3 ran; full r3 trace was rotated
into the r4 launch).

## VM results on the final exact artifact (build19r4)

Installed setup sha `D55C0AD7...22645`, size 216,648,779; installed sidecar sha
`4EAF3DB4...FBD15`, size 65,902,110; asar sha `E3953189...E810D`.

| Check | Result | Evidence |
| --- | --- | --- |
| Reinstall r3 -> r4 | **PASS**: setup hash/size match, r3 uninstall exit 0 and app/sidecar gone, r4 install exit 0, hashes match, post-install action exact/closed/undo with `hoverBudgetMs=4200` | `reinstall-r4.log`, `runner-reinstall-r4.log`, `b19r4_reinstall.ps1` |
| Hardening suite (session 1) | **6/6 PASS**: B0 warm baseline; B1 WPF no-HWND `controlHwnd=0 rect=88,131,944x200 hover=102,145 exact/closed/undo`; B2 foreign foreground `inv=[mouse-card] elapsedMs=3704 cardClosed=True edAUnchanged=True decoyUnchanged=True rejectTraced=True uia=[... focus_field ... result=False]`; B3 hung target `resumeMs=9706 uiaMs=578 uiaOk=[false] helperFallback=False unresponsiveProbe=True restoreElapsed=547` text unchanged; B3b late edit refused `resumeMs=9678 focusMs=92 replaceTimeout=True mainFail=True lateWrite=False`; B3 recovery exact/closed/undo | `hardening-r4.log`, `runner-hardening-r4.log`, `b19_hardening.ps1` |
| Edge8 runtime suite | **8/8 PASS**, artifact line confirms r4 sidecar/asar: stale typing, field switch, protected password, repeated mouse, repeated UIA, fast click, delayed action, delayed stale | `edge8-r4.log`, `runner-edge8-r4.log`, `b19r3_edge8.ps1` |
| Mixed 56 actions per editor (Accept/Fix, mouse/UIA) | **110/112 PASS, 2 FAIL, hoverMiss=0**, acceptMouse=26 acceptUia=28 fixMouse=28 fixUia=28. Editor A 55/56 (i=9) and Editor B 55/56 (i=25), both `action=Accept activation=mouse exact=True closed=False undo=True`: text was exact and undo correct; the card stayed open past the harness's 900 ms `WaitClosed` check and hid 19 ms / 76 ms later (`card=[]` in the FAIL line). Trace shows `action:accept:result ok:true ms=2111` / `ms=1756`. All other 110 actions exact + closed + undo. Host WinRM log fetches happened during this run at 12:03:58Z, 12:07:49Z and 12:10:23Z; the second miss at 12:07:54Z came 5 s after the 12:07:49Z fetch. | `mixed112-r4.log`, `mixed-r4-trace.log`, `mixed-r4-trace-uia.log`, `b19r3_mixed112.ps1` |
| Cold first launch after reboot | **3/3 PASS**. Boot 12:14:18Z. First launch 12:18:53Z, fixture ready before launch (`fixtureBefore=True`), new trace files; script's 14 s sample saw `procs=1 uiaProcs=0 traceMain=-1 traceUia=-1` while the app was still starting on the loaded host, then the app became ready (`procs=5 uiaProcs=1` by the check, same instance, no relaunch). Check 12:21:52Z: mouse-accept, UIA Fix sentence, repeated Fix+Accept, all exact/closed/undo. Trace: first `focus:uia-result ok=true ms=26`, second `ms=1633`. | `cold-r4-start.log`, `cold-r4-check.log`, `cold-r4-trace.log`, `cold-r4-trace-uia.log`, `runner-cold-r4-check.log` |
| Warmed check | **3/3 PASS** at 12:23:54Z, `procs=7 fixture=True`, same three actions exact/closed/undo | `warm-r4-check.log`, `runner-warm-r4-check.log` |
| DPI 125% + Notepad | DPI 125% set (`cur=1 max=1`), Notepad 125% **3 pass, 1 not supported, hoverMiss=0**: `dpiDoc=120 dpiNotepad=120`, underline seen `dpi=120`, mouse Accept, UIA Fix sentence and repeated Fix+Accept all exact/closed/undo; card keyboard Enter activation `NOT_SUPPORTED` (`cardExStyle=8200008`, `cardNoActivate=True`, `buttonFocus=True`). Notepad attempt 1 failed `document-not-found` on the first slow Notepad start; attempt 2 passed. DPI restored to 100% (`cur=0 max=1`). | `notepad-125-r4.log`, `notepad-125-r4-attempt1-doc-not-found.log`, `dpi-set1-r4.log`, `dpi-set0-r4.log`, `b19r4_notepad125.ps1`, `dpi_set1.ps1`, `dpi_set0.ps1`, `dpiops.ps1` |
| Keyboard | Typing/undo harness **FAIL** on 3 runs; card keyboard activation `NOT_SUPPORTED` (`cardExStyle=0x8200008`). Run 1 (`keyboard-r4.log`): early read `typed=[keyboard u]`, undo cleared in 3 steps, result FAIL. Run 2 (`keyboard-r4b.log`): early read `typed=[keyboar]`, later final text `[keyboard undo test]` (synthetic keys arrived late), undo did not clear in 8 steps. Run 3 with a wait loop added (`keyboard-settle-r4.log`, `b19r4_keyboard_settle.ps1`): `typedExact=True typed=[keyboard undo test]`, but Ctrl+Z did not clear in 8 steps, final unchanged. This mirrors the earlier build17 `undoSteps=8` fixture-state flake; the input path is unchanged by build19 and this is not evidence of a build19 focus regression, but there is no clean live keyboard typing/undo proof on r4. Card activation is unsupported by design; mouse and UIA InvokePattern pass in edge8/mixed/Notepad. | `keyboard-r4.log`, `keyboard-r4b.log`, `keyboard-settle-r4.log`, `b19r3_keyboard.ps1`, `b19r4_keyboard_settle.ps1` |
| Final VM state | Boot 12:14:18Z, session 0: setup/asar/sidecar hashes match on disk, `procs=7 uiaProcs=1`, task Ready state DONE, `AutoAdminLogon=0`, `DefaultPassword` removed (registry re-check confirmed). `fixture=False` in session 0 is expected (title not visible there); it was True in every session-1 cold/warm/edge/mixed run. `dpi_info.ps1` was not at `C:\PencraftTest\` (`dpiScriptMissing=True`); the DPI restore log above is authoritative. | `final-state-r4.log`, `b19r4_final_state.ps1` |

Host notes: the host VM saw 36-70% CPU steal for a long stretch of this session
(`/proc/stat` `steal`), making WinRM and synthetic input slow and variable. This
is the likely cause of the 900 ms close-window misses, the late synthetic keys,
the slow first cold launch readiness and the Notepad attempt-1 document wait.
During the r4 mixed run (11:58:29Z-12:10:56Z) the host fetched the log via WinRM
at 12:03:58Z, 12:07:49Z and 12:10:23Z; the 12:07:54Z miss followed the 12:07:49Z
fetch by 5 s. The r3 mixed run had denser polling in its Editor A window.

## Residual limits and unsupported paths

- 150% DPI and multi-monitor: not supported by the VM basic display adapter
  (build17: `cur=2 max=1`, one adapter, one monitor). DPI 125% was tested and
  restored to 100% on r4.
- Windows PowerShell ISE script pane: not run on build19 (no ISE script exists;
  build17 docs do not cover it).
- macOS: not available. Live OAuth, Stripe checkout, Cloud credits, Teams
  billing and upstream provider calls: not exercised. During verification there
  was no push, release, deploy or spending; the branch and evidence were pushed
  on 2026-12-26 after verification.
- The worker-abandonment path (`workerAbandoned=True`) was not triggered at
  runtime in B3/B2 on r4: the 150 ms responsiveness probe short-circuits a hung
  target fast (`unresponsiveProbe=True`, `workerAbandoned=False`). The abandoned
  worker cancellation path is covered by source-level tests only. After an
  abandon, the single-flight worker slot stays busy until the blocked provider
  call returns; later `focus_field` calls fail closed within their budget while
  it is stuck, and the slot is released when the call returns.
- No-HWND identity fallback: when the UIA RuntimeId is empty, the identity key
  falls back to `uia:<fg>:pid:<pid>:<controlType>`. Two no-HWND fields of the
  same control type in one window could then share an identity key. Live B1
  covers one WPF document field only; multi-field no-HWND identity is covered by
  the source-level tests.
- `hardening.log` and `hardening-r3.log` are byte-identical copies of the r3 log
  (`hardening.log` was the VM filename); both are kept and hashed below.
- Keyboard typing/undo and the two mixed close-window misses are recorded as
  observed; no passing claim is made for keyboard typing/undo on r4.
- Iterations build19/r2/r3 were built from uncommitted working-tree states; only
  r3 (`5e9b0438`) and r4 (`6f8ffecf`) have source commits. Their installers and
  logs are preserved, but their exact intermediate source cannot be rebuilt from
  git.
- The VM-side log filenames from the shared scripts keep `-r3` in their names
  (`edge8-r3.log`, `cold-r3-check.log`); the evidence copies are renamed per run
  (`edge8-r4.log`, `cold-r4-check.log`, etc.) and contain the artifact hash lines.

## Reproduce

- Sidecar: from `pencraft-private/desktop`, `export PATH=$HOME/.dotnet:$PATH
  DOTNET_CLI_TELEMETRY_OPTOUT=1; npm run build:sidecar`.
- Regression: from `pencraft-private/desktop`,
  `npx esbuild ../tests/native/check-live-native.ts --bundle --platform=node
  --format=esm --outfile=scripts/.check-live-native.mjs --external:harper.js
  --external:harper.js/* --external:hunspell-asm --external:diff` then
  `node scripts/.check-live-native.mjs` (35/0); set
  `PENCRAFT_PROGRAM_CS` to the build18 `Program.cs` to get 24/11.
- Installer: patch the ignored
  `node_modules/app-builder-lib/out/targets/nsis/NsisTarget.js` line
  `if ((0, macosVersion_1.isMacOsCatalina)()) {` to `if (true) {`, run
  `npx electron-builder --win nsis --x64 --publish never
  -c.directories.output=release-focus`, then restore the file from the original.
- VM: QEMU Windows 11 VM with WinRM; run scripts through the `PencraftStressRun`
  scheduled task (session 1) via `C:\PencraftTest\b17stress\current.ps1`;
  `b19r4_reinstall.ps1`, `b19_hardening.ps1`, `b19r3_edge8.ps1`,
  `b19r3_mixed112.ps1`, `b19r3_cold_start.ps1` / `b19r3_cold_check.ps1`,
  `b19r3_keyboard.ps1` / `b19r4_keyboard_settle.ps1`,
  `b19r4_notepad125.ps1` with `dpi_set1.ps1` / `dpi_set0.ps1`, and
  `b19r4_final_state.ps1`. Trace files are `%APPDATA%\Pencraft\trace.log` and
  `trace-uia.log`; VM logs are `C:\PencraftTest\logs\b19\`.

## File hashes (sha256)

- `b19_boot.ps1`: `c3cd395fe7e970fe42cedf5f246ae457ebffdf25f5fccf09e7b6d55305499833`
- `b19_hardening.ps1`: `588837945d178495fbcb51f3e1d241687431dae70a5b542fe6f9f537a50401c3`
- `b19_probe.ps1`: `29277af7e1fec7ba9b9b2062913080151205bdeb7ed26866ae11b6145f902034`
- `b19_reinstall.ps1`: `972903a6d7bb10ab1186298d3fc3a65774f2157d36ff632f59a666c64e352ea5`
- `b19r2_reinstall.ps1`: `fbe2ff04af38a5e61067e9757ca244a9acfe8c1e36768f20da571beca146d2f7`
- `b19r3_cold_check.ps1`: `de892aabc524935296fd6dccdbf7307f424727059b8f1ef90f74cc97eee06a24`
- `b19r3_cold_start.ps1`: `f3d8aa0c3e0387b0f3146bacb0a2facc8fae96c0f5848ab2a66b7c7260d9bdee`
- `b19r3_edge8.ps1`: `33a59736ff79f3efc1dd895147c213c399ca6fec811b28efa06083fc77e812c4`
- `b19r3_final_state.ps1`: `621533df58923b27315c3f5d6c9bfe08aaad9357c1414e692e5ce53d5c60fb2a`
- `b19r3_keyboard.ps1`: `20c6b27a41a475c4bfa82a5388b38bfdcfb2f375d224213edc87c3937d798188`
- `b19r3_mixed112.ps1`: `8c63e21655ad7bac2d6a1bd0604f6781edf368696f4b92e15ed5aa580604d65b`
- `b19r3_reinstall.ps1`: `6a433c3911ff958aeae1562ec8ee8ec6dc6881e31fbcb47d61f93a1ab669f0d4`
- `b19r4-boot.log`: `4fb9c414f943506d5bd0bf511498e2e1ca4036a1b85607f2f788c0b55f55208b`
- `b19r4_final_state.ps1`: `0a634debeafa804895de60162dac77af6736940190c998bc2c93f52c828bddcc`
- `b19r4_keyboard_settle.ps1`: `3ec5379b7d76dd3c7a02ff149ac7cf8c8118ca209e3f90e33afc07ce414df116`
- `b19r4_notepad125.ps1`: `29f4909c291730aaa19b7bd5e2d66178734c0752bbb30501571e582bc3c86381`
- `b19r4_reinstall.ps1`: `193001b5bea38cc39358a1a28f31f490b66ff027f550baddae87ef3ebab7491f`
- `boot-r3-installed.log`: `cad06114a0daa9f6784609f1fd0e40a7073ed0620eed5569394863bbf1303f5b`
- `cold-r4-check.log`: `f89dcd0d9560547d5062893485001c314774891f303b05c4753822f520906222`
- `cold-r4-start.log`: `e5cd08b4c9de9eb705862a5a6df42683491f39f87dcd0303daffe140993a0105`
- `cold-r4-trace-uia.log`: `befb35883a4ea9a83b20bc7fddb84e526508a82640b01cf89355a55204f63bde`
- `cold-r4-trace.log`: `e0d4f70f53ed221bdd7a5c43a829eb1c46a871ca07a3a280f7a80d861212bc15`
- `decoy.ps1`: `558d4ce0f4713abdd136339ec2e139dffa2f2ad049c2d962bdcbc4a1661e4228`
- `dpi-set0-r4.log`: `e3122f826ad22cce316bf0aed71f8af9423807b2f15c3b2e3cb58504d2910f36`
- `dpi-set1-r4.log`: `e00b7d5627f269b13664f00b3cd4a428f17c534b4169b7d0c7b6d839b81970ad`
- `dpi_info.ps1`: `598afda1bb7705cc79504f0846d6bf7e898efb5f7e543fa2cbf18c212683d207`
- `dpi_set0.ps1`: `9c8c1e0e2e9dd56a1eb09ee1a72127f3d7a9eff96c58939440c1900abae8b4c8`
- `dpi_set1.ps1`: `baf8c04e40c4c99b805ac2162d8d2fa5d1f71c5e255c03a890b830a13122ffb7`
- `dpiops.ps1`: `334da9cec6ae27621887af6bcd0938b0f0a4f4427b3e9df336c64223f4d10dad`
- `edge8-r3.log`: `19358a706bdcf0dd889d6f7efa3fa7cec931a365c773a3fac292264eb02f103b`
- `edge8-r4.log`: `806c310f5b90712999014661e9b81e09ac1d13312cc58a04708eba783f72c97f`
- `electron-builder-build19.log`: `52111f8b29c266d963454ede7cba84a3a43982caf2d8bf9a6bf7f210b85c77a6`
- `electron-builder-build19r2.log`: `4d545ec37463580767d321301353107af90892c885523b0cd7aba058be6bffee`
- `electron-builder-build19r3.log`: `f3571a06a4df0528fe131e81b5fd0b7722146fd6252e3faf397bf3cc15ca1b2b`
- `electron-builder-build19r4.log`: `cc21b42ad6b0ef28f4ff6b8abfae58ec0c5bdc9e0d8b49c814fc16109e9d36f1`
- `final-state-r4.log`: `cc17134471e8f08787bb94c7148aeb9dfa2b3dc8a826d1be29fcf32ef5023218`
- `hardening-iter1-build19.log`: `d8844c000c69f5f01f81153aac51ffbd8dd07fc7ea1fa4d953d827018c2f5b97`
- `hardening-r2-build19r2.log`: `9cfff58ebe98d1c60aeb4acc168ec2217b2385a8938a0f709b161821cfb10342`
- `hardening-r3.log`: `c2d3cc7ad4242a5bac86cb7341768b733ed7242803b64c03f20c4d31fd76a635`
- `hardening-r4.log`: `00572da8e00864ac435a1d3913b49f6cc2fc207b3352b91fd047833afef4d9b4`
- `hardening.log`: `c2d3cc7ad4242a5bac86cb7341768b733ed7242803b64c03f20c4d31fd76a635`
- `keyboard-r4.log`: `5130ad46c2db7c807da9f16cde240e65f25cec713acf9be6edfce53558ab9807`
- `keyboard-r4b.log`: `afe89657769658a62ca17e12e2e3a689535876313c284c2510222d357e45b5ba`
- `keyboard-settle-r4.log`: `fdc8dc4a5ae5a9bc72b095fb9ecb816c623e643391f886e05a626b8cac546fc5`
- `mixed-r4-trace-uia.log`: `ad3f0e0db809c2f5e228f2660d9b0d13c30bbba8efb0c37930d98d917b7ccec5`
- `mixed-r4-trace.log`: `8ca6ca8fa4f6b0b889fe84ca84166cd700b58fdbb83c87aaf1cb3651f00d05a0`
- `mixed112-r3.log`: `f22c2107d042985b2c78dd53fa8fa267b4a1847c6e227afc7f442bdb0a10adcc`
- `mixed112-r4.log`: `b191566a7bac6386d2d698833e9e846c8f254554399c58967bf0443ac879f1e5`
- `notepad-125-r4-attempt1-doc-not-found.log`: `a26e79167fe9087ca44c7fbe1e88a2f83cd1ca8df31ca44a194480e6db1048ac`
- `notepad-125-r4.log`: `7681fc4034647dd266307e2a8f75e01b77acfd8ef18044e6aa8defeb83acd581`
- `r2-b2-trace-uia.log`: `cec002929cf8919dbca6538bba2f789488d3facaaaee7414d02037de3f5b37be`
- `r2-b2-trace.log`: `791f3336efc68235c13e66816e75914db87a6f269e70151c4b3807decbdbad72`
- `r2-b3hung-trace-uia.log`: `903043b7a9c4ec9db2b3584e193c5937f7b639a1d00bc722e181b53af3b7d011`
- `r2-b3hung-trace.log`: `4f790b241fa2dcfbcdafc3f4b4e31fa2dd3b5b497c99db3d1772e90d8cac9dbf`
- `r2-hardening-r2.log`: `9cfff58ebe98d1c60aeb4acc168ec2217b2385a8938a0f709b161821cfb10342`
- `r3-b2-trace-uia.log`: `76b9279010bf5b799d15b7f383cdca34158eef82df945c72df12d66b6a86451a`
- `r3-b2-trace.log`: `44f500ee3b5cb54928b14ecaf9810ef0872118fa65cbcc20e97149c002d98a3d`
- `r3-b3-trace-uia.log`: `e6e9ab78e86abe616928285dfd4b6d5f26bb6d31e28b3798d9d43cb12a21c810`
- `r3-b3-trace.log`: `ee69c5478667a21cfbe09e46a89dd24f5d563b58f2b50f829cc2c558d793c950`
- `r3-b3hung-trace-uia.log`: `43ba9de2b8db429dc43e11caa6f14176970279dd456d1d3a9daf3413f7b8faa2`
- `r3-b3hung-trace.log`: `77c5b46881f8e6869b0106fb6994ed7330beae6948c99d9350491560eef9bf88`
- `r3-b3late-trace-uia.log`: `5725e0cda66e35510a645436f66c3138b8aaf39b8abc9ecc07efebfec06e7b98`
- `r3-b3late-trace.log`: `e877ddefd07b41ec4681f1e4ebbb1ca0c637f40924c65338ef2d42e3f0a9068e`
- `r3-mixed-window-1039-trace.log`: `28bbd49c274d2fd53e80f37cc0729938197a36d594a45e95e6865409faa51205`
- `r3-mixed-window-uia.log`: `db82cd81abadef6fa42674ab9575559e1998a8924afbdbcbf51071334bff122e`
- `regression-new-source.log`: `0aa71a18e8e0c5deffdd3f0fed795ee1f3e72b1d392b70fb7ca1a3ef274bf52c`
- `regression-old-source.log`: `fa54ad82d4cbd7a15dbf7de59cc3aabe55d300585548f5a0feee6dd524d716d7`
- `reinstall-r2.log`: `b9cfda7bbd3dbedfeb78b3fbbf10ffdb2d74b9cd7eb999e15f8e353b03f16473`
- `reinstall-r3.log`: `5014567642d3b9a99da0d872256f3a8b98c621e16de430c9578ee5adef33dab6`
- `reinstall-r4.log`: `6b9423ddafd93ffdeb90704a63dfa3b1fc28c1c2a404ef7b1ccb7cf035082fe1`
- `runner-cold-r4-check.log`: `58ea6c897632385784312b623a6c5b6714c475de6f5000e7fea26860cec48721`
- `runner-cold-r4-start.log`: `4f0efe874e0d13b2ace6450501100b5452893b63fee679cef49ac13c6f0d25e7`
- `runner-edge8-r4.log`: `5c9c0706b183d87a35d48dcb59bc98f51e06b54338148068692c528d0cd31ead`
- `runner-hardening-r4.log`: `c0097b52d926ea415cdd322b041614d3203f49307ab3a93a1d0c7312e5a3622a`
- `runner-reinstall-r4.log`: `7d36e5e0701aa5119a4657c891a9a2f683fead006a649d12b2f5ce26d2ed025f`
- `runner-warm-r4-check.log`: `9f30b853c475560c01bbdc101c2445d2b4e157c4f54ab3eea2d3efd57bd8b8e2`
- `warm-r4-check.log`: `f4d42e24a1e70e1f32aa8f805caa8a47989e0a44dcbf506b3a770f89f8c23f6b`
- `wpf_dump.ps1`: `ef64fccdc3ba82c8b7d57b50a093bdc4b7b40ddcb53b9c47a41bed767f7cdadf`
- `wpf_fixture.ps1`: `34b8ac1fdf9f48168798bd051e55f9ad80f508fdbc8132857b49b5ff67e9eee1`
- `wpf_probe.ps1`: `37af85c6c740bf1d92a206819c50be98acccecb51b8235602b8d9b01bea9bd9b`

Logs were copied from the VM or preserved build outputs; see each log for its
artifact hash line. Build17/build18 evidence remains in `../build17-stress/` and
`../build18-focus-fix/` and was not changed.
