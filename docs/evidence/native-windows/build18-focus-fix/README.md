# Build18 cold-start focus fix evidence

Date: 2026-12-26 UTC. Isolated Windows 11 QEMU VM (4 CPU, 4 GB, 1280x800,
interactive user `tester`). Build17, its logs, and the site source commit were
preserved; this directory records the focused fix and rebuilt exact installer.

## Exact artifacts

- Source fix commit: `12589b6986323f0d29b8c0edd8a8f6e7934b384d` on
  `candidate/2.2.0` (local only, not pushed). It follows LICENSING docs commit
  `8b591202ad1b653be97b372300c95da32541f15c` and build17 source
  `13d1c046a3e70372b475b3ade8a73eaded56b382`.
- Build17 installer preserved unchanged at
  `preserved-installers/Pencraft-Setup-build17.exe`, sha256
  `eeba2280821b04b55f10cddd54b0e2a95fd7f31d67fa9e0b6d3ea5ec8cc24a00`
  (216,645,581 bytes).
- Rebuilt build18 installer:
  `preserved-installers/Pencraft-Setup-build18.exe`, sha256
  `759fa671ad9795776f1e8a397d984b6bc20dd8325ea0b53c772b08763eef3946`,
  216,648,699 bytes. This exact file was hash-checked on the VM before
  installation (`C:\PencraftTest\b18\Pencraft-Setup-build18.exe`).
- Installed `resources/app.asar`: `E395318954268C28CC59791B28FA7F86ECA342A58033A462BCA6C3227F3E810D`
  (2,532,248 bytes), identical to build17.
- Installed `resources/pencraft-uia.exe`: `0268BE8D43927B78BFC0A4D45D353A7627D24A1FDDD5DC986EB71E47CB334529`
  (65,899,577 bytes), identical to the rebuilt `desktop/resources/pencraft-uia.exe`
  and installed build18 resources.
- Site source commit preserved at
  `5b3537c0bb9610e607f74b317bf2230f63baaabe`; its stale native evidence README
  paragraph was updated in separate docs-only commits after this run.

## Fix summary

- `desktop/sidecar/PencraftUia/Program.cs`: replaced the unbounded UIA
  `Element.SetFocus()` restore with a deterministic bounded restore
  (`FocusRestoreBudgetMs = 4200`, max 3 attempts): foreground activation
  readiness first, then attach to the target control's UI thread and call
  Win32 `SetFocus`; UIA `SetFocus` is a bounded background-thread fallback only
  when the control has no HWND. The app's 6000 ms timeout is unchanged.
- Restore checks field identity, owning process, top-level HWND, control HWND
  and root window, and refuses non-owned foreground or changed targets. On
  timeout it fails closed (`focus_failed`) and never types into a different
  field. `FieldFocusOkForEdit` now requires real field focus or a transition
  that keeps the field; overlay focus no longer permits typing. Target and
  focus checks are repeated inside `TryNativeEditReplace` before
  `EM_GETSEL`/`EM_REPLACESEL`.
- Regression in `tests/native/check-live-native.ts` with a test-only
  `PENCRAFT_PROGRAM_CS` override: build17 source gives **27 passed, 3 failed**
  (`regression-old-source.log`); fixed source gives **30 passed, 0 failed**
  (`regression-new-source.log`).

## Build toolchain recovery

Only the existing cloud VM toolchain was reused; no paid or new PC was used.
.NET SDK 8.0.428 was installed under `$HOME/.dotnet` via `dotnet-install`,
dependencies were installed from the lockfile (`npm ci`), Electron 45.8.2 was
installed via `node node_modules/electron/install.js`, and electron-builder
26.18.0 was used. The Wine 11 bundle was broken on this host (missing
`libunwind.so.8`, then pruned builtin PE directories with nonexistent
`kernel32.dll`), so the ignored local `NsisTarget.js` was temporarily patched
to use the built-in pure-JS `UninstallerReader` on Linux; the original file was
restored after the build. `npm run typecheck`, `npm run build` and
`npm run pack:extension` passed (exit 0).

