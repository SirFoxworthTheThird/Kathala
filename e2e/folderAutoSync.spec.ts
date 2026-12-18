import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'

/*
  Automatic sync (#808): a newer copy in the folder is taken without Load when
  the app is come back to and this device has no edits since the two last
  agreed — but not while someone is writing. And Load, where both moved, asks
  only about a field both changed.

  The folder picker hands back a stand-in, as in folderSync.spec.ts: its files
  are kept in the browser's private folder (OPFS) under `sync`.
*/

type Db = Record<string, {
  get: (id: string) => Promise<Record<string, unknown> | undefined>
  put: (v: unknown) => Promise<unknown>
  update: (id: string, v: unknown) => Promise<unknown>
}>

async function standIn(page: Page) {
  await page.addInitScript(() => {
    const dir = () => navigator.storage.getDirectory().then((root) => root.getDirectoryHandle('sync', { create: true }))
    const method = (name: string, fn: (this: { standIn?: boolean }, ...args: never[]) => unknown) =>
      Object.defineProperty(Object.prototype, name, { value: fn, configurable: true, writable: true })
    method('getFileHandle', async function (name: string, options?: { create?: boolean }) { return (await dir()).getFileHandle(name, options) })
    method('getDirectoryHandle', async function (name: string, options?: { create?: boolean }) { return (await dir()).getDirectoryHandle(name, options) })
    method('queryPermission', async function () { return 'granted' })
    method('requestPermission', async function () { return 'granted' })
    ;(window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = async () => ({ standIn: true, kind: 'directory', name: 'sync' })
  })
}

/** Another device saving to the folder: Ana's fields given, changed there, the file written a little after ours. */
async function otherDeviceWrites(page: Page, fields: Record<string, unknown>) {
  await page.evaluate(async (f) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('sync')
    const handle = await dir.getFileHandle('Thaw.pwk')
    const file = JSON.parse(await (await handle.getFile()).text())
    Object.assign(file.characters.find((c: { id: string }) => c.id === 'ana'), f, { updatedAt: Date.now() + 60_000 })
    // Past the tolerance for a filesystem's rounded timestamps.
    await new Promise((r) => setTimeout(r, 2_100))
    const w = await handle.createWritable()
    await w.write(JSON.stringify(file))
    await w.close()
  }, fields)
}

/**
 * A field someone could be typing in. The Backup & sharing page has none, so
 * Story tools is opened from the list of settings pages, which keeps the page
 * (and its sync) as it is rather than loading it again.
 */
async function aField(page: Page) {
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Story tools' }).click()
  const field = page.getByRole('textbox', { name: 'New travel mode name' })
  await expect(field).toBeVisible()
  return field
}

/** Back to Cloud Sync, the same way. */
const backToSync = (page: Page) => page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Backup & sharing' }).click()

const ana = (page: Page) => page.evaluate(async () => ((window as { __pwdb?: never }).__pwdb as unknown as Db).characters.get('ana'))

/** The app come back to: shown again, as switching back to it on a phone does. */
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

/** A world with Ana, bound to the folder and saved to it once. */
async function savedWorld(page: Page): Promise<string> {
  await resetDB(page)
  await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry('sync', { recursive: true }).catch(() => {}) })
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Thaw')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await page.evaluate(async (w) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    const now = Date.now()
    await db.characters.put({ id: 'ana', worldId: w, name: 'Ana', description: 'a ferrywoman', aliases: [], color: null, birthDate: null, portraitImageId: null, tags: [], isAlive: true, createdAt: now, updatedAt: now })
  }, worldId)
  await page.goto(`/#/worlds/${worldId}/settings/backup`, { waitUntil: 'load' })
  const sync = page.locator('#settings-cloud-sync')
  await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
  await sync.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(sync.getByText('Up to date')).toBeVisible()
  return worldId
}

