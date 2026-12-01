import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { waitForMapReady } from './helpers/map'

function labels(page: Page) {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const req = indexedDB.open('KathalaDB')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const all = req.result.transaction('mapLayers', 'readonly').objectStore('mapLayers').getAll()
          all.onsuccess = () => resolve(all.result.filter((l) => l.levelGroupId).map((l) => l.levelLabel))
          all.onerror = () => reject(all.error)
        }
      }),
  )
}

test('rename a floor from the switcher', async ({ page }) => {
  test.slow()

  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Aethel')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().match(/#\/worlds\/([^/]+)/)![1]

  // Generate a leveled castle (two floors).
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Generate locations with AI' }).click()
  await page.getByRole('textbox', { name: 'locations JSON' }).fill(JSON.stringify({
    locations: [
      { name: 'Castle', type: 'building', levels: [
        { name: 'Ground floor', children: [{ name: 'Great Hall' }] },
        { name: 'First floor', children: [{ name: 'Library' }] },
      ]},
    ],
  }))
  await page.getByRole('button', { name: 'Add locations' }).click()
  await waitForMapReady(page)

  // Open the castle so the floor switcher appears.
  await page.locator('[data-layer-drop]').filter({ hasText: 'Castle' }).first().click()
  const firstFloorBtn = page.getByRole('button', { name: 'First floor', exact: true })
  await expect(firstFloorBtn).toBeVisible()

  // Double-click to rename it to "Attic".
  await firstFloorBtn.dblclick()
  const input = page.getByRole('textbox', { name: 'Rename level' })
  await expect(input).toBeVisible()
  await input.fill('Attic')
  await input.press('Enter')

  await expect(page.getByRole('button', { name: 'Attic', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'First floor', exact: true })).toHaveCount(0)
  await expect.poll(async () => (await labels(page)).sort()).toEqual(['Attic', 'Ground floor'])

  /*
    UX-5-11: Enter left focus on <body>, the field it was in having gone. It
    goes back to the level's own button. UX-5-13: the switcher is a named
    group, and each pencil and trash names its level.
  */
  const levels = page.getByRole('group', { name: 'Levels' })
  await expect(levels.getByRole('button', { name: 'Attic', exact: true })).toBeFocused()
  await expect(levels.getByRole('button', { name: 'Rename Attic' })).toHaveCount(1)
  await expect(levels.getByRole('button', { name: 'Rename Ground floor' })).toHaveCount(1)
  await expect(levels.getByRole('button', { name: 'Delete Attic' })).toHaveCount(1)
  // By keyboard, and Escape, which also gave focus to <body>.
  await levels.getByRole('button', { name: 'Rename Ground floor' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('textbox', { name: 'Rename level' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(levels.getByRole('button', { name: 'Ground floor', exact: true })).toBeFocused()
})
