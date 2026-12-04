import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide } from './helpers/nav'
import { settle } from './helpers/settle'

const LONG_PROSE_SABLE =
  'Rain hammered against the shutters while Sable counted the brass keys twice, laid the salt-stained ledger beside the kettle, and listened for footsteps on the narrow timber stairs outside.'

const LONG_PROSE_SECOND =
  'Lanterns flickered along the breakwater as the tide pulled back from the pilings, leaving wet rope and broken slate scattered across the stone steps beneath the harbor wall.'

async function seedWorld(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Wrap-Up World')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  await page.evaluate(async ({ id, longSable, longSecond }) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
    const now = Date.now()
    await db.characters.add({
      id: 'wren', worldId: id, name: 'Wren Halloway', aliases: [], description: '',
      portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
    })
    await db.characters.add({
      id: 'sable', worldId: id, name: 'Sable Finch', aliases: ['Sable'], description: '',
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
    await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
    await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'Harbor Fog', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
    for (const [eid, title, sortOrder, text] of [
      ['e-short', 'Short Sketch', 1, 'Too brief to prompt.'],
      ['e-draft1', 'Morning Ledger', 2, longSable],
      ['e-draft2', 'Breakwater Watch', 3, longSecond],
      ['e-dest', 'Next Scene', 4, 'Quiet hallway.'],
    ] as const) {
      await db.events.add({
        id: eid, worldId: id, chapterId: 'c1', timelineId: 'tl', title, description: '', sortOrder,
        tags: [], locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      await db.sceneTexts.add({ id: `t-${eid}`, worldId: id, eventId: eid, text, wordCount: text.split(/\s+/).length, updatedAt: now })
    }
  }, { id: worldId, longSable: LONG_PROSE_SABLE, longSecond: LONG_PROSE_SECOND })
  return worldId
}

async function openPage(page: Page, worldId: string) {
  await page.goto(`/#/worlds/${worldId}/manuscript/c1?view=page`, { waitUntil: 'load' })
  await settle(page)
  await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })
}

test.describe('Ignorable Scene wrap-up card on the Page', () => {
  test.describe.configure({ timeout: 180_000 })

  test('stays quiet for short scenes, applies native header without stealing focus, and persists Ignore', async ({ page }) => {
    const worldId = await seedWorld(page)
    await openPage(page, worldId)

    const card = page.getByRole('region', { name: 'Scene wrap-up' })

    // 1. Leaving a short (< 25 words) scene does NOT surface the card.
    await page.locator('.cm-line', { hasText: 'Too brief to prompt.' }).first().click()
    await page.locator('.cm-line', { hasText: 'Quiet hallway.' }).first().click()
    await expect(card).toHaveCount(0)

    // 2. Leaving a drafted (>= 25 words) scene without cast/place/timing surfaces the card without stealing focus.
    await page.locator('.cm-line', { hasText: 'Rain hammered against the shutters' }).first().click()
    await page.locator('.cm-line', { hasText: 'Quiet hallway.' }).first().click()
    await expect(card).toBeVisible()
    await expect(card).toContainText('Wrap up “Morning Ledger”')

    // Focus must remain inside the CodeMirror editor.
    const focusInsideEditor = await page.evaluate(() => !!document.activeElement?.closest('.cm-content'))
    expect(focusInsideEditor).toBe(true)

    // Sable (mentioned by alias in prose) floats ahead of Wren in the cast pills.
    const castButtons = card.locator('button[aria-pressed]')
    await expect(castButtons.nth(0)).toHaveText('Sable Finch')
    await expect(castButtons.nth(1)).toHaveText('Wren Halloway')

    // 3. Pick cast, place, and timing, then click Add to header.
    await castButtons.nth(0).click()
    await card.getByRole('button', { name: /Scene place/ }).click()
    await page.getByRole('option', { name: 'The Kitchen' }).click()
    await card.getByLabel('Scene timing').fill('+2 days')
    await card.getByRole('button', { name: 'Add to header' }).click()

    await expect(card).toHaveCount(0)

    // Native header applied: event records cast, place, travelDays, and character snapshot.
    await expect.poll(async () => {
      return page.evaluate(async () => {
        const db = (window as { __pwdb?: never }).__pwdb as unknown as {
          events: { get: (id: string) => Promise<{ involvedCharacterIds: string[]; locationMarkerId: string | null; travelDays: number | null } | undefined> }
          characterSnapshots: { toArray: () => Promise<Array<{ characterId: string; eventId: string; currentLocationMarkerId: string | null }>> }
        }
        const ev = await db.events.get('e-draft1')
        const snaps = (await db.characterSnapshots.toArray()).filter((s) => s.eventId === 'e-draft1')
        return {
          cast: ev?.involvedCharacterIds ?? [],
          place: ev?.locationMarkerId ?? null,
          travelDays: ev?.travelDays ?? null,
          snaps: snaps.map((s) => `${s.characterId}@${s.currentLocationMarkerId}`),
        }
      })
    }, { timeout: 15_000 }).toEqual({
      cast: ['sable'],
      place: 'kitchen',
      travelDays: 2,
      snaps: ['sable@kitchen'],
    })

    // 4. Leaving another unannotated drafted scene and clicking Ignore hides it and persists across reload.
    await page.locator('.cm-line', { hasText: 'Lanterns flickered along the breakwater' }).first().click()
    await page.locator('.cm-line', { hasText: 'Quiet hallway.' }).first().click()
    await expect(card).toBeVisible()
    await expect(card).toContainText('Wrap up “Breakwater Watch”')
    await card.getByRole('button', { name: 'Ignore' }).click()
    await expect(card).toHaveCount(0)

    // Reload and repeat leaving Breakwater Watch: must remain dismissed.
    await page.reload({ waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })
    await page.locator('.cm-line', { hasText: 'Lanterns flickered along the breakwater' }).first().click()
    await page.locator('.cm-line', { hasText: 'Quiet hallway.' }).first().click()
    await expect(card).toHaveCount(0)
  })
})
