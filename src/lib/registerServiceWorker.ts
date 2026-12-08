import { shouldRegisterServiceWorker } from './pwa'

/**
 * Registers the offline app-shell service worker after `window` load so
 * registration never competes with first paint. Safe no-op in dev, Electron,
 * `file://`, and browsers with service workers disabled.
 */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return
  const ok = shouldRegisterServiceWorker({
    isProd: import.meta.env.PROD,
    mode: import.meta.env.MODE,
    hasServiceWorker: 'serviceWorker' in navigator,
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    isDesktopApp: 'kathalaDesktop' in window,
  })
  if (!ok) return

  const register = () => {
    void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Private browsing or restrictive browser settings may refuse SW registration; app works normally without it.
    })
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}
