# Build20 runtime repair evidence (no-HWND identity, abandoned focus worker, native fast read-back, typing/undo)

Date: 2026-12-26 UTC. Isolated Windows 11 QEMU VM (4 vCPU, 4 GB, 1280x800,
interactive user `tester`). Base candidate
`265ba6096930fdc4ea8f5e2da6a197a0b9684c91` and the final build19r4 installer
(`d55c0ad7cc81ce853f148b0f3d483de5be19c56417afe076c22f6b2ff1422645`,
216,648,779 bytes) stay unchanged. This directory records the build20 source
repairs, the failing-before/passing-after regression, every VM run on the final
build20 installer (including failed attempts), and the site download inventory.

## Exact artifacts

All paths are relative to the workspace root. Installers are preserved under
`preserved-installers/`; build16 through build19r4 are untouched.

| Artifact | SHA-256 | Bytes |
| --- | --- | --- |
| **build20 installer (final, exact)** `preserved-installers/Pencraft-Setup-build20.exe` | `78e8af99f21a8835949c055b4f1c6b7eef27970d27fb372146dcab9d477ad94c` | 216,651,266 |
| installed `resources/pencraft-uia.exe` (sidecar 1.4.5) | `691187a64dad383d5228d8667e45e601a9c9935f0a9f6a5fb2b07bf617a98704` | 65,903,050 |
| installed `resources/app.asar` (unchanged from build19r4) | `E395318954268C28CC59791B28FA7F86ECA342A58033A462BCA6C3227F3E810D` | 2,532,248 |
| build19r4 installer (preserved, replaced on the VM) | `d55c0ad7cc81ce853f148b0f3d483de5be19c56417afe076c22f6b2ff1422645` | 216,648,779 |
| build19r4 sidecar | `4eaf3db4511d92cc12dff5f0bcff24dda2b8366aef95c25497e3f21f9fcfbd15` | 65,902,110 |

- Base candidate commit: `265ba6096930fdc4ea8f5e2da6a197a0b9684c91` (HEAD of
  `candidate/2.2.0` before this work).
- Build20 source + evidence commit:
  `5e751e3d2032e2d9d45cbfaa8d90103d6966c805` (tree
  `a9a94fc3ba9014420a803e9904486dc642b38776`, parent `265ba60...`). The
  follow-up docs-only commit records this hash here and in `MANIFEST.md`.
  Nothing was pushed to any remote.
- Build20 source changes:
  - `desktop/sidecar/PencraftUia/Program.cs` (version 1.4.5)
  - `tests/native/check-live-native.ts` (38 tests)
  - `tests/native/README.md`
- Iteration note: the first build20 rebuild (without the two test-only hooks)
  was overwritten by the final rebuild before any VM install. Only the final
  build20 above was installed and tested on the VM. All older installers
  (build16 through build19r4) and their evidence remain unchanged.
- Build log: `build20-installer-build.log` (`EXIT=0`; code signing skipped, no
  certificate configured; NSIS target Mac-Catalina guard was patched only in
  `node_modules` for the local build and restored from the original file
  afterwards, as in build19).
- Site source commit `b125a640aa74e4b031d5d25e1628a710a9d28b63`
  (`private/site-buyer-path`): no tracked change was needed; inventory below.

## Source repairs

`desktop/sidecar/PencraftUia/Program.cs` (1.4.5):

- **No-HWND identity fails closed.** `CountNoHwndCandidates` counts same-type
  enabled no-HWND controls in the foreground window when a provider reports no
  RuntimeId. `RefreshFocusLocked` logs `no-hwnd ambiguous` and stops tracking
  (`set-active` not sent, card not shown) unless exactly one candidate exists.
  A control identified only by the shared type fallback also requires
  `SameElement` (not only equal keys) before it can replace the tracked field.
- **Abandoned worker cancellation.** `WaitTestFocusGate` is a test-only hook
  (`PENCRAFT_UIA_TEST_FOCUS_GATE` file gate) that holds a focus worker like a
  hung native call. `TryRunFocusWorker` checks cancellation before and after the
  focus call, skips the call when already cancelled, never reports an abandoned
  worker as success, and releases the single-flight slot only in the worker's
  own `finally` (never while a stale worker can still mutate the field).
- **Fast native read-back for card close.** `TryReadNativeEditText` reads the
  Win32 edit text with bounded `SendMessageTimeout` (`WM_GETTEXTLENGTH` /
  `WM_GETTEXT`) right after `EM_REPLACESEL`, accepts it only when exactly equal
  to the expected canonical document, emits `EmitTextChanged` and answers
  immediately (`native_edit fast-readback`). The old fixed 110 ms sleep plus
  slow UIA read is skipped on this path; controls whose Win32 text differs from
  canonical UIA text keep the UIA read-back fallback.