## VM results

| Check | Result | Evidence |
| --- | --- | --- |
| Exact build18 installer install/uninstall, attempt 1 | Setup hash/size match, uninstall build17 exit 0 and app/sidecar removed, install exit 0, hashes match; post-install action probe logged `card-not-open` after its fixed 4.2 s hover wait. Immediately after the status call, a screenshot showed the card open (`reinstall-attempt1-card-open.png`). Preserved. | `reinstall-attempt1-card-not-open.log`, `runner-reinstall-attempt1.log`, `reinstall-attempt1-card-open.png` |
| Exact build18 installer install/uninstall, attempt 2 | **PASS**: setup hash/size match, uninstall exit 0 and app/sidecar gone, install exit 0, installed hashes match, post-install action exact + closed + undo (`procs=4`) with an 8 s first-hover wait | `reinstall-attempt2.log`, `runner-reinstall-attempt2.log`, `b18_reinstall_attempt2.ps1` |
| Cold boot attempt 1 (boot `07:57:01Z`) | First launch at 08:01:28 lacked the fixture (`fixtureBefore=False`, `fixture=False`; its start log was overwritten by the relaunch, not preserved). After starting the fixture task, relaunch at 08:03:55 had `procs=5`, `uiaProcs=1`, fixture True; check 08:05:19 was **3/3 PASS**; trace `c2kgnxz-2` had `hasFocus=false ownsOverlay=True fg=721678 top=262238` and `restore ok via=foreground attempt=0 ms=3344` (main 3418 ms, under 4200/6000). | `cold-start.log`, `cold-check.log`, `runner-cold-start.log`, `runner-cold-check.log`, `cold-trace.log`, `cold-trace-uia.log` |
| Clean fresh boot, first launch with fixture ready (boot `08:30:08Z`) | **PASS**: before launch `PRE procs=0`, fixture started before the first Pencraft launch; `fixtureBefore=True`, `procs=4`, `uiaProcs=1`, exact sidecar hash, trace written. Cold check 08:39:38 **3/3 PASS**. Trace `cpjb96a-2`: `hasFocus=false ownsOverlay=True fg=66446 top=328296` at 08:39:57.828; `restore ok via=foreground attempt=0 ms=1406` (main 1425 ms); next restore 203 ms. | `cold-first-launch-start.log`, `cold-first-launch-check.log`, `runner-cold-first-launch-start.log`, `runner-cold-first-launch-check.log`, `cold-first-launch-trace.log`, `cold-first-launch-trace-uia.log` |
| Warmed 3-action checks | **3/3 PASS** on boot `07:57:01` at 08:07:22 (`procs=7`, fixture True) and again on boot `08:30:08` at 08:43:34 (`procs=7`, fixture True); exact, closed, undo each | `warmed-check.log`, `runner-warmed-check.log`, `warmed-first-launch-check.log`, `runner-warmed-first-launch-check.log` |
| Runtime edge suite | **8/8 PASS**: E1 stale typing, E2 field switch (A unchanged, B exact, undo B), E3 protected password (no underline/card), E4/E5 repeated mouse/UIA, E6 fast click, E7 delayed action, E8 delayed stale | `edge8.log`, `runner-edge8.log`, `b18_edge8.ps1` |
| Mixed actions, both editors | **112/112 PASS, 0 fail, hoverMiss=0** (56/editor; 28 each Accept mouse/UIA and Fix mouse/UIA; exact + closed + undo every action) | `mixed112.log` |
| Final VM state | On boot `08:30:08` at 08:44:49: installed setup/asar/sidecar hashes match, procs=7, sidecar=1, task Ready, state DONE, auto-logon restored to 0 | `final-state-clean-boot.log`, `final-state-attempt1.log` |

