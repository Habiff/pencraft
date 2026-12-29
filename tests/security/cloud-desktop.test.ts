// Desktop Pencraft Cloud client checks (mock fetch + stubbed Electron shell).
// Build from desktop/:
//   npx esbuild ../tests/security/cloud-desktop.test.ts --bundle --platform=node --format=esm \
//     --alias:electron=../tests/security/electron-stub.mjs --outfile=/tmp/pencraft-cloud-desktop.test.mjs
//   node /tmp/pencraft-cloud-desktop.test.mjs

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { openedExternalUrls } from 'electron'
import { cloudAccount, cloudOrigin, cloudSignIn } from '../../desktop/electron/cloud'

const ORIGIN = 'https://cloud.example.invalid'
const TOKEN = 'cloud-token-PC-CANARY'

let passed = 0
let failed = 0

async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  openedExternalUrls.length = 0
  try {
    await fn()
    passed += 1
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const realFetch = globalThis.fetch
let fetchCalls: Array<{ url: string; init: RequestInit }> = []

function mockFetch(handler: (url: string, init: RequestInit) => Promise<Response> | Response) {
  fetchCalls = []
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input)
    fetchCalls.push({ url, init })
    return handler(url, init)
  }) as typeof fetch
}

function restoreFetch() {
  globalThis.fetch = realFetch
}

function headersOf(init: RequestInit): Record<string, string> {
  return (init.headers ?? {}) as Record<string, string>
}

