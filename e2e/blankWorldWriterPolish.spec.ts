import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { dismissFirstRunGuide } from './helpers/nav'

/**
 * Regressions surfaced by a blind cold-start novelist run on a blank world:
 *
 * 1. `Add a place` lacked the `Add another place` batch button Characters and Items have.
 * 2. Inherited Character States rows clipped their caption horizontally at the right edge
 *    of the inspector and omitted carried items.
 * 3. Dashboard `Snapshot coverage` penalized unchanged scenes that relied on carried state.
 * 4. Continuity Checker `PROSE VS. RECORD` rows gave only a bare count (`Ch. 1: 1 dialogue tag`)
 *    with no sample detail, and `Go to scene` landed on Page instead of Read with Prose pass on.
 */

async function createBlankWorld(page: Page, name: string): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  return worldId
}

test.describe('Blank-world writer polish', () => {
  test.describe.configure({ timeout: 240_000 })

  test('Add a place supports Add another place for unmapped places', async ({ page }) => {
    const worldId = await createBlankWorld(page, 'The Silent Bell')
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await settle(page)

    await page.getByRole('button', { name: 'Add a place' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    const nameInput = dialog.getByLabel(/Name/)
    await nameInput.fill('The Harbor Inn')
    await dialog.getByRole('button', { name: 'Add another place' }).click()

    // Stays open with cleared input so the second place is typed straight away.
    await expect(dialog).toBeVisible()
    await expect(nameInput).toHaveValue('')

    await nameInput.fill('The Clocktower')
    await dialog.getByRole('button', { name: 'Add a place' }).click()
    await expect(dialog).toHaveCount(0)

    await expect(page.getByRole('main')).toContainText('The Harbor Inn')
    await expect(page.getByRole('main')).toContainText('The Clocktower')
  })

  test('inherited Character States wrap cleanly with carried items, Dashboard credits carried scenes, and Continuity prose notes open Read with Prose pass', async ({ page }) => {
    const worldId = await createBlankWorld(page, 'The Silent Bell')

    // Seed two scenes in Chapter 1:
    // - e1 records Mira & Tomas at The Harbor Inn, Tomas holding The Brass Key, and a "said softly" tag.
    // - e2 is an unchanged scene (cast [Mira, Tomas], no direct snapshot) where state carries forward.
    await page.evaluate(async (id: string) => {
      const db = (window as { __pwdb?: Record<string, { add: (v: unknown) => Promise<unknown> }> }).__pwdb!
      const now = Date.now()
      await db.timelines.add({ id: 'tl', worldId: id, name: 'Main Story', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
      await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'Chapter 1', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      await db.locationMarkers.add({ id: 'inn', worldId: id, mapLayerId: null, linkedMapLayerId: null, name: 'The Harbor Inn', description: '', x: 0, y: 0, imageId: null, iconType: 'custom', tags: [], factionId: null, createdAt: now, updatedAt: now })
      await db.characters.add({ id: 'mira', worldId: id, name: 'Mira', description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
      await db.characters.add({ id: 'tomas', worldId: id, name: 'Tomas', description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
      await db.items.add({ id: 'key', worldId: id, name: 'The Brass Key', description: '', category: '', tags: [], imageId: null, createdAt: now, updatedAt: now })
      await db.events.add({
        id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'Tea Before the Storm', description: '',
        locationMarkerId: 'inn', involvedCharacterIds: ['mira', 'tomas'], mentionedCharacterIds: [], involvedItemIds: ['key'],
        threadIds: [], motifIds: [], tags: [], sortOrder: 1, travelDays: null, inWorldTime: null,
        tension: null, structureBeat: null, status: 'draft', povCharacterId: null, isFlashback: false,
        createdAt: now, updatedAt: now,
      })
      await db.events.add({
        id: 'e2', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'Rain on the Glass', description: '',
        locationMarkerId: 'inn', involvedCharacterIds: ['mira', 'tomas'], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], tags: [], sortOrder: 2, travelDays: null, inWorldTime: null,
        tension: null, structureBeat: null, status: 'draft', povCharacterId: null, isFlashback: false,
        createdAt: now, updatedAt: now,
      })
      await db.characterSnapshots.add({
        id: 's1', worldId: id, characterId: 'mira', eventId: 'e1', isAlive: true,
        currentLocationMarkerId: 'inn', currentMapLayerId: null,
        inventoryNotes: '', statusNotes: '', travelModeId: null, sortKey: 1001, createdAt: now, updatedAt: now,
      })
      await db.characterSnapshots.add({
        id: 's2', worldId: id, characterId: 'tomas', eventId: 'e1', isAlive: true,
        currentLocationMarkerId: 'inn', currentMapLayerId: null,
        inventoryNotes: '', statusNotes: '', travelModeId: null, sortKey: 1001, createdAt: now, updatedAt: now,
      })
      await db.itemCustody.add({
        id: 'key:e1', worldId: id, itemId: 'key', eventId: 'e1', holderId: 'tomas', placeId: null,
        createdAt: now, updatedAt: now,
      })
      await db.sceneTexts.add({
        id: 't1', worldId: id, eventId: 'e1',
        text: '"We should leave before dusk," Tomas said softly, setting down his cup.',
        wordCount: 12, updatedAt: now,
      })
      await db.sceneTexts.add({
        id: 't2', worldId: id, eventId: 'e2',
        text: 'Rain hammered against the harbor windows while both waited by the fire.',
        wordCount: 12, updatedAt: now,
      })
    }, worldId)

    // 1. Dashboard Snapshot coverage credits unchanged Scene 2 (100%, 2 / 2 scenes).
    await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
    await settle(page)
    const snapTile = page.getByRole('main').getByRole('button', { name: /Snapshot coverage/ })
    await expect(snapTile).toBeVisible({ timeout: 20_000 })
    await expect(snapTile).toContainText('100%')
    await expect(snapTile).toContainText('/ 2 scenes')

    // 2. Manuscript Character States at Scene 2: inherited row wraps cleanly inside card & shows carried item.
    await page.goto(`/#/worlds/${worldId}/manuscript/c1`, { waitUntil: 'load' })
    await settle(page)
    const tomasRow = page.locator('[data-scene-section="e2"] [data-cast-without-state="tomas"]')
    await expect(tomasRow).toBeVisible({ timeout: 20_000 })
    await expect(tomasRow).toContainText('at The Harbor Inn, from an earlier scene')
    await expect(tomasRow).toContainText('The Brass Key')

    const fits = await tomasRow.evaluate((btn) => {
      const rowRect = btn.getBoundingClientRect()
      const caption = btn.querySelector('span.italic')
      if (!caption) return null
      const capRect = caption.getBoundingClientRect()
      return {
        rowRight: Math.round(rowRect.right),
        capRight: Math.round(capRect.right),
        scrollOverflow: btn.scrollWidth - btn.clientWidth,
      }
    })
    expect(fits).not.toBeNull()
    expect(fits!.capRight, 'inherited caption must stay inside its card').toBeLessThanOrEqual(fits!.rowRight + 1)
    expect(fits!.scrollOverflow, 'inherited row must not overflow horizontally').toBeLessThanOrEqual(1)

    // 3. Continuity Checker closes automatically on an external route change (e.g. browser Back).
    await page.getByRole('button', { name: /Continuity Checker/i }).click()
    const checker = page.getByRole('dialog', { name: /Continuity Checker/i })
    await expect(checker).toBeVisible({ timeout: 10_000 })
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`#/worlds/${worldId}/?$`))
    await expect(checker).toHaveCount(0)

    // 4. Even from Chronological order on Manuscript, following a prose-craft finding restores
    // narrative order and opens Read with Prose pass active and the sample detail shown.
    await page.goto(`/#/worlds/${worldId}/manuscript/c1?view=cards`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: 'Chronological', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Chronological', exact: true })).toHaveAttribute('aria-pressed', 'true')

    await page.getByRole('button', { name: /Continuity Checker/i }).click()
    await expect(checker).toBeVisible({ timeout: 10_000 })
    await expect(checker).toContainText('Ch. 1: 1 dialogue tag', { timeout: 15_000 })
    await expect(checker).toContainText('An adverb on a tag: “said softly”')

    await checker.getByRole('button', { name: 'Go to scene' }).first().click()
    await expect(checker).toHaveCount(0)
    await expect(page.locator('[data-book-scroller]')).toBeVisible({ timeout: 20_000 })
    const prosePassBtn = page.getByRole('button', { name: 'Prose pass', exact: true })
    await expect(prosePassBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 })
    await expect(page.getByText('An adverb on a tag: “said softly”')).toBeVisible({ timeout: 15_000 })
  })
})
