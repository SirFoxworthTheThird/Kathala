import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { FakeDropbox } from '../src/test/fakeDropbox'

/*
  Dropbox (#810), in Chromium, with Dropbox's endpoints intercepted and
  answered by the same Dropbox held in memory as the unit tests. Sign-in is
  the real redirect: the page goes to Dropbox's authorize address, which sends
  it back with a code, and the app exchanges it.

  The build has no app key; an e2e build reads one from localStorage, so only
  this spec sees Dropbox at all.
*/

type Db = Record<string, {
  get: (id: string) => Promise<Record<string, unknown> | undefined>
  put: (v: unknown) => Promise<unknown>
  update: (id: string, v: unknown) => Promise<unknown>
  delete: (id: string) => Promise<unknown>
}>

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, dropbox-api-arg',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'Dropbox-API-Result',
}

/** The fake, and whether the reader at Dropbox's authorize page allows access next time (true) or declines. */
type Dropbox = FakeDropbox & { allows: boolean }

async function withDropbox(page: Page): Promise<Dropbox> {
  const dropbox = Object.assign(new FakeDropbox(), { allows: true })
  await page.addInitScript(() => localStorage.setItem('kathala-e2e-dropbox-client-id', 'test-app-key'))
  await page.route('https://www.dropbox.com/oauth2/authorize**', async (route) => {
    const asked = new URL(route.request().url())
    // The code is issued for the challenge and address asked with, and exchanged only with them (#815 review).
    const back = dropbox.allows
      ? dropbox.authorize(asked)
      : `${asked.searchParams.get('redirect_uri')}?error=access_denied&error_description=${encodeURIComponent('The user chose not to give your app access to their Dropbox account.')}&state=${asked.searchParams.get('state')}`
    await route.fulfill({ status: 302, headers: { location: back } })
  })
  for (const host of ['https://api.dropboxapi.com/**', 'https://content.dropboxapi.com/**']) {
    await page.route(host, async (route) => {
      const req = route.request()
      if (req.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: CORS }); return }
      const headers = Object.fromEntries(Object.entries(await req.allHeaders()).map(([k, v]) => [k.toLowerCase(), v]))
      const buffer = req.postDataBuffer()
      const res = dropbox.handle({ url: req.url(), method: req.method(), headers, body: buffer ? new Uint8Array(buffer) : null })
      await route.fulfill({ status: res.status, headers: { ...res.headers, ...CORS }, body: Buffer.from(res.body) })
    })
  }
  return dropbox
}

/** A browser with no folder picker, as every phone's is: Dropbox is the only place offered. */
const noPicker = (page: Page) => page.addInitScript(() => { delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker })

const ana = (page: Page) => page.evaluate(async () => ((window as { __pwdb?: never }).__pwdb as unknown as Db).characters.get('ana'))
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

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

const pagesNav = (page: Page) => page.getByRole('navigation', { name: 'Settings pages' })
/** Dropbox in App settings' Accounts on this device, where it is connected and signed out of (settings-plan.md, D-7). */
const account = (page: Page) => page.locator('#settings-accounts').getByRole('group', { name: 'Dropbox' })
const toApp = (page: Page) => pagesNav(page).getByRole('link', { name: 'App settings' }).click()
const toBackup = (page: Page) => pagesNav(page).getByRole('link', { name: 'Backup & sharing' }).click()

