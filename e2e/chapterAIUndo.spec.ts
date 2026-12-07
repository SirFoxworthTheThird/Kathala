import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide, onCards } from './helpers/nav'
import { settle } from './helpers/settle'

/**
 * Reviewed AI chapter diff applied as ordinary journalled edits:
 *
 * - Importing a new chapter via Generate with AI keeps prior Undo history
 *   intact (no `markJournalDiscontinuity`), records one named undoable step,
 *   and reverses cleanly on Undo (and returns on Redo).
 * - Updating an existing chapter via Generate with AI shows the diff summary
 *   in Review, replaces the chapter's scenes, and restores the previous
 *   chapter title and scenes in one Undo click.
 */

async function seedWorldWithHistory(page: Page): Promise<{ worldId: string; timelineId: string; chapterId: string; charId: string }> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('AI Undo World')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)

  // Create a character via the UI so there is a real journalled edit on the Undo stack before AI import.
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Characters' }).click()
  await page.getByRole('button', { name: 'Add Character' }).first().click()
  await page.getByLabel(/^Name/i).fill('Alice')
  await page.getByRole('button', { name: 'Add Character' }).last().click()
  await expect(page.getByText('Alice')).toBeVisible({ timeout: 15_000 })

  // Create a timeline + Ch. 1 via Manuscript UI (so everything is journalled cleanly).
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Manuscript' }).click()
  await onCards(page)
  await page.getByRole('button', { name: 'Create Timeline' }).click()
  await page.getByRole('button', { name: 'Add Chapter' }).first().click()
  await page.getByPlaceholder('Chapter title').fill('Original Dawn')
  await page.getByRole('button', { name: 'Add Chapter' }).last().click()
  await expect(page.getByText('Original Dawn').first()).toBeVisible({ timeout: 15_000 })

  // Read IDs from IndexedDB to construct valid AI JSON payloads.
  const ids = await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as {
      timelines: { where: (k: string) => { equals: (v: string) => { first: () => Promise<{ id: string }> } } }
      chapters: { where: (k: string) => { equals: (v: string) => { first: () => Promise<{ id: string }> } } }
      characters: { where: (k: string) => { equals: (v: string) => { first: () => Promise<{ id: string }> } } }
    }
    const tl = await db.timelines.where('worldId').equals(id).first()
    const ch = await db.chapters.where('worldId').equals(id).first()
    const c = await db.characters.where('worldId').equals(id).first()
    return { timelineId: tl.id, chapterId: ch.id, charId: c.id }
  }, worldId)

  return { worldId, ...ids }
}

