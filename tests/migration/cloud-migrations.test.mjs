// Cloud D1 migration, upgrade and rollback checks (SQLite in memory stands in
// for D1; no network). Run with `node --test tests/migration/cloud-migrations.test.mjs`
// or through tests/migration/run.mjs.
//
// Covers: 0001 -> 0002 upgrade on a populated database, data/balance
// preservation, the 0002 reversal trigger, re-run and partial-apply behavior,
// new Worker before/after 0002, pre-0002 purchases, down-migration, and the
// v2.1.3 Worker running against the migrated schema.

import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createHash, createHmac } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import worker from '../../cloud/worker.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const migrationsDir = join(root, 'cloud', 'migrations')
const M1 = '0001_cloud.sql'
const M2 = '0002_billing_reversals.sql'
const sql = (name) => readFileSync(join(migrationsDir, name), 'utf8')
const BASE = 'https://cloud.test.invalid'

const DOWN_0002 = `
DROP TRIGGER IF EXISTS purchase_reversed;
DROP INDEX IF EXISTS purchases_payment_intent;
ALTER TABLE purchases DROP COLUMN stripe_payment_intent;
ALTER TABLE purchases DROP COLUMN reversed_at;
ALTER TABLE purchases DROP COLUMN reversal_kind;
`

function apply(db, files) {
  for (const file of files) db.exec(sql(file))
}

function d1(db) {
  const wrap = (statement, args = []) => ({
    run: () => db.prepare(statement).run(...args),
    first: () => db.prepare(statement).get(...args) ?? null,
    all: () => db.prepare(statement).all(...args),
    bind: (...next) => wrap(statement, next),
  })
  return {
    prepare: (statement) => wrap(statement),
    batch: async (statements) => { for (const item of statements) item.run() },
  }
}

function envFor(db, overrides = {}) {
  return {
    DB: d1(db),
    PUBLIC_ORIGIN: BASE,
    GITHUB_CLIENT_ID: 'gh-client-id',
    GITHUB_CLIENT_SECRET: 'gh-secret',
    SESSION_SECRET: 'session-secret-' + 's'.repeat(40),
    STRIPE_MODE: 'test',
    STRIPE_ACCOUNT_ID: 'acct_fixture',
    STRIPE_SECRET_KEY: 'sk_test_fixture',
    STRIPE_WEBHOOK_SECRET: 'whsec_fixture',
    CREDIT_PACKS: JSON.stringify([{ id: 'starter', amountCents: 500, credits: 500 }]),
    REQUESTS_PER_MINUTE: '1000',
    CREDITS_PER_1000_TOKENS: '1',
    MARKUP_BPS: '0',
    UPSTREAM_URL: 'https://proxy.invalid/v1/chat/completions',
    UPSTREAM_MODEL: 'test-model',
    UPSTREAM_API_KEY: 'fixture',
    ...overrides,
  }
}

function signedWebhook(db, event, env) {
  const body = JSON.stringify(event)
  const ts = Math.floor(Date.now() / 1000)
  const signature = createHmac('sha256', env.STRIPE_WEBHOOK_SECRET).update(ts + '.' + body).digest('hex')
  return worker.fetch(
    new Request(BASE + '/stripe/webhook', {
      method: 'POST',
      body,
      headers: { 'Stripe-Signature': `t=${ts},v1=${signature}` },
    }),
    env,
  )
}

function addSession(db, account, token) {
  const hash = createHash('sha256').update(token).digest('base64url')
  db.prepare('INSERT OR REPLACE INTO sessions (hash, account_id, expires) VALUES (?, ?, ?)').run(hash, account, 4102444800)
  return token
}

const credits = (db, account = 'buyer') => db.prepare('SELECT credits FROM accounts WHERE id = ?').get(account)?.credits
const columnNames = (db, table) => db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name)

const SESSION_FOR = (purchase, amount = 500, paymentIntent = 'pi_test_1') => ({
  id: 'cs_test_' + purchase,
  object: 'checkout.session',
  mode: 'payment',
  livemode: false,
  currency: 'usd',
  payment_status: 'paid',
  amount_total: amount,
  payment_intent: paymentIntent,
  client_reference_id: purchase,
  metadata: { application: 'pencraft-cloud', pack: 'starter', purchase },
})

