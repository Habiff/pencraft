import { productHunt } from '../content'
import { withUtm } from '../lib/campaign'
import { cx } from '../lib/cx'
import { ArrowRightIcon } from './Icons'

function productHuntHref(): string {
  return withUtm(productHunt.postUrl, 'producthunt', 'badge', 'launch')
}

/**
 * Hidden until launch day. Flip `productHunt.live` in src/content.ts to show it.
 */
export function ProductHuntBadge({ className }: { className?: string }) {
  if (!productHunt.live || !productHunt.postUrl) return null
  return (
    <a className={cx('ph-badge', className)} href={productHuntHref()} target="_blank" rel="noreferrer">
      <span className="ph-badge-mark" aria-hidden>
        P
      </span>
      <span className="ph-badge-copy">
        <span className="ph-badge-small">Live on</span>
        <span className="ph-badge-big">Product Hunt</span>
      </span>
      <ArrowRightIcon className="ph-badge-arrow" />
    </a>
  )
}

/** Optional launch-day offer line. Set `productHunt.offer` in src/content.ts. */
export function ProductHuntOffer() {
  if (!productHunt.live || !productHunt.offer) return null
  return (
    <p className="ph-offer">
      <span className="ph-offer-tag">Product Hunt launch</span>
      <span>{productHunt.offer}</span>
    </p>
  )
}

export function productHuntAvailable(): boolean {
  return productHunt.live && Boolean(productHunt.postUrl)
}
