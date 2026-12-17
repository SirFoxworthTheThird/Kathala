import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'

/**
 * The reading-mode control is a toggle, and should read like one.
 *
 * It first said "Reading mode is on" when on and "Turn on reading mode" when
 * off — a status one way and an instruction the other — and carried no
 * `aria-pressed`. Then it said "Turn off reading mode" *and* was pressed, which
 * a screen reader reads as "Turn off reading mode, toggle button, pressed": an
 * instruction and a state that contradict each other (UX-1-17). Now, as D-6
 * decided, its name never changes and `aria-pressed` says whether it is on. The
 * name is *Use reading mode* rather than D-6's bare *Reading mode*, which is
 * already the name of the settings section's own header button.
 */
test.describe('Reading mode toggle', () => {
  test.describe.configure({ timeout: 120_000 })

  async function settings(page: Page) {
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Toggle')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const id = page.url().match(/#\/worlds\/([^/]+)/)![1]
    await page.goto(`/#/worlds/${id}/settings/book`)
    return id
  }

  test('keeps one name, and says its state by being pressed', async ({ page }) => {
    await settings(page)
    const toggle = page.getByRole('button', { name: 'Use reading mode', exact: true })
    const actions = page.getByRole('button', { name: /turn (on|off) reading mode/i })

    // Off: named for what it toggles, not pressed.
    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await expect(toggle).toHaveText('Use reading mode')
    await expect(actions).toHaveCount(0)

    await toggle.click()

    // On: the same name, pressed. Both halves are asserted, so a control stuck
    // in either state, or one whose words still change, fails.
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await expect(toggle).toHaveText('Use reading mode')
    await expect(actions).toHaveCount(0)
    await expect(page.getByText('Reading mode is on.')).toBeVisible()

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByText('Reading mode is on.')).toHaveCount(0)
  })

  test('an action tile shows an affordance, not a missing value', async ({ page }) => {
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Tiles')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const id = page.url().match(/#\/worlds\/([^/]+)/)![1]

    // A world with no events shows the onboarding wizard instead of the tiles.
    await page.goto(`/#/worlds/${id}`)
    await page.getByRole('button', { name: /skip and explore/i }).click()

    // The Continuity tile opens the checker; it has no count to show. It must
    // not render a bold em-dash, which reads as "unknown" rather than "open me".
    const tile = page.getByRole('button').filter({ hasText: 'Continuity' }).first()
    await expect(tile).toBeVisible()
    await expect(tile).not.toContainText('—')

    // Paired with a tile that does have a number, so "no dash anywhere" cannot
    // pass by the tiles simply failing to render.
    const timeline = page.getByRole('button').filter({ hasText: 'Manuscript' }).first()
    await expect(timeline).toContainText(/\d/)
  })

  test('"Skip and explore on my own" actually leaves the wizard', async ({ page }) => {
    // The latch that keeps the wizard mounted used to re-arm itself the instant
    // it was released, so skipping did nothing for any world without an event —
    // which is every world the wizard appears for.
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Skipper')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)

    const skip = page.getByRole('button', { name: /skip and explore/i })
    await expect(skip, 'the wizard should greet a brand-new world').toBeVisible()
    await skip.click()

    // Gone, and the dashboard is underneath.
    await expect(page.getByRole('button', { name: /skip and explore/i })).toHaveCount(0)
    await expect(page.getByRole('main').getByRole('button').filter({ hasText: 'Manuscript' }).first()).toBeVisible()
  })

  test('the wizard leaves you alone once the world has a timeline', async ({ page }) => {
    // It used to trigger on "no events" as well, so a writer who built a
    // timeline and chapters on the Timeline screen came back to the dashboard
    // and was asked, at step 1 of 4, to name a timeline they had already named.
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Started')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const id = page.url().match(/#\/worlds\/([^/]+)/)![1]

    // It does greet a world with nothing in it — the other half of the pair.
    await expect(page.getByRole('button', { name: /skip and explore/i })).toBeVisible()

    await page.getByRole('link', { name: /manuscript/i }).click()
    await page.getByRole('button', { name: 'Create Timeline' }).click()
    await page.getByRole('button', { name: 'Add Chapter' }).first().click()
    await page.getByPlaceholder('Chapter title').fill('One')
    await page.getByRole('button', { name: 'Add Chapter' }).last().click()
    await expect(page.getByText('One').first()).toBeVisible()

    // Back on the dashboard: tiles, not step 1 of 4.
    await page.goto(`/#/worlds/${id}`)
    await expect(page.getByRole('button', { name: /skip and explore/i })).toHaveCount(0)
    await expect(page.getByRole('main').getByRole('button').filter({ hasText: 'Manuscript' }).first()).toBeVisible()
  })
})
