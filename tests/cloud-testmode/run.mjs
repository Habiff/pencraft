// Local synthetic test-mode end-to-end checks for Pencraft Cloud.
//
// Run from the repository root:
//   node tests/cloud-testmode/run.mjs
//
// What runs here:
// - The real cloud/worker.mjs fetch handler behind a loopback HTTPS server.
// - SQLite via node:sqlite as the D1 stand-in, with migrations 0001 + 0002.
// - A loopback fake Stripe API + fake GitHub OAuth/profile HTTP server.
// - A loopback HTTPS fake AI upstream for reservation/settlement.
// - The real desktop Cloud client (desktop/electron/cloud.ts) bundled with a
//   stubbed Electron shell and pointed at the loopback HTTPS Worker.
//
// No request leaves this machine: external hosts are rewritten to the loopback
// fakes or blocked. No real Stripe account, test key, GitHub app or live money
// is used. This is NOT a Stripe-hosted test-mode checkout run.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpsServer } from "node:https";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const hereDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(hereDir, "..", "..");

/* ------------------------- parent: TLS bootstrap ------------------------- */

function runParent() {
  const dir = mkdtempSync(join(tmpdir(), "pencraft-cloud-testmode-"));
  const openssl = (args) => {
    const result = spawnSync("openssl", args, { cwd: dir, encoding: "utf8" });
    if (result.status !== 0) {
      console.error("openssl failed: " + String(result.stderr || "").trim());
      process.exit(1);
    }
  };
  openssl([
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem",
    "-days", "2", "-subj", "/CN=Pencraft Local Test CA",
    "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign",
  ]);
  openssl(["req", "-newkey", "rsa:2048", "-nodes", "-keyout", "server.key", "-out", "server.csr", "-subj", "/CN=localhost"]);
  writeFileSync(
    join(dir, "ext.cnf"),
    "subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n",
  );
  openssl([
    "x509", "-req", "-in", "server.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial",
    "-out", "server.pem", "-days", "2", "-extfile", "ext.cnf",
  ]);
  const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_EXTRA_CA_CERTS: join(dir, "ca.pem"),
      PENCRAFT_CLOUD_TESTMODE_CHILD: "1",
      PENCRAFT_CLOUD_TESTMODE_CERTS: dir,
    },
  });
  rmSync(dir, { recursive: true, force: true });
  process.exit(child.status ?? 1);
}

if (process.env.PENCRAFT_CLOUD_TESTMODE_CHILD !== "1") runParent();

/* ------------------------------ child run ------------------------------- */

const { default: worker } = await import("../../cloud/worker.mjs");
const { FIXTURE, createFakeExternal } = await import("./fake-external.mjs");
const {
  addAccount,
  addSession,
  applyMigrations,
  creditsOf,
  installFetchShim,
  openDatabase,
  readTls,
  request,
  signStripeWebhook,
  startFakeUpstream,
  startWorkerServer,
} = await import("./harness.mjs");

const certDir = process.env.PENCRAFT_CLOUD_TESTMODE_CERTS;
const tls = readTls(certDir);
const fixture = { ...FIXTURE, upstreamKey: "upstream-local-fixture-not-a-secret" };
const external = await createFakeExternal();
const upstream = await startFakeUpstream(tls, fixture);
const ledger = openDatabase();
const { db, DB } = ledger;

const env = {
  DB,
  PUBLIC_ORIGIN: "https://localhost:0",
  GITHUB_CLIENT_ID: "gh-client-local-fixture",
  GITHUB_CLIENT_SECRET: "gh-secret-local-fixture-not-a-secret-" + fixture.canary,
  SESSION_SECRET: "session-secret-local-fixture-" + "s".repeat(40),
  STRIPE_MODE: "test",
  STRIPE_ACCOUNT_ID: fixture.accountId,
  STRIPE_SECRET_KEY: fixture.stripeSecretKey,
  STRIPE_WEBHOOK_SECRET: fixture.webhookSecret,
  CREDIT_PACKS: JSON.stringify([
    { id: "starter", credits: 500, amountCents: 500 },
    { id: "plus", credits: 2500, amountCents: 2000 },
  ]),
  REQUESTS_PER_MINUTE: "1000",
  CREDITS_PER_1000_TOKENS: "1",
  MARKUP_BPS: "0",
  UPSTREAM_URL: upstream.url,
  UPSTREAM_MODEL: "local-model",
  UPSTREAM_API_KEY: fixture.upstreamKey,
};

const server = await startWorkerServer(worker, env, tls);
env.PUBLIC_ORIGIN = server.origin;
const shim = installFetchShim(external.baseUrl);

const logLines = [];
const originalConsoleError = console.error;
console.error = (...args) => {
  logLines.push(args.map(String).join(" "));
};

let passed = 0;
const failures = [];
const findings = [];
const limits = [];
const totalChecks = () => passed + failures.length;

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log("ok   " + name);
  } catch (error) {
    failures.push({ name, message: error instanceof Error ? error.stack || error.message : String(error) });
    console.log("FAIL " + name + ": " + (error instanceof Error ? error.message : String(error)));
  }
}

function finding(id, text) {
  findings.push({ id, text });
  console.log("FINDING " + id + ": " + text);
}

function documentedLimit(id, text) {
  limits.push({ id, text });
  console.log("LIMIT " + id + ": " + text);
}

const baseHeaders = (token) => ({ Authorization: "Bearer " + token, "Content-Type": "application/json" });

async function sendWebhook(event, { secret = env.STRIPE_WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000), signature } = {}) {
  const body = typeof event === "string" ? event : JSON.stringify(event);
  const headers = { "Content-Type": "application/json" };
  const value = signature === undefined ? signStripeWebhook(secret, body, timestamp) : signature;
  if (value) headers["Stripe-Signature"] = value;
  return request(server.origin + "/stripe/webhook", { method: "POST", headers, body });
}

async function chat(payload, token, targetEnv = env) {
  return request(server.origin + "/v1/chat/completions", {
    method: "POST",
    headers: baseHeaders(token),
    body: JSON.stringify(payload),
  });
}

function cookieFrom(headers) {
  const raw = headers.get("set-cookie") || "";
  return raw.split(";")[0];
}

/* ------------------------- A. health and auth -------------------------- */

let buyerToken = "";

