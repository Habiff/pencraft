import { epoch, HttpError, json, packs, publicOrigin, readJson, statement } from "./worker.mjs";

export async function checkout(request, env, account) {
  const { packId } = await readJson(request);
  const pack = packs(env).find((entry) => entry.id === packId);
  if (!pack) throw new HttpError(400, "Unknown credit pack");
  if (!/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY ?? "")) {
    throw new Error("A Stripe test secret is required");
  }
  // A test key from a different Stripe workspace must never route a purchase.
  if (!/^acct_[a-zA-Z0-9]+$/.test(env.STRIPE_ACCOUNT_ID ?? "")) {
    throw new HttpError(503, "Cloud checkout is not configured");
  }
  const identity = await fetch("https://api.stripe.com/v1/account", {
    headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY },
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!identity.ok || (await identity.json()).id !== env.STRIPE_ACCOUNT_ID) {
    throw new HttpError(503, "Cloud checkout account could not be verified");
  }
  const purchase = crypto.randomUUID();
  const origin = publicOrigin(env);
  await statement(env, "INSERT INTO purchases (id, account_id, credits, amount_cents) VALUES (?, ?, ?, ?)",
    purchase, account, pack.credits, pack.amountCents).run();
  const stripe = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + env.STRIPE_SECRET_KEY,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": purchase,
    },
    body: new URLSearchParams({
      mode: "payment",
      client_reference_id: purchase,
      "metadata[application]": "pencraft-cloud",
      "metadata[pack]": pack.id,
      "metadata[purchase]": purchase,
      "payment_intent_data[metadata][application]": "pencraft-cloud",
      "payment_intent_data[metadata][purchase]": purchase,
      "payment_method_types[0]": "card",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(pack.amountCents),
      "line_items[0][price_data][product_data][name]": "Pencraft Cloud — " + pack.credits + " credits",
      "line_items[0][quantity]": "1",
      success_url: origin + "/checkout/success",
      cancel_url: origin + "/checkout/cancel",
    }),
    redirect: "error",
  });
  const session = await stripe.json();
  if (!stripe.ok || session.livemode !== false || typeof session.url !== "string" ||
      typeof session.id !== "string" || !session.id.startsWith("cs_test_")) {
    throw new HttpError(502, "Could not start Stripe Checkout");
  }
  const url = new URL(session.url);
  if (url.origin !== "https://checkout.stripe.com") throw new HttpError(502, "Invalid Stripe Checkout URL");
  await statement(env, "UPDATE purchases SET stripe_session = ? WHERE id = ?", session.id, purchase).run();
  return json({ url: url.href });
}

async function verifySignature(header, body, secret) {
  if (!header || typeof secret !== "string" || !secret.startsWith("whsec_")) return false;
  const fields = header.split(",").map((item) => item.trim().split("="));
  const timestamp = fields.find(([name]) => name === "t")?.[1];
  if (!/^\d+$/.test(timestamp ?? "") || Math.abs(epoch() - Number(timestamp)) > 300) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signed = encoder.encode(timestamp + "." + body);
  for (const [name, value] of fields) {
    if (name !== "v1" || !/^[0-9a-f]{64}$/.test(value ?? "")) continue;
    const signature = Uint8Array.from(value.match(/../g), (pair) => parseInt(pair, 16));
    if (await crypto.subtle.verify("HMAC", key, signature, signed)) return true;
  }
  return false;
}

export async function webhook(request, env) {
  const body = await request.text();
  if (!await verifySignature(request.headers.get("Stripe-Signature"), body, env.STRIPE_WEBHOOK_SECRET)) {
    throw new HttpError(400, "Invalid Stripe signature");
  }
  let event;
  try {
    event = JSON.parse(body);
  } catch {
    throw new HttpError(400, "Invalid Stripe event");
  }
  if (event?.livemode !== false || !["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) {
    return json({ received: true });
  }
  if (event.account && event.account !== env.STRIPE_ACCOUNT_ID) return json({ received: true });
  const session = event.data?.object;
  if (session?.object !== "checkout.session" || session.livemode !== false ||
      session.metadata?.application !== "pencraft-cloud" ||
      session.metadata?.purchase !== session.client_reference_id ||
      session.mode !== "payment" || session.payment_status !== "paid" || session.currency !== "usd" ||
      typeof session.id !== "string" || !session.id.startsWith("cs_test_") ||
      typeof session.client_reference_id !== "string" || !Number.isSafeInteger(session.amount_total)) {
    return json({ received: true });
  }
  await statement(env, `
    UPDATE purchases SET paid_at = ?
    WHERE id = ? AND amount_cents = ? AND stripe_session = ? AND paid_at IS NULL`,
    epoch(), session.client_reference_id, session.amount_total, session.id).run();
  return json({ received: true });
}
