export interface BadgeRect { x: number; y: number; width: number; height: number }
export interface BadgeSize { width: number; height: number }
export type BadgeSide = 'right' | 'left' | 'below' | 'above'
export interface BadgePad { left?: number; top?: number; right?: number; bottom?: number }
export interface BadgePlacementOptions {
  viewport: BadgeRect
  obstacles?: BadgeRect[]
  obstaclePad?: number
  gap?: number
  edge?: number
  step?: number
  sides?: BadgeSide[]
  hoverPads?: Partial<Record<BadgeSide, BadgePad | BadgePad[]>>
}
export interface BadgePlacement {
  x: number
  y: number
  width: number
  height: number
  window: BadgeRect
  pad: BadgePad
  side?: BadgeSide
}
export function placeBadgeAt(
  field: BadgeRect,
  badge: BadgeSize,
  x: number,
  y: number,
  pad: BadgePad | null,
  options: BadgePlacementOptions,
): BadgePlacement | null
export function placeBadgeOutsideField(
  field: BadgeRect,
  badge: BadgeSize,
  options: BadgePlacementOptions,
): BadgePlacement | null