test('0002 upgrades a populated 0001 database and keeps all rows, schema parts and balances', () => {
  const db = new DatabaseSync(':memory:')
  apply(db, [M1])
  db.exec("INSERT INTO accounts (id) VALUES ('a1'), ('a2')")
  db.prepare("UPDATE accounts SET credits = 1000 WHERE id = 'a1'").run()
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('p_paid', 'a1', 500, 500, 'cs_test_paid')").run()
  db.prepare("UPDATE purchases SET paid_at = 1700000001 WHERE id = 'p_paid'").run()
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents) VALUES ('p_unpaid', 'a2', 250, 250)").run()
  db.prepare("INSERT INTO completions (id, account_id, reserved, created) VALUES ('c1', 'a1', 200, 1700000000)").run()
  db.prepare("UPDATE completions SET charged = 150, total_tokens = 1500 WHERE id = 'c1'").run()
  db.prepare("INSERT INTO completions (id, account_id, reserved, created) VALUES ('c2', 'a1', 100, 1700000001)").run()
  db.prepare("INSERT INTO sessions (hash, account_id, expires) VALUES ('h1', 'a1', 4102444800)").run()
  db.prepare("INSERT INTO rate_limits (account_id, minute, requests) VALUES ('a1', 28000000, 3)").run()
  db.prepare("INSERT INTO logins (state, challenge, github_verifier, account_id, expires) VALUES ('s1', 'c1', 'v1', NULL, 4102444800)").run()

  const before = {
    accounts: db.prepare('SELECT id, credits FROM accounts ORDER BY id').all(),
    purchases: db.prepare('SELECT id, account_id, credits, amount_cents, stripe_session, paid_at FROM purchases ORDER BY id').all(),
    completions: db.prepare('SELECT * FROM completions ORDER BY id').all(),
    sessions: db.prepare('SELECT * FROM sessions ORDER BY hash').all(),
    rateLimits: db.prepare('SELECT * FROM rate_limits ORDER BY account_id').all(),
    logins: db.prepare('SELECT * FROM logins ORDER BY state').all(),
  }
  assert.equal(credits(db, 'a1'), 1250)
  assert.equal(credits(db, 'a2'), 0)
  assert.deepEqual(columnNames(db, 'purchases'), ['id', 'account_id', 'credits', 'amount_cents', 'stripe_session', 'paid_at'])

  apply(db, [M2])

  assert.deepEqual(db.prepare('SELECT id, credits FROM accounts ORDER BY id').all(), before.accounts)
  assert.deepEqual(
    db.prepare('SELECT id, account_id, credits, amount_cents, stripe_session, paid_at FROM purchases ORDER BY id').all(),
    before.purchases,
  )
  assert.deepEqual(db.prepare('SELECT * FROM completions ORDER BY id').all(), before.completions)
  assert.deepEqual(db.prepare('SELECT * FROM sessions ORDER BY hash').all(), before.sessions)
  assert.deepEqual(db.prepare('SELECT * FROM rate_limits ORDER BY account_id').all(), before.rateLimits)
  assert.deepEqual(db.prepare('SELECT * FROM logins ORDER BY state').all(), before.logins)
  assert.equal(credits(db, 'a1'), 1250)

  assert.deepEqual(columnNames(db, 'purchases'), [
    'id', 'account_id', 'credits', 'amount_cents', 'stripe_session', 'paid_at',
    'stripe_payment_intent', 'reversed_at', 'reversal_kind',
  ])
  assert.deepEqual(
    db.prepare('SELECT stripe_payment_intent, reversed_at, reversal_kind FROM purchases ORDER BY id').all().map((row) => ({ ...row })),
    [
      { stripe_payment_intent: null, reversed_at: null, reversal_kind: null },
      { stripe_payment_intent: null, reversed_at: null, reversal_kind: null },
    ],
  )

  const indexes = db.prepare('PRAGMA index_list(purchases)').all().map((row) => row.name)
  assert.ok(indexes.includes('purchases_payment_intent'))
  assert.deepEqual(db.prepare('PRAGMA index_info(purchases_payment_intent)').all().map((row) => row.name), ['stripe_payment_intent'])

  const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name").all().map((row) => row.name)
  for (const name of ['completion_reserved', 'completion_settled', 'purchase_paid', 'purchase_reversed']) {
    assert.ok(triggers.includes(name), `missing trigger ${name}`)
  }

  // Old triggers still work after the ALTER TABLE statements.
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('p_new', 'a2', 400, 400, 'cs_test_new')").run()
  db.prepare("UPDATE purchases SET paid_at = 1700000010 WHERE id = 'p_new'").run()
  assert.equal(credits(db, 'a2'), 400)
  db.close()
})

