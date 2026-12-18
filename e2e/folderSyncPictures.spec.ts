import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'

/*
  A synced folder keeps a world's uploaded pictures once, beside its file
  (issue #807): the .pwk lists each by the SHA-256 of its bytes, and the bytes
  are kept under blobs/<sha256>. Picture bytes do not survive the unit tests'
  fake IndexedDB, so the trip through the app is held here, in Chromium.

  The folder picker hands back a stand-in, as in folderSync.spec.ts: its files
  are kept in the browser's private folder (OPFS) under `sync`, and its methods
  are on Object.prototype, where a handle read back from IndexedDB still finds
  them.
*/

type Db = Record<string, {
  get: (id: string) => Promise<Record<string, unknown> | undefined>
  put: (v: unknown) => Promise<unknown>
  update: (id: string, v: unknown) => Promise<unknown>
  delete: (id: string) => Promise<unknown>
}>

const PICTURE_BYTES = 200_000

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

/** A file in the synced folder, or in its blobs/ folder: its text, size, lastModified and SHA-256, or null where there is none. */
const fileAt = (page: Page, path: string[]) => page.evaluate(async (parts) => {
  try {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('sync')
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p)
    const file = await (await dir.getFileHandle(parts[parts.length - 1])).getFile()
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
    return { text: await file.text(), size: file.size, lastModified: file.lastModified, sha256 }
  } catch {
    return null
  }
}, path)

/** This device's stored picture: its size and SHA-256, or null where it has none. */
const pictureHere = (page: Page) => page.evaluate(async () => {
  const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
  const data = (await db.blobs.get('the-map'))?.data as Blob | undefined
  if (!data) return null
  const digest = await crypto.subtle.digest('SHA-256', await data.arrayBuffer())
  return { size: data.size, sha256: [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('') }
})

/** A world with one character and one uploaded picture of random bytes, open at its settings. */
async function worldWithPicture(page: Page): Promise<string> {
  await resetDB(page)
  await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry('sync', { recursive: true }).catch(() => {}) })
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Thaw')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await page.evaluate(async ([w, n]) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    const now = Date.now()
    await db.characters.put({ id: 'ana', worldId: w, name: 'Ana', description: 'a ferrywoman', aliases: [], color: null, birthDate: null, portraitImageId: null, tags: [], isAlive: true, createdAt: now, updatedAt: now })
    const bytes = new Uint8Array(n)
    for (let i = 0; i < n; i += 65_536) crypto.getRandomValues(bytes.subarray(i, Math.min(n, i + 65_536)))
    await db.blobs.put({ id: 'the-map', worldId: w, mimeType: 'image/png', data: new Blob([bytes], { type: 'image/png' }), createdAt: now })
  }, [worldId, PICTURE_BYTES] as const)
  await page.goto(`/#/worlds/${worldId}/settings/backup`, { waitUntil: 'load' })
  return worldId
}

