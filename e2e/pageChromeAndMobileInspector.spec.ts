import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { dismissFirstRunGuide } from './helpers/nav'

async function seedBook(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Salt Clock')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
    const now = Date.now()
    await db.characters.add({
      id: 'mara', worldId: id, name: 'Mara Vance', aliases: [], description: '',
      portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
    })
    await db.timelines.add({ id: 'tl', worldId: id, name: 'Main Timeline', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
    for (let n = 1; n <= 4; n++) {
      const cid = `c${n}`
      await db.chapters.add({ id: cid, worldId: id, timelineId: 'tl', number: n, title: `Chapter ${n}`, synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      const eid = `e${n}`
      await db.events.add({
        id: eid, worldId: id, chapterId: cid, timelineId: 'tl', title: `Scene ${n}`, description: '', sortOrder: 1,
        tags: [], locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      await db.sceneTexts.add({
        id: `t${n}`, worldId: id, eventId: eid,
        text: `The harbor bell sounded across the dark water in chapter ${n}.`,
        wordCount: 11, updatedAt: now,
      })
    }
  }, worldId)
  return worldId
}

test.describe('Desktop Page chrome compaction and mobile whole-book Scene Inspector', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Desktop Page (1280×800) keeps Manuscript header compact (2 rows) and hints single-line so prose starts high on screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const worldId = await seedBook(page)

    await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })

    const header = page.locator('[data-manuscript-header]')
    await expect(header).toBeVisible()
    const headerBox = (await header.boundingBox())!
    // Previously wrapped onto 4 rows (~176px); compact header stays <= 96px (2 crisp rows).
    expect(headerBox.height, `manuscript header height was ${headerBox.height}px`).toBeLessThanOrEqual(96)

    // Row 1: Goal input stays inline with Layout group rather than wrapping onto its own orphan row.
    const layoutBox = (await header.getByRole('group', { name: 'Layout' }).boundingBox())!
    const goalBox = (await header.getByLabel('Word goal for the book').boundingBox())!
    expect(Math.abs(goalBox.y - layoutBox.y), `Goal wrapped below Layout: goal=${goalBox.y}, layout=${layoutBox.y}`).toBeLessThan(16)

    // Row 2: All 8 book tools stay on one horizontal row from Find & replace through Add Chapter.
    const findBox = (await header.getByRole('button', { name: 'Find & replace' }).boundingBox())!
    const addChBox = (await header.getByRole('button', { name: 'Add Chapter' }).boundingBox())!
    expect(Math.abs(addChBox.y - findBox.y), `Add Chapter wrapped below Find & replace: addCh=${addChBox.y}, find=${findBox.y}`).toBeLessThan(12)

    // DraftBook hint strip stays single-line (no 2-line shortcut wrap at 1280px).
    const hints = page.getByText('@ names someone · @@ says who is here')
    await expect(hints).toBeVisible()
    const hintBox = (await hints.boundingBox())!
    expect(hintBox.height, `hint strip wrapped to ${hintBox.height}px`).toBeLessThan(24)

    // Prose editor starts well above y=195 (reclaiming ~140px+ compared to the old 6-row chrome).
    const editorBox = (await page.locator('.cm-editor').boundingBox())!
    expect(editorBox.y, `editor started at y=${editorBox.y}`).toBeLessThan(195)
  })

  test('Mobile whole-book Page (390×844) exposes the Ch. 1 Scene Inspector button immediately before tapping prose', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const worldId = await seedBook(page)

    // Land directly on /manuscript?view=page (whole book, no :chapterId in URL, cursor null).
    await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })

    // Header stays single-row and exposes Ch. 1 immediately.
    const editorBox = (await page.locator('.cm-editor').boundingBox())!
    expect(editorBox.y).toBeLessThan(160)

    const chBtn = page.getByRole('main').getByRole('button', { name: 'Ch. 1', exact: true })
    await expect(chBtn).toBeVisible()
    await chBtn.click()

    const sheet = page.getByRole('dialog', { name: 'The open chapter' })
    await expect(sheet).toBeVisible()
    const thisScene = sheet.getByRole('region', { name: 'This scene' })
    await expect(thisScene).toBeVisible()
    await expect(thisScene.getByRole('heading')).toHaveText('Scene 1')

    // Editing scene status from the mobile whole-book Page inspector persists cleanly.
    await thisScene.getByRole('button', { name: 'Revised', exact: true }).click()
    await expect.poll(async () => page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { events: { get: (id: string) => Promise<{ status: string }> } }
      return (await db.events.get('e1')).status
    }), { timeout: 10_000 }).toBe('revised')
  })
})
