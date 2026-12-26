# Build17 native Windows stress evidence

Date: 2026-12-26 UTC. Isolated Windows 11 QEMU VM (4 CPU, 4 GB, 1280x800,
interactive user `tester`).

## Exact artifacts

- Source commit tested: `13d1c046a3e70372b475b3ade8a73eaded56b382` (branch
  `candidate/2.2.0`). No native product source was changed by this stress run.
- Installer: `preserved-installers/Pencraft-Setup-build17.exe`, sha256
  `eeba2280821b04b55f10cddd54b0e2a95fd7f31d67fa9e0b6d3ea5ec8cc24a00`,
  216,645,581 bytes. This exact file was installed, uninstalled, reinstalled,
  and hash-checked on the VM.
- Installed `resources/app.asar`: `E395318954268C28CC59791B28FA7F86ECA342A58033A462BCA6C3227F3E810D`
  (matches before/after reinstall).
- Installed `resources/pencraft-uia.exe`: `9F07C64F6699D42B33209E82C6185AD3EDD9221946A907A28A04811FDE553051`
  (matches before/after reinstall; 65,898,275 bytes).

## Final results

| Suite | Result | Evidence |
| --- | --- | --- |
| Specials | **6/6 PASS, 0 fail** | `specials.log` |
| Mixed actions, both editors | **112/112 PASS, 0 fail, hoverMiss=0** (56/editor; 28 each Accept mouse/UIA and Fix mouse/UIA) | `mixed112.log` |
| UIA sequences | **28/28 PASS, 0 fail, hoverMiss=0** | `uia28.log` |
| Edge cases | **8/8 PASS** (stale typing, field switch, password, repeated mouse/UIA, fast click, delayed, delayed stale) | `edge8.log` |
| Restart | **2/2 cycles PASS**; one-step undo exact in both | `restart.log` |
| Uninstall/reinstall | **PASS**; setup hash match, app and sidecar removed, install exit 0, both installed hashes match, post-install action exact + closed + undo | `reinstall.log` |
| Post-reboot start | **PASS** after boot 05:46:59; app procs=4, sidecar=1, fixture=True, sidecar hash match | `post-reboot-start.log` |
| Post-reboot actions (clean warmed run) | **3/3 PASS** (mouse Accept, UIA Fix sentence, repeated Fix + Accept; all exact, closed, undo) | `post-reboot-check.log` |
| Notepad at 125% (app restarted at 125%) | **3/3 PASS, 0 fail, 1 NOT_SUPPORTED by design, hoverMiss=0**; `dpiDoc=120`, `dpiNotepad=120` | `notepad-125.log` |
| Keyboard/card checks | Clean-app + clean-fixture typing/undo **2/2 PASS** (`typedExact=True`, one Ctrl+Z cleared); card button keyboard activation **NOT_SUPPORTED** (`cardExStyle=08200008`, no-activate) | `ku-probe.log`, `keyboard.log`, `ktype*.log`, `kprobe.log` |
| DPI capability | 125% tested; 150% not supported (max step 1); restored to 100% (`cur=0`, fresh dpi=96); 1 adapter, 1 monitor | `dpi-*.log` |

Final VM state at 06:44:31 UTC (boot 05:46:59), captured in
`final-state.log`: installed app and sidecar hashes match, 5 Pencraft
processes, 1 sidecar, fixture present, explorer present, 1 adapter / 1 monitor,
`cur=0`, fresh dpi=96, display 1280x800. The log's `task=Running` line is
because the capture script runs inside that task; after it completed, WinRM
showed task `Ready`, state `DONE`, procs=5, sidecar=1.

## Failures, investigations, and residual findings

1. **Early mixed/UIA failures under heavy harness UIA polling.** The first
   mixed attempt was 105 pass / 7 fail, the first UIA attempt 26 pass / 2 fail.
   Traces (`trace-mixed-attempt2.log`, `trace-uia-mixed-attempt2.log`,
   `trace-specials.log`, `trace-uia-specials.log`) show `get_span_rects`
   exceeding the app's 2500 ms timeout and retry budget while the harness
   polled UIA concurrently, leaving underlines hidden until the next edit.
   Final clean runs used faster Win32 text reads, clipboard setup paste,
   longer waits, and no trace; behavioral assertions were unchanged. All
   attempts are preserved.
