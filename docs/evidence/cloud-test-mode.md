# Cloud local test-mode flow evidence (candidate 2.2.0)

Date: 2026-12-25. Branch: `candidate/2.2.0`. Source commit:
`e42f5f764c4d005b1bcba2d1b5a0e92fd94558f9` plus the uncommitted fixes for F2
(`cloud/migrations/0002_billing_reversals.sql` comment + trigger `paid_at`
guard, `cloud/README.md` wording) and the new files under
`tests/cloud-testmode/`. Private clone only.

**No live action was taken.** No Stripe account or key, GitHub app, Cloudflare
deployment, D1 database, Worker secret, live money or external request was
used. This is a **local synthetic test-mode harness** on loopback, not a
Stripe-hosted test-mode checkout run and not installed-app evidence.

## Source state tested

| File | SHA-256 |
| --- | --- |
| `cloud/worker.mjs` | `65ab47188149c457bf8067643afc94acd8ea92198542765127eb1415c41f446a` |
| `cloud/stripe.mjs` | `317b45589718182b7f6a28fe8ab0ef67077500d914e921cd2f7588289107f7f4` |
| `cloud/migrations/0001_cloud.sql` | `24418a719e89a91bd6b65087cee6c557d34bb5cb9a96468cb511989465f72c8b` |
| `cloud/migrations/0002_billing_reversals.sql` | `565a25418f37689ea99845843aec64e3a4ecfcac06fbfa88235dee1e302b590b` |
| `cloud/README.md` | `27c70afee62dc65d0bff77f46cb1eed5150ed51ee09ef3205fef958d9dfc9516` |
| `desktop/electron/cloud.ts` | `2dbb5e387915bd000f9154b3d291b5f00dcabd43493b14f5d045ce8a69e3c1c1` |

Added test artifacts:

| File | SHA-256 |
| --- | --- |
| `tests/cloud-testmode/run.mjs` | `bb6c7f83de77a2e79448d27ed24a5db902b3fe9386fc71778665cbf3ba7b8b5e` |
| `tests/cloud-testmode/harness.mjs` | `4410a7b4d9e187e57d9cc3194e6a6d029d40d8067876e696c58cb003933b3e44` |
| `tests/cloud-testmode/fake-external.mjs` | `ba846f139536d6f0686d2c85376989131d5ccd21da83161c8e8531ac439540ef` |
| `tests/cloud-testmode/electron-stub.mjs` | `e9f68ab0283b731d29e0239016f591e49fa6a3d660e94c9ea93b4d14c6ea953f` |
| `tests/cloud-testmode/README.md` | see final hash in the evidence index |

Environment: Linux sandbox, Node.js **v24.22.1**, OpenSSL **3.0.13**,
repository esbuild from `desktop/node_modules`. `wrangler`, `workerd`,
`miniflare` and the `cf` CLI were **not** installed and were **not** used.

## What ran

Command (from the repository root):

```sh
node tests/cloud-testmode/run.mjs
```

Result: **exit 0 — 46 of 46 checks passed** (reproduced twice; the second run
printed 46 `ok` lines and no failures).

How the harness works:

- The real `cloud/worker.mjs` default export handles requests from a loopback
  Node HTTPS server (temporary CA + `localhost` certificate generated with
  openssl). `PUBLIC_ORIGIN` is that loopback HTTPS origin.
- `node:sqlite` stands in for D1 with the same `prepare/bind/run/first/batch`
  adapter shape used by the existing Cloud tests. Migrations `0001` and `0002`
  are applied from disk.
- A loopback HTTP fake implements only the external endpoints the Worker uses:
  Stripe `GET /v1/account`, `POST /v1/checkout/sessions`; GitHub
  `POST /login/oauth/access_token`, `GET /user`. A `fetch` shim rewrites only
  `api.stripe.com`, `github.com` and `api.github.com` to it and throws for every
  other non-loopback host. Check Z1 confirms no blocked external request was
  attempted and that all routed calls targeted only those three hosts.
- A loopback HTTPS fake AI upstream returns chosen usage or failure modes.
- The real `desktop/electron/cloud.ts` is bundled with esbuild and an Electron
  shell stub, then calls the loopback HTTPS Worker and a second loopback HTTPS
  fixture over real TLS.
- Webhooks are signed in the test with Stripe-style `t=<unix>,v1=<hex HMAC-SHA256>`
  headers using a synthetic `whsec_...` fixture secret. All fixture values are
  synthetic and are not real credentials or Stripe test keys.

## Check results

