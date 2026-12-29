import { createHash, randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { shell } from 'electron'

export function cloudOrigin() {
  const raw = process.env.PENCRAFT_CLOUD_ORIGIN ?? 'https://pencraft-cloud.habiff.si'
  if (!raw || raw === 'off') return ''
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && url.origin === raw ? url.origin : ''
  } catch {
    return ''
  }
}

export async function cloudSignIn(origin: string) {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  await shell.openExternal(origin + '/auth/github/start?challenge=' + challenge)
  const deadline = Date.now() + 180000
  while (Date.now() < deadline) {
    await delay(2500)
    const response = await fetch(origin + '/auth/session', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ verifier }),
    })
    if (response.status === 202) continue
    if (!response.ok) break
    const data = await response.json() as { token?: string }
    if (typeof data.token === 'string' && data.token) return data.token
    break
  }
  throw Error('Cloud sign-in did not finish. Please try again.')
}

export async function cloudAccount(origin: string, token: string, packId?: string) {
  const response = await fetch(origin + (packId ? '/v1/checkout' : '/v1/account'), {
    method: packId ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: packId ? JSON.stringify({ packId }) : undefined,
  })
  if (!response.ok) throw Error('Could not access Pencraft Cloud. Check your connection or sign in again.')
  const data = await response.json() as { url?: string; credits: number; packs: { id: string; credits: number; amountCents: number }[] }
  if (packId) {
    const url = new URL(data.url || '')
    if (url.origin !== 'https://checkout.stripe.com') throw Error('Unexpected checkout destination.')
    await shell.openExternal(url.href)
    return
  }
  if (!Number.isFinite(data.credits) || !Array.isArray(data.packs)) throw Error('Invalid account response.')
  return { credits: data.credits, packs: data.packs }
}
