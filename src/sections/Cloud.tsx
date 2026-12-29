import { useEffect, useState } from 'react'
import { SectionHead } from '../components/SectionHead'

const CLOUD = 'https://pencraft-cloud.habiff.si'
const TOKEN_KEY = 'pencraft.cloud.token'

interface Pack { id: string; credits: number; amountCents: number }
interface Account { credits: number; packs: Pack[] }

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')

async function account(token: string): Promise<Account> {
  const res = await fetch(`${CLOUD}/v1/account`, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) throw new Error('Could not load your balance. Sign in again.')
  return res.json() as Promise<Account>
}

export function Cloud() {
  // Read the saved session after mount so the build-time prerender can render this section.
  const [token, setToken] = useState('')
  const [acct, setAcct] = useState<Account | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY) || ''
    if (saved) setToken(saved)
  }, [])

  useEffect(() => {
    if (!token) return
    account(token).then(setAcct).catch(() => {
      sessionStorage.removeItem(TOKEN_KEY)
      setToken('')
    })
  }, [token])

  async function signIn() {
    setBusy(true)
    setError('')
    try {
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
      const challenge = base64url(new Uint8Array(digest))
      window.open(`${CLOUD}/auth/github/start?challenge=${challenge}`, '_blank', 'noopener')
      const deadline = Date.now() + 180_000
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 2500))
        const res = await fetch(`${CLOUD}/auth/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verifier }),
        })
        if (res.status === 202) continue
        if (!res.ok) break
        const data = (await res.json()) as { token?: string }
        if (data.token) {
          sessionStorage.setItem(TOKEN_KEY, data.token)
          setToken(data.token)
          return
        }
        break
      }
      setError('Sign-in did not finish. Please try again.')
    } catch {
      setError('Sign-in did not finish. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function buy(packId: string) {
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`${CLOUD}/v1/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ packId }),
      })
      const data = (await res.json()) as { url?: string }
      if (!res.ok || !data.url?.startsWith('https://checkout.stripe.com/')) {
        throw new Error('Could not start checkout. Please try again.')
      }
      window.location.href = data.url
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start checkout.')
      setBusy(false)
    }
  }

  const packs = acct?.packs ?? [
    { id: 'starter', credits: 500, amountCents: 500 },
    { id: 'plus', credits: 2500, amountCents: 2000 },
  ]

  return (
    <section id="cloud" className="section">
      <div className="container">
        <SectionHead
          kicker="Pencraft Cloud · optional"
          title={<>Hosted AI, paid with <em>credits.</em></>}
          lead="Built-in checks are free and offline. Optional Pencraft Cloud offers hosted AI writing without your own API key: sign in with GitHub and add credits. Cloud is separate from the MIT core."
        />
        <div className="cloud-card">
          {acct ? (
            <p role="status"><strong>{acct.credits} credits</strong> on your account.</p>
          ) : (
            <p>Sign in to see your balance and buy credits.</p>
          )}
          <div className="cloud-actions">
            {!token && (
              <button type="button" className="btn btn-md" disabled={busy} onClick={() => void signIn()}>
                {busy ? 'Waiting for GitHub…' : 'Sign in with GitHub'}
              </button>
            )}
            {packs.map((pack) => (
              <button
                key={pack.id}
                type="button"
                className="btn btn-md"
                disabled={busy || !token}
                onClick={() => void buy(pack.id)}
              >
                Buy {pack.credits.toLocaleString()} credits · ${(pack.amountCents / 100).toFixed(2)}
              </button>
            ))}
            {token && (
              <button
                type="button"
                className="btn btn-md"
                disabled={busy}
                onClick={() => { sessionStorage.removeItem(TOKEN_KEY); setToken(''); setAcct(null) }}
              >
                Sign out
              </button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          <p className="cloud-note">
            Checkout is handled by Stripe. AI requests send your text to Pencraft Cloud and use credits;
            built-in spelling and grammar checks never leave your computer. Signing in keeps a session token in this
            browser tab only.
          </p>
        </div>
      </div>
    </section>
  )
}
