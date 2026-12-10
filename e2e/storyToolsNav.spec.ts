import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide, settleNav } from './helpers/nav'
import { settle } from './helpers/settle'

/**
 * Collapsible Story tools tier in the navigation rail and mobile drawer:
 *
 * - Starts collapsed by default so a fresh world shows the 4 everyday screens
 *   (Dashboard, Manuscript, Characters, Maps), a Story tools toggle, and
 *   Settings always reachable at the bottom.
 * - Expanding Story tools reveals all 10 tools in fixed order with per-item
 *   pin buttons; pinned tools stay visible when Story tools is collapsed, in
 *   the same fixed order (never reshuffled by pin order), and persist across
 *   reloads.
 * - Navigating to an unpinned Story tool keeps that active tool visible in
 *   the rail even while Story tools is collapsed.
 */

async function createWorld(page: Page, name = 'Nav World'): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  return worldId
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' })
const linkNames = (page: Page) =>
  nav(page).locator('a').evaluateAll((els) => els.map((a) => a.getAttribute('aria-label') ?? a.textContent?.trim() ?? ''))

test.describe('Collapsible Story tools navigation', () => {
  test.describe.configure({ timeout: 180_000 })

  test('starts collapsed with core screens and Settings, supports fixed-order pinning across reloads, and keeps active tools visible', async ({ page }) => {
    const worldId = await createWorld(page)
    const rail = nav(page)
    const toggle = rail.getByRole('button', { name: 'Story tools', exact: true })

    // Default collapsed state: 4 core screens + Settings at the bottom.
    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(await linkNames(page)).toEqual(['Dashboard', 'Manuscript', 'Characters', 'Maps', 'Settings'])

    // Settings is directly reachable without expanding Story tools.
    await rail.getByRole('link', { name: 'Settings', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`#/worlds/${worldId}/settings$`))
    await settleNav(page)

    // Pin rail open so pin buttons on Story tools rows are visible, then expand Story tools.
    await rail.getByRole('button', { name: 'Pin navigation open' }).click()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(await linkNames(page)).toEqual([
      'Dashboard', 'Manuscript', 'Characters', 'Maps',
      'Calendar', 'Structure', 'Items', 'Relations', 'Arc', 'Lore', 'Factions', 'Knowledge', 'Research',
      'Settings',
    ])

    // Pin Knowledge first, then Items second — fixed order must keep Items before Knowledge.
    await rail.getByRole('link', { name: 'Knowledge', exact: true }).hover()
    await rail.getByRole('button', { name: 'Pin Knowledge', exact: true }).click()
    await expect(rail.getByRole('button', { name: 'Unpin Knowledge', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await rail.getByRole('link', { name: 'Items', exact: true }).hover()
    await rail.getByRole('button', { name: 'Pin Items', exact: true }).click()
    await expect(rail.getByRole('button', { name: 'Unpin Items', exact: true })).toHaveAttribute('aria-pressed', 'true')

    // Collapse Story tools: pinned tools remain in fixed rail order.
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(await linkNames(page)).toEqual(['Dashboard', 'Manuscript', 'Characters', 'Maps', 'Items', 'Knowledge', 'Settings'])

    // Reload: both collapsed state and pinned tools persist.
    await page.reload({ waitUntil: 'load' })
    await settle(page)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(await linkNames(page)).toEqual(['Dashboard', 'Manuscript', 'Characters', 'Maps', 'Items', 'Knowledge', 'Settings'])

    // Navigating directly to /family (and uppercase /FAMILY or /RELATIONSHIPS) keeps Relations active while collapsed.
    for (const seg of ['family', 'FAMILY', 'RELATIONSHIPS']) {
      await page.goto(`/#/worlds/${worldId}/${seg}`, { waitUntil: 'load' })
      await settle(page)
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(await linkNames(page)).toEqual(['Dashboard', 'Manuscript', 'Characters', 'Maps', 'Items', 'Relations', 'Knowledge', 'Settings'])
      await expect(rail.getByRole('link', { name: 'Relations', exact: true })).toHaveAttribute('aria-current', 'page')
    }

    // Navigating directly to an unpinned Story tool (Arc) keeps it visible in fixed order while collapsed.
    await page.goto(`/#/worlds/${worldId}/arc`, { waitUntil: 'load' })
    await settle(page)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(await linkNames(page)).toEqual(['Dashboard', 'Manuscript', 'Characters', 'Maps', 'Items', 'Arc', 'Knowledge', 'Settings'])

    // Unpin Items while collapsed: it leaves the collapsed rail immediately.
    await rail.getByRole('button', { name: 'Unpin Items', exact: true }).click()
    expect(await linkNames(page)).toEqual(['Dashboard', 'Manuscript', 'Characters', 'Maps', 'Arc', 'Knowledge', 'Settings'])
  })

  test('mobile drawer shares collapsible Story tools, per-tool pinning, and always-visible Settings', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 })
    await createWorld(page, 'Phone Nav')

    await page.getByRole('button', { name: 'Open navigation menu' }).click()
    const drawer = page.getByRole('dialog', { name: 'Navigation menu' })
    await expect(drawer).toBeVisible()

    const drawerLinks = () => drawer.locator('a').evaluateAll((els) => els.map((a) => a.textContent?.trim() ?? ''))
    const toggle = drawer.getByRole('button', { name: 'Story tools', exact: true })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(await drawerLinks()).toEqual(['Dashboard', 'Manuscript', 'Characters', 'Maps', 'Settings'])

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(drawer.getByRole('link', { name: 'Lore', exact: true })).toBeVisible()

    await drawer.getByRole('button', { name: 'Pin Lore', exact: true }).click()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(await drawerLinks()).toEqual(['Dashboard', 'Manuscript', 'Characters', 'Maps', 'Lore', 'Settings'])
  })
})