| ID | Check | Result |
| --- | --- | --- |
| A1 | `GET /health` over HTTPS returns `{ok:true}` with `Cache-Control: no-store` | PASS |
| A2 | Missing, malformed and unknown bearer tokens return 401 | PASS |
| A3 | GitHub sign-in start: 302 to GitHub, redirect URI, S256 server PKCE bound to the desktop challenge row, 43-char state, `__Host-pencraft_oauth` cookie flags | PASS |
| A4 | `/auth/session` before callback returns 202 `{status:"pending"}` | PASS |
| A5 | Callback rejects missing or mismatched state cookie (400) | PASS |
| A6 | Callback completes sign-in (fake GitHub token + profile), clears cookie; session exchange returns a 43-char token | PASS |
| A7 | Valid session reads `/v1/account`: 0 credits, two packs | PASS |
| A8 | Expired session returns 401 | PASS |
| B1 | Checkout requires auth and a known pack (401/400, no purchase row) | PASS |
| B2 | Live key in test mode fails closed (500) before any Stripe session | PASS |
| B3 | Stripe workspace mismatch returns 503 and deletes the unpaid purchase | PASS |
| B4 | Stripe error returns 502, sanitized body, bounded log fields (`resource_missing`), purchase removed; form body, metadata, success/cancel URLs and `Idempotency-Key` match the purchase | PASS |
| B5 | Stripe redirect fails closed (502) and removes the purchase row | PASS |
| B6 | Non-JSON, wrong-`livemode`, wrong session id, wrong-origin URL and HTTP Stripe URL all return 502 and clean up | PASS |
| B7 | Test-mode checkout creates one purchase and one `cs_test_local_*` session; URL is `https://checkout.stripe.com/c/pay/...`; `stripe_session` stored; `paid_at`/`stripe_payment_intent` null | PASS |
| B8 | Plus pack checkout stores its own session and price; credits still 0 before webhook | PASS |
| C1 | Missing signature, wrong secret and stale (>300 s) timestamp return 400; no credits | PASS |
| C2 | Signed `payment_intent.succeeded` alone grants nothing (payment stays unpaid) | PASS |
| C3 | Signed `checkout.session.completed` grants starter credits once; stores `paid_at` and `stripe_payment_intent` | PASS |
| C4 | Signed `checkout.session.async_payment_succeeded` grants plus credits (balance 3,000) | PASS |
| C5 | Concurrent duplicate paid events, async event replay, replayed checkout and late `payment_intent.succeeded` never double-grant | PASS |
| C6 | `livemode:true`, wrong account, wrong amount, unpaid, wrong currency, wrong mode, wrong metadata and session `livemode:true` events are all acknowledged and ignored; fresh purchase stays unpaid | PASS |
| D1 | Chat completion with fake upstream: 200, model/stream/max_tokens/messages contract, reservation ≥ charged, charge 2 credits for 1,500 tokens, balance 3,000 → 2,998 | PASS |
| D2 | Upstream 400 releases the reservation at zero charge (balance restored; `charged=0`, `total_tokens=0`) | PASS |
| D3 | Upstream 500 returns 502 and leaves a pending reservation (`charged IS NULL`) — documented limit | PASS |
| D4 | Malformed upstream body returns 502 without canary in the body or logs and leaves a pending reservation — documented limit | PASS |
| D5 | 200 response without `usage` returns 502 and leaves a pending reservation | PASS |
| D6 | Insufficient credits return 402 before reserving or calling upstream (no completion row) | PASS |
| D7 | Per-account rate limit returns 429 on the second checkout in a minute | PASS |
| E1 | Partial, unrefunded, mismatched-amount, wrong-currency, null/unknown PaymentIntent, wrong-account and live-mode refund events change nothing | PASS |
| E2 | Full refund reverses 500 credits once (`reversal_kind="refund"`); redelivery and replayed checkout do not change the balance | PASS |
| E3 | Warning/partial/zero/wrong-currency/unknown/wrong-account/live disputes are ignored; a real 2,000-cent dispute reverses 2,500 credits once (`reversal_kind="dispute"`); redelivery is idempotent | PASS |
| E4 | Refund after a dispute does not reverse a second time | PASS |
| E5 | Spent credits make the balance negative; `/v1/account` reports 0; new chat returns 402 without calling upstream | PASS |
| F1 | Apply `0002` to a `0001`-only database: columns `stripe_payment_intent`, `reversed_at`, `reversal_kind` and index `purchases_payment_intent` exist; credits preserved; re-applying `0002` fails with duplicate-column (one-shot migration) | PASS |
| F2 | Upgraded database: replayed checkout event does not backfill the legacy PaymentIntent; refund stays manual; new post-migration purchases pay/reverse through the trigger once | PASS (documented limit; see F2) |
| G1 | GitHub token-exchange failure returns 400 `GitHub sign-in failed`, logs only bounded `bad_verification_code`, no canary | PASS |
| G2 | All captured `console.error` lines contain no fixture canary, Stripe/GitHub/upstream fixture secret, bearer token, verifier or authorization data; expected sanitized log lines present | PASS |
| H1 | `cloudOrigin()`: default origin; `off`/empty disable; HTTPS loopback accepted; HTTP, trailing path/slash, credentials and invalid URLs rejected | PASS |
| H2 | Desktop client reads the real Worker account over local HTTPS (500 credits, two packs) | PASS |
| H3 | Desktop client checkout reaches the Worker → fake Stripe, opens only the `https://checkout.stripe.com/...` URL, and the purchase row gets the session id | PASS |
| H4 | Desktop client rejects unknown token, expired session and unknown pack with the generic message; token absent from the error; no URL opened | PASS |
| H5 | Desktop client rejects wrong-origin, suffix/credential trick, HTTP, empty, missing and malformed checkout URLs from a local HTTPS fixture; opens nothing | PASS |
| H6 | HTTP Worker origin is rejected by `cloudOrigin()`; a direct HTTP-origin call fails without opening anything | PASS |
| H7 | Desktop `cloudSignIn()` completes the full PKCE flow against the loopback Worker and fake GitHub (open URL → callback → poll token), then reads the account | PASS |
| Z1 | No blocked external network request; routed calls only to `api.stripe.com`, `github.com`, `api.github.com` | PASS |

