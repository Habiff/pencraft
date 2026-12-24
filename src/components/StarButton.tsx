import { site } from '../content'
import { outboundUrl } from '../lib/campaign'
import { cx } from '../lib/cx'
import { useRepoStars } from '../lib/github'
import { StarIcon } from './Icons'

export function StarButton({
  size = 'md',
  variant = 'secondary',
  className,
  label = 'Star on GitHub',
}: {
  size?: 'sm' | 'md' | 'lg'
  variant?: 'secondary' | 'lime' | 'primary'
  className?: string
  label?: string
}) {
  const stars = useRepoStars()
  return (
    <a
      className={cx('btn', `btn-${variant}`, `btn-${size}`, 'star-btn', className)}
      href={outboundUrl(site.githubUrl)}
      target="_blank"
      rel="noreferrer"
    >
      <StarIcon className="star-btn-icon" />
      <span>{label}</span>
      {stars !== null ? (
        <span className="star-count" aria-label={`${stars} GitHub stars`}>
          {stars.toLocaleString('en-US')}
        </span>
      ) : null}
    </a>
  )
}
