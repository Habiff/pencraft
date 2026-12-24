import { cx } from '../lib/cx'
import { webp } from '../lib/img'
import { LeafIcon } from './Logo'

/** A desktop-app window frame around a real Pencraft screenshot. */
export function AppWindow({
  src,
  alt,
  title,
  width = 1180,
  height = 800,
  priority = false,
  sizes = '(max-width: 760px) 92vw, 560px',
  className,
}: {
  src: string
  alt: string
  title: string
  width?: number
  height?: number
  priority?: boolean
  sizes?: string
  className?: string
}) {
  return (
    <figure className={cx('app-window', className)}>
      <div className="app-window-bar" aria-hidden>
        <span className="app-window-icon">
          <LeafIcon />
        </span>
        <span className="app-window-title">{title}</span>
        <span className="app-window-controls">
          <i />
          <i />
          <i />
        </span>
      </div>
      <img
        {...webp(src, width)}
        sizes={sizes}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : undefined}
        className="app-window-shot"
      />
    </figure>
  )
}
