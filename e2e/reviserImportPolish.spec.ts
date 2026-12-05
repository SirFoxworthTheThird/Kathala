import { test, expect } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'

const LONG_CH_TITLE = 'The Very Long Night at the Eastern Lighthouse on the Northern Coast'
const SAMPLE_MD = [
  '# The Salt Clock',
  '',
  '## Chapter 1: Low Tide',
  '',
  'Mara Vance held her silver compass above the harbor railing while the tide turned.',
  '',
  '## Chapter 2: The Glass Ledger',
  '',
  'She weighed the ledger down with the same silver compass before the clerk returned.',
  '',
  `## Chapter 3: ${LONG_CH_TITLE}`,
  '',
  'By midnight the silver compass needle spun wildly inside the lantern room.',
].join('\n')

test.describe('Manuscript importer and reviser polish fixes', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Import Manuscript starts a fresh history, Search shows chapter context on scene hits, Cards keeps chapter icons inline, and Undo/Redo clears stale delete toasts', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await resetDB(page)

    // 1. Import a 3-chapter markdown manuscript via the UI.
    await page.getByRole('button', { name: 'Import Manuscript' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Manuscript text').fill(SAMPLE_MD)
    await dialog.getByRole('button', { name: /Import 3 chapters/i }).click()
    await expect(page).toHaveURL(/#\/worlds\//)
    await settle(page)

    // Fresh undo history: top-bar Undo is disabled and Recent changes has 0 entries.
    await expect(page.getByRole('button', { name: 'Nothing to undo', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Recent changes', exact: true }).click()
    const history = page.getByRole('dialog', { name: 'Recent changes' })
    await expect(history).toBeVisible()
    await expect(history.locator('li')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(history).toBeHidden()

    // 2. Global Search (Ctrl+K) distinguishes identically named Scene 1 hits by chapter context
    //    and bounds long chapter titles on narrow viewports so scene labels stay visible.
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    const searchBox = page.getByPlaceholder(/^Search /)
    await expect(searchBox).toBeVisible()
    await searchBox.fill('silver compass')
    const metas = page.locator('[data-search-result-meta]')
    await expect(metas).toHaveCount(3)
    expect((await metas.allTextContents()).map((s) => s.trim()).sort()).toEqual([
      'Ch. 1 · Low Tide',
      'Ch. 2 · The Glass Ledger',
      `Ch. 3 · ${LONG_CH_TITLE}`,
    ])
    const longRow = page.locator('button[data-idx]').filter({ hasText: LONG_CH_TITLE }).first()
    const rowBox = (await longRow.boundingBox())!
    const labelBox = (await longRow.locator('[data-search-result-label]').boundingBox())!
    const metaBox = (await longRow.locator('[data-search-result-meta]').boundingBox())!
    expect(labelBox.width, 'scene label remains visible beside a long chapter title').toBeGreaterThanOrEqual(36)
    expect(metaBox.x + metaBox.width, 'chapter metadata stays inside the result row').toBeLessThanOrEqual(rowBox.x + rowBox.width + 1)
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 1280, height: 800 })

    // 3. Cards view with Binder and Chapter 1 panel open keeps Ch. 2 title on the same row as its icons.
    const worldId = page.url().split('/worlds/')[1].split('/')[0]
    await page.goto(`/#/worlds/${worldId}/manuscript?view=cards`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: 'Open chapter detail — Ch. 1', exact: true }).click()
    await settle(page)

    const ch2Btn = page.getByRole('button', { name: /Ch\. 2 — The Glass Ledger/ })
    await expect(ch2Btn).toBeVisible()
    const iconBox = (await ch2Btn.locator('svg').first().boundingBox())!
    const titleBox = (await ch2Btn.getByText('Ch. 2 — The Glass Ledger').boundingBox())!
    expect(Math.abs(titleBox.y - iconBox.y), `title wrapped below icon: title=${titleBox.y}, icon=${iconBox.y}`).toBeLessThan(12)

    // 4. Delete a scene -> delete toast appears -> Undo -> Redo -> Undo dismisses stale delete toast and doesn't stack.
    // (Ch. 1 is already expanded after opening its chapter detail panel above.)
    await page.getByRole('button', { name: /More actions for.*Scene 1/ }).first().click()
    await page.getByRole('menuitem', { name: 'Delete scene', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Delete/i }).last().click()

    const toastRegion = page.locator('[role="status"]').filter({ hasText: /Deleted scene/i }).first()
    await expect(toastRegion).toBeVisible({ timeout: 10_000 })

    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    await expect(page.getByText(/Undid:/)).toBeVisible()
    await expect(page.locator('[role="status"]').getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    await expect(page.getByText(/Redid:/)).toBeVisible()

    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    await expect(page.getByText(/Undid:/)).toBeVisible()
    // Exactly one toast row inside the Toaster container — no stacked duplicates, no stale Undo action.
    const toastRows = page.locator('[role="status"] button[aria-label="Dismiss"]')
    await expect(toastRows).toHaveCount(1)
  })

  test('Scene Wrap-up distinguishes unselected suggested cast chips and shows an inline hint for unrecognized timing text', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Wrap Up Polish')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const worldId = page.url().split('/worlds/')[1].split('/')[0]

    const longProse = 'Mara Vance checked the lantern glass three times before stepping onto the wet pier, listening to the harbor bell ring through the dense salt fog across the dark water.'
    await page.evaluate(async ([id, prose]) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
      const now = Date.now()
      await db.characters.add({
        id: 'mara', worldId: id, name: 'Mara Vance', aliases: [], description: '',
        portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
      })
      await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
      await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'Harbor', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      await db.events.add({
        id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'Pier Watch', description: '', sortOrder: 1,
        tags: [], locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      await db.events.add({
        id: 'e2', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'Next Scene', description: '', sortOrder: 2,
        tags: [], locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      await db.sceneTexts.add({ id: 'st1', worldId: id, eventId: 'e1', text: prose, wordCount: 30, updatedAt: now })
      await db.sceneTexts.add({ id: 'st2', worldId: id, eventId: 'e2', text: 'Second scene opening line.', wordCount: 4, updatedAt: now })
    }, [worldId, longProse] as const)

    await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })

    // Place caret in Scene 1 prose then move to Scene 2 prose to trigger Wrap up "Pier Watch".
    await page.locator('.cm-line', { hasText: 'Mara Vance checked' }).first().click()
    await page.locator('.cm-line', { hasText: 'Second scene opening line.' }).first().click()

    const card = page.getByRole('region', { name: 'Scene wrap-up' })
    await expect(card).toBeVisible({ timeout: 10_000 })

    const maraChip = card.getByRole('button', { name: 'Mara Vance' })
    await expect(maraChip).toHaveAttribute('aria-pressed', 'false')
    const borderStyle = await maraChip.evaluate((el) => getComputedStyle(el).borderTopStyle)
    expect(borderStyle).toBe('dashed')
    await expect(card.getByRole('button', { name: 'Add to header' })).toBeDisabled()

    // Unrecognized timing text shows inline format guidance instead of failing silently.
    const timing = card.getByLabel('Scene timing')
    await timing.fill('same night')
    await expect(card.getByText(/Unrecognized timing/i)).toBeVisible()
    await expect(card.getByRole('button', { name: 'Add to header' })).toBeDisabled()

    // Recognized timing clears the hint and enables Add to header.
    await timing.fill('+1 day')
    await expect(card.getByText(/Unrecognized timing/i)).toHaveCount(0)
    await expect(card.getByRole('button', { name: 'Add to header' })).toBeEnabled()
  })
})
