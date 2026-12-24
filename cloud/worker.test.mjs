// Cloud worker tests. All provider, Stripe and GitHub calls are mocked; no
// network request leaves this process. SQLite in memory stands in for D1.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { createHash, createHmac, randomBytes } from "node:crypto";
import worker from "./worker.mjs";
import simulated from "./simulated-upstream.mjs";

const PACKS = [
  { id: "starter", amountCents: 500, credits: 500 },
  { id: "plus", amountCents: 2000, credits: 2500 },
];
const BASE = "https://cloud.test.invalid";
const CANARY = "PC-CANARY-7f1d4c9e-DO-NOT-LOG";

function makeDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("./migrations/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec(readFileSync(new URL("./migrations/" + file, import.meta.url), "utf8"));
  }
  const wrap = (sql, args = []) => ({
    run: () => db.prepare(sql).run(...args),
    first: () => db.prepare(sql).get(...args) ?? null,
    all: () => db.prepare(sql).all(...args),
    bind: (...next) => wrap(sql, next),
  });
  return {
    db,
    DB: {
      prepare: (sql) => wrap(sql),
      batch: async (statements) => { for (const statement of statements) statement.run(); },
    },
  };
}

function setup(t, overrides = {}) {
  const { db, DB } = makeDb();
  t.after(() => db.close());
  db.exec("INSERT INTO accounts(id) VALUES ('buyer')");
  const env = {
    DB,
    PUBLIC_ORIGIN: BASE,
    GITHUB_CLIENT_ID: "gh-client-id",
    GITHUB_CLIENT_SECRET: "gh-secret-" + CANARY,
    SESSION_SECRET: "session-secret-" + "s".repeat(40),
    STRIPE_MODE: "test",
    STRIPE_ACCOUNT_ID: "acct_fixture",
    STRIPE_SECRET_KEY: "sk_test_fixture_" + CANARY,
    STRIPE_WEBHOOK_SECRET: "whsec_fixture_" + CANARY,
    CREDIT_PACKS: JSON.stringify(PACKS),
    REQUESTS_PER_MINUTE: "1000",
    CREDITS_PER_1000_TOKENS: "1",
    MARKUP_BPS: "0",
    UPSTREAM_URL: "https://proxy.invalid/v1/chat/completions",
    UPSTREAM_MODEL: "test-model",
    UPSTREAM_API_KEY: "upstream-key-" + CANARY,
    ...overrides,
  };
  const credits = (id = "buyer") => db.prepare("SELECT credits FROM accounts WHERE id = ?").get(id)?.credits;
  const addSession = (account = "buyer", token = "t".repeat(43), expires = 4102444800) => {
    db.prepare("INSERT OR REPLACE INTO sessions VALUES (?, ?, ?)").run(
      createHash("sha256").update(token).digest("base64url"), account, expires);
    return token;
  };
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  return { db, DB, env, credits, addSession, count };
}

function signEvent(event, env, { secret = env.STRIPE_WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000) } = {}) {
  const body = typeof event === "string" ? event : JSON.stringify(event);
  const signature = createHmac("sha256", secret).update(timestamp + "." + body).digest("hex");
  return new Request(BASE + "/stripe/webhook", {
    method: "POST",
    body,
    headers: { "Stripe-Signature": `t=${timestamp},v1=${signature}` },
  });
}

const deliver = (event, env, options) => worker.fetch(signEvent(event, env, options), env);

function captureErrors(t) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => { lines.push(args.map((item) => String(item)).join(" ")); };
  t.after(() => { console.error = original; });
  return lines;
}

function assertNoSecrets(lines, extra = []) {
  for (const line of lines) {
    for (const value of [CANARY, "sk_test_fixture", "whsec_fixture", "gh-secret", "upstream-key", "gho_", ...extra]) {
      assert.ok(!line.includes(value), `log leaked ${value}: ${line}`);
    }
  }
}

function stripeMock(t) {
  const calls = [];
  const sessions = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const target = String(url);
    calls.push({ url: target, init });
    if (target === "https://api.stripe.com/v1/account") return Response.json({ id: "acct_fixture" });
    if (target !== "https://api.stripe.com/v1/checkout/sessions") throw new Error("Unexpected fetch " + target);
    const amount = Number(init.body.get("line_items[0][price_data][unit_amount]"));
    const live = String(init.headers.Authorization).includes("_live_");
    const n = sessions.length + 1;
    const row = {
      id: "cs_" + (live ? "live" : "test") + "_fixture_" + n,
      object: "checkout.session",
      mode: "payment",
      livemode: live,
      currency: "usd",
      payment_status: "paid",
      amount_total: amount,
      payment_intent: "pi_test_fixture_" + n,
      client_reference_id: init.body.get("client_reference_id"),
      metadata: {
        application: init.body.get("metadata[application]"),
        pack: init.body.get("metadata[pack]"),
        purchase: init.body.get("metadata[purchase]"),
      },
    };
    sessions.push(row);
    return Response.json({ ...row, url: "https://checkout.stripe.com/c/pay/" + row.id });
  });
  return { calls, sessions };
}

