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
  paragraph was updated in a separate docs-only commit after this run.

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
| Exact build18 installer install | **PASS** (setup hash/size match, uninstall build17 exit 0 and app/sidecar removed, install exit 0, both installed hashes match) | `reinstall.log`, `runner-reinstall.log` |
| Post-install warm action probe | **FAIL (harness timing, not product)**: `card-not-open` after the script's 4.2 s first-hover wait; a screenshot taken immediately after the status call showed the suggestion card open. Preserved, not hidden. | `reinstall.log` |
| Cold fresh reboot, traced start | **PASS** (boot `2026-12-26T07:57:01Z`, session 1, fixture present, procs=5, sidecar=1, exact hashes, trace written) | `cold-start.log`, `runner-cold-start.log` |
| Cold 3-action check | **3/3 PASS** (mouse Accept, UIA Fix sentence, repeated Fix + Accept; exact, closed, undo each) | `cold-check.log` |
| Cold focus restore trace | **PASS**: `focus_field cid=c2kgnxz-2 hasFocus=false ownsOverlay=True fg=721678 top=262238` at 08:05:43.449; `restore ok via=foreground attempt=0 ms=3344` at 08:05:46.804 (3418 ms main-side result, under 4200 ms budget and 6000 ms deadline). Build17's same state took 7985 ms and hit the 6000 ms deadline. | `cold-trace-uia.log`, `cold-trace.log` |
| Warmed 3-action check | **3/3 PASS** (same three actions; procs=7, fixture present) | `warmed-check.log`, `runner-warmed-check.log` |
| Mixed actions, both editors | **112/112 PASS, 0 fail, hoverMiss=0** (56/editor; 28 each Accept mouse/UIA and Fix mouse/UIA; exact + closed + undo every action) | `mixed112.log` |
| Final VM state | installed setup/asar/sidecar hashes match on VM, procs=7, sidecar=1, task Ready, state DONE, auto-logon setting restored to 0 | `final-state.log` |

Cold boot details: the VM booted to the logon screen because auto-logon was
off, so one-time test-account auto-logon was enabled, the VM was rebooted to a
fresh desktop (boot `07:57:01`), the interactive fixture was started via the
existing `PencraftFixture` task (the task is not auto-triggered after boot),
and `b18_post_reboot_start.ps1` stopped any earlier Pencraft instance, moved
old traces to `.build17-preserved` on the VM, and launched build18 with
`PENCRAFT_TRACE=1`. The final-state script runs in WinRM session 0, where the
session-1 fixture window title is not visible (`fixture=False`); fixture
presence was `True` in all session-1 cold and warm checks.

## Residual limits

- The post-install action probe logged `card-not-open` because the first card
  after reinstall opened after its fixed 4.2 s wait; the screenshot showed the
  card open, and the dedicated cold/warm checks and 112 mixed actions all
  passed. The install/uninstall/hash part of that run passed.
- DPI was not changed or re-measured in this build18 run; build17 ended at
  100% with 125% tested and 150% unsupported. Multi-monitor, Windows PowerShell
  ISE script pane, card-button keyboard activation (`NOT_SUPPORTED` by
  design; mouse/UIA pass), NuLL GitHub API 422, and build16-only suites not
  listed above were not rerun on build18. Build17 keyboard typing/undo remains
  2/2 on clean trials.
- macOS unavailable; live GTM, Cloud GitHub OAuth, Stripe checkout, Cloud
  credits, Teams billing and upstream provider calls were not exercised; no
  billing behavior was invented. No push, release, deploy or spending.

## Log hashes (sha256)

- `cold-check.log`: `e7010384dda726334532916102db5604d26b169b00684f22d1ef492d06f57841`
- `cold-start.log`: `247ac4473c639bdf74b378fdf77b20ad10a33684daba6a11f2b0919692ac33f9`
- `cold-trace.log`: `13d71888b190dc1bf0c83496971a7b6cda8a086c2dfda56b5f92f89c9b7d1095`
- `cold-trace-uia.log`: `21e2c176162f42977a70db68deac47b73bf03d35f25a2f07479e25c5a3b51df2`
- `warmed-check.log`: `8ba26c17f45c4fe408d9a9fe3a472724762f576f7ee1ca6373a67adebc0716ee`
- `mixed112.log`: `65bf4eb644bd1bace1189b9787015345c9cb8bd903974b4660b30194db2e715d`
- `reinstall.log`: `7ecff94e7eb7132c9bb9c2de3093ec63a2d2b6f9c0c32cc6b8647795970cc099`
- `final-state.log`: `46a748d86404fd158bb97811099a2e00cdf284b0b525d52d69f1e5ff970c1b81`
- `runner-cold-start.log`: `0ff904c6a6e907a285cc0dbcb2a810b21c0e18443ac6dca6bc2a3a69ea03b45c`
- `runner-cold-check.log`: `d52e2424ce5eb87364726c7ca65100829edf480341a5ed71bfe8943c1392c002`
- `runner-warmed-check.log`: `25b6fc46526feedd35d11bd7bccd207de7fc0205992cd5cc248d0bf0141b586a`
- `runner-reinstall.log`: `2c113fca27040c49a35a48b91ff78f6281ad9c38dff92f1b6f8d4baedf642609`
- `regression-old-source.log`: `57f6726c9420bb697202e3bdac2bb02b04ab7eb354b92430217d5ce760f4e63a`
- `regression-new-source.log`: `8e8dde80844805946f8bfc3b5779caec8c150935dd92beb035afb79f15ce9706`

Key harness files:

- `b18_reinstall.ps1`: `bd9e4ae3ce8dfb059d025a424be37dbdc45e384cf93b5ac0bb07ee8e092358e0`
- `b18_post_reboot_start.ps1`: `d04987873baf7fc96c484c3df1dbcfe13e389cc9b147b5e526855e7c41c4c8ab`
- `b18_post_reboot_check.ps1`: `d639e0aa185e4edaecc3f90adc896ff943fd9234612be0a7c8d4ba7ff30af132`
- `b18_warm_check.ps1`: `3a8dde7cfbf0d5719a9357ab7ff31c7e790e049bb333fbdf89b69024b9e49bc6`
- `b18_mixed112.ps1`: `94e431010e633fd4f2bc03ab7b65a9cbbcf382d3d8e9f410ff1e18937c0fb79b`
- `b18_final_state.ps1`: `54e0317134b2670a73f46e30b9228da7aadae6c23ae7da80be3f9dbcd33fd987`

Build17 evidence, including all failed and diagnostic logs, remains in
`../build17-stress/` and was not changed.
