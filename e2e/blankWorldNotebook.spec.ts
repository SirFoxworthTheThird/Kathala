import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'

/**
 * Blank-world notebook opening reconciled with the first-run guide:
 *
 * - Step 1 of the first-run guide keeps the 4-step path (`Create and continue`)
 *   and offers `Start writing` right beside it to jump straight onto a blank
 *   Page in Chapter 1, with the time cursor set to the opening scene and the
 *   guide marked done so it never reappears on Dashboard or after reload.
 * - Any timeline/scene name already typed into Step 1 is preserved when
 *   clicking `Start writing`.
 * - Skipping the guide (or jumping to Manuscript with 0 timelines) also offers
 *   `Start writing` beside `Create Timeline` on the empty Manuscript screen.
 */

async function createBlankWorld(page: Page, name: string): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await expect(page.getByRole('heading', { name: 'Your story begins with a moment' }))
    .toBeVisible({ timeout: 30_000 })
  return worldId
}

test.describe('Blank-world notebook opening', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Start writing from Step 1 opens the Page ready to type, sets the time cursor, and marks the guide done', async ({ page }) => {
    const worldId = await createBlankWorld(page, 'Notebook World')

    await page.getByRole('button', { name: 'Start writing' }).click()
    await expect(page).toHaveURL(new RegExp(`#/worlds/${worldId}/manuscript/`), { timeout: 15_000 })

    // Page editor mounts, receives focus, and accepts prose immediately.
    const editor = page.locator('.cm-content[contenteditable="true"]')
    await expect(editor).toBeVisible({ timeout: 15_000 })
    await expect(editor).toBeFocused({ timeout: 10_000 })
    await page.keyboard.type('The lighthouse lamp flickered once.')
    await expect(editor).toContainText('The lighthouse lamp flickered once.')

    // Time cursor in the top bar is parked on Scene 1 (not "All chapters").
    await expect(page.getByRole('banner')).toContainText('Scene 1')

    // Returning to Dashboard (and reloading) shows the Dashboard — never re-summons the first-run guide.
    await page.goto(`/#/worlds/${worldId}`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('heading', { name: 'Notebook World' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('navigation', { name: 'Wizard progress' })).toHaveCount(0)

    await page.reload({ waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('heading', { name: 'Notebook World' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('navigation', { name: 'Wizard progress' })).toHaveCount(0)
  })

  test('Start writing from Step 1 preserves any timeline and scene names already typed', async ({ page }) => {
    const worldId = await createBlankWorld(page, 'Custom Notebook')

    await page.getByLabel('Timeline name').fill('The Iron Coast')
    await page.getByLabel('The first scene').fill('Fog on the Pier')
    await page.getByRole('button', { name: 'Start writing' }).click()

    await expect(page).toHaveURL(new RegExp(`#/worlds/${worldId}/manuscript/`), { timeout: 15_000 })
    await expect(page.locator('.cm-content[contenteditable="true"]')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('banner')).toContainText('Fog on the Pier')

    const stored = await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as {
        timelines: { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<{ name: string }[]> } } }
        events: { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<{ title: string }[]> } } }
      }
      return {
        timelines: (await db.timelines.where('worldId').equals(id).toArray()).map((t) => t.name),
        events: (await db.events.where('worldId').equals(id).toArray()).map((e) => e.title),
      }
    }, worldId)
    expect(stored).toEqual({ timelines: ['The Iron Coast'], events: ['Fog on the Pier'] })
  })

  test('Start writing from an empty Manuscript after skipping the guide opens the blank Page directly', async ({ page }) => {
    const worldId = await createBlankWorld(page, 'Skipped Guide World')

    await page.getByRole('button', { name: /Skip and explore on my own/ }).click()
    await expect(page.getByRole('heading', { name: 'Skipped Guide World' })).toBeVisible({ timeout: 15_000 })

    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Manuscript' }).click()
    await expect(page.getByText('No timeline yet')).toBeVisible({ timeout: 15_000 })

    // Both Create Timeline (legacy empty-timeline path) and Start writing (direct blank page) are present.
    await expect(page.getByRole('button', { name: 'Create Timeline' })).toBeVisible()
    await page.getByRole('button', { name: 'Start writing' }).click()

    await expect(page).toHaveURL(new RegExp(`#/worlds/${worldId}/manuscript/`), { timeout: 15_000 })
    const editor = page.locator('.cm-content[contenteditable="true"]')
    await expect(editor).toBeVisible({ timeout: 15_000 })
    await expect(editor).toBeFocused({ timeout: 10_000 })
    await expect(page.getByRole('banner')).toContainText('Scene 1')
  })
})
