import { describe, it, expect, vi } from 'vitest'
import {
  PWA_ACTIVATE_MESSAGE,
  PWA_CACHE_PREFIX,
  PWA_STATIC_ASSETS,
  buildServiceWorkerSource,
  collectEntryStaticImports,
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

describe('collectEntryStaticImports', () => {
  it('walks direct and transitive static imports from entry chunks and handles cycles', () => {
    const result = collectEntryStaticImports({
      'assets/index-1.js': { type: 'chunk', isEntry: true, imports: ['assets/shared-2.js'] },
      'assets/shared-2.js': { type: 'chunk', isEntry: false, imports: ['assets/deep-3.js', 'assets/index-1.js'] },
      'assets/deep-3.js': { type: 'chunk', isEntry: false, imports: [] },
      'assets/lazy-4.js': { type: 'chunk', isEntry: false, imports: ['assets/pdfExport-5.js'] },
      'assets/pdfExport-5.js': { type: 'chunk', isEntry: false, imports: [] },
      'assets/index-1.css': { type: 'asset' },
    })

    expect(result).toEqual([
      'assets/deep-3.js',
      'assets/index-1.js',
      'assets/shared-2.js',
    ])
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

interface FakeResponse {
  ok: boolean
  type: 'basic' | 'cors' | 'opaque'
  body: string
  varyOrigin?: boolean
  clone: () => FakeResponse
}

function makeResponse(body: string, opts: { ok?: boolean; type?: 'basic' | 'cors'; varyOrigin?: boolean } = {}): FakeResponse {
  const res: FakeResponse = {
    ok: opts.ok ?? true,
    type: opts.type ?? 'basic',
    body,
    varyOrigin: opts.varyOrigin ?? false,
    clone: () => makeResponse(body, opts),
  }
  return res
}

function createWorkerHarness(cacheVersion: string, precacheUrls: readonly string[], origin = 'https://kathala.netlify.app', scopePath = '/') {
  const scope = `${origin}${scopePath}`
  const store = new Map<string, Map<string, FakeResponse>>()
  const normalize = (req: string | { url: string }) => new URL(typeof req === 'string' ? req : req.url, scope).href

  const matchIn = (bucket: Map<string, FakeResponse>, req: string | { url: string }, opts?: { ignoreVary?: boolean }) => {
    const hit = bucket.get(normalize(req))
    if (!hit) return undefined
    if (hit.varyOrigin && !opts?.ignoreVary) return undefined
    return hit
  }

  const cachesMock = {
    async open(name: string) {
      let bucket = store.get(name)
      if (!bucket) {
        bucket = new Map()
        store.set(name, bucket)
      }
      return {
        async addAll(urls: string[]) {
          for (const u of urls) {
            const url = normalize(u)
            const res = await fetchMock(url)
            bucket!.set(url, res)
          }
        },
        async put(req: string | { url: string }, res: FakeResponse) {
          bucket!.set(normalize(req), res)
        },
        async match(req: string | { url: string }, opts?: { ignoreVary?: boolean }) {
          return matchIn(bucket!, req, opts)
        },
      }
    },
    async keys() {
      return [...store.keys()]
    },
    async delete(name: string) {
      return store.delete(name)
    },
    async match(req: string | { url: string }, opts?: { ignoreVary?: boolean }) {
      for (const bucket of store.values()) {
        const hit = matchIn(bucket, req, opts)
        if (hit) return hit
      }
      return undefined
    },
  }

  const listeners = new Map<string, Array<(event: unknown) => void>>()
  let windowClients: Array<{ id: string }> = [{ id: 'c1' }]
  const skipWaiting = vi.fn(async () => {})
  const claim = vi.fn(async () => {})

  const selfMock = {
    location: { origin },
    registration: { scope },
    skipWaiting,
    clients: {
      claim,
      matchAll: vi.fn(async () => windowClients),
    },
    addEventListener(type: string, fn: (event: unknown) => void) {
      const list = listeners.get(type) ?? []
      list.push(fn)
      listeners.set(type, list)
    },
  }

  const fetchMock = vi.fn(async (req: string | { url: string }) => {
    const url = normalize(req)
    return makeResponse(`net:${url}`, { varyOrigin: true })
  })

  const source = buildServiceWorkerSource(cacheVersion, precacheUrls)
  // Execute the generated worker source directly against the mock SW globals.
  const runner = new Function('self', 'caches', 'fetch', source) as (
    s: typeof selfMock,
    c: typeof cachesMock,
    f: typeof fetchMock,
  ) => void
  runner(selfMock, cachesMock, fetchMock)

  const dispatchLifecycle = async (type: 'install' | 'activate') => {
    const waits: Array<Promise<unknown>> = []
    for (const fn of listeners.get(type) ?? []) {
      fn({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    }
    await Promise.all(waits)
  }

  const dispatchMessage = async (data: unknown) => {
    const waits: Array<Promise<unknown>> = []
    for (const fn of listeners.get('message') ?? []) {
      fn({ data, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    }
    await Promise.all(waits)
  }

  const dispatchFetch = async (request: { url: string; method?: string; mode?: string }) => {
    let handled = false
    let responsePromise: Promise<FakeResponse | undefined> | undefined
    const req = { method: 'GET', mode: 'cors', ...request }
    for (const fn of listeners.get('fetch') ?? []) {
      fn({
        request: req,
        respondWith(p: Promise<FakeResponse | undefined>) {
          handled = true
          responsePromise = p
        },
      })
    }
    return { handled, response: responsePromise ? await responsePromise : undefined }
  }

  return {
    store,
    fetchMock,
    skipWaiting,
    claim,
    setWindowClients: (clients: Array<{ id: string }>) => {
      windowClients = clients
    },
    dispatchLifecycle,
    dispatchMessage,
    dispatchFetch,
  }
}

describe('buildServiceWorkerSource runtime behavior', () => {
  it('precaches all declared URLs on install without unconditionally calling skipWaiting', async () => {
    const h = createWorkerHarness('v1', ['./', './index.html', './assets/main-1.js'])
    await h.dispatchLifecycle('install')

    expect(h.skipWaiting).not.toHaveBeenCalled()
    const bucket = h.store.get(`${PWA_CACHE_PREFIX}v1`)
    expect(bucket?.has('https://kathala.netlify.app/')).toBe(true)
    expect(bucket?.has('https://kathala.netlify.app/index.html')).toBe(true)
    expect(bucket?.has('https://kathala.netlify.app/assets/main-1.js')).toBe(true)
  })

  it('activates on ACTIVATE_IF_SOLE_CLIENT only when at most one window client is open', async () => {
    const h = createWorkerHarness('v2', ['./index.html'])

    h.setWindowClients([{ id: 'tab-1' }, { id: 'tab-2' }])
    await h.dispatchMessage({ type: PWA_ACTIVATE_MESSAGE })
    expect(h.skipWaiting).not.toHaveBeenCalled()

    h.setWindowClients([{ id: 'tab-1' }])
    await h.dispatchMessage({ type: PWA_ACTIVATE_MESSAGE })
    expect(h.skipWaiting).toHaveBeenCalledTimes(1)
  })

  it('prunes older kathala-app-* caches on activate, preserves current & unrelated caches, and claims clients', async () => {
    const h = createWorkerHarness('v2', ['./index.html'])
    h.store.set(`${PWA_CACHE_PREFIX}v1`, new Map())
    h.store.set(`${PWA_CACHE_PREFIX}v2`, new Map())
    h.store.set('unrelated-cache', new Map())

    await h.dispatchLifecycle('activate')

    expect([...h.store.keys()].sort()).toEqual([`${PWA_CACHE_PREFIX}v2`, 'unrelated-cache'])
    expect(h.claim).toHaveBeenCalledTimes(1)
  })

  it('serves navigations network-first without overwriting the version-pinned cached HTML', async () => {
    const h = createWorkerHarness('v1', ['./', './index.html'])
    h.fetchMock.mockResolvedValueOnce(makeResponse('html-v1'))
    h.fetchMock.mockResolvedValueOnce(makeResponse('html-v1'))
    await h.dispatchLifecycle('install')

    // Online navigation returns fresh v2 HTML from network...
    h.fetchMock.mockResolvedValueOnce(makeResponse('html-v2-live'))
    const online = await h.dispatchFetch({ url: 'https://kathala.netlify.app/', mode: 'navigate' })
    expect(online.handled).toBe(true)
    expect(online.response?.body).toBe('html-v2-live')

    // ...without corrupting v1's cached index.html if the network drops before v2 installs.
    h.fetchMock.mockRejectedValueOnce(new Error('offline'))
    const offline = await h.dispatchFetch({ url: 'https://kathala.netlify.app/', mode: 'navigate' })
    expect(offline.handled).toBe(true)
    expect(offline.response?.body).toBe('html-v1')
  })

  it('serves assets cache-first with ignoreVary and caches deferred lazy chunks on first fetch', async () => {
    const h = createWorkerHarness('v1', ['./assets/main-1.js'])
    await h.dispatchLifecycle('install')
    h.fetchMock.mockClear()

    // Precached asset with Vary: Origin must still hit the cache without a network fetch.
    const cachedHit = await h.dispatchFetch({ url: 'https://kathala.netlify.app/assets/main-1.js' })
    expect(cachedHit.handled).toBe(true)
    expect(cachedHit.response?.body).toBe('net:https://kathala.netlify.app/assets/main-1.js')
    expect(h.fetchMock).not.toHaveBeenCalled()

    // Deferred lazy chunk misses cache online, fetches once, and is persisted in CACHE_NAME.
    h.fetchMock.mockResolvedValueOnce(makeResponse('lazy-pdf-chunk', { varyOrigin: true }))
    const firstLazy = await h.dispatchFetch({ url: 'https://kathala.netlify.app/assets/pdfExport-999.js' })
    expect(firstLazy.response?.body).toBe('lazy-pdf-chunk')
    expect(h.fetchMock).toHaveBeenCalledTimes(1)

    // Subsequent offline fetch of that same lazy chunk hits Cache Storage.
    h.fetchMock.mockRejectedValueOnce(new Error('offline'))
    const secondLazy = await h.dispatchFetch({ url: 'https://kathala.netlify.app/assets/pdfExport-999.js' })
    expect(secondLazy.response?.body).toBe('lazy-pdf-chunk')
  })

  it('bypasses sw.js, library/, cross-origin URLs, and non-GET requests', async () => {
    const h = createWorkerHarness('v1', ['./index.html'])
    for (const req of [
      { url: 'https://kathala.netlify.app/sw.js', method: 'GET' },
      { url: 'https://kathala.netlify.app/library/catalog.json', method: 'GET' },
      { url: 'https://other.example/assets/x.js', method: 'GET' },
      { url: 'https://kathala.netlify.app/assets/main-1.js', method: 'POST' },
    ]) {
      const res = await h.dispatchFetch(req)
      expect(res.handled, `expected bypass for ${req.method} ${req.url}`).toBe(false)
    }
  })
})