await check("A1 GET /health over HTTPS returns ok with no-store", async () => {
  const res = await request(server.origin + "/health");
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { ok: true });
  assert.equal(res.headers.get("cache-control"), "no-store");
});

await check("A2 missing, malformed and unknown bearer tokens return 401", async () => {
  const missing = await request(server.origin + "/v1/account");
  assert.equal(missing.status, 401);
  assert.match(missing.json.error.message, /Sign in to Pencraft Cloud/);

  const malformed = await request(server.origin + "/v1/account", { headers: { Authorization: "Bearer short" } });
  assert.equal(malformed.status, 401);
  assert.match(malformed.json.error.message, /Sign in to Pencraft Cloud/);

  const unknown = await request(server.origin + "/v1/account", { headers: baseHeaders("u".repeat(43)) });
  assert.equal(unknown.status, 401);
  assert.match(unknown.json.error.message, /session has expired/);
});

let pendingVerifier = "";

await check("A3 GitHub sign-in start issues PKCE challenge, state and secure cookie", async () => {
  pendingVerifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(pendingVerifier).digest("base64url");
  const res = await request(server.origin + "/auth/github/start?challenge=" + challenge, { redirect: "manual" });
  assert.equal(res.status, 302);
  const location = new URL(res.headers.get("location"));
  assert.equal(location.origin, "https://github.com");
  assert.equal(location.pathname, "/login/oauth/authorize");
  assert.equal(location.searchParams.get("client_id"), env.GITHUB_CLIENT_ID);
  assert.equal(location.searchParams.get("redirect_uri"), server.origin + "/auth/github/callback");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  // The Worker runs its own server-side PKCE pair with GitHub, stored with the
  // desktop challenge row, and binds the redirect state to that row.
  assert.match(location.searchParams.get("code_challenge") || "", /^[A-Za-z0-9_-]{43}$/);
  const row = db.prepare("SELECT state, github_verifier FROM logins WHERE challenge = ?").get(challenge);
  assert.ok(row, "login row keyed by the desktop challenge exists");
  assert.equal(location.searchParams.get("state"), row.state);
  assert.equal(
    location.searchParams.get("code_challenge"),
    createHash("sha256").update(row.github_verifier).digest("base64url"),
  );
  assert.match(location.searchParams.get("state") || "", /^[A-Za-z0-9_-]{43}$/);
  const cookie = res.headers.get("set-cookie") || "";
  assert.match(cookie, /^__Host-pencraft_oauth=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/);
});

await check("A4 polling /auth/session before callback returns 202 pending", async () => {
  const res = await request(server.origin + "/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ verifier: pendingVerifier }),
  });
  assert.equal(res.status, 202);
  assert.deepEqual(res.json, { status: "pending" });
});

await check("A5 callback rejects missing or mismatched state cookie", async () => {
  const start = await request(
    server.origin + "/auth/github/start?challenge=" + createHash("sha256").update("v".repeat(43)).digest("base64url"),
    { redirect: "manual" },
  );
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const noCookie = await request(server.origin + "/auth/github/callback?code=gh_code_local&state=" + state);
  assert.equal(noCookie.status, 400);
  assert.match(noCookie.json.error.message, /Sign-in failed/);
  const wrongCookie = await request(server.origin + "/auth/github/callback?code=gh_code_local&state=" + state, {
    headers: { Cookie: "__Host-pencraft_oauth=" + "z".repeat(43) },
  });
  assert.equal(wrongCookie.status, 400);
});

let signInToken = "";

await check("A6 callback completes sign-in and session exchange returns a 43-char token", async () => {
  const challenge = createHash("sha256").update(pendingVerifier).digest("base64url");
  const start = await request(server.origin + "/auth/github/start?challenge=" + challenge, { redirect: "manual" });
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const cookie = cookieFrom(start.headers);
  const callback = await request(
    server.origin + "/auth/github/callback?code=gh_code_local&state=" + state,
    { headers: { Cookie: cookie } },
  );
  assert.equal(callback.status, 200);
  assert.match(callback.text, /Signed in to Pencraft Cloud/);
  assert.match(callback.headers.get("set-cookie") || "", /Max-Age=0/);
  const exchange = await request(server.origin + "/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ verifier: pendingVerifier }),
  });
  assert.equal(exchange.status, 200);
  assert.match(exchange.json.token, /^[A-Za-z0-9_-]{43}$/);
  signInToken = exchange.json.token;
  buyerToken = exchange.json.token;
  const githubTokenCall = external.state.githubRequests.find((entry) => entry.path === "/login/oauth/access_token");
  assert.equal(githubTokenCall.clientId, env.GITHUB_CLIENT_ID);
  assert.equal(githubTokenCall.hasVerifier, true);
  assert.equal(githubTokenCall.redirectUri, server.origin + "/auth/github/callback");
});

await check("A7 valid session reads account with zero credits and two packs", async () => {
  const res = await request(server.origin + "/v1/account", { headers: baseHeaders(buyerToken) });
  assert.equal(res.status, 200);
  assert.equal(res.json.credits, 0);
  assert.deepEqual(res.json.packs, [
    { id: "starter", credits: 500, amountCents: 500 },
    { id: "plus", credits: 2500, amountCents: 2000 },
  ]);
});

await check("A8 expired session returns 401", async () => {
  addAccount(db, "expired-account", 10);
  const expiredToken = addSession(db, "expired-account", { expires: Math.floor(Date.now() / 1000) - 10 });
  const res = await request(server.origin + "/v1/account", { headers: baseHeaders(expiredToken) });
  assert.equal(res.status, 401);
  assert.match(res.json.error.message, /session has expired/);
});

/* ---------------------- B. test-mode checkout --------------------------- */

const checkout = (packId, token = buyerToken, targetEnv = env) =>
  request(server.origin + "/v1/checkout", {
    method: "POST",
    headers: baseHeaders(token),
    body: JSON.stringify({ packId }),
  });

let starterSession = null;
let plusSession = null;

await check("B1 checkout requires auth and a known pack", async () => {
  const noAuth = await request(server.origin + "/v1/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ packId: "starter" }),
  });
  assert.equal(noAuth.status, 401);

  const unknownPack = await checkout("nope");
  assert.equal(unknownPack.status, 400);
  assert.match(unknownPack.json.error.message, /Unknown credit pack/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n, 0);
});

