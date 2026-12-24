import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './App'
import { initClickTracking } from './lib/analytics'
import { captureCampaign } from './lib/campaign'
import './styles.css'

captureCampaign()
initClickTracking()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
