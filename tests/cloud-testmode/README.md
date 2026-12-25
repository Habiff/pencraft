# Cloud local test-mode harness

Offline, synthetic, end-to-end checks for Pencraft Cloud billing flows. This is
**not** a Stripe-hosted test-mode run: it uses no Stripe account, no Stripe test
keys, no GitHub app, no deployed Worker and no D1 database. Every fixture value
in these files is synthetic.

## Run

From the repository root (needs Node.js 24+, `openssl` in PATH and installed
`desktop/node_modules` for esbuild):

```sh
node tests/cloud-testmode/run.mjs
```

Exit code 0 means every check passed. The runner prints each check, findings
and documented limits, then a pass count.

## What it exercises

- **Worker over loopback HTTPS.** `cloud/worker.mjs` is imported unchanged and
  its `fetch` handler receives real HTTPS requests through a local Node TLS
  server. `PUBLIC_ORIGIN` is the loopback HTTPS origin.
- **D1 stand-in.** `node:sqlite` (`DatabaseSync`) with `cloud/migrations/0001_cloud.sql`
  and `cloud/migrations/0002_billing_reversals.sql`, wrapped in the same D1
  `prepare/bind/run/first/batch` shape the Worker uses. `F1`–`F2` also open a
  database with only `0001` and then apply `0002` to test the upgrade path.
- **Fake external services on loopback.** An HTTP server on `127.0.0.1`
  implements the Stripe API endpoints the Worker calls (`GET /v1/account`,
  `POST /v1/checkout/sessions`) and the GitHub OAuth/profile endpoints
  (`POST /login/oauth/access_token`, `GET /user`). A `fetch` shim rewrites only
  `api.stripe.com`, `github.com` and `api.github.com` to that server and throws
  for every other non-loopback host, so no real network request is made.
- **Fake AI upstream over loopback HTTPS.** A second local TLS server answers
  `POST /v1/chat/completions` with chosen token usage or failure modes to test
  reservation, settlement and release.
- **Real desktop Cloud client.** `desktop/electron/cloud.ts` is bundled with
  the repository's esbuild, with `electron` aliased to `electron-stub.mjs`
  (records `shell.openExternal` URLs). It talks over TLS to the loopback Worker
  and to a second loopback HTTPS fixture that returns bad checkout URLs.
- **Signed webhooks.** Stripe-style `Stripe-Signature: t=...,v1=...` HMAC-SHA256
  headers are computed in the test with the synthetic webhook fixture secret.

The runner generates a temporary local CA and localhost certificate with
`openssl` in its parent process, then re-runs itself with
`NODE_EXTRA_CA_CERTS` set so Node's fetch trusts the loopback TLS servers. The
temporary files are deleted afterwards.

## Files

| File | Purpose |
| --- | --- |
| `run.mjs` | TLS bootstrap, checks A1–Z1 and summary |
| `harness.mjs` | SQLite/D1 adapter, migrations, HTTPS Worker server, fake upstream, fetch shim, webhook signer |
| `fake-external.mjs` | Loopback fake Stripe + GitHub HTTP server and synthetic fixtures |
| `electron-stub.mjs` | Electron `shell` stand-in for the desktop client bundle |

## Limits

This harness proves the Worker handler, ledger triggers, migration upgrade path,
signature validation, redaction and desktop client logic against synthetic
inputs in this Linux environment. It does **not** prove the deployed Worker,
real D1, real Stripe Checkout in Stripe test mode (hosted page, test card, real
webhook delivery, Dashboard refunds/disputes), real GitHub OAuth or a live AI
provider. See `docs/evidence/cloud-test-mode.md`.