function chatRequest(env, token, payload) {
  return worker.fetch(new Request(BASE + "/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }), env);
}

async function startLogin(env, verifier = randomBytes(32).toString("base64url")) {
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const response = await worker.fetch(new Request(BASE + "/auth/github/start?challenge=" + challenge), env);
  return { response, verifier, challenge };
}

test("health, unknown routes, malformed JSON and CORS boundaries", async (t) => {
  const { env } = setup(t);
  const health = await worker.fetch(new Request(BASE + "/health"), env);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });
  assert.equal(health.headers.get("cache-control"), "no-store");

  const unknown = await worker.fetch(new Request(BASE + "/nope"), env);
  assert.equal(unknown.status, 404);
  assert.match((await unknown.json()).error.message, /Unknown Cloud endpoint/);

  for (const body of ["null", "[]", "\"text\"", "{bad"]) {
    const response = await worker.fetch(new Request(BASE + "/auth/session", {
      method: "POST", headers: { "Content-Type": "application/json" }, body,
    }), env);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.message, "Expected a JSON object");
  }

  // Browser sign-in and checkout routes allow only the public site origin.
  const preflight = await worker.fetch(new Request(BASE + "/v1/checkout", {
    method: "OPTIONS",
    headers: { Origin: "https://habiff.github.io", "Access-Control-Request-Method": "POST" },
  }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://habiff.github.io");
  assert.equal(preflight.headers.get("access-control-allow-methods"), "GET, POST, OPTIONS");
  assert.equal(preflight.headers.get("access-control-allow-headers"), "Authorization, Content-Type");
  assert.equal(preflight.headers.get("vary"), "Origin");

  const evil = await worker.fetch(new Request(BASE + "/v1/checkout", {
    method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
  }), env);
  assert.equal(evil.headers.get("access-control-allow-origin"), null);

  // Chat and the webhook never receive CORS permission, even from the site origin.
  const chatPreflight = await worker.fetch(new Request(BASE + "/v1/chat/completions", {
    method: "OPTIONS", headers: { Origin: "https://habiff.github.io" },
  }), env);
  assert.equal(chatPreflight.headers.get("access-control-allow-origin"), null);
  const webhookPreflight = await worker.fetch(new Request(BASE + "/stripe/webhook", {
    method: "OPTIONS", headers: { Origin: "https://habiff.github.io" },
  }), env);
  assert.equal(webhookPreflight.headers.get("access-control-allow-origin"), null);

  // Actual responses on allowed browser routes carry CORS, including 401 errors.
  const account = await worker.fetch(new Request(BASE + "/v1/account", {
    headers: { Origin: "https://habiff.github.io" },
  }), env);
  assert.equal(account.status, 401);
  assert.equal(account.headers.get("access-control-allow-origin"), "https://habiff.github.io");
  assert.equal(account.headers.get("access-control-allow-credentials"), null);

  const start = await worker.fetch(new Request(BASE + "/auth/github/start?challenge=bad", {
    headers: { Origin: "https://habiff.github.io" },
  }), env);
  assert.equal(start.headers.get("access-control-allow-origin"), null);
});

test("GitHub sign-in: PKCE, state cookie, session exchange and account read", async (t) => {
  const { db, env } = setup(t);
  const logs = captureErrors(t);
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const start = await worker.fetch(new Request(BASE + "/auth/github/start?challenge=" + challenge), env);
  assert.equal(start.status, 302);
  const location = new URL(start.headers.get("location"));
  const cookie = start.headers.get("set-cookie");
  assert.match(cookie, /^__Host-pencraft_oauth=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/);
  assert.equal(location.origin + location.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(location.searchParams.get("client_id"), env.GITHUB_CLIENT_ID);
  assert.equal(location.searchParams.get("redirect_uri"), BASE + "/auth/github/callback");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  assert.equal(location.searchParams.get("state"), cookie.match(/=([A-Za-z0-9_-]+)/)[1]);

  const login = db.prepare("SELECT * FROM logins WHERE challenge = ?").get(challenge);
  assert.equal(login.account_id, null);
  assert.equal(login.state, location.searchParams.get("state"));
  assert.match(login.github_verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(login.expires > Math.floor(Date.now() / 1000) + 500);
  // The GitHub challenge is derived from the worker's verifier, not the client's challenge.
  const expectedChallenge = createHash("sha256").update(login.github_verifier).digest("base64url");
  assert.equal(location.searchParams.get("code_challenge"), expectedChallenge);
  assert.notEqual(expectedChallenge, challenge);

  // Starting again with the same challenge is idempotent and does not replace the login.
  const again = await worker.fetch(new Request(BASE + "/auth/github/start?challenge=" + challenge), env);
  assert.equal(again.status, 302);
  assert.equal(new URL(again.headers.get("location")).searchParams.get("state"), login.state);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM logins").get().n, 1);

  // Polling before the callback is pending.
  const pending = await worker.fetch(new Request(BASE + "/auth/session", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ verifier }),
  }), env);
  assert.equal(pending.status, 202);
  assert.deepEqual(await pending.json(), { status: "pending" });

  const githubCalls = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const target = String(url);
    githubCalls.push({ url: target, init });
    if (target === "https://github.com/login/oauth/access_token") {
      assert.equal(init.method, "POST");
      assert.equal(init.redirect, "manual");
      assert.equal(init.body.get("client_id"), env.GITHUB_CLIENT_ID);
      assert.equal(init.body.get("client_secret"), env.GITHUB_CLIENT_SECRET);
      assert.equal(init.body.get("code"), "gh-code-1");
      assert.equal(init.body.get("redirect_uri"), BASE + "/auth/github/callback");
      assert.equal(init.body.get("code_verifier"), login.github_verifier);
      return Response.json({ access_token: "gho_" + CANARY, token_type: "bearer" });
    }
    if (target === "https://api.github.com/user") {
      assert.equal(init.redirect, "manual");
      assert.equal(init.headers.Authorization, "Bearer gho_" + CANARY);
      return Response.json({ id: 424242, login: "octocat" });
    }
    throw new Error("Unexpected fetch " + target);
  });

  const missingCookie = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code-1&state=" + login.state), env);
  assert.equal(missingCookie.status, 400);
  const wrongCookie = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code-1&state=" + login.state, {
    headers: { Cookie: "__Host-pencraft_oauth=" + "w".repeat(43) },
  }), env);
  assert.equal(wrongCookie.status, 400);
  assert.equal(githubCalls.length, 0);

  const callback = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code-1&state=" + login.state, {
    headers: { Cookie: "__Host-pencraft_oauth=" + login.state },
  }), env);
  assert.equal(callback.status, 200);
  assert.match(await callback.text(), /Signed in to Pencraft Cloud/);
  assert.match(callback.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal(db.prepare("SELECT account_id FROM logins WHERE state = ?").get(login.state).account_id, "github:424242");
  assert.equal(db.prepare("SELECT credits FROM accounts WHERE id = 'github:424242'").get().credits, 0);

  // Callback replay with the same state no longer finds an unlinked login.
  const replay = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code-2&state=" + login.state, {
    headers: { Cookie: "__Host-pencraft_oauth=" + login.state },
  }), env);
  assert.equal(replay.status, 400);

  const exchange = await worker.fetch(new Request(BASE + "/auth/session", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ verifier }),
  }), env);
  assert.equal(exchange.status, 200);
  const { token } = await exchange.json();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  const second = await worker.fetch(new Request(BASE + "/auth/session", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ verifier }),
  }), env);
  assert.equal((await second.json()).token, token);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 1);
  const stored = db.prepare("SELECT hash, account_id FROM sessions").get();
  assert.equal(stored.hash, createHash("sha256").update(token).digest("base64url"));
  assert.notEqual(stored.hash, token);
  assert.equal(stored.account_id, "github:424242");

  const account = await worker.fetch(new Request(BASE + "/v1/account", { headers: { Authorization: "Bearer " + token } }), env);
  assert.equal(account.status, 200);
  assert.deepEqual(await account.json(), { credits: 0, packs: PACKS });
  assertNoSecrets(logs, [token, verifier, "gh-code-1", "gho_"]);
});

