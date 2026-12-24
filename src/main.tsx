import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './App'
import { captureCampaign } from './lib/campaign'
import './styles.css'

captureCampaign()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
