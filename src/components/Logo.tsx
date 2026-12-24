import { site } from '../content'
import { cx } from '../lib/cx'

/** The Pencraft leaf pen on a lime tile, the same mark the app sidebar and extension popup use. */
export function LeafIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path fill="currentColor" stroke="none" fillRule="evenodd" d="M2 22 5 11 15.8 2.8a3.82 3.82 0 0 1 5.4 5.4L13 19 2 22Zm2.6-2.6 6.9-2.1 2-4-2.8-2.8-4 2-2.1 6.9Z"/>
        <path d="m3.8 20.2 5-5" strokeWidth="1.6"/>
        <circle cx="9" cy="15" r="1.45" fill="currentColor" stroke="none"/>
    </svg>
  )
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('logo-mark', className)}
    >
      <LeafIcon />
    </span>
  )
}

export function Logo({ className, byline = false }: { className?: string; byline?: boolean }) {
  return (
    <a href="#top" className={cx('logo', className)} aria-label={`${site.name} home`}>
      <LogoMark />
      <span className="logo-name">{site.name}</span>
      {byline ? <span className="logo-by">{site.brandLine}</span> : null}
    </a>
  )
}