- Test-only simulation hooks (inactive without the environment variables; the
  installed app and normal runs do not set them):
  - `PENCRAFT_UIA_TEST_EMPTY_RUNTIME_ID` returns an empty RuntimeId for WPF
    controls (the real WPF provider always returns a RuntimeId and
    `AutomationPeer.GetRuntimeId` is not virtual).
  - `PENCRAFT_UIA_TEST_FOCUS_GATE` holds the focus worker at a file gate.

## Regression (failing before, passing after)

Command (from `desktop/`), with the build19r4 source in `/tmp/Program.old.v145.cs`
(HEAD `Program.cs` with only the version string changed so the version test is
not the differentiator):

```
npx esbuild ../tests/native/check-live-native.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.check-live-native.mjs --log-level=warning
node scripts/.check-live-native.mjs
PENCRAFT_PROGRAM_CS=/tmp/Program.old.v145.cs node scripts/.check-live-native.mjs
```

| Source | Result | Log |
| --- | --- | --- |
| build19r4 `Program.cs` (version line normalised) | **34 passed, 4 failed** (the four new invariants fail) | `regression-old-source.log` |
| build20 `Program.cs` | **38 passed, 0 failed** | `regression-new-source.log` |

## Full suite

`node scripts/run-tests.mjs` (repository root, 2026-12-26): **18 of 18 suites
passed, exit 0**. Includes `check-versions: PASS` and
`tests/native/live-native: PASS` (38 passed, 0 failed). Log: `full-suite.log`.
`desktop`: `npm run typecheck` (`tsc --noEmit`) exit 0.

## VM results on the final exact artifact (build20)

Installed setup sha `78e8af99...7ad94c`, size 216,651,266; installed sidecar sha
`691187a6...87a98704`, size 65,903,050; asar sha `E3953189...7E810D`.
All logs below are in this directory.

