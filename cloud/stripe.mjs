import { epoch, fetchNoRedirect, HttpError, json, packs, publicOrigin, readJson, statement } from "./worker.mjs";

export function stripeMode(env) {
  if (env.STRIPE_MODE !== "test" && env.STRIPE_MODE !== "live") {
    throw new HttpError(503, "Cloud checkout is not configured");
  }
  return env.STRIPE_MODE;
}

export async function checkout(request, env, account) {
  const { packId } = await readJson(request);
  const pack = packs(env).find((entry) => entry.id === packId);
  if (!pack) throw new HttpError(400, "Unknown credit pack");
  const mode = stripeMode(env);
  if (!new RegExp("^(sk|rk)_" + mode + "_").test(env.STRIPE_SECRET_KEY ?? "")) {
    throw new Error("A Stripe " + mode + " secret is required");
  }
  // A key from a different Stripe workspace must never route a purchase.
  if (!/^acct_[a-zA-Z0-9]+$/.test(env.STRIPE_ACCOUNT_ID ?? "")) {
    throw new HttpError(503, "Cloud checkout is not configured");
  }
  const identity = await fetchNoRedirect("https://api.stripe.com/v1/account", {
    headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY },
    signal: AbortSignal.timeout(8000),
  });
  if (!identity.ok || (await identity.json()).id !== env.STRIPE_ACCOUNT_ID) {
    throw new HttpError(503, "Cloud checkout account could not be verified");
  }
  const purchase = crypto.randomUUID();
  const origin = publicOrigin(env);
  await statement(env, "INSERT INTO purchases (id, account_id, credits, amount_cents) VALUES (?, ?, ?, ?)",
    purchase, account, pack.credits, pack.amountCents).run();
  let stripe;
  try {
    stripe = await fetchNoRedirect("https://api.stripe.com/v1/checkout/sessions", {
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
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(pack.amountCents),
      "line_items[0][price_data][product_data][name]": "Pencraft Cloud — " + pack.credits + " credits",
      "line_items[0][quantity]": "1",
      success_url: origin + "/checkout/success",
      cancel_url: origin + "/checkout/cancel",
    }),
    });
  } catch {
    await statement(env, "DELETE FROM purchases WHERE id = ? AND stripe_session IS NULL AND paid_at IS NULL", purchase).run();
    throw new HttpError(502, "Could not start Stripe Checkout");
  }
  const session = await stripe.json().catch(() => null);
  if (!stripe.ok) {
    // Stripe error text can echo key fragments, so log only bounded fields.
    const field = (value) => (typeof value === "string" ? value.slice(0, 64) : "none");
    console.error("Stripe Checkout create failed", stripe.status,
      field(session?.error?.type), field(session?.error?.code), field(session?.error?.param));
  }
  if (!stripe.ok || session?.livemode !== (mode === "live") || typeof session.url !== "string" ||
      typeof session.id !== "string" || !session.id.startsWith("cs_" + mode + "_")) {
    // No Checkout session exists for this row, so it can never be paid or granted.
    await statement(env, "DELETE FROM purchases WHERE id = ? AND stripe_session IS NULL AND paid_at IS NULL", purchase).run();
    throw new HttpError(502, "Could not start Stripe Checkout");
  }
  const url = new URL(session.url);
  if (url.origin !== "https://checkout.stripe.com") {
    await statement(env, "DELETE FROM purchases WHERE id = ? AND stripe_session IS NULL AND paid_at IS NULL", purchase).run();
    throw new HttpError(502, "Invalid Stripe Checkout URL");
  }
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

const PAID_EVENTS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);
const paymentIntentId = (value) =>
  typeof value === "string" && /^pi_[A-Za-z0-9_]{1,255}$/.test(value) ? value : null;

async function reversePurchase(env, paymentIntent, amountCents, kind) {
  if (!paymentIntent) return;
  await statement(env, `
    UPDATE purchases SET reversed_at = ?, reversal_kind = ?
    WHERE stripe_payment_intent = ? AND amount_cents = ? AND paid_at IS NOT NULL AND reversed_at IS NULL`,
    epoch(), kind, paymentIntent, amountCents).run();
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
  const mode = stripeMode(env);
  const live = mode === "live";
  if (event?.livemode !== live) return json({ received: true });
  if (event.account && event.account !== env.STRIPE_ACCOUNT_ID) return json({ received: true });

  if (PAID_EVENTS.has(event.type)) {
    const session = event.data?.object;
    if (session?.object !== "checkout.session" || session.livemode !== live ||
        session.metadata?.application !== "pencraft-cloud" ||
        session.metadata?.purchase !== session.client_reference_id ||
        session.mode !== "payment" || session.payment_status !== "paid" || session.currency !== "usd" ||
        typeof session.id !== "string" || !session.id.startsWith("cs_" + mode + "_") ||
        typeof session.client_reference_id !== "string" || !Number.isSafeInteger(session.amount_total)) {
      return json({ received: true });
    }
    // Store the PaymentIntent with the purchase so a later full refund or
    // dispute can find it without a Stripe API call. Credits are granted once.
    await statement(env, `
      UPDATE purchases SET paid_at = ?, stripe_payment_intent = COALESCE(?, stripe_payment_intent)
      WHERE id = ? AND amount_cents = ? AND stripe_session = ? AND paid_at IS NULL`,
      epoch(), paymentIntentId(session.payment_intent), session.client_reference_id,
      session.amount_total, session.id).run();
    return json({ received: true });
  }

  if (event.type === "charge.refunded") {
    // Only a full refund reverses credits automatically. Partial refunds and
    // unmatched charges stay manual operator reconciliation (see README).
    const charge = event.data?.object;
    if (charge?.object !== "charge" || charge.livemode !== live || charge.currency !== "usd" ||
        charge.refunded !== true ||
        !Number.isSafeInteger(charge.amount) || charge.amount <= 0 ||
        !Number.isSafeInteger(charge.amount_refunded) || charge.amount_refunded < charge.amount) {
      return json({ received: true });
    }
    await reversePurchase(env, paymentIntentId(charge.payment_intent), charge.amount, "refund");
    return json({ received: true });
  }

  if (event.type === "charge.dispute.created") {
    // Warning-only inquiries do not withdraw funds. A won dispute is restored
    // by operator reconciliation; see cloud/README.md.
    const dispute = event.data?.object;
    if (dispute?.object !== "dispute" || dispute.livemode !== live || dispute.currency !== "usd" ||
        (typeof dispute.status === "string" && dispute.status.startsWith("warning_")) ||
        !Number.isSafeInteger(dispute.amount) || dispute.amount <= 0) {
      return json({ received: true });
    }
    await reversePurchase(env, paymentIntentId(dispute.payment_intent), dispute.amount, "dispute");
    return json({ received: true });
  }

  return json({ received: true });
}
