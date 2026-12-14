import { test, expect, type Page, type Locator } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { downloadLibraryBook } from './helpers/library'
import { inkUnder, belowAA, onTheme } from './helpers/ink'

/**
 * Part 6's consistency findings (docs/records/ux-fix-part6.md): the app saying
 * one thing one way.
 *
 *  - D-8, UX-3-22: deleting said *permanently* where Undo brings it back, and
 *    wore three weights; it says *Undo brings it back* where that is true, and
 *    the panels' deletes wear the map panels' quiet weight.
 *  - UX-3-23: the empty Maps screen offered each door twice, under two names.
 *  - UX-1-20, UX-3-27: smaller faults of layout, each measured.
 */

async function dracula(page: Page, reading = false): Promise<string> {
  await resetDB(page)
  const worldId = await downloadLibraryBook(page, 'Dracula')
  if (!reading) {
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { update: (id: string, v: unknown) => Promise<unknown> } }
      await db.worlds.update(id, { readingMode: false })
    }, worldId)
  }
  return worldId
}

const rows = (page: Page, table: string) => page.evaluate(async (t) => {
  const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { toArray: () => Promise<Array<Record<string, unknown>>> }>
  return db[t].toArray()
}, table)

/** The quiet weight: no fill of its own, and the danger ink, at AA on Paper and the default theme. */
async function expectQuiet(page: Page, button: Locator) {
  await expect(button).toBeVisible()
  const fill = await button.evaluate((b) => getComputedStyle(b).backgroundColor)
  expect(fill, 'a quiet delete has no fill').toMatch(/rgba\(0, 0, 0, 0\)|transparent/)
  await button.evaluate((b) => b.setAttribute('data-measure', ''))
  for (const theme of ['theme-paper', '']) {
    await onTheme(page, theme)
    const ink = await inkUnder(page, '[data-measure]')
    expect(ink.length).toBeGreaterThan(0)
    expect(belowAA(ink), `the delete's ink on ${theme || 'default'}`).toEqual([])
  }
  await button.evaluate((b) => b.removeAttribute('data-measure'))
}

test.describe('Deleting, in one voice (D-8)', () => {
  test.describe.configure({ timeout: 300_000 })

  test('an item: the confirm says Undo brings it back, and it does', async ({ page }) => {
    const worldId = await dracula(page)
    const item = (await rows(page, 'items'))[0] as { id: string; name: string }
    await page.goto(`/#/worlds/${worldId}/items/${item.id}`, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Delete item' }).click({ timeout: 60_000 })
    const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await expect(confirm).toContainText('Undo brings it back.')
    await expect(confirm).not.toContainText('permanently')
    await confirm.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect.poll(async () => (await rows(page, 'items')).some((i) => i.id === item.id)).toBe(false)
    // The promise kept.
    // The toast's Undo, the one with the word on it: the top bar's is named *Undo* too, once there is something to undo.
    await page.getByRole('button', { name: 'Undo', exact: true }).filter({ hasText: 'Undo' }).click()
    await expect.poll(async () => (await rows(page, 'items')).some((i) => i.id === item.id), { timeout: 15_000 }).toBe(true)
  })

  test('the relationship, faction and fact panels end in the quiet weight, and say what Undo does', async ({ page }) => {
    const worldId = await dracula(page)

    await page.goto(`/#/worlds/${worldId}/relationships`, { waitUntil: 'load' })
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 60_000 })
    await settle(page)
    await page.getByRole('button', { name: 'Clear the selected moment' }).click()
    // An edge, as clicking its line does: at the fitted zoom the labels are not drawn.
    await page.locator('.react-flow__edge').first().dispatchEvent('click', undefined, { timeout: 30_000 })
    // It was "Delete permanently", filled red, and Undo brought it back all along.
    await expect(page.getByRole('button', { name: 'Delete permanently' })).toHaveCount(0)
    await expectQuiet(page, page.getByRole('button', { name: 'Delete relationship', exact: true }))

    await page.goto(`/#/worlds/${worldId}/factions`, { waitUntil: 'load' })
    await page.locator('[data-faction-name]').first().click({ timeout: 60_000 })
    const faction = page.getByRole('button', { name: 'Delete faction', exact: true })
    await expectQuiet(page, faction)
    await faction.click()
    await expect(page.getByRole('alertdialog').or(page.getByRole('dialog')).last()).toContainText('Its memberships go with it. Undo brings them back.')
    await page.keyboard.press('Escape')

    const fact = (await rows(page, 'knowledgeFacts'))[0] as { title: string }
    await page.goto(`/#/worlds/${worldId}/knowledge`, { waitUntil: 'load' })
    await page.getByRole('main').getByText(fact.title, { exact: true }).first().click({ timeout: 60_000 })
    const deleteFact = page.getByRole('button', { name: 'Delete fact', exact: true })
    await expectQuiet(page, deleteFact)
    await deleteFact.click()
    await expect(page.getByRole('alertdialog').or(page.getByRole('dialog')).last()).toContainText('Undo brings it back.')
  })
})

