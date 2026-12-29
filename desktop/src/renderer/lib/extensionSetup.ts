/** Bring the existing token-copy control into view without copying or exposing the token. */
export function focusBrowserExtensionSetup(
  target: Pick<HTMLElement, 'scrollIntoView' | 'focus'> | null,
): boolean {
  if (!target) return false
  try {
    target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' })
    target.focus({ preventScroll: true })
    return true
  } catch {
    return false
  }
}