| Check | Result | Evidence |
| --- | --- | --- |
| Reinstall build19r4 -> build20 | **PASS**: setup hash/size match, r4 uninstall exit 0 and app/sidecar gone, install exit 0, sidecar/asar hashes match, post-install action exact/closed/undo | `b20-reinstall.log`, `runner-reinstall-b20.log`, `b20_reinstall.ps1` |
| No-HWND ambiguity (two WPF controls, empty RuntimeId hook) and single-control fallback | **2/2 PASS**: N1 two controls `count=2 hwnds=[0,0]`, both hover attempts refused (`amb1=1 amb2=2 setActive1=0 setActive2=0 cardA=False cardB=False sidecarProcs=1`, trace `uia no-hwnd ambiguous fg=459634 type=Edit candidates=2`); N2 one control tracked via fallback identity, card at `102,145`, exact/closed/undo | `nohwnd-ambiguous-b20.log`, `runner-nohwnd-ambiguous-b20.log`, `norid-trace.log`, `norid-trace-uia.log`, `b20_nohwnd_ambiguous.ps1`, `b20_norid_fixture.ps1` |
| Abandoned worker gate (test-only focus gate) | **2/2 PASS**: G1 gate entered 1,837 ms, worker abandoned at 4,651 ms, focus failed in 44 ms, `writesDuring=0`, no `restore ok` after abandon, `lateWrites=0`, text unchanged; after release `cancelled-after-gate` 130 ms later with no focus/write; G2 recovery exact/closed/undo and `fastReadbackTrace=1` | `worker-gate-b20.log`, `runner-worker-gate-b20.log`, `worker-gate-trace.log`, `worker-gate-trace-uia.log`, `b20_worker_gate.ps1` |
| Typing and exact undo | **3/3 PASS** (`keyboard-b20.log`): Editor B and Editor A typed `keyboard undo test` exact (typed 4,350 ms / 9,858 ms, foreground/control stable), **one Ctrl+Z** cleared to `[]` (undo 102 ms / 97 ms; `emptyUndoRet=1/0`); card Accept through UIA `InvokePattern` exact/closed/undo; direct Enter on card `NOT_SUPPORTED` by design (`cardExStyle=8200008`, no-activate, button focus, card foreground). Earlier attempts are preserved: attempt 1 restored the old text because the harness cleared the editor onto the undo stack (no `EM_EMPTYUNDOBUFFER`, fixed in the harness, not the app); attempt 2 missed the hover for A1. | `keyboard-b20.log`, `keyboard-b20-attempt1.log`, `keyboard-b20-attempt2.log`, `runner-keyboard-b20.log`, `b20_keyboard.ps1` |
| Late card close (24 mixed Accept/Fix, mouse/UIA) | **24/24 PASS**: every action `exact=True closed900=True undo=True`; all 24 used `native_edit fast-readback`; trace `card:win-hide` is 37 ms min / 60 ms median / 389 ms max after the native edit (`replace sent`) | `late-close-b20.log`, `late-close-trace.log`, `late-close-trace-uia.log`, `b20_late_close.ps1` |
| Edge8 runtime suite | **8/8 PASS**, artifact line matches build20 sidecar/asar: stale typing, field switch, protected password, repeated mouse, repeated UIA, fast click, delayed action, delayed stale | `edge8-b20.log`, `runner-edge8-b20.log`, `b20_edge8.ps1` |
| Hardening suite (session 1) | **6/6 PASS**: B0 warm baseline; B1 WPF no-HWND `controlHwnd=0 rect=88,131,944x200 hover=102,145 exact/closed/undo`; B2 foreign foreground refused (`inv=[mouse-card] elapsedMs=3592 cardClosed=True edAUnchanged=True decoyUnchanged=True rejectTraced=True uia focus_field result=False`); B3 hung target bounded (`resumeMs=9682 uiaMs=556 uiaOk=[false] helperFallback=False unresponsiveProbe=True restoreElapsed=531`, text unchanged); B3b late edit refused (`replaceTimeout=True mainFail=True lateWrite=False`); B3 recovery exact/closed/undo | `hardening-b20.log`, `runner-hardening-b20.log`, `b2-trace*.log`, `b3hung-trace*.log`, `b3late-trace*.log`, `b3-trace*.log`, `b20_hardening.ps1` |
| Mixed 112 actions (56 per editor, Accept/Fix, mouse/UIA) | **110/112 PASS, 2 FAIL, hoverMiss=0**, acceptMouse=28 acceptUia=28 fixMouse=27 fixUia=27. Editor A 55/56 (i=54, Fix, UIA, `invoked=[Fix sentence (2)]`) and Editor B 55/56 (i=36, Fix, mouse), both `exact=True closed=False undo=True`: text exact and undo correct, card absent (`card=[]`) in the FAIL detail line. Trace: card window hid 302 ms (i=54) and 270 ms (i=36) after `native_edit replace sent`; the harness's 900 ms `WaitClosed` polling loop did not observe the hide (its poll/sleep overran the deadline on the loaded VM). Script and thresholds were **not** changed or loosened. Trace latency compare: replace sent -> sidecar replace done median 158 ms / max 583 ms (build19r4) vs 64 ms / 572 ms (build20); sent -> card hide median 230 ms / max 791 ms (build19r4) vs 175 ms / 757 ms (build20). | `mixed112-b20.log`, `mixed112-trace.log`, `mixed112-trace-uia.log`, `b20_mixed112.ps1` |
| Cold first launch after reboot | **PASS**: reboot (soft) at 22:06:36Z; first Pencraft launch 22:10:09Z (`fixtureBefore=True`, boot 22:06:36, session 1, `appExe=True`, sidecar hash matches build20, `procs=4 uiaProcs=1 fixture=True traceMain=255 traceUia=190`); check at 22:11:24Z: mouse-accept, UIA Fix sentence, repeated Fix+Accept, all exact/closed/undo (**3/3**) | `cold-b20-start.log`, `cold-b20-check.log`, `cold-b20-trace.log`, `cold-b20-trace-uia.log`, `runner-cold-b20-*.log`, `b20_cold_start.ps1`, `b20_cold_check.ps1` |
| Warmed check | **3/3 PASS** at 22:13:36Z, `procs=7 fixture=True`, same three actions exact/closed/undo | `warm-b20-check.log`, `warm-b20-trace.log`, `warm-b20-trace-uia.log`, `b20_cold_check.ps1` |
| DPI 125% + Notepad | DPI 125% set (`cur=1 max=1`); Notepad **3 pass, 1 not supported, hoverMiss=0**: `dpiDoc=120 dpiNotepad=120`, underline seen `dpi=120`, mouse Accept, UIA Fix sentence and repeated Fix+Accept all exact/closed/undo; card keyboard Enter `NOT_SUPPORTED` (`cardExStyle=8200008 cardNoActivate=True buttonFocus=True`). Notepad attempt 1 failed `document-not-found` on the first slow Notepad start; attempt 2 passed. DPI restored to 100% (`cur=0 max=1`). | `notepad-125-b20.log`, `notepad-125-b20-attempt1-doc-not-found.log`, `dpi-set1-b20.log`, `dpi-set0-b20.log`, `notepad125-trace*.log`, `b20_notepad125.ps1`, `b20_dpi_set1.ps1`, `b20_dpi_set0.ps1`, `dpiops.ps1` |
| Final state | Setup/asar/sidecar hashes match on disk; `autologonRestored=True`; direct registry check `AutoAdminLogon=0`, `DefaultPassword` absent | `final-state-b20.log`, `b20_final_state.ps1` |

