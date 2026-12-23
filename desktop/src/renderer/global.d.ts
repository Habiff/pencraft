import type { PencraftApi } from '../../shared/api'

declare global {
  interface Window {
    pencraft: PencraftApi
  }
}

export {}
