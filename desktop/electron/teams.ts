import type { TeamsActivation, TeamsInfo } from '../shared/types'
import type { RawIssue } from './engine/rules'

export interface TeamsModule {
  available: boolean
  info(): TeamsInfo | undefined
  activate(input: TeamsActivation): Promise<void>
  dictionary(): ReadonlySet<string>
  check(text: string): RawIssue[]
}

export async function createTeams(_userData: string): Promise<TeamsModule> {
  return {
    available: false,
    info: () => undefined,
    activate: async () => undefined,
    dictionary: () => new Set(),
    check: () => [],
  }
}
