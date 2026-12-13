import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import PrescriptionPreviewTab from './components/PrescriptionPreviewTab.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'

// Preview-only tab (/login?preview=<token>): render just the unsaved
// prescription handed over via localStorage — no login gate, no cloud
// fetch, no save. Everything else is the normal app.
const isPreviewTab = (() => {
  try {
    return new URLSearchParams(window.location.search).has('preview');
  } catch {
    return false;
  }
})();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      {isPreviewTab ? <PrescriptionPreviewTab /> : <App />}
    </ErrorBoundary>
  </StrictMode>,
)