test("GitHub sign-in failures are rejected and never log secrets", async (t) => {
  const { db, env } = setup(t);
  const logs = captureErrors(t);

  const badChallenge = await worker.fetch(new Request(BASE + "/auth/github/start?challenge=short"), env);
  assert.equal(badChallenge.status, 400);
  const missingChallenge = await worker.fetch(new Request(BASE + "/auth/github/start"), env);
  assert.equal(missingChallenge.status, 400);
  const badOrigin = await worker.fetch(new Request(BASE + "/auth/github/start?challenge=" + "a".repeat(43)), {
    ...env, PUBLIC_ORIGIN: "http://cloud.test.invalid",
  });
  assert.equal(badOrigin.status, 500);

  const { response: start } = await startLogin(env);
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const cookie = { Cookie: "__Host-pencraft_oauth=" + state };

  const missingCode = await worker.fetch(new Request(BASE + "/auth/github/callback?state=" + state, { headers: cookie }), env);
  assert.equal(missingCode.status, 400);
  const unknownState = await worker.fetch(new Request(BASE + "/auth/github/callback?code=x&state=" + "u".repeat(43), {
    headers: { Cookie: "__Host-pencraft_oauth=" + "u".repeat(43) },
  }), env);
  assert.equal(unknownState.status, 400);
  assert.match((await unknownState.json()).error.message, /expired/i);

  // Expired login rows are refused.
  db.prepare("UPDATE logins SET expires = ? WHERE state = ?").run(Math.floor(Date.now() / 1000) - 5, state);
  const expired = await worker.fetch(new Request(BASE + "/auth/github/callback?code=x&state=" + state, { headers: cookie }), env);
  assert.equal(expired.status, 400);
  db.prepare("UPDATE logins SET expires = ? WHERE state = ?").run(Math.floor(Date.now() / 1000) + 500, state);

  // Provider error code only: provider text, tokens and secrets stay out of logs.
  let mode = "error-code";
  t.mock.method(globalThis, "fetch", async (url) => {
    if (mode === "error-code") {
      return Response.json({ error: "bad_verification_code", error_description: "PC-CANARY detail " + CANARY });
    }
    if (mode === "error-canary") {
      return Response.json({ error: CANARY, error_description: CANARY });
    }
    if (mode === "redirect") {
      return new Response(null, { status: 302, headers: { Location: "https://evil.invalid/" + CANARY } });
    }
    if (mode === "profile-fail") {
      if (String(url).includes("access_token")) return Response.json({ access_token: "gho_" + CANARY });
      return new Response("not json " + CANARY, { status: 401 });
    }
    if (mode === "profile-bad-id") {
      if (String(url).includes("access_token")) return Response.json({ access_token: "gho_" + CANARY });
      return Response.json({ id: "4242" });
    }
    throw new Error("Unexpected fetch " + String(url));
  });

  const failed = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code-2&state=" + state, { headers: cookie }), env);
  assert.equal(failed.status, 400);
  assert.equal((await failed.json()).error.message, "GitHub sign-in failed");
  assert.equal(db.prepare("SELECT account_id FROM logins WHERE state = ?").get(state).account_id, null);
  assert.ok(logs.some((line) => line.includes("GitHub token exchange failed") && line.includes("bad_verification_code")));

  mode = "error-canary";
  const canaryError = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code-3&state=" + state, { headers: cookie }), env);
  assert.equal(canaryError.status, 400);
  assert.ok(logs.some((line) => line.includes("GitHub token exchange failed") && line.includes("no_error_field")));

  mode = "redirect";
  const redirect = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code-4&state=" + state, { headers: cookie }), env);
  assert.equal(redirect.status, 502);
  assert.match((await redirect.json()).error.message, /Unexpected redirect/);

  mode = "profile-fail";
  const profileFail = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code-5&state=" + state, { headers: cookie }), env);
  assert.equal(profileFail.status, 502);

  mode = "profile-bad-id";
  const badId = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code-6&state=" + state, { headers: cookie }), env);
  assert.equal(badId.status, 502);

  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE id LIKE 'github:%'").get().n, 0);
  assertNoSecrets(logs, [state, "gh-code-", "gho_"]);

  // A missing session secret fails the exchange without issuing a token.
  const setup2 = await startLogin(env);
  const state2 = new URL(setup2.response.headers.get("location")).searchParams.get("state");
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("access_token")) return Response.json({ access_token: "gho_x" });
    return Response.json({ id: 777 });
  });
  await worker.fetch(new Request(BASE + "/auth/github/callback?code=ok&state=" + state2, {
    headers: { Cookie: "__Host-pencraft_oauth=" + state2 },
  }), env);
  const noSecret = await worker.fetch(new Request(BASE + "/auth/session", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ verifier: setup2.verifier }),
  }), { ...env, SESSION_SECRET: "short" });
  assert.equal(noSecret.status, 500);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0);
  assertNoSecrets(logs, [setup2.verifier, state2]);

  const badVerifier = await worker.fetch(new Request(BASE + "/auth/session", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ verifier: "too-short" }),
  }), env);
  assert.equal(badVerifier.status, 400);
  const unknownVerifier = await worker.fetch(new Request(BASE + "/auth/session", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ verifier: "v".repeat(43) }),
  }), env);
  assert.equal(unknownVerifier.status, 202);
});