await check("B2 live key in test mode fails closed before any Stripe session", async () => {
  const saved = env.STRIPE_SECRET_KEY;
  const before = external.state.stripeRequests.length;
  env.STRIPE_SECRET_KEY = "sk_live_local_fixture_not_allowed";
  try {
    const res = await checkout("starter");
    assert.equal(res.status, 500);
    assert.match(res.json.error.message, /could not process the request/);
    assert.equal(external.state.stripeRequests.length, before);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n, 0);
  } finally {
    env.STRIPE_SECRET_KEY = saved;
  }
});

await check("B3 Stripe workspace mismatch is rejected and the unpaid purchase is removed", async () => {
  external.state.stripeMode = "account-mismatch";
  try {
    const res = await checkout("starter");
    assert.equal(res.status, 503);
    assert.match(res.json.error.message, /account could not be verified/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n, 0);
  } finally {
    external.state.stripeMode = "ok";
  }
});

await check("B4 Stripe error is sanitized, logged with bounded fields, and the purchase row is removed", async () => {
  external.state.stripeMode = "stripe-error";
  const before = external.state.stripeRequests.length;
  try {
    const res = await checkout("starter");
    assert.equal(res.status, 502);
    assert.match(res.json.error.message, /Could not start Stripe Checkout/);
    assert.ok(!res.text.includes(fixture.canary));
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n, 0);
    const sessionCalls = external.state.stripeRequests.slice(before).filter((entry) => entry.path === "/v1/checkout/sessions");
    assert.equal(sessionCalls.length, 1);
    const sent = sessionCalls[0];
    assert.equal(sent.path, "/v1/checkout/sessions");
    assert.equal(sent.authorization, "Bearer " + fixture.stripeSecretKey);
    assert.equal(sent.form.mode, "payment");
    assert.equal(sent.form["line_items[0][price_data][unit_amount]"], "500");
    assert.equal(sent.form["line_items[0][quantity]"], "1");
    assert.equal(sent.form["metadata[application]"], "pencraft-cloud");
    assert.equal(sent.form["metadata[pack]"], "starter");
    assert.equal(sent.form["payment_intent_data[metadata][application]"], "pencraft-cloud");
    assert.equal(sent.form.success_url, server.origin + "/checkout/success");
    assert.equal(sent.form.cancel_url, server.origin + "/checkout/cancel");
    assert.equal(sent.idempotencyKey, sent.form.client_reference_id);
    assert.equal(sent.form["metadata[purchase]"], sent.form.client_reference_id);
    assert.ok(logLines.some((line) => line.includes("Stripe Checkout create failed") && line.includes("resource_missing")));
    assert.ok(!logLines.join("\n").includes(fixture.canary));
  } finally {
    external.state.stripeMode = "ok";
  }
});

await check("B5 Stripe redirect fails closed and removes the purchase row", async () => {
  external.state.stripeMode = "redirect";
  try {
    const res = await checkout("starter");
    assert.equal(res.status, 502);
    assert.match(res.json.error.message, /Could not start Stripe Checkout/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n, 0);
  } finally {
    external.state.stripeMode = "ok";
  }
});

await check("B6 malformed, wrong-mode, wrong-id and wrong-URL sessions are rejected and cleaned up", async () => {
  for (const mode of ["non-json", "wrong-livemode", "wrong-id", "wrong-url", "http-url"]) {
    external.state.stripeMode = mode;
    try {
      const res = await checkout("starter");
      assert.equal(res.status, 502, mode);
      assert.match(res.json.error.message, /Invalid Stripe Checkout URL|Could not start Stripe Checkout/, mode);
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n, 0, mode);
    } finally {
      external.state.stripeMode = "ok";
    }
  }
});

await check("B7 successful test-mode checkout creates one purchase and one Stripe session", async () => {
  const before = db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n;
  const res = await checkout("starter");
  assert.equal(res.status, 200);
  const url = new URL(res.json.url);
  assert.equal(url.origin, "https://checkout.stripe.com");
  assert.match(url.pathname, /^\/c\/pay\/cs_test_local_\d+$/);
  const rows = db.prepare("SELECT * FROM purchases ORDER BY rowid DESC LIMIT 1").all();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n, before + 1);
  const row = db.prepare("SELECT * FROM purchases ORDER BY rowid DESC LIMIT 1").get();
  assert.equal(row.credits, 500);
  assert.equal(row.amount_cents, 500);
  assert.equal(row.paid_at, null);
  assert.equal(row.stripe_session, url.pathname.split("/").pop());
  assert.equal(row.stripe_payment_intent, null);
  assert.equal(row.reversed_at, null);
  const sent = external.state.stripeRequests.filter((entry) => entry.path === "/v1/checkout/sessions").pop();
  assert.equal(sent.idempotencyKey, row.id);
  assert.equal(sent.form["metadata[purchase]"], row.id);
  assert.equal(sent.form.client_reference_id, row.id);
  starterSession = external.state.stripeSessions.at(-1);
  assert.equal(starterSession.client_reference_id, row.id);
  assert.equal(starterSession.payment_intent, "pi_test_local_" + external.state.seq);
  assert.equal(rows.length, 1);
});

await check("B8 successful checkout for the plus pack stores its own session and price", async () => {
  const res = await checkout("plus");
  assert.equal(res.status, 200);
  plusSession = external.state.stripeSessions.at(-1);
  const row = db.prepare("SELECT * FROM purchases WHERE stripe_session = ?").get(plusSession.id);
  assert.ok(row);
  assert.equal(row.credits, 2500);
  assert.equal(row.amount_cents, 2000);
  assert.equal(row.paid_at, null);
  assert.equal(creditsOf(db, "github:" + FIXTURE.githubId), 0);
});

/* ------------------------ C. signed webhooks --------------------------- */

const sessionEvent = (session, type = "checkout.session.completed", changes = {}) => ({
  id: "evt_local_" + Math.random().toString(36).slice(2),
  type,
  livemode: false,
  account: fixture.accountId,
  data: { object: { ...session, ...changes } },
});

