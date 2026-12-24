# P5 Cloud, AI-trust and credentials — test evidence

Date: 2026-12-24. Private candidate working tree on branch `candidate/2.2.0`
(baseline `463ddd729a188b14028d405dbc55b03cc82f1c8c`, which merges `main`
`287478c` with the public v2.1.3 `7902362`). Linux sandbox, Node 24.22.1,
npm 11.19.1. No deployed Worker, D1, GitHub OAuth app, Stripe account or AI
provider was contacted. **All Cloud results below are source-level and
simulated with in-memory SQLite (`node:sqlite`) and mocked `fetch`.**

## What changed in this lane

| Area | File | Change |
| --- | --- | --- |
| Logging hygiene | `cloud/worker.mjs` (`complete` catch ~L258-275, top-level catch ~L340-343, `finishLogin` ~L127-140) | Unknown errors log only the error name, never `error.message` (provider bodies can echo prompts or response text). Upstream JSON parse errors become a safe 502 path. GitHub token exchange logs only a short `[a-z0-9_]` error code, never provider text, codes, tokens or secrets. Profile JSON is parsed defensively. |
| Logging hygiene | `cloud/stripe.mjs` (`checkout` ~L60-70) | Stripe checkout error logs keep status/type/code/param only (bounded to 64 chars each); Stripe's free-form error message is not logged because it can echo key fragments. |
| Refunds and disputes | `cloud/stripe.mjs` (`PAID_EVENTS`, `reversePurchase`, `webhook`, L101-186), `cloud/migrations/0002_billing_reversals.sql` | Fulfillment stores `session.payment_intent` on the purchase. Signed `charge.refunded` (full refund only) and `charge.dispute.created` (non-warning statuses) subtract the purchased credits once using `purchases.reversed_at` / `reversal_kind` and a trigger. Redelivered events are idempotent. Partial refunds, unmatched purchases, warning-only inquiries and pre-0002 purchases stay manual. `GET /v1/account` still clamps negative balances to 0 and new chat returns 402. |
| Tests | `cloud/worker.test.mjs` (new, 16 tests) | Sign-in, sessions, checkout, webhook, refunds/disputes, chat validation, pricing, settlement boundaries, rate limits, CORS, simulated upstream. |
| Tests | `cloud/stripe.test.mjs` | Loads all SQL migrations in order so checkout/refund columns exist. Existing 6 tests unchanged in intent. |
| Docs | `cloud/README.md` | Migration order, webhook subscriptions, refund/dispute behavior and operator runbook queries, test commands, 4xx-vs-5xx settlement. |
| Credentials | `desktop/electron/credential-migration.ts` (new), `desktop/electron/main.ts` (L89, L177-200, L549-563), `desktop/scripts/check-credentials.ts` (new) | One-time legacy `b64:` secret upgrade before the Store loads; atomic 0600 rewrite; fail closed. Details are in [credential-review.md](credential-review.md). |
| Security tests | `tests/security/` (new) | Canary logging, offline egress, AI input caps, desktop Cloud client checks. See [tests/security/README.md](../../tests/security/README.md). |

## Exact commands and results

Run from the repository root unless noted. The commands were run after the
changes above; each exited 0.

```sh
node --test cloud/stripe.test.mjs cloud/worker.test.mjs
# 22 tests, 22 pass, 0 fail (stripe 6 + worker 16)

node --test tests/security/cloud-logging.test.mjs
# 3 tests, 3 pass, 0 fail

cd desktop
npx esbuild ../tests/security/cloud-desktop.test.ts --bundle --platform=node --format=esm \
  --alias:electron=../tests/security/electron-stub.mjs --outfile=/tmp/pencraft-cloud-desktop.test.mjs
node /tmp/pencraft-cloud-desktop.test.mjs
# 5 passed, 0 failed

npx esbuild ../tests/security/egress.test.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.check-egress.mjs \
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.check-egress.mjs
# 8 passed, 0 failed
#   real output: Teh->The, jump->jumps (embedded WASM data URL only; zero network)
#   bundled Spanish pack: pruebba->prueba, zero network calls
#   unsupported-language fallback note, zero network calls
#   writing text cap 8,000; compact 1,800; chat context 6,000; compact 1,500; turns 12 / 6
#   all AI requests went to the loopback mock only

npx esbuild scripts/check-credentials.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.check-credentials.mjs
node scripts/.check-credentials.mjs
# 12 passed, 0 failed

npm run typecheck   # exit 0
npm run build       # exit 0 (main, preload, renderer)
```

Combined: **28 `node:test` tests and 25 script checks passed, 0 failed.**

## Plan mapping (P5)

