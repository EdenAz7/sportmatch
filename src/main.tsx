import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App'
import { AuthProvider } from './lib/auth'
import { initAnalytics } from './lib/analytics'
import { isNative, sessionFromFragment } from './lib/native'

initAnalytics()

// Supabase email links (password reset, email confirmation) come back as #access_token=...&type=...,
// which the hash router would read as a path. Take the session from it, then route to the right screen.
async function consumeAuthRedirect() {
  const h = window.location.hash
  if (!h.includes('access_token=')) return
  const type = await sessionFromFragment(h)
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${type === 'recovery' ? '/reset-password' : '/'}`)
}

void consumeAuthRedirect()
  .catch(() => undefined)
  .finally(() =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <HashRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </HashRouter>
      </StrictMode>,
    ),
  )

// PWA: offline shell + "add to home screen"
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNative) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined)
  })
}
