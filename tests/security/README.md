# Security and privacy checks

Focused checks added in the private 2.2.0 candidate for the P5 plan items
(credentials, network egress, provider/Cloud logging and the desktop Cloud
client). Everything here uses synthetic canaries and mocked endpoints. No
request goes to GitHub, Stripe, an AI provider or the deployed Pencraft Cloud
Worker.

## Files

| File | What it checks |
| --- | --- |
| `cloud-logging.test.mjs` | Cloud worker error paths never write provider bodies, prompts, keys, tokens, OAuth codes or Stripe error messages to logs or responses that are affected by them. Uses in-memory SQLite and a mocked `fetch`. |
| `egress.test.ts` | Built-in English and bundled-pack spelling checks produce real suggestions with zero network calls (harper.js loads its embedded WASM from a `data:` URL). Unsupported-language text returns a fallback note without network. AI writing and chat requests go only to a loopback mock and respect the 8,000/1,800 character writing caps, 6,000/1,500 character chat context caps, and 12/6 turn limits; tail canaries beyond a cap never reach the provider. |
| `cloud-desktop.test.ts` | Desktop Cloud client: strict HTTPS origin parsing, default production origin and `off`, account/checkout request shape, response validation, checkout opens only `https://checkout.stripe.com` URLs, and sign-in PKCE polling/failure handling. Runs against `electron-stub.mjs`; no Electron window, shell or real network. |
| `electron-stub.mjs` | Test-only stand-in for Electron's `shell` module. Not used by the app build. |
| `../desktop/scripts/check-credentials.ts` | Credential migration checks (see below). Lives in `desktop/scripts/` so it runs with the desktop test tooling. |

The credential migration checks cover: strict legacy `b64:` decoding; no-op
for missing files, non-secret fields and already-encrypted values; one-time
upgrade of `custom.apiKeyEnc`, `account.accessTokenEnc` and
`account.refreshTokenEnc`; owner-only file mode; no temp file left behind; no
plaintext or canary on disk or in logs; unchanged bytes when the keychain is
unavailable, canEncrypt throws, or encryption fails partway; malformed values
skipped; corrupt JSON reported, not rewritten.

## Run

From the repository root:

```sh
# Cloud logging hygiene (3 tests)
node --test tests/security/cloud-logging.test.mjs
```

From `desktop/` (so `harper.js` resolves and `resources/` is found):

```sh
# Desktop Cloud client checks (5 checks, about 10 s because of the sign-in poll delay)
npx esbuild ../tests/security/cloud-desktop.test.ts --bundle --platform=node --format=esm \
  --alias:electron=../tests/security/electron-stub.mjs --outfile=/tmp/pencraft-cloud-desktop.test.mjs
node /tmp/pencraft-cloud-desktop.test.mjs

# Offline egress and AI cap canaries (8 checks)
npx esbuild ../tests/security/egress.test.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.check-egress.mjs \
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.check-egress.mjs

# Credential migration (12 checks)
npx esbuild scripts/check-credentials.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.check-credentials.mjs
node scripts/.check-credentials.mjs
```

`scripts/.check-egress.mjs` and `scripts/.check-credentials.mjs` are ignored
build artifacts.

## Last run (2026-12-24, Linux, Node 24.22.1)

| Suite | Result |
| --- | --- |
| `cloud/stripe.test.mjs` + `cloud/worker.test.mjs` | 22 pass, 0 fail |
| `tests/security/cloud-logging.test.mjs` | 3 pass, 0 fail |
| `tests/security/cloud-desktop.test.ts` | 5 pass, 0 fail |
| `tests/security/egress.test.ts` | 8 pass, 0 fail |
| `desktop/scripts/check-credentials.ts` | 12 pass, 0 fail |

## Limits

- These are source-level and simulated tests on Linux. They do not prove
  installed Windows/macOS behavior, a real OS keychain (`safeStorage`), a
  deployed Cloud Worker or D1, real GitHub OAuth, real Stripe Checkout or
  settlement, or a real AI provider.
- The egress check intercepts `globalThis.fetch`. It does not run a kernel or
  firewall packet capture; the built-in engine was also inspected for network
  use, and its only `fetch` call is harper.js loading an embedded
  `data:application/wasm` URL.
- Protected-field filtering for password, card, OTP and hidden fields is in the
  browser extension and desktop watchers; that evidence lives in the P2/P1
  lanes, not here.
