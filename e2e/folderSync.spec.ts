import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { downloadLibraryBook } from './helpers/library'

/*
  Second plan, Part 2 (docs/records/ux-fix-2-part2.md): folder sync.

  The folder picker hands back a stand-in, as in seriesSync.spec.ts: its files
  are kept in the browser's private folder (OPFS), and its methods are on
  Object.prototype, where a handle read back from IndexedDB still finds them.
  Permission is the stand-in's too, kept in sessionStorage so a reload keeps
  it: `perm` is what a look finds, `grant` what asking gets.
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
    method('queryPermission', async function () { return sessionStorage.getItem('perm') ?? 'granted' })
    method('requestPermission', async function () {
      const answer = sessionStorage.getItem('grant') ?? 'granted'
      if (answer === 'granted') sessionStorage.setItem('perm', 'granted')
      return answer
    })
    ;(window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = async () => ({ standIn: true, kind: 'directory', name: 'sync' })
  })
}

const readFile = (page: Page, name: string) => page.evaluate(async (n) => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('sync', { create: true })
  try { return await (await (await dir.getFileHandle(n)).getFile()).text() } catch { return null }
}, name)

const fileNames = (page: Page) => page.evaluate(async () => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('sync', { create: true }) as unknown as { keys: () => AsyncIterable<string> }
  const names: string[] = []
  for await (const n of dir.keys()) names.push(n)
  return names.sort()
})

/**
 * Another device saving to the folder: the world's and characters' fields
 * given, changed there a minute later than anything here, the file written
 * a little after ours. Plain data, since the page's policy refuses code made
 * from a string.
 */
interface Change { world?: Record<string, unknown>; characters?: Record<string, Record<string, unknown>> }
async function otherDeviceWrites(page: Page, name: string, change: Change) {
  await page.evaluate(async ([n, c]) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('sync')
    const handle = await dir.getFileHandle(n, { create: true })
    const file = JSON.parse(await (await handle.getFile()).text())
    const later = Date.now() + 60_000
    if (c.world) Object.assign(file.world, c.world, { updatedAt: later })
    for (const [id, fields] of Object.entries(c.characters ?? {})) {
      Object.assign(file.characters.find((x: { id: string }) => x.id === id), fields, { updatedAt: later })
    }
    // Past the tolerance for a filesystem's rounded timestamps.
    await new Promise((r) => setTimeout(r, 2_100))
    const w = await handle.createWritable()
    await w.write(JSON.stringify(file))
    await w.close()
  }, [name, change] as const)
}

/** An edit here that auto-save sees: the record, and a step on its journal. */
async function editHere(page: Page, worldId: string, characterId: string, description: string) {
  await page.evaluate(async ([w, c, d]) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    await db.characters.update(c, { description: d, updatedAt: Date.now() })
    await db.operations.put({ id: `op-${Date.now()}`, worldId: w, seq: 900_000 + Math.floor(Math.random() * 1000), entityType: 'character', entityId: c, op: 'update', at: Date.now() })
  }, [worldId, characterId, description] as const)
}

async function blankWorld(page: Page, name: string): Promise<string> {
  await resetDB(page)
  await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry('sync', { recursive: true }).catch(() => {}) })
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await page.evaluate(async (w) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    const now = Date.now()
    await db.characters.put({ id: 'ana', worldId: w, name: 'Ana', description: 'a ferrywoman', aliases: [], color: null, birthDate: null, portraitImageId: null, tags: [], isAlive: true, createdAt: now, updatedAt: now })
  }, worldId)
  await page.goto(`/#/worlds/${worldId}/settings/backup`, { waitUntil: 'load' })
  return worldId
}

const chip = (page: Page) => page.getByRole('button', { name: /^Backup:/ })

