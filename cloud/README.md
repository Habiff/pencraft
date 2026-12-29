# Pencraft Cloud

The Worker provides GitHub sign-in, Stripe credit packs (explicit test or live mode) and metered text chat. D1 stores account balances, completed purchases and reserved or settled AI requests.

## Production environment

Production is the `pencraft-cloud` Worker + `pencraft-cloud` D1 at `https://pencraft-cloud.habiff.si`, with `PENCRAFT_STRIPE_MODE=live`, `PENCRAFT_UPSTREAM_URL=https://proxy.habiff.si/v1/chat/completions`, `PENCRAFT_UPSTREAM_MODEL=ergo`, and `SIMULATED_UPSTREAM` absent. Live mode refuses test keys and test-mode events; test mode refuses live keys and live events. Desktop defaults to the production origin (`PENCRAFT_CLOUD_ORIGIN=off` disables Cloud; sign-in remains opt-in and offline checks are untouched).

## Test environment

Use the Cloudflare `cf` CLI from this directory. Use the dedicated `pencraft-cloud-test` Worker and the `pencraft-cloud-test` D1 database. Apply every migration in [migrations/](migrations/) in filename order (`0001_cloud.sql`, then `0002_billing_reversals.sql`) before sending requests to the Worker. Production needs the same migrations applied before deploying this source; `0002` adds the PaymentIntent and reversal columns used for automatic full-refund and dispute credit reversal. `0002` does not backfill PaymentIntents for purchases created before it: those purchases stay manual reconciliation (see Refunds and disputes).

For non-billable accounting tests, set `PENCRAFT_SIMULATED_UPSTREAM=1` on the isolated test Worker (or deploy [simulated-upstream.mjs](simulated-upstream.mjs) as its own Worker and point `PENCRAFT_UPSTREAM_URL` at it) with a dummy `UPSTREAM_API_KEY`. Simulated mode calls no model provider, must never be set outside the test environment, and evidence from it must be labeled simulated.

| Environment variable | Value |
| --- | --- |
| `PENCRAFT_STRIPE_MODE` | `test` or `live` (required, explicit). Keys, sessions and webhook events must match the mode. |
| `PENCRAFT_STRIPE_ACCOUNT_ID` | Verified Habiff workspace account ID for the configured mode. Checkout checks GET /v1/account before creating a session. |
| `PENCRAFT_PUBLIC_ORIGIN` | HTTPS origin of the Worker |
| `PENCRAFT_GITHUB_CLIENT_ID` | GitHub OAuth app client ID |
| `PENCRAFT_UPSTREAM_MODEL` | Allowlisted model supported by the upstream AI proxy |
| `PENCRAFT_UPSTREAM_URL` | Defaults to `https://proxy.habiff.si/v1/chat/completions` |
| `PENCRAFT_CREDIT_PACKS` | JSON array of `{id, credits, amountCents}` objects. Defaults to 500 credits for $5 and 2,500 credits for $20 |
| `PENCRAFT_CREDITS_PER_1000_TOKENS` | Base credits per 1,000 upstream tokens. Defaults to 1 |
| `PENCRAFT_MARKUP_BPS` | Additional markup in basis points, default 0 |
| `PENCRAFT_REQUESTS_PER_MINUTE` | Shared per-account checkout and chat rate limit, default 30 |

