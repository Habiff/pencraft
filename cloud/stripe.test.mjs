import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "./worker.mjs";
import { createHash, createHmac } from "node:crypto";
import { checkout, webhook } from "./stripe.mjs";

test("account-bound checkout and exactly-once fulfillment", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("./migrations/0001_cloud.sql", import.meta.url), "utf8"));
  db.exec("INSERT INTO accounts(id) VALUES ('buyer')");
  const env = {
    DB: { prepare: sql => ({ bind: (...args) => ({run: () => db.prepare(sql).run(...args), first: () => db.prepare(sql).get(...args)}) }) },
    STRIPE_ACCOUNT_ID: "acct_fixture", STRIPE_SECRET_KEY: "sk_test_fixture",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture", PUBLIC_ORIGIN: "https://example.invalid",
    CREDIT_PACKS: JSON.stringify([{ id: "starter", amountCents: 500, credits: 500 }]),
  };
  let purchase;
  const session = { id: "cs_test_fixture", object: "checkout.session", mode: "payment",
    livemode: false, currency: "usd", payment_status: "paid", amount_total: 500 };
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (String(url) === "https://proxy.invalid/v1/chat/completions") {
      assert.equal(JSON.parse(opts.body).model, "test-model");
      return Response.json({ choices: [{message:{content:"Corrected."}}], usage:{total_tokens:1500} });
    }
    if (url === "https://api.stripe.com/v1/account") return Response.json({ id: "acct_fixture" });
    assert.equal(url, "https://api.stripe.com/v1/checkout/sessions");
    purchase = opts.body.get("client_reference_id");
    assert.equal(opts.body.get("line_items[0][price_data][unit_amount]"), "500");
    session.client_reference_id = purchase;
    session.metadata = { application: opts.body.get("metadata[application]"), purchase: opts.body.get("metadata[purchase]") };
    return Response.json({ ...session, url: "https://checkout.stripe.com/test" });
  });
  const start = overrides => checkout(Response.json({ packId: "starter" }), { ...env, ...overrides }, "buyer");
  await assert.rejects(start({ STRIPE_ACCOUNT_ID: "acct_other" }), /verified/);
  await assert.rejects(start({ STRIPE_SECRET_KEY: "invalid" }), /test secret/);
  assert.equal(purchase, undefined);
  await start({});
  const credits = () => db.prepare("SELECT credits FROM accounts WHERE id='buyer'").get().credits;
  const deliver = (changes = {}, secret = env.STRIPE_WEBHOOK_SECRET) => {
    const body = JSON.stringify({ type: "checkout.session.completed", livemode: false, data: { object: { ...session, ...changes } } });
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", secret).update(ts + "." + body).digest("hex");
    return webhook(new Request("https://example.invalid/stripe/webhook", {
      method: "POST", body, headers: { "Stripe-Signature": "t=" + ts + ",v1=" + sig },
    }), env);
  };
  await assert.rejects(deliver({}, "wrong"), /signature/);
  for (const changes of [{amount_total: 1}, {currency:"eur"}, {payment_status:"unpaid"}, {metadata:{}}, {livemode:true}, {id:"cs_test_wrong"}]) await deliver(changes);
  assert.equal(credits(), 0);
  await Promise.all([deliver(), deliver()]);
  assert.equal(credits(), 500);
  Object.assign(env, { REQUESTS_PER_MINUTE: "30", UPSTREAM_URL: "https://proxy.invalid/v1/chat/completions",
    UPSTREAM_API_KEY: "fixture", UPSTREAM_MODEL: "test-model", CREDITS_PER_1000_TOKENS: "1", MARKUP_BPS: "0" });
  const token = "x".repeat(43);
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(createHash("sha256").update(token).digest("base64url"), "buyer", 4102444800);
  const headers = { Authorization: "Bearer " + token };
  const complete = () => worker.fetch(new Request("https://example.invalid/v1/chat/completions", {
    method: "POST", headers, body: JSON.stringify({ max_tokens: 1800, messages: [{role: "user", content: "Check this."}] }),
  }), env);
  assert.equal((await complete()).status, 200);
  const account = await worker.fetch(new Request("https://example.invalid/v1/account", { headers }), env);
  assert.equal((await account.json()).credits, 498);
  db.exec("UPDATE accounts SET credits=2 WHERE id='buyer'");
  const responses = await Promise.all([complete(), complete()]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 402]);
  assert.equal(credits(), 0);
});
