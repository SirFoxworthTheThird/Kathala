import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide } from './helpers/nav'
import { settle } from './helpers/settle'

/**
 * Writing directly on the Page (via `@`/`@@` mentions in prose or the right-hand
 * `This scene` panel) must record character snapshots and locations for the
 * scene's present cast, matching what typing a `[#Place @@Character]` header
 * already does.
 */

async function seedBook(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Direct Typing World')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
    const now = Date.now()
    await db.characters.add({
      id: 'wren', worldId: id, name: 'Wren Halloway', aliases: [], description: '',
      portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
    })
    await db.characters.add({
      id: 'sable', worldId: id, name: 'Sable Finch', aliases: [], description: '',
      portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
    })
    await db.mapLayers.add({
      id: 'city', worldId: id, parentMapId: null, name: 'City', description: '', imageId: 'img',
      imageWidth: 1000, imageHeight: 800, scalePixelsPerUnit: null, scaleUnit: null, createdAt: now, updatedAt: now,
    })
    await db.locationMarkers.add({
      id: 'kitchen', worldId: id, mapLayerId: 'city', linkedMapLayerId: null, name: 'The Kitchen', description: '',
      x: 100, y: 100, imageId: null, iconType: 'landmark', tags: [], factionId: null, createdAt: now, updatedAt: now,
    })
    await db.locationMarkers.add({
      id: 'quay', worldId: id, mapLayerId: 'city', linkedMapLayerId: null, name: 'The Quay', description: '',
      x: 300, y: 200, imageId: null, iconType: 'landmark', tags: [], factionId: null, createdAt: now, updatedAt: now,
    })
    await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
    await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'First Light', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
    for (const [eid, title, sortOrder, text] of [
      ['e1', 'Morning', 1, 'Rain beat the glass.'],
      ['e2', 'Noon', 2, 'The tide turned.'],
      ['e3', 'Dusk', 3, 'Lanterns came on.'],
    ] as const) {
      await db.events.add({
        id: eid, worldId: id, chapterId: 'c1', timelineId: 'tl', title, description: '', sortOrder,
        tags: [], locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      await db.sceneTexts.add({ id: `t-${eid}`, worldId: id, eventId: eid, text, wordCount: 3, updatedAt: now })
    }
  }, worldId)
  return worldId
}

const snapsAt = (page: Page, eventId: string) => page.evaluate(async (eid) => {
  const db = (window as { __pwdb?: never }).__pwdb as unknown as {
    characterSnapshots: { toArray: () => Promise<Array<{ characterId: string; eventId: string; currentLocationMarkerId: string | null; currentMapLayerId: string | null }>> }
    locationMarkers: { toArray: () => Promise<Array<{ id: string; name: string }>> }
  }
  const places = await db.locationMarkers.toArray()
  const name = (id: string | null) => places.find((p) => p.id === id)?.name ?? id
  return (await db.characterSnapshots.toArray())
    .filter((s) => s.eventId === eid)
    .map((s) => `${s.characterId}@${name(s.currentLocationMarkerId)}[${s.currentMapLayerId}]`)
    .sort()
}, eventId)

async function openPage(page: Page, worldId: string) {
  await page.goto(`/#/worlds/${worldId}/manuscript/c1?view=page`, { waitUntil: 'load' })
  await settle(page)
  await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })
}

test.describe('Page direct typing creates character snapshots and locations', () => {
  test.describe.configure({ timeout: 180_000 })

  test('typing @@Character and @Place in prose creates snapshots in both orders and for newly created places', async ({ page }) => {
    const worldId = await seedBook(page)
    await openPage(page, worldId)

    // Scene 1: @@Character first, then @Place -> snapshot created at The Kitchen.
    await page.locator('.cm-line', { hasText: 'Rain beat the glass.' }).first().click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @@Wren')
    await page.getByRole('button', { name: /Wren Halloway character/ }).click()
    await page.keyboard.type('entered @The Kit')
    await page.getByRole('button', { name: /The Kitchen place/ }).click()

    await expect.poll(() => snapsAt(page, 'e1'), { timeout: 15_000 })
      .toEqual(['wren@The Kitchen[city]'])

    // Scene 2: @Place first, then @@Character -> snapshot created at The Quay.
    await page.locator('.cm-line', { hasText: 'The tide turned.' }).first().click()
    await page.keyboard.press('End')
    await page.keyboard.type(' At @The Qu')
    await page.getByRole('button', { name: /The Quay place/ }).click()
    await page.keyboard.type('@@Sable')
    await page.getByRole('button', { name: /Sable Finch character/ }).click()

    await expect.poll(() => snapsAt(page, 'e2'), { timeout: 15_000 })
      .toEqual(['sable@The Quay[city]'])

    // Scene 3: @@Character, then creating a brand-new place via @ -> snapshot created at new place.
    await page.locator('.cm-line', { hasText: 'Lanterns came on.' }).first().click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @@Wren')
    await page.getByRole('button', { name: /Wren Halloway character/ }).click()
    await page.keyboard.type('reached @The Foundry')
    await page.getByRole('button', { name: /The Foundry new place/ }).click()

    await expect.poll(() => snapsAt(page, 'e3'), { timeout: 15_000 })
      .toEqual(['wren@The Foundry[city]'])
  })

  test('setting Setting and Cast in This scene beside the Page creates and moves snapshots', async ({ page }) => {
    const worldId = await seedBook(page)
    await openPage(page, worldId)

    await page.locator('.cm-line', { hasText: 'Rain beat the glass.' }).first().click()
    const panel = page.getByRole('complementary', { name: 'The open chapter' }).getByRole('region', { name: 'This scene' })
    await expect(panel.getByRole('heading')).toHaveText('Morning')

    // Set Setting -> The Kitchen, then add Wren Halloway to Cast.
    await panel.getByRole('button', { name: /Setting/ }).click()
    await page.getByRole('option', { name: 'The Kitchen' }).click()
    await panel.getByRole('button', { name: '+ Add character…' }).click()
    await page.getByRole('option', { name: 'Wren Halloway' }).click()

    await expect.poll(() => snapsAt(page, 'e1'), { timeout: 15_000 })
      .toEqual(['wren@The Kitchen[city]'])

    // Changing Setting to The Quay moves Wren's snapshot at this scene to The Quay.
    await panel.getByRole('button', { name: /Setting/ }).click()
    await page.getByRole('option', { name: 'The Quay' }).click()

    await expect.poll(() => snapsAt(page, 'e1'), { timeout: 15_000 })
      .toEqual(['wren@The Quay[city]'])
  })
})
