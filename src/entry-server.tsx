import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'

import { App } from './App'

/** Used at build time only: renders the page to static HTML so it paints before JavaScript loads. */
export function render(): string {
  return renderToString(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
