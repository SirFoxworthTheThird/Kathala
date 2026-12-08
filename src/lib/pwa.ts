/*
  Progressive Web App helpers: which assets to precache in the offline service
  worker, how the worker script is generated at build time, and when the browser
  should register it.

  Kept pure and dependency-free so the build plugin in `vite.config.ts` and the
  runtime guard in `registerServiceWorker.ts` share one tested contract.
*/

export const PWA_CACHE_PREFIX = 'kathala-app-'
export const PWA_ACTIVATE_MESSAGE = 'ACTIVATE_IF_SOLE_CLIENT'

/** Static files in `public/` needed to render the shell and installed app icons offline. */
export const PWA_STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon-32.png',
  './logo-128.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
] as const

/**
 * Heavy on-demand chunks (PDF print-export fonts, PDF builder, canvas capture,
 * AI SDK) stay out of the upfront install precache so first-load bandwidth
 * stays small. The service worker's runtime cache-first rule for `assets/`
 * still caches them permanently the first time a user triggers those features.
 */
const DEFERRED_ASSET_PREFIXES = [
  'EBGaramond',
  'Liberation',
  'DejaVuSans',
  'pdfExport',
  'html2canvas',
  'openai',
]

export interface RegistrationEnv {
  isProd: boolean
  mode: string
  hasServiceWorker: boolean
  protocol: string
  hostname: string
  isDesktopApp: boolean
}

export interface BundleItemLike {
  type: string
  isEntry?: boolean
  imports?: readonly string[]
}

/**
 * Register the service worker only in production web builds over HTTPS (or
 * localhost for preview/E2E). Never in Vite dev mode, never under Electron,
 * and never on `file://`.
 */
export function shouldRegisterServiceWorker(env: RegistrationEnv): boolean {
  if (!env.isProd || env.mode === 'electron' || env.isDesktopApp || !env.hasServiceWorker) return false
  if (env.protocol === 'https:') return true
  return env.protocol === 'http:' && (env.hostname === 'localhost' || env.hostname === '127.0.0.1')
}

/**
 * Walk every static `import` reachable from Vite's entry chunks so required
 * boot dependencies are never accidentally dropped by a deferred-chunk prefix.
 */
export function collectEntryStaticImports(bundle: Readonly<Record<string, BundleItemLike>>): string[] {
  const required = new Set<string>()
  const queue: string[] = []
  for (const [fileName, item] of Object.entries(bundle)) {
    if (item.type === 'chunk' && item.isEntry) {
      required.add(fileName)
      queue.push(fileName)
    }
  }
  while (queue.length > 0) {
    const next = bundle[queue.pop()!]
    if (!next || next.type !== 'chunk' || !next.imports) continue
    for (const imp of next.imports) {
      if (!required.has(imp)) {
        required.add(imp)
        queue.push(imp)
      }
    }
  }
  return [...required].sort()
}

/**
 * Filter Vite's emitted bundle filenames down to the core app-shell assets to
 * precache on service-worker install, returning `./`-prefixed URLs in stable
 * sorted order. Any filename in `requiredFileNames` (such as static imports
 * reachable from the entry chunk) is always kept so offline boot cannot fail.
 */
export function selectPrecacheAssets(
  bundleFileNames: readonly string[],
  requiredFileNames: readonly string[] = [],
): string[] {
  const required = new Set(requiredFileNames)
  const assets = bundleFileNames
    .filter((name) => {
      if (!name.startsWith('assets/')) return false
      if (name.endsWith('.map')) return false
      if (required.has(name)) return true
      const base = name.slice('assets/'.length)
      return !DEFERRED_ASSET_PREFIXES.some((prefix) => base.startsWith(prefix))
    })
    .map((name) => `./${name}`)
    .sort()

  return [...PWA_STATIC_ASSETS, ...assets]
}

/**
 * Build the self-contained service worker source emitted to `dist/sw.js`.
 *
 * Strategy:
 * - `install`: precache the version-pinned app shell. Does NOT call
 *   `skipWaiting()` unconditionally, so an older open tab keeps its active
 *   worker and cached lazy chunks until it reloads or closes.
 * - `message`: when a freshly loaded page posts `ACTIVATE_IF_SOLE_CLIENT`,
 *   activates immediately only if `<= 1` window client is open (meaning no
 *   other older tab depends on the previous deployment's cache).
 * - `activate`: prune older `kathala-app-*` caches and `clients.claim()`.
 * - `fetch`: same-origin GET only, bypassing `sw.js` and `/library/` (library
 *   books are downloaded into IndexedDB on demand and must not bloat cache):
 *   - Navigations (`mode === 'navigate'`): network-first, falling back to this
 *     worker's version-pinned `./index.html` inside `CACHE_NAME` when offline.
 *     Never overwrites `CACHE_NAME`'s HTML with a newer deploy's document before
 *     the replacement worker finishes precaching its matching assets.
 *   - Hashed `assets/` and precached shell files: cache-first (`ignoreVary: true`
 *     so `<script type="module" crossorigin>` matches behind hosts sending
 *     `Vary: Origin`), caching lazy chunks under `assets/` into `CACHE_NAME` on
 *     first fetch so every visited feature works offline.
 */
export function buildServiceWorkerSource(cacheVersion: string, precacheUrls: readonly string[]): string {
  const cacheName = `${PWA_CACHE_PREFIX}${cacheVersion}`
  const serializedUrls = JSON.stringify(precacheUrls, null, 2)
  return `// Generated by Kathala Vite build — do not edit by hand.
const CACHE_PREFIX = ${JSON.stringify(PWA_CACHE_PREFIX)};
const CACHE_NAME = ${JSON.stringify(cacheName)};
const ACTIVATE_MESSAGE = ${JSON.stringify(PWA_ACTIVATE_MESSAGE)};
const PRECACHE_URLS = ${serializedUrls};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === ACTIVATE_MESSAGE) {
    event.waitUntil(
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((windowClients) => {
          if (windowClients.length <= 1) return self.skipWaiting();
        }),
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const scopePath = new URL(self.registration.scope).pathname;
  const relPath = url.pathname.startsWith(scopePath)
    ? url.pathname.slice(scopePath.length)
    : url.pathname.replace(/^\\//, '');

  if (relPath === 'sw.js' || relPath.startsWith('library/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.open(CACHE_NAME).then((cache) =>
          cache
            .match('./index.html', { ignoreVary: true })
            .then((hit) => hit || cache.match('./', { ignoreVary: true })),
        ),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreVary: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic' && relPath.startsWith('assets/')) {
          const copy = res.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    }),
  );
});
`
}
