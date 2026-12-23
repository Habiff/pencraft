// Single source of truth for keyboard shortcuts. Electron accelerators accept
// modifier names plus single-character keys (A-Z, 0-9, punctuation) or its
// fixed key names. Keep renderer recording and main-process validation aligned.

export const OVERLAY_APPLY_ACCELERATOR = 'CommandOrControl+Shift+Enter'
export const OVERLAY_CLOSE_ACCELERATOR = 'CommandOrControl+Shift+Backspace'

const MODIFIERS = new Set(['CommandOrControl', 'Control', 'Alt', 'Shift'])
const NAMED_KEYS = new Set([
  'Space',
  'Enter',
  'Tab',
  'Backspace',
  'Delete',
  'Up',
  'Down',
  'Left',
  'Right',
  'Home',
  'End',
  'PageUp',
  'PageDown',
])
// Punctuation must be the literal character Electron expects, not DOM code names.
const SINGLE_CHAR_KEY = /^[A-Z0-9.,\/\\\-=\[\]';`]$/

const KEY_FROM_CODE: Record<string, string> = {
  Space: 'Space',
  Period: '.',
  Comma: ',',
  Slash: '/',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Enter: 'Enter',
  Tab: 'Tab',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
}

export function isValidAcceleratorKey(key: string): boolean {
  return SINGLE_CHAR_KEY.test(key) || NAMED_KEYS.has(key) || /^F([1-9]|1[0-2])$/.test(key)
}

export function isValidAccelerator(value: string): boolean {
  if (!value || value.length > 60) return false
  const parts = value.split('+')
  if (parts.length < 2) return false
  const key = parts[parts.length - 1]
  const mods = parts.slice(0, -1)
  if (new Set(mods).size !== mods.length) return false
  let hasPrimary = false
  for (const mod of mods) {
    if (!MODIFIERS.has(mod)) return false
    if (mod !== 'Shift') hasPrimary = true
  }
  return hasPrimary && isValidAcceleratorKey(key)
}

function canonicalAccelerator(value: string): string {
  const parts = value.split('+')
  const key = parts.pop() ?? ''
  const mods = new Set(
    parts.map((mod) => (mod === 'CommandOrControl' || mod === 'CmdOrCtrl' || mod === 'Control' || mod === 'Ctrl' ? 'Ctrl' : mod)),
  )
  return `${[...mods].sort().join('+')}+${key}`
}

export function isOverlayReservedAccelerator(value: string): boolean {
  const candidate = canonicalAccelerator(value)
  return candidate === canonicalAccelerator(OVERLAY_APPLY_ACCELERATOR) || candidate === canonicalAccelerator(OVERLAY_CLOSE_ACCELERATOR)
}

export function keyFromCode(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^F([1-9]|1[0-2])$/.test(code)) return code
  return KEY_FROM_CODE[code] ?? null
}

export function formatAccelerator(accelerator: string, isMac = false): string {
  return accelerator
    .split('+')
    .map((part) => {
      if (part === 'CommandOrControl' || part === 'CmdOrCtrl') return isMac ? '⌘' : 'Ctrl'
      if (part === 'Control') return isMac ? '⌃' : 'Ctrl'
      if (part === 'Alt' || part === 'Option') return isMac ? '⌥' : 'Alt'
      if (part === 'Shift') return 'Shift'
      return part
    })
    .join(' + ')
}
