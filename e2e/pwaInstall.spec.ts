import { test, expect } from '@playwright/test'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide } from './helpers/nav'
import { buildServiceWorkerSource, selectPrecacheAssets } from '../src/lib/pwa'

/**
 * Progressive Web App installability, offline shell, and multi-deploy lifecycle.
 *
 * `playwright.config.ts` blocks service workers for the rest of the suite so
 * non-PWA specs avoid precache overhead and keep `page.route` control; this
 * spec explicitly opts in to real Chromium service workers.
 */
test.use({ serviceWorkers: 'allow' })

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}

/**
 * Build a minimal copy of `dist/` stamped with a deploy marker and a synthetic
 * service worker cache version so we can test real A → B → C deploys on one
 * origin without rebuilding Vite multiple times.
 */
function createStampedDeploy(distDir: string, targetDir: string, version: string, buildTag: string) {
  fs.cpSync(distDir, targetDir, { recursive: true })
  const indexPath = path.join(targetDir, 'index.html')
  const html = fs.readFileSync(indexPath, 'utf8')
  fs.writeFileSync(
    indexPath,
    html.replace('</head>', `  <meta name="kathala-test-build" content="${buildTag}" />\n  </head>`),
  )

  const assetsDir = path.join(targetDir, 'assets')
  const assetFiles = fs.readdirSync(assetsDir).map((f) => `assets/${f}`)
  const precacheUrls = selectPrecacheAssets(assetFiles)
  fs.writeFileSync(path.join(targetDir, 'sw.js'), buildServiceWorkerSource(version, precacheUrls))
  return {
    deferredAsset: assetFiles.find((f) => path.basename(f).startsWith('pdfExport')) ?? '',
  }
}

function startStaticServer(getRoot: () => string) {
  const server = http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url ?? '/').split('?')[0])
    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '')
    const fullPath = path.join(getRoot(), rel)
    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      res.writeHead(404)
      res.end('Not found')
      return
    }
    const ext = path.extname(fullPath)
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': rel === 'sw.js' ? 'no-cache, must-revalidate' : 'no-cache',
      'Vary': 'Origin',
    })
    fs.createReadStream(fullPath).pipe(res)
  })
  return new Promise<{ url: string; close: () => Promise<void> }>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      if (!addr || typeof addr === 'string') return reject(new Error('No ephemeral port'))
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((done) => server.close(() => done())),
      })
    })
  })
}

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

  test('upgrades cleanly across deploys, runtime-caches deferred chunks, and protects multi-tab caches', async ({ context }) => {
    test.skip(!!process.env.E2E_DEV, 'Service worker only registers in production builds')

    const distDir = path.resolve(process.cwd(), 'dist')
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kathala-pwa-deploys-'))
    const dirA = path.join(tmpRoot, 'deploy-a')
    const dirB = path.join(tmpRoot, 'deploy-b')
    const dirC = path.join(tmpRoot, 'deploy-c')
    const { deferredAsset } = createStampedDeploy(distDir, dirA, 'aaaaaaaaaaaa', 'A')
    createStampedDeploy(distDir, dirB, 'bbbbbbbbbbbb', 'B')
    createStampedDeploy(distDir, dirC, 'cccccccccccc', 'C')
    expect(deferredAsset, 'expected a deferred pdfExport chunk in dist/assets').toBeTruthy()

    let activeDir = dirA
    const server = await startStaticServer(() => activeDir)

    try {
      const page = await context.newPage()
      await page.goto(server.url, { waitUntil: 'load' })
      await expect(page.locator('meta[name="kathala-test-build"]')).toHaveAttribute('content', 'A')

      // Wait for Deploy A's worker to claim the page and populate cache A.
      await expect
        .poll(async () =>
          page.evaluate(async () => ({
            controlled: Boolean(navigator.serviceWorker.controller),
            keys: await caches.keys(),
          })),
        )
        .toEqual({ controlled: true, keys: ['kathala-app-aaaaaaaaaaaa'] })

      // Deferred chunk is NOT precached up front, gets cached on first online fetch,
      // and then resolves from cache while offline.
      const beforeLazy = await page.evaluate(async (asset) => {
        const cache = await caches.open('kathala-app-aaaaaaaaaaaa')
        return Boolean(await cache.match(`./${asset}`, { ignoreVary: true }))
      }, deferredAsset)
      expect(beforeLazy, 'deferred chunk must stay out of initial precache').toBe(false)

      const firstLazyStatus = await page.evaluate(async (asset) => (await fetch(`./${asset}`)).status, deferredAsset)
      expect(firstLazyStatus).toBe(200)

      await expect
        .poll(async () =>
          page.evaluate(async (asset) => {
            const cache = await caches.open('kathala-app-aaaaaaaaaaaa')
            return Boolean(await cache.match(`./${asset}`, { ignoreVary: true }))
          }, deferredAsset),
        )
        .toBe(true)

      await context.setOffline(true)
      const offlineLazyStatus = await page.evaluate(async (asset) => (await fetch(`./${asset}`)).status, deferredAsset)
      expect(offlineLazyStatus).toBe(200)
      await context.setOffline(false)

      // Deploy B ships: single-tab reload gets B immediately (network-first navigation),
      // activates SW B, and prunes cache A.
      activeDir = dirB
      await page.reload({ waitUntil: 'load' })
      await expect(page.locator('meta[name="kathala-test-build"]')).toHaveAttribute('content', 'B')

      await expect
        .poll(async () => page.evaluate(() => caches.keys()), { timeout: 15_000 })
        .toEqual(['kathala-app-bbbbbbbbbbbb'])

      // Offline reload after upgrade serves Deploy B.
      await context.setOffline(true)
      await page.reload({ waitUntil: 'load' })
      await expect(page.locator('meta[name="kathala-test-build"]')).toHaveAttribute('content', 'B')
      await context.setOffline(false)

      // Multi-tab safety (Codex P2 #1): while Tab 1 stays open on Deploy B,
      // opening Tab 2 on Deploy C must install C as waiting WITHOUT deleting cache B.
      const tab2 = await context.newPage()
      activeDir = dirC
      await tab2.goto(server.url, { waitUntil: 'load' })
      await expect(tab2.locator('meta[name="kathala-test-build"]')).toHaveAttribute('content', 'C')

      await expect
        .poll(
          async () =>
            tab2.evaluate(async () => {
              const reg = await navigator.serviceWorker.getRegistration('./')
              return {
                hasWaiting: Boolean(reg?.waiting),
                keys: (await caches.keys()).sort(),
              }
            }),
          { timeout: 15_000 },
        )
        .toEqual({
          hasWaiting: true,
          keys: ['kathala-app-bbbbbbbbbbbb', 'kathala-app-cccccccccccc'],
        })

      await tab2.close()
      await page.close()
    } finally {
      await context.setOffline(false)
      await server.close()
      fs.rmSync(tmpRoot, { recursive: true, force: true })
    }
  })
})
