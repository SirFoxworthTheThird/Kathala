import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'

/**
 * HB-9 asked for folding when World settings were eleven sections in one
 * scroll. They are a page per group now (docs/records/settings-plan.md), and
 * only the sections of the two groups that still run past two screens on a
 * phone fold: This book and Story tools. `settingsPages.spec.ts` holds that the
 * other groups' headings are not controls.
 *
 * Sections stay **expanded by default** on purpose. Several reading-mode tests
 * check that a section is *gone*; a section merely shut would satisfy them, and
 * those assertions would quietly stop meaning anything.
 */

const continuity = (page: Page) => page.getByRole('button', { name: 'Continuity', exact: true })
/** The Continuity section's own control, standing for "its body is on screen". */
const continuityBody = (page: Page) => page.getByLabel('Warn when a character’s state is not said for')

async function newWorld(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Folded')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  return page.url().split('/worlds/')[1].split('/')[0]
}

test.describe('World settings sections fold', () => {
  test.describe.configure({ timeout: 300_000 })

  test('a heading folds its own section, and the state outlives a reload', async ({ page }) => {
    const worldId = await newWorld(page)
    await page.goto(`/#/worlds/${worldId}/settings/story`, { waitUntil: 'load' })

    // Open to begin with — the default, and the presence half of everything below.
    await expect(continuity(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(continuityBody(page)).toBeVisible()

    await continuity(page).click()
    await expect(continuity(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(continuityBody(page)).toHaveCount(0)

    /*
      `page.reload()`, not `page.goto` to the same URL. On a hash router that
      goto is a hash change in the same document, so React state survives it and
      the assertion below passed with persistence deliberately removed — a
      vacuous test, caught by mutating the code it was supposed to guard.
    */
    await page.reload({ waitUntil: 'load' })
    await expect(continuity(page)).toBeVisible()
    await expect(continuity(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(continuityBody(page)).toHaveCount(0)

    // And it opens again.
    await continuity(page).click()
    await expect(continuityBody(page)).toBeVisible()
  })

  test('a link to a folded section opens it on the way', async ({ page }) => {
    const worldId = await newWorld(page)
    await page.goto(`/#/worlds/${worldId}/settings/book`, { waitUntil: 'load' })
    const calendar = page.getByRole('button', { name: 'Calendar', exact: true })
    await calendar.click()
    await expect(calendar).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('button', { name: 'Enable calendar' })).toHaveCount(0)

    // The Calendar screen's way to set one up names the section.
    await page.goto(`/#/worlds/${worldId}/calendar`, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Set it up in World settings' }).click()
    await expect(page).toHaveURL(/\/settings\/book$/)
    await expect(calendar).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('main').getByRole('button', { name: 'Enable calendar' })).toBeVisible()
  })
})
