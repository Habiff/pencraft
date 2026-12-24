import type { ComponentPropsWithoutRef, ReactNode } from 'react'

import { cx } from '../lib/cx'

type Variant = 'primary' | 'secondary' | 'ghost' | 'lime'
type Size = 'sm' | 'md' | 'lg'

type Common = {
  variant?: Variant
  size?: Size
  className?: string
  children: ReactNode
}

type ButtonProps =
  | (Common & { href: string } & Omit<ComponentPropsWithoutRef<'a'>, 'href'>)
  | (Common & { href?: undefined } & Omit<ComponentPropsWithoutRef<'button'>, 'type'>)

export function Button(props: ButtonProps) {
  const { variant = 'primary', size = 'md', className, children, ...rest } = props
  const classes = cx('btn', `btn-${variant}`, `btn-${size}`, className)
  if ('href' in rest && rest.href !== undefined) {
    const anchorProps = rest as ComponentPropsWithoutRef<'a'>
    return (
      <a className={classes} {...anchorProps}>
        {children}
      </a>
    )
  }
  const buttonProps = rest as ComponentPropsWithoutRef<'button'>
  return (
    <button type="button" className={classes} {...buttonProps}>
      {children}
    </button>
  )
}
