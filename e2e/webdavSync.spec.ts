import { test, expect, type Page } from '@playwright/test'
import { createServer, type Server } from 'node:https'
import type { AddressInfo } from 'node:net'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resetDB } from './helpers/reset'
import { FakeWebdav } from '../src/test/fakeWebdav'

/*
  A WebDAV server of the reader's own (#809), in Chromium: a desktop and a
  390px phone, each its own browser with its own database, both talking to
  one server held in memory (`src/test/fakeWebdav.ts`). The server is set up
  from the panel's form and from Open from a WebDAV server on the phone, as a
  reader would.

  The server is a real HTTPS server on another port, not Playwright's
  routing: a response Playwright fulfils is not held to CORS (measured — a
  server sending no CORS headers at all was let in), and CORS is the whole
  question for WebDAV in a browser. On a port of its own the page is another
  origin, and Chromium checks every preflight against the headers below,
  which are the ones the guide tells a server's owner to send. HTTPS, because
  the built app's Content-Security-Policy connects to `https:` only (measured
  too: an `http://` server was refused before a byte was sent). Its
  certificate is made for the run, and the browsers told to accept it.
*/

test.use({ ignoreHTTPSErrors: true })

/** A self-signed certificate for 127.0.0.1, made once per run. */
function certificate(): { key: Buffer; cert: Buffer } {
  const dir = join(tmpdir(), 'kathala-webdav-e2e')
  const key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem')
  if (!existsSync(cert)) {
    const made = mkdtempSync(join(tmpdir(), 'kathala-webdav-'))
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=127.0.0.1',
      '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', join(made, 'key.pem'), '-out', join(made, 'cert.pem')], { stdio: 'ignore' })
    execFileSync('mv', ['-T', made, dir], { stdio: 'ignore' })
  }
  return { key: readFileSync(key), cert: readFileSync(cert) }
}

type Db = Record<string, {
  get: (id: string) => Promise<Record<string, unknown> | undefined>
  put: (v: unknown) => Promise<unknown>
  update: (id: string, v: unknown) => Promise<unknown>
}>

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, depth, content-type, if-match, if-none-match',
  'Access-Control-Allow-Methods': 'GET, PUT, PROPFIND, MKCOL, OPTIONS',
  'Access-Control-Expose-Headers': 'ETag',
}

/**
 * A WebDAV server on a port of its own, answering from a `FakeWebdav`; without
 * CORS, as most hosted services answer a page. Closed after each test.
 */
async function serve({ cors = true } = {}): Promise<FakeWebdav> {
  const held: { dav?: FakeWebdav } = {}
  const server: Server = createServer(certificate(), (req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      if (req.method === 'OPTIONS') {
        res.writeHead(cors ? 204 : 401, cors ? CORS : {})
        res.end()
        return
      }
      const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)]))
      const body = chunks.length ? new Uint8Array(Buffer.concat(chunks)) : null
      const dav = held.dav!
      const out = dav.handle({ url: `${dav.root.slice(0, dav.root.indexOf('/remote.php'))}${req.url}`, method: req.method ?? 'GET', headers, body })
      res.writeHead(out.status, { ...out.headers, ...(cors ? CORS : {}) })
      res.end(Buffer.from(out.body))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const dav = new FakeWebdav(`https://127.0.0.1:${(server.address() as AddressInfo).port}/remote.php/dav/files/ana/Kathala/`)
  held.dav = dav
  stops.push(() => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()) }))
  return dav
}

const stops: Array<() => Promise<void>> = []
test.afterEach(async () => { await Promise.all(stops.splice(0).map((stop) => stop())) })

const where = (dav: FakeWebdav) => new URL(dav.root).host + '/remote.php/dav/files/ana/Kathala'

const ana = (page: Page) => page.evaluate(async () => ((window as { __pwdb?: never }).__pwdb as unknown as Db).characters.get('ana'))
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
/** An edit to Ana made on this device, journalled as the app's own edits are, so the device knows it has work of its own. */
const edit = (page: Page, worldId: string, change: Record<string, unknown>) => page.evaluate(async ({ w, change }) => {
  const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
  await db.characters.update('ana', { ...change, updatedAt: Date.now() })
  await db.operations.put({ id: `op-${Date.now()}-${Math.random()}`, worldId: w, seq: Date.now(), entityType: 'character', entityId: 'ana', op: 'update', at: Date.now() })
}, { w: worldId, change })

