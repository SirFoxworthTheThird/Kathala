import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'

/**
 * The world list with no worlds in it: what Kathala is, one book to open, and a
 * small look at what it does. Shown only while there are no worlds.
 */

const HEADLINE = 'Know what is true at every moment of your story.'
const headline = (page: Page) => page.getByRole('main').getByRole('heading', { name: HEADLINE })

/** Records whether the headline was ever in the page, from before the app's first script. */
async function watchForHeadline(page: Page) {
  await page.addInitScript((text: string) => {
    const w = window as unknown as { __sawWelcome?: boolean }
    w.__sawWelcome = false
    new MutationObserver(() => {
      if (document.body?.textContent?.includes(text)) w.__sawWelcome = true
    }).observe(document, { childList: true, subtree: true, characterData: true })
  }, HEADLINE)
}
const sawWelcome = (page: Page) => page.evaluate(() => (window as unknown as { __sawWelcome?: boolean }).__sawWelcome)

test.describe('The newcomer page', () => {
  test('says what the app is for, and the demonstration follows the chapter picked', async ({ page }) => {
    await resetDB(page)
    await expect(headline(page)).toBeVisible({ timeout: 30_000 })

    // The offered book's size comes from the Library's own index, not from this page.
    await expect(page.getByRole('main')).toContainText('A finished world from the Library: 27 chapters, 25 characters, 60 places.')

    const chapters = page.getByRole('main').getByRole('group', { name: 'Chapter' })
    const place = page.getByTestId('demo-place')
    const marker = page.getByTestId('demo-marker')
    await expect(chapters.getByRole('button', { name: 'Chapter 1' })).toHaveAttribute('aria-pressed', 'true')
    await expect(place).toHaveText('Bistritz')
    const before = await marker.getAttribute('style')

    await chapters.getByRole('button', { name: 'Chapter 9' }).click()
    await expect(place).toHaveText('Budapest')
    await expect(page.getByRole('main')).toContainText('Jonathan in Hospital')
    await expect(chapters.getByRole('button', { name: 'Chapter 9' })).toHaveAttribute('aria-pressed', 'true')
    await expect(chapters.getByRole('button', { name: 'Chapter 1' })).toHaveAttribute('aria-pressed', 'false')
    expect(await marker.getAttribute('style')).not.toBe(before)

    await chapters.getByRole('button', { name: 'Chapter 2' }).click()
    await expect(place).toHaveText('Jonathan’s Locked Room, Castle Dracula')
  })

  test('Open Dracula opens the book, and the page is gone once a world is here', async ({ page }) => {
    await resetDB(page)
    await expect(headline(page)).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'Open Dracula', exact: true }).click()
    await expect(page).toHaveURL(/#\/worlds\/dracula-1897-world/, { timeout: 60_000 })

    // Back on the world list: the book's card, and no newcomer page.
    await page.goto('/#/', { waitUntil: 'load' })
    await expect(page.getByRole('main').getByText('Dracula', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
    await expect(headline(page)).toHaveCount(0)
  })

  test('someone with a world never sees it flash past while the list loads', async ({ page }) => {
    // Presence first: with no worlds the watcher does see it, so its silence below means something.
    await watchForHeadline(page)
    await resetDB(page)
    await expect(headline(page)).toBeVisible({ timeout: 30_000 })
    expect(await sawWelcome(page)).toBe(true)

    await page.getByRole('button', { name: 'New World', exact: true }).click()
    await page.getByLabel('Name').fill('The Salt Road')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await page.waitForURL(/#\/worlds\//)

    // A real load, so the watcher starts afresh: going to '/#/' from a world only changes the hash.
    await page.goto('/#/', { waitUntil: 'load' })
    await page.reload({ waitUntil: 'load' })
    await expect(page.getByRole('main').getByText('The Salt Road')).toBeVisible({ timeout: 30_000 })
    expect(await sawWelcome(page)).toBe(false)
  })

  test('says so when the book cannot be fetched, and lets you try again', async ({ page }) => {
    await page.route('**/dracula.pwk*', (route) => route.fulfill({ status: 503, body: 'down' }))
    await resetDB(page)
    await expect(headline(page)).toBeVisible({ timeout: 30_000 })

    const open = page.getByRole('button', { name: 'Open Dracula', exact: true })
    await open.click()
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Could not download “Dracula” (503)')
    await expect(open).toBeEnabled()
    await expect(page).not.toHaveURL(/#\/worlds\//)
  })

  test('fits a phone, with the book to open on the first screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await resetDB(page)
    await expect(headline(page)).toBeVisible({ timeout: 30_000 })

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBe(0)
    const open = page.getByRole('button', { name: 'Open Dracula', exact: true })
    const box = await open.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.y + box!.height).toBeLessThanOrEqual(844)
    expect(box!.height).toBeGreaterThanOrEqual(44)
  })
})