test("bearer sessions: missing, malformed, expired and valid tokens", async (t) => {
  const { env, addSession } = setup(t);
  const noAuth = await worker.fetch(new Request(BASE + "/v1/account"), env);
  assert.equal(noAuth.status, 401);
  const badHeader = await worker.fetch(new Request(BASE + "/v1/account", { headers: { Authorization: "Basic abc" } }), env);
  assert.equal(badHeader.status, 401);
  const shortToken = await worker.fetch(new Request(BASE + "/v1/account", { headers: { Authorization: "Bearer short" } }), env);
  assert.equal(shortToken.status, 401);
  const unknown = await worker.fetch(new Request(BASE + "/v1/account", { headers: { Authorization: "Bearer " + "u".repeat(43) } }), env);
  assert.equal(unknown.status, 401);
  assert.match((await unknown.json()).error.message, /expired/);

  const expiredToken = addSession("buyer", "e".repeat(43), Math.floor(Date.now() / 1000) - 1);
  const expired = await worker.fetch(new Request(BASE + "/v1/account", { headers: { Authorization: "Bearer " + expiredToken } }), env);
  assert.equal(expired.status, 401);

  const token = addSession("buyer", "v".repeat(43));
  const ok = await worker.fetch(new Request(BASE + "/v1/account", { headers: { Authorization: "Bearer " + token } }), env);
  assert.equal(ok.status, 200);
});

test("checkout: request contract, purchase row and rate limit", async (t) => {
  const { db, env, addSession, count } = setup(t);
  const token = addSession();
  const { calls } = stripeMock(t);
  const response = await worker.fetch(new Request(BASE + "/v1/checkout", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ packId: "starter" }),
  }), env);
  assert.equal(response.status, 200);
  const { url } = await response.json();
  assert.match(url, /^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_fixture_1$/);

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://api.stripe.com/v1/account");
  assert.equal(calls[0].init.headers.Authorization, "Bearer " + env.STRIPE_SECRET_KEY);
  assert.equal(calls[0].init.redirect, "manual");
  const create = calls[1];
  assert.equal(create.url, "https://api.stripe.com/v1/checkout/sessions");
  assert.equal(create.init.redirect, "manual");
  assert.equal(create.init.headers.Authorization, "Bearer " + env.STRIPE_SECRET_KEY);
  const body = create.init.body;
  assert.ok(body instanceof URLSearchParams);
  assert.equal(body.get("mode"), "payment");
  assert.equal(body.get("line_items[0][price_data][unit_amount]"), "500");
  assert.equal(body.get("line_items[0][price_data][currency]"), "usd");
  assert.equal(body.get("line_items[0][quantity]"), "1");
  assert.equal(body.get("metadata[application]"), "pencraft-cloud");
  assert.equal(body.get("metadata[pack]"), "starter");
  assert.equal(body.get("payment_intent_data[metadata][application]"), "pencraft-cloud");
  assert.equal(body.get("success_url"), BASE + "/checkout/success");
  assert.equal(body.get("cancel_url"), BASE + "/checkout/cancel");
  assert.equal(body.get("payment_method_types[0]"), null);
  const purchase = body.get("client_reference_id");
  assert.equal(body.get("metadata[purchase]"), purchase);
  assert.equal(body.get("payment_intent_data[metadata][purchase]"), purchase);
  assert.equal(create.init.headers["Idempotency-Key"], purchase);

  const row = db.prepare("SELECT * FROM purchases WHERE id = ?").get(purchase);
  assert.equal(row.account_id, "buyer");
  assert.equal(row.credits, 500);
  assert.equal(row.amount_cents, 500);
  assert.equal(row.stripe_session, "cs_test_fixture_1");
  assert.equal(row.paid_at, null);
  assert.equal(row.stripe_payment_intent, null);
  assert.equal(row.reversed_at, null);

  // Unknown packs and bad configuration fail before any Stripe session is created.
  const post = (packId, e = env) => worker.fetch(new Request(BASE + "/v1/checkout", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ packId }),
  }), e);
  assert.equal((await post("nope")).status, 400);
  assert.equal((await post("starter", { ...env, STRIPE_MODE: undefined })).status, 503);
  assert.equal((await post("starter", { ...env, STRIPE_SECRET_KEY: "sk_live_" + CANARY })).status, 500);
  assert.equal((await post("starter", { ...env, STRIPE_MODE: "live" })).status, 500);
  assert.equal((await post("starter", { ...env, STRIPE_ACCOUNT_ID: "bad id" })).status, 503);
  assert.equal((await post("starter", { ...env, CREDIT_PACKS: "[]" })).status, 500);
  assert.equal(calls.length, 2, "no extra Stripe calls after rejected checkouts");
  assert.equal(count("purchases"), 1);

  // Shared per-account rate limit covers checkout as well as chat.
  const limited = await post("starter", { ...env, REQUESTS_PER_MINUTE: "1" });
  assert.equal(limited.status, 429);
  assert.equal(count("purchases"), 1);
});

test("checkout failures delete the unpaid purchase and never log secrets", async (t) => {
  const { env, addSession, count } = setup(t);
  const token = addSession();
  const logs = captureErrors(t);
  let mode = "identity-mismatch";

  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const target = String(url);
    if (target === "https://api.stripe.com/v1/account") {
      if (mode === "identity-mismatch") return Response.json({ id: "acct_other" });
      if (mode === "identity-error") return new Response("down " + CANARY, { status: 500 });
      return Response.json({ id: "acct_fixture" });
    }
    if (target === "https://api.stripe.com/v1/checkout/sessions") {
      if (mode === "redirect") return new Response(null, { status: 302, headers: { Location: "https://evil.invalid/" } });
      if (mode === "network") throw new Error("socket closed " + CANARY);
      if (mode === "stripe-error") {
        return Response.json({ error: {
          type: "invalid_request_error", code: "resource_missing", param: "line_items",
          message: "Invalid API key provided: sk_test_" + CANARY,
        } }, { status: 400 });
      }
      if (mode === "non-json") return new Response("<html>" + CANARY + "</html>", { status: 200 });
      if (mode === "live-session") {
        return Response.json({ id: "cs_test_fixture", livemode: true, url: "https://checkout.stripe.com/x" });
      }
      if (mode === "live-id") {
        return Response.json({ id: "cs_live_fixture", livemode: false, url: "https://checkout.stripe.com/x" });
      }
      if (mode === "bad-url") {
        return Response.json({ id: "cs_test_fixture", livemode: false, url: "https://evil.invalid/pay" });
      }
    }
    throw new Error("Unexpected fetch " + target);
  });

  const post = () => worker.fetch(new Request(BASE + "/v1/checkout", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ packId: "starter" }),
  }), env);

  const expectations = [
    ["identity-mismatch", 503, /verified/],
    ["identity-error", 503, /verified/],
    ["redirect", 502, /Could not start Stripe Checkout/],
    ["network", 502, /Could not start Stripe Checkout/],
    ["stripe-error", 502, /Could not start Stripe Checkout/],
    ["non-json", 502, /Could not start Stripe Checkout/],
    ["live-session", 502, /Could not start Stripe Checkout/],
    ["live-id", 502, /Could not start Stripe Checkout/],
    ["bad-url", 502, /Invalid Stripe Checkout URL/],
  ];
  for (const [nextMode, status, pattern] of expectations) {
    mode = nextMode;
    const response = await post();
    assert.equal(response.status, status, nextMode);
    assert.match((await response.json()).error.message, pattern, nextMode);
    assert.equal(count("purchases"), 0, nextMode + " leaves no purchase row");
  }
  assert.ok(logs.some((line) => line.includes("Stripe Checkout create failed") && line.includes("invalid_request_error")));
  assertNoSecrets(logs);
});