await check("C1 unsigned, wrong-secret and stale webhook signatures are rejected", async () => {
  const missing = await sendWebhook(sessionEvent(starterSession), { signature: "" });
  assert.equal(missing.status, 400);
  assert.match(missing.json.error.message, /Invalid Stripe signature/);

  const wrongSecret = await sendWebhook(sessionEvent(starterSession), { secret: "whsec_wrong_local_fixture" });
  assert.equal(wrongSecret.status, 400);

  const stale = await sendWebhook(sessionEvent(starterSession), {
    timestamp: Math.floor(Date.now() / 1000) - 301,
  });
  assert.equal(stale.status, 400);
  assert.equal(creditsOf(db, "github:" + FIXTURE.githubId), 0);
});

await check("C2 payment_intent.succeeded alone grants no credits", async () => {
  const event = {
    id: "evt_pi_only",
    type: "payment_intent.succeeded",
    livemode: false,
    account: fixture.accountId,
    data: {
      object: {
        id: starterSession.payment_intent,
        object: "payment_intent",
        livemode: false,
        amount: 500,
        currency: "usd",
        status: "succeeded",
      },
    },
  };
  const res = await sendWebhook(event);
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { received: true });
  assert.equal(creditsOf(db, "github:" + FIXTURE.githubId), 0);
  assert.equal(db.prepare("SELECT paid_at FROM purchases WHERE stripe_session = ?").get(starterSession.id).paid_at, null);
});

await check("C3 signed checkout.session.completed grants starter credits once and stores the PaymentIntent", async () => {
  const res = await sendWebhook(sessionEvent(starterSession));
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { received: true });
  assert.equal(creditsOf(db, "github:" + FIXTURE.githubId), 500);
  const row = db.prepare("SELECT * FROM purchases WHERE stripe_session = ?").get(starterSession.id);
  assert.ok(row.paid_at > 0);
  assert.equal(row.stripe_payment_intent, starterSession.payment_intent);
  assert.equal(row.reversed_at, null);
});

await check("C4 signed checkout.session.completed grants plus credits", async () => {
  const res = await sendWebhook(sessionEvent(plusSession, "checkout.session.async_payment_succeeded"));
  assert.equal(res.status, 200);
  assert.equal(creditsOf(db, "github:" + FIXTURE.githubId), 3000);
});

await check("C5 duplicate and replayed paid events never grant twice", async () => {
  for (const response of await Promise.all([
    sendWebhook(sessionEvent(starterSession)),
    sendWebhook(sessionEvent(starterSession)),
    sendWebhook(sessionEvent(starterSession, "checkout.session.async_payment_succeeded")),
    sendWebhook(sessionEvent(plusSession)),
  ])) {
    assert.equal(response.status, 200);
  }
  await sendWebhook(sessionEvent(starterSession, "payment_intent.succeeded"));
  assert.equal(creditsOf(db, "github:" + FIXTURE.githubId), 3000);
});

await check("C6 livemode, wrong-account, wrong-amount, unpaid, wrong-currency and wrong-metadata events are ignored", async () => {
  const freshCheckout = await checkout("starter");
  assert.equal(freshCheckout.status, 200);
  const fresh = external.state.stripeSessions.at(-1);
  const freshRow = () => db.prepare("SELECT * FROM purchases WHERE stripe_session = ?").get(fresh.id);
  assert.equal(freshRow().paid_at, null);
  const variants = [
    { livemode: true },
    { payment_status: "unpaid" },
    { currency: "eur" },
    { mode: "subscription" },
    { metadata: { application: "pencraft-cloud" } },
    { amount_total: 1 },
  ];
  for (const changes of variants) {
    const res = await sendWebhook(sessionEvent(fresh, "checkout.session.completed", changes));
    assert.equal(res.status, 200);
  }
  const wrongAccount = { ...sessionEvent(fresh), account: "acct_other_workspace" };
  assert.equal((await sendWebhook(wrongAccount)).status, 200);
  const liveEvent = { ...sessionEvent(fresh), livemode: true };
  assert.equal((await sendWebhook(liveEvent)).status, 200);
  assert.equal(creditsOf(db, "github:" + FIXTURE.githubId), 3000);
  assert.equal(freshRow().paid_at, null);
  assert.equal(freshRow().stripe_payment_intent, null);
});

/* ---------------- D. reservation, settlement, release ------------------ */

let buyerSessionToken = buyerToken;
const buyerAccount = "github:" + FIXTURE.githubId;
let secondToken = "";

await check("D1 chat completion reserves then settles against upstream usage", async () => {
  const before = creditsOf(db, buyerAccount);
  assert.equal(before, 3000);
  upstream.state.mode = "ok";
  upstream.state.totalTokens = 1500;
  const callsBefore = upstream.state.calls.length;
  const res = await chat(
    { max_tokens: 1800, messages: [{ role: "user", content: "Check this sentence please." }], stream: false },
    buyerSessionToken,
  );
  assert.equal(res.status, 200);
  assert.equal(res.json.choices[0].message.content, "Simulated correction.");
  const call = upstream.state.calls[callsBefore];
  assert.equal(call.authorization, "Bearer " + fixture.upstreamKey);
  assert.equal(call.body.model, "local-model");
  assert.equal(call.body.stream, false);
  assert.equal(call.body.max_tokens, 1800);
  assert.deepEqual(call.body.messages, [{ role: "user", content: "Check this sentence please." }]);
  const row = db.prepare("SELECT * FROM completions ORDER BY created DESC, rowid DESC LIMIT 1").get();
  assert.ok(row.reserved >= 2);
  assert.equal(row.charged, 2);
  assert.equal(row.total_tokens, 1500);
  assert.equal(creditsOf(db, buyerAccount), 3000 - 2);
});

await check("D2 upstream 4xx releases the reservation at zero charge", async () => {
  const before = creditsOf(db, buyerAccount);
  upstream.state.mode = "400";
  try {
    const res = await chat({ max_tokens: 1800, messages: [{ role: "user", content: "Release me." }] }, buyerSessionToken);
    assert.equal(res.status, 502);
    assert.match(res.json.error.message, /provider rejected the request/);
    const row = db.prepare("SELECT * FROM completions ORDER BY rowid DESC LIMIT 1").get();
    assert.equal(row.charged, 0);
    assert.equal(row.total_tokens, 0);
    assert.equal(creditsOf(db, buyerAccount), before);
  } finally {
    upstream.state.mode = "ok";
  }
});

