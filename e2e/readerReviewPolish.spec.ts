import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { downloadLibraryBook } from './helpers/library'

/**
 * Regressions found while using Kathala as a reader on desktop and mobile:
 *
 * 1. Dashboard reading notice had no direct "Read the book" action on worlds
 *    with prose, and TopBar still warned readers "Not backed up".
 * 2. Opening Read view at Ch. 1 scrolled to `[data-scene-event-id]`, clipping
 *    the `Ch. 1 — Title` heading above `[data-book-scroller]`.
 * 3. Lore in reading mode rendered the per-card Delete menu, exposed 0-count
 *    unreached categories (e.g. "Vampire Lore") in the sidebar, and truncated
 *    card excerpts mid-word without an ellipsis.
 * 4. Library dialog flashed `Books you can read 0 | Structure only 0` under
 *    `Loading…` before the catalogue resolved.
 */

async function toggleReadingMode(page: Page, worldId: string, on: boolean) {
  await page.goto(`/#/worlds/${worldId}/settings`, { waitUntil: 'load' })
  await settle(page)
  const toggle = page.getByRole('button', { name: 'Use reading mode', exact: true })
  await expect(toggle).toBeVisible({ timeout: 20_000 })
  const pressed = (await toggle.getAttribute('aria-pressed')) === 'true'
  if (pressed !== on) {
    await toggle.click()
    if (!on) {
      // Turning reading mode off asks for confirmation.
      const confirm = page.getByRole('button', { name: 'Turn off reading mode' })
      if (await confirm.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await confirm.click()
      }
    }
    await expect(toggle).toHaveAttribute('aria-pressed', String(on), { timeout: 10_000 })
  }
}

