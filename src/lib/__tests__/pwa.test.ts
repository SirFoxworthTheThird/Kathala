import { describe, it, expect } from 'vitest'
import {
  PWA_CACHE_PREFIX,
  PWA_STATIC_ASSETS,
  buildServiceWorkerSource,
  selectPrecacheAssets,
  shouldRegisterServiceWorker,
  type RegistrationEnv,
} from '../pwa'

const BASE_ENV: RegistrationEnv = {
  isProd: true,
  mode: 'production',
  hasServiceWorker: true,
  protocol: 'https:',
  hostname: 'kathala.netlify.app',
  isDesktopApp: false,
}

describe('shouldRegisterServiceWorker', () => {
  it('registers on production HTTPS sites', () => {
    expect(shouldRegisterServiceWorker(BASE_ENV)).toBe(true)
  })

  it('registers on production localhost and 127.0.0.1 for preview and E2E', () => {
    expect(shouldRegisterServiceWorker({ ...BASE_ENV, protocol: 'http:', hostname: 'localhost' })).toBe(true)
    expect(shouldRegisterServiceWorker({ ...BASE_ENV, protocol: 'http:', hostname: '127.0.0.1' })).toBe(true)
  })

  it('skips Vite dev mode', () => {
    expect(shouldRegisterServiceWorker({ ...BASE_ENV, isProd: false, mode: 'development' })).toBe(false)
  })

  it('skips Electron builds and desktop preload shells', () => {
    expect(shouldRegisterServiceWorker({ ...BASE_ENV, mode: 'electron' })).toBe(false)
    expect(shouldRegisterServiceWorker({ ...BASE_ENV, isDesktopApp: true })).toBe(false)
  })

  it('skips file://, non-localhost HTTP, and browsers without serviceWorker', () => {
    expect(shouldRegisterServiceWorker({ ...BASE_ENV, protocol: 'file:', hostname: '' })).toBe(false)
    expect(shouldRegisterServiceWorker({ ...BASE_ENV, protocol: 'http:', hostname: 'example.com' })).toBe(false)
    expect(shouldRegisterServiceWorker({ ...BASE_ENV, hasServiceWorker: false })).toBe(false)
  })
})

describe('selectPrecacheAssets', () => {
  it('includes static shell assets and core hashed bundle assets in sorted order', () => {
    const result = selectPrecacheAssets([
      'assets/index-bbb.js',
      'assets/App-aaa.css',
      'assets/vendor-ccc.woff2',
    ])

    expect(result).toEqual([
      ...PWA_STATIC_ASSETS,
      './assets/App-aaa.css',
      './assets/index-bbb.js',
      './assets/vendor-ccc.woff2',
    ])
  })

  it('excludes source maps, non-assets paths, and heavy deferred chunks', () => {
    const result = selectPrecacheAssets([
      'index.html',
      'library/catalog.json',
      'assets/index-abc.js',
      'assets/index-abc.js.map',
      'assets/markedDocx-ddd.js',
      'assets/EBGaramond-Regular-123.ttf',
      'assets/LiberationSerif-456.ttf',
      'assets/DejaVuSans-789.ttf',
      'assets/pdfExport-aaa.js',
      'assets/html2canvas-bbb.js',
      'assets/openai-ccc.js',
    ])

    expect(result).toEqual([
      ...PWA_STATIC_ASSETS,
      './assets/index-abc.js',
      './assets/markedDocx-ddd.js',
    ])
  })

  it('always keeps entry-required chunks even if their prefix matches a deferred group', () => {
    const result = selectPrecacheAssets(
      ['assets/index-abc.js', 'assets/pdfExport-aaa.js', 'assets/openai-ccc.js'],
      ['assets/index-abc.js', 'assets/pdfExport-aaa.js'],
    )

    expect(result).toEqual([
      ...PWA_STATIC_ASSETS,
      './assets/index-abc.js',
      './assets/pdfExport-aaa.js',
    ])
  })
})

describe('buildServiceWorkerSource', () => {
  it('emits syntactically valid JavaScript with the versioned cache name and precache URLs', () => {
    const source = buildServiceWorkerSource('abc123def456', ['./', './index.html', './assets/main-1.js'])

    // Verify generated worker parses cleanly as JavaScript.
    expect(() => new Function(source)).not.toThrow()

    expect(source).toContain(`const CACHE_PREFIX = ${JSON.stringify(PWA_CACHE_PREFIX)};`)
    expect(source).toContain(`const CACHE_NAME = "${PWA_CACHE_PREFIX}abc123def456";`)
    expect(source).toContain('"./index.html"')
    expect(source).toContain('"./assets/main-1.js"')
  })

  it('bypasses sw.js and library/ requests and falls back to ./index.html for offline navigations', () => {
    const source = buildServiceWorkerSource('v1', ['./index.html'])

    expect(source).toContain("relPath === 'sw.js' || relPath.startsWith('library/')")
    expect(source).toContain("req.mode === 'navigate'")
    expect(source).toContain("match('./index.html', { ignoreVary: true })")
    expect(source).toContain('caches.match(req, { ignoreVary: true })')
    expect(source).toContain("relPath.startsWith('assets/')")
  })
})
