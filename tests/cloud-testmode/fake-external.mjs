// Local loopback stand-in for the external services the Cloud Worker calls:
// Stripe API (api.stripe.com), GitHub OAuth token exchange (github.com) and the
// GitHub profile API (api.github.com). It implements only the endpoints the
// Worker uses, for an offline test-mode harness. Every value is a synthetic
// fixture, not a real credential, Stripe test key or Stripe account.
import { createServer } from "node:http";

export const FIXTURE = Object.freeze({
  stripeSecretKey: "sk_test_local_fixture_0000000000000000",
  webhookSecret: "whsec_local_fixture_0000000000000000",
  accountId: "acct_localfixture",
  githubToken: "gho_local_fixture_0000000000000000",
  githubId: 424242,
  canary: "LOCAL-CANARY-NOT-A-SECRET-7f1d4c9e",
});

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

export function createFakeExternal() {
  const state = {
    // ok | redirect | stripe-error | stripe-500 | non-json | wrong-livemode |
    // wrong-id | wrong-url | http-url | account-mismatch
    stripeMode: "ok",
    stripeErrorType: "invalid_request_error",
    stripeErrorCode: "resource_missing",
    stripeErrorParam: "line_items",
    stripeErrorMessage: "synthetic failure " + FIXTURE.canary,
    // ok | error | redirect
    githubMode: "ok",
    githubErrorCode: "bad_verification_code",
    githubErrorMessage: "synthetic github failure " + FIXTURE.canary,
    stripeRequests: [],
    stripeSessions: [],
    githubRequests: [],
    seq: 0,
  };

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    const url = new URL(req.url, "http://127.0.0.1");

    if (url.pathname === "/v1/account") {
      state.stripeRequests.push({ method: req.method, path: url.pathname, authorization: req.headers.authorization });
      if (!/^Bearer sk_test_/.test(req.headers.authorization ?? "")) {
        return sendJson(res, 401, { error: { type: "invalid_request_error", message: "Invalid API Key" } });
      }
      if (state.stripeMode === "account-mismatch") return sendJson(res, 200, { id: "acct_other_workspace" });
      return sendJson(res, 200, { id: FIXTURE.accountId, object: "account", livemode: false });
    }

    if (url.pathname === "/v1/checkout/sessions" && req.method === "POST") {
      const form = new URLSearchParams(raw);
      state.stripeRequests.push({
        method: req.method,
        path: url.pathname,
        authorization: req.headers.authorization,
        idempotencyKey: req.headers["idempotency-key"],
        contentType: req.headers["content-type"],
        form: Object.fromEntries(form.entries()),
      });
      if (!/^Bearer sk_test_/.test(req.headers.authorization ?? "")) {
        return sendJson(res, 401, { error: { type: "invalid_request_error", message: "Invalid API Key" } });
      }
      if (state.stripeMode === "stripe-error") {
        return sendJson(res, 400, {
          error: {
            type: state.stripeErrorType,
            code: state.stripeErrorCode,
            param: state.stripeErrorParam,
            message: state.stripeErrorMessage,
          },
        });
      }
      if (state.stripeMode === "stripe-500") {
        return sendJson(res, 500, { error: { type: "api_error", message: state.stripeErrorMessage } });
      }
      if (state.stripeMode === "redirect") {
        res.writeHead(302, { Location: "https://evil.invalid/checkout" });
        return res.end();
      }
      if (state.stripeMode === "non-json") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end("<html>" + FIXTURE.canary + "</html>");
      }
      const n = ++state.seq;
      const live = state.stripeMode === "wrong-livemode";
      const id = state.stripeMode === "wrong-id" ? "cs_wrong_local_" + n : "cs_" + (live ? "live" : "test") + "_local_" + n;
      const urlBase =
        state.stripeMode === "wrong-url"
          ? "https://evil.example/pay"
          : state.stripeMode === "http-url"
            ? "http://checkout.stripe.com/pay/" + id
            : "https://checkout.stripe.com/c/pay/" + id;
      const amount = Number(form.get("line_items[0][price_data][unit_amount]"));
      const session = {
        id,
        object: "checkout.session",
        mode: "payment",
        livemode: live,
        currency: "usd",
        payment_status: "paid",
        amount_total: Number.isFinite(amount) ? amount : 0,
        payment_intent: "pi_" + (live ? "live" : "test") + "_local_" + n,
        client_reference_id: form.get("client_reference_id"),
        metadata: {
          application: form.get("metadata[application]"),
          pack: form.get("metadata[pack]"),
          purchase: form.get("metadata[purchase]"),
        },
      };
      state.stripeSessions.push(session);
      return sendJson(res, 200, { ...session, url: urlBase });
    }

    if (url.pathname === "/login/oauth/access_token" && req.method === "POST") {
      const form = new URLSearchParams(raw);
      state.githubRequests.push({
        method: req.method,
        path: url.pathname,
        contentType: req.headers["content-type"],
        clientId: form.get("client_id"),
        code: form.get("code"),
        hasVerifier: Boolean(form.get("code_verifier")),
        redirectUri: form.get("redirect_uri"),
      });
      if (state.githubMode === "error") {
        return sendJson(res, 200, {
          error: state.githubErrorCode,
          error_description: state.githubErrorMessage,
        });
      }
      if (state.githubMode === "redirect") {
        res.writeHead(302, { Location: "https://evil.invalid/github" });
        return res.end();
      }
      return sendJson(res, 200, { access_token: FIXTURE.githubToken, token_type: "bearer", scope: "" });
    }

    if (url.pathname === "/user" && req.method === "GET") {
      state.githubRequests.push({ method: req.method, path: url.pathname, authorization: req.headers.authorization });
      if (req.headers.authorization !== "Bearer " + FIXTURE.githubToken) {
        return sendJson(res, 401, { message: "Bad credentials" });
      }
      return sendJson(res, 200, { id: FIXTURE.githubId, login: "local-fixture", type: "User" });
    }

    return sendJson(res, 404, { error: { message: "Unknown fake external endpoint" } });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        state,
        baseUrl: "http://127.0.0.1:" + port,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}
