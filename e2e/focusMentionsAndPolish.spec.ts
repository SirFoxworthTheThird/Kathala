import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'

const MANUSCRIPT = [
  '# The Salt-Glass Archive',
  '',
  '## Chapter 1: Low Water',
  '',
  'Maren Voss set her lantern beside the ledger.',
].join('\n')

async function importAndOpenPage(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'Import Manuscript' }).first().click()
  await page.getByLabel('Manuscript text').fill(MANUSCRIPT)
  await page.getByRole('button', { name: /^Import/ }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await page.goto(`/#/worlds/${worldId}/manuscript`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Page', exact: true }).click()
  await expect(page.locator('.cm-content')).toContainText('Maren Voss set her lantern beside the ledger.')
  return worldId
}

test('Focus mode supports @ and @@ mention autocomplete, and first Escape only closes the menu', async ({ page }) => {
  const worldId = await importAndOpenPage(page)

  // Add a character so autocomplete has an existing match.
  await page.goto(`/#/worlds/${worldId}/characters`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Add Character' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('input').first().fill('Tomas Hale')
  await dialog.getByRole('button', { name: /create|add|save/i }).last().click()
  await expect(page.getByRole('main')).toContainText('Tomas Hale')

  // Return to Page and enter Focus mode.
  await page.goto(`/#/worlds/${worldId}/manuscript`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Page', exact: true }).click()
  const editor = page.locator('.cm-content')
  await expect(editor).toContainText('Maren Voss set her lantern beside the ledger.')
  await editor.click()
  await page.getByRole('button', { name: 'Focus', exact: true }).click()

  const overlay = page.locator('[data-focus-mode]')
  await expect(overlay).toBeVisible()
  const ta = overlay.locator('textarea')

  // Type @Tom -> autocomplete appears cleanly above Focus mode.
  await ta.type(' @Tom')
  const option = overlay.getByRole('button', { name: /Tomas Hale/ })
  await expect(option).toBeVisible()

  // First Escape closes only the mention menu, leaving Focus mode open.
  await page.keyboard.press('Escape')
  await expect(option).toHaveCount(0)
  await expect(overlay).toBeVisible()

  // Retype @Tom and press Enter to insert plain prose without raw '@'.
  await ta.press('Backspace')
  await ta.type('m')
  await expect(option).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(option).toHaveCount(0)
  await expect(ta).toHaveValue(/Tomas Hale\s*$/)
  await expect(ta).not.toHaveValue(/@Tom/)

  // Second Escape (with no menu open) exits Focus mode.
  await page.keyboard.press('Escape')
  await expect(overlay).toHaveCount(0)

  // The @ mention recorded Tomas Hale as mentioned on this scene.
  await page.goto(`/#/worlds/${worldId}/characters`, { waitUntil: 'load' })
  await page.getByRole('main').getByText('Tomas Hale').first().click()
  await expect(page.getByRole('tab', { name: /Appearances/ })).toContainText('1 mentioned')
})

test('opening Page on a chapter’s first scene keeps the chapter heading unclipped', async ({ page }) => {
  const worldId = await importAndOpenPage(page)

  // Navigate to the scene via binder so the target-scroll effect runs on the first scene.
  await page.goto(`/#/worlds/${worldId}/manuscript`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Page', exact: true }).click()
  await expect(page.locator('.cm-draft-chapter').first()).toBeVisible()

  const chapterHeading = page.locator('.cm-draft-chapter').first()
  const scroller = page.locator('.cm-scroller').first()
  const [headingBox, scrollerBox] = await Promise.all([chapterHeading.boundingBox(), scroller.boundingBox()])
  expect(headingBox).not.toBeNull()
  expect(scrollerBox).not.toBeNull()
  expect(headingBox!.y).toBeGreaterThanOrEqual(scrollerBox!.y)
})

test('onboarding 4-step progress stays on a single row at desktop width', async ({ page }) => {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('input').first().fill('Single Row Wizard')
  await dialog.getByRole('button', { name: 'Create World' }).click()

  const nav = page.getByRole('navigation', { name: 'Wizard progress' })
  await expect(nav).toBeVisible()
  const dots = nav.locator('li > span:first-child')
  await expect(dots).toHaveCount(4)

  const ys = await Promise.all([0, 1, 2, 3].map(async (i) => (await dots.nth(i).boundingBox())!.y))
  for (const y of ys) {
    expect(Math.abs(y - ys[0])).toBeLessThanOrEqual(2)
  }
})

test('dashboard Maps tile uses singular "1 place" and plural "2 places"', async ({ page }) => {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('input').first().fill('Place Grammar')
  await dialog.getByRole('button', { name: 'Create World' }).click()
  await page.getByRole('button', { name: /Skip and explore/ }).click()
  const worldId = page.url().split('/worlds/')[1].split('/')[0]

  // Add 1 mapless place -> Dashboard says "1 place" (not "1 places").
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Add a place' }).click()
  const d1 = page.getByRole('dialog')
  await d1.locator('input').first().fill('Tidal Vault')
  await d1.getByRole('button', { name: /add|create|save/i }).last().click()
  await expect(page.getByRole('main')).toContainText('Tidal Vault')

  await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
  const mapsTile = page.getByRole('main').getByRole('button', { name: /Maps/ })
  await expect(mapsTile).toContainText(/1\s*place\b/)
  await expect(mapsTile).not.toContainText('places')

  // Add a 2nd place -> Dashboard says "2 places".
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Add a place' }).click()
  const d2 = page.getByRole('dialog')
  await d2.locator('input').first().fill('Lantern Quay')
  await d2.getByRole('button', { name: /add|create|save/i }).last().click()
  await expect(page.getByRole('main')).toContainText('Lantern Quay')

  await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
  await expect(mapsTile).toContainText(/2\s*places\b/)
})