/** A world with Ana and an uploaded picture, open at its settings. */
async function world(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Thaw')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await page.evaluate(async (w) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    const now = Date.now()
    await db.characters.put({ id: 'ana', worldId: w, name: 'Ana', description: 'a ferrywoman', aliases: [], color: null, birthDate: null, portraitImageId: null, tags: [], isAlive: true, createdAt: now, updatedAt: now })
    await db.blobs.put({ id: 'the-map', worldId: w, mimeType: 'image/png', data: new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'image/png' }), createdAt: now })
  }, worldId)
  await page.goto(`/#/worlds/${worldId}/settings/backup`, { waitUntil: 'load' })
  return worldId
}

/**
 * Wait for the server's copy to say `value` for Ana's `field`. A device's
 * *Up to date* may still be showing from before an edit, so it is no sign a
 * save has landed; the file is.
 */
const onServer = (dav: FakeWebdav, field: string, value: string, timeout = 15_000) =>
  expect.poll(() => { const t = dav.text('Thaw.pwk'); return t && JSON.parse(t).characters.find((c: { id: string }) => c.id === 'ana')?.[field] }, { timeout }).toBe(value)

/** Fill the server's form, wherever it is shown. */
async function fillServer(scope: ReturnType<Page['locator']>, dav: FakeWebdav, password = dav.password) {
  await scope.getByLabel('Folder address').fill(dav.root)
  await scope.getByLabel('Username').fill(dav.username)
  await scope.getByLabel('App password').fill(password)
}

const pagesNav = (page: Page) => page.getByRole('navigation', { name: 'Settings pages' })
const toApp = (page: Page) => pagesNav(page).getByRole('link', { name: 'App settings' }).click()
const toBackup = (page: Page) => pagesNav(page).getByRole('link', { name: 'Backup & sharing' }).click()
/** The server in App settings' Accounts on this device, where it is set up, changed and forgotten (settings-plan.md, D-7). */
const accountServer = (page: Page) => page.locator('#settings-accounts').getByRole('group', { name: 'WebDAV server' })

/** Set the server up in App settings, and come back to the book's Backup & sharing. */
async function setUp(page: Page, dav: FakeWebdav) {
  await toApp(page)
  const server = accountServer(page)
  await server.getByRole('button', { name: 'Set up a server…' }).click()
  await fillServer(server, dav)
  await server.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(server).toContainText(`WebDAV: ${dav.username} at ${where(dav)}`)
  await toBackup(page)
}