test("webhook signatures, fulfillment and replay safety", async (t) => {
  const { db, env, addSession, credits, count } = setup(t);
  const token = addSession();
  stripeMock(t);
  const started = await worker.fetch(new Request(BASE + "/v1/checkout", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ packId: "starter" }),
  }), env);
  assert.equal(started.status, 200);
  const purchase = db.prepare("SELECT * FROM purchases").get();
  const session = {
    id: purchase.stripe_session,
    object: "checkout.session",
    mode: "payment",
    livemode: false,
    currency: "usd",
    payment_status: "paid",
    amount_total: 500,
    payment_intent: "pi_test_fixture_1",
    client_reference_id: purchase.id,
    metadata: { application: "pencraft-cloud", pack: "starter", purchase: purchase.id },
  };
  const event = { id: "evt_1", type: "checkout.session.completed", livemode: false, account: "acct_fixture", data: { object: session } };

  // Signature and timestamp checks happen before any database work.
  const now = Math.floor(Date.now() / 1000);
  for (const [label, request] of [
    ["missing header", new Request(BASE + "/stripe/webhook", { method: "POST", body: JSON.stringify(event) })],
    ["wrong secret", signEvent(event, env, { secret: "whsec_wrong" })],
    ["stale timestamp", signEvent(event, env, { timestamp: now - 301 })],
    ["future timestamp", signEvent(event, env, { timestamp: now + 301 })],
    ["bad timestamp", new Request(BASE + "/stripe/webhook", { method: "POST", body: JSON.stringify(event), headers: { "Stripe-Signature": "t=abc,v1=" + "0".repeat(64) } })],
    ["bad signature", new Request(BASE + "/stripe/webhook", { method: "POST", body: JSON.stringify(event), headers: { "Stripe-Signature": "t=" + now + ",v1=zz" } })],
  ]) {
    const response = await worker.fetch(request, env);
    assert.equal(response.status, 400, label);
    assert.match((await response.json()).error.message, /Invalid Stripe signature/, label);
  }
  const badSignature = await worker.fetch(signEvent(event, env, { secret: "not-a-webhook-secret" }), env);
  assert.equal(badSignature.status, 400);

  const badJson = await worker.fetch(signEvent("{not-json", env), env);
  assert.equal(badJson.status, 400);
  assert.equal((await badJson.json()).error.message, "Invalid Stripe event");

  // Valid signature but wrong event payloads grant nothing.
  const rejects = [
    { ...event, data: { object: { ...session, payment_status: "unpaid" } } },
    { ...event, data: { object: { ...session, amount_total: 499 } } },
    { ...event, data: { object: { ...session, currency: "eur" } } },
    { ...event, data: { object: { ...session, livemode: true } } },
    { ...event, livemode: true },
    { ...event, account: "acct_other" },
    { ...event, type: "checkout.session.expired" },
    { ...event, data: { object: { ...session, metadata: { application: "other" } } } },
    { ...event, data: { object: { ...session, client_reference_id: "other" } } },
  ];
  for (const item of rejects) {
    const response = await deliver(item, env);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { received: true });
  }
  assert.equal(credits(), 0);
  assert.equal(db.prepare("SELECT paid_at, stripe_payment_intent FROM purchases").get().paid_at, null);

  // Fulfillment once; replay and async duplicate do not grant again.
  const first = await deliver(event, env);
  assert.equal(first.status, 200);
  assert.equal(credits(), 500);
  const paid = db.prepare("SELECT paid_at, stripe_payment_intent FROM purchases").get();
  assert.ok(paid.paid_at > 0);
  assert.equal(paid.stripe_payment_intent, "pi_test_fixture_1");
  await deliver(event, env);
  await deliver({ ...event, type: "checkout.session.async_payment_succeeded" }, env);
  assert.equal(credits(), 500);
  assert.equal(count("purchases"), 1);
});

test("checkout fulfillment without a payment intent still grants once", async (t) => {
  const { db, env, credits } = setup(t);
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('p1', 'buyer', 500, 500, 'cs_test_p1')").run();
  const session = {
    id: "cs_test_p1", object: "checkout.session", mode: "payment", livemode: false,
    currency: "usd", payment_status: "paid", amount_total: 500, payment_intent: null,
    client_reference_id: "p1", metadata: { application: "pencraft-cloud", purchase: "p1" },
  };
  await deliver({ type: "checkout.session.completed", livemode: false, data: { object: session } }, env);
  await deliver({ type: "checkout.session.completed", livemode: false, data: { object: session } }, env);
  assert.equal(credits(), 500);
  const row = db.prepare("SELECT paid_at, stripe_payment_intent FROM purchases WHERE id = 'p1'").get();
  assert.ok(row.paid_at > 0);
  assert.equal(row.stripe_payment_intent, null);
});