Boot notes: auto-logon was off on the first reboot, so one-time test-account
auto-logon was enabled and the VM rebooted twice. The fixture task
(`PencraftFixture`) is not auto-triggered after boot; on the clean boot it was
started before the first Pencraft launch (`PRE procs=0`). `b18_final_state.ps1`
runs in WinRM session 0, where the session-1 fixture window title is not
visible (`fixture=False`); fixture presence was True in every session-1 cold,
warm and edge run. AutoAdminLogon was restored to `0` after testing.

## Residual limits

- The first post-install action probe hit `card-not-open` at its fixed 4.2 s
  first-hover wait; attempt 2 with an 8 s first-hover wait passed, and the
  dedicated cold/warm/mixed/edge runs passed. Both attempts are preserved.
- The first fixture-less cold launch log was overwritten by the relaunch and
  is noted rather than recoverable; the clean-boot first-launch run above is
  the primary cold evidence and had no earlier Pencraft process.
- Runtime tests cover stale typing, field switch, password protection,
  repeated/fast/delayed actions, bounded foreground restores, and exact
  installed artifact behavior. A live forced 4.2 s restore-timeout case, live
  wrong-target refusal on the new guard, and the no-HWND UIA fallback were not
  induced at runtime; those are covered only by source-level regression
  assertions. The background UIA fallback wait is bounded, though its worker
  thread is not cancelled after a timeout.
- DPI was not changed or re-measured in build18; build17 ended at 100% with
  125% tested and 150% unsupported. Multi-monitor, Windows PowerShell ISE
  script pane, card-button keyboard activation (`NOT_SUPPORTED` by design;
  mouse/UIA pass), NuLL GitHub API 422, and build16-only suites not listed
  above (specials, UIA 28, restart, Notepad 125%, keyboard, DPI) were not rerun
  on build18. Build17 keyboard typing/undo remains 2/2 on clean trials.
- macOS unavailable; live GTM, Cloud GitHub OAuth, Stripe checkout, Cloud
  credits, Teams billing and upstream provider calls were not exercised; no
  billing behavior was invented. No push, release, deploy or spending.

## Log hashes (sha256)

