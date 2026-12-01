import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { downloadLibraryBook } from './helpers/library'
import { dismissFirstRunGuide } from './helpers/nav'
import { waitForMapReady } from './helpers/map'

/**
 * Part 7 of the second UX plan, the maps (docs/records/ux-fix-2-part7.md):
 * the route and region panels keep what was typed (UX-5-5), a place can go on
 * any floor (UX-5-6), Measure's result goes with Escape and from under a
 * drawing (UX-5-12), an upper floor says it is one (UX-5-16), and an undoable
 * delete says so (UX-5-17).
 */

test.describe.configure({ timeout: 240_000 })

type Db = Record<string, {
  get: (k: string) => Promise<Record<string, unknown> | undefined>
  update: (k: string, v: unknown) => Promise<unknown>
  add: (v: unknown) => Promise<unknown>
  where: (f: string) => { equals: (v: string) => { toArray: () => Promise<Array<Record<string, unknown>>> } }
}>

const dbRead = <T,>(page: Page, fn: string, arg: unknown) =>
  page.evaluate(async ({ fn, arg }) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    return (new Function('db', 'arg', `return (${fn})(db, arg)`))(db, arg)
  }, { fn, arg }) as Promise<T>

async function dracula(page: Page): Promise<string> {
  await resetDB(page)
  const worldId = await downloadLibraryBook(page, 'Dracula')
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    await db.worlds.update(id, { readingMode: false })
  }, worldId)
  return worldId
}

/** A route of Dracula's on the map shown, and its id. */
async function aRoute(page: Page, worldId: string): Promise<{ id: string; name: string }> {
  const routesHead = page.getByRole('button', { name: /^Routes/i }).first()
  if ((await routesHead.getAttribute('aria-expanded')) !== 'true') await routesHead.click()
  const routes = await dbRead<Array<{ id: string; name: string }>>(page, `async (db, id) => (await db.mapRoutes.where('worldId').equals(id).toArray()).map((r) => ({ id: r.id, name: r.name }))`, worldId)
  for (const r of routes) if (await page.getByText(r.name, { exact: true }).first().isVisible()) return r
  throw new Error('no route of the book is listed for the map shown')
}

const routeOf = (page: Page, id: string) =>
  dbRead<{ name: string; notes: string; routeType: string }>(page, `async (db, id) => { const r = await db.mapRoutes.get(id); return { name: r.name, notes: r.notes ?? '', routeType: r.routeType } }`, id)

