import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { FakeOneDrive } from '../src/test/fakeOneDrive'

/*
  OneDrive, in Chromium, with Microsoft's sign-in and Graph endpoints and the
  download host intercepted and answered by the same OneDrive held in memory
  as the unit tests (`src/test/fakeOneDrive.ts`). Sign-in is the real
  redirect: the page goes to Microsoft's authorize address, which sends it
  back with a code, and the app exchanges it.

  CORS is not what these tests are about: Playwright does not hold a response
  it fulfils to CORS (docs/solutions/routed-responses-skip-cors.md), and
  Microsoft's own CORS was measured from a real page
  (docs/records/onedrive-experiment.md). The build has no app key; an e2e
  build reads one from localStorage, so only this spec sees OneDrive.
*/

type Db = Record<string, {
  get: (id: string) => Promise<Record<string, unknown> | undefined>
  put: (v: unknown) => Promise<unknown>
  update: (id: string, v: unknown) => Promise<unknown>
}>

const DAY = 24 * 3600_000

/** How long the token endpoint takes to answer a code: a slow one lands after the page's first look. */
const exchange = { delay: 0 }

async function withOneDrive(page: Page): Promise<FakeOneDrive> {
  exchange.delay = 0
  const onedrive = new FakeOneDrive()
  let clock = Date.now()
  onedrive.now = () => clock
  ;(onedrive as FakeOneDrive & { pass: (ms: number) => void }).pass = (ms) => { clock += ms }
  await page.addInitScript(() => localStorage.setItem('kathala-e2e-onedrive-client-id', 'onedrive-app-id'))
  await page.route('https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize**', async (route) => {
    await route.fulfill({ status: 302, headers: { location: onedrive.authorize(new URL(route.request().url())) } })
  })
  for (const host of ['https://login.microsoftonline.com/**/token', 'https://graph.microsoft.com/**', 'https://download.fake-1drv.test/**']) {
    await page.route(host, async (route) => {
      const req = route.request()
      const headers = Object.fromEntries(Object.entries(await req.allHeaders()).map(([k, v]) => [k.toLowerCase(), v]))
      const buffer = req.postDataBuffer()
      if (exchange.delay && buffer?.toString().includes('grant_type=authorization_code')) await new Promise((r) => setTimeout(r, exchange.delay))
      const res = onedrive.handle({ url: req.url(), method: req.method(), headers, body: buffer ? new Uint8Array(buffer) : null })
      await route.fulfill({ status: res.status, headers: { ...res.headers, 'Access-Control-Allow-Origin': '*' }, body: Buffer.from(res.body) })
    })
  }
  return onedrive
}
const pass = (o: FakeOneDrive, ms: number) => (o as FakeOneDrive & { pass: (ms: number) => void }).pass(ms)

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
/** OneDrive in App settings' Accounts on this device, where it is connected and signed out of (settings-plan.md, D-7). */
const account = (page: Page) => page.locator('#settings-accounts').getByRole('group', { name: 'OneDrive' })
const toApp = (page: Page) => pagesNav(page).getByRole('link', { name: 'App settings' }).click()
const toBackup = (page: Page) => pagesNav(page).getByRole('link', { name: 'Backup & sharing' }).click()

