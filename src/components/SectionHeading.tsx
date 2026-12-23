import type { ReactNode } from 'react'

import { cx } from '../lib/cx'

export function SectionHeading({
  kicker,
  title,
  lead,
  align = 'left',
  className,
}: {
  kicker: string
  title: ReactNode
  lead?: ReactNode
  align?: 'left' | 'center'
  className?: string
}) {
  return (
    <div className={cx('max-w-[720px]', align === 'center' && 'mx-auto text-center', className)}>
      <p className={cx('eyebrow', align === 'center' && 'justify-center')}>{kicker}</p>
      <h2 className="mt-3 text-[clamp(1.9rem,3.6vw,2.85rem)] leading-[1.08] font-semibold tracking-[-0.035em] text-ink">{title}</h2>
      {lead ? <p className="prose-p mt-4 text-[16.5px] sm:text-[17px]">{lead}</p> : null}
    </div>
  )
}
