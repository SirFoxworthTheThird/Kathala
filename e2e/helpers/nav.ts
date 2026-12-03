import { expect, type Page } from '@playwright/test'
import { settle } from './settle'

/**
 * Move the pointer off the nav rail and let its width transition finish.
 *
 * The rail expands on hover and animates over 150ms. Clicking a link inside it
 * leaves the pointer there, so the expanded rail sits over the left of the
 * page — and Playwright's next click hovers its own target, which is *under*
 * the rail, so the rail never un-hovers and the click never lands. Retrying
 * cannot break that deadlock; moving away first can.
 */
export const settleNav = (page: Page) =>
  page.mouse.move(700, 400).then(() => page.waitForTimeout(200))

/**
 * Leave the first-run guide, if it is showing.
 *
 * Creating a world lands on the dashboard while it still has no timeline, and
 * that arms the guide's latch — deliberately, so that seeding a timeline behind
 * its back does not dismiss it (`WorldDashboardView`: "keep the wizard mounted
 * until it explicitly exits"). Whether the latch arms before a spec's seeding
 * lands is a race on the live query, so a spec that creates a world and then
 * expects the dashboard's own panels sees them intermittently. Three specs hit
 * this, all reading as "the panel is simply absent" rather than as a flake.
 *
 * Takes the guide's own documented way out rather than waiting longer.
 */
export async function dismissFirstRunGuide(page: Page, timeout = 5000) {
  const skip = page.getByRole('button', { name: /Skip and explore on my own/ }).first()
  /*
    Wait for it rather than look once.
    `count()` is a reading taken at an instant, and the instant is exactly the
    one the paragraph above says is racy — so a spec that arrived a tick early
    dismissed nothing, and the guide then covered the dashboard for the rest of
    the test. `deleteConfirms` failed that way on a full run, spending its whole
    240s waiting for a panel behind the wizard.

    The wait only costs anything when the guide genuinely never appears — a
    world that already had a timeline — and it is bounded for that case.
  */
  try {
    await skip.waitFor({ state: 'visible', timeout })
  } catch {
    return
  }
  await skip.click()
  // And it really went, so a caller that depends on the dashboard is not
  // racing the exit animation.
  await expect(skip).toHaveCount(0)
}

/**
 * Over to Cards, where a spec is about the scene cards.
 *
 * A writer's Manuscript opens on the Page. Specs written while it opened on
 * Cards reach it by the navigation and then work the cards, so they ask for
 * them here, after arriving — by the address, `?view=cards`, which records the
 * choice for the world even before the book has the chapters that offer it, so
 * chapters added later in the spec still show as cards.
 */
export async function onCards(page: Page) {
  await expect(page).toHaveURL(/\/manuscript/)
  const url = page.url()
  await page.goto(url + (url.includes('?') ? '&' : '?') + 'view=cards')
  await expect(page).not.toHaveURL(/view=cards/)
  await settle(page)
}

/** Expand the collapsible Story tools group in the desktop nav rail if it is collapsed. */
export async function openStoryTools(page: Page) {
  const toggle = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Story tools', exact: true })
  await expect(toggle).toBeVisible({ timeout: 20_000 })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  }
}
