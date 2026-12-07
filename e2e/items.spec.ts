import { test, expect } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { openStoryTools } from './helpers/nav'

test.describe('Item management', () => {
  test.beforeEach(async ({ page }) => {
    await resetDB(page)

    // Create a world and navigate to Items
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Item World')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)

    await openStoryTools(page)
    await page.getByRole('link', { name: 'Items', exact: true }).click()
  })

  test('shows empty state on items page', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Add Item' }).first()).toBeVisible()
  })

  test('creates a new item', async ({ page }) => {
    await page.getByRole('button', { name: 'Add Item' }).first().click()
    await expect(page.getByRole('heading', { name: 'Add Item' })).toBeVisible()

    await page.getByPlaceholder('Item name').fill('Excalibur')
    await page.getByPlaceholder('Brief description...').fill('A legendary sword')
    await page.getByRole('button', { name: 'Add Item' }).last().click()

    await expect(page.getByRole('heading', { name: 'Add Item' })).not.toBeVisible()
    await expect(page.getByText('Excalibur').first()).toBeVisible()
  })

  test('requires a name to create an item', async ({ page }) => {
    await page.getByRole('button', { name: 'Add Item' }).first().click()
    await expect(page.getByRole('heading', { name: 'Add Item' })).toBeVisible()
    const saveBtn = page.getByRole('button', { name: 'Add Item' }).last()
    await expect(saveBtn).toBeDisabled()
  })

  test('cancels item creation', async ({ page }) => {
    await page.getByRole('button', { name: 'Add Item' }).first().click()
    await page.getByPlaceholder('Item name').fill('Ghost Item')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('heading', { name: 'Add Item' })).not.toBeVisible()
    await expect(page.getByText('Ghost Item')).not.toBeVisible()
  })

  test('opens item detail from the roster card', async ({ page }) => {
    await page.getByRole('button', { name: 'Add Item' }).first().click()
    await page.getByPlaceholder('Item name').fill('The Ring')
    await page.getByRole('button', { name: 'Add Item' }).last().click()

    // Creating stays on the roster now (HB-7a), so the card is what opens the
    // detail — which is the path a writer takes for every item after the first.
    await expect(page).toHaveURL(/#\/worlds\/[^/]+\/items$/)
    await page.getByRole('main').getByText('The Ring').first().click()
    await expect(page).toHaveURL(/#\/worlds\/.+\/items\/.+/)
    await expect(page.getByText('The Ring').first()).toBeVisible()
  })

  test('filters items by search input', async ({ page }) => {
    // Two items in one go: creating stays on the roster (HB-7a), so this no
    // longer walks back from the detail page between them.
    await page.getByRole('button', { name: 'Add Item' }).first().click()
    await page.getByPlaceholder('Item name').fill('Mjolnir')
    await page.getByRole('button', { name: 'Add another item' }).click()
    await page.getByPlaceholder('Item name').fill('Shield of Aegis')
    await page.getByRole('button', { name: 'Add Item' }).last().click()
    await expect(page.getByText('Shield of Aegis').first()).toBeVisible()

    // Filter by search
    await page.getByPlaceholder('Search items…').fill('Mjolnir')
    await expect(page.getByText('Mjolnir').first()).toBeVisible()
    await expect(page.getByText('Shield of Aegis')).not.toBeVisible()
  })
})
