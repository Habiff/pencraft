import { site } from '../content'

/**
 * UTM campaign helpers.
 * Inbound links with ?utm_source=producthunt|reddit|hn|x|linkedin tag every download and GitHub
 * link on the page. Footer share links tag the site URL per channel.
 */
export type CampaignSource = 'producthunt' | 'reddit' | 'hn' | 'x' | 'linkedin'

export const campaignSources: CampaignSource[] = ['producthunt', 'reddit', 'hn', 'x', 'linkedin']

const STORAGE_KEY = 'pencraft.campaign.source.v1'
const ALLOWED = new Set<string>(campaignSources)

let inboundSource: CampaignSource | null = null

function isSource(value: string | null): value is CampaignSource {
  return value !== null && ALLOWED.has(value)
}

/** Read utm_source from the landing URL (or this tab's earlier visit) once at startup. */
export function captureCampaign(): void {
  if (typeof window === 'undefined') return
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('utm_source')?.toLowerCase() ?? null
    if (isSource(fromUrl)) {
      inboundSource = fromUrl
      window.sessionStorage.setItem(STORAGE_KEY, fromUrl)
      return
    }
    const stored = window.sessionStorage.getItem(STORAGE_KEY)
    if (isSource(stored)) inboundSource = stored
  } catch {
    inboundSource = null
  }
}

/** True when this visit arrived with a known utm_source. */
export function hasCampaign(): boolean {
  return inboundSource !== null
}

export function withUtm(
  url: string,
  source: CampaignSource,
  medium = 'referral',
  campaign = 'pencraft_site',
): string {
  try {
    const parsed = new URL(url)
    parsed.searchParams.set('utm_source', source)
    parsed.searchParams.set('utm_medium', medium)
    parsed.searchParams.set('utm_campaign', campaign)
    return parsed.toString()
  } catch {
    return url
  }
}

/** Add the visitor's campaign source to an outbound link (download, GitHub, release page). */
export function outboundUrl(url: string): string {
  return inboundSource ? withUtm(url, inboundSource, 'referral', 'pencraft_site') : url
}

/** Campaign-tagged site URL for sharing on a channel. */
export function shareUrl(channel: Exclude<CampaignSource, 'producthunt'>): string {
  return withUtm(site.siteUrl, channel, 'social', 'launch')
}

export const shareLinks = [
  {
    label: 'Reddit',
    href: `https://www.reddit.com/submit?url=${encodeURIComponent(shareUrl('reddit'))}&title=${encodeURIComponent('Pencraft: an open-source, private writing assistant')}`,
  },
  {
    label: 'Hacker News',
    href: `https://news.ycombinator.com/submitlink?u=${encodeURIComponent(shareUrl('hn'))}&t=${encodeURIComponent('Pencraft: open-source, private writing assistant')}`,
  },
  {
    label: 'X',
    href: `https://x.com/intent/post?text=${encodeURIComponent('Pencraft fixes your writing on your own PC. Free and open source, for Windows and macOS.')}&url=${encodeURIComponent(shareUrl('x'))}`,
  },
  {
    label: 'LinkedIn',
    href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl('linkedin'))}`,
  },
] as const