test("full refunds reverse purchased credits once; partial or mismatched refunds are ignored", async (t) => {
  const { db, env, addSession, credits } = setup(t);
  const token = addSession();
  const { sessions } = stripeMock(t);
  const buy = async (packId) => {
    const response = await worker.fetch(new Request(BASE + "/v1/checkout", {
      method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ packId }),
    }), env);
    assert.equal(response.status, 200);
    const session = sessions[sessions.length - 1];
    const paid = await deliver({ type: "checkout.session.completed", livemode: false, account: "acct_fixture", data: { object: session } }, env);
    assert.equal(paid.status, 200);
    return session;
  };
  const refundEvent = (session, changes = {}) => ({
    id: "evt_refund_" + Math.random(),
    type: "charge.refunded",
    livemode: false,
    account: "acct_fixture",
    data: { object: {
      id: "ch_" + session.payment_intent,
      object: "charge",
      livemode: false,
      currency: "usd",
      amount: 500,
      amount_refunded: 500,
      refunded: true,
      payment_intent: session.payment_intent,
      ...changes,
    } },
  });

  const starter = await buy("starter");
  assert.equal(credits(), 500);
  const row1 = db.prepare("SELECT id, credits FROM purchases WHERE stripe_payment_intent = ?").get(starter.payment_intent);
  assert.ok(row1);

  // Partial, wrong-currency, wrong-amount and warning-only events change nothing.
  for (const changes of [
    { refunded: false, amount_refunded: 100 },
    { amount_refunded: 499 },
    { amount: 499, amount_refunded: 499 },
    { currency: "eur" },
    { livemode: true },
    { payment_intent: null },
    { payment_intent: "pi_unknown" },
  ]) {
    await deliver(refundEvent(starter, changes), env);
    assert.equal(credits(), 500);
    assert.equal(db.prepare("SELECT reversed_at FROM purchases WHERE id = ?").get(row1.id).reversed_at, null);
  }
  const wrongAccount = await deliver({ ...refundEvent(starter), account: "acct_other" }, env);
  assert.equal(wrongAccount.status, 200);
  assert.equal(credits(), 500);

  const first = await deliver(refundEvent(starter), env);
  assert.equal(first.status, 200);
  assert.equal(credits(), 0);
  const reversed = db.prepare("SELECT reversed_at, reversal_kind FROM purchases WHERE id = ?").get(row1.id);
  assert.ok(reversed.reversed_at > 0);
  assert.equal(reversed.reversal_kind, "refund");
  await deliver(refundEvent(starter), env);
  await deliver({ ...refundEvent(starter), type: "checkout.session.completed" }, env);
  assert.equal(credits(), 0);

  // A second purchase: spent credits make the balance negative after refund;
  // the account endpoint still shows zero and further chat is refused.
  const plus = await buy("plus");
  assert.equal(credits(), 2500);
  const upCalls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    upCalls.push(String(url));
    if (String(url) !== "https://proxy.invalid/v1/chat/completions") throw new Error("Unexpected fetch " + url);
    return Response.json({ choices: [{ message: { content: "Ok" } }], usage: { total_tokens: 1000 } });
  });
  const used = await chatRequest(env, token, { max_tokens: 500, messages: [{ role: "user", content: "Hello" }] });
  assert.equal(used.status, 200);
  const balanceAfterChat = credits();
  assert.ok(balanceAfterChat < 2500);
  t.mock.restoreAll();
  // Re-apply the stripe mock only for nothing: refunds use the ledger, not fetch.
  await deliver({
    id: "evt_refund_plus", type: "charge.refunded", livemode: false, account: "acct_fixture",
    data: { object: {
      id: "ch_plus", object: "charge", livemode: false, currency: "usd", amount: 2000,
      amount_refunded: 2000, refunded: true, payment_intent: plus.payment_intent,
    } },
  }, env);
  assert.equal(credits(), balanceAfterChat - 2500);
  assert.ok(credits() < 0);
  const account = await worker.fetch(new Request(BASE + "/v1/account", { headers: { Authorization: "Bearer " + token } }), env);
  assert.equal((await account.json()).credits, 0);
  const blocked = await chatRequest(env, token, { max_tokens: 500, messages: [{ role: "user", content: "Again" }] });
  assert.equal(blocked.status, 402);
  assert.equal(upCalls.length, 1);
});

test("disputes reverse credits once; warning inquiries and old purchases stay manual", async (t) => {
  const { db, env, addSession, credits } = setup(t);
  const token = addSession();
  const { sessions } = stripeMock(t);
  const buy = async (packId) => {
    await worker.fetch(new Request(BASE + "/v1/checkout", {
      method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ packId }),
    }), env);
    const session = sessions[sessions.length - 1];
    await deliver({ type: "checkout.session.completed", livemode: false, account: "acct_fixture", data: { object: session } }, env);
    return session;
  };
  const disputeEvent = (session, changes = {}) => ({
    id: "evt_dispute_" + Math.random(),
    type: "charge.dispute.created",
    livemode: false,
    account: "acct_fixture",
    data: { object: {
      id: "dp_" + session.payment_intent,
      object: "dispute",
      livemode: false,
      currency: "usd",
      amount: 500,
      status: "needs_response",
      payment_intent: session.payment_intent,
      ...changes,
    } },
  });

  const starter = await buy("starter");
  assert.equal(credits(), 500);
  await deliver(disputeEvent(starter, { status: "warning_needs_response" }), env);
  assert.equal(credits(), 500);
  await deliver(disputeEvent(starter, { amount: 499 }), env);
  assert.equal(credits(), 500);
  await deliver(disputeEvent(starter, { currency: "eur" }), env);
  assert.equal(credits(), 500);

  const created = await deliver(disputeEvent(starter), env);
  assert.equal(created.status, 200);
  assert.equal(credits(), 0);
  const row = db.prepare("SELECT reversed_at, reversal_kind FROM purchases WHERE stripe_payment_intent = ?").get(starter.payment_intent);
  assert.equal(row.reversal_kind, "dispute");
  assert.ok(row.reversed_at > 0);
  await deliver(disputeEvent(starter), env);
  assert.equal(credits(), 0);

  // Purchases created before migration 0002 have no stored PaymentIntent;
  // their refund events do not match and need operator reconciliation.
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('old', 'buyer', 700, 700, 'cs_test_old')").run();
  db.prepare("UPDATE purchases SET paid_at = 1 WHERE id = 'old'").run();
  assert.equal(credits(), 700);
  await deliver({
    id: "evt_refund_old", type: "charge.refunded", livemode: false, account: "acct_fixture",
    data: { object: {
      id: "ch_old", object: "charge", livemode: false, currency: "usd", amount: 700,
      amount_refunded: 700, refunded: true, payment_intent: "pi_old_unlinked",
    } },
  }, env);
  assert.equal(credits(), 700);
  assert.equal(db.prepare("SELECT reversed_at FROM purchases WHERE id = 'old'").get().reversed_at, null);
});