test.describe('The empty Maps screen offers each door once (UX-3-23)', () => {
  test.describe.configure({ timeout: 180_000 })

  test('a heading like every screen, four doors under one name each, and a place that starts as no type', async ({ page }) => {
    await resetDB(page)
    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('The Office')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const worldId = page.url().match(/#\/worlds\/([^/]+)/)![1]
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })

    await expect(page.getByRole('heading', { level: 1, name: 'Maps' })).toBeVisible({ timeout: 30_000 })
    for (const door of ['Add a place', 'Upload Map', 'Start a blank map', 'Generate locations with AI']) {
      await expect(page.getByRole('button', { name: door, exact: true }), door).toHaveCount(1)
    }
    // The second names for the same doors, gone.
    await expect(page.getByRole('button', { name: 'Add Map', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Generate with AI', exact: true })).toHaveCount(0)

    // A place with no map: no type to begin with, and a button that says what the title says.
    await page.getByRole('button', { name: 'Add a place', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Add a place' })
    await expect(dialog.getByRole('button', { name: /^Type Custom$/ })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Add a place', exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Add Location' })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    // A map's picture is named for its layer.
    await page.getByRole('button', { name: 'Start a blank map', exact: true }).click()
    await expect(page.locator('.leaflet-image-layer').first()).toHaveAttribute('alt', 'Map: Places', { timeout: 30_000 })

    // A label on it: its colours named, as the faction and lore swatches are (UX-3-8).
    await page.getByRole('button', { name: /^Label$/ }).click()
    await page.locator('.leaflet-container').click({ position: { x: 300, y: 250 } })
    const colours = page.getByRole('button', { name: /^Colour: / })
    await expect(colours).toHaveCount(7, { timeout: 15_000 })
    const names = await colours.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
    expect(new Set(names).size).toBe(7)
    await expect(page.getByRole('button', { name: /^Colour: / }).and(page.locator('[aria-pressed="true"]'))).toHaveCount(1)
  })
})

test.describe('Smaller faults, measured (UX-1-20, UX-3-27)', () => {
  test.describe.configure({ timeout: 240_000 })

  test('the world list: no stray rule, and a long title wraps around nothing', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await resetDB(page)
    await page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
      const now = Date.now()
      await db.worlds.add({ id: 'w1', name: 'Strange Case of Dr Jekyll and Mr Hyde', description: '', coverImageId: null, theme: null, createdAt: now, updatedAt: now })
    })
    await page.goto('/#/', { waitUntil: 'load' })
    const title = page.getByRole('heading', { name: 'Strange Case of Dr Jekyll and Mr Hyde' })
    await expect(title).toBeVisible({ timeout: 30_000 })
    const lines = await title.evaluate((h) => Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)))
    // Three lines, around actions that were invisible and still took their width.
    expect(lines).toBeLessThanOrEqual(2)

    // The two groups are told apart by their headings; no rule stands alone between them.
    await expect(page.getByRole('group', { name: 'Start something new' })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Bring something in' })).toBeVisible()
    const rules = await page.locator('.w-px.self-stretch').count()
    expect(rules).toBe(0)

    // Import a manuscript: room between the last field and the buttons.
    await page.getByRole('button', { name: 'Import Manuscript', exact: true }).first().click()
    const dialog = page.getByRole('dialog')
    const name = dialog.getByLabel('World name')
    await expect(name).toBeVisible()
    const gap = await dialog.evaluate((d) => {
      const input = d.querySelector('#ms-world-name')!.getBoundingClientRect()
      const cancel = Array.from(d.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Cancel')!.getBoundingClientRect()
      return cancel.top - input.bottom
    })
    expect(gap).toBeGreaterThanOrEqual(12)
  })

  test('faction cards in a row put their titles on one line; a chosen scene stays inside its chip', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const worldId = await dracula(page)
    await page.goto(`/#/worlds/${worldId}/factions`, { waitUntil: 'load' })
    const names = page.locator('[data-faction-name]')
    await expect(names.nth(2)).toBeVisible({ timeout: 60_000 })
    const tops = await names.evaluateAll((els) => els.map((e) => ({
      row: Math.round(e.closest('button')!.getBoundingClientRect().top),
      top: Math.round(e.getBoundingClientRect().top),
    })))
    // The cards of each row: one title line. They sat at y=188 and y=198, centred in cards of different heights.
    const byRow = new Map<number, Set<number>>()
    for (const t of tops) byRow.set(t.row, (byRow.get(t.row) ?? new Set()).add(t.top))
    expect(tops.length).toBeGreaterThan(2)
    expect([...byRow.values()].every((s) => s.size === 1), JSON.stringify(tops)).toBe(true)

    // The lore editor's Revealed at, set to a scene with a long title: the text ends before the chevron.
    const page0 = (await rows(page, 'lorePages'))[0] as { id: string }
    const longest = (await rows(page, 'events') as Array<{ id: string; title: string }>).sort((a, b) => b.title.length - a.title.length)[0]
    await page.evaluate(async ([pid, eid]) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { lorePages: { update: (id: string, v: unknown) => Promise<unknown> } }
      await db.lorePages.update(pid, { visibleFromEventId: eid })
    }, [page0.id, longest.id])
    await page.goto(`/#/worlds/${worldId}/lore/${page0.id}`, { waitUntil: 'load' })
    const chip = page.getByRole('button', { name: /^Revealed at / })
    await expect(chip).toBeVisible({ timeout: 60_000 })
    const fit = await chip.evaluate((b) => {
      const box = b.getBoundingClientRect()
      const text = b.querySelector('span')!.getBoundingClientRect()
      const chevron = b.querySelector('svg:last-of-type')!.getBoundingClientRect()
      return { textEnds: text.right, chevronStarts: chevron.left, chevronEnds: chevron.right, chipEnds: box.right, overflow: b.scrollWidth > b.clientWidth + 1 }
    })
    expect(fit.textEnds).toBeLessThanOrEqual(fit.chevronStarts)
    expect(fit.chevronEnds).toBeLessThanOrEqual(fit.chipEnds)
    expect(fit.overflow).toBe(false)
  })

  test('a page not reached yet is headed as a heading is, capitalised', async ({ page }) => {
    const worldId = await dracula(page, true)
    // The last item the book introduces: not reached at the first scene.
    const items = await rows(page, 'items') as Array<{ id: string; name: string }>
    const main = page.getByRole('main')
    const notReached = main.getByText('You have not reached this item yet')
    let shown = false
    for (const item of items.slice().reverse()) {
      await page.goto(`/#/worlds/${worldId}/items/${item.id}`, { waitUntil: 'load' })
      /*
        Wait for *this* item's page before asking which kind it is. A change of
        hash is not a page load, so the previous item's page is still drawn when
        `goto` returns — and `isVisible` does not wait (its `timeout` is
        ignored). The loop used to read that lingering page, stop on an item the
        reader had in fact reached, and find the sentence gone a moment later:
        3 runs in 16 with four workers.
      */
      await expect(main.getByRole('heading', { level: 2, name: item.name, exact: true }).or(notReached)).toBeVisible()
      if (await notReached.isVisible()) { shown = true; break }
    }
    expect(shown, 'an item not reached yet').toBe(true)
    await expect(main.getByRole('heading', { level: 2, name: 'Item', exact: true })).toBeVisible()
    // The word as the sentence uses it, gone from the heading.
    await expect(page.getByRole('heading', { name: 'item', exact: true })).toHaveCount(0)
  })
})