test.describe('Folder sync', () => {
  test.describe.configure({ timeout: 180_000 })
  test.beforeEach(async ({ page }) => { await standIn(page) })

  test('a folder that already holds this world is read first, and the other device’s copy is never written over (UX-6-1, UX-6-5, UX-6-7)', async ({ page }) => {
    const worldId = await blankWorld(page, 'Thaw')
    const sync = page.locator('#settings-cloud-sync')
    // The blurb says what auto-save does (UX-6-19, G-8).
    await expect(sync).toContainText('Kathala saves to it on its own half a minute after you stop')
    await expect(sync).not.toContainText('only reads or writes when you tell it to')

    // An empty folder: not saved yet, and focus on what it now says, not on <body>.
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await expect(sync.getByText('Not saved yet')).toBeVisible()
    await expect(page.locator(':focus')).toContainText('Not saved yet')
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()
    // The chip is told at once, not at its next look 20 seconds on.
    await expect(chip(page)).toHaveAccessibleName(/^Backup: Backed up/, { timeout: 5_000 })

    // Disconnect says Disconnect, and the chip hears of it at once.
    await sync.getByRole('button', { name: 'Disconnect' }).click()
    const confirm = page.getByRole('dialog', { name: 'Disconnect folder sync?' })
    await expect(confirm.getByRole('button', { name: 'Delete' })).toHaveCount(0)
    await confirm.getByRole('button', { name: 'Disconnect' }).click()
    await expect(chip(page)).toHaveAccessibleName('Backup: Not backed up', { timeout: 5_000 })
    await expect(sync.getByRole('button', { name: 'Choose sync folder…' })).toBeFocused()

    // Another device works on the world, and saves to the same folder.
    await otherDeviceWrites(page, 'Thaw.pwk', { world: { description: 'OTHER DEVICE WORK' }, characters: { ana: { description: 'a smuggler' } } })
    const theirs = await readFile(page, 'Thaw.pwk')

    // This device chooses it again: the copy there is seen, not called "Not saved yet".
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await expect(sync.getByText('Newer copy in folder')).toBeVisible()
    await expect(sync.getByText('Not saved yet')).toHaveCount(0)
    await expect(sync.getByText(/already held a copy of this world, different from this one/)).toBeVisible()
    await expect(sync.getByRole('button', { name: 'Save over' })).toBeVisible()

    // Written here, and auto-save's half a minute passes: the folder's file is as the other device left it,
    // and this device's work went beside it.
    await editHere(page, worldId, 'ana', 'a ferrywoman, still')
    await expect(sync.getByText('Saved to a conflict copy')).toBeVisible({ timeout: 30_000 })
    await expect.poll(() => fileNames(page), { timeout: 70_000, intervals: [2_000] }).toHaveLength(2)
    expect(await readFile(page, 'Thaw.pwk')).toBe(theirs)
    const copy = (await fileNames(page)).find((n) => n.includes('conflict copy'))!
    expect(JSON.parse((await readFile(page, copy))!).characters.find((c: { id: string }) => c.id === 'ana').description).toBe('a ferrywoman, still')
  })

  test('a file of this name holding another world is offered a name beside it, and left alone (D-1)', async ({ page }) => {
    const worldId = await blankWorld(page, 'Thaw')
    const sync = page.locator('#settings-cloud-sync')
    const other = JSON.stringify({ type: 'full', world: { id: 'someone-else', name: 'Thaw' } })
    await page.evaluate(async (text) => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('sync', { create: true })
      const w = await (await dir.getFileHandle('Thaw.pwk', { create: true })).createWritable()
      await w.write(text)
      await w.close()
    }, other)

    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    const offer = sync.getByRole('group', { name: 'The folder holds another file of this name' })
    await expect(offer).toContainText('“sync” already holds “Thaw.pwk”, and it is another world, “Thaw”. Nothing has been written to it.')
    await expect(offer).toBeFocused()
    // Nothing is bound yet.
    await expect(sync.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)

    await offer.getByRole('button', { name: 'Save beside it as “Thaw (2).pwk”' }).click()
    await expect(sync.getByText('/ Thaw (2).pwk')).toBeVisible()
    await expect(sync.getByText('Not saved yet')).toBeVisible()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()
    expect(await readFile(page, 'Thaw.pwk')).toBe(other)
    expect(JSON.parse((await readFile(page, 'Thaw (2).pwk'))!).world.id).toBe(worldId)
  })

  test('the Load preview is a dialog that fits a laptop, and offers only what differs (UX-6-2, UX-6-8)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await resetDB(page)
    await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry('sync', { recursive: true }).catch(() => {}) })
    const worldId = await downloadLibraryBook(page, 'Dracula')
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
      await db.worlds.update(id, { readingMode: false })
    }, worldId)
    await page.goto(`/#/worlds/${worldId}/settings/backup`, { waitUntil: 'load' })
    const sync = page.locator('#settings-cloud-sync')
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible({ timeout: 30_000 })

    // Saved, then loaded with nothing changed: six "changed in both" rows of [object Object], before.
    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Load from folder' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('No differences in characters, scenes, chapters, places or items.')
    await expect(dialog).not.toContainText('Changed in both copies')
    await expect(dialog).not.toContainText('[object Object]')
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true)
    // Escape closes it, as every dialog does.
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    // Eight characters changed on both devices since: enough rows to have run off a laptop's screen.
    const ids = await page.evaluate(async (w) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { characters: { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<Array<{ id: string }>> } } } }
      return (await db.characters.where('worldId').equals(w).toArray()).slice(0, 8).map((c) => c.id)
    }, worldId)
    const file = (await readFile(page, 'Dracula.pwk')) ? 'Dracula.pwk' : (await fileNames(page))[0]
    // Two values each, a name and a description: rows enough to be far taller than the screen.
    await otherDeviceWrites(page, file, { characters: Object.fromEntries(ids.map((id) => [id, { description: `THEIRS ${id}`, name: `Their name ${id}` }])) })
    for (const id of ids) {
      await editHere(page, worldId, id, `MINE ${id}`)
      await page.evaluate(async (c) => {
        const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
        await db.characters.update(c, { name: `My name ${c}`, updatedAt: Date.now() })
      }, id)
    }
    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    await expect(dialog).toContainText('Changed in both copies')
    await expect(dialog.getByText(/^MINE /).first()).toBeVisible()

    // Taller than the screen, so the list has to scroll: without it, the title or Cancel is off it.
    const list = dialog.getByRole('region', { name: 'What the folder’s copy holds' })
    expect(await list.evaluate((el) => el.scrollHeight)).toBeGreaterThan(800)
    // Its title and Cancel are both on the screen.
    const title = await dialog.getByRole('heading', { name: 'Load from folder' }).boundingBox()
    const cancel = await dialog.getByRole('button', { name: 'Cancel' }).boundingBox()
    expect(title!.y).toBeGreaterThanOrEqual(0)
    expect(cancel!.y + cancel!.height).toBeLessThanOrEqual(800)

    // Tab stays inside it.
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true)
    }

    // The note says what the choice above it will do.
    await expect(dialog).toContainText('Where both differ, it takes the more recent.')
    await dialog.getByRole('button', { name: 'Use theirs' }).click()
    await expect(dialog).toContainText('Where both differ, it takes the folder’s.')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
  })

  test('a change only the other device made is called that, not "changed in both", and the open panel sees it come (UX-6-8, UX-6-7)', async ({ page }) => {
    await blankWorld(page, 'Thaw')
    const sync = page.locator('#settings-cloud-sync')
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()

    // The panel stays open while the other device saves; it says so at its next look, with no reload.
    await otherDeviceWrites(page, 'Thaw.pwk', { characters: { ana: { description: 'a smuggler' } } })
    await expect(sync.getByText('Newer copy in folder')).toBeVisible({ timeout: 30_000 })

    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Load from folder' })
    await expect(dialog).toContainText('~1 changed')
    await expect(dialog).not.toContainText('Changed in both copies')
    await expect(dialog).not.toContainText('Different in the two copies')
    await expect(dialog).toContainText('A change only one copy made is taken as it is.')
    await dialog.getByRole('button', { name: 'Smart merge' }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()
    const ana = await page.evaluate(async () => ((window as { __pwdb?: never }).__pwdb as unknown as Db).characters.get('ana'))
    expect(ana?.description).toBe('a smuggler')
  })

  test('replacing this device’s copy asks, saying what goes, and keeps it in the folder first (UX-6-4)', async ({ page }) => {
    const worldId = await blankWorld(page, 'Thaw')
    const sync = page.locator('#settings-cloud-sync')
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()
    await otherDeviceWrites(page, 'Thaw.pwk', { characters: { ana: { description: 'a smuggler' } } })
    await editHere(page, worldId, 'ana', 'only here')

    await sync.getByRole('button', { name: 'Load', exact: true }).click()
    await page.getByRole('dialog', { name: 'Load from folder' }).getByRole('button', { name: 'Replace this device’s copy…' }).click()
    const confirm = page.getByRole('dialog', { name: 'Replace this device’s copy?' })
    await expect(confirm).toContainText(/This device’s “Thaw” — 0 chapters and 0 scenes, and everything written here since .* — is replaced by the folder’s copy\. Undo cannot bring it back, so this device’s copy is written to the folder first, as “Thaw \(this device before loading \d{4}-\d\d-\d\d \d{4}\)\.pwk”/)

    // Cancel replaces nothing.
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    const description = () => page.evaluate(async () => ((window as { __pwdb?: never }).__pwdb as unknown as Db).characters.get('ana').then((a) => a?.description))
    expect(await description()).toBe('only here')
    expect(await fileNames(page)).toEqual(['Thaw.pwk'])

    await page.getByRole('dialog', { name: 'Load from folder' }).getByRole('button', { name: 'Replace this device’s copy…' }).click()
    await page.getByRole('dialog', { name: 'Replace this device’s copy?' }).getByRole('button', { name: 'Replace this device’s copy' }).click()
    await expect.poll(description).toBe('a smuggler')
    await expect(sync.getByRole('status')).toContainText(/This device’s copy was kept in the folder as “Thaw \(this device before loading/)
    const kept = (await fileNames(page)).find((n) => n.includes('before loading'))!
    expect(JSON.parse((await readFile(page, kept))!).characters.find((c: { id: string }) => c.id === 'ana').description).toBe('only here')
  })

  test('lost access is said in the panel, with a way to grant it, and a refusal leaves Save and Load working (UX-6-7)', async ({ page }) => {
    await blankWorld(page, 'Thaw')
    const sync = page.locator('#settings-cloud-sync')
    await sync.getByRole('button', { name: 'Choose sync folder…' }).click()
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()

    // Access lapses, as it does between sessions.
    await page.evaluate(() => { sessionStorage.setItem('perm', 'prompt'); sessionStorage.setItem('grant', 'denied') })
    await page.reload({ waitUntil: 'load' })
    await expect(sync.getByText('Backup paused')).toBeVisible({ timeout: 20_000 })
    await expect(sync.getByText('Up to date')).toHaveCount(0)
    await expect(chip(page)).toHaveAccessibleName('Backup: Backup paused')

    // Refused: said, and nothing is locked.
    await sync.getByRole('button', { name: 'Grant access' }).click()
    await expect(sync.getByRole('status')).toContainText('Kathala was not given access to the folder')
    await sync.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(sync.getByRole('status')).toContainText('Kathala was not given access to the folder')
    await expect(sync.getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
    await expect(sync.getByRole('button', { name: 'Load', exact: true })).toBeEnabled()

    // Allowed: back, and the chip hears of it at once.
    await page.evaluate(() => sessionStorage.setItem('grant', 'granted'))
    await sync.getByRole('button', { name: 'Grant access' }).click()
    await expect(sync.getByText('Up to date')).toBeVisible()
    await expect(chip(page)).toHaveAccessibleName(/^Backup: Backed up/, { timeout: 5_000 })
  })
})