- `cold-check.log`: `e7010384dda726334532916102db5604d26b169b00684f22d1ef492d06f57841`
- `cold-start.log`: `247ac4473c639bdf74b378fdf77b20ad10a33684daba6a11f2b0919692ac33f9`
- `cold-trace.log`: `13d71888b190dc1bf0c83496971a7b6cda8a086c2dfda56b5f92f89c9b7d1095`
- `cold-trace-uia.log`: `21e2c176162f42977a70db68deac47b73bf03d35f25a2f07479e25c5a3b51df2`
- `cold-first-launch-check.log`: `d1057f942e971cc244376fed7a3403b0a4b227aacfd70e7f7517d2a209be5a25`
- `cold-first-launch-start.log`: `ab224ec82290395a1fa773edc58025936ecb020237ee0db94fd598f035f9aca3`
- `cold-first-launch-trace.log`: `68abb9989fc4c6daee9cda8aaa6460dd0d44fa4312aef80c82ff7388b989d407`
- `cold-first-launch-trace-uia.log`: `f4454082638c8ed88e10c83cd1de653361c6b7c36683b28e7444d0b54f874a3b`
- `warmed-check.log`: `8ba26c17f45c4fe408d9a9fe3a472724762f576f7ee1ca6373a67adebc0716ee`
- `warmed-first-launch-check.log`: `3bdc639c2e005861fc866a991750470be1ca0073f55a3f6c0bcce7bbf85c3ff6`
- `edge8.log`: `c510ebfb0b4220e0f1ac13ae3e459da40f98ef7641222eaa8b13097122fe4f6a`
- `mixed112.log`: `65bf4eb644bd1bace1189b9787015345c9cb8bd903974b4660b30194db2e715d`
- `reinstall.log`: `7ecff94e7eb7132c9bb9c2de3093ec63a2d2b6f9c0c32cc6b8647795970cc099`
- `reinstall-attempt1-card-not-open.log`: `7ecff94e7eb7132c9bb9c2de3093ec63a2d2b6f9c0c32cc6b8647795970cc099`
- `reinstall-attempt1-card-open.png`: `7c53a259ce37d12f25ff21e82dc75023567c33b403f886b4ad582f9885299612`
- `reinstall-attempt2.log`: `02bb6dbfc1a70e26652e5bc0b8934d65b86aa3137c5ddc77d771555c301ba6b6`
- `final-state.log`: `46a748d86404fd158bb97811099a2e00cdf284b0b525d52d69f1e5ff970c1b81`
- `final-state-attempt1.log`: `46a748d86404fd158bb97811099a2e00cdf284b0b525d52d69f1e5ff970c1b81`
- `final-state-clean-boot.log`: `b3672f8c341c5b8bc9aeec9bcc36fc5b899a21da40420248bb4cd7d2733e8dc3`
- `runner-cold-start.log`: `0ff904c6a6e907a285cc0dbcb2a810b21c0e18443ac6dca6bc2a3a69ea03b45c`
- `runner-cold-check.log`: `d52e2424ce5eb87364726c7ca65100829edf480341a5ed71bfe8943c1392c002`
- `runner-cold-first-launch-start.log`: `51b5e4d08aef590ac44a6bb2f74aef4251ad7934a6ccb0a2670feea74404e4fc`
- `runner-cold-first-launch-check.log`: `1179e5198fce3e4b70f1eda3df70d626856dd24cdef8093c995b526c2d19cc3c`
- `runner-warmed-check.log`: `25b6fc46526feedd35d11bd7bccd207de7fc0205992cd5cc248d0bf0141b586a`
- `runner-warmed-first-launch-check.log`: `cc86c7c3cb92fd7ef0be536f031f4a750dd81e8e421a85afe2b7e4e78dbff233`
- `runner-edge8.log`: `0c90dea9cfabe66bfa8b3b829e9680c77771477e6a0bf6bbab98ce55daee5863`
- `runner-reinstall.log`: `2c113fca27040c49a35a48b91ff78f6281ad9c38dff92f1b6f8d4baedf642609`
- `runner-reinstall-attempt1.log`: `2c113fca27040c49a35a48b91ff78f6281ad9c38dff92f1b6f8d4baedf642609`
- `runner-reinstall-attempt2.log`: `e620eee9695d0ae7133d8f4225e993298537553ecc4dfcca9d96dc5907487532`
- `regression-old-source.log`: `57f6726c9420bb697202e3bdac2bb02b04ab7eb354b92430217d5ce760f4e63a`
- `regression-new-source.log`: `8e8dde80844805946f8bfc3b5779caec8c150935dd92beb035afb79f15ce9706`

The runner hashes above were checked against the fetched files; see the
committed log files for any runner log not listed.

Key harness files:

- `b18_reinstall.ps1`: `bd9e4ae3ce8dfb059d025a424be37dbdc45e384cf93b5ac0bb07ee8e092358e0`
- `b18_reinstall_attempt2.ps1`: `2a47c354cb257ad2e24382805b4314fdd57abbd6019bf24cb5a6ff75cfe22235`
- `b18_post_reboot_start.ps1`: `d04987873baf7fc96c484c3df1dbcfe13e389cc9b147b5e526855e7c41c4c8ab`
- `b18_post_reboot_check.ps1`: `d639e0aa185e4edaecc3f90adc896ff943fd9234612be0a7c8d4ba7ff30af132`
- `b18_warm_check.ps1`: `3a8dde7cfbf0d5719a9357ab7ff31c7e790e049bb333fbdf89b69024b9e49bc6`
- `b18_mixed112.ps1`: `94e431010e633fd4f2bc03ab7b65a9cbbcf382d3d8e9f410ff1e18937c0fb79b`
- `b18_edge8.ps1`: `9793a15453dbc7bb0a06017c7f8dc0383c446ffe37e3d79cb797243647f17d91`
- `b18_final_state.ps1`: `54e0317134b2670a73f46e30b9228da7aadae6c23ae7da80be3f9dbcd33fd987`

Build17 evidence, including all failed and diagnostic logs, remains in
`../build17-stress/` and was not changed.