test('0002 reversal trigger subtracts credits once for a paid purchase and ignores unpaid rows', () => {
  const db = new DatabaseSync(':memory:')
  apply(db, [M1, M2])
  db.exec("INSERT INTO accounts (id) VALUES ('a1')")
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session, stripe_payment_intent) VALUES ('p1', 'a1', 500, 500, 'cs_test_1', 'pi_1')").run()
  db.prepare("UPDATE purchases SET paid_at = 1000 WHERE id = 'p1'").run()
  assert.equal(credits(db, 'a1'), 500)

  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session, stripe_payment_intent) VALUES ('p2', 'a1', 300, 300, 'cs_test_2', 'pi_2')").run()
  assert.equal(credits(db, 'a1'), 500)

  db.prepare("UPDATE purchases SET reversed_at = 2000, reversal_kind = 'refund' WHERE id = 'p1'").run()
  assert.equal(credits(db, 'a1'), 0)
  // A second write to reversed_at, a kind change, and clearing reversed_at do nothing.
  db.prepare("UPDATE purchases SET reversed_at = 3000 WHERE id = 'p1'").run()
  assert.equal(credits(db, 'a1'), 0)
  db.prepare("UPDATE purchases SET reversal_kind = 'dispute' WHERE id = 'p1'").run()
  assert.equal(credits(db, 'a1'), 0)
  db.prepare("UPDATE purchases SET reversed_at = NULL WHERE id = 'p1'").run()
  assert.equal(credits(db, 'a1'), 0)

  // The trigger requires paid_at: reversing an unpaid purchase writes the
  // reversal marker but never subtracts credits. The Worker query and the
  // README operator query also include "paid_at IS NOT NULL".
  db.prepare("UPDATE purchases SET reversed_at = 4000, reversal_kind = 'manual' WHERE id = 'p2'").run()
  assert.equal(credits(db, 'a1'), 0)
  assert.equal(db.prepare("SELECT reversal_kind FROM purchases WHERE id = 'p2'").get().reversal_kind, 'manual')
  db.close()
})