2. **Post-reboot cold start and trace run.**
   - Boot 05:31:17: `post-reboot-start-boot0531.log` shows the app started
     (procs=4, sidecar=1, fixture=True). The runner was restarted by the
     infrastructure at 05:45:40 and stopped the VM before the action check
     completed; no check file from that boot exists.
   - The same VM image was cold-booted again (boot 05:46:59). A first cold
     check at 05:55:48 returned 0/3 with `detail=card-not-open`; that log was
     overwritten before it was copied and is not preserved as a file.
   - Trace run at 06:03:32 (`post-reboot-check-trace.log`): **2/3 PASS**.
     Mouse Accept and repeated Fix+Accept passed. The UIA Fix sentence click
     failed with `exact=False closed=False`. The trace shows the click arrived
     at 06:04:24.640, `focus_field` found the card owned foreground
     (`fg=262978`), and the sidecar's `RestoreFieldFocus` took **7,985 ms**
     (`restore ok after=0` at 06:04:32.749) because `Element.SetFocus()` was
     slow; the app's 6,000 ms focus timeout fired at 06:04:32.322
     (`focus:uia-error`), and the 9 s PowerShell fallback also failed. The
     sidecar did restore focus, just after the app had already rejected the
     action. Evidence: `trace-postreboot.log`, `trace-uia-postreboot.log`.
   - Clean warmed run at 06:09:57 (`post-reboot-check.log`): **3/3 PASS**.
   - **Residual build17 robustness finding:** the first UIA card activation
     after a cold app start can exceed the 6 s field-focus timeout while the
     sidecar restores focus from the no-activate card. Later restores in the
     same run took 0.5–1.9 s. No native source fix or rebuilt installer is
     included here (no `desktop/node_modules` or NSIS toolchain in this
     workspace); the exact shipped build17 installer still has this behavior.
