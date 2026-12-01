import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test'
import path from 'node:path'

/*
  UX-P0-1: the desktop app could not open a research PDF. The page opens one as
  a `blob:` address, and the main process handed every address to the system,
  which cannot open one: nothing appeared. A PDF now opens in a window of the
  app's own, and a web link still goes to the system browser.

  Run with `npm run test:e2e:desktop` (`playwright.desktop.config.ts`).
*/

const ROOT = path.resolve(import.meta.dirname, '../..')

/** A one-page PDF that says "Tide tables". */
function tidePdf(): string {
  const stream = 'BT /F1 24 Tf 40 100 Td (Tide tables) Tj ET'
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  return `${out}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
}

let app: ElectronApplication
let win: Page

test.beforeEach(async () => {
  app = await _electron.launch({ args: [ROOT], cwd: ROOT })
  // What the system is asked to open, kept rather than opened.
  await app.evaluate(({ shell }) => {
    const g = globalThis as { __external?: string[] }
    g.__external = []
    shell.openExternal = async (url: string) => { g.__external!.push(url) }
  })
  win = await app.firstWindow()
  await win.waitForFunction(() => !!(window as { __pwdb?: unknown }).__pwdb, null, { timeout: 60_000 })
  await win.evaluate(async (pdf) => {
    localStorage.setItem('kathala-tutorial', JSON.stringify({ step: 0, done: true }))
    const db = (window as unknown as { __pwdb: Record<string, { put: (r: unknown) => Promise<unknown> }> }).__pwdb
    const now = Date.now()
    await db.worlds.put({ id: 'harbour', name: 'Harbour', description: '', createdAt: now, updatedAt: now })
    await db.blobs.put({ id: 'tides-pdf', worldId: 'harbour', mimeType: 'application/pdf', data: new Blob([pdf], { type: 'application/pdf' }), createdAt: now })
    const item = { worldId: 'harbour', note: '', attachedTo: [], toWorld: true, createdAt: now, updatedAt: now }
    await db.researchItems.put({ ...item, id: 'tides', kind: 'file', title: 'Tide tables', blobId: 'tides-pdf', mimeType: 'application/pdf', size: pdf.length, fileName: 'tides.pdf', order: 0 })
    await db.researchItems.put({ ...item, id: 'almanac', kind: 'link', title: 'Almanac', url: 'https://example.org/almanac', order: 1 })
    location.hash = '#/worlds/harbour/research'
  }, tidePdf())
})

test.afterEach(async () => { await app?.close() })

const external = () => app.evaluate(() => (globalThis as { __external?: string[] }).__external ?? [])

test('a research PDF opens in a window of the app, and is not handed to the system', async () => {
  const opened = app.waitForEvent('window')
  await win.getByRole('button', { name: /Open .*Tide tables/ }).first().click()
  const pdf = await opened
  expect(pdf.url()).toMatch(/^blob:/)
  // A PDF, loaded: the document the viewer is showing is the file's, not an error page.
  await expect.poll(() => pdf.evaluate(() => document.contentType).catch(() => null), { timeout: 15_000 }).toBe('application/pdf')
  expect(app.windows()).toHaveLength(2)
  // It shows a file, and has no bridge to the main process: the app's own window has one, this one does not.
  expect(await win.evaluate(() => typeof (window as { electronAPI?: unknown }).electronAPI)).toBe('object')
  expect(await pdf.evaluate(() => typeof (window as { electronAPI?: unknown }).electronAPI)).toBe('undefined')
  expect(await external()).toEqual([])
})

test('a web link still opens in the system browser, and in no window of the app', async () => {
  await win.getByRole('button', { name: /Open .*Almanac/ }).first().click()
  await expect.poll(external).toEqual(['https://example.org/almanac'])
  expect(app.windows()).toHaveLength(1)
})
