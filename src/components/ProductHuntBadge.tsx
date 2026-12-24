import { productHunt } from '../content'
import { cx } from '../lib/cx'

/**
 * Official Product Hunt featured/rank badge (post 1381363, launch
 * Dec 25, 2026 12:01 AM PT). The badge image is served by Product Hunt
 * and shows the live rank on launch day.
 */
export function ProductHuntBadge({ className }: { className?: string }) {
  if (!productHunt.live || !productHunt.postUrl) return null
  return (
    <a
      className={cx('ph-badge', className)}
      href="https://www.producthunt.com/products/pencraft?embed=true&utm_source=badge-featured&utm_medium=badge"
      target="_blank"
      rel="noreferrer"
    >
      <img
        src={`https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=${productHunt.postId}&theme=light`}
        alt="Pencraft - Free, open-source Grammarly alternative that works offline | Product Hunt"
        style={{ width: 250, height: 54 }}
        width={250}
        height={54}
      />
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
