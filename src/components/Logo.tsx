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
      <path d="M5.2 18.8c.9-4.6 3.8-8.3 8.9-10.5l5-2.6-2.4 4.5c-2.1 5.1-5.7 8-10.6 9.1z" />
      <path d="M5.6 18.4 11.8 12" />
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