test('0002 re-run fails cleanly; a failed partial apply rolls back; 0002 without 0001 fails', () => {
  const db = new DatabaseSync(':memory:')
  apply(db, [M1])
  db.exec("INSERT INTO accounts (id) VALUES ('buyer')")
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('p1', 'buyer', 500, 500, 'cs_test_1')").run()
  db.prepare("UPDATE purchases SET paid_at = 1000 WHERE id = 'p1'").run()
  apply(db, [M2])
  const columns = columnNames(db, 'purchases')
  const rows = db.prepare('SELECT * FROM purchases ORDER BY id').all()

  assert.throws(() => db.exec(sql(M2)), /duplicate column name/i)
  assert.deepEqual(columnNames(db, 'purchases'), columns)
  assert.deepEqual(db.prepare('SELECT * FROM purchases ORDER BY id').all(), rows)
  assert.equal(credits(db, 'buyer'), 500)

  // Simulate a migration that fails half-way inside a transaction (D1 applies
  // each migration file atomically; the caller rolls back on error).
  const partial = new DatabaseSync(':memory:')
  apply(partial, [M1])
  partial.exec("INSERT INTO accounts (id) VALUES ('buyer')")
  partial.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('p1', 'buyer', 500, 500, 'cs_test_1')").run()
  partial.prepare("UPDATE purchases SET paid_at = 1000 WHERE id = 'p1'").run()
  partial.exec('BEGIN')
  partial.exec('ALTER TABLE purchases ADD COLUMN stripe_payment_intent TEXT')
  assert.throws(() => partial.exec('ALTER TABLE purchases ADD COLUMN'), /syntax error|incomplete input/i)
  partial.exec('ROLLBACK')
  assert.deepEqual(columnNames(partial, 'purchases'), ['id', 'account_id', 'credits', 'amount_cents', 'stripe_session', 'paid_at'])
  assert.equal(credits(partial, 'buyer'), 500)
  partial.exec('BEGIN')
  partial.exec(sql(M2))
  partial.exec('COMMIT')
  assert.equal(columnNames(partial, 'purchases').length, 9)
  assert.equal(credits(partial, 'buyer'), 500)

  const wrongOrder = new DatabaseSync(':memory:')
  assert.throws(() => wrongOrder.exec(sql(M2)), /no such table: purchases/i)
  assert.equal(wrongOrder.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'").get().n, 0)

  db.close()
  partial.close()
  wrongOrder.close()
})

test('pre-0002 paid purchase: a checkout replay does not backfill the PaymentIntent and the refund stays manual', async () => {
  const db = new DatabaseSync(':memory:')
  apply(db, [M1])
  db.exec("INSERT INTO accounts (id) VALUES ('buyer')")
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('p_old', 'buyer', 500, 500, 'cs_test_p_old')").run()
  db.prepare("UPDATE purchases SET paid_at = 1700000100 WHERE id = 'p_old'").run()
  assert.equal(credits(db), 500)
  apply(db, [M2])
  const env = envFor(db)

  const session = SESSION_FOR('p_old', 500, 'pi_old')
  const replay = await signedWebhook(db, {
    id: 'evt_redeliver', type: 'checkout.session.completed', livemode: false, account: 'acct_fixture',
    data: { object: session },
  }, env)
  assert.equal(replay.status, 200)
  assert.deepEqual(await replay.json(), { received: true })
  const row = db.prepare("SELECT paid_at, stripe_payment_intent FROM purchases WHERE id = 'p_old'").get()
  assert.equal(row.paid_at, 1700000100)
  assert.equal(
    row.stripe_payment_intent,
    null,
    'Worker fulfillment only updates rows with paid_at IS NULL, so a redelivered event does not backfill the PaymentIntent',
  )
  assert.equal(credits(db), 500, 'no second credit grant on replay')

  const charge = {
    id: 'ch_old', object: 'charge', livemode: false, currency: 'usd',
    refunded: true, amount: 500, amount_refunded: 500, payment_intent: 'pi_old',
  }
  await signedWebhook(db, {
    id: 'evt_refund_old', type: 'charge.refunded', livemode: false, account: 'acct_fixture',
    data: { object: charge },
  }, env)
  assert.equal(credits(db), 500)
  assert.equal(db.prepare("SELECT reversed_at FROM purchases WHERE id = 'p_old'").get().reversed_at, null)

  // The documented manual operator query works and reverses once through the trigger.
  const manual = db.prepare("UPDATE purchases SET reversed_at = 1700000200, reversal_kind = 'manual' WHERE id = 'p_old' AND paid_at IS NOT NULL AND reversed_at IS NULL")
  manual.run()
  assert.equal(credits(db), 0)
  manual.run()
  assert.equal(credits(db), 0)
  assert.equal(db.prepare("SELECT reversal_kind FROM purchases WHERE id = 'p_old'").get().reversal_kind, 'manual')
  db.close()
})

test('new Worker on a migrated database links the PaymentIntent and reverses a full refund once', async () => {
  const db = new DatabaseSync(':memory:')
  apply(db, [M1, M2])
  db.exec("INSERT INTO accounts (id) VALUES ('buyer')")
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('p_new', 'buyer', 500, 500, 'cs_test_p_new')").run()
  const env = envFor(db)
  const session = SESSION_FOR('p_new', 500, 'pi_new')
  const paidEvent = {
    id: 'evt_new_paid', type: 'checkout.session.completed', livemode: false, account: 'acct_fixture',
    data: { object: session },
  }
  assert.equal((await signedWebhook(db, paidEvent, env)).status, 200)
  assert.equal(credits(db), 500)
  const paid = db.prepare("SELECT paid_at, stripe_payment_intent FROM purchases WHERE id = 'p_new'").get()
  assert.ok(paid.paid_at > 0)
  assert.equal(paid.stripe_payment_intent, 'pi_new')

  await signedWebhook(db, paidEvent, env)
  assert.equal(credits(db), 500)

  const charge = {
    id: 'ch_new', object: 'charge', livemode: false, currency: 'usd',
    refunded: true, amount: 500, amount_refunded: 500, payment_intent: 'pi_new',
  }
  const refundEvent = { id: 'evt_new_refund', type: 'charge.refunded', livemode: false, account: 'acct_fixture', data: { object: charge } }
  await signedWebhook(db, refundEvent, env)
  assert.equal(credits(db), 0)
  const reversed = db.prepare("SELECT reversed_at, reversal_kind FROM purchases WHERE id = 'p_new'").get()
  assert.ok(reversed.reversed_at > 0)
  assert.equal(reversed.reversal_kind, 'refund')
  await signedWebhook(db, refundEvent, env)
  assert.equal(credits(db), 0)
  // A later dispute on the same charge does not reverse a second time.
  const dispute = {
    id: 'dp_new', object: 'dispute', livemode: false, currency: 'usd', status: 'needs_response',
    amount: 500, payment_intent: 'pi_new',
  }
  await signedWebhook(db, { id: 'evt_dispute', type: 'charge.dispute.created', livemode: false, account: 'acct_fixture', data: { object: dispute } }, env)
  assert.equal(credits(db), 0)
  assert.equal(db.prepare("SELECT reversal_kind FROM purchases WHERE id = 'p_new'").get().reversal_kind, 'refund')
  db.close()
})

test('new Worker on a 0001-only database fails fulfillment with a generic error and no credit grant', async () => {
  const db = new DatabaseSync(':memory:')
  apply(db, [M1])
  db.exec("INSERT INTO accounts (id) VALUES ('buyer')")
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('p_new', 'buyer', 500, 500, 'cs_test_p_new')").run()
  const env = envFor(db)
  const logs = []
  const originalError = console.error
  console.error = (...args) => { logs.push(args.join(' ')) }
  try {
    const response = await signedWebhook(db, {
      id: 'evt_new_paid', type: 'checkout.session.completed', livemode: false, account: 'acct_fixture',
      data: { object: SESSION_FOR('p_new', 500, 'pi_new') },
    }, env)
    assert.equal(response.status, 500)
    const body = await response.json()
    assert.equal(body.error.message, 'Pencraft Cloud could not process the request')
    assert.equal(logs.join('\n').includes('no such column'), false, 'SQL detail must not reach logs')
  } finally {
    console.error = originalError
  }
  assert.equal(credits(db), 0)
  const row = db.prepare("SELECT paid_at FROM purchases WHERE id = 'p_new'").get()
  assert.equal(row.paid_at, null)
  assert.deepEqual(columnNames(db, 'purchases'), ['id', 'account_id', 'credits', 'amount_cents', 'stripe_session', 'paid_at'])
  db.close()
})

test('down-migration removes the 0002 objects and keeps purchase rows and balances', () => {
  const db = new DatabaseSync(':memory:')
  apply(db, [M1, M2])
  db.exec("INSERT INTO accounts (id) VALUES ('buyer')")
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session, stripe_payment_intent) VALUES ('p1', 'buyer', 500, 500, 'cs_test_1', 'pi_1')").run()
  db.prepare("UPDATE purchases SET paid_at = 1000 WHERE id = 'p1'").run()
  db.prepare("UPDATE purchases SET reversed_at = 2000, reversal_kind = 'refund' WHERE id = 'p1'").run()
  assert.equal(credits(db), 0)

  db.exec('BEGIN')
  db.exec(DOWN_0002)
  db.exec('COMMIT')
  assert.deepEqual(columnNames(db, 'purchases'), ['id', 'account_id', 'credits', 'amount_cents', 'stripe_session', 'paid_at'])
  const row = db.prepare('SELECT id, account_id, credits, amount_cents, stripe_session, paid_at FROM purchases').get()
  assert.deepEqual({ ...row }, { id: 'p1', account_id: 'buyer', credits: 500, amount_cents: 500, stripe_session: 'cs_test_1', paid_at: 1000 })
  assert.equal(credits(db), 0)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('purchase_reversed', 'purchases_payment_intent')").get().n, 0)

  // The 0001 schema still works after the rollback.
  db.prepare("INSERT INTO purchases (id, account_id, credits, amount_cents, stripe_session) VALUES ('p2', 'buyer', 300, 300, 'cs_test_2')").run()
  db.prepare("UPDATE purchases SET paid_at = 3000 WHERE id = 'p2'").run()
  assert.equal(credits(db), 300)
  assert.doesNotThrow(() => db.exec(sql(M2)), '0002 can be applied again after a clean down-migration')
  db.close()
})

