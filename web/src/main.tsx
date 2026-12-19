import React from 'react'
import ReactDOM from 'react-dom/client'
import './command-ui.css'
import App from './App'
import './style.css'
import './phase12.css'
import { campaignDevEnabled } from './campaign-ui/devGate'

const root = ReactDOM.createRoot(document.getElementById('root')!)
// Opt-in Grand Campaign prototype for Vite development and unified preview only.
if ((import.meta.env.DEV || import.meta.env.VITE_UNIFIED_PREVIEW === '1') &&
    campaignDevEnabled(window.location.search, import.meta.env.DEV, import.meta.env.VITE_UNIFIED_PREVIEW === '1')) {
  void import('./campaign-ui/CampaignDevPage').then(({ CampaignDevPage }) => root.render(<React.StrictMode><CampaignDevPage /></React.StrictMode>))
} else {
  root.render(<React.StrictMode><App /></React.StrictMode>)
}
