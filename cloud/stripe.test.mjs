import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "./worker.mjs";
import { createHash, createHmac } from "node:crypto";
import { checkout, webhook } from "./stripe.mjs";

const PACKS = [
  { id: "starter", amountCents: 500, credits: 500 },
  { id: "plus", amountCents: 2000, credits: 2500 },
];

function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of readdirSync(new URL("./migrations/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec(readFileSync(new URL("./migrations/" + file, import.meta.url), "utf8"));
  }
  db.exec("INSERT INTO accounts(id) VALUES ('buyer')");
  const env = {
    DB: { prepare: sql => ({ bind: (...args) => ({ run: () => db.prepare(sql).run(...args), first: () => db.prepare(sql).get(...args) }) }) },
    PUBLIC_ORIGIN: "https://pencraft-cloud-test.example.invalid",
    STRIPE_MODE: "test",
    STRIPE_ACCOUNT_ID: "acct_fixture",
    STRIPE_SECRET_KEY: "sk_test_fixture",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture",
    CREDIT_PACKS: JSON.stringify(PACKS),
    REQUESTS_PER_MINUTE: "30",
    CREDITS_PER_1000_TOKENS: "1",
    MARKUP_BPS: "0",
    UPSTREAM_URL: "https://proxy.invalid/v1/chat/completions",
    UPSTREAM_MODEL: "test-model",
    UPSTREAM_API_KEY: "fixture",
  };
  const credits = () => db.prepare("SELECT credits FROM accounts WHERE id='buyer'").get().credits;
  const deliver = (session, { type = "checkout.session.completed", account, livemode = false, secret = env.STRIPE_WEBHOOK_SECRET } = {}) => {
    const event = { type, livemode, data: { object: session } };
    if (account !== undefined) event.account = account;
    const body = JSON.stringify(event);
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", secret).update(ts + "." + body).digest("hex");
    return webhook(new Request("https://example.invalid/stripe/webhook", {
      method: "POST", body, headers: { "Stripe-Signature": "t=" + ts + ",v1=" + sig },
    }), env);
  };
  return { db, env, credits, deliver };
}

function mockFetch(t, { upstream } = {}) {
  const sessions = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(opts.redirect, "manual");
    if (String(url) === "https://proxy.invalid/v1/chat/completions") {
      if (upstream) return upstream(url, opts);
      assert.equal(JSON.parse(opts.body).model, "test-model");
      return Response.json({ choices: [{ message: { content: "Corrected." } }], usage: { total_tokens: 1500 } });
    }
    if (url === "https://api.stripe.com/v1/account") return Response.json({ id: "acct_fixture" });
    assert.equal(url, "https://api.stripe.com/v1/checkout/sessions");
    const amount = Number(opts.body.get("line_items[0][price_data][unit_amount]"));
    const live = String(opts.headers.Authorization).includes("_live_");
    const session = {
      id: "cs_" + (live ? "live" : "test") + "_fixture" + sessions.length, object: "checkout.session", mode: "payment",
      livemode: live, currency: "usd", payment_status: "paid", amount_total: amount,
      client_reference_id: opts.body.get("client_reference_id"),
      metadata: { application: opts.body.get("metadata[application]"), purchase: opts.body.get("metadata[purchase]") },
    };
    sessions.push(session);
    return Response.json({ ...session, url: "https://checkout.stripe.com/test" });
  });
  return sessions;
}

test("account-bound checkout and exactly-once fulfillment", async t => {
  const { db, env, credits, deliver } = setup(t);
  const sessions = mockFetch(t);
  const start = (packId, overrides = {}) =>
    checkout(Response.json({ packId }), { ...env, ...overrides }, "buyer");
  await assert.rejects(start("starter", { STRIPE_ACCOUNT_ID: "acct_other" }), /verified/);
  await assert.rejects(start("starter", { STRIPE_SECRET_KEY: "invalid" }), /test secret/);
  await assert.rejects(start("nope"), /Unknown credit pack/);
  assert.equal(sessions.length, 0);

  await start("starter");
  const starter = sessions[0];
  await assert.rejects(deliver(starter, { secret: "wrong" }), /signature/);
  for (const changes of [{ amount_total: 1 }, { currency: "eur" }, { payment_status: "unpaid" },
    { metadata: {} }, { livemode: true }, { id: "cs_test_wrong" }, { mode: "subscription" }]) {
    await deliver({ ...starter, ...changes });
  }
  await deliver(starter, { account: "acct_other" });
  await deliver(starter, { type: "payment_intent.succeeded" });
  await deliver(starter, { livemode: true });
  assert.equal(credits(), 0);
  await Promise.all([deliver(starter), deliver(starter)]);
  assert.equal(credits(), 500);
  await deliver(starter);
  await deliver(starter, { type: "checkout.session.async_payment_succeeded" });
  assert.equal(credits(), 500);

  const cancel = await worker.fetch(new Request("https://example.invalid/checkout/cancel"), env);
  assert.equal(cancel.status, 200);
  assert.equal(credits(), 500);

  await start("plus");
  const plus = sessions[1];
  assert.equal(plus.amount_total, 2000);
  await deliver(plus, { type: "checkout.session.async_payment_succeeded", account: "acct_fixture" });
  assert.equal(credits(), 3000);
  await deliver(plus);
  assert.equal(credits(), 3000);
  const rows = db.prepare("SELECT credits, amount_cents, paid_at IS NOT NULL AS paid FROM purchases ORDER BY amount_cents").all();
  assert.deepEqual(rows.map(r => [r.credits, r.amount_cents, r.paid]), [[500, 500, 1], [2500, 2000, 1]]);
});

