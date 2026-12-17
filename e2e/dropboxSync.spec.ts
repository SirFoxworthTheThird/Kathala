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

async function withDropbox(page: Page): Promise<FakeDropbox> {
  const dropbox = new FakeDropbox()
  await page.addInitScript(() => localStorage.setItem('kathala-e2e-dropbox-client-id', 'test-app-key'))
  await page.route('https://www.dropbox.com/oauth2/authorize**', async (route) => {
    const asked = new URL(route.request().url())
    const back = `${asked.searchParams.get('redirect_uri')}?code=the-code&state=${asked.searchParams.get('state')}`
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
  await page.goto(`/#/worlds/${worldId}/settings`, { waitUntil: 'load' })
  return worldId
}

/** Connect Dropbox from the panel and keep the world in it, saved once. */
async function keptInDropbox(page: Page) {
  const sync = page.locator('#settings-cloud-sync')
  const group = sync.getByRole('group', { name: 'Dropbox' })
  await group.getByRole('button', { name: 'Connect Dropbox' }).click()
  // Away to Dropbox, and back where the reader was.
  await expect(page).toHaveURL(/#\/worlds\/.*\/settings$/)
  await expect(group).toContainText('Dropbox: connected as Test Writer')
  await group.getByRole('button', { name: 'Keep in Dropbox' }).click()
  await expect(sync.getByText('Dropbox · Apps/Kathala')).toBeVisible()
  await expect(sync.getByText('Not saved yet')).toBeVisible()
  await sync.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(sync.getByText('Up to date')).toBeVisible()
}

test.describe('Dropbox (#810)', () => {
  test.describe.configure({ timeout: 120_000 })

  test('connecting Dropbox and keeping a world there saves the world, and its picture under blobs/', async ({ page }) => {
    const dropbox = await withDropbox(page)
    await world(page)
    // Not connected: Dropbox is offered, nothing is kept there yet.
    await expect(page.locator('#settings-cloud-sync').getByRole('group', { name: 'Dropbox' })).toContainText('Connect your Dropbox')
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
    await expect(sync.getByText('Up to date')).toBeVisible()

    // Both write: nothing is merged on its own, and this device's work is kept in Dropbox beside the other.
    await page.evaluate(async (w) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
      await db.characters.update('ana', { name: 'Ana Ferreira', updatedAt: Date.now() })
      await db.operations.put({ id: `op-${Date.now()}`, worldId: w, seq: 900_000, entityType: 'character', entityId: 'ana', op: 'update', at: Date.now() })
    }, worldId)
    theirs('a smuggler, retired')
    await comeBack(page)
    await expect(sync.getByText('Saved to a conflict copy')).toBeVisible({ timeout: 30_000 })
    const copy = [...dropbox.files.values()].find((f) => f.name.includes('conflict copy'))
    expect(copy).toBeDefined()
    expect(JSON.parse(new TextDecoder().decode(copy!.data)).characters.find((c: { id: string }) => c.id === 'ana').name).toBe('Ana Ferreira')
    expect(JSON.parse(dropbox.text('/Thaw.pwk')!).characters.find((c: { id: string }) => c.id === 'ana').description).toBe('a smuggler, retired')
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
    await page.goto(`/#/worlds/${worldId}/settings`, { waitUntil: 'load' })
    const sync = page.locator('#settings-cloud-sync')
    await expect(sync.getByText('Dropbox · Apps/Kathala')).toBeVisible()
    await expect(sync.getByText('Up to date')).toBeVisible()
    // Up to date because it holds what it read, recorded as a load is — not because it sent the world back.
    expect(dropbox.calls.slice(callsBefore).filter((c) => c.startsWith('files/upload'))).toEqual([])
  })
})