test("chat completions: validation, pricing and upstream request shape", async (t) => {
  const { db, env, addSession, credits, count } = setup(t, { CREDITS_PER_1000_TOKENS: "2", MARKUP_BPS: "500" });
  const token = addSession();
  const logs = captureErrors(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    calls.push({ url: String(url), init });
    assert.equal(String(url), "https://proxy.invalid/v1/chat/completions");
    assert.equal(init.redirect, "manual");
    assert.equal(init.headers.Authorization, "Bearer " + env.UPSTREAM_API_KEY);
    const body = JSON.parse(init.body);
    assert.equal(body.model, "test-model");
    assert.equal(body.stream, false);
    assert.equal(body.max_tokens, 1800);
    assert.equal(body.temperature, 0.2);
    assert.deepEqual(body.messages, [{ role: "user", content: "Check this text." }]);
    return Response.json({ choices: [{ message: { content: "Corrected." } }], usage: { total_tokens: 1234 } });
  });

  // Invalid payloads never reserve credits and never reach the upstream.
  const invalid = [
    {},
    { messages: [] },
    { messages: "text" },
    { messages: [{ role: "tool", content: "x" }] },
    { messages: [{ role: "user", content: 5 }] },
    { messages: [{ role: "user", content: "x" }], stream: true },
    { messages: [{ role: "user", content: "x" }], max_tokens: 0 },
    { messages: [{ role: "user", content: "x" }], max_tokens: -1 },
    { messages: [{ role: "user", content: "x" }], max_tokens: 1.5 },
    { messages: [{ role: "user", content: "x" }], max_tokens: "10" },
    { messages: [{ role: "user", content: "x" }], max_completion_tokens: 0 },
    { messages: [{ role: "user", content: "x" }], temperature: -0.1 },
    { messages: [{ role: "user", content: "x" }], temperature: 2.1 },
    { messages: [{ role: "user", content: "x" }], temperature: "0.2" },
  ];
  for (const payload of invalid) {
    const response = await chatRequest(env, token, payload);
    assert.equal(response.status, 400, JSON.stringify(payload));
  }
  const notObject = await worker.fetch(new Request(BASE + "/v1/chat/completions", {
    method: "POST", headers: { Authorization: "Bearer " + token }, body: "[]",
  }), env);
  assert.equal(notObject.status, 400);
  assert.equal(calls.length, 0);
  assert.equal(count("completions"), 0);
  assert.equal(credits(), 0);

  db.exec("UPDATE accounts SET credits = 500 WHERE id = 'buyer'");
  const ok = await chatRequest(env, token, {
    max_tokens: 1800,
    temperature: 0.2,
    stream: false,
    messages: [{ role: "user", content: "Check this text.", name: "ignored", extra: CANARY }],
    ignoredTopLevel: CANARY,
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { choices: [{ message: { content: "Corrected." } }], usage: { total_tokens: 1234 } });
  assert.equal(calls.length, 1);
  const row = db.prepare("SELECT reserved, charged, total_tokens, created FROM completions").get();
  // cost(tokens) = ceil(tokens * tokenRate * (10000 + markup) / 10,000,000)
  assert.equal(row.charged, Math.ceil(1234 * 2 * 10500 / 10_000_000));
  assert.equal(row.total_tokens, 1234);
  assert.ok(row.reserved >= row.charged);
  assert.equal(credits(), 500 - row.charged);
  assertNoSecrets(logs);

  // max_completion_tokens wins over max_tokens.
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    assert.equal(JSON.parse(init.body).max_tokens, 20);
    return Response.json({ choices: [], usage: { total_tokens: 10 } });
  });
  const precedence = await chatRequest(env, token, {
    max_tokens: 10, max_completion_tokens: 20, messages: [{ role: "user", content: "Hi" }],
  });
  assert.equal(precedence.status, 200);
});

test("chat completions: configuration errors reserve nothing", async (t) => {
  const { env, addSession, credits, count } = setup(t);
  const token = addSession();
  t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected fetch"); });
  const body = { max_tokens: 100, messages: [{ role: "user", content: "Hi" }] };
  for (const overrides of [
    { UPSTREAM_URL: "http://proxy.invalid/v1/chat/completions" },
    { UPSTREAM_URL: "not a url" },
    { UPSTREAM_MODEL: "" },
    { UPSTREAM_API_KEY: "" },
    { CREDITS_PER_1000_TOKENS: "0" },
    { CREDITS_PER_1000_TOKENS: "abc" },
    { MARKUP_BPS: "-1" },
    { MARKUP_BPS: "1.5" },
  ]) {
    const response = await chatRequest({ ...env, ...overrides }, token, body);
    assert.equal(response.status, 500, JSON.stringify(overrides));
    assert.equal((await response.json()).error.message, "Pencraft Cloud could not process the request");
  }
  assert.equal(count("completions"), 0);
  assert.equal(credits(), 0);
});