| Plan item | Status | Evidence and limits |
| --- | --- | --- |
| P5-1 Model route and consent contract | **Source-confirmed; partly simulated** | Desktop default remains built-in/offline; AI off returns no endpoint (`desktop/electron/main.ts` `resolveAiEndpoint`); `cloudOrigin()` defaults to `https://pencraft-cloud.habiff.si`, accepts only an exact HTTPS origin or `off` (5 desktop Cloud checks). Offline checker and AI caps verified (8 checks). Automatic idle proofreading with a selected external AI is existing behavior; no live provider traffic was measured. |
| P5-2 Credentials and provider behavior | **Source-confirmed + unit/simulated; installed keychain NOT TESTED** | `safeStorage` required for new `enc:` writes; migration of legacy `b64:` values verified by 12 checks; `enc:` decrypt now fails closed when secure storage is locked. Live OAuth sign-in, refresh/revoke, and real DPAPI/Keychain behavior were not tested. See [credential-review.md](credential-review.md). |
| P5-3 Security and privacy network evidence | **Simulated canary tests pass; OS-level capture NOT TESTED** | Offline engine makes zero `fetch` calls (only harper.js's embedded `data:application/wasm` URL); AI requests are capped and go only to the loopback mock; Cloud logging tests (3) and worker `assertNoSecrets` checks confirm API keys, bearer tokens, OAuth codes, secrets, prompts and provider error text do not appear in logs or affected responses. Extension protected-field filtering belongs to the P2 browser lane. No kernel/firewall capture was run. |
| P5-4 Cloud sign-in and account receipt | **Simulated only; blocked for live** | Mocked PKCE/state/cookie flow, pending 202, token exchange, hashed sessions, replay/expiry/failure paths, `/v1/account` shape and CORS tested. Real GitHub OAuth against the deployed Worker/D1 was not run and no live grant is assumed. |
| P5-5 Cloud credit purchase and settlement | **Simulated only; blocked for live Stripe/D1** | Tested checkout request contract, mode/key/account guards, cleanup on failures, signed webhook replay safety, exactly-once fulfillment, 402, 429, reservation/settlement, 4xx release, 5xx/timeout/missing-usage retention, pricing markup math, simulated-upstream refusal outside test mode, and full-refund/dispute reversal. Real Stripe test-mode checkout, deployed webhook delivery, D1 migration `0002` and reconciliation were not exercised. No live spend. |
| P5-6 AI reliability and costs | **Partly verified; live metrics NOT TESTED** | Reserve/settle math, usage validation, invalid responses, redirects, network failures and request field stripping are tested; writing/chat caps and turn limits are tested. Provider latency, token usage and real costs were not measured. Docs (`cloud/README.md`) state reservation/settlement, test-vs-live and simulated-upstream rules. |

## Bugs fixed from the review

1. `complete()` logged unknown error messages and parsed JSON without a guard, so a malformed provider body could place response text (including prompt or output fragments) into Cloud logs. It now logs only own `HttpError` text or the error name.
2. The GitHub token-exchange failure log echoed the provider `error` field unbounded; it now logs only a short safe code and handles non-JSON/redirected replies without leaking text.
3. Stripe Checkout failure logs included Stripe's free-form `error.message`; only bounded `type`/`code`/`param` fields are kept.
4. `finishLogin` could throw on non-JSON profile data or a null grant body; both are now parsed defensively.
5. Full refunds and disputes previously only had manual reconciliation. They now reverse credits once through a signed webhook and migration `0002`; every unmatched/partial case remains an explicit operator task.

## Remaining work and concrete unblocking steps

These need an isolated test environment and credentials held outside this
private clone. No deployment or spending was done.

1. Apply `cloud/migrations/0001_cloud.sql` and `0002_billing_reversals.sql` to the test D1 database, deploy this Worker source to the isolated test Worker, and record the exact deployed version and commit.
2. With an isolated GitHub OAuth app, run the desktop sign-in flow: check PKCE/state/callback, session exchange, `/v1/account`, sign-out/revoke and 401 after expiry.
3. With Stripe test mode only (`sk_test_…`, `whsec_…`, test account ID): buy a 500-credit pack with Stripe's test card, confirm one signed `checkout.session.completed`/`async_payment_succeeded` grant, redeliver it, refund the payment, confirm one `charge.refunded` reversal, and replay. Do not use live mode for refunds or disputes.
4. Run a short chat request against the simulated upstream (`PENCRAFT_SIMULATED_UPSTREAM=1`, test Worker only) and a separate approved test proxy if needed; compare returned `usage.total_tokens`, settled `completions` row and credit delta. Confirm 402, 429 and pending-reservation recovery.
5. Record the verification as a new evidence note; do not mark live paths verified until these receipts exist.

## Limits

- Tests use `node:sqlite`, not D1. D1 concurrency, `batch` semantics and Worker runtime fetch behavior (`redirect: "manual"`) were exercised only through local mocks.
- `AbortSignal.timeout(90000)` is present in source but a real 90-second timeout was not waited out; a thrown fetch error covers the same catch path.
- Refund/dispute reversal assumes the Checkout Session's PaymentIntent is present on fulfillment and that Stripe delivers `charge.refunded`/`charge.dispute.created` with `payment_intent`, `amount`, `currency`, `livemode`. Pre-0002 purchases, partial refunds and won disputes remain manual; the README gives the operator queries.
- Cloudflare `compatibilityDate` 2026-09-29 was not run on the Cloudflare runtime here.