test('v2.1.3 Worker (old code) still works against the migrated 0002 schema', async (t) => {
  let oldWorkerSource
  let oldStripeSource
  try {
    oldWorkerSource = execFileSync('git', ['show', 'v2.1.3:cloud/worker.mjs'], { cwd: root, encoding: 'utf8' })
    oldStripeSource = execFileSync('git', ['show', 'v2.1.3:cloud/stripe.mjs'], { cwd: root, encoding: 'utf8' })
  } catch {
    t.skip('git tag v2.1.3 is not available in this clone')
    return
  }
  const dir = mkdtempSync(join(tmpdir(), 'pencraft-old-cloud-'))
  const originalFetch = globalThis.fetch
  try {
    writeFileSync(join(dir, 'worker.mjs'), oldWorkerSource, 'utf8')
    writeFileSync(join(dir, 'stripe.mjs'), oldStripeSource, 'utf8')
    assert.equal(existsSync(join(dir, 'worker.mjs')), true)
    const oldWorker = (await import(pathToFileURL(join(dir, 'worker.mjs')).href)).default

    const db = new DatabaseSync(':memory:')
    apply(db, [M1, M2])
    db.exec("INSERT INTO accounts (id) VALUES ('buyer')")
    const token = addSession(db, 'buyer', 't'.repeat(43))
    const env = envFor(db)
    const calls = []
    globalThis.fetch = async (url, init = {}) => {
      const target = String(url)
      calls.push(target)
      if (target === 'https://api.stripe.com/v1/account') return Response.json({ id: 'acct_fixture' })
      if (target === 'https://api.stripe.com/v1/checkout/sessions') {
        return Response.json({ id: 'cs_test_oldw', livemode: false, url: 'https://checkout.stripe.com/c/pay/cs_test_oldw' })
      }
      throw new Error('unexpected fetch ' + target)
    }
    try {
      const checkout = await oldWorker.fetch(new Request(BASE + '/v1/checkout', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ packId: 'starter' }),
      }), env)
      assert.equal(checkout.status, 200)
      assert.equal((await checkout.json()).url, 'https://checkout.stripe.com/c/pay/cs_test_oldw')

      const purchase = db.prepare('SELECT * FROM purchases').get()
      assert.equal(purchase.stripe_session, 'cs_test_oldw')
      assert.equal(purchase.stripe_payment_intent, null)
      assert.equal(purchase.reversed_at, null)

      const body = JSON.stringify({
        id: 'evt_old_paid', type: 'checkout.session.completed', livemode: false, account: 'acct_fixture',
        data: { object: { ...SESSION_FOR(purchase.id, 500, 'pi_old_worker'), id: purchase.stripe_session } },
      })
      const ts = Math.floor(Date.now() / 1000)
      const signature = createHmac('sha256', env.STRIPE_WEBHOOK_SECRET).update(ts + '.' + body).digest('hex')
      const webhookResponse = await oldWorker.fetch(new Request(BASE + '/stripe/webhook', {
        method: 'POST', body, headers: { 'Stripe-Signature': `t=${ts},v1=${signature}` },
      }), env)
      assert.equal(webhookResponse.status, 200)
      assert.equal(credits(db, 'buyer'), 500)
      const paid = db.prepare('SELECT paid_at, stripe_payment_intent FROM purchases').get()
      assert.ok(paid.paid_at > 0)
      assert.equal(paid.stripe_payment_intent, null, 'the old Worker does not write the new column')

      const account = await oldWorker.fetch(new Request(BASE + '/v1/account', { headers: { Authorization: 'Bearer ' + token } }), env)
      assert.equal(account.status, 200)
      assert.equal((await account.json()).credits, 500)
      assert.equal(calls.length, 2)
    } finally {
      globalThis.fetch = originalFetch
    }
    db.close()
  } finally {
    globalThis.fetch = originalFetch
    rmSync(dir, { recursive: true, force: true })
  }
})
