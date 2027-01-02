export type AiMode = 'offline' | 'light' | 'custom' | 'account'

export function liveProofreadAllowed(mode: AiMode): boolean
export function configuredEngineFallback(mode: AiMode, endpoint: string | null | undefined, error: string): string