## F2 — resolved in this pass (documentation/upgrade gap)

**Original finding.** `cloud/migrations/0002_billing_reversals.sql:2-4` said
existing purchases keep NULL payment intents "until their
`checkout.session.completed` event is seen again". But `cloud/stripe.mjs:141-144`
only updates rows with `paid_at IS NULL`, so a replayed event for a pre-0002
purchase matches zero rows and the PaymentIntent stays NULL; a later refund or
dispute can never match it automatically. `cloud/README.md` already listed
pre-0002 purchases as manual reconciliation.

**Fix applied (documentation option, no Worker code change).** The `0002` SQL
header now states that pre-0002 purchases keep a NULL payment intent, a
`checkout.session.completed` replay does not backfill it, and refunds/disputes
for those purchases stay manual, matching `stripe.mjs` and the README. The
README now also says `0002` does not backfill pre-0002 purchases. In the same
migration, the `purchase_reversed` trigger gained `AND NEW.paid_at IS NOT NULL`,
so setting `reversed_at` on an unpaid purchase writes the marker but never
subtracts credits (the Worker and README operator query already filtered
`paid_at IS NOT NULL`). Column list, index, trigger name and one-shot behavior
are unchanged.

**Result.** `tests/cloud-testmode/run.mjs` records F2 as a documented limit
instead of a finding; the check still proves a replay does not backfill the
PaymentIntent, the balance stays unchanged and the refund stays manual. The
migration test in `tests/migration/cloud-migrations.test.mjs` now expects 0
credit change for an unpaid row. After the edits: **46 of 46 checks pass, 0
findings**; `node --test cloud/stripe.test.mjs cloud/worker.test.mjs` passes
22 of 22.

No other runtime defect was found in the tested flows. Deployed Worker, real
D1 migration application and Stripe-hosted test-mode Checkout remain **NOT
TESTED / BLOCKED** (no accounts or credentials).

## Documented limits observed (not defects)

- Upstream 5xx, malformed JSON and missing `usage` leave the reservation in
  `completions` (`charged IS NULL`) for operator reconciliation. `cloud/README.md`
  documents this; only upstream 4xx releases automatically.
- Pre-0002 purchases without a stored PaymentIntent, partial refunds and
  non-matching refunds/disputes remain manual reconciliation (README).
- `payment_intent.succeeded` is acknowledged but never grants credits;
  fulfillment happens only through `checkout.session.completed` /
  `checkout.session.async_payment_succeeded`, matching the Worker contract.

## Not tested / blocked (unblocking path)

| Item | Status | Unblocking path |
| --- | --- | --- |
| Stripe-hosted test-mode Checkout (hosted page, test card, real webhook delivery and signature, Dashboard refund/dispute) | **NOT TESTED / BLOCKED** — no Stripe test account or keys | Create/use an isolated Stripe **test-mode** account; set test secrets on an isolated test Worker; complete a test-card checkout and refund in Stripe test mode |
| Deployed Worker + real D1 + migrations via Wrangler/`cf` | **NOT TESTED / BLOCKED** — no Cloudflare credentials, `wrangler`/`workerd`/`cf` absent here | Apply `0001` then `0002` to the test D1 database, deploy the source to the test Worker only, set test secrets, run the README end-to-end steps |
| Real GitHub OAuth app | **NOT TESTED / BLOCKED** — fake GitHub profile/token endpoints only | Register a test OAuth app callback and complete sign-in from the desktop app against the test Worker |
| Live AI proxy upstream | **NOT TESTED / BLOCKED** — loopback fake upstream only | Point the test Worker at a test upstream and repeat reservation/settlement checks |
| `wrangler`/`workerd` local runtime | **NOT USED** — not installed; harness runs the Worker handler in Node 24 with a SQLite D1 adapter | Run the same signed fixtures through `wrangler dev --local` if the team wants runtime parity |

No live deployment, spending, publication or external communication happened.
