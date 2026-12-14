import { test, expect } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide } from './helpers/nav'
import { settle } from './helpers/settle'

test.describe('Journalled bulk AI section imports preserve Undo', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Characters and Lore AI section imports undo/redo in one step and keep prior Undo history', async ({ page }) => {
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Section AI Undo World')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const worldId = page.url().split('/worlds/')[1].split('/')[0]
    await dismissFirstRunGuide(page)

    const main = page.getByRole('main')
    // Both lore tables in one read, so the pair can never straddle a write.
    const loreCounts = () => page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as {
        transaction: (mode: string, tables: string[], fn: () => Promise<unknown>) => Promise<unknown>
        lorePages: { where: (k: string) => { equals: (v: string) => { count: () => Promise<number> } } }
        loreCategories: { where: (k: string) => { equals: (v: string) => { count: () => Promise<number> } } }
      }
      let counts = { pages: -1, cats: -1 }
      await db.transaction('r', ['lorePages', 'loreCategories'], async () => {
        counts = {
          pages: await db.lorePages.where('worldId').equals(id).count(),
          cats: await db.loreCategories.where('worldId').equals(id).count(),
        }
      })
      return counts
    }, worldId)
    // The first counts that differ from `from`: polled until they move, and that reading kept.
    const firstMoved = async (from: { pages: number; cats: number }) => {
      let seen = from
      await expect.poll(async () => (seen = await loreCounts()), { timeout: 15_000 }).not.toEqual(from)
      return seen
    }

    // 1. Create a character manually so there is an existing edit on the Undo stack.
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Characters' }).click()
    await page.getByRole('button', { name: 'Add Character' }).first().click()
    await page.getByLabel(/^Name/i).fill('Alice')
    await page.getByRole('button', { name: 'Add Character' }).last().click()
    await expect(main.getByText('Alice')).toBeVisible({ timeout: 15_000 })

    // 2. Import characters via Generate with AI (updates Alice + adds Orin and Nyx).
    await page.getByRole('button', { name: 'Generate with AI' }).click()
    const charDialog = page.getByRole('dialog')
    await expect(charDialog).toBeVisible()
    await charDialog.getByLabel('characters JSON').fill(JSON.stringify({
      characters: [
        { name: 'Alice', description: 'Harbor cartographer', aliases: ['Ali'] },
        { name: 'Orin', description: 'Shipwright' },
        { name: 'Nyx', description: 'Lookout' },
      ],
    }))
    await charDialog.getByRole('button', { name: 'Add characters' }).click()
    await expect(charDialog.getByRole('status')).toContainText('Added 2 characters · updated 1')
    await charDialog.getByRole('button', { name: 'Done' }).click()
    await expect(charDialog).toHaveCount(0)

    await expect(main.getByText('Orin')).toBeVisible()
    await expect(main.getByText('Nyx')).toBeVisible()

    // 3. Undo button shows the grouped AI section import label — prior history was NOT cleared.
    const undoBtn = page.getByRole('button', { name: /^Undo/ })
    await expect(undoBtn).toBeEnabled()
    await expect(undoBtn).toHaveAttribute('title', /Imported 2 & updated 1 characters/i)

    // Single Undo reverses both added characters AND Alice's in-place update.
    await undoBtn.click()
    await settle(page)
    await expect(main.getByText('Orin')).toHaveCount(0)
    await expect(main.getByText('Nyx')).toHaveCount(0)
    await expect(main.getByText('Alice')).toBeVisible()

    // Verify Alice's description reverted and prior manual createCharacter is still undoable.
    const aliceDesc = await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as {
        characters: { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<Array<{ name: string; description: string }>> } } }
      }
      return (await db.characters.where('worldId').equals(id).toArray()).find((c) => c.name === 'Alice')?.description ?? null
    }, worldId)
    expect(aliceDesc).toBe('')

    await expect(undoBtn).toBeEnabled()
    await undoBtn.click()
    await settle(page)
    await expect(main.getByText('Alice')).toHaveCount(0)

    // Redo twice brings back Alice, then the AI character import.
    const redoBtn = page.getByRole('button', { name: /^Redo/ })
    await expect(redoBtn).toBeEnabled()
    await redoBtn.click()
    await settle(page)
    await expect(main.getByText('Alice')).toBeVisible()
    await expect(redoBtn).toBeEnabled()
    await redoBtn.click()
    await settle(page)
    await expect(main.getByText('Orin')).toBeVisible()
    await expect(main.getByText('Nyx')).toBeVisible()

    // 4. Navigate to Lore via URL and test Lore AI import with auto-created categories.
    await page.goto(`/#/worlds/${worldId}/lore`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: 'Generate with AI' }).click()
    const loreDialog = page.getByRole('dialog')
    await expect(loreDialog).toBeVisible()
    await loreDialog.getByLabel('lore pages JSON').fill(JSON.stringify({
      lore: [
        { title: 'Tide Laws', category: 'Law', body: 'Harbor statutes.' },
        { title: 'Salt Oath', category: 'Customs', body: 'Sworn at low water.' },
      ],
    }))
    await loreDialog.getByRole('button', { name: 'Add lore pages' }).click()
    await expect(loreDialog.getByRole('status')).toContainText('Added 2 lore pages')
    await loreDialog.getByRole('button', { name: 'Done' }).click()
    await expect(loreDialog).toHaveCount(0)

    await expect(main.getByText('Tide Laws').first()).toBeVisible()
    await expect(main.getByText('Salt Oath').first()).toBeVisible()
    await expect(undoBtn).toHaveAttribute('title', /Imported 2 lore pages/i)

    // Single Undo removes both lore pages AND both auto-created categories.
    await undoBtn.click()
    await settle(page)
    /*
      Waited for, then read whole. The click returns before the undo has
      committed — it reads the journal first, then writes in one transaction —
      and `settle` can see a still screen before it lands. The two counts used
      to be separate reads taken once, so one straddled the commit and reported
      2 pages and 0 categories (3 runs in 16 with four workers): an undo that
      looked half done and was not, since the journal showed it whole.

      Not a plain poll for the answer, which would wait straight through a
      genuinely half-done undo. Wait for the counts to move, and then the first
      reading that moved must be all of it.
    */
    expect(await firstMoved({ pages: 2, cats: 2 })).toEqual({ pages: 0, cats: 0 })

    // Redo restores both lore pages AND both categories.
    await expect(redoBtn).toBeEnabled()
    await redoBtn.click()
    await settle(page)
    expect(await firstMoved({ pages: 0, cats: 0 })).toEqual({ pages: 2, cats: 2 })
  })
})