test("chat reserve/settle, insufficient balance, and rate limit", async t => {
  const { db, env, credits } = setup(t);
  mockFetch(t);
  db.exec("UPDATE accounts SET credits=500 WHERE id='buyer'");
  const token = "x".repeat(43);
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(createHash("sha256").update(token).digest("base64url"), "buyer", 4102444800);
  const headers = { Authorization: "Bearer " + token };
  const complete = (e = env) => worker.fetch(new Request("https://example.invalid/v1/chat/completions", {
    method: "POST", headers, body: JSON.stringify({ max_tokens: 1800, messages: [{ role: "user", content: "Check this." }] }),
  }), e);
  assert.equal((await complete()).status, 200);
  const account = await worker.fetch(new Request("https://example.invalid/v1/account", { headers }), env);
  const body = await account.json();
  assert.equal(body.credits, 498);
  assert.equal(body.packs.length, 2);
  const settled = db.prepare("SELECT reserved, charged, total_tokens FROM completions").get();
  assert.equal(settled.charged, 2);
  assert.equal(settled.total_tokens, 1500);
  assert.ok(settled.reserved >= settled.charged);

  db.exec("UPDATE accounts SET credits=2 WHERE id='buyer'");
  const responses = await Promise.all([complete(), complete()]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 402]);
  assert.equal(credits(), 0);

  const limited = { ...env, REQUESTS_PER_MINUTE: "1" };
  db.exec("UPDATE accounts SET credits=500 WHERE id='buyer'; DELETE FROM rate_limits");
  assert.equal((await complete(limited)).status, 200);
  assert.equal((await complete(limited)).status, 429);
});

test("upstream failure leaves a pending reservation for reconciliation", async t => {
  const { db, env, credits } = setup(t);
  mockFetch(t, { upstream: async () => { throw new Error("simulated timeout"); } });
  db.exec("UPDATE accounts SET credits=500 WHERE id='buyer'");
  const token = "y".repeat(43);
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(createHash("sha256").update(token).digest("base64url"), "buyer", 4102444800);
  const response = await worker.fetch(new Request("https://example.invalid/v1/chat/completions", {
    method: "POST", headers: { Authorization: "Bearer " + token },
    body: JSON.stringify({ max_tokens: 1800, messages: [{ role: "user", content: "Check this." }] }),
  }), env);
  assert.equal(response.status, 502);
  const pending = db.prepare("SELECT reserved, charged FROM completions WHERE charged IS NULL").all();
  assert.equal(pending.length, 1);
  assert.equal(credits(), 500 - pending[0].reserved);
});

test("simulated upstream settles without calling a provider", async t => {
  const { db, env, credits } = setup(t);
  db.exec("UPDATE accounts SET credits=500 WHERE id='buyer'");
  const token = "z".repeat(43);
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(createHash("sha256").update(token).digest("base64url"), "buyer", 4102444800);
  const response = await worker.fetch(new Request("https://example.invalid/v1/chat/completions", {
    method: "POST", headers: { Authorization: "Bearer " + token },
    body: JSON.stringify({ max_tokens: 1800, messages: [{ role: "user", content: "Check this sentence please." }] }),
  }), { ...env, SIMULATED_UPSTREAM: "1" });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.ok(payload.usage.total_tokens > 0);
  const row = db.prepare("SELECT reserved, charged, total_tokens FROM completions").get();
  assert.equal(row.total_tokens, payload.usage.total_tokens);
  assert.equal(credits(), 500 - row.charged);
});

test("upstream redirects fail closed without granting or orphaning purchases", async t => {
  const { db, env, credits } = setup(t);
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(opts.redirect, "manual");
    return new Response(null, { status: 302, headers: { Location: "https://evil.invalid/" } });
  });
  await assert.rejects(
    checkout(Response.json({ packId: "starter" }), env, "buyer"), /Unexpected redirect/);
  assert.equal(credits(), 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n, 0);
});

test("live mode refuses test keys, test mode refuses live keys, live grants once", async t => {
  const { env, credits, deliver } = setup(t);
  const sessions = mockFetch(t);
  const start = (overrides) => checkout(Response.json({ packId: "starter" }), { ...env, ...overrides }, "buyer");
  await assert.rejects(start({ STRIPE_MODE: "live" }), /Stripe live secret/);
  await assert.rejects(start({ STRIPE_SECRET_KEY: "sk_live_fixture" }), /Stripe test secret/);
  await assert.rejects(start({ STRIPE_MODE: undefined }), /not configured/);
  assert.equal(sessions.length, 0);
  const liveEnv = { ...env, STRIPE_MODE: "live", STRIPE_SECRET_KEY: "sk_live_fixture" };
  await checkout(Response.json({ packId: "starter" }), liveEnv, "buyer");
  const session = sessions[0];
  assert.equal(session.livemode, true);
  // A test-mode webhook delivery of the live session grants nothing.
  await deliver(session, { livemode: false });
  assert.equal(credits(), 0);
  const deliverLive = (s2) => {
    const body = JSON.stringify({ type: "checkout.session.completed", livemode: true, data: { object: s2 } });
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", env.STRIPE_WEBHOOK_SECRET).update(ts + "." + body).digest("hex");
    return webhook(new Request("https://example.invalid/stripe/webhook", {
      method: "POST", body, headers: { "Stripe-Signature": "t=" + ts + ",v1=" + sig },
    }), liveEnv);
  };
  await deliverLive(session);
  await deliverLive(session);
  assert.equal(credits(), 500);
});
