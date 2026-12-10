import React from 'react'
import ReactDOM from 'react-dom/client'
import './command-ui.css'
import App from './App'
import './style.css'
import './phase12.css'
import { campaignDevEnabled } from './campaign-ui/devGate'

const root = ReactDOM.createRoot(document.getElementById('root')!)
// Hidden dev-only Grand Campaign prototype: Vite dev server plus ?campaign-dev=1. Production builds drop this branch.
if (import.meta.env.DEV && campaignDevEnabled(window.location.search, import.meta.env.DEV)) {
  void import('./campaign-ui/CampaignDevPage').then(({ CampaignDevPage }) => root.render(<React.StrictMode><CampaignDevPage /></React.StrictMode>))
} else {
  root.render(<React.StrictMode><App /></React.StrictMode>)
}