/** Connect OneDrive in App settings, coming back there, as `name`. */
async function connect(page: Page, name = 'Ana Ferreira') {
  await toApp(page)
  await account(page).getByRole('button', { name: 'Connect OneDrive' }).click()
  await expect(page).toHaveURL(/#\/worlds\/.*\/settings\/app$/)
  await expect(account(page)).toContainText(`OneDrive: connected as ${name}`)
}

/** From the book's Backup & sharing: connect OneDrive in App settings and keep the world in it, saved once. */
async function keptInOneDrive(page: Page) {
  const sync = page.locator('#settings-cloud-sync')
  await connect(page)
  await toBackup(page)
  const group = sync.getByRole('group', { name: 'OneDrive' })
  await group.getByRole('button', { name: 'Keep in OneDrive' }).click()
  await expect(sync.getByText('OneDrive · Apps/Kathala')).toBeVisible()
  await expect(sync.getByText('Not saved yet', { exact: true })).toBeVisible()
  await sync.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
}

test.describe('OneDrive', () => {
  test.describe.configure({ timeout: 120_000 })

  test('connecting OneDrive and keeping a world there saves it, its picture under blobs/, after checking OneDrive keeps to versions', async ({ page }) => {
    const onedrive = await withOneDrive(page)
    await world(page)
    // Not connected: the book names OneDrive among the places to connect in App settings.
    await expect(page.locator('#settings-cloud-sync').getByText(/^To keep this book in/)).toContainText('your OneDrive')
    // Said before anyone relies on it, where it is connected: the connection lasts about a day.
    await toApp(page)
    await expect(account(page)).toContainText('Microsoft keeps a browser connected for about a day')
    await toBackup(page)
    await keptInOneDrive(page)
    const file = JSON.parse(onedrive.text('Thaw.pwk')!)
    expect(file.characters.find((c: { id: string }) => c.id === 'ana').description).toBe('a ferrywoman')
    const picture = file.blobs.find((b: { id: string }) => b.id === 'the-map')
    expect(picture.dataBase64).toBeUndefined()
    expect(onedrive.files.get(`blobs/${picture.sha256}`)?.data).toEqual(new Uint8Array([1, 2, 3, 4, 5]))
    // The guard was tried before anything was kept, and the code exchanged with a PKCE verifier.
    expect(onedrive.text('.kathala-check')).toMatch(/Kathala checks/)
    expect(onedrive.codes.get('the-code')).toMatch(/^[A-Za-z0-9_-]{43,}$/)
  })

  /*
    Microsoft keeps a browser app's refresh token a day from signing in. The
    day after, the next look is refused: backup pauses, and says so — on the
    chip and in the panel — and connecting again carries on.
  */
  test('a day on, the connection ends: backup pauses and says why, and connecting again carries on', async ({ page }) => {
    const onedrive = await withOneDrive(page)
    await world(page)
    await keptInOneDrive(page)
    const sync = page.locator('#settings-cloud-sync')
    const chip = page.getByRole('button', { name: /^Backup: / })
    await expect(chip).toHaveAccessibleName('Backup: Backed up just now')

    pass(onedrive, DAY + 60_000)
    onedrive.expireToken()
    await comeBack(page)
    await expect(chip).toHaveAccessibleName('Backup: Backup paused')
    await expect(chip).toHaveAttribute('title', /connection to OneDrive has ended/)
    await expect(sync.getByText('Kathala’s connection to OneDrive has ended — Microsoft keeps a browser connected for about a day — so nothing is saved there. Connect OneDrive to carry on.')).toBeVisible()
    expect(onedrive.calls).toContain('token refresh_token')

    // The exchange lands after the page has looked once and found no account: the standing is told, not left for its next look.
    exchange.delay = 3000
    await sync.getByRole('button', { name: 'Connect OneDrive' }).click()
    await expect(page).toHaveURL(/#\/worlds\/.*\/settings\/backup$/)
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible({ timeout: 10_000 })
    await expect(chip).toHaveAccessibleName('Backup: Backed up just now')
  })

  test('a OneDrive that would write over a newer copy is not kept in, and says why', async ({ page }) => {
    const onedrive = await withOneDrive(page)
    onedrive.honoursIfMatch = false
    await world(page)
    const sync = page.locator('#settings-cloud-sync')
    await connect(page)
    await toBackup(page)
    const group = sync.getByRole('group', { name: 'OneDrive' })
    await group.getByRole('button', { name: 'Keep in OneDrive' }).click()
    await expect(sync.getByRole('status')).toContainText('did not refuse a write over a newer copy')
    await expect(sync.getByText('OneDrive · Apps/Kathala')).toHaveCount(0)
    expect(onedrive.files.has('Thaw.pwk')).toBe(false)
    // And with a OneDrive that does, the same press keeps it.
    onedrive.honoursIfMatch = true
    await group.getByRole('button', { name: 'Keep in OneDrive' }).click()
    await expect(sync.getByText('OneDrive · Apps/Kathala')).toBeVisible()
  })

  test('Open from OneDrive brings a world onto a device that has none, with its picture, and keeps it there', async ({ page }) => {
    const onedrive = await withOneDrive(page)
    await world(page)
    await keptInOneDrive(page)

    // This device loses the world; the account stays connected.
    await resetDB(page)
    await page.goto('/', { waitUntil: 'load' })
    const before = onedrive.calls.length
    await page.getByRole('button', { name: 'Open from OneDrive' }).click()
    const dialog = page.getByRole('dialog', { name: 'Open from OneDrive' })
    await dialog.getByRole('list', { name: 'Worlds in OneDrive' }).getByRole('button', { name: /Thaw/ }).click()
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
    await expect(sync.getByText('OneDrive · Apps/Kathala')).toBeVisible()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
    // Up to date because it holds what it read, not because it sent the world back. The guard check's own file aside.
    expect(onedrive.calls.slice(before).filter((c) => c.startsWith('PUT') && !c.includes('.kathala-check'))).toEqual([])
    expect(onedrive.calls.slice(before).some((c) => c.startsWith('PUT .kathala-check'))).toBe(true)
  })

  /*
    Another Microsoft account signed in on this device used to point every
    OneDrive world at that account's folder (#817 review). A world kept in
    Ana's OneDrive reads as kept there, paused, while Bo's is connected, and
    nothing is read from or written to Bo's.
  */
  test('a world kept in one account’s OneDrive pauses while another account is connected, and carries on with its own', async ({ page }) => {
    const onedrive = await withOneDrive(page)
    await world(page)
    await keptInOneDrive(page)
    const sync = page.locator('#settings-cloud-sync')

    // Signed out in App settings, which says first that it pauses this book.
    await toApp(page)
    await expect(account(page)).toContainText('1 book on this device kept here.')
    await account(page).getByRole('button', { name: 'Sign out of OneDrive…' }).click()
    await account(page).getByRole('button', { name: 'Sign out of OneDrive', exact: true }).click()
    // Signed out here: said as that, not as Microsoft's day.
    await toBackup(page)
    await expect(sync.getByText('OneDrive was signed out of on this device, so nothing is saved there. Connect OneDrive to carry on.')).toBeVisible()

    onedrive.displayName = 'Bo Lindqvist'
    onedrive.userId = 'user-bo'
    // The book's repair, in place.
    await sync.getByRole('button', { name: 'Connect OneDrive' }).click()
    await expect(page).toHaveURL(/#\/worlds\/.*\/settings\/backup$/)
    await expect(sync.getByText('This world is kept in Ana Ferreira’s OneDrive, not the one connected here, so nothing is saved there. Sign out of it in App settings and connect that account to carry on.')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Backup: / })).toHaveAccessibleName('Backup: Backup paused')
    const before = onedrive.calls.length
    await comeBack(page)
    await page.waitForTimeout(1500)
    expect(onedrive.calls.slice(before).filter((c) => /^(GET|PUT|POST) /.test(c))).toEqual([])

    // Bo's account keeps none of this device's books, so it is signed out of at once.
    await toApp(page)
    await expect(account(page)).toContainText('OneDrive: connected as Bo Lindqvist')
    await expect(account(page)).toContainText('0 books on this device kept here.')
    await account(page).getByRole('button', { name: 'Sign out of OneDrive', exact: true }).click()
    await toBackup(page)
    onedrive.displayName = 'Ana Ferreira'
    onedrive.userId = 'user-ana'
    await sync.getByRole('button', { name: 'Connect OneDrive' }).click()
    await expect(sync.getByText('Up to date', { exact: true })).toBeVisible()
  })

  /*
    Open from OneDrive keeps a world there too, so it runs the same guard check
    as Keep in OneDrive (#817 review): a world that reached Apps/Kathala some
    other way is not opened into a OneDrive that would write over a newer copy.
  */
  test('Open from OneDrive tries the guard first, and opens nothing where OneDrive would write over a newer copy', async ({ page }) => {
    const onedrive = await withOneDrive(page)
    await world(page)
    await keptInOneDrive(page)
    await resetDB(page)
    await page.goto('/', { waitUntil: 'load' })
    onedrive.honoursIfMatch = false
    await page.getByRole('button', { name: 'Open from OneDrive' }).click()
    const dialog = page.getByRole('dialog', { name: 'Open from OneDrive' })
    await dialog.getByRole('list', { name: 'Worlds in OneDrive' }).getByRole('button', { name: /Thaw/ }).click()
    await expect(dialog.getByRole('alert')).toContainText('did not refuse a write over a newer copy')
    expect(await ana(page)).toBeUndefined()
    onedrive.honoursIfMatch = true
    await dialog.getByRole('list', { name: 'Worlds in OneDrive' }).getByRole('button', { name: /Thaw/ }).click()
    await expect(dialog).toHaveCount(0)
    expect((await ana(page))?.description).toBe('a ferrywoman')
  })
})