await check("D3 upstream 5xx leaves a pending reservation for reconciliation (documented limit)", async () => {
  const before = creditsOf(db, buyerAccount);
  upstream.state.mode = "500";
  try {
    const res = await chat({ max_tokens: 1800, messages: [{ role: "user", content: "Hold my credits." }] }, buyerSessionToken);
    assert.equal(res.status, 502);
    assert.match(res.json.error.message, /provider rejected the request/);
    const row = db.prepare("SELECT * FROM completions ORDER BY rowid DESC LIMIT 1").get();
    assert.equal(row.charged, null);
    assert.ok(row.reserved > 0);
    assert.equal(creditsOf(db, buyerAccount), before - row.reserved);
    documentedLimit(
      "D3",
      "An upstream 5xx leaves credits reserved (completions.charged IS NULL) until operator reconciliation. README documents this.",
    );
  } finally {
    upstream.state.mode = "ok";
  }
});

await check("D4 malformed upstream body is sanitized and leaves a pending reservation", async () => {
  const before = creditsOf(db, buyerAccount);
  upstream.state.mode = "malformed-json";
  try {
    const res = await chat({ max_tokens: 1800, messages: [{ role: "user", content: "Bad upstream." }] }, buyerSessionToken);
    assert.equal(res.status, 502);
    assert.match(res.json.error.message, /did not return usable billing data/);
    assert.ok(!res.text.includes(fixture.canary));
    const row = db.prepare("SELECT * FROM completions ORDER BY rowid DESC LIMIT 1").get();
    assert.equal(row.charged, null);
    assert.equal(creditsOf(db, buyerAccount), before - row.reserved);
    documentedLimit("D4", "Malformed upstream responses leave the reservation pending for reconciliation.");
  } finally {
    upstream.state.mode = "ok";
  }
});

await check("D5 no-usage upstream response leaves the reservation pending without charging", async () => {
  const before = creditsOf(db, buyerAccount);
  upstream.state.mode = "no-usage";
  try {
    const res = await chat({ max_tokens: 1800, messages: [{ role: "user", content: "No usage." }] }, buyerSessionToken);
    assert.equal(res.status, 502);
    const row = db.prepare("SELECT * FROM completions ORDER BY rowid DESC LIMIT 1").get();
    assert.equal(row.charged, null);
    assert.equal(creditsOf(db, buyerAccount), before - row.reserved);
  } finally {
    upstream.state.mode = "ok";
  }
});

await check("D6 insufficient credits return 402 before reserving or calling upstream", async () => {
  addAccount(db, "second", 1);
  secondToken = addSession(db, "second");
  const callsBefore = upstream.state.calls.length;
  const res = await chat({ max_tokens: 1800, messages: [{ role: "user", content: "Too expensive." }] }, secondToken);
  assert.equal(res.status, 402);
  assert.match(res.json.error.message, /Insufficient Cloud credits/);
  assert.equal(creditsOf(db, "second"), 1);
  assert.equal(upstream.state.calls.length, callsBefore);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM completions WHERE account_id = 'second'").get().n, 0);
});

await check("D7 per-account rate limit returns 429 on the second request in a minute", async () => {
  addAccount(db, "second", 500);
  db.exec("DELETE FROM rate_limits");
  env.REQUESTS_PER_MINUTE = "1";
  try {
    const first = await checkout("starter", secondToken);
    assert.equal(first.status, 200);
    const second = await checkout("starter", secondToken);
    assert.equal(second.status, 429);
    assert.match(second.json.error.message, /Too many requests/);
  } finally {
    env.REQUESTS_PER_MINUTE = "1000";
  }
});

/* ------------------ E. refunds and disputes (0002) --------------------- */

const refundEvent = (session, changes = {}) => ({
  id: "evt_refund_local_" + Math.random().toString(36).slice(2),
  type: "charge.refunded",
  livemode: false,
  account: fixture.accountId,
  data: {
    object: {
      id: "ch_" + session.payment_intent,
      object: "charge",
      livemode: false,
      currency: "usd",
      amount: 500,
      amount_refunded: 500,
      refunded: true,
      payment_intent: session.payment_intent,
      ...changes,
    },
  },
});

const disputeEvent = (session, changes = {}) => ({
  id: "evt_dispute_local_" + Math.random().toString(36).slice(2),
  type: "charge.dispute.created",
  livemode: false,
  account: fixture.accountId,
  data: {
    object: {
      id: "dp_" + session.payment_intent,
      object: "dispute",
      livemode: false,
      currency: "usd",
      amount: 2000,
      status: "needs_response",
      payment_intent: session.payment_intent,
      ...changes,
    },
  },
});

let buyerCreditsAfterChat = 0;

await check("E1 partial, unrefunded, mismatched, unknown and wrong-account refund events change nothing", async () => {
  buyerCreditsAfterChat = creditsOf(db, buyerAccount);
  const starter = { payment_intent: starterSession.payment_intent };
  const variants = [
    { refunded: false, amount_refunded: 100 },
    { amount_refunded: 100 },
    { amount_refunded: 499 },
    { refunded: true, amount_refunded: 499 },
    { amount: 499, amount_refunded: 499 },
    { currency: "eur" },
    { payment_intent: null },
    { payment_intent: "pi_unknown_local" },
    { livemode: true },
  ];
  for (const changes of variants) {
    const res = await sendWebhook(refundEvent(starter, changes));
    assert.equal(res.status, 200);
  }
  const wrongAccount = { ...refundEvent(starter), account: "acct_other_workspace" };
  assert.equal((await sendWebhook(wrongAccount)).status, 200);
  assert.equal(creditsOf(db, buyerAccount), buyerCreditsAfterChat);
  assert.equal(db.prepare("SELECT reversed_at FROM purchases WHERE stripe_session = ?").get(starterSession.id).reversed_at, null);
});

await check("E2 full refund reverses purchased credits once and is idempotent", async () => {
  const before = creditsOf(db, buyerAccount);
  const res = await sendWebhook(refundEvent({ payment_intent: starterSession.payment_intent }));
  assert.equal(res.status, 200);
  assert.equal(creditsOf(db, buyerAccount), before - 500);
  const row = db.prepare("SELECT reversed_at, reversal_kind FROM purchases WHERE stripe_session = ?").get(starterSession.id);
  assert.ok(row.reversed_at > 0);
  assert.equal(row.reversal_kind, "refund");
  await sendWebhook(refundEvent({ payment_intent: starterSession.payment_intent }));
  await sendWebhook(sessionEvent(starterSession));
  assert.equal(creditsOf(db, buyerAccount), before - 500);
});