test.describe('Automatic sync with the folder (#808)', () => {
  test.describe.configure({ timeout: 120_000 })
  test.beforeEach(async ({ page }) => { await standIn(page) })

  test('coming back to the app takes the newer copy, with no edits here; not before', async ({ page }) => {
    await savedWorld(page)
    const sync = page.locator('#settings-cloud-sync')
    await otherDeviceWrites(page, { description: 'a smuggler' })
    // Not taken while nobody has come back: the panel sees it waiting. (The
    // idle look is off under a driven browser unless a spec sets it; the test
    // after this one is about it.)
    await expect(sync.getByText('Newer copy in folder')).toBeVisible({ timeout: 30_000 })
    expect((await ana(page))?.description).toBe('a ferrywoman')

    await comeBack(page)
    await expect.poll(async () => (await ana(page))?.description).toBe('a smuggler')
    await expect(sync.getByText('Up to date')).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Load from folder' })).toHaveCount(0)
  })

  test('a page left open takes a newer copy on its own; not while hidden, nor while someone is writing', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('kathala-e2e-idle-pull-ms', '1000'))
    await savedWorld(page)
    const sync = page.locator('#settings-cloud-sync')
    const seen = (state: 'hidden' | 'visible') => page.evaluate((v) => Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }), state)

    // Hidden, as an app left in a phone's background: nothing taken.
    await seen('hidden')
    await otherDeviceWrites(page, { description: 'a smuggler' })
    await page.waitForTimeout(4_000)
    expect((await ana(page))?.description).toBe('a ferrywoman')

    // Shown again, with nothing said to the page, and someone typing in a field: nothing taken.
    const field = await aField(page)
    await field.focus()
    await seen('visible')
    await page.waitForTimeout(4_000)
    expect((await ana(page))?.description).toBe('a ferrywoman')

    // Nobody writing: the idle look takes it, with no event to wake it.
    await field.blur()
    await expect.poll(async () => (await ana(page))?.description, { timeout: 10_000 }).toBe('a smuggler')
    await backToSync(page)
    await expect(sync.getByText('Up to date')).toBeVisible()
  })

  test('the idle look writes nothing: an edit here is left to auto-save, or to coming back', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('kathala-e2e-idle-pull-ms', '1000'))
    const worldId = await savedWorld(page)
    const inFile = () => page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('sync')
      return (await (await dir.getFileHandle('Thaw.pwk')).getFile()).text()
    })
    await page.evaluate(async (w) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
      await db.characters.update('ana', { name: 'Ana Ferreira', updatedAt: Date.now() })
      await db.operations.put({ id: `op-${Date.now()}`, worldId: w, seq: 900_000, entityType: 'character', entityId: 'ana', op: 'update', at: Date.now() })
    }, worldId)
    // Several idle looks, well inside auto-save's pause: nothing written.
    await page.waitForTimeout(5_000)
    expect(await inFile()).not.toContain('Ana Ferreira')
    // Come back to: written.
    await comeBack(page)
    await expect.poll(inFile).toContain('Ana Ferreira')
  })

  test('nothing is taken while a field has focus or prose is owed, and it is once nobody is writing', async ({ page }) => {
    const worldId = await savedWorld(page)
    const sync = page.locator('#settings-cloud-sync')
    await otherDeviceWrites(page, { description: 'a smuggler' })
    await expect(sync.getByText('Newer copy in folder')).toBeVisible({ timeout: 30_000 })

    // Someone is typing in a field.
    const field = await aField(page)
    await field.focus()
    await comeBack(page)
    await page.waitForTimeout(3_000)
    expect((await ana(page))?.description).toBe('a ferrywoman')

    // Prose owed to the store, with nothing in focus.
    await field.blur()
    await page.evaluate((w) => localStorage.setItem('kathala-unsaved', JSON.stringify({ worldId: w, at: Date.now(), scenes: { e: 'typed' }, sceneTitles: {}, chapterTitles: {} })), worldId)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.waitForTimeout(3_000)
    expect((await ana(page))?.description).toBe('a ferrywoman')

    // Nobody writing: taken.
    await page.evaluate(() => localStorage.removeItem('kathala-unsaved'))
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect.poll(async () => (await ana(page))?.description).toBe('a smuggler')
  })

  test('with edits on both, nothing is merged on its own; Load asks only about a field both changed', async ({ page }) => {
    const worldId = await savedWorld(page)
    const sync = page.locator('#settings-cloud-sync')
    await otherDeviceWrites(page, { description: 'a smuggler' })
    // Here, the name: another field of the same character.
    await page.evaluate(async (w) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
      await db.characters.update('ana', { name: 'Ana Ferreira', updatedAt: Date.now() })
      await db.operations.put({ id: `op-${Date.now()}`, worldId: w, seq: 900_000, entityType: 'character', entityId: 'ana', op: 'update', at: Date.now() })
    }, worldId)
    await comeBack(page)
    await page.waitForTimeout(3_000)
    // Not merged on its own.
    expect(await ana(page)).toMatchObject({ name: 'Ana Ferreira', description: 'a ferrywoman' })

    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Load from folder' })
    await expect(dialog).toContainText('~1 changed')
    await expect(dialog).not.toContainText('Changed in both copies')
    await dialog.getByRole('button', { name: 'Smart merge' }).click()
    await expect(dialog).toHaveCount(0)
    await expect.poll(async () => await ana(page)).toMatchObject({ name: 'Ana Ferreira', description: 'a smuggler' })

    // The same field changed on both is asked about.
    await otherDeviceWrites(page, { description: 'a smuggler, retired' })
    await page.evaluate(async (w) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
      await db.characters.update('ana', { description: 'a smuggler, never retired', updatedAt: Date.now() })
      await db.operations.put({ id: `op-${Date.now()}`, worldId: w, seq: 900_100, entityType: 'character', entityId: 'ana', op: 'update', at: Date.now() })
    }, worldId)
    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    await expect(dialog).toContainText('Changed in both copies')
    await expect(dialog).toContainText('a smuggler, never retired')
    await expect(dialog).toContainText('a smuggler, retired')
  })
})
