// Logging hygiene checks for Cloud error paths. Every secret below is a
// synthetic canary. No network request leaves this process.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import worker from "../../cloud/worker.mjs";

const CANARY = "PC-CANARY-9a3f1e-LOGGING";
const BASE = "https://cloud.test.invalid";

function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of readdirSync(new URL("../../cloud/migrations/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec(readFileSync(new URL("../../cloud/migrations/" + file, import.meta.url), "utf8"));
  }
  db.exec("INSERT INTO accounts(id, credits) VALUES ('buyer', 500)");
  const wrap = (sql, args = []) => ({
    run: () => db.prepare(sql).run(...args),
    first: () => db.prepare(sql).get(...args) ?? null,
    bind: (...next) => wrap(sql, next),
  });
  const env = {
    DB: { prepare: (sql) => wrap(sql), batch: async (items) => { for (const item of items) item.run(); } },
    PUBLIC_ORIGIN: BASE,
    GITHUB_CLIENT_ID: "gh-client",
    GITHUB_CLIENT_SECRET: "gh-secret-" + CANARY,
    SESSION_SECRET: "session-secret-" + "s".repeat(40),
    STRIPE_MODE: "test",
    STRIPE_ACCOUNT_ID: "acct_fixture",
    STRIPE_SECRET_KEY: "sk_test_" + CANARY,
    STRIPE_WEBHOOK_SECRET: "whsec_" + CANARY,
    CREDIT_PACKS: JSON.stringify([{ id: "starter", amountCents: 500, credits: 500 }]),
    REQUESTS_PER_MINUTE: "1000",
    CREDITS_PER_1000_TOKENS: "1",
    MARKUP_BPS: "0",
    UPSTREAM_URL: "https://proxy.invalid/v1/chat/completions",
    UPSTREAM_MODEL: "test-model",
    UPSTREAM_API_KEY: "upstream-key-" + CANARY,
  };
  db.prepare("INSERT INTO sessions VALUES (?, 'buyer', ?)").run(
    createHash("sha256").update("k".repeat(43)).digest("base64url"), 4102444800);
  return { db, env };
}

function captureErrors(t) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => { lines.push(args.map(String).join(" ")); };
  t.after(() => { console.error = original; });
  return lines;
}

function assertNoCanary(text, where) {
  assert.ok(!String(text).includes(CANARY), `${where} leaked the canary`);
}

test("Cloud completion errors never log provider text or prompt content", async (t) => {
  const { env } = setup(t);
  const logs = captureErrors(t);
  let handler = async () => new Response("<html>" + CANARY + "</html>", { status: 200 });
  t.mock.method(globalThis, "fetch", (...args) => handler(...args));
  const payload = { max_tokens: 100, messages: [{ role: "user", content: "Check " + CANARY }] };
  const send = () => worker.fetch(new Request(BASE + "/v1/chat/completions", {
    method: "POST", headers: { Authorization: "Bearer " + "k".repeat(43) }, body: JSON.stringify(payload),
  }), env);

  const malformed = await send();
  assert.equal(malformed.status, 502);
  assertNoCanary(await malformed.text(), "malformed provider response");

  handler = async () => { throw new Error("socket closed " + CANARY); };
  const network = await send();
  assert.equal(network.status, 502);
  assertNoCanary(await network.text(), "network error response");
  assert.ok(logs.length >= 2);
  assert.ok(logs.some((line) => line.includes("Cloud completion failed")));
  for (const line of logs) assertNoCanary(line, "console.error");
});

test("Cloud sign-in failures log only a bounded GitHub error code", async (t) => {
  const { env } = setup(t);
  const logs = captureErrors(t);
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const start = await worker.fetch(new Request(BASE + "/auth/github/start?challenge=" + challenge), env);
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const cookie = { Cookie: "__Host-pencraft_oauth=" + state };

  let body = { error: CANARY, error_description: CANARY };
  t.mock.method(globalThis, "fetch", async () => Response.json(body));
  const first = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code&state=" + state, { headers: cookie }), env);
  assert.equal(first.status, 400);
  assertNoCanary(await first.text(), "GitHub failure response");
  assert.ok(logs.some((line) => line.includes("GitHub token exchange failed") && line.includes("no_error_field")));

  body = { error: "bad_verification_code", error_description: "detail " + CANARY };
  const second = await worker.fetch(new Request(BASE + "/auth/github/callback?code=gh-code&state=" + state, { headers: cookie }), env);
  assert.equal(second.status, 400);
  assert.ok(logs.some((line) => line.includes("GitHub token exchange failed") && line.includes("bad_verification_code")));
  for (const line of logs) {
    assertNoCanary(line, "console.error");
    assert.ok(!line.includes(state));
    assert.ok(!line.includes(verifier));
    assert.ok(!line.includes("gh-code"));
  }
});

test("Stripe checkout errors do not log Stripe error messages or key fragments", async (t) => {
  const { db, env } = setup(t);
  const logs = captureErrors(t);
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url) === "https://api.stripe.com/v1/account") return Response.json({ id: "acct_fixture" });
    assert.equal(String(url), "https://api.stripe.com/v1/checkout/sessions");
    return Response.json({ error: {
      type: "invalid_request_error",
      code: "resource_missing",
      param: "line_items",
      message: "Invalid API key provided: sk_test_" + CANARY,
    } }, { status: 400 });
  });
  const response = await worker.fetch(new Request(BASE + "/v1/checkout", {
    method: "POST",
    headers: { Authorization: "Bearer " + "k".repeat(43), "Content-Type": "application/json" },
    body: JSON.stringify({ packId: "starter" }),
  }), env);
  assert.equal(response.status, 502);
  const text = await response.text();
  assertNoCanary(text, "checkout failure response");
  assert.ok(logs.some((line) => line.includes("Stripe Checkout create failed") && line.includes("invalid_request_error")));
  for (const line of logs) assertNoCanary(line, "console.error");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM purchases").get().n, 0);
});
