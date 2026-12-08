import { test, expect } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide } from './helpers/nav'

/**
 * Progressive Web App installability & offline shell verification.
 *
 * Verifies the exact criteria browsers require to show the "Install app" prompt
 * and launch Kathala standalone without a network connection:
 * 1. `<link rel="manifest">` and `<link rel="apple-touch-icon">` resolve with
 *    valid manifest metadata and real PNG icon assets.
 * 2. The generated service worker (`./sw.js`) registers and activates cleanly
 *    under the production Content-Security-Policy and precaches the app shell.
 * 3. After going completely offline (`context.setOffline(true)`), a full page
 *    reload still boots Kathala and renders the user's IndexedDB world.
 */

test.describe('Progressive Web App installability and offline boot', () => {
  test.describe.configure({ timeout: 120_000 })

  test('serves a valid web app manifest and PNG icons with no console errors', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[console.error] ${msg.text()}`)
    })

    await resetDB(page)

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href')
    expect(manifestHref, 'index.html must link to the web app manifest').toBeTruthy()

    const manifestUrl = new URL(manifestHref!, page.url()).href
    const manifestRes = await page.request.get(manifestUrl)
    expect(manifestRes.status(), 'manifest must return HTTP 200').toBe(200)

    const manifest = (await manifestRes.json()) as {
      name: string
      short_name: string
      display: string
      start_url: string
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>
    }

    expect(manifest.name).toBe('Kathala')
    expect(manifest.short_name).toBe('Kathala')
    expect(manifest.display).toBe('standalone')
    expect(manifest.start_url).toBeTruthy()
    expect(manifest.icons.some((i) => i.sizes === '192x192' && i.type === 'image/png')).toBe(true)
    expect(manifest.icons.some((i) => i.sizes === '512x512' && i.type === 'image/png')).toBe(true)
    expect(
      manifest.icons.some((i) => i.sizes === '512x512' && i.purpose?.includes('maskable')),
      'manifest should include a 512x512 maskable icon',
    ).toBe(true)

    const appleIconHref = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
    expect(appleIconHref, 'index.html must declare an apple-touch-icon').toBeTruthy()

    const iconUrls = [
      ...manifest.icons.map((i) => new URL(i.src, manifestUrl).href),
      new URL(appleIconHref!, page.url()).href,
    ]

    for (const iconUrl of iconUrls) {
      const res = await page.request.get(iconUrl)
      expect(res.status(), `icon ${iconUrl} must return HTTP 200`).toBe(200)
      const body = await res.body()
      // PNG file signature: 89 50 4E 47
      expect(body.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), `${iconUrl} must be a valid PNG`).toBe(true)
    }

    expect(errors, `unexpected console/page errors:\n${errors.join('\n')}`).toEqual([])
  })

  test('activates the service worker under CSP and reloads an IndexedDB world completely offline', async ({ page, context }) => {
    test.skip(!!process.env.E2E_DEV, 'Service worker only registers in production builds')

    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await resetDB(page)

    // Wait for the service worker to install, activate, and claim this client.
    const swInfo = await page.evaluate(async () => {
      const withTimeout = <T,>(promise: Promise<T>, label: string) =>
        Promise.race([
          promise,
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), 15_000)),
        ])
      const reg = await withTimeout(navigator.serviceWorker.ready, 'navigator.serviceWorker.ready')
      if (!navigator.serviceWorker.controller) {
        await withTimeout(
          new Promise<void>((resolve) => {
            navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true })
          }),
          'service worker controllerchange',
        )
      }
      const cacheKeys = await caches.keys()
      const appCacheKey = cacheKeys.find((k) => k.startsWith('kathala-app-'))
      let cachedCount = 0
      let hasIndex = false
      let hasAssets = false
      if (appCacheKey) {
        const cache = await caches.open(appCacheKey)
        const requests = await cache.keys()
        cachedCount = requests.length
        hasIndex = requests.some((r) => r.url.endsWith('/index.html'))
        hasAssets = requests.some((r) => r.url.includes('/assets/'))
      }
      return {
        scriptURL: reg.active?.scriptURL ?? '',
        controlled: Boolean(navigator.serviceWorker.controller),
        appCacheKey: appCacheKey ?? '',
        cachedCount,
        hasIndex,
        hasAssets,
      }
    })

    expect(swInfo.scriptURL).toMatch(/\/sw\.js$/)
    expect(swInfo.controlled).toBe(true)
    expect(swInfo.appCacheKey).toMatch(/^kathala-app-[a-f0-9]{12}$/)
    expect(swInfo.hasIndex).toBe(true)
    expect(swInfo.hasAssets).toBe(true)
    expect(swInfo.cachedCount).toBeGreaterThan(10)

    // Create a real world in IndexedDB while online so we can confirm both the
    // app shell AND persisted user data survive an offline reload.
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Offline Sanctuary')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    await dismissFirstRunGuide(page)
    await page.goto('/#/', { waitUntil: 'load' })
    await expect(page.getByRole('main').getByText('Offline Sanctuary').first()).toBeVisible({ timeout: 30_000 })

    // Cut the network completely and perform a full document reload.
    await context.setOffline(true)
    try {
      await page.reload({ waitUntil: 'load', timeout: 30_000 })
      await expect(page.getByRole('main').getByText('Offline Sanctuary').first()).toBeVisible({ timeout: 30_000 })

      // Open the world offline to verify lazy route/screen chunks also load from cache.
      await page.getByRole('main').getByText('Offline Sanctuary').first().click()
      await expect(page).toHaveURL(/#\/worlds\//)
      await expect(page.getByText('Offline Sanctuary').first()).toBeVisible({ timeout: 30_000 })
    } finally {
      await context.setOffline(false)
    }

    expect(pageErrors, `unexpected page errors:\n${pageErrors.join('\n')}`).toEqual([])
  })
})