/** Connect Dropbox in App settings: away to Dropbox, and back where the reader set out from. */
async function connect(page: Page) {
  await toApp(page)
  await account(page).getByRole('button', { name: 'Connect Dropbox' }).click()
  await expect(page).toHaveURL(/#\/worlds\/.*\/settings\/app$/)
  await expect(account(page)).toContainText('Dropbox: connected as Test Writer')
}

/** From the book's Backup & sharing: connect Dropbox where it points, and keep the world in it, saved once. */
async function keptInDropbox(page: Page) {
  const sync = page.locator('#settings-cloud-sync')
  // Not connected: the book says where to connect it, rather than connecting here.
  const pointer = sync.getByText(/^To keep this book in/)
  await expect(pointer).toContainText('your Dropbox')
  await expect(sync.getByRole('button', { name: 'Connect Dropbox' })).toHaveCount(0)
  await sync.getByRole('link', { name: 'App settings' }).click()
  await account(page).getByRole('button', { name: 'Connect Dropbox' }).click()
  await expect(page).toHaveURL(/#\/worlds\/.*\/settings\/app$/)
  await expect(account(page)).toContainText('Dropbox: connected as Test Writer')
  await toBackup(page)
  // Connected: offered for keeping, and no longer named as a place to connect.
  await expect(pointer).not.toContainText('Dropbox')
  const group = sync.getByRole('group', { name: 'Dropbox' })
  await group.getByRole('button', { name: 'Keep in Dropbox' }).click()
  await expect(sync.getByText('Dropbox · Apps/Kathala')).toBeVisible()
  await expect(sync.getByText('Not saved yet')).toBeVisible()
  await sync.getByRole('button', { name: 'Save', exact: true }).click()
  // Exact: with no folder picker, the panel's blurb says "up to date on every device" from the start.
  await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
}

test.describe('Dropbox (#810)', () => {
  test.describe.configure({ timeout: 120_000 })

  test('connecting Dropbox and keeping a world there saves the world, and its picture under blobs/', async ({ page }) => {
    const dropbox = await withDropbox(page)
    await world(page)
    await keptInDropbox(page)
    const file = JSON.parse(dropbox.text('/Thaw.pwk')!)
    expect(file.characters.find((c: { id: string }) => c.id === 'ana').description).toBe('a ferrywoman')
    const picture = file.blobs.find((b: { id: string }) => b.id === 'the-map')
    expect(picture.dataBase64).toBeUndefined()
    expect(dropbox.files.get(`/blobs/${picture.sha256}`)?.data).toEqual(new Uint8Array([1, 2, 3, 4, 5]))
    // The code was exchanged with a verifier, as PKCE asks.
    expect(dropbox.codes.get('the-code')).toMatch(/^[A-Za-z0-9_-]{43,}$/)
  })

  test('another device’s newer copy is taken on coming back; with edits on both, this device’s work goes beside it', async ({ page }) => {
    const dropbox = await withDropbox(page)
    const worldId = await world(page)
    await keptInDropbox(page)
    const sync = page.locator('#settings-cloud-sync')

    // Another device saves to Dropbox.
    const theirs = (description: string) => {
      const file = JSON.parse(dropbox.text('/Thaw.pwk')!)
      Object.assign(file.characters.find((c: { id: string }) => c.id === 'ana'), { description, updatedAt: Date.now() + 60_000 })
      dropbox.put('/Thaw.pwk', JSON.stringify(file))
    }
    theirs('a smuggler')
    await comeBack(page)
    await expect.poll(async () => (await ana(page))?.description).toBe('a smuggler')
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()

    // Both write: nothing is merged on its own, and this device's work is kept in Dropbox beside the other.
    await page.evaluate(async (w) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
      await db.characters.update('ana', { name: 'Ana Ferreira', updatedAt: Date.now() })
      await db.operations.put({ id: `op-${Date.now()}`, worldId: w, seq: 900_000, entityType: 'character', entityId: 'ana', op: 'update', at: Date.now() })
    }, worldId)
    theirs('a smuggler, retired')
    await comeBack(page)
    await expect(sync.getByText('Saved to a conflict copy')).toBeVisible({ timeout: 30_000 })
    // The label can show before the copy's upload has landed: wait for the copy, not the words.
    await expect.poll(() => [...dropbox.files.values()].some((f) => f.name.includes('conflict copy'))).toBe(true)
    const copy = [...dropbox.files.values()].find((f) => f.name.includes('conflict copy'))
    expect(JSON.parse(new TextDecoder().decode(copy!.data)).characters.find((c: { id: string }) => c.id === 'ana').name).toBe('Ana Ferreira')
    expect(JSON.parse(dropbox.text('/Thaw.pwk')!).characters.find((c: { id: string }) => c.id === 'ana').description).toBe('a smuggler, retired')
  })

  /*
    Revoked in Dropbox, the account stayed here, read as connected: the chip
    went away, the panel said nothing and offered nothing, and auto-save failed
    without a word (#815 review). Before and after, on the same world.
  */
  test('a connection revoked in Dropbox pauses backup and says so; connecting again carries on', async ({ page }) => {
    const dropbox = await withDropbox(page)
    await world(page)
    await keptInDropbox(page)
    const sync = page.locator('#settings-cloud-sync')
    const chip = page.getByRole('button', { name: /^Backup: / })
    await expect(chip).toHaveAccessibleName('Backup: Backed up just now')
    await expect(sync.getByText('Backup paused')).toHaveCount(0)

    // Revoked from Dropbox's own settings: no token Kathala holds works now.
    dropbox.refreshToken = 'refresh-revoked-elsewhere'
    dropbox.expireToken()
    await comeBack(page)
    await expect(chip).toHaveAccessibleName('Backup: Backup paused')
    await expect(chip).toHaveAttribute('title', /no longer connected to Dropbox/)
    await expect(sync.getByText('Backup paused')).toBeVisible()
    await expect(sync.getByText('Kathala is no longer connected to Dropbox, so nothing is saved there. Connect Dropbox to carry on.')).toBeVisible()

    await sync.getByRole('button', { name: 'Connect Dropbox' }).click()
    await expect(page).toHaveURL(/#\/worlds\/.*\/settings\/backup$/)
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
    await expect(chip).toHaveAccessibleName('Backup: Backed up just now')
  })

  /*
    Where Dropbox renews the token and still refuses it, the account stays
    here — it renewed — and the standing reads the refusal itself as paused.
    Read as "could not tell", the chip went away and the panel said nothing,
    as with a revoked connection (#815 review).
  */
  test('a connection Dropbox renews and still refuses pauses backup and says so', async ({ page }) => {
    const dropbox = await withDropbox(page)
    await world(page)
    await keptInDropbox(page)
    const sync = page.locator('#settings-cloud-sync')
    const chip = page.getByRole('button', { name: /^Backup: / })
    await expect(chip).toHaveAccessibleName('Backup: Backed up just now')
    dropbox.refusesFiles = true
    await comeBack(page)
    await expect(chip).toHaveAccessibleName('Backup: Backup paused')
    await expect(sync.getByText('Kathala is no longer connected to Dropbox, so nothing is saved there. Connect Dropbox to carry on.')).toBeVisible()
    expect(dropbox.calls).toContain('oauth2/token refresh_token')
    // And it settles: renewing a token is no change of account, so it does not set every reader looking again.
    const settled = dropbox.calls.length
    await page.waitForTimeout(3000)
    expect(dropbox.calls.slice(settled).filter((c) => c.startsWith('oauth2/token'))).toEqual([])
  })

  test('Dropbox is signed out of in App settings: at once where it keeps nothing, and where it keeps a book, after saying what that pauses', async ({ page }) => {
    const dropbox = await withDropbox(page)
    await world(page)
    await connect(page)
    const status = page.locator('#settings-accounts').getByRole('status')

    // Keeping nothing: signed out at once, and said (#815 review).
    await expect(account(page)).toContainText('0 books on this device kept here.')
    await expect(status).toHaveCount(0)
    await account(page).getByRole('button', { name: 'Sign out of Dropbox', exact: true }).click()
    await expect(status).toHaveText('Signed out of Dropbox on this device. Your files in Dropbox are where they were.')
    await expect(account(page).getByRole('button', { name: 'Connect Dropbox' })).toBeVisible()
    expect(dropbox.calls).toContain('auth/token/revoke')

    // Keeping this book: it says first what signing out pauses.
    await toBackup(page)
    await keptInDropbox(page)
    await toApp(page)
    await expect(account(page)).toContainText('1 book on this device kept here.')
    await account(page).getByRole('button', { name: 'Sign out of Dropbox…' }).click()
    await expect(account(page)).toContainText('Signing out pauses the backup of the 1 book kept in Dropbox on this device.')
    await account(page).getByRole('button', { name: 'Sign out of Dropbox', exact: true }).click()

    // The book reads paused, keeps its one repair in place, and has no sign-out of its own.
    await toBackup(page)
    const sync = page.locator('#settings-cloud-sync')
    await expect(sync.getByText('Backup paused')).toBeVisible()
    await expect(sync.getByRole('button', { name: 'Connect Dropbox' })).toBeVisible()
    await expect(sync.getByRole('button', { name: /^Sign out of/ })).toHaveCount(0)
  })

  test('a sign-in declined at Dropbox comes back to App settings and says so', async ({ page }) => {
    const dropbox = await withDropbox(page)
    await world(page)
    await toApp(page)
    dropbox.allows = false
    await account(page).getByRole('button', { name: 'Connect Dropbox' }).click()
    await expect(page).toHaveURL(/#\/worlds\/.*\/settings\/app$/)
    await expect(page.locator('#settings-accounts').getByRole('status')).toHaveText('Dropbox did not connect: The user chose not to give your app access to their Dropbox account.')
    await expect(account(page).getByRole('button', { name: 'Connect Dropbox' })).toBeVisible()
    // Nothing was kept, and the address carries no code.
    expect(page.url()).not.toContain('code=')
    expect(page.url()).not.toContain('error=')
    dropbox.allows = true
    await account(page).getByRole('button', { name: 'Connect Dropbox' }).click()
    await expect(account(page)).toContainText('Dropbox: connected as Test Writer')
  })

  /*
    On a phone, a Dropbox that already holds another world under this name was
    offered nothing: the offer to save beside it was drawn only where there was
    a folder picker, so Keep in Dropbox did nothing visible (#815 review).
  */
  test('on a phone, Keep in Dropbox where another world has the name offers to save beside it', async ({ page }) => {
    const dropbox = await withDropbox(page)
    await noPicker(page)
    await world(page)
    dropbox.put('/Thaw.pwk', JSON.stringify({ version: 25, exportedAt: Date.now(), world: { id: 'another-world', name: 'Another Thaw' } }))
    const sync = page.locator('#settings-cloud-sync')
    await expect(sync.getByRole('button', { name: 'Choose sync folder…' })).toHaveCount(0)
    await connect(page)
    await toBackup(page)
    await sync.getByRole('group', { name: 'Dropbox' }).getByRole('button', { name: 'Keep in Dropbox' }).click()
    const offer = sync.getByRole('group', { name: 'The folder holds another file of this name' })
    await expect(offer).toContainText('“Dropbox” already holds “Thaw.pwk”, and it is another world, “Another Thaw”')
    await offer.getByRole('button', { name: /^Save beside it as/ }).click()
    await expect(sync.getByText('Dropbox · Apps/Kathala')).toBeVisible()
    expect(JSON.parse(dropbox.text('/Thaw.pwk')!).world.id).toBe('another-world')
  })

  test('Open from Dropbox brings a world onto a device that has none, with its picture, and keeps it there', async ({ page }) => {
    const dropbox = await withDropbox(page)
    await world(page)
    await keptInDropbox(page)

    // This device loses the world; the Dropbox account stays connected.
    await resetDB(page)
    await page.goto('/', { waitUntil: 'load' })
    const callsBefore = dropbox.calls.length
    await page.getByRole('button', { name: 'Open from Dropbox' }).click()
    const dialog = page.getByRole('dialog', { name: 'Open from Dropbox' })
    await dialog.getByRole('list', { name: 'Worlds in Dropbox' }).getByRole('button', { name: /Thaw/ }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/worlds\//)
    expect((await ana(page))?.description).toBe('a ferrywoman')
    const picture = await page.evaluate(async () => {
      const b = await ((window as { __pwdb?: never }).__pwdb as unknown as Db).blobs.get('the-map')
      return b?.data ? [...new Uint8Array(await (b.data as Blob).arrayBuffer())] : null
    })
    expect(picture).toEqual([1, 2, 3, 4, 5])

    const worldId = page.url().split('/worlds/')[1].split('/')[0]
    await page.goto(`/#/worlds/${worldId}/settings/backup`, { waitUntil: 'load' })
    const sync = page.locator('#settings-cloud-sync')
    await expect(sync.getByText('Dropbox · Apps/Kathala')).toBeVisible()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
    // Up to date because it holds what it read, recorded as a load is — not because it sent the world back.
    expect(dropbox.calls.slice(callsBefore).filter((c) => c.startsWith('files/upload'))).toEqual([])
  })
  /*
    A series' file brings in the series and its books. It used to go to the
    series' own id, which opened the shared cast and maps as a book with no
    chapters (#815 review); it stays on the world list, as Import does.
  */
  test('Open from Dropbox of a series brings in its books and leaves the reader on the world list', async ({ page }) => {
    await withDropbox(page)
    // On a phone, where a book's settings said nothing of its series (#815 review).
    await noPicker(page)
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('The Salt Road')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    await page.goto('/#/', { waitUntil: 'load' })
    const main = page.getByRole('main')
    await main.getByRole('button', { name: 'More actions for The Salt Road' }).click()
    await main.getByRole('menuitem', { name: /Make a series/ }).click()
    await page.getByRole('dialog', { name: 'Make a series' }).getByLabel('Series name').fill('The Salt Books')
    await page.getByRole('dialog', { name: 'Make a series' }).getByRole('button', { name: 'Make the series' }).click()
    await main.getByRole('region', { name: 'Series: The Salt Books' }).getByRole('button', { name: 'Add a book' }).click()
    await page.getByLabel('Title').fill('The Second Road')
    await page.getByRole('button', { name: 'Add the book' }).click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const two = page.url().split('/worlds/')[1].split('/')[0]
    await page.goto(`/#/worlds/${two}/settings/backup`, { waitUntil: 'load' })
    await expect(page.locator('#settings-cloud-sync').getByText('This book is kept with its series. The folder holds “The Salt Books” as one file: the shared cast and world, and every book in it.')).toBeVisible()
    await keptInDropbox(page)

    await resetDB(page)
    await page.goto('/', { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Open from Dropbox' }).click()
    const dialog = page.getByRole('dialog', { name: 'Open from Dropbox' })
    await dialog.getByRole('list', { name: 'Worlds in Dropbox' }).getByRole('button', { name: /The Salt Books series/ }).click()
    await expect(dialog).toHaveCount(0)
    const card = page.getByRole('main').getByRole('region', { name: 'Series: The Salt Books' })
    await expect(card).toContainText('The Salt Road')
    await expect(card).toContainText('The Second Road')
    expect(new URL(page.url()).hash).toMatch(/^(#\/?)?$/)
  })
})