test.describe('Reviewed AI chapter import preserves Undo', () => {
  test.describe.configure({ timeout: 180_000 })

  test('New Chapter import and Update Existing are each one undoable step and preserve prior Undo history', async ({ page }) => {
    const { worldId, timelineId, chapterId, charId } = await seedWorldWithHistory(page)
    const now = Date.now()

    // 1. Open Generate with AI -> New Chapter -> Paste JSON -> Review -> Import Chapter
    await page.getByRole('button', { name: /Generate with AI/i }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: /Next/i }).click()

    const newChapterJson = JSON.stringify({
      chapter: {
        id: 'ai-ch-2',
        worldId,
        timelineId,
        number: 2,
        title: 'The Crossing',
        synopsis: 'Alice crosses the bridge.',
        notes: '',
        wordGoal: null,
        createdAt: now,
        updatedAt: now,
      },
      events: [
        {
          id: 'ai-ev-2a',
          worldId,
          chapterId: 'ai-ch-2',
          timelineId,
          title: 'Bridge at Dusk',
          description: 'Alice crosses alone.',
          locationMarkerId: null,
          involvedCharacterIds: [charId],
          mentionedCharacterIds: [],
          involvedItemIds: [],
          tags: [],
          sortOrder: 0,
          travelDays: null,
          inWorldTime: null,
          tension: 4,
          structureBeat: null,
          status: 'draft',
          povCharacterId: charId,
          isFlashback: false,
          threadIds: [],
          createdAt: now,
          updatedAt: now,
        },
      ],
      characterSnapshots: [
        {
          id: 'ai-snap-2a',
          worldId,
          characterId: charId,
          eventId: 'ai-ev-2a',
          isAlive: true,
          currentLocationMarkerId: null,
          currentMapLayerId: null,
          inventoryItemIds: [],
          inventoryNotes: '',
          statusNotes: 'On the bridge',
          travelModeId: null,
          sortKey: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      relationshipSnapshots: [],
    })

    await dialog.locator('textarea').fill(newChapterJson)
    await dialog.getByRole('button', { name: 'Preview' }).click()
    await expect(dialog.getByText('Applied as one undoable edit — your Undo history stays intact.')).toBeVisible()
    await dialog.getByRole('button', { name: 'Import Chapter' }).click()
    await expect(dialog).toHaveCount(0, { timeout: 15_000 })

    // Verify new chapter landed AND top-bar Undo button is enabled (NOT cleared!).
    const main = page.getByRole('main')
    await expect(main.getByText('The Crossing').first()).toBeVisible({ timeout: 15_000 })
    const undoBtn = page.getByRole('button', { name: /^Undo/ })
    await expect(undoBtn).toBeEnabled()

    // 2. Click Undo once -> imported chapter disappears; Ch. 1 (Original Dawn) stays AND Undo is STILL enabled for earlier edits!
    await undoBtn.click()
    await settle(page)
    await page.goto(`/#/worlds/${worldId}/manuscript?view=cards`, { waitUntil: 'load' })
    await settle(page)
    await expect(main.getByText('The Crossing')).toHaveCount(0)
    await expect(main.getByText('Original Dawn').first()).toBeVisible()
    await expect(undoBtn).toBeEnabled()

    // 3. Click Redo once -> imported chapter comes back!
    const redoBtn = page.getByRole('button', { name: /^Redo/ })
    await expect(redoBtn).toBeEnabled()
    await redoBtn.click()
    await expect(main.getByText('The Crossing').first()).toBeVisible({ timeout: 15_000 })

    // 4. Now test Update Existing on Chapter 1 ("Original Dawn" -> "Rewritten Dawn") and verify Undo restores "Original Dawn"!
    await page.getByRole('button', { name: /Generate with AI/i }).click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Update Existing' }).click()
    await dialog.getByRole('button', { name: /Select chapter to rewrite/i }).click()
    await page.getByRole('option', { name: /Original Dawn/ }).click()
    await dialog.getByRole('button', { name: /Next/i }).click()

    const updateChapterJson = JSON.stringify({
      chapter: {
        id: chapterId,
        worldId,
        timelineId,
        number: 1,
        title: 'Rewritten Dawn',
        synopsis: 'Updated opening.',
        notes: '',
        wordGoal: null,
        createdAt: now,
        updatedAt: now,
      },
      events: [
        {
          id: 'ai-ev-1-new',
          worldId,
          chapterId,
          timelineId,
          title: 'New Opening Scene',
          description: 'Rewritten scene.',
          locationMarkerId: null,
          involvedCharacterIds: [charId],
          mentionedCharacterIds: [],
          involvedItemIds: [],
          tags: [],
          sortOrder: 0,
          travelDays: null,
          inWorldTime: null,
          tension: 3,
          structureBeat: null,
          status: 'draft',
          povCharacterId: null,
          isFlashback: false,
          threadIds: [],
          createdAt: now,
          updatedAt: now,
        },
      ],
      characterSnapshots: [],
      relationshipSnapshots: [],
    })

    await dialog.locator('textarea').fill(updateChapterJson)
    await dialog.getByRole('button', { name: 'Preview' }).click()
    await expect(dialog.getByText(/Replaces “Original Dawn”.*undoable in one step/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Update Chapter' }).click()
    await expect(dialog).toHaveCount(0, { timeout: 15_000 })

    await page.goto(`/#/worlds/${worldId}/manuscript?view=cards`, { waitUntil: 'load' })
    await settle(page)
    await expect(main.getByText('Rewritten Dawn').first()).toBeVisible({ timeout: 15_000 })
    await expect(main.getByText('Original Dawn')).toHaveCount(0)

    // Single Undo restores "Original Dawn"!
    await expect(undoBtn).toBeEnabled()
    await undoBtn.click()
    await expect(main.getByText('Original Dawn').first()).toBeVisible({ timeout: 15_000 })
    await expect(main.getByText('Rewritten Dawn')).toHaveCount(0)
  })
})