3. **Keyboard typing undo: clean trials pass; earlier fixture-state failures
   are preserved.** `keyboard.log` typed exact but eight Ctrl+Z presses did
   not clear the text (`typing_result=FAIL`); `kprobe.log` shows Ctrl+Z
   toggled between the previous field text and the typed text because the
   setup clear was on the undo stack. `ktype-attempt1.log` delivered 17 of 18
   characters (last char dropped by VM input) and one Ctrl+Z cleared the
   field; `ktype.log` (typed in two SendInput chunks into a fixture restarted
   while the old app kept running) delivered the exact 18-character text but
   four Ctrl+Z presses left it unchanged. To resolve this,
   `ku_once.ps1` ran two trials with a fresh Pencraft restart and a fresh
   fixture with empty Editor B, sending each key with 130 ms spacing. Both
   trials: `typedExact=True`, and one Ctrl+Z cleared the field to empty
   (`ku-probe.log`: run 1 PASS, run 2 PASS). The earlier failed sequence was
   not reproduced with a clean app and clean fixture; the controlled runs show
   typing undo works on build17. Mixed (112/112), UIA (28/28) and edge (8/8)
   card-action undo assertions also all passed via Ctrl+Z. Card button
   activation with Enter is **NOT_SUPPORTED by design** (`WS_EX_NOACTIVATE`,
   `cardExStyle=0x8200008`), observed consistently in `keyboard.log` and
   `notepad-125.log`. Two early orchestration attempts could not create a new
   fixture window from inside the runner task (`fixture-not-found`);
   `ku-probe-attempt2.log` is kept (the first attempt's log was not fetched),
   and the working trials used the fixture launched by the external task.
4. **125% Notepad first attempt with an app started at 100%.** After
   `dpi_set1`, Notepad reported `dpiDoc=120`, `dpiNotepad=120`, but the
   Pencraft process running from before the scale change did not show
   underlines (`notepad-125-attempt1-oldapp.log`, FAIL
   `underline-not-seen`). After restarting Pencraft at 125%, the full Notepad
   run passed 3/3 with `hoverMiss=0` (`notepad-125.log`).
5. **DPI wrapper argument bug.** The first `dpi_set1.ps1` run logged
   `DPI unknown set 1` because PowerShell split `set,1` into two arguments.
   The wrappers now pass `-Cmd 'set,1'`/`'set,2'`/`'set,0'`; the failed log
   is kept as `dpi-set1-attempt1-badarg.log`. The helper's fresh-process
   `GetDpiForSystem` can lag one run after a scale change (`dpi-set0.log`
   prints 120 while `cur=0`); a later `dpi_info.ps1` shows `dpi=96 cur=0`
   (`dpi-info.log`), and Notepad's `dpiDoc=120` is the authoritative 125%
   evidence.
6. **DPI capability limits.** `dpi-set2.log` requested relative=2 (150%):
   DisplayConfig returned `cur=2 max=1` and the DPI stayed 120, so 150% is
   **NOT SUPPORTED** by this VM display (only 1280x800 mode). With one
   adapter and one monitor (`paths=1`), multi-monitor is **NOT SUPPORTED**.
   125% is tested. Final state restored to 100%.

## Log hashes (sha256)

Final / referenced logs:

- `specials.log`: `916e661674b21306cac68cdf32df62fe0e3cd3bc7128aa2562f4f09b214278ea`
- `mixed112.log`: `d9b0fb03cf45c47eee3d4cae919c18e7c92ff5f234aa61873d2939ded88e82ee`
- `uia28.log`: `cfa5bf2e8968b2d16cc0f77ede87b6c0aa2ee23de496305197909d4a82f95685`
- `edge8.log`: `16b780cec1a3dbca12e9b46ec0bc6a3a077db4ae8c84cea7c4c5f42e038fcbfd`
- `keyboard.log`: `662fa26b24e4d6527783795f3263313f46b319db99383dfb2b4f3e16f2b3b8c4`
- `ktype-attempt1.log`: `94943d5887bdb371ba68d6665b5e89d06bd0708a84d8afcec95c8a57836619c1`
- `ktype.log`: `ebf7391feaf9e512e5c25df07c4993f8297bb32fd0536e894532be328637ffa6`
- `kprobe.log`: `02cfbe4174cf76659014347daf905435c72bfa88dedaf2edb8de92ad3a5c15e1`
- `restart.log`: `1d9039fda104248e8c2c30efd0d729608e1c0cb3b4af561bc7a9422da8f0aba2`
- `reinstall.log`: `9d6cbc6181036161ff5b34ed426f3164ea553cbeb619f93afdb5e66ea06d211d`
- `post-reboot-start.log`: `ef124926f7b64cccb5e3ec924723830bd2a46fa3ed0531a1ee74a86f4fafcea4`
- `post-reboot-start-boot0531.log`: `bc20cfe1dcd2f5589e4d1744dfc4381751c40f25ec58005b7b85ec5a4afefcd5`
- `post-reboot-check.log`: `139fc1a2b5715e1f0a228e3844b44f1801e2b6c3f8efb17a08d4638fa1c58026`
- `post-reboot-check-trace.log`: `287e20697f957d6a22b50afb1318ff54c7587dbd9d5ec6acc1308233ebcc6995`
- `trace-postreboot.log`: `fce19f38842a91d2a90e5fb60fa3cf77b50274dcaf73fa7f4cdf5a155328783f`
- `trace-uia-postreboot.log`: `e6c4f95ff53825ab326ba74e2c2b39e85431e7731e1240dc3efb9bf2ba045e88`
- `dpi-info-initial.log`: `cc2e0ea16fdad76678ab4eec515bcae97216ac8c2c7d3ea96e8cb029d9718b2b`
- `dpi-info.log`: `3ec4d45e3007345e20453e2e34b11dd063d2aa908046cdeebd5763b29e2ecdbc`
- `dpi-set1-attempt1-badarg.log`: `c56f5390870612174f591156936a3e16c83282af5bdbf8def789e829701228a4`
- `dpi-set1.log`: `e1f4c187f2424093447c4dc500caea320880e6a534d1d4c552e8c15f8836a7bf`
- `dpi-set2.log`: `3c6f52e39c1ae971b49d55bc08d2aa606e9ca255840ac9dae1e1f372fa81e495`
- `dpi-set0.log`: `60a40e37501dccc891eac5c01111f9e3bb262818696e67ce8536923620c5a79b`
- `notepad-125-attempt1-oldapp.log`: `fcf0008d6797d52efffeb28630b08e41ef03af991db03d288be8c94e78749269`
- `notepad-125.log`: `6214bd39a73de8010566b362011d22f868501784fa04416214ebf01a5a40eca1`
- `ku-probe.log`: `9d0985b3df7d9d79fd7a4151c6791ad9448f0d4f2933d7feb6e22bee22fc03bf`
- `ku-probe-attempt2.log`: `9d680286bff67b2112b9722893bbe44e048afc1d3997c733d655ae92c8468fb4`
- `final-state.log`: `f714294d81ff764129ba7849c111dc48bb017fd2eb47b6e171b3b97801886b24`

Preserved earlier failures: `mixed112-attempt1.log` (`1afdb1d4…`),
`mixed112-attempt2-partial.log` (`f162f421…`),
`mixed112-attempt3-partial.log` (`c8f33b65…`),
`mixed112-attempt4-setupfail.log` (`35c2b7f8…`),
`uia28-attempt1.log` (`700f067b…`), `specials-attempt1.log`
(`62de6022…`), `specials-trace-run.log` (`bc82f3d9…`).

Key harness files: `b17common.ps1`
`aca9be000f98d2026f44c8db2f50edb4cdb1a254da1a4ed47d2fc7d4f995e14b`,
`mixed112.ps1` `03315a74…`, `uia28.ps1` `c839523c…`, `specials.ps1`
`0a88c00c…`, `edge8.ps1` `5b62d9bb…`, `restart.ps1` `ca8c3f21…`,
`reinstall.ps1` `3e4c476f…`, `post_reboot_check.ps1` `30397cd0…`,
`notepad125.ps1` `b059061b…`, `dpiops.ps1` `334da9ce…`, `ku_once.ps1`
`02b82f9658d457e853202f75821b88a4eee617d57c844bebfa74c98c7b9e127e`,
`ku_probe.ps1` `02913ffa9621a007f7300d928713a1c788de38e79a99059c416607f6f276a4a7`,
`final_verify.ps1` `42b62e587666d183e69978c3278a2c091ba161407f39e0b52c0406d60734ca03`.

## Related documents not changed

- `private-site-candidate/docs/evidence/site-candidate/README.md` contains a
  native-limitations paragraph written before this stress run (it points to
  `fixed-build17/` and says build16-only suites were not rerun on build17).
  This file and commit `2bd161d9e15c2cd4e507112a50c240109aa10bf8` supersede
  that paragraph for build17 native status. Site commit
  `5b3537c0bb9610e607f74b317bf2230f63baaabe` was preserved unchanged.
- `pencraft-private/LICENSING.md` at source commit
  `13d1c046a3e70372b475b3ade8a73eaded56b382` lists Pencraft Cloud and Pencraft
  Teams as `Planned`, while the hosted licensing page describes Cloud credits
  with GitHub/Stripe and Teams commercial licensing as optional paid
  offerings. Align the wording in a future authorized change; the site commit
  was not modified here.

## Out of scope / not done here

- No native product fix, no rebuilt installer; build17 installer is
  unchanged.
- No site change after `5b3537c0bb9610e607f74b317bf2230f63baaabe`; live site
  not deployed, no push/merge, no spending.
- macOS unavailable; live GTM/Cloud/Stripe/provider calls not exercised on a
  candidate deploy; PowerShell ISE script pane unsupported (not rerun here).
