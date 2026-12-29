import { checkout, webhook } from "./stripe.mjs";

const safeToken = /^[A-Za-z0-9_-]{43}$/;
const encoder = new TextEncoder();

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });


// redirect: "error" throws on Workers at our compatibility date without the
// fetch_redirect_error flag; manual + explicit 3xx check fails closed instead.
export async function fetchNoRedirect(url, init = {}) {
  const response = await fetch(url, { ...init, redirect: "manual" });
  if (response.status >= 300 && response.status < 400) {
    throw new HttpError(502, "Unexpected redirect from " + new URL(url).origin);
  }
  return response;
}

export const statement = (env, sql, ...values) => env.DB.prepare(sql).bind(...values);
export const epoch = () => Math.floor(Date.now() / 1000);

export async function readJson(request) {
  try {
    const data = await request.json();
    if (data === null || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new HttpError(400, "Expected a JSON object");
  }
}

export function publicOrigin(env) {
  const url = new URL(env.PUBLIC_ORIGIN);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("PUBLIC_ORIGIN must use HTTPS");
  }
  return url.origin;
}

export function packs(env) {
  const values = JSON.parse(env.CREDIT_PACKS);
  if (!Array.isArray(values) || values.length === 0) throw new Error("Missing credit packs");
  const ids = new Set();
  return values.map(({ id, credits, amountCents }) => {
    if (!/^[a-z0-9_-]+$/.test(id) || ids.has(id) ||
        !positiveInteger(credits) || !positiveInteger(amountCents)) {
      throw new Error("Invalid credit pack");
    }
    ids.add(id);
    return { id, credits, amountCents };
  });
}

const positiveInteger = (value) => Number.isSafeInteger(value) && value > 0;
const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (value) => base64url(await crypto.subtle.digest("SHA-256", encoder.encode(value)));

function browserMessage(message, headers = {}) {
  return new Response(message, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      ...headers,
    },
  });
}

async function startLogin(env, url) {
  const challenge = url.searchParams.get("challenge");
  if (!safeToken.test(challenge ?? "")) throw new HttpError(400, "Invalid sign-in challenge");
  const state = randomToken();
  const verifier = randomToken();
  const now = epoch();
  await env.DB.batch([
    statement(env, "DELETE FROM logins WHERE expires <= ?", now),
    statement(env, "INSERT INTO logins VALUES (?, ?, ?, NULL, ?) ON CONFLICT(challenge) DO NOTHING",
      state, challenge, verifier, now + 600),
  ]);
  const login = await statement(env,
    "SELECT state, github_verifier FROM logins WHERE challenge = ?", challenge).first();
  const github = new URL("https://github.com/login/oauth/authorize");
  github.search = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: publicOrigin(env) + "/auth/github/callback",
    state: login.state,
    code_challenge: await hash(login.github_verifier),
    code_challenge_method: "S256",
  });
  return new Response(null, { status: 302, headers: {
    Location: github.href,
    "Set-Cookie": "__Host-pencraft_oauth=" + login.state + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  } });
}

async function finishLogin(request, env, url) {
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const stateCookie = request.headers.get("Cookie")?.match(/(?:^|;\s*)__Host-pencraft_oauth=([A-Za-z0-9_-]+)/)?.[1];
  if (!code || !safeToken.test(state ?? "") || stateCookie !== state) {
    throw new HttpError(400, "Sign-in failed. Start again from Pencraft.");
  }
  const login = await statement(env,
    "SELECT github_verifier FROM logins WHERE state = ? AND account_id IS NULL AND expires > ?",
    state, epoch()).first();
  if (!login) throw new HttpError(400, "Sign-in expired. Start again from Pencraft.");
  const grant = await fetchNoRedirect("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      redirect_uri: publicOrigin(env) + "/auth/github/callback",
      code, code_verifier: login.github_verifier,
    }),
  });
  const grantBody = await grant.json().catch(() => null);
  const githubToken = grantBody?.access_token;
  if (!grant.ok || typeof githubToken !== "string") {
    // Log only a short GitHub error code (for example bad_verification_code).
    // Never log the code, secret, token or any free-form provider text.
    const errorCode = typeof grantBody?.error === "string" && /^[a-z0-9_]{1,64}$/.test(grantBody.error)
      ? grantBody.error : "no_error_field";
    console.error("GitHub token exchange failed", grant.status, errorCode);
    throw new HttpError(400, "GitHub sign-in failed");
  }
  const profile = await fetchNoRedirect("https://api.github.com/user", {
    headers: { Authorization: "Bearer " + githubToken, "User-Agent": "Pencraft Cloud", Accept: "application/vnd.github+json" },
  });
  const user = await profile.json().catch(() => null);
  if (!profile.ok || !positiveInteger(user?.id)) throw new HttpError(502, "Could not read GitHub identity");
  const account = "github:" + user.id;
  await env.DB.batch([
    statement(env, "INSERT INTO accounts (id) VALUES (?) ON CONFLICT(id) DO NOTHING", account),
    statement(env, "UPDATE logins SET account_id = ? WHERE state = ? AND account_id IS NULL AND expires > ?",
      account, state, epoch()),
  ]);
  return browserMessage("Signed in to Pencraft Cloud. You can return to the app.", {
    "Set-Cookie": "__Host-pencraft_oauth=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0",
  });
}