test.describe('Folder sync keeps pictures beside the file', () => {
  test.describe.configure({ timeout: 120_000 })
  test.beforeEach(async ({ page }) => { await standIn(page) })

  test('a picture is kept once, under its hash; a typo fixed writes the file and not the picture; Load puts it back', async ({ page }) => {
    const worldId = await worldWithPicture(page)
    const original = await pictureHere(page)
    expect(original?.size).toBe(PICTURE_BYTES)

    const sync = page.locator('#settings-cloud-sync')
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()

    // The file lists the picture by hash and carries none of its bytes.
    const first = (await fileAt(page, ['Thaw.pwk']))!
    const entry = JSON.parse(first.text).blobs.find((b: { id: string }) => b.id === 'the-map')
    expect(entry).toMatchObject({ id: 'the-map', mimeType: 'image/png', sha256: original!.sha256 })
    expect(entry.dataBase64).toBeUndefined()
    expect(first.size).toBeLessThan(PICTURE_BYTES / 4)
    // The bytes are under blobs/<sha256>, whole.
    const kept = (await fileAt(page, ['blobs', original!.sha256]))!
    expect(kept).toMatchObject({ size: PICTURE_BYTES, sha256: original!.sha256 })

    // A typo fixed and saved: the file is written again, the picture is not.
    await page.waitForTimeout(1_100)
    await page.evaluate(async (w) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
      await db.characters.update('ana', { description: 'a ferrywoman.', updatedAt: Date.now() })
      await db.operations.put({ id: `op-${Date.now()}`, worldId: w, seq: 900_000, entityType: 'character', entityId: 'ana', op: 'update', at: Date.now() })
    }, worldId)
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByRole('status')).toContainText('Saved —')
    const second = (await fileAt(page, ['Thaw.pwk']))!
    expect(second.lastModified).toBeGreaterThan(first.lastModified)
    expect(JSON.parse(second.text).characters.find((c: { id: string }) => c.id === 'ana').description).toBe('a ferrywoman.')
    expect((await fileAt(page, ['blobs', original!.sha256]))!.lastModified).toBe(kept.lastModified)

    // This device loses the picture; loading the folder's copy brings it back, byte for byte.
    await page.evaluate(async () => { await ((window as { __pwdb?: never }).__pwdb as unknown as Db).blobs.delete('the-map') })
    expect(await pictureHere(page)).toBeNull()
    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Load from folder' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Smart merge' }).click()
    await expect(dialog).toHaveCount(0)
    await expect.poll(() => pictureHere(page)).toEqual(original)
  })

  test('a picture file a cut-off write left empty is written again before the file lists it, and Load restores it', async ({ page }) => {
    await worldWithPicture(page)
    const original = (await pictureHere(page))!

    // A write of this picture that never finished: its name is there, its bytes are not.
    const leftBehind = await page.evaluate(async (sha256) => {
      const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('sync', { create: true })).getDirectoryHandle('blobs', { create: true })
      const w = await (await dir.getFileHandle(sha256, { create: true })).createWritable()
      await w.write(new Uint8Array(50_000))
      await w.abort()
      return (await (await dir.getFileHandle(sha256)).getFile()).size
    }, original.sha256)
    expect(leftBehind).toBeLessThan(PICTURE_BYTES)

    const sync = page.locator('#settings-cloud-sync')
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()
    expect(await fileAt(page, ['blobs', original.sha256])).toMatchObject({ size: PICTURE_BYTES, sha256: original.sha256 })

    // This device loses the picture; the folder's copy brings it back whole.
    await page.evaluate(async () => { await ((window as { __pwdb?: never }).__pwdb as unknown as Db).blobs.delete('the-map') })
    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Load from folder' })
    await dialog.getByRole('button', { name: 'Smart merge' }).click()
    await expect(dialog).toHaveCount(0)
    await expect.poll(() => pictureHere(page)).toEqual(original)
  })

  test('the copy kept before a replace carries its pictures inside it, as a backup does, while the folder’s file lists them', async ({ page }) => {
    await worldWithPicture(page)
    const sync = page.locator('#settings-cloud-sync')
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()

    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    await page.getByRole('dialog', { name: 'Load from folder' }).getByRole('button', { name: 'Replace this device’s copy…' }).click()
    await page.getByRole('dialog', { name: 'Replace this device’s copy?' }).getByRole('button', { name: 'Replace this device’s copy' }).click()
    await expect(sync.getByRole('status')).toContainText(/This device’s copy was kept in the folder as “Thaw \(this device before loading/)

    const names = await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('sync') as unknown as { keys: () => AsyncIterable<string> }
      const out: string[] = []
      for await (const n of dir.keys()) out.push(n)
      return out
    })
    const keptName = names.find((n) => n.includes('before loading'))!
    const pictureIn = async (name: string) => JSON.parse((await fileAt(page, [name]))!.text).blobs.find((b: { id: string }) => b.id === 'the-map')
    // The way back is imported by hand, without the folder's blobs/: the picture is in it.
    const kept = await pictureIn(keptName)
    expect(kept.sha256).toBeUndefined()
    expect(kept.dataBase64.length).toBeGreaterThan(PICTURE_BYTES)
    // The folder's own file lists it.
    const listed = await pictureIn('Thaw.pwk')
    expect(listed.dataBase64).toBeUndefined()
    expect(listed.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  test('a copy naming a picture that has not reached the folder is not loaded', async ({ page }) => {
    await worldWithPicture(page)
    const original = (await pictureHere(page))!
    const sync = page.locator('#settings-cloud-sync')
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()

    // The picture's file has not arrived yet (a cloud client still syncing), and this device does not have it.
    await page.evaluate(async (sha256) => {
      const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('sync')).getDirectoryHandle('blobs')
      await dir.removeEntry(sha256)
      await ((window as { __pwdb?: never }).__pwdb as unknown as Db).blobs.delete('the-map')
    }, original.sha256)

    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    await expect(sync.getByRole('status')).toContainText('One picture this copy names has not reached the folder yet. Try again once the folder has finished syncing.')
    await expect(page.getByRole('dialog', { name: 'Load from folder' })).toHaveCount(0)
    expect(await pictureHere(page)).toBeNull()
  })
})
