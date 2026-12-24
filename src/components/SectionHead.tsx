import type { ReactNode } from 'react'

import { cx } from '../lib/cx'

export function SectionHead({
  index,
  kicker,
  title,
  lead,
  align = 'left',
  className,
}: {
  index?: string
  kicker: string
  title: ReactNode
  lead?: ReactNode
  align?: 'left' | 'center'
  className?: string
}) {
  return (
    <div className={cx('section-head', align === 'center' && 'is-center', className)}>
      <p className="kicker">
        {index ? <span className="kicker-index">{index}</span> : null}
        {kicker}
      </p>
      <h2 className="section-title">{title}</h2>
      {lead ? <p className="section-lead">{lead}</p> : null}
    </div>
  )
}
