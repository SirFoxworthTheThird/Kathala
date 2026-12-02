import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { downloadLibraryBook } from './helpers/library'
import { inkUnder, belowAA, onTheme } from './helpers/ink'

/**
 * Part 6's contrast findings, measured rather than judged
 * (docs/records/ux-fix-part6.md):
 *
 *  - UX-2-10: the dashboard's amber warnings were **2.10:1** on Paper — amber-500,
 *    which every dark theme carries at about 8:1, on a pale card.
 *  - UX-1-18: the *Describe your world…* prompt, 2.69:1 by default and 2.03:1 on
 *    Paper, faded to half the muted ink.
 *  - UX-2-26: the character tabs' counts, 3.70:1 at 10px, faded to 0.7.
 *  - UX-3-6: the relationship canvas stayed navy under every theme, so on Paper
 *    the outline buttons on it measured 1.24:1, and the zoom buttons were white.
 *
 * Each measures text the way a person sees it — colour blended by opacity into
 * the ground behind it (`helpers/ink.ts`) — and each pairs the check with a
 * count, so an empty screen cannot pass it.
 */

async function dracula(page: Page): Promise<string> {
  await resetDB(page)
  const worldId = await downloadLibraryBook(page, 'Dracula')
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { update: (id: string, v: unknown) => Promise<unknown> } }
    await db.worlds.update(id, { readingMode: false, description: '' })
  }, worldId)
  return worldId
}

test.describe('Text on Paper reads at AA', () => {
  test.describe.configure({ timeout: 240_000 })

  test('the dashboard: its warnings, and the description prompt', async ({ page }) => {
    const worldId = await dracula(page)
    await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
    // The warnings this is about: Cast Balance, Plot Threads and Motifs say them in the warning ink.
    const warnings = page.locator('[class*="--warning"]')
    await expect(warnings.first()).toBeVisible({ timeout: 60_000 })
    await settle(page)

    for (const theme of ['theme-paper', '']) {
      await onTheme(page, theme)
      const inks = await inkUnder(page, '[class*="--warning"]')
      expect(inks.length, `warnings drawn on ${theme || 'the default theme'}`).toBeGreaterThan(0)
      expect(belowAA(inks), `warnings under AA on ${theme || 'the default theme'}`).toEqual([])

      const prompt = await inkUnder(page, 'button[aria-label="Add a world description"]')
      expect(prompt.map((p) => p.text)).toEqual(['Describe your world…'])
      expect(belowAA(prompt)).toEqual([])
    }
  })

  test('the character tabs: their counts', async ({ page }) => {
    const worldId = await dracula(page)
    const characterId = await page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { characterSnapshots: { toArray: () => Promise<Array<{ characterId: string }>> } }
      return (await db.characterSnapshots.toArray())[0].characterId
    })
    await page.goto(`/#/worlds/${worldId}/characters/${characterId}`, { waitUntil: 'load' })
    await expect(page.getByRole('tab', { name: /^History\s*\d/ })).toBeVisible({ timeout: 60_000 })
    await settle(page)

    for (const theme of ['', 'theme-paper', 'theme-gothic']) {
      await onTheme(page, theme)
      const inks = await inkUnder(page, '[role="tablist"]')
      // Labels and their numbers both: History and its count at least.
      expect(inks.some((n) => /^\d+$/.test(n.text)), 'a count is drawn').toBe(true)
      expect(belowAA(inks), `tab text under AA on ${theme || 'the default theme'}`).toEqual([])
    }
  })

  test('the relationship canvas takes the theme, and what is on it reads', async ({ page }) => {
    const worldId = await dracula(page)
    await page.goto(`/#/worlds/${worldId}/relationships`, { waitUntil: 'load' })
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 60_000 })
    await settle(page)

    for (const theme of ['theme-paper', 'theme-gothic', '']) {
      await onTheme(page, theme)
      const [canvas, background, control, card] = await page.evaluate(() => {
        const probe = document.createElement('div')
        probe.style.background = 'hsl(var(--background))'
        const probeCard = document.createElement('div')
        probeCard.style.background = 'hsl(var(--card))'
        document.body.append(probe, probeCard)
        const out = [
          getComputedStyle(document.querySelector('.react-flow')!).backgroundColor,
          getComputedStyle(probe).backgroundColor,
          getComputedStyle(document.querySelector('.react-flow__controls-button')!).backgroundColor,
          getComputedStyle(probeCard).backgroundColor,
        ]
        probe.remove(); probeCard.remove()
        return out
      })
      // The canvas is the theme's ground — it stayed navy rgb(12, 19, 34) — and the zoom buttons its card, not white.
      expect(canvas, `canvas on ${theme || 'default'}`).toBe(background)
      expect(control, `zoom buttons on ${theme || 'default'}`).toBe(card)
      expect(control).not.toBe('rgb(255, 255, 255)')

      const toolbar = await inkUnder(page, '.react-flow__panel')
      expect(toolbar.some((n) => n.text === 'Tidy up'), 'the toolbar is measured').toBe(true)
      expect(belowAA(toolbar), `toolbar under AA on ${theme || 'default'}`).toEqual([])
    }
  })
})