async function exchangeLogin(request, env) {
  const { verifier } = await readJson(request);
  if (typeof verifier !== "string" || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) {
    throw new HttpError(400, "Invalid sign-in verifier");
  }
  const now = epoch();
  const login = await statement(env,
    "SELECT account_id, state FROM logins WHERE challenge = ? AND expires > ?",
    await hash(verifier), now).first();
  if (!login?.account_id) return json({ status: "pending" }, 202);
  if (typeof env.SESSION_SECRET !== "string" || encoder.encode(env.SESSION_SECRET).byteLength < 32) throw new Error("Missing session secret");
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.SESSION_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const token = base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(login.state + ":" + verifier)));
  await statement(env, "INSERT INTO sessions VALUES (?, ?, ?) ON CONFLICT(hash) DO NOTHING",
    await hash(token), login.account_id, now + 30 * 86400).run();
  return json({ token });
}

async function authenticate(request, env) {
  const token = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i)?.[1];
  if (!token) throw new HttpError(401, "Sign in to Pencraft Cloud");
  const session = await statement(env,
    "SELECT account_id FROM sessions WHERE hash = ? AND expires > ?", await hash(token), epoch()).first();
  if (!session) throw new HttpError(401, "Your Pencraft Cloud session has expired");
  return session.account_id;
}

async function enforceRateLimit(env, account) {
  const limit = Number(env.REQUESTS_PER_MINUTE);
  if (!positiveInteger(limit)) throw new Error("Invalid request rate");
  const minute = Math.floor(epoch() / 60);
  const row = await statement(env, `
    INSERT INTO rate_limits VALUES (?, ?, 1)
    ON CONFLICT(account_id) DO UPDATE SET
      requests = CASE WHEN minute = excluded.minute THEN requests + 1 ELSE 1 END,
      minute = excluded.minute
    WHERE minute < excluded.minute OR (minute = excluded.minute AND requests < ?)
    RETURNING requests`, account, minute, limit).first();
  if (!row) throw new HttpError(429, "Too many requests. Try again in a minute.");
}

