import { test, expect } from '@playwright/test'
import { resetDB } from './helpers/reset'

const MANUSCRIPT = [
  '# My Imported Novel',
  '',
  '## Chapter 1: Beginnings',
  '',
  'It was a dark and stormy night.',
  '',
  '* * *',
  '',
  'Then the sun rose.',
  '',
  '## Chapter 2: The Journey',
  '',
  'They set out at dawn.',
].join('\n')

test.describe('Import Manuscript', () => {
  test.beforeEach(async ({ page }) => {
    await resetDB(page)
  })

  test('imports a pasted manuscript into a new world with chapters and prose', async ({ page }) => {
    await page.getByRole('button', { name: 'Import Manuscript' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Import a Manuscript' })
    await expect(dialog).toBeVisible()

    // Paste the draft — the live preview should parse it.
    await dialog.getByLabel('Manuscript text').fill(MANUSCRIPT)
    await expect(dialog.getByText(/3 scenes ·/)).toBeVisible()

    // The book title is detected and prefilled as the world name.
    await expect(dialog.getByLabel('World name')).toHaveValue('My Imported Novel')

    // Preview lists the parsed chapters (exact text scopes to the list spans,
    // not the textarea whose value also contains these words).
    await expect(dialog.getByText('Beginnings', { exact: true })).toBeVisible()
    await expect(dialog.getByText('The Journey', { exact: true })).toBeVisible()

    // Import → lands in the new world.
    await dialog.getByRole('button', { name: /^Import/ }).click()
    await expect(page).toHaveURL(/#\/worlds\//)

    // The Manuscript's Read shows the imported prose stitched back together.
    await page.getByRole('link', { name: /manuscript/i }).click()
    await page.getByRole('group', { name: 'Layout', exact: true }).getByRole('button', { name: 'Read', exact: true }).click()
    await expect(page.getByText('It was a dark and stormy night.')).toBeVisible()
    await expect(page.getByText('Then the sun rose.')).toBeVisible()
    await expect(page.getByText('They set out at dawn.')).toBeVisible()
  })

  test('disables import until a parseable draft is entered', async ({ page }) => {
    await page.getByRole('button', { name: 'Import Manuscript' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Import a Manuscript' })
    await expect(dialog).toBeVisible()

    // Nothing pasted yet → the import button is disabled.
    const importBtn = dialog.getByRole('button', { name: /^Import/ })
    await expect(importBtn).toBeDisabled()

    await dialog.getByLabel('Manuscript text').fill('## Chapter 1\n\nSome prose.')
    await expect(importBtn).toBeEnabled()
  })
})
