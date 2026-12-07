import { test, expect } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { downloadLibraryBook } from './helpers/library'

test.describe('Reader and mobile polish fixes', () => {
  test.describe.configure({ timeout: 180_000 })
  test.use({ viewport: { width: 390, height: 844 } })

  test('Mobile Reading Mode: Atlas playback preserves saved cursor across reload, caption clears zoom buttons, scrubber stays usable, and In-this-scene button does not cover prose', async ({ page }) => {
    await resetDB(page)
    const worldId = await downloadLibraryBook(page, 'Dracula')
    await settle(page)

    // Advance reading cursor past Ch. 1 using Next moment.
    const nextMoment = page.getByRole('button', { name: 'Next moment', exact: true })
    const cursorPill = page.locator('header button[title]').filter({ hasText: /Ch\./ }).first()
    await expect(cursorPill).toBeVisible({ timeout: 20_000 })
    for (let i = 0; i < 6; i++) {
      await nextMoment.click()
      await settle(page)
      const txt = (await cursorPill.innerText()).trim()
      if (/Ch\.3\b/.test(txt)) break
    }
    const savedPillTitle = (await cursorPill.getAttribute('title')) ?? ''
    expect(savedPillTitle).not.toMatch(/^Ch\.1\b/)

    // Open Maps and start playback.
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await settle(page)
    const bar = page.locator('[data-chapter-bar]')
    await expect(bar).toBeVisible({ timeout: 30_000 })

    const playBtn = bar.getByRole('button', { name: /Play story on the map/i })
    await playBtn.click()

    // While playing on 390px phone:
    // 1. Chapter scrubber keeps usable width (>= 100px, not squeezed to ~40px).
    const stripBox = (await bar.locator('[data-chapter-strip]').first().boundingBox())!
    expect(stripBox.width).toBeGreaterThanOrEqual(100)

    // 2. Narration caption clears Leaflet bottom-right zoom controls.
    const caption = page.locator('[data-story-notes-overlay]')
    await expect(caption).toBeVisible({ timeout: 15_000 })
    const zoom = page.locator('.leaflet-control-zoom')
    await expect(zoom).toBeVisible()
    const capBox = (await caption.boundingBox())!
    const zoomBox = (await zoom.boundingBox())!
    const overlapsZoom = !(
      capBox.x + capBox.width <= zoomBox.x + 1 ||
      zoomBox.x + zoomBox.width <= capBox.x + 1 ||
      capBox.y + capBox.height <= zoomBox.y + 1 ||
      zoomBox.y + zoomBox.height <= capBox.y + 1
    )
    expect(overlapsZoom, `caption (${JSON.stringify(capBox)}) overlapped zoom (${JSON.stringify(zoomBox)})`).toBe(false)

    // 3. Pause on Ch. 1 and reload: reader's saved reading cursor must NOT be rewound to Ch. 1.
    await bar.getByRole('button', { name: 'Pause', exact: true }).click()
    await expect(cursorPill).toHaveAttribute('title', /^Ch\.1\b/)
    await page.reload({ waitUntil: 'load' })
    await settle(page)
    await expect(cursorPill).toHaveAttribute('title', savedPillTitle, { timeout: 20_000 })

    // 4. Open Book (Read view): "Show who is in this scene" lives in the reader chrome,
    //    keeps chrome single-row (< 80px), does not overlap prose, and opens the bottom sheet.
    await page.goto(`/#/worlds/${worldId}/manuscript`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.locator('[data-scene-event-id]').first()).toBeVisible({ timeout: 30_000 })

    const chrome = page.locator('[data-read-chrome]').last()
    await expect(chrome).toBeVisible()
    expect((await chrome.boundingBox())!.height).toBeLessThan(80)

    const sceneBtn = chrome.getByRole('button', { name: 'Show who is in this scene', exact: true })
    await expect(sceneBtn).toBeVisible()
    const btnBox = (await sceneBtn.boundingBox())!
    const scrollerBox = (await page.locator('[data-book-scroller]').first().boundingBox())!
    expect(btnBox.y + btnBox.height).toBeLessThanOrEqual(scrollerBox.y + 1)

    await sceneBtn.click()
    await expect(page.getByRole('dialog', { name: 'In this scene' })).toBeVisible()
  })

  test('Mobile writer: Undo toast clears bottom chapter bar, Binder hides desktop shortcuts, Cast Balance warning icon keeps full size, and dark color-scheme applies', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.stack ?? e.message))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Lantern Phone')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const worldId = page.url().split('/worlds/')[1].split('/')[0]

    // Dark theme sets native color-scheme: dark so checkboxes do not render as harsh white light-mode squares.
    const colorScheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
    expect(colorScheme).toContain('dark')

    // Skip onboarding and seed 1 mentioned-only character + 1 scene.
    await page.getByRole('main').getByRole('button', { name: /Skip/i }).click()
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
      const now = Date.now()
      await db.characters.add({
        id: 'orin', worldId: id, name: 'Captain Orin', aliases: [], description: '',
        portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
      })
      await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
      await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'Harbor', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      await db.events.add({
        id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'Scene 1', description: '', sortOrder: 1,
        tags: [], locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: ['orin'], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
    }, worldId)

    // Dashboard: Cast Balance warning icon beside wrapping "only mentioned, never on-stage" stays >= 9x9px.
    await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
    await settle(page)
    const warnText = page.getByText('only mentioned, never on-stage', { exact: true })
    await expect(warnText).toBeVisible()
    const iconBox = (await warnText.locator('svg').boundingBox())!
    expect(iconBox.width).toBeGreaterThanOrEqual(9)
    expect(iconBox.height).toBeGreaterThanOrEqual(9)

    // Manuscript Cards: mobile Binder drawer hides desktop keyboard shortcuts, and Undo toast sits above chapter bar.
    await page.goto(`/#/worlds/${worldId}/manuscript?view=cards`, { waitUntil: 'load' })
    await settle(page)
    expect(errors, 'unexpected page/console errors').toEqual([])
    await page.getByRole('button', { name: 'Binder', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Close the binder', exact: true })).toBeVisible()
    await expect(page.getByText('In the list: Enter adds a scene below')).toBeHidden()
    await page.getByRole('button', { name: 'Close the binder', exact: true }).click()

    // Trigger a delete toast while the bottom chapter bar is visible.
    const bar = page.locator('[data-chapter-bar]')
    await expect(bar).toBeVisible()
    await page.getByText('Ch. 1 — Harbor').click()
    await page.getByRole('button', { name: /More actions for.*Scene 1/ }).click()
    await page.getByRole('menuitem', { name: 'Delete scene', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Delete/i }).last().click()
    const toast = page.locator('[role="status"]').filter({ hasText: /Deleted scene/i }).first()
    await expect(toast).toBeVisible({ timeout: 10_000 })
    const toastBox = (await toast.boundingBox())!
    const barBox = (await bar.boundingBox())!
    expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(barBox.y + 1)
  })
})
