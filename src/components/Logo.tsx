import { cx } from '../lib/cx'
import { site } from '../content'

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('inline-grid size-8 shrink-0 place-items-center rounded-[10px] bg-accent text-lime', className)}
    >
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5.2 18.8c.9-4.6 3.8-8.3 8.9-10.5l5-2.6-2.4 4.5c-2.1 5.1-5.7 8-10.6 9.1z" />
        <path d="M5.6 18.4 11.8 12" />
      </svg>
    </span>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <a href="#top" className={cx('inline-flex items-center gap-2.5 text-[16px] font-extrabold tracking-[-0.03em] text-ink', className)}>
      <LogoMark />
      {site.name}
    </a>
  )
}
