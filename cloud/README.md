# Pencraft Cloud

The Worker provides GitHub sign-in, Stripe credit packs (explicit test or live mode) and metered text chat. D1 stores account balances, completed purchases and reserved or settled AI requests.

## Production environment

Production is the `pencraft-cloud` Worker + `pencraft-cloud` D1 at `https://pencraft-cloud.habiff.si`, with `PENCRAFT_STRIPE_MODE=live`, `PENCRAFT_UPSTREAM_URL=https://proxy.habiff.si/v1/chat/completions`, `PENCRAFT_UPSTREAM_MODEL=ergo`, and `SIMULATED_UPSTREAM` absent. Live mode refuses test keys and test-mode events; test mode refuses live keys and live events. Desktop defaults to the production origin (`PENCRAFT_CLOUD_ORIGIN=off` disables Cloud; sign-in remains opt-in and offline checks are untouched).

## Test environment

Use the Cloudflare `cf` CLI from this directory. Use the dedicated `pencraft-cloud-test` Worker and the `pencraft-cloud-test` D1 database. Apply [the initial migration](migrations/0001_cloud.sql) before sending requests to the Worker.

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

Set `GITHUB_CLIENT_SECRET`, `SESSION_SECRET` (at least 32 random bytes generated and encoded outside the repo), `STRIPE_SECRET_KEY` (matching `PENCRAFT_STRIPE_MODE`), `STRIPE_WEBHOOK_SECRET` and `UPSTREAM_API_KEY` as Worker secrets. Register `<origin>/auth/github/callback` with GitHub. Configure a Stripe webhook in the configured mode for `<origin>/stripe/webhook` and subscribe to `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Point the desktop app at the test Worker origin.

## API

| Method and path | Contract |
| --- | --- |
| `GET /auth/github/start?challenge=...` | Open in the browser. The challenge is the unpadded base64url SHA-256 of the desktop's random verifier string |
| `POST /auth/session` | Poll with `{verifier}` within ten minutes of starting sign-in. Returns 202 while pending or 200 with `{token}`. Sessions last 30 days |
| `GET /v1/account` | Bearer authentication. Returns `{credits, packs}` |
| `POST /v1/checkout` | Bearer authentication. Send `{packId}` and open the returned `{url}` in the browser |
| `POST /v1/chat/completions` | Bearer authentication. Supports non-streaming text messages, `temperature` and a positive `max_tokens` or `max_completion_tokens`. The Worker chooses the model |

A request reserves credits before it reaches the proxy. The reservation uses UTF-8 message size plus framing and the output token budget. The ledger settles against the proxy's `usage.total_tokens`, rounded up to a whole credit at the configured marked-up rate. The upstream must enforce `max_tokens` and report authoritative token usage. A credit balance can temporarily be lower while requests are in flight. A network failure, upstream server error or missing usage leaves the reservation in place for reconciliation. Review unsettled rows in `completions` against upstream billing records before setting `charged` and `total_tokens`; the database releases and charges the difference atomically. Stripe refunds and disputes require operator reconciliation.

## End-to-end verification

1. Sign in from the desktop with GitHub and check the opening balance.
2. In test mode use Stripe's test card in the hosted Checkout; in live mode only a separately confirmed real payment verifies the live path. Check that the balance increases by the configured pack amount only after the signed webhook arrives. Redeliver that event and confirm the balance stays the same.
3. Submit a short Cloud chat request. Compare the returned token usage with the credit decrease and verify the settled row in D1.
4. Confirm that a request exceeding the available balance returns 402 and a burst exceeding the per-account rate returns 429.

[Cloudflare Worker configuration](https://developers.cloudflare.com/cf/projects/cloudflare-config/) · [GitHub OAuth](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) · [Stripe Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment)

Desktop configuration: defaults to https://pencraft-cloud.habiff.si; set PENCRAFT_CLOUD_ORIGIN to another Worker HTTPS origin without a trailing slash, or `off` to disable Cloud. Sign-in uses the encrypted custom provider slot. Clear an existing custom API key before switching.