await check("E3 warning and partial disputes are ignored; a real dispute reverses credits once", async () => {
  const andChange = creditsOf(db, buyerAccount);
  const plus = { payment_intent: plusSession.payment_intent };
  for (const changes of [
    { status: "warning_needs_response" },
    { status: "warning_under_review" },
    { amount: 499 },
    { amount: 0 },
    { currency: "eur" },
    { payment_intent: null },
    { payment_intent: "pi_unknown_local" },
    { livemode: true },
  ]) {
    const res = await sendWebhook(disputeEvent(plus, { ...changes, ...(changes.livemode === undefined ? {} : {}) }));
    assert.equal(res.status, 200);
  }
  assert.equal(db.prepare("SELECT reversed_at FROM purchases WHERE stripe_session = ?").get(plusSession.id).reversed_at, null);
  assert.equal(creditsOf(db, buyerAccount), andChange);
  const real = await sendWebhook(disputeEvent(plus));
  assert.equal(real.status, 200);
  assert.equal(creditsOf(db, buyerAccount), andChange - 2500);
  const row = db.prepare("SELECT reversed_at, reversal_kind FROM purchases WHERE stripe_session = ?").get(plusSession.id);
  assert.ok(row.reversed_at > 0);
  assert.equal(row.reversal_kind, "dispute");
  await sendWebhook(disputeEvent(plus));
  assert.equal(creditsOf(db, buyerAccount), andChange - 2500);
});

await check("E4 refund after dispute does not reverse a second time", async () => {
  const before = creditsOf(db, buyerAccount);
  await sendWebhook(refundEvent({ payment_intent: plusSession.payment_intent }, { amount: 2000, amount_refunded: 2000 }));
  assert.equal(creditsOf(db, buyerAccount), before);
});

await check("E5 spent credits make the balance negative; account shows 0 and chat returns 402", async () => {
  const raw = creditsOf(db, buyerAccount);
  assert.ok(raw < 0);
  const account = await request(server.origin + "/v1/account", { headers: baseHeaders(buyerToken) });
  assert.equal(account.status, 200);
  assert.equal(account.json.credits, 0);
  const callsBefore = upstream.state.calls.length;
  const res = await chat({ max_tokens: 100, messages: [{ role: "user", content: "Still blocked." }] }, buyerToken);
  assert.equal(res.status, 402);
  assert.equal(upstream.state.calls.length, callsBefore);
});

/* --------------- F. migration 0001 -> 0002 upgrade path ---------------- */

await check("F1 applying 0002 to a 0001-era database preserves credits and adds reversal columns", async () => {
  const legacy = openDatabase({ through: "0001_cloud.sql" });
  assert.deepEqual(legacy.applied, ["0001_cloud.sql"]);
  addAccount(legacy.db, "legacy-buyer", 0);
  legacy.db.prepare(
    "INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES (?, ?, ?, ?, ?)",
  ).run("legacy-1", "legacy-buyer", 700, 700, "cs_test_legacy_1");
  legacy.db.prepare("UPDATE purchases SET paid_at = 123 WHERE id = 'legacy-1'").run();
  assert.equal(creditsOf(legacy.db, "legacy-buyer"), 700);
  const applied = applyMigrations(legacy.db, { from: "0002_billing_reversals.sql" });
  assert.deepEqual(applied, ["0002_billing_reversals.sql"]);
  const columns = legacy.db.prepare("PRAGMA table_info(purchases)").all().map((row) => row.name);
  assert.ok(columns.includes("stripe_payment_intent"));
  assert.ok(columns.includes("reversed_at"));
  assert.ok(columns.includes("reversal_kind"));
  const indexes = legacy.db.prepare("PRAGMA index_list(purchases)").all().map((row) => row.name);
  assert.ok(indexes.includes("purchases_payment_intent"));
  assert.equal(creditsOf(legacy.db, "legacy-buyer"), 700);
  const legacyRow = legacy.db.prepare("SELECT * FROM purchases WHERE id = 'legacy-1'").get();
  assert.equal(legacyRow.stripe_payment_intent, null);
  assert.equal(legacyRow.reversed_at, null);
  assert.throws(
    () => applyMigrations(legacy.db, { from: "0002_billing_reversals.sql" }),
    /duplicate column name/,
    "0002 is a one-shot migration and is not idempotent",
  );
  legacy.close();
});