test("chat completions: upstream failures and settlement boundaries", async (t) => {
  const { db, env, addSession, credits, count } = setup(t);
  const token = addSession();
  const logs = captureErrors(t);
  let handler = async () => Response.json({ usage: { total_tokens: 100 } }, { status: 500 });
  t.mock.method(globalThis, "fetch", (...args) => handler(...args));
  const payload = { max_tokens: 100, messages: [{ role: "user", content: "Check PC-CANARY text." }] };
  const pendingRows = () => db.prepare("SELECT reserved, charged, total_tokens FROM completions WHERE charged IS NULL").all();

  const reset = () => db.exec("DELETE FROM completions; UPDATE accounts SET credits = 500 WHERE id = 'buyer'");
  db.exec("UPDATE accounts SET credits = 500 WHERE id = 'buyer'");

  // Upstream 4xx releases the reservation (the provider did not bill).
  for (const status of [400, 429]) {
    reset();
    handler = async () => Response.json({ error: { message: CANARY } }, { status });
    const response = await chatRequest(env, token, payload);
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error.message, "The configured AI provider rejected the request");
    assert.equal(credits(), 500);
    const row = db.prepare("SELECT charged, total_tokens FROM completions WHERE charged IS NOT NULL").get();
    assert.equal(row.charged, 0);
    assert.equal(row.total_tokens, 0);
    assert.equal(pendingRows().length, 0);
  }

  // Upstream 5xx leaves the reservation pending for reconciliation.
  reset();
  handler = async () => Response.json({ error: { message: CANARY } }, { status: 503 });
  assert.equal((await chatRequest(env, token, payload)).status, 502);
  assert.equal(pendingRows().length, 1);
  assert.ok(credits() < 500);
  assert.equal(credits(), 500 - pendingRows()[0].reserved);

  // Missing, zero, negative or non-numeric usage stays pending.
  for (const body of [{ choices: [] }, { usage: { total_tokens: 0 } }, { usage: { total_tokens: -5 } }, { usage: { total_tokens: "100" } }]) {
    reset();
    handler = async () => Response.json(body);
    const response = await chatRequest(env, token, payload);
    assert.equal(response.status, 502);
    assert.match((await response.json()).error.message, /usable billing data/);
    assert.equal(pendingRows().length, 1);
    assert.ok(credits() < 500);
  }

  // A charge above the reservation is rejected and stays pending.
  reset();
  handler = async () => Response.json({ usage: { total_tokens: 1_000_000 } });
  const over = await chatRequest(env, token, payload);
  assert.equal(over.status, 502);
  assert.equal(pendingRows().length, 1);

  // Malformed provider JSON with a canary never appears in logs or the response.
  reset();
  handler = async () => new Response("<html>" + CANARY + "</html>", { status: 200, headers: { "Content-Type": "text/html" } });
  const badJson = await chatRequest(env, token, payload);
  assert.equal(badJson.status, 502);
  assert.match((await badJson.json()).error.message, /usable billing data/);
  assert.equal(pendingRows().length, 1);

  // Network errors with canary text log only the error name.
  reset();
  handler = async () => { throw new Error("socket hang up " + CANARY); };
  const network = await chatRequest(env, token, payload);
  assert.equal(network.status, 502);
  assert.equal((await network.json()).error.message, "Could not complete the Cloud request");
  assert.equal(pendingRows().length, 1);
  assert.ok(logs.some((line) => line.includes("Cloud completion failed") && line.includes("Error")));
  assertNoSecrets(logs, ["Check PC-CANARY text"]);

  // Redirects from the upstream fail closed and keep the hold for reconciliation.
  reset();
  handler = async () => new Response(null, { status: 302, headers: { Location: "https://evil.invalid/" + CANARY } });
  const redirect = await chatRequest(env, token, payload);
  assert.equal(redirect.status, 502);
  assert.match((await redirect.json()).error.message, /Unexpected redirect/);
  assert.equal(pendingRows().length, 1);
  assertNoSecrets(logs, ["Check PC-CANARY text"]);

  // Insufficient balance returns 402 before the upstream is called.
  reset();
  db.exec("UPDATE accounts SET credits = 0 WHERE id = 'buyer'");
  let called = 0;
  handler = async () => { called += 1; return Response.json({ usage: { total_tokens: 10 } }); };
  const poor = await chatRequest(env, token, payload);
  assert.equal(poor.status, 402);
  assert.equal(called, 0);
  assert.equal(count("completions"), 0);
});

test("chat completions: simulated upstream never calls a provider", async (t) => {
  const { db, env, addSession, credits, count } = setup(t, { SIMULATED_UPSTREAM: "1" });
  const token = addSession();
  const calls = [];
  t.mock.method(globalThis, "fetch", async (...args) => { calls.push(args); throw new Error("Unexpected network call"); });
  db.exec("UPDATE accounts SET credits = 500 WHERE id = 'buyer'");
  const response = await chatRequest(env, token, {
    max_tokens: 1800, messages: [{ role: "user", content: "Check this sentence please." }],
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.match(payload.id, /^simulated-/);
  assert.equal(payload.model, "test-model");
  assert.equal(payload.choices[0].message.content, "Simulated correction.");
  const row = db.prepare("SELECT reserved, charged, total_tokens FROM completions").get();
  assert.equal(row.total_tokens, payload.usage.total_tokens);
  assert.equal(credits(), 500 - row.charged);
  assert.equal(calls.length, 0);
  assert.equal(count("sessions"), 1);

  // Simulated upstream is refused outside explicit test mode.
  const live = { ...env, STRIPE_MODE: "live", STRIPE_SECRET_KEY: "sk_live_fixture" };
  db.exec("UPDATE accounts SET credits = 500 WHERE id = 'buyer'; DELETE FROM completions");
  const refused = await chatRequest(live, token, {
    max_tokens: 100, messages: [{ role: "user", content: "Hello" }],
  });
  assert.equal(refused.status, 502);
  assert.equal(calls.length, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM completions WHERE charged IS NULL").get().n, 1);
});

test("rate limits and invalid configuration", async (t) => {
  const { db, env, addSession } = setup(t);
  const token = addSession();
  db.exec("UPDATE accounts SET credits = 500 WHERE id = 'buyer'");
  t.mock.method(globalThis, "fetch", async () => Response.json({ usage: { total_tokens: 10 } }));
  const body = { max_tokens: 100, messages: [{ role: "user", content: "Hi" }] };
  const limited = { ...env, REQUESTS_PER_MINUTE: "2" };
  assert.equal((await chatRequest(limited, token, body)).status, 200);
  assert.equal((await chatRequest(limited, token, body)).status, 200);
  const blocked = await chatRequest(limited, token, body);
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error.message, /Too many requests/);

  for (const value of ["0", "abc", "1.5"]) {
    const response = await chatRequest({ ...env, REQUESTS_PER_MINUTE: value }, token, body);
    assert.equal(response.status, 500, value);
  }
});

test("simulated upstream worker contract", async () => {
  const post = (headers, body) => simulated.fetch(new Request("https://sim.invalid/v1/chat/completions", {
    method: "POST", headers, body,
  }));
  assert.equal((await simulated.fetch(new Request("https://sim.invalid/other", { method: "POST" }))).status, 404);
  assert.equal((await post({ "Content-Type": "application/json" }, JSON.stringify({ messages: [] }))).status, 401);
  assert.equal((await post({ Authorization: "Bearer dummy" }, "{bad")).status, 400);
  assert.equal((await post({ Authorization: "Bearer dummy" }, JSON.stringify({ messages: "nope" }))).status, 400);
  const response = await post({ Authorization: "Bearer dummy" }, JSON.stringify({
    model: "sim-model", max_tokens: 100, messages: [{ role: "user", content: "hello" }],
  }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.match(payload.id, /^simulated-/);
  assert.equal(payload.model, "sim-model");
  assert.equal(payload.choices[0].message.content, "Simulated correction.");
  assert.equal(payload.usage.completion_tokens, 16);
  assert.ok(payload.usage.total_tokens > 16);
});