Extra VM notes: the earlier boot in this session (21:48Z) was a recovery boot
after the cloud runner restarted and killed QEMU. The VM booted cleanly, and
the scheduled warm tests continued on the same installed build20 artifact (the
notepad run used that boot; the cold-start run above is a separate soft reboot
at 22:06:36Z). Footprint: an extra helper `b20_start_app.ps1` (start Pencraft
with tracing for the DPI run) is kept in this directory.

## Site download inventory (matches actual release assets)

- GitHub releases API: latest release is `v2.1.3` (published 2026-12-24,
  draft=false, prerelease=false). Its assets are only
  `Pencraft-Setup.exe` (216,590,550 bytes), `Pencraft-Extension.zip` (37,744),
  `Pencraft-Extension-Firefox.zip` (37,796) and their `.sha256` files. There
  are no macOS assets in the release.
- `private-site-candidate` (`private/site-buyer-path`, `b125a64`) builds with
  `npm run build` (exit 0). `dist/` and `README.md` link exactly three
  downloads, all `v2.1.3`: `Pencraft-Setup.exe`, `Pencraft-Extension.zip`,
  `Pencraft-Extension-Firefox.zip`; each matches the release API URL and
  returns HTTP 200. No `Pencraft-mac`/`.dmg` download link or asset string
  exists in `dist/` or `README.md`; the README mentions `npm run dist:mac` only
  as a build-from-source command. The site states macOS is unavailable.
- Log: `site-inventory.log` (`SITE-INVENTORY SUMMARY result=PASS`).
- v2.1.3 public release was not modified; no signing, release, deploy, live
  billing or provider changes were made.
- Site Playwright tests (`tests/site/run.mjs`) could not run: Playwright is not
  installed in this workspace (`Playwright was not found`). Only the static
  build plus the release API/asset HTTP inventory above were verified.

## Residual limits and unverified paths

- **DPI 150%: unverified.** The VM has one display path and scale indexes
  0..1 only (`info min=0 cur=1 max=1 paths=1`, 1280x800); only 100% and 125%
  are available.
- **Multi-monitor: unverified.** The VM exposes a single display path
  (`paths=1`).
- **PowerShell ISE: unverified.** ISE is not installed/available in the VM
  harness; scripts ran through Windows PowerShell 5.1 in an interactive
  scheduled task (session 1) and WinRM.
- Card direct Enter activation remains `NOT_SUPPORTED` by design (the hover
  card is `WS_EX_NOACTIVATE`; accessible activation is through the UIA
  `InvokePattern` on its buttons).
- The 2 `closed=False` rows in mixed112 are harness wait-window misses with
  the card already hidden (see table); the dedicated 24-action late-close run
  is 24/24. No timing threshold was loosened and the single-flight lock is
  never released while the worker still owns the call.
- The live site was not re-deployed, so the public website still shows the
  previous release links (`/releases/latest` pointing at v2.1.3). The
  candidate site branch is verified locally only.

## Reproduce

- Sidecar build: `npm run build:sidecar` in `desktop/` (dotnet SDK in the
  workspace home). Installer: `npm run build` then, with
  `node_modules/app-builder-lib/out/targets/nsis/NsisTarget.js` line
  `if ((0, macosVersion_1.isMacOsCatalina)()) {` temporarily changed to
  `if (true) {`, `npx electron-builder --win nsis --x64 --publish never
  -c.directories.output=release-focus`, then restore that file.
- Regression: commands in "Regression" above.
- VM: QEMU Windows 11 VM with WinRM; run scripts through the
  `PencraftStressRun` scheduled task (session 1) via
  `C:\PencraftTest\b17stress\current.ps1`; fixture window via the
  `PencraftFixture` task. VM logs are `C:\PencraftTest\logs\b20\`; traces are
  `%APPDATA%\Pencraft\trace.log` and `trace-uia.log`.

## Evidence manifest

- `SHA256SUMS` lists SHA-256 for every file in this directory except
  `README.md`, `SHA256SUMS` and `MANIFEST.md`. Verify with
  `sha256sum -c SHA256SUMS`.
- `MANIFEST.md` pins the artifact hashes, source file hashes and the evidence
  commit.
- Evidence: all logs contain synthetic fixture text only (`Teh quick brown fox
  ...`, `keyboard undo test`, decoy/Fixture names). No credentials, tokens,
  email addresses or private keys were found in the new logs; a scan of the
  whole `docs/evidence` tree found none either. The VM password appears only
  in the local WinRM helper (`/tmp`, not committed).