await check("F2 legacy purchase: replayed checkout event does not backfill the PaymentIntent and refund stays manual", async () => {
  const legacy = openDatabase({ through: "0001_cloud.sql" });
  addAccount(legacy.db, "legacy-buyer", 0);
  legacy.db.prepare(
    "INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES (?, ?, ?, ?, ?)",
  ).run("legacy-1", "legacy-buyer", 700, 700, "cs_test_legacy_1");
  legacy.db.prepare("UPDATE purchases SET paid_at = 123 WHERE id = 'legacy-1'").run();
  applyMigrations(legacy.db, { from: "0002_billing_reversals.sql" });
  const legacyEnv = { ...env, PUBLIC_ORIGIN: "https://localhost:0", DB: legacy.DB };
  const legacyServer = await startWorkerServer(worker, legacyEnv, tls);
  legacyEnv.PUBLIC_ORIGIN = legacyServer.origin;
  try {
    const session = {
      id: "cs_test_legacy_1",
      object: "checkout.session",
      mode: "payment",
      livemode: false,
      currency: "usd",
      payment_status: "paid",
      amount_total: 700,
      payment_intent: "pi_test_legacy_1",
      client_reference_id: "legacy-1",
      metadata: { application: "pencraft-cloud", pack: "legacy", purchase: "legacy-1" },
    };
    const post = async (event) => {
      const body = JSON.stringify(event);
      return request(legacyServer.origin + "/stripe/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Stripe-Signature": signStripeWebhook(env.STRIPE_WEBHOOK_SECRET, body) },
        body,
      });
    };
    const replay = await post({
      id: "evt_legacy_replay",
      type: "checkout.session.completed",
      livemode: false,
      account: fixture.accountId,
      data: { object: session },
    });
    assert.equal(replay.status, 200);
    assert.equal(creditsOf(legacy.db, "legacy-buyer"), 700, "replay must not grant again");
    const row = legacy.db.prepare("SELECT * FROM purchases WHERE id = 'legacy-1'").get();
    assert.equal(row.paid_at, 123);
    assert.equal(row.stripe_payment_intent, null);
    documentedLimit(
      "F2",
      "Pre-0002 purchases keep a NULL PaymentIntent by design: fulfillment only updates rows with paid_at IS NULL, a replayed checkout event does not backfill stripe_payment_intent, and the 0002 migration comment plus cloud/README.md both say these rows need operator reconciliation.",
    );
    const refund = await post({
      id: "evt_legacy_refund",
      type: "charge.refunded",
      livemode: false,
      account: fixture.accountId,
      data: {
        object: {
          id: "ch_legacy",
          object: "charge",
          livemode: false,
          currency: "usd",
          amount: 700,
          amount_refunded: 700,
          refunded: true,
          payment_intent: "pi_test_legacy_1",
        },
      },
    });
    assert.equal(refund.status, 200);
    assert.equal(creditsOf(legacy.db, "legacy-buyer"), 700);
    assert.equal(legacy.db.prepare("SELECT reversed_at FROM purchases WHERE id = 'legacy-1'").get().reversed_at, null);
    documentedLimit(
      "F2-refund",
      "Pre-0002 purchases without a stored PaymentIntent need operator reconciliation (README says so; refund above does not reverse).",
    );
    // Post-migration purchases on the upgraded schema reverse through the new trigger.
    legacy.db.prepare(
      "INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('new-1', 'legacy-buyer', 500, 500, 'cs_test_new_1')",
    ).run();
    legacy.db.prepare("UPDATE purchases SET paid_at = 200 WHERE id = 'new-1'").run();
    assert.equal(creditsOf(legacy.db, "legacy-buyer"), 1200);
    legacy.db.prepare("UPDATE purchases SET reversed_at = 300, reversal_kind = 'refund' WHERE id = 'new-1'").run();
    assert.equal(creditsOf(legacy.db, "legacy-buyer"), 700);
    legacy.db.prepare("UPDATE purchases SET reversed_at = 400, reversal_kind = 'refund' WHERE id = 'new-1'").run();
    assert.equal(creditsOf(legacy.db, "legacy-buyer"), 700);
  } finally {
    await legacyServer.close();
    legacy.close();
  }
});

/* ------------------------ G. logging redaction ------------------------- */

await check("G1 GitHub token-exchange failure logs only a bounded code and no canary", async () => {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const start = await request(server.origin + "/auth/github/start?challenge=" + challenge, { redirect: "manual" });
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  external.state.githubMode = "error";
  try {
    const callback = await request(server.origin + "/auth/github/callback?code=gh_code_local&state=" + state, {
      headers: { Cookie: "__Host-pencraft_oauth=" + state },
    });
    assert.equal(callback.status, 400);
    assert.match(callback.json.error.message, /GitHub sign-in failed/);
    assert.ok(!callback.text.includes(fixture.canary));
    assert.ok(
      logLines.some((line) => line.includes("GitHub token exchange failed") && line.includes("bad_verification_code")),
    );
    assert.ok(!logLines.join("\n").includes(fixture.canary));
  } finally {
    external.state.githubMode = "ok";
  }
});

await check("G2 captured Cloud logs never contain fixture secrets, canaries or session material", async () => {
  const joined = logLines.join("\n");
  assert.ok(logLines.length > 0, "expected some error-path logs");
  assert.ok(logLines.some((line) => line.includes("Cloud completion failed")));
  for (const forbidden of [
    fixture.canary,
    fixture.stripeSecretKey,
    fixture.webhookSecret,
    fixture.upstreamKey,
    fixture.githubToken,
    "sk_test_",
    "whsec_",
    "gho_",
    "gh-secret",
    "upstream-local-fixture",
    buyerToken,
    secondToken,
    signInToken,
    pendingVerifier,
  ]) {
    assert.ok(!joined.includes(forbidden), "log leaked " + forbidden);
  }
  for (const line of logLines) {
    assert.ok(!/authorization|bearer\s+[A-Za-z0-9_-]{20,}/i.test(line), "log looks like it contains authorization data: " + line);
  }
});

/* --------------------- H. desktop Cloud client ------------------------- */

const clientBundleDir = mkdtempSync(join(tmpdir(), "pencraft-cloud-client-"));
const esbuild = join(repoRoot, "desktop", "node_modules", "esbuild", "bin", "esbuild");
const clientBundle = join(clientBundleDir, "cloud-client.mjs");
const build = spawnSync(
  esbuild,
  [
    join(repoRoot, "desktop", "electron", "cloud.ts"),
    "--bundle",
    "--platform=node",
    "--format=esm",
    "--alias:electron=" + join(hereDir, "electron-stub.mjs"),
    "--outfile=" + clientBundle,
  ],
  { cwd: repoRoot, encoding: "utf8" },
);
if (build.status !== 0) {
  console.error("esbuild failed for desktop/electron/cloud.ts: " + (build.stderr || "").trim());
  process.exit(1);
}
const client = await import(pathToFileURL(clientBundle).href);
const opened = globalThis.__pencraftOpenedExternalUrls;
assert.ok(Array.isArray(opened));
opened.length = 0;

const fixtureServerState = { url: "https://evil.example/pay", status: 200, credits: 7 };
const fixtureServer = createHttpsServer(tls, (req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    if (req.url === "/v1/checkout" && req.method === "POST") {
      res.writeHead(fixtureServerState.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(fixtureServerState.url === undefined ? {} : { url: fixtureServerState.url }));
      return;
    }
    if (req.url === "/v1/account" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ credits: fixtureServerState.credits, packs: [] }));
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: { message: "not found" } }));
  });
});
await new Promise((resolve) => fixtureServer.listen(0, "127.0.0.1", resolve));
const fixtureOrigin = "https://localhost:" + fixtureServer.address().port;

