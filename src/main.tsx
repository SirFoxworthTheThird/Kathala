// First, before the app and its router read the address: a return from signing in to Dropbox or OneDrive.
import './lib/signInReturn'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './components/ThemeProvider'
// Dev/e2e-only seam; the module gates itself and is empty in a released build.
import './lib/e2eLibrarySeam'
import './db/hooks/headerPlan'
import { restoreUnsaved } from './db/hooks/unsavedRescue'
import { registerServiceWorker } from './lib/registerServiceWorker'

// Writing a page left owing when the browser page went away — see `unsavedRescue`.
void restoreUnsaved().catch((err) => console.error('Restoring unsaved writing failed', err))
registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)