test.describe('Reader review polish', () => {
  test.describe.configure({ timeout: 240_000 })

  test('dashboard offers Read the book, hides backup warning in reading mode, and opens Ch. 1 with its heading visible', async ({ page }) => {
    await resetDB(page)
    const worldId = await downloadLibraryBook(page, 'Dracula')
    await settle(page)
    await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
    await settle(page)

    const notice = page.locator('aside[aria-label="Reading mode"]')
    await expect(notice).toBeVisible({ timeout: 20_000 })

    // Primary CTA for books that ship their prose.
    const readLink = notice.getByRole('link', { name: 'Read the book', exact: true })
    await expect(readLink).toBeVisible({ timeout: 20_000 })

    // TopBar does not nag readers about backing up a downloaded book.
    await expect(page.getByRole('button', { name: /^Backup:/ })).toHaveCount(0)

    // At 320px, adding Read the book must not push any reading-notice link off-screen.
    await page.setViewportSize({ width: 320, height: 780 })
    await page.waitForTimeout(300)
    const linksAt320 = await page.evaluate(() => {
      const aside = document.querySelector('aside[aria-label="Reading mode"]')
      if (!aside) return null
      const vw = document.documentElement.clientWidth
      return {
        overflow: document.documentElement.scrollWidth - vw,
        links: [...aside.querySelectorAll('a')].map((a) => ({
          text: (a.textContent ?? '').trim(),
          left: Math.round(a.getBoundingClientRect().left),
          over: Math.round(a.getBoundingClientRect().right - vw),
        })),
      }
    })
    expect(linksAt320).not.toBeNull()
    expect(linksAt320!.overflow).toBeLessThanOrEqual(0)
    expect(linksAt320!.links.map((l) => l.text)).toEqual([
      'Read the book',
      'Set where you have read to',
      'Turn it off in settings',
    ])
    for (const l of linksAt320!.links) {
      expect(l.left, `"${l.text}" left edge at 320px`).toBeGreaterThanOrEqual(0)
      expect(l.over, `"${l.text}" right edge at 320px`).toBeLessThanOrEqual(0)
    }

    // Return to desktop width and click Read the book.
    await page.setViewportSize({ width: 1280, height: 800 })
    await readLink.click()
    await expect(page).toHaveURL(new RegExp(`#/worlds/${worldId}/manuscript`))
    const scroller = page.locator('[data-book-scroller]')
    await expect(scroller).toBeVisible({ timeout: 20_000 })
    await expect(page.locator('[data-scene-event-id]').first()).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(400)

    // Ch. 1 heading must be visible inside the reading pane, not scrolled above it.
    const ch1Heading = scroller.locator('[data-chapter-number="1"] h2').first()
    await expect(ch1Heading).toBeVisible()
    const [scrollerBox, headingBox] = await Promise.all([
      scroller.boundingBox(),
      ch1Heading.boundingBox(),
    ])
    expect(scrollerBox).not.toBeNull()
    expect(headingBox).not.toBeNull()
    expect(
      Math.round(headingBox!.y),
      `Ch. 1 heading (y=${Math.round(headingBox!.y)}) should sit at or below scroller top (y=${Math.round(scrollerBox!.y)})`,
    ).toBeGreaterThanOrEqual(Math.round(scrollerBox!.y))

    // Presence half: turning reading mode off restores the Backup chip in TopBar.
    await toggleReadingMode(page, worldId, false)
    await expect(page.getByRole('button', { name: /^Backup:/ })).toBeVisible({ timeout: 20_000 })
  })

  test('Lore in reading mode hides delete menus and unreached categories, and truncates excerpts cleanly', async ({ page }) => {
    await resetDB(page)
    const worldId = await downloadLibraryBook(page, 'Dracula')
    await settle(page)

    await page.goto(`/#/worlds/${worldId}/lore`, { waitUntil: 'load' })
    await settle(page)

    // Wait for reached lore cards to appear.
    const cards = page.locator('main h3 a')
    await expect(cards.first()).toBeVisible({ timeout: 20_000 })

    // No card delete menus in reading mode.
    await expect(page.locator('button[aria-label^="More actions for "]')).toHaveCount(0)

    // Unreached categories with 0 reached pages (such as Vampire Lore) must not leak in the sidebar.
    const sidebar = page.locator('main').locator('div.w-52').first()
    await expect(sidebar).not.toContainText('Vampire Lore')
    await expect(sidebar).not.toContainText('Uncategorised')

    // Truncated excerpts end with an ellipsis rather than a raw mid-word cut.
    const excerpts = await page.locator('main .grid p.line-clamp-2').allInnerTexts()
    expect(excerpts.length).toBeGreaterThan(0)
    const longOnes = excerpts.filter((t) => t.length >= 60)
    expect(longOnes.length).toBeGreaterThan(0)
    for (const text of longOnes) {
      expect(text.endsWith('…'), `excerpt should end cleanly with ellipsis: "${text}"`).toBe(true)
    }

    // Presence half: turning reading mode off brings back both the card menu and Vampire Lore category.
    await toggleReadingMode(page, worldId, false)
    await page.goto(`/#/worlds/${worldId}/lore`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.locator('button[aria-label^="More actions for "]').first()).toBeVisible({ timeout: 20_000 })
    await expect(page.locator('main').locator('div.w-52').first()).toContainText('Vampire Lore')
  })

  test('Library dialog does not flash 0-count shelves while loading', async ({ page }) => {
    // Hold the catalogue response before booting so we inspect the exact
    // loading state of the auto-opened desktop Library column.
    let release!: () => void
    const held = new Promise<void>((r) => { release = r })
    await page.route('**/library/index.json*', async (route) => {
      await held
      await route.continue()
    })

    await resetDB(page)
    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('Loading…')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('tab', { name: /Books you can read/ })).toHaveCount(0)
    await expect(page.getByRole('tab', { name: /Structure only/ })).toHaveCount(0)

    // Once resolved, the shelves appear with real counts.
    release()
    await expect(page.getByRole('tab', { name: /Books you can read/ })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('tab', { name: /Structure only/ })).toBeVisible()
  })
})
