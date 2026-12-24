import { useEffect, useState } from 'react'

import { site } from '../content'

let request: Promise<number | null> | null = null

async function fetchStars(): Promise<number | null> {
  try {
    const response = await fetch(`https://api.github.com/repos/${site.repoSlug}`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(6000) : undefined,
    })
    if (!response.ok) return null
    const data = (await response.json()) as { stargazers_count?: unknown }
    return typeof data.stargazers_count === 'number' && Number.isFinite(data.stargazers_count)
      ? data.stargazers_count
      : null
  } catch {
    return null
  }
}

/** Live GitHub star count for the repository. Returns null until loaded or when the API is unavailable. */
export function useRepoStars(): number | null {
  const [stars, setStars] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    request ??= fetchStars()
    void request.then((value) => {
      if (alive) setStars(value)
    })
    return () => {
      alive = false
    }
  }, [])
  return stars
}
