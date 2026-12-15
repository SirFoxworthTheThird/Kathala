import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { ensureLibraryOpen } from './helpers/library'

/**
 * Help should describe the app the reader is actually looking at.
 *
 * Reading mode removes the Manuscript, Corkboard and Structure screens from the
 * nav and the writing tools from the top bar, but the Help panel still listed
 * "Corkboard & manuscript", "Map AI tools" and the rest — instructions for
 * things with no way in, which reads as a broken feature rather than an absent
 * one.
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

  test('hides writer-only topics and authoring instructions for a reader, and shows them for a writer', async ({ page }) => {
    const id = await downloadBook(page)

    // A library world arrives in reading mode.
    await page.getByRole('button', { name: 'Help' }).click()
    const helpDialog = page.getByRole('dialog', { name: 'Help' })
    await expect(helpDialog).toBeVisible()

    for (const t of WRITER_ONLY) {
      await expect(helpDialog.getByRole('button', { name: t, exact: true }), `"${t}" should be hidden from a reader`).toHaveCount(0)
    }
    // Paired with topics that must survive, so "hidden" cannot mean "the panel
    // failed to render".
    for (const t of ALWAYS) {
      await expect(helpDialog.getByRole('button', { name: t, exact: true }), `"${t}" should still be offered`).toBeVisible()
    }

    // Reading a book explains In this scene and read-only Speech highlights.
    await helpDialog.getByRole('button', { name: 'Reading a book', exact: true }).click()
    await expect(helpDialog.getByText('In this scene').first()).toBeVisible()
    await expect(helpDialog.getByText('Read aloud').first()).toBeVisible()

    // Shared sections adapt copy to reading mode: Characters lists Speech & Goals
    // without author controls; Keyboard shortcuts omits Undo/Redo.
    await helpDialog.getByRole('button', { name: 'Characters', exact: true }).click()
    await expect(helpDialog.getByText(/nine tabs/)).toBeVisible()
    await expect(helpDialog.getByText('Speech', { exact: true }).first()).toBeVisible()
    await expect(helpDialog.getByText('Save State')).toHaveCount(0)
    await expect(helpDialog.getByText('Generate with AI')).toHaveCount(0)

    await helpDialog.getByRole('button', { name: 'Keyboard shortcuts', exact: true }).click()
    await expect(helpDialog.getByText(/Open search/)).toBeVisible()
    await expect(helpDialog.getByText(/Undo outside a text field/)).toHaveCount(0)

    await page.keyboard.press('Escape')

    // Turn reading mode off; the writer-only topics and authoring copy come back.
    await page.goto(`/#/worlds/${id}/settings`)
    await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
    await settle(page)

    await page.getByRole('button', { name: 'Help' }).click()
    await expect(helpDialog).toBeVisible()
    for (const t of [...WRITER_ONLY, ...ALWAYS]) {
      await expect(helpDialog.getByRole('button', { name: t, exact: true }), `"${t}" should be offered to a writer`).toBeVisible()
    }

    await helpDialog.getByRole('button', { name: 'Characters', exact: true }).click()
    await expect(helpDialog.getByText('Save State').first()).toBeVisible()
    await expect(helpDialog.getByText('Generate with AI').first()).toBeVisible()

    await helpDialog.getByRole('button', { name: 'Relationships', exact: true }).click()
    await expect(helpDialog.getByText('Family tree').first()).toBeVisible()

    await helpDialog.getByRole('button', { name: 'Keyboard shortcuts', exact: true }).click()
    await expect(helpDialog.getByText(/Undo outside a text field/)).toBeVisible()
    await expect(helpDialog.getByText(/Redo/)).toBeVisible()
  })
})
