import { test, expect } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'

test.describe('Blind novelist polish fixes', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Recent changes collapses grouped acts, blank scene hides orphan On the phone heading, and hover NavRail collapses on link click', async ({ page }) => {
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Glass Harbor')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)

    // 1. Start writing -> Page opens with 0 characters in the world.
    await page.getByRole('button', { name: 'Start writing' }).click()
    await settle(page)
    await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })

    // No orphan "On the phone" heading when the world has 0 characters.
    await expect(page.getByText('On the phone', { exact: true })).toHaveCount(0)

    // 2. Open Recent changes -> Start writing (3 grouped writes) appears ONCE, not 3 duplicate rows.
    await page.getByRole('button', { name: 'Recent changes', exact: true }).click()
    const history = page.getByRole('dialog', { name: 'Recent changes' })
    await expect(history).toBeVisible()
    await expect(history.locator('li')).toHaveCount(1)
    await expect(history.locator('li').first()).toContainText('Start writing')
    await expect(history.getByText(/Only the newest change can be undone/i)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(history).toBeHidden()

    // 3. Hover unpinned NavRail -> expands -> clicking Characters collapses it immediately.
    const rail = page.getByRole('navigation', { name: 'Main navigation' })
    const collapsedWidth = (await rail.boundingBox())!.width
    expect(collapsedWidth).toBeLessThan(70)
    await rail.hover()
    await expect.poll(async () => (await rail.boundingBox())!.width).toBeGreaterThan(150)

    await rail.getByRole('link', { name: 'Characters' }).click()
    await settle(page)
    await expect(page.getByRole('heading', { name: 'Characters' })).toBeVisible()
    await expect.poll(async () => (await rail.boundingBox())!.width).toBeLessThan(70)

    // 4. Bulk AI section import (2 characters) appears ONCE in Recent changes above Start writing.
    await page.getByRole('button', { name: 'Generate with AI' }).click()
    const charDialog = page.getByRole('dialog')
    await charDialog.getByLabel('characters JSON').fill(JSON.stringify({
      characters: [
        { name: 'Sera Vane', description: 'Harbor watch.' },
        { name: 'Bram Mercer', description: 'Ferryman.' },
      ],
    }))
    await charDialog.getByRole('button', { name: 'Add characters' }).click()
    await expect(charDialog.getByRole('status')).toContainText('Added 2 characters')
    await charDialog.getByRole('button', { name: 'Done' }).click()
    await expect(charDialog).toHaveCount(0)

    await page.getByRole('button', { name: 'Recent changes', exact: true }).click()
    await expect(history).toBeVisible()
    await expect(history.locator('li')).toHaveCount(2)
    await expect(history.locator('li').nth(0)).toContainText('Imported 2 characters')
    await expect(history.locator('li').nth(1)).toContainText('Start writing')
    await expect(history.getByText(/Only the newest change can be undone/i)).toBeVisible()
  })

  test('Mobile Dashboard (390×844) wraps Suggested next steps banners cleanly without ellipsis truncation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Mobile Nudge World')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const worldId = page.url().split('/worlds/')[1].split('/')[0]

    // Skip onboarding so Dashboard renders with Suggested next steps, and seed a long dead-in-cast continuity warning.
    await page.getByRole('main').getByRole('button', { name: /Skip/i }).click()
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
      const now = Date.now()
      await db.characters.add({
        id: 'bram', worldId: id, name: 'Bram Mercer', aliases: [], description: '',
        portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
      })
      await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
      await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'Harbor', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      await db.events.add({
        id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'The Storm', description: '', sortOrder: 1,
        tags: [], locationMarkerId: null, involvedCharacterIds: ['bram'], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      await db.events.add({
        id: 'e2', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'The Lantern Pier', description: '', sortOrder: 2,
        tags: [], locationMarkerId: null, involvedCharacterIds: ['bram'], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      await db.characterSnapshots.add({
        id: 's1', worldId: id, characterId: 'bram', eventId: 'e1', sortKey: 1.000001,
        isAlive: false, currentLocationMarkerId: null, currentMapLayerId: null,
        inventoryItemIds: [], inventoryNotes: '', statusNotes: '', createdAt: now, updatedAt: now,
      })
    }, worldId)

    await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
    await settle(page)

    const suggestions = page.getByRole('region', { name: 'Suggested next steps' })
    await expect(suggestions).toBeVisible()
    const warning = suggestions.getByText('Bram Mercer is in the cast of “The Lantern Pier” after dying', { exact: true })
    await expect(warning).toBeVisible()

    // Full text must not be clipped via horizontal overflow / text-overflow: ellipsis on 390px phone.
    const metrics = await warning.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflowX: getComputedStyle(el).overflowX,
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
    }))
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1)
    expect(metrics.docOverflow).toBeLessThanOrEqual(0)
  })
})
