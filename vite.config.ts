/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'
import { CONTENT_SECURITY_POLICY } from './src/lib/contentSecurityPolicy'
import { buildServiceWorkerSource, selectPrecacheAssets } from './src/lib/pwa'

/** The Content-Security-Policy, in the built page only: see `src/lib/contentSecurityPolicy.ts`. */
const contentSecurityPolicy = (): Plugin => ({
  name: 'kathala-csp',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY }, injectTo: 'head-prepend' }],
})

/**
 * Emits `dist/sw.js` with the exact content-hashed precache list for web builds
 * so an installed browser PWA boots and runs offline. Skipped for `--mode electron`,
 * where the app shell already lives on disk.
 */
const pwaServiceWorker = (): Plugin => ({
  name: 'kathala-pwa-sw',
  apply: 'build',
  generateBundle(_options, bundle) {
    // Any static import reachable from an entry chunk is required to boot
    // offline and must never be dropped by a deferred-chunk prefix.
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
      if (!next || next.type !== 'chunk') continue
      for (const imp of next.imports) {
        if (!required.has(imp)) {
          required.add(imp)
          queue.push(imp)
        }
      }
    }
    const precacheUrls = selectPrecacheAssets(Object.keys(bundle), [...required])
    const version = createHash('sha256').update(precacheUrls.join('\n')).digest('hex').slice(0, 12)
    this.emitFile({
      type: 'asset',
      fileName: 'sw.js',
      source: buildServiceWorkerSource(version, precacheUrls),
    })
  },
})

/*
  `--mode electron` is what the desktop build passes, and it is the only thing
  that changes: the Library's artwork is fetched from a CDN copy rather than
  from files inside the installer. See `src/lib/desktopAssets.ts` for why.

  Injected through `define` rather than an environment variable because the npm
  script has to work on Windows too — the release matrix builds the installer
  there, and `VAR=value command` is not a thing in cmd.exe.
*/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), contentSecurityPolicy(), ...(mode === 'electron' ? [] : [pwaServiceWorker()])],
  base: './',
  /*
    The end-to-end suite serves the Library from its own preview server, with
    the real books staged into `dist/library` by `scripts/stage-e2e-library.mjs`.
    Without this it would try to reach the library site, which the suite has no
    route to — sixteen specs need real catalogue data and would all fail on a
    network error rather than on anything about the app.

    A relative base, so the same build works on whatever port preview picks.
  */
  define: {
    ...(process.env.VITE_E2E
      ? { 'import.meta.env.VITE_LIBRARY_BASE_URL': JSON.stringify('./') }
      : {}),
    /*
      The desktop build carries the catalogue and the worlds, so it can open the
      Library with no connection. It still asks the site first — a packaged app
      should see books published after it was built — and falls back to what it
      shipped with. `--mode electron` rather than an environment variable
      because the release matrix builds the Windows installer.
    */
    ...(mode === 'electron'
      ? { 'import.meta.env.VITE_LIBRARY_BUNDLED': JSON.stringify('1') }
      : {}),
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    exclude: ['node_modules', 'e2e'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/lib/**', 'src/store/**', 'src/db/hooks/**'],
      exclude: ['src/db/hooks/useBlobs.ts', 'src/db/hooks/useMapLayers.ts'],
    },
  },
}))