async function complete(request, env, account) {
  const { messages, stream, max_tokens, max_completion_tokens, temperature } = await readJson(request);
  const maxTokens = max_completion_tokens ?? max_tokens ?? 1024;
  if ((stream != null && stream !== false) || !positiveInteger(maxTokens) ||
      !Array.isArray(messages) || messages.length === 0 ||
      !messages.every((item) => ["system", "developer", "user", "assistant"].includes(item?.role) &&
        typeof item.content === "string") ||
      (temperature !== undefined && !(typeof temperature === "number" && temperature >= 0 && temperature <= 2))) {
    throw new HttpError(400, "Expected non-streaming text messages and a positive token budget");
  }
  const upstream = new URL(env.UPSTREAM_URL);
  if (upstream.protocol !== "https:" || !env.UPSTREAM_MODEL || !env.UPSTREAM_API_KEY) {
    throw new Error("Missing or invalid upstream configuration");
  }
  const tokenRate = Number(env.CREDITS_PER_1000_TOKENS);
  const markup = Number(env.MARKUP_BPS);
  if (!positiveInteger(tokenRate) || !Number.isSafeInteger(markup) || markup < 0) {
    throw new Error("Invalid token price");
  }
  const cost = (tokens) => Math.ceil(tokens * tokenRate * (10000 + markup) / 10000000);
  const cleanMessages = messages.map(({ role, content }) => ({ role, content }));
  const inputBudget = encoder.encode(JSON.stringify(cleanMessages)).byteLength + 64;
  const reserved = cost(inputBudget + maxTokens);
  if (!positiveInteger(reserved)) throw new HttpError(400, "Invalid request cost");
  const id = crypto.randomUUID();
  const hold = await statement(env, `
    INSERT INTO completions (id, account_id, reserved, created)
    SELECT ?, id, ?, ? FROM accounts WHERE id = ? AND credits >= ?
    RETURNING id`, id, reserved, epoch(), account, reserved).first();
  if (!hold) throw new HttpError(402, "Insufficient Cloud credits for this request");
  const settle = (charged, tokens) => statement(env,
    "UPDATE completions SET charged = ?, total_tokens = ? WHERE id = ? AND charged IS NULL",
    charged, tokens, id).run();
  try {
    // Test-only simulated upstream (SIMULATED_UPSTREAM=1): non-billable, calls
    // no model provider, and must never be set outside the isolated test
    // environment. Evidence produced with it must be labeled simulated.
    if (env.SIMULATED_UPSTREAM === "1") {
      if (env.STRIPE_MODE !== "test") throw new Error("Simulated upstream is test-only");
      const inputTokens = Math.ceil(JSON.stringify(cleanMessages).length / 4);
      const outputTokens = Math.min(maxTokens, 16);
      const tokens = inputTokens + outputTokens;
      const charged = cost(tokens);
      if (!positiveInteger(charged) || charged > reserved) {
        throw new HttpError(502, "Simulated upstream did not return usable billing data");
      }
      await settle(charged, tokens);
      return json({
        id: "simulated-" + id, object: "chat.completion", model: env.UPSTREAM_MODEL,
        choices: [{ index: 0, message: { role: "assistant", content: "Simulated correction." }, finish_reason: "stop" }],
        usage: { prompt_tokens: inputTokens, completion_tokens: outputTokens, total_tokens: tokens },
      });
    }
    const response = await fetchNoRedirect(upstream, {
      signal: AbortSignal.timeout(90000),
      method: "POST",
      headers: { Authorization: "Bearer " + env.UPSTREAM_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ model: env.UPSTREAM_MODEL, messages: cleanMessages, stream: false, max_tokens: maxTokens, temperature }),
    });
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500) await settle(0, 0);
      throw new HttpError(502, "The configured AI provider rejected the request");
    }
    const payload = await response.json().catch(() => null);
    const tokens = payload?.usage?.total_tokens;
    const charged = cost(tokens);
    if (!positiveInteger(tokens) || !positiveInteger(charged) || charged > reserved) {
      throw new HttpError(502, "The configured AI provider did not return usable billing data");
    }
    await settle(charged, tokens);
    return json(payload);
  } catch (error) {
    // HttpError messages are written here and safe to log. Other errors can
    // carry provider text, URLs or request details, so log only the error name.
    const safeDetail = error instanceof HttpError ? error.status + " " + error.message : error instanceof Error ? error.name : "error";
    console.error("Cloud completion failed", id, safeDetail);
    throw error instanceof HttpError ? error : new HttpError(502, "Could not complete the Cloud request");
  }
}

async function route(request, env) {
  const url = new URL(request.url);
  const route = request.method + " " + url.pathname;
  switch (route) {
    case "GET /auth/github/start": return startLogin(env, url);
    case "GET /auth/github/callback": return finishLogin(request, env, url);
    case "POST /auth/session": return exchangeLogin(request, env);
    case "POST /stripe/webhook": return webhook(request, env);
    case "GET /health": return json({ ok: true });
    case "GET /checkout/success": return browserMessage("Payment submitted. Return to Pencraft to see your balance once payment is confirmed.");
    case "GET /checkout/cancel": return browserMessage("Checkout canceled. You can return to Pencraft.");
    case "GET /v1/account": {
      const account = await authenticate(request, env);
      const row = await statement(env, "SELECT credits FROM accounts WHERE id = ?", account).first();
      return json({ credits: Math.max(0, row.credits), packs: packs(env) });
    }
    case "POST /v1/checkout": {
      const account = await authenticate(request, env);
      await enforceRateLimit(env, account);
      return checkout(request, env, account);
    }
    case "POST /v1/chat/completions": {
      const account = await authenticate(request, env);
      await enforceRateLimit(env, account);
      return complete(request, env, account);
    }
    default: throw new HttpError(404, "Unknown Cloud endpoint");
  }
}

// The Pencraft website may sign in and buy credits in the browser. Only its
// origin, only the account routes; chat and webhooks stay non-CORS.
const WEB_ORIGIN = "https://habiff.github.io";
const WEB_ROUTES = new Set(["/auth/session", "/v1/account", "/v1/checkout"]);
function corsHeaders(request) {
  const url = new URL(request.url);
  if (request.headers.get("Origin") !== WEB_ORIGIN || !WEB_ROUTES.has(url.pathname)) return null;
  return {
    "Access-Control-Allow-Origin": WEB_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    if (request.method === "OPTIONS" && cors) return new Response(null, { status: 204, headers: cors });
    let response;
    try {
      response = await route(request, env);
    } catch (error) {
      if (error instanceof HttpError) {
        response = json({ error: { message: error.message } }, error.status);
      } else {
        console.error("Cloud handler failed", new URL(request.url).pathname, error instanceof Error ? error.name : "error");
        response = json({ error: { message: "Pencraft Cloud could not process the request" } }, 500);
      }
    }
    if (!cors) return response;
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(cors)) headers.set(key, value);
    return new Response(response.body, { status: response.status, headers });
  },
};
