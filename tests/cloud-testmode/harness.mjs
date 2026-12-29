// Offline test-mode harness for the Pencraft Cloud Worker:
// - SQLite (node:sqlite) stands in for D1.
// - The real Worker fetch handler runs behind a loopback HTTPS server.
// - A local loopback fake Stripe/GitHub HTTP server receives every external
//   request the Worker makes (all other external hosts are blocked).
// - A loopback HTTPS fake AI upstream exercises reservation/settlement.
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const MIGRATIONS_DIR = new URL("../../cloud/migrations/", import.meta.url);

/** Apply migration SQL files in filename order, optionally starting at or stopping after one file. */
export function applyMigrations(db, { from = null, through = null } = {}) {
  const files = readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith(".sql")).sort();
  const applied = [];
  for (const file of files) {
    if (from && file < from) continue;
    if (through && file > through) break;
    db.exec(readFileSync(new URL(file, MIGRATIONS_DIR), "utf8"));
    applied.push(file);
  }
  return applied;
}

/** D1-shaped adapter over node:sqlite. Mirrors the adapter used by cloud tests. */
export function createD1(db) {
  const wrap = (sql, args = []) => ({
    run: () => db.prepare(sql).run(...args),
    first: () => db.prepare(sql).get(...args) ?? null,
    all: () => db.prepare(sql).all(...args),
    bind: (...next) => wrap(sql, next),
  });
  return {
    prepare: (sql) => wrap(sql),
    batch: async (statements) => {
      for (const statement of statements) statement.run();
    },
  };
}

export function openDatabase({ through = null } = {}) {
  const db = new DatabaseSync(":memory:");
  const applied = applyMigrations(db, { through });
  return { db, DB: createD1(db), applied, close: () => db.close() };
}

export function readTls(certDir) {
  return {
    key: readFileSync(certDir + "/server.key"),
    cert: readFileSync(certDir + "/server.pem"),
  };
}

/** Add a fresh account and bearer session directly to the ledger. */
export function addAccount(db, id, credits = 0) {
  db.prepare("INSERT OR IGNORE INTO accounts(id, credits) VALUES (?, ?)").run(id, credits);
  db.prepare("UPDATE accounts SET credits = ? WHERE id = ?").run(credits, id);
}

export function addSession(db, accountId, { token = randomBytes(32).toString("base64url"), expires = 4102444800 } = {}) {
  db.prepare("INSERT OR REPLACE INTO sessions VALUES (?, ?, ?)").run(
    createHash("sha256").update(token).digest("base64url"),
    accountId,
    expires,
  );
  return token;
}

export function creditsOf(db, accountId) {
  return db.prepare("SELECT credits FROM accounts WHERE id = ?").get(accountId)?.credits;
}

export function signStripeWebhook(secret, body, timestamp = Math.floor(Date.now() / 1000)) {
  const signature = createHmac("sha256", secret).update(timestamp + "." + body).digest("hex");
  return "t=" + timestamp + ",v1=" + signature;
}

/** Read a Node request body and build a Fetch Request for the Worker. */
async function toRequest(req, origin) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  }
  const method = req.method ?? "GET";
  const body = method === "GET" || method === "HEAD" ? undefined : Buffer.concat(chunks);
  return new Request(origin + req.url, { method, headers, body });
}

async function writeResponse(res, response) {
  const headers = {};
  for (const [key, value] of response.headers.entries()) headers[key] = value;
  res.writeHead(response.status, headers);
  res.end(Buffer.from(await response.arrayBuffer()));
}

/** Start the real Worker fetch handler behind a loopback HTTPS server. */
export async function startWorkerServer(worker, env, tls) {
  const server = createHttpsServer(tls, async (req, res) => {
    try {
      const origin = "https://localhost:" + server.address().port;
      const response = await worker.fetch(await toRequest(req, origin), env);
      await writeResponse(res, response);
    } catch (error) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end("harness error: " + (error instanceof Error ? error.name : "error"));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  return {
    origin: "https://localhost:" + port,
    port,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** Fake AI upstream served over loopback HTTPS so the Worker's fetch is real. */
export async function startFakeUpstream(tls, fixture) {
  const state = {
    // ok | 400 | 500 | malformed-json | no-usage
    mode: "ok",
    totalTokens: 1500,
    calls: [],
  };
  const server = createHttpsServer(tls, async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
      res.writeHead(404, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: { message: "Unknown endpoint" } }));
    }
    let body = null;
    try {
      body = JSON.parse(raw);
    } catch {
      body = null;
    }
    state.calls.push({
      authorization: req.headers.authorization,
      contentType: req.headers["content-type"],
      body,
    });
    if (req.headers.authorization !== "Bearer " + fixture.upstreamKey) {
      res.writeHead(401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: { message: "Missing bearer token" } }));
    }
    if (state.mode === "400") {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: { message: "bad request " + fixture.canary } }));
    }
    if (state.mode === "500") {
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: { message: "upstream failure " + fixture.canary } }));
    }
    if (state.mode === "malformed-json") {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end("<html>" + fixture.canary + "</html>");
    }
    if (state.mode === "no-usage") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ choices: [{ message: { content: "Ok" } }] }));
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      id: "simulated-local-" + state.calls.length,
      object: "chat.completion",
      model: body?.model ?? "local-model",
      choices: [{ index: 0, message: { role: "assistant", content: "Simulated correction." }, finish_reason: "stop" }],
      usage: { prompt_tokens: state.totalTokens - 16, completion_tokens: 16, total_tokens: state.totalTokens },
    }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  return {
    state,
    url: "https://localhost:" + port + "/v1/chat/completions",
    origin: "https://localhost:" + port,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/**
 * Route the Worker's external HTTP calls to the loopback fakes, and block every
 * other non-loopback request so nothing leaves this machine. Loopback calls
 * (the Worker's upstream, and the desktop client's calls to the local Worker)
 * pass through to the real fetch implementation.
 */
export function installFetchShim(externalBaseUrl) {
  const realFetch = globalThis.fetch.bind(globalThis);
  const interceptedHosts = new Set(["api.stripe.com", "github.com", "api.github.com"]);
  const blocked = [];
  const routed = [];
  globalThis.fetch = async (input, init = {}) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw);
    if (interceptedHosts.has(url.hostname)) {
      const target = new URL(url.pathname + url.search, externalBaseUrl);
      const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
      routed.push(url.origin + url.pathname);
      return realFetch(target, { ...init, headers, redirect: init.redirect ?? "manual" });
    }
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return realFetch(input, init);
    blocked.push(url.origin + url.pathname);
    throw new Error("Blocked external request in local test-mode harness: " + url.origin);
  };
  return {
    routed,
    blocked,
    restore: () => {
      globalThis.fetch = realFetch;
    },
  };
}

/** Fetch a URL on a loopback server and return status, headers and parsed body text. */
export async function request(url, init = {}) {
  const response = await fetch(url, init);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, headers: response.headers, text, json };
}

export function fileUrl(path) {
  return path instanceof URL ? path : new URL(path, import.meta.url);
}

export function here(name) {
  return fileURLToPath(new URL(name, import.meta.url));
}
