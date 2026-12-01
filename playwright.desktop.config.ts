import { defineConfig } from '@playwright/test'

/**
 * The desktop app's own specs (`e2e/desktop/*.desktop.ts`): Electron, driven by
 * Playwright's `_electron`, where the browser suite cannot reach — what the
 * main process does with a window the page opens, for one (UX-P0-1).
 *
 * `npm run test:e2e:desktop`. Electron needs a display, so the script runs it
 * under `xvfb-run` where there is none. The app is run unpackaged, which loads
 * the dev address (`electron/main.cjs`, `isDev`), so the built bundle is served
 * there.
 */
export default defineConfig({
  testDir: './e2e/desktop',
  testMatch: '*.desktop.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: 'line',
  webServer: {
    command: 'VITE_E2E=1 npm run build && npx vite preview --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
