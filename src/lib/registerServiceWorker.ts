import { PWA_ACTIVATE_MESSAGE, shouldRegisterServiceWorker } from './pwa'

/**
 * Registers the offline app-shell service worker after `window` load so
 * registration never competes with first paint. Safe no-op in dev, Electron,
 * `file://`, and browsers with service workers disabled.
 *
 * When a freshly loaded online page discovers a replacement service worker, it
 * asks that worker to activate only if no other open tab is still running an
 * older deployment (`ACTIVATE_IF_SOLE_CLIENT`). The update listener is removed
 * right after the boot check so an open tab never triggers cache eviction later.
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

  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' })
      if (navigator.onLine === false) return

      const watched = new WeakSet<ServiceWorker>()
      const activateIfSole = (worker: ServiceWorker | null) => {
        if (worker && navigator.onLine !== false) {
          worker.postMessage({ type: PWA_ACTIVATE_MESSAGE })
        }
      }
      const watchInstalling = (worker: ServiceWorker | null) => {
        if (!worker || watched.has(worker)) return
        watched.add(worker)
        if (worker.state === 'installed') {
          activateIfSole(worker)
          return
        }
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') activateIfSole(worker)
        })
      }

      if (reg.waiting) {
        activateIfSole(reg.waiting)
        return
      }
      if (reg.installing) {
        watchInstalling(reg.installing)
        return
      }
      if (reg.active) {
        const onUpdateFound = () => {
          reg.removeEventListener('updatefound', onUpdateFound)
          watchInstalling(reg.installing)
        }
        reg.addEventListener('updatefound', onUpdateFound)
        try {
          await reg.update()
        } finally {
          reg.removeEventListener('updatefound', onUpdateFound)
          if (reg.waiting) activateIfSole(reg.waiting)
          else if (reg.installing) watchInstalling(reg.installing)
        }
      }
    } catch {
      // Private browsing or restrictive browser settings may refuse SW registration; app works normally without it.
    }
  }
  if (document.readyState === 'complete') void register()
  else window.addEventListener('load', () => void register(), { once: true })
}