async function main() {
  await check('cloudOrigin: default, off and strict HTTPS origin', () => {
    const saved = process.env.PENCRAFT_CLOUD_ORIGIN
    try {
      delete process.env.PENCRAFT_CLOUD_ORIGIN
      assert.equal(cloudOrigin(), 'https://pencraft-cloud.habiff.si')
      for (const off of ['off', '']) {
        process.env.PENCRAFT_CLOUD_ORIGIN = off
        assert.equal(cloudOrigin(), '', JSON.stringify(off))
      }
      process.env.PENCRAFT_CLOUD_ORIGIN = 'https://cloud.example.invalid'
      assert.equal(cloudOrigin(), 'https://cloud.example.invalid')
      for (const bad of [
        'http://cloud.example.invalid',
        'https://cloud.example.invalid/',
        'https://cloud.example.invalid/v1',
        'https://cloud.example.invalid?x=1',
        'https://cloud.example.invalid#x',
        'https://user:pass@cloud.example.invalid',
        'ftp://cloud.example.invalid',
        'http://localhost:8787',
        'not a url',
      ]) {
        process.env.PENCRAFT_CLOUD_ORIGIN = bad
        assert.equal(cloudOrigin(), '', bad)
      }
    } finally {
      if (saved === undefined) delete process.env.PENCRAFT_CLOUD_ORIGIN
      else process.env.PENCRAFT_CLOUD_ORIGIN = saved
    }
  })

  await check('cloudAccount: balance request and response validation', async () => {
    mockFetch((url, init) => {
      assert.equal(url, ORIGIN + '/v1/account')
      assert.equal(init.method, 'GET')
      assert.equal(init.redirect, 'error')
      assert.equal(init.body, undefined)
      assert.equal(headersOf(init).Authorization, 'Bearer ' + TOKEN)
      return Response.json({ credits: 123, packs: [{ id: 'starter', credits: 500, amountCents: 500 }] })
    })
    const account = await cloudAccount(ORIGIN, TOKEN)
    assert.deepEqual(account, { credits: 123, packs: [{ id: 'starter', credits: 500, amountCents: 500 }] })
    assert.equal(fetchCalls.length, 1)

    for (const bad of [
      { credits: '10', packs: [] },
      { credits: Number.NaN, packs: [] },
      { credits: 5, packs: 'nope' },
      { credits: 5 },
      {},
    ]) {
      mockFetch(() => Response.json(bad))
      await assert.rejects(cloudAccount(ORIGIN, TOKEN), /Invalid account response/)
    }

    mockFetch(() => Response.json({ error: { message: 'expired' } }, { status: 401 }))
    await assert.rejects(cloudAccount(ORIGIN, TOKEN), (error: Error) => {
      assert.match(error.message, /Could not access Pencraft Cloud/)
      assert.ok(!error.message.includes(TOKEN))
      return true
    })

    mockFetch(() => { throw new Error('offline') })
    await assert.rejects(cloudAccount(ORIGIN, TOKEN), /offline/)
  })

  await check('cloudAccount: checkout opens only Stripe Checkout URLs', async () => {
    mockFetch((url, init) => {
      assert.equal(url, ORIGIN + '/v1/checkout')
      assert.equal(init.method, 'POST')
      assert.equal(init.redirect, 'error')
      assert.equal(headersOf(init).Authorization, 'Bearer ' + TOKEN)
      assert.equal(headersOf(init)['Content-Type'], 'application/json')
      assert.deepEqual(JSON.parse(String(init.body)), { packId: 'starter' })
      return Response.json({ url: 'https://checkout.stripe.com/c/pay/cs_test_1' })
    })
    const result = await cloudAccount(ORIGIN, TOKEN, 'starter')
    assert.equal(result, undefined)
    assert.deepEqual(openedExternalUrls, ['https://checkout.stripe.com/c/pay/cs_test_1'])

    for (const url of [
      'https://checkout.stripe.com.evil.example/pay',
      'http://checkout.stripe.com/pay',
      'https://evil.example/pay',
      'https://checkout.stripe.com@evil.example/pay',
      '',
      undefined,
      'not a url',
    ]) {
      openedExternalUrls.length = 0
      mockFetch(() => Response.json({ url }))
      await assert.rejects(cloudAccount(ORIGIN, TOKEN, 'starter'))
      assert.deepEqual(openedExternalUrls, [], String(url))
    }

    openedExternalUrls.length = 0
    mockFetch(() => Response.json({ error: { message: 'insufficient credits' } }, { status: 402 }))
    await assert.rejects(cloudAccount(ORIGIN, TOKEN, 'starter'), /Could not access Pencraft Cloud/)
    assert.deepEqual(openedExternalUrls, [])
  })

  await check('cloudSignIn: opens GitHub with PKCE and polls the session', async () => {
    mockFetch((url, init) => {
      assert.equal(url, ORIGIN + '/auth/session')
      assert.equal(init.method, 'POST')
      assert.equal(init.redirect, 'error')
      assert.equal(headersOf(init)['Content-Type'], 'application/json')
      const body = JSON.parse(String(init.body))
      assert.match(body.verifier, /^[A-Za-z0-9_-]{43}$/)
      const opened = new URL(openedExternalUrls[0])
      assert.equal(opened.origin + opened.pathname, ORIGIN + '/auth/github/start')
      assert.equal(opened.searchParams.get('challenge'), createHash('sha256').update(body.verifier).digest('base64url'))
      return Response.json({ token: TOKEN })
    })
    const token = await cloudSignIn(ORIGIN)
    assert.equal(token, TOKEN)
    assert.equal(fetchCalls.length, 1)
    assert.equal(openedExternalUrls.length, 1)
  })

  await check('cloudSignIn: handles pending, rejected and malformed replies', async () => {
    let calls = 0
    mockFetch(() => {
      calls += 1
      if (calls === 1) return Response.json({ status: 'pending' }, { status: 202 })
      return Response.json({ error: { message: 'expired' } }, { status: 401 })
    })
    await assert.rejects(cloudSignIn(ORIGIN), (error: Error) => {
      assert.match(error.message, /did not finish/)
      assert.ok(!error.message.includes(ORIGIN))
      return true
    })
    assert.equal(calls, 2)

    mockFetch(() => Response.json({ token: 123 }))
    await assert.rejects(cloudSignIn(ORIGIN), /did not finish/)
  })

  restoreFetch()
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

await main()
