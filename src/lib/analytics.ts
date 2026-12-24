/**
 * Google Tag Manager (GTM-WPLSMQC2, shared Habiff container) dataLayer events.
 * GA4 property G-LH9ZJ2T1NP is configured inside the container; the stream
 * URL is habiff.si, so Pencraft traffic is distinguished by hostname
 * (habiff.github.io) and page path (/pencraft/).
 */
declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[]
  }
}

export function track(event: string, params: Record<string, unknown> = {}) {
  window.dataLayer = window.dataLayer || []
  window.dataLayer.push({ event, site: 'pencraft', ...params })
}

function platformFor(href: string): string {
  if (href.includes('Pencraft-Setup.exe')) return 'windows'
  if (href.includes('mac-arm64')) return 'macos-arm64'
  if (href.includes('mac-x64')) return 'macos-intel'
  if (href.includes('/releases')) return 'releases'
  return 'other'
}

/** Delegated click tracking for download and Product Hunt badge links. */
export function initClickTracking() {
  document.addEventListener('click', (e) => {
    const anchor = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!anchor) return
    const href = anchor.href
    if (href.includes('producthunt.com/products/pencraft')) {
      track('ph_badge_click', { link_url: href })
    } else if (
      href.includes('github.com/Habiff/pencraft/releases')
    ) {
      track('download_click', { platform: platformFor(href), link_url: href })
    }
  })
}
