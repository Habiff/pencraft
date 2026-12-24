import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'

import { App } from './App'
import { captureCampaign, hasCampaign } from './lib/campaign'
import './styles.css'

captureCampaign()

const root = document.getElementById('root')!
const app = (
  <StrictMode>
    <App />
  </StrictMode>
)

// The build prerenders the page. Hydrate it, unless a campaign source changes the outbound links,
// in which case render fresh so every download and GitHub link carries the tag.
if (root.firstElementChild && !hasCampaign()) {
  hydrateRoot(root, app)
} else {
  root.textContent = ''
  createRoot(root).render(app)
}
