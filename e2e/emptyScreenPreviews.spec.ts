import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide } from './helpers/nav'
import { settle } from './helpers/settle'

/**
 * Static mini-previews on empty secondary Story tools screens:
 *
 * - Every empty Story tools screen shows a decorative, non-interactive
 *   miniature preview (`data-empty-preview="<kind>"`, `aria-hidden="true"`)
 *   with visible geometry alongside its existing title and call to action.
 * - Search "No matches" empty states on populated screens do NOT show the
 *   empty-screen miniature.
 * - Reading Mode suppresses the authoring miniature on empty screens.
 * - On a phone viewport (`390×780`), the miniature fits without horizontal overflow.
 */

const SECONDARY_SCREENS: ReadonlyArray<{ route: string; kind: string }> = [
  { route: 'calendar', kind: 'calendar' },
  { route: 'structure', kind: 'structure' },
  { route: 'items', kind: 'items' },
  { route: 'relationships', kind: 'relations' },
  { route: 'family', kind: 'family' },
  { route: 'arc', kind: 'arc' },
  { route: 'lore', kind: 'lore' },
  { route: 'factions', kind: 'factions' },
  { route: 'knowledge', kind: 'knowledge' },
  { route: 'research', kind: 'research' },
]

async function createBlankWorld(page: Page, name = 'Preview World'): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  return worldId
}

test.describe('Static mini-previews on empty secondary screens', () => {
  test.describe.configure({ timeout: 180_000 })

  test('every empty Story tools screen renders its decorative miniature preview without breaking Search "No matches"', async ({ page }) => {
    const worldId = await createBlankWorld(page)

    for (const { route, kind } of SECONDARY_SCREENS) {
      await page.goto(`/#/worlds/${worldId}/${route}`, { waitUntil: 'load' })
      await settle(page)
      const preview = page.locator(`[data-empty-preview="${kind}"]`)
      await expect(preview, `/${route} should show ${kind} preview`).toBeVisible({ timeout: 15_000 })
      await expect(preview).toHaveAttribute('aria-hidden', 'true')
      // Rendered geometry check: proves the miniature actually paints rather than collapsing to 0×0.
      const box = await preview.boundingBox()
      expect(box && box.width > 120 && box.height > 60, `/${route} preview box: ${JSON.stringify(box)}`).toBe(true)
      // Strictly decorative: zero interactive elements inside the preview.
      await expect(preview.locator('button, a, input, select, textarea')).toHaveCount(0)
    }

    // Populate one item and search for a non-matching term: "No matches" must NOT show the empty-screen preview.
    await page.goto(`/#/worlds/${worldId}/items`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.locator('[data-empty-preview="items"]')).toBeVisible()
    await page.getByRole('button', { name: 'Add Item' }).first().click()
    await page.getByPlaceholder('Item name').fill('Brass Compass')
    await page.getByRole('button', { name: 'Add Item' }).last().click()
    await expect(page.getByText('Brass Compass').first()).toBeVisible()
    await expect(page.locator('[data-empty-preview="items"]')).toHaveCount(0)

    await page.getByLabel('Search items').fill('zzzz-no-match')
    await expect(page.getByText('No matches')).toBeVisible()
    await expect(page.locator('[data-empty-preview="items"]')).toHaveCount(0)
  })

  test('Reading Mode suppresses authoring previews and phone viewports fit without overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 })
    const worldId = await createBlankWorld(page, 'Phone Preview World')

    await page.goto(`/#/worlds/${worldId}/calendar`, { waitUntil: 'load' })
    await settle(page)
    const preview = page.locator('[data-empty-preview="calendar"]')
    await expect(preview).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(overflow).toBe(false)

    // Switch world into Reading Mode: empty screens like Family and Lore drop the authoring preview.
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { update: (k: string, v: unknown) => Promise<unknown> } }
      await db.worlds.update(id, { readingMode: true })
    }, worldId)

    await page.goto(`/#/worlds/${worldId}/family`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByText('No family yet')).toBeVisible()
    await expect(page.locator('[data-empty-preview="family"]')).toHaveCount(0)

    await page.goto(`/#/worlds/${worldId}/lore`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByText('No lore pages yet')).toBeVisible()
    await expect(page.locator('[data-empty-preview="lore"]')).toHaveCount(0)
  })
})