await check("H1 cloudOrigin accepts HTTPS origins only and rejects HTTP", async () => {
  const saved = process.env.PENCRAFT_CLOUD_ORIGIN;
  try {
    delete process.env.PENCRAFT_CLOUD_ORIGIN;
    assert.equal(client.cloudOrigin(), "https://pencraft-cloud.habiff.si");
    for (const off of ["off", ""]) {
      process.env.PENCRAFT_CLOUD_ORIGIN = off;
      assert.equal(client.cloudOrigin(), "");
    }
    process.env.PENCRAFT_CLOUD_ORIGIN = server.origin;
    assert.equal(client.cloudOrigin(), server.origin);
    for (const bad of [
      "http://localhost:" + server.port,
      "http://127.0.0.1:" + server.port,
      "https://localhost:" + server.port + "/",
      "https://localhost:" + server.port + "/v1",
      "https://user:pass@localhost:" + server.port,
      "not a url",
    ]) {
      process.env.PENCRAFT_CLOUD_ORIGIN = bad;
      assert.equal(client.cloudOrigin(), "", bad);
    }
  } finally {
    if (saved === undefined) delete process.env.PENCRAFT_CLOUD_ORIGIN;
    else process.env.PENCRAFT_CLOUD_ORIGIN = saved;
  }
});

await check("H2 desktop client reads the real Worker account over HTTPS", async () => {
  opened.length = 0;
  const account = await client.cloudAccount(server.origin, secondToken);
  assert.equal(account.credits, 500);
  assert.equal(account.packs.length, 2);
  assert.deepEqual(opened, []);
});

await check("H3 desktop client checkout reaches the local Worker and opens only Stripe Checkout", async () => {
  opened.length = 0;
  await client.cloudAccount(server.origin, secondToken, "starter");
  assert.equal(opened.length, 1);
  const url = new URL(opened[0]);
  assert.equal(url.origin, "https://checkout.stripe.com");
  assert.match(url.pathname, /^\/c\/pay\/cs_test_local_\d+$/);
  const sessionId = url.pathname.split("/").pop();
  const row = db.prepare("SELECT * FROM purchases WHERE stripe_session = ?").get(sessionId);
  assert.ok(row, "purchase row was updated with the Stripe session id");
  assert.equal(row.account_id, "second");
  assert.equal(row.paid_at, null);
});

await check("H4 desktop client rejects invalid/expired tokens and unknown packs without opening URLs", async () => {
  opened.length = 0;
  await assert.rejects(
    client.cloudAccount(server.origin, "q".repeat(43)),
    (error) => {
      assert.match(error.message, /Could not access Pencraft Cloud/);
      assert.ok(!error.message.includes("q".repeat(43)));
      return true;
    },
  );
  addAccount(db, "client-expired", 5);
  const expired = addSession(db, "client-expired", { expires: Math.floor(Date.now() / 1000) - 5 });
  await assert.rejects(client.cloudAccount(server.origin, expired), /Could not access Pencraft Cloud/);
  await assert.rejects(client.cloudAccount(server.origin, secondToken, "nope"), /Could not access Pencraft Cloud/);
  assert.deepEqual(opened, []);
});

await check("H5 desktop client rejects a wrong-origin checkout URL from a local HTTPS fixture", async () => {
  opened.length = 0;
  for (const url of [
    "https://evil.example/pay",
    "https://checkout.stripe.com.evil.example/pay",
    "https://checkout.stripe.com@evil.example/pay",
    "http://checkout.stripe.com/c/pay/x",
    "",
    undefined,
    "not a url",
  ]) {
    fixtureServerState.url = url;
    await assert.rejects(client.cloudAccount(fixtureOrigin, "fixture-token", "starter"), String(url));
    assert.deepEqual(opened, [], "no URL opened for " + String(url));
  }
});

await check("H6 HTTP Worker origin is refused before any checkout call", async () => {
  opened.length = 0;
  const httpOrigin = "http://localhost:" + server.port;
  assert.equal(client.cloudOrigin.call(null) === httpOrigin, false);
  await assert.rejects(client.cloudAccount(httpOrigin, secondToken, "starter"));
  assert.deepEqual(opened, []);
});

await check("H7 desktop cloudSignIn completes PKCE sign-in and polling against the local Worker", async () => {
  opened.length = 0;
  const promise = client.cloudSignIn(server.origin);
  const deadline = Date.now() + 4000;
  while (opened.length === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(opened.length, 1);
  const startUrl = new URL(opened[0]);
  assert.equal(startUrl.origin + startUrl.pathname, server.origin + "/auth/github/start");
  const challenge = startUrl.searchParams.get("challenge");
  assert.match(challenge, /^[A-Za-z0-9_-]{43}$/);
  const start = await request(startUrl.href, { redirect: "manual" });
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const callback = await request(server.origin + "/auth/github/callback?code=gh_client_code&state=" + state, {
    headers: { Cookie: "__Host-pencraft_oauth=" + state },
  });
  assert.equal(callback.status, 200);
  const token = await promise;
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  const account = await client.cloudAccount(server.origin, token);
  assert.equal(typeof account.credits, "number");
  assert.equal(account.packs.length, 2);
  assert.equal(opened.length, 1);
});

/* ------------------------------ cleanup -------------------------------- */

console.error = originalConsoleError;

await check("Z1 no external network request was attempted or blocked", async () => {
  assert.deepEqual(shim.blocked, []);
  assert.ok(shim.routed.length > 0, "expected Worker calls to the loopback Stripe/GitHub fakes");
  for (const target of shim.routed) {
    assert.ok(
      target.startsWith("https://api.stripe.com") ||
        target.startsWith("https://github.com") ||
        target.startsWith("https://api.github.com"),
      target,
    );
  }
});

await new Promise((resolve) => fixtureServer.close(() => resolve()));
await server.close();
await upstream.close();
await external.close();
shim.restore();
ledger.close();
rmSync(clientBundleDir, { recursive: true, force: true });

console.log("\n================ Local test-mode summary ================");
console.log(`${passed} of ${totalChecks()} checks passed.`);
if (findings.length > 0) {
  console.log("\nFindings:");
  for (const item of findings) console.log(`- ${item.id}: ${item.text}`);
}
if (limits.length > 0) {
  console.log("\nDocumented limits observed:");
  for (const item of limits) console.log(`- ${item.id}: ${item.text}`);
}
if (failures.length > 0) {
  console.log("\nFailures:");
  for (const item of failures) console.log(`- ${item.name}\n${item.message}`);
  process.exit(1);
}
process.exit(0);