test('the route panel keeps what was typed, however it is closed (UX-5-5)', async ({ page }) => {
  const worldId = await dracula(page)
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await waitForMapReady(page)
  const route = await aRoute(page, worldId)
  const row = page.getByText(route.name, { exact: true }).first()
  const notes = page.getByRole('textbox', { name: 'Notes' })
  const open = async () => { await row.click(); await expect(notes).toBeVisible() }

  // Typed, then the panel's ✕.
  await open()
  await notes.fill('Fog on the pass.')
  await page.getByRole('button', { name: 'Close route panel' }).click()
  await expect(notes).toBeHidden()
  await expect.poll(async () => (await routeOf(page, route.id)).notes).toBe('Fog on the pass.')
  await open()
  await expect(notes).toHaveValue('Fog on the pass.')

  // Typed, then its own row, which folds the panel shut.
  await notes.fill('Fog on the pass. Wolves.')
  await row.click()
  await expect(notes).toBeHidden()
  await expect.poll(async () => (await routeOf(page, route.id)).notes).toBe('Fog on the pass. Wolves.')

  // Typed, then Tab out and Escape: the path where the words were lost to the Save button.
  await open()
  await notes.fill('Fog on the pass. Wolves. Snow.')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(notes).toBeHidden()
  await expect.poll(async () => (await routeOf(page, route.id)).notes).toBe('Fog on the pass. Wolves. Snow.')

  // There is no Save button to need: a kind chosen is written at once.
  await open()
  await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0)
  await page.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'River' }).click()
  await expect.poll(async () => (await routeOf(page, route.id)).routeType).toBe('river')

  // A name emptied is not written: the route keeps the one it had.
  const name = page.getByRole('textbox', { name: 'Name' })
  await name.fill('')
  await page.getByRole('button', { name: 'Close route panel' }).click()
  await expect.poll(async () => (await routeOf(page, route.id)).name).toBe(route.name)

  // UX-5-17: the delete asks, and says Undo brings it back, here and from the row.
  await open()
  await page.getByRole('button', { name: 'Delete route', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Delete route' })
  await expect(confirm).toContainText('Undo brings it back.')
  await expect(confirm).not.toContainText('cannot be undone')
  await confirm.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirm).toBeHidden()
  // The row's own delete, shown on hover and on focus.
  await page.getByRole('button', { name: `Delete route ${route.name}`, exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(confirm).toContainText(`Delete "${route.name}"? Undo brings it back.`)
  await confirm.getByRole('button', { name: 'Cancel' }).click()
})

test('the region panel keeps what was typed too, and its delete says Undo brings it back (UX-5-5, UX-5-17)', async ({ page }) => {
  const worldId = await dracula(page)
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await waitForMapReady(page)
  const route = await aRoute(page, worldId)
  // A region on the map shown, beside the route.
  await page.evaluate(async ({ id, routeId }) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    const r = await db.mapRoutes.get(routeId)
    const now = Date.now()
    await db.mapRegions.add({
      id: 'rgn-borgo', worldId: id, mapLayerId: r!.mapLayerId, name: 'The Borgo Pass', notes: '',
      vertices: [{ x: 10, y: 10 }, { x: 60, y: 10 }, { x: 60, y: 60 }],
      fillColor: '#22c55e', opacity: 0.5, factionId: null, linkedMapLayerId: null, createdAt: now, updatedAt: now,
    })
  }, { id: worldId, routeId: route.id })
  const regionsHead = page.getByRole('button', { name: /^Regions/i }).first()
  if ((await regionsHead.getAttribute('aria-expanded')) !== 'true') await regionsHead.click()
  await page.getByText('The Borgo Pass').first().click()
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true })
  await notes.fill('Held by the Szgany.')
  await page.getByRole('button', { name: 'Close region panel' }).click()
  await expect(notes).toBeHidden()
  await expect.poll(() => dbRead<string>(page, `async (db) => (await db.mapRegions.get('rgn-borgo')).notes`, null)).toBe('Held by the Szgany.')
  // A swatch is a choice, written at once.
  await page.getByText('The Borgo Pass').first().click()
  await page.getByRole('button', { name: /^Colour: / }).first().click()
  await expect.poll(() => dbRead<string>(page, `async (db) => (await db.mapRegions.get('rgn-borgo')).fillColor`, null)).not.toBe('#22c55e')

  await page.getByRole('button', { name: 'Delete region', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Delete region' })
  await expect(confirm).toContainText('Undo brings it back.')
  await confirm.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirm).toBeHidden()
  await page.getByRole('button', { name: 'Delete region The Borgo Pass', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(confirm).toContainText('Delete "The Borgo Pass"? Undo brings it back.')
  await confirm.getByRole('button', { name: 'Cancel' }).click()
})

test('a finished measurement goes with Escape, and from under a route being drawn (UX-5-12)', async ({ page }) => {
  const worldId = await dracula(page)
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await waitForMapReady(page)
  // A scale for the map shown, so Measure is offered.
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    for (const l of await db.mapLayers.where('worldId').equals(id).toArray()) await db.mapLayers.update(l.id as string, { scalePixelsPerUnit: 2, scaleUnit: 'km' })
  }, worldId)
  const canvas = page.locator('.leaflet-container').first()
  const result = page.getByRole('button', { name: 'Clear the measurement' })
  const measure = async () => {
    await page.getByRole('button', { name: /^Measure/ }).first().click()
    const box = (await canvas.boundingBox())!
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5)
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5)
    await expect(result).toBeVisible()
  }

  await measure()
  // Out of Measure's mode now, which was the only time Escape was listened for.
  await expect(page.getByRole('button', { name: /^Measuring/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(result).toBeHidden()

  // Starting a route takes it away: it sat over the drawing's Undo and Save.
  await measure()
  await page.getByRole('button', { name: /^Routes/i }).first().click()
  await page.getByRole('button', { name: 'New route' }).click()
  await expect(page.getByRole('button', { name: 'Undo the last point' })).toBeVisible()
  await expect(result).toBeHidden()

  // With a route's panel open as well, the first Escape takes the measurement, and only the second the panel.
  await page.getByRole('button', { name: 'Stop drawing the route' }).click()
  const route = await aRoute(page, worldId)
  await page.getByText(route.name, { exact: true }).first().click()
  const close = page.getByRole('button', { name: 'Close route panel' })
  await expect(close).toBeVisible()
  await measure()
  await page.keyboard.press('Escape')
  await expect(result).toBeHidden()
  await expect(close).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(close).toBeHidden()
})

/** A castle of two floors, a place on each, under a root map: `floorRename.spec.ts`'s, by the same AI import. */
async function castle(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Aethel')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().match(/#\/worlds\/([^/]+)/)![1]
  await dismissFirstRunGuide(page)
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Generate locations with AI' }).click()
  await page.getByRole('textbox', { name: 'locations JSON' }).fill(JSON.stringify({
    locations: [
      { name: 'Castle', type: 'building', levels: [
        { name: 'Ground floor', children: [{ name: 'Great Hall' }] },
        { name: 'First floor', children: [{ name: 'Library' }] },
      ] },
    ],
  }))
  await page.getByRole('button', { name: 'Add locations' }).click()
  await waitForMapReady(page)
  return worldId
}

test('a place can be put on an upper floor, and an upper floor says it is one (UX-5-6, UX-5-16)', async ({ page }) => {
  const worldId = await castle(page)

  // The castle open, at its ground floor: the top bar's crumb says which floor, as well as which building.
  const crumb = page.locator('[data-map-crumb]')
  await expect(crumb).toHaveText('Locations')
  await page.locator('[data-layer-drop]').getByRole('button', { name: 'Castle', exact: true }).click()
  await expect(crumb).toHaveText('Castle · Ground floor')

  // The Great Hall, from the ground floor: every floor is offered, by building and floor.
  await page.locator('.leaflet-marker-icon').filter({ hasText: 'Great Hall' }).first().click()
  const onMap = page.getByRole('button', { name: /^On the map/ })
  await expect(onMap).toHaveAccessibleName('On the map Castle · Ground floor')
  await onMap.click()
  const options = page.getByRole('listbox').getByRole('option')
  await expect(options.filter({ hasText: 'Castle · Ground floor' })).toHaveCount(1)
  await expect(options.filter({ hasText: 'Castle · First floor' })).toHaveCount(1)
  await options.filter({ hasText: 'Castle · First floor' }).click()
  const floors = await dbRead<Record<string, string>>(page, `async (db, id) => Object.fromEntries((await db.mapLayers.where('worldId').equals(id).toArray()).filter((l) => l.levelGroupId).map((l) => [l.levelLabel, l.id]))`, worldId)
  expect(Object.keys(floors).sort()).toEqual(['First floor', 'Ground floor'])
  await expect.poll(() => dbRead<string>(page, `async (db, id) => (await db.locationMarkers.where('worldId').equals(id).toArray()).find((m) => m.name === 'Great Hall').mapLayerId`, worldId)).toBe(floors['First floor'])
  await page.getByRole('button', { name: 'Close location panel' }).click()

  // On the First floor: the trail and the Map Layers row both say so. On the ground floor, the row is current too.
  await page.getByRole('group', { name: 'Levels' }).getByRole('button', { name: 'First floor', exact: true }).click()
  await expect(crumb).toHaveText('Castle · First floor')
  const castleRow = page.locator('[data-layer-drop]').filter({ hasText: 'Castle' }).first().locator('[aria-current="true"]')
  await expect(castleRow).toHaveCount(1)
  const rootRow = page.locator('[data-layer-drop]').filter({ hasText: 'Locations' }).first().locator('[aria-current="true"]')
  await expect(rootRow).toHaveCount(0)
})
