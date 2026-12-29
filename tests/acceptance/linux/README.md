# Managed Linux acceptance runner

This directory is self-contained in the private candidate. It references only
tracked files in the same checkout, not agent-sync paths.

## Modes and exit contract

- `baseline`: frozen application source plus this test harness. Exit `3` only
  when exactly `PC-LX-ALERT-001`, `002`, `004`, `005` fail and every mandatory
  check passes. Exit `2` is explicit NON_REPRODUCTION when no checks fail. Any
  unrelated failure, missing mandatory check, or fatal error exits `1`.
- `fixed`: narrow alert successor. Exit `0` only when all mandatory checks pass
  in the verified fresh loopback-only namespace. Any failure exits `1`.
- Exit `77` means isolation capability is unavailable and the gate is NOT RUN,
  not a product result.
- `exit-classifier.mjs` is pure; `exit-classifier.test.mjs` covers the exact
  four alert IDs, zero-failure NON_REPRODUCTION, unrelated failures, fatal
  errors, extra/duplicate IDs and fixed-mode behavior. `namespace-guard.test.mjs`
  covers namespace/route/interface checks. Managed lane:
  `node --test tests/acceptance/linux/*.test.mjs`.

## Required paths

- `PENCRAFT_SOURCE`: clean checkout containing this directory.
- `PENCRAFT_PLAYWRIGHT`: directory with `node_modules/playwright` and Chromium.
- `PENCRAFT_GATE_OUT`: output directory outside the source checkout.
- `PENCRAFT_ALERT_MODE=baseline|fixed`.
- `NODE_BIN`: Node 24.13 from the managed toolchain.

## Managed network-namespace run

After provisioning source, Node, Playwright and Chromium, root invokes the
launcher with a dedicated non-root managed UID/GID:

```sh
export PENCRAFT_SOURCE=/managed/pencraft-candidate
export PENCRAFT_PLAYWRIGHT=/opt/pencraft-pw
export PENCRAFT_GATE_OUT=/managed/pencraft-gate-out
export PENCRAFT_ALERT_MODE=baseline
export NODE_BIN=/opt/node-24.13/bin/node
export PENCRAFT_RUN_UID=10001
export PENCRAFT_RUN_GID=10001
sh "$PENCRAFT_SOURCE/tests/acceptance/linux/run-netns.sh"
```

The launcher requires root/CAP_NET_ADMIN, `unshare` and `setpriv`, and uses the
separate `netns-child.sh`; no nested shell quoting. It creates a fresh network
namespace, brings up only `lo`, verifies no non-loopback interface exists, then
drops to `PENCRAFT_RUN_UID/GID`. Node independently verifies the fresh namespace
and route tables before Playwright loads or Chromium launches. Only then does
the gate launch Chromium with `chromiumSandbox:true`. There is no external probe.
Any capability failure exits `77` before the product gate; there is no host
network fallback.

## Direct runner (no offline/egress claim)

```sh
node "$PENCRAFT_SOURCE/tests/acceptance/linux/run-chromium-gate.mjs" \
  --repo "$PENCRAFT_SOURCE" \
  --playwright "$PENCRAFT_PLAYWRIGHT" \
  --out "$PENCRAFT_GATE_OUT" \
  --alert-mode baseline
```

Without `PENCRAFT_NETNS=1` and `PENCRAFT_NETNS_PROVEN=1`, the runner does not
claim an isolated namespace. `run-netns.sh` sets these only after the launcher
checks; Node still independently verifies `/proc/self/ns/net` against
`/proc/1/ns/net`, loopback-only interfaces and empty IPv4/IPv6 route tables
before Playwright loads. `ENV-004/005` are mandatory checks in the fresh
namespace. `page.route` only covers page requests and is not the egress
boundary. `ENV-002` records page-route blocks only and must not be used as an
offline claim.

## Source integrity rules

- Baseline requires only `tests/acceptance/linux/` changes relative to frozen
  `814349e...`.
- Fixed mode permits only `tests/acceptance/linux/`, `extension/content.js`,
  and `tests/extension-correction-actions.test.cjs`.
- Both modes require a clean checkout with `814349e` as an ancestor.
- Output must be outside the source checkout.
- Browser pages can reach only loopback fixture/mock bridge endpoints.

## Alert regression IDs

- `PC-LX-ALERT-001`: alert role status node is attached to Shadow DOM.
- `PC-LX-ALERT-002`: alert is connected, unhidden and has non-zero geometry.
- `PC-LX-ALERT-003`: failed stale correction preserves the external edit and
  emits no `fix_accepted` receipt (control row, must pass in both modes).
- `PC-LX-ALERT-004`: visible alert does not intersect the field or composer
  controls.
- `PC-LX-ALERT-005`: alert contains the safe failure message.

Baseline expects 001/002/004/005 to fail because `correctionAlert` is created
but not appended. The baseline exits `3` only when this exact set fails and all
other checks pass; any unrelated failure exits `1`.

## Evidence

`summary.json` records source commit/tree, baseline, alert mode, exit code,
failed IDs, extension hashes, Playwright/Chromium versions, sandbox and netns
flags, per-check results and NOT RUN entries. `failures.json` contains failed
rows; `fatal.json` is written on fatal errors. Screenshots are synthetic-only.
Do not write raw evidence into the source.