test.describe('A WebDAV server of your own (#809)', () => {
  test.describe.configure({ timeout: 180_000 })

  test('a desktop keeps a world on the server; a phone opens it, takes the desktop’s edits, and merges or asks where both wrote', async ({ page, browser }, testInfo) => {
    const dav = await serve()
    const worldId = await world(page)
    const sync = page.locator('#settings-cloud-sync')
    const server = sync.getByRole('group', { name: 'WebDAV server' })

    // Not set up: the book names the server among the places to connect in App settings, and offers none here.
    await expect(sync.getByText(/^To keep this book in/)).toContainText('your own server (WebDAV)')
    await expect(server).toHaveCount(0)

    // Set up in App settings: tested first, then kept; then the world kept there, from the book.
    await toApp(page)
    const account = accountServer(page)
    await account.getByRole('button', { name: 'Set up a server…' }).click()
    await fillServer(account, dav)
    await account.getByRole('button', { name: 'Test connection' }).click()
    await expect(account.getByRole('status')).toHaveText('The server lets Kathala in, takes a write, and keeps to a file’s version. It can keep a world.')
    expect(dav.files.has('Thaw.pwk')).toBe(false)
    await account.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(account).toContainText(`WebDAV: ana at ${where(dav)}`)
    await toBackup(page)
    await server.getByRole('button', { name: 'Keep on this server' }).click()
    await expect(sync.getByText(`WebDAV · ${where(dav)}`)).toBeVisible()
    await expect(sync.getByText('Not saved yet', { exact: true })).toBeVisible()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
    const file = JSON.parse(dav.text('Thaw.pwk')!)
    const picture = file.blobs.find((b: { id: string }) => b.id === 'the-map')
    expect(picture.dataBase64).toBeUndefined()
    expect(dav.files.get(`blobs/${picture.sha256}`)?.data).toEqual(new Uint8Array([1, 2, 3, 4, 5]))

    // The phone: no folder picker, no world. It sets the server up from the world list and opens the world.
    const phoneContext = await browser.newContext({ baseURL: String(testInfo.project.use.baseURL), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true })
    const phone = await phoneContext.newPage()
    await phone.addInitScript(() => { delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker })
    await resetDB(phone)
    await phone.getByRole('button', { name: 'Open from a WebDAV server' }).click()
    const dialog = phone.getByRole('dialog', { name: 'Open from a WebDAV server' })
    await dialog.getByRole('button', { name: 'Set up a server…' }).click()
    await fillServer(dialog, dav)
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    await dialog.getByRole('list', { name: 'Worlds on the server' }).getByRole('button', { name: /Thaw/ }).click()
    await expect(dialog).toHaveCount(0)
    await expect(phone).toHaveURL(new RegExp(`#/worlds/${worldId}`))
    expect((await ana(phone))?.description).toBe('a ferrywoman')
    const phonePicture = await phone.evaluate(async () => {
      const b = await ((window as { __pwdb?: never }).__pwdb as unknown as Db).blobs.get('the-map')
      return b?.data ? [...new Uint8Array(await (b.data as Blob).arrayBuffer())] : null
    })
    expect(phonePicture).toEqual([1, 2, 3, 4, 5])
    await phone.goto(`/#/worlds/${worldId}/settings/backup`, { waitUntil: 'load' })
    const phoneSync = phone.locator('#settings-cloud-sync')
    await expect(phoneSync.getByText('Up to date', { exact: true })).toBeVisible()

    // Pushed from the desktop, taken on the phone when it comes back to the app.
    await edit(page, worldId, { description: 'a smuggler' })
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await onServer(dav, 'description', 'a smuggler')
    await comeBack(phone)
    await expect.poll(async () => (await ana(phone))?.description).toBe('a smuggler')

    // Both write, to different fields: nothing is merged on its own — the phone's work goes beside the file —
    // and Load merges the two with no question to ask.
    await edit(page, worldId, { description: 'a smuggler, retired' })
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await onServer(dav, 'description', 'a smuggler, retired')
    await edit(phone, worldId, { name: 'Ana Ferreira' })
    await comeBack(phone)
    await expect(phoneSync.getByText('Saved to a conflict copy')).toBeVisible({ timeout: 30_000 })
    // The label can show before the copy's upload has landed: wait for the copy, not the words.
    await expect.poll(() => [...dav.files.keys()].some((k) => k.includes('conflict copy'))).toBe(true)
    await phoneSync.getByRole('button', { name: 'Load', exact: true }).click()
    const preview = phone.getByRole('dialog', { name: 'Load from folder' })
    await expect(preview).toBeVisible()
    await expect(preview.getByText('Changed in both copies')).toHaveCount(0)
    await preview.getByRole('button', { name: 'Smart merge' }).click()
    await expect(preview).toHaveCount(0)
    await expect.poll(async () => { const a = await ana(phone); return [a?.name, a?.description] }).toEqual(['Ana Ferreira', 'a smuggler, retired'])

    // The merge reaches the server, and the desktop takes it.
    await onServer(dav, 'name', 'Ana Ferreira', 60_000)
    await comeBack(page)
    await expect.poll(async () => (await ana(page))?.name).toBe('Ana Ferreira')

    // Both write the same field: Load asks which, showing both.
    await edit(page, worldId, { description: 'a ferrywoman again' })
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await onServer(dav, 'description', 'a ferrywoman again')
    await edit(phone, worldId, { description: 'a lighthouse keeper' })
    await comeBack(phone)
    await expect(phoneSync.getByText('Saved to a conflict copy')).toBeVisible({ timeout: 30_000 })
    await phoneSync.getByRole('button', { name: 'Load', exact: true }).click()
    await expect(preview.getByText('Changed in both copies')).toBeVisible()
    await expect(preview).toContainText('a lighthouse keeper')
    await expect(preview).toContainText('a ferrywoman again')
    await preview.getByRole('group', { name: 'Where both differ' }).getByRole('button', { name: 'Use theirs' }).click()
    await preview.getByRole('button', { name: 'Smart merge' }).click()
    await expect.poll(async () => (await ana(phone))?.description).toBe('a ferrywoman again')
    await phoneContext.close()
  })

  test('a server that does not let the page in is said plainly, and nothing is kept', async ({ page }) => {
    const dav = await serve({ cors: false })
    await world(page)
    await toApp(page)
    const server = accountServer(page)
    await server.getByRole('button', { name: 'Set up a server…' }).click()
    await fillServer(server, dav)
    await server.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(server.getByRole('status')).toContainText('does not allow Kathala’s address (CORS)')
    await expect(server.getByRole('button', { name: 'Change server…' })).toHaveCount(0)
    await toBackup(page)
    await expect(page.locator('#settings-cloud-sync').getByRole('button', { name: 'Keep on this server' })).toHaveCount(0)
    expect(await page.evaluate(() => new Promise((resolve) => {
      const req = indexedDB.open('pw-folder-sync')
      req.onsuccess = () => { const get = req.result.transaction('accounts').objectStore('accounts').get('webdav'); get.onsuccess = () => resolve(get.result ?? null) }
    }))).toBeNull()
  })

  /*
    A password changed or revoked on the server: the world reads as paused, on
    the chip and in the panel, and entering it again carries on — the same
    world, before and after.
  */
  test('a password the server stops taking pauses backup and says so; entering it again carries on', async ({ page }) => {
    const dav = await serve()
    await world(page)
    const sync = page.locator('#settings-cloud-sync')
    const server = sync.getByRole('group', { name: 'WebDAV server' })
    await setUp(page, dav)
    await server.getByRole('button', { name: 'Keep on this server' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
    const chip = page.getByRole('button', { name: /^Backup: / })
    await expect(chip).toHaveAccessibleName('Backup: Backed up just now')

    dav.password = 'app-password-2'
    await comeBack(page)
    await expect(chip).toHaveAccessibleName('Backup: Backup paused')
    await expect(chip).toHaveAttribute('title', /cannot sign in to this world’s server/)
    await expect(sync.getByText('Kathala cannot sign in to this world’s server, so nothing is saved there. Enter the password again to carry on.')).toBeVisible()

    await sync.getByRole('button', { name: 'Enter the password again' }).click()
    await expect(server.getByLabel('Folder address')).toHaveValue(dav.root)
    await expect(server.getByLabel('Username')).toHaveValue(dav.username)
    await server.getByLabel('App password').fill('app-password-2')
    await server.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
    await expect(chip).toHaveAccessibleName('Backup: Backed up just now')
  })

  /*
    Two servers, one set up at a time: a world kept on the first reads as kept
    on another server once the second is set up — not as a wrong password —
    and connecting to its own server carries it on (#816 review).
  */
  test('a world kept on one server, with another set up here, says so, and connecting to its own carries on', async ({ page }) => {
    const first = await serve()
    const second = await serve()
    await world(page)
    const sync = page.locator('#settings-cloud-sync')
    const server = sync.getByRole('group', { name: 'WebDAV server' })
    await setUp(page, first)
    await server.getByRole('button', { name: 'Keep on this server' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()

    // Forgotten in App settings, which says first that it pauses this book.
    await toApp(page)
    await expect(accountServer(page)).toContainText('1 book on this device kept here.')
    await accountServer(page).getByRole('button', { name: 'Forget server…' }).click()
    await expect(accountServer(page)).toContainText('Forgetting the server pauses the backup of the 1 book kept on it from this device.')
    await accountServer(page).getByRole('button', { name: 'Forget server', exact: true }).click()
    await toBackup(page)
    // Another server set up here: the world kept on the first pauses, and says why.
    await expect(sync.getByText('Kathala cannot sign in to this world’s server, so nothing is saved there. Enter the password again to carry on.')).toBeVisible()
    await sync.getByRole('button', { name: 'Enter the password again' }).click()
    await server.getByLabel('Folder address').fill(second.root)
    await server.getByLabel('Username').fill(second.username)
    await server.getByLabel('App password').fill(second.password)
    await server.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(sync.getByText('This world is kept on another server than the one set up here, so nothing is saved there. Connect to its server to carry on.')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Backup: / })).toHaveAttribute('title', /kept on another server/)
    await expect(sync.getByRole('button', { name: 'Enter the password again' })).toHaveCount(0)

    // Its own server again: the form says what switching does, and the world carries on.
    await sync.getByRole('button', { name: 'Connect to this world’s server' }).click()
    await expect(server.getByLabel('Folder address')).toHaveValue(first.root)
    await expect(server.getByText(/Kathala keeps one server set up at a time/)).toBeVisible()
    await server.getByLabel('Username').fill(first.username)
    await server.getByLabel('App password').fill(first.password)
    await server.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
  })

  /*
    A folder the server shares read-only answers every look and refuses every
    save with a 403. That is not a wrong password, and the panel does not offer
    one; it says to check the folder's sharing (#816 review).
  */
  test('a folder the server will not let this user write to pauses backup, and is not called a wrong password', async ({ page }) => {
    const dav = await serve()
    const worldId = await world(page)
    const sync = page.locator('#settings-cloud-sync')
    const server = sync.getByRole('group', { name: 'WebDAV server' })
    await setUp(page, dav)
    await server.getByRole('button', { name: 'Keep on this server' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()

    dav.forbids = 'writes'
    await edit(page, worldId, { description: 'a smuggler' })
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByRole('status')).toContainText('does not let this user write to that folder (403)')
    await expect(sync.getByText('The server takes the password but does not let this user write to this world’s folder, so nothing is saved there. Check the folder’s sharing on the server.')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Backup: / })).toHaveAccessibleName('Backup: Backup paused')
    await expect(sync.getByRole('button', { name: 'Enter the password again' })).toHaveCount(0)

    // Shared for writing again: a save goes through, and the pause is gone.
    dav.forbids = 'nothing'
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
  })

  /*
    On a device with no world there is no Cloud Sync panel, so the server is
    changed, given its password again, or forgotten from Open from a WebDAV
    server itself (#816 review).
  */
  test('Open from a WebDAV server asks for a refused password again, and changes or forgets the server', async ({ page }) => {
    const dav = await serve()
    dav.put('Thaw.pwk', '{}')
    await resetDB(page)
    await page.getByRole('button', { name: 'Open from a WebDAV server' }).click()
    const dialog = page.getByRole('dialog', { name: 'Open from a WebDAV server' })
    await dialog.getByRole('button', { name: 'Set up a server…' }).click()
    await fillServer(dialog, dav)
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(dialog.getByRole('list', { name: 'Worlds on the server' })).toContainText('Thaw')

    // The password revoked on the server: the form, with the rest filled in, the cursor at the password.
    dav.password = 'app-password-2'
    await dialog.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Open from a WebDAV server' }).click()
    await expect(dialog.getByRole('alert')).toContainText('refused the username and password')
    await expect(dialog.getByLabel('Folder address')).toHaveValue(dav.root)
    await expect(dialog.getByLabel('Username')).toHaveValue(dav.username)
    await expect(dialog.getByLabel('App password')).toBeFocused()
    await dialog.getByLabel('App password').fill('app-password-2')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(dialog.getByRole('list', { name: 'Worlds on the server' })).toContainText('Thaw')

    // Changed, and forgotten.
    await dialog.getByRole('button', { name: 'Change server…' }).click()
    await expect(dialog.getByLabel('Folder address')).toHaveValue(dav.root)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await dialog.getByRole('button', { name: 'Forget server' }).click()
    await expect(dialog.getByRole('button', { name: 'Set up a server…' })).toBeVisible()
    await expect(dialog.getByRole('list', { name: 'Worlds on the server' })).toHaveCount(0)
  })
})
