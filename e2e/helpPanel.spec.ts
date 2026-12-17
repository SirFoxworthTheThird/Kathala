import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { ensureLibraryOpen } from './helpers/library'

/**
 * Help should describe the app the user is actually looking at:
 * - reading mode hides writer-only topics, authoring copy, writer-only groups,
 *   and writer-only search matches, and calls the book "Book" (not "Manuscript");
 * - "On this screen" leads with the current screen's topic already expanded and
 *   never offers a redundant jump button for the screen you are already on;
 * - search filters titles and keywords, auto-expands matches, and resets when
 *   Help is closed and reopened;
 * - quick-jump buttons open another screen and close Help.
 */
test.describe('Help panel', () => {
  test.describe.configure({ timeout: 180_000 })

  const WRITER_ONLY = [
    'Prose pass & Speech pass',
    'Notes, edits, revisions & drafts',
    'Find, replace & export',
    'Structure board',
    'Custom fields',
    'Map AI tools',
    'Research',
    'Continuity checker',
    "Writer's Brief",
    'Undo, redo & Recent changes',
  ]
  const ALWAYS = [
    'Getting started',
    'Navigation & Story tools',
    'Core concept: the time cursor',
    'Characters',
    'Relationships',
    'Maps',
    'Keyboard shortcuts',
  ]

  async function downloadBook(page: Page) {
    await resetDB(page)
    await ensureLibraryOpen(page)
    await page.getByRole('button', { name: /^Download \(/ }).first().click()
    await expect(page).toHaveURL(/#\/worlds\//, { timeout: 60_000 })
    await page.waitForTimeout(2000)
    return new URL(page.url()).hash.split('/')[2]
  }

  test('adapts topics, context, search, and copy between reading mode and writing mode', async ({ page }) => {
    const id = await downloadBook(page)

    // A library world arrives in reading mode on the Dashboard.
    await page.getByRole('button', { name: 'Help' }).click()
    const helpDialog = page.getByRole('dialog', { name: 'Help' })
    const helpHeader = helpDialog.locator('header')
    await expect(helpDialog).toBeVisible()
    await expect(helpHeader.getByText('Reading mode', { exact: true })).toBeVisible()

    // Contextual "On this screen" opens Reading a book immediately without an extra click.
    const onThisScreen = helpDialog.getByRole('region', { name: 'On this screen' })
    await expect(onThisScreen).toBeVisible()
    await expect(onThisScreen.getByRole('button', { name: 'Reading a book', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await expect(onThisScreen.getByText('In this scene').first()).toBeVisible()
    await expect(onThisScreen.getByText('Read aloud').first()).toBeVisible()

    // Writer-only topics and writer-only groups are hidden from a reader.
    await expect(helpDialog.getByRole('region', { name: 'Checking & AI' })).toHaveCount(0)
    await expect(helpDialog.getByRole('region', { name: 'Writing & revision' })).toHaveCount(0)
    for (const t of WRITER_ONLY) {
      await expect(helpDialog.getByRole('button', { name: t, exact: true }), `"${t}" should be hidden from a reader`).toHaveCount(0)
    }
    // Paired with topics that must survive, so "hidden" cannot mean "the panel failed to render".
    for (const t of ALWAYS) {
      await expect(helpDialog.getByRole('button', { name: t, exact: true }), `"${t}" should still be offered`).toBeVisible()
    }

    // Readers see "Book: chapters & scenes" under Basics with an "Open Book" jump — not "Manuscript".
    const basicsRegion = helpDialog.getByRole('region', { name: 'Basics' })
    await expect(helpDialog.getByRole('button', { name: 'Manuscript: chapters & scenes', exact: true })).toHaveCount(0)
    await basicsRegion.getByRole('button', { name: 'Book: chapters & scenes', exact: true }).click()
    await expect(basicsRegion.getByRole('button', { name: 'Open Book', exact: true })).toBeVisible()
    await expect(basicsRegion.getByRole('button', { name: 'Open Manuscript', exact: true })).toHaveCount(0)

    // Search respects reading mode: writer-only terms yield no matches; shared terms auto-expand.
    const search = helpDialog.getByRole('textbox', { name: 'Search help' })
    await search.fill('guillemets')
    await expect(helpDialog.getByText(/No help topics match/)).toBeVisible()
    await helpDialog.getByRole('button', { name: 'Clear search', exact: true }).click()
    await expect(onThisScreen).toBeVisible()

    await search.fill('family tree')
    await expect(helpDialog.getByRole('button', { name: 'Relationships', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await expect(helpDialog.getByText('Family tree').first()).toBeVisible()

    // Closing and reopening Help clears the previous search and restores "On this screen".
    await page.keyboard.press('Escape')
    await expect(helpDialog).toHaveCount(0)
    await page.getByRole('button', { name: 'Help' }).click()
    await expect(helpDialog).toBeVisible()
    await expect(search).toHaveValue('')
    await expect(onThisScreen).toBeVisible()

    // Shared sections adapt copy to reading mode: Characters shows reader-only text and omits author controls;
    // Keyboard shortcuts omits Undo/Redo.
    await helpDialog.getByRole('button', { name: 'Characters', exact: true }).click()
    await expect(helpDialog.getByText(/nine tabs/)).toBeVisible()
    await expect(helpDialog.getByText('Speech', { exact: true }).first()).toBeVisible()
    await expect(helpDialog.getByText(/While reading, tabs with nothing recorded yet stay hidden/)).toBeVisible()
    await expect(helpDialog.getByText(/from scenes you have reached/)).toBeVisible()
    await expect(helpDialog.getByText('Save State')).toHaveCount(0)
    await expect(helpDialog.getByText('Generate with AI')).toHaveCount(0)

    await helpDialog.getByRole('button', { name: 'Keyboard shortcuts', exact: true }).click()
    await expect(helpDialog.getByText(/Open search/)).toBeVisible()
    await expect(helpDialog.getByText(/Undo outside a text field/)).toHaveCount(0)

    await page.keyboard.press('Escape')

    // Turn reading mode off on Settings; writer-only topics, groups, context, and search return.
    await page.goto(`/#/worlds/${id}/settings/book`)
    await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
    await settle(page)

    await page.getByRole('button', { name: 'Help' }).click()
    await expect(helpDialog).toBeVisible()
    await expect(helpHeader.getByText('Reading mode', { exact: true })).toHaveCount(0)
    await expect(onThisScreen.getByRole('button', { name: 'World settings', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await expect(helpDialog.getByRole('region', { name: 'Checking & AI' })).toBeVisible()

    const writingRegion = helpDialog.getByRole('region', { name: 'Writing & revision' })
    await expect(writingRegion).toBeVisible()
    await expect(helpDialog.getByRole('button', { name: 'Book: chapters & scenes', exact: true })).toHaveCount(0)
    await writingRegion.getByRole('button', { name: 'Manuscript: chapters & scenes', exact: true }).click()
    await expect(writingRegion.getByRole('button', { name: 'Open Manuscript', exact: true })).toBeVisible()
    await expect(writingRegion.getByRole('button', { name: 'Open Book', exact: true })).toHaveCount(0)

    // Find, replace & export includes PDF and its three layouts.
    await writingRegion.getByRole('button', { name: 'Find, replace & export', exact: true }).click()
    await expect(writingRegion.getByText(/Print interior/)).toBeVisible()

    for (const t of [...WRITER_ONLY, ...ALWAYS]) {
      await expect(helpDialog.getByRole('button', { name: t, exact: true }), `"${t}" should be offered to a writer`).toBeVisible()
    }

    // Writer-only search now finds and auto-expands Prose pass & Speech pass.
    await search.fill('guillemets')
    await expect(helpDialog.getByRole('button', { name: 'Prose pass & Speech pass', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await helpDialog.getByRole('button', { name: 'Clear help search', exact: true }).click()

    await helpDialog.getByRole('button', { name: 'Keyboard shortcuts', exact: true }).click()
    await expect(helpDialog.getByText(/Undo outside a text field/)).toBeVisible()
    await expect(helpDialog.getByText(/Redo/)).toBeVisible()

    // Characters shows writer copy and hides reader-only copy; quick-jump navigates and closes Help.
    await helpDialog.getByRole('button', { name: 'Characters', exact: true }).click()
    await expect(helpDialog.getByText('Save State').first()).toBeVisible()
    await expect(helpDialog.getByText('Generate with AI').first()).toBeVisible()
    await expect(helpDialog.getByText(/While reading, tabs with nothing recorded yet stay hidden/)).toHaveCount(0)
    await expect(helpDialog.getByText(/from scenes you have reached/)).toHaveCount(0)
    await helpDialog.getByRole('button', { name: 'Open Characters', exact: true }).click()
    await expect(helpDialog).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`#/worlds/${id}/characters$`))

    // On Characters itself: "On this screen" expands Characters with NO self-jump button,
    // while another topic (Relationships) still offers its jump button.
    await page.getByRole('button', { name: 'Help' }).click()
    await expect(onThisScreen.getByRole('button', { name: 'Characters', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await expect(onThisScreen.getByRole('button', { name: 'Open Characters', exact: true })).toHaveCount(0)
    await helpDialog.getByRole('button', { name: 'Relationships', exact: true }).click()
    await expect(helpDialog.getByRole('button', { name: 'Open Relations', exact: true })).toBeVisible()
  })
})