Set `GITHUB_CLIENT_SECRET`, `SESSION_SECRET` (at least 32 random bytes generated and encoded outside the repo), `STRIPE_SECRET_KEY` (matching `PENCRAFT_STRIPE_MODE`), `STRIPE_WEBHOOK_SECRET` and `UPSTREAM_API_KEY` as Worker secrets. Register `<origin>/auth/github/callback` with GitHub. Configure a Stripe webhook in the configured mode for `<origin>/stripe/webhook` and subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded` and `charge.dispute.created`. Point the desktop app at the test Worker origin.

## API

| Method and path | Contract |
| --- | --- |
| `GET /auth/github/start?challenge=...` | Open in the browser. The challenge is the unpadded base64url SHA-256 of the desktop's random verifier string |
| `POST /auth/session` | Poll with `{verifier}` within ten minutes of starting sign-in. Returns 202 while pending or 200 with `{token}`. Sessions last 30 days |
| `GET /v1/account` | Bearer authentication. Returns `{credits, packs}` |
| `POST /v1/checkout` | Bearer authentication. Send `{packId}` and open the returned `{url}` in the browser |
| `POST /v1/chat/completions` | Bearer authentication. Supports non-streaming text messages, `temperature` and a positive `max_tokens` or `max_completion_tokens`. The Worker chooses the model |

A request reserves credits before it reaches the proxy. The reservation uses UTF-8 message size plus framing and the output token budget. The ledger settles against the proxy's `usage.total_tokens`, rounded up to a whole credit at the configured marked-up rate. The upstream must enforce `max_tokens` and report authoritative token usage. A credit balance can temporarily be lower while requests are in flight. An upstream 4xx reply releases the reservation (the provider did not bill). A network failure, upstream redirect, upstream 5xx reply, malformed JSON or missing/invalid usage leaves the reservation in place for reconciliation. Review unsettled rows in `completions` against upstream billing records before setting `charged` and `total_tokens`; the database releases and charges the difference atomically.

### Refunds and disputes

The fulfillment webhook stores the Checkout PaymentIntent on the purchase. `charge.refunded` reverses the purchased credits once when the charge is fully refunded (`refunded: true` and `amount_refunded >= amount`). `charge.dispute.created` reverses the purchased credits once for a real dispute; warning-only inquiries (`status` starting with `warning_`) are ignored. `purchases.reversed_at` and `reversal_kind` make redelivered events idempotent. The reversal trigger subtracts credits only when `paid_at` is set, so an unpaid purchase never lowers a balance. If the credits were already spent, the account balance can go negative: `GET /v1/account` still shows `0`, and new chat requests return `402`.

These cases are **not** changed automatically and still need operator reconciliation in D1:

- partial refunds;
- purchases created before migration `0002` (no stored PaymentIntent);
- refund or dispute amounts or currencies that do not match the purchase;
- restoring credits after a won dispute.

Useful operator queries:

```sql
-- Purchases with payment and reversal state
SELECT id, account_id, credits, amount_cents, stripe_session, stripe_payment_intent,
       paid_at, reversed_at, reversal_kind
FROM purchases ORDER BY paid_at DESC;

-- Reverse one purchase manually (applies the credit subtraction once via trigger)
UPDATE purchases SET reversed_at = strftime('%s','now'), reversal_kind = 'manual'
WHERE id = ? AND paid_at IS NOT NULL AND reversed_at IS NULL;

-- Pending AI reservations that need reconciliation
SELECT id, account_id, reserved, charged, total_tokens, created
FROM completions WHERE charged IS NULL ORDER BY created;
```

To restore credits for a won dispute, add the purchase credits back to the account and record `reversal_kind = 'dispute_won'` while leaving `reversed_at` set, so a later redelivery cannot reverse the purchase a second time.

## Tests

Run from the repository root (no network, Stripe, GitHub or provider calls; SQLite in memory stands in for D1):

```sh
node --test cloud/stripe.test.mjs cloud/worker.test.mjs
node --test tests/security/cloud-logging.test.mjs
```

The suite currently has 22 Cloud worker assertions in `stripe.test.mjs` and `worker.test.mjs` plus 3 logging-hygiene tests. It covers sign-in PKCE/state/cookie handling, session exchange, bearer sessions, checkout validation and failure cleanup, signed webhook replay safety, full-refund and dispute reversal, reservation/settlement boundaries, insufficient-credit and rate-limit paths, CORS boundaries, simulated-upstream mode and log canary checks. It does not prove the deployed Worker or D1, real GitHub OAuth, real Stripe Checkout or a live AI proxy.

## End-to-end verification

1. Sign in from the desktop with GitHub and check the opening balance.
2. In test mode use Stripe's test card in the hosted Checkout; in live mode only a separately confirmed real payment verifies the live path. Check that the balance increases by the configured pack amount only after the signed webhook arrives. Redeliver that event and confirm the balance stays the same.
3. Submit a short Cloud chat request. Compare the returned token usage with the credit decrease and verify the settled row in D1.
4. Confirm that a request exceeding the available balance returns 402 and a burst exceeding the per-account rate returns 429.
5. In test mode, refund the test payment in Stripe: the signed `charge.refunded` event should set `purchases.reversed_at`/`reversal_kind = 'refund'` and lower the balance by the pack credits once. Redeliver the event and confirm the balance does not change again. Create a test dispute or replay a signed test fixture for `charge.dispute.created` and confirm it reverses once. Do not trigger refunds or disputes in live mode for verification.

[Cloudflare Worker configuration](https://developers.cloudflare.com/cf/projects/cloudflare-config/) · [GitHub OAuth](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) · [Stripe Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment)

Desktop configuration: defaults to https://pencraft-cloud.habiff.si; set PENCRAFT_CLOUD_ORIGIN to another Worker HTTPS origin without a trailing slash, or `off` to disable Cloud. Sign-in uses the encrypted custom provider slot. Clear an existing custom API key before switching.
