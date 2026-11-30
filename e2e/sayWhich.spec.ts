import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { downloadLibraryBook } from './helpers/library'

/**
 * Part 6 of the UX expert fixes: every control says what it is, and which one
 * (docs/records/ux-fix-part6.md). The review read each screen with a screen
 * reader's eyes and found buttons named only by their icon, a row of ten
 * colour swatches named nothing, graph edges named by database ids, forty Tab
 * stops that did nothing, and triggers that said their field and not their
 * answer.
 *
 * Each check pairs what must not be there with what must, so a screen that
 * failed to render cannot pass it.
 */

async function dracula(page: Page): Promise<string> {
  await resetDB(page)
  const worldId = await downloadLibraryBook(page, 'Dracula')
  // A writer's view: the Library opens its books in reading mode.
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { update: (id: string, v: unknown) => Promise<unknown> } }
    await db.worlds.update(id, { readingMode: false })
  }, worldId)
  return worldId
}

/** The first id in a table that matches, read from the store. */
const firstId = (page: Page, table: string, field?: string) => page.evaluate(async ([t, f]) => {
  const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { toArray: () => Promise<Array<Record<string, string>>> }>
  const rows = await db[t].toArray()
  return rows[0]?.[f ?? 'id'] ?? null
}, [table, field] as const)

test.describe('Every control says what it is', () => {
  test.describe.configure({ timeout: 240_000 })

  test('the map: markers by their place, the chevrons by what they choose', async ({ page }) => {
    const worldId = await dracula(page)
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    const markers = page.locator('.leaflet-marker-icon')
    await expect(markers.first()).toBeVisible({ timeout: 60_000 })
    await settle(page)

    // Every marker has a name, and they are places' names: not one is blank (UX-3-8).
    const names = await markers.evaluateAll((els) => els.map((e) => e.getAttribute('title') ?? ''))
    expect(names.length).toBeGreaterThan(3)
    expect(names.filter((n) => !n.trim())).toEqual([])
    const places = await page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { locationMarkers: { toArray: () => Promise<Array<{ name: string }>> } }
      return (await db.locationMarkers.toArray()).map((m) => m.name)
    })
    expect(names.some((n) => places.includes(n))).toBe(true)

    // The chevrons beside the filter chips say what they open, and whether it is open.
    const chooseCast = page.getByRole('button', { name: 'Choose which characters to show' })
    await expect(chooseCast).toHaveAttribute('aria-expanded', 'false')
    await chooseCast.click()
    await expect(chooseCast).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('button', { name: 'Choose which kinds of place to show' })).toHaveAttribute('aria-expanded', 'false')
  })

  test('the relationship graph: edges by the people they join, and no dead Tab stops', async ({ page }) => {
    const worldId = await dracula(page)
    await page.goto(`/#/worlds/${worldId}/relationships`, { waitUntil: 'load' })
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 60_000 })
    await settle(page)
    // The whole book: at its first scene no relationship has begun.
    await page.getByRole('button', { name: 'Clear the selected moment' }).click()

    const edges = page.locator('.react-flow__edge')
    await expect.poll(() => edges.count(), { timeout: 30_000 }).toBeGreaterThan(0)
    const labels = await edges.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))
    // Named by people, never by ids: React Flow's default is "Edge from <id> to <id>" (UX-3-9).
    expect(labels.filter((l) => /Edge from|^$/.test(l))).toEqual([])
    const people = await page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { characters: { toArray: () => Promise<Array<{ name: string }>> } }
      return (await db.characters.toArray()).map((c) => c.name)
    })
    expect(labels.every((l) => people.some((p) => l.startsWith(`${p} and `)))).toBe(true)

    // Out of the Tab order: nodes and edges did nothing on Enter, and were forty stops.
    const nodes = page.locator('.react-flow__node')
    expect(await nodes.count()).toBeGreaterThan(1)
    await expect(page.locator('.react-flow__node[tabindex="0"], .react-flow__edge[tabindex="0"]')).toHaveCount(0)
  })

  test('the faction panel: swatches by their colour, and the tag and relation removers by what they remove', async ({ page }) => {
    const worldId = await dracula(page)
    await page.goto(`/#/worlds/${worldId}/factions`, { waitUntil: 'load' })
    const card = page.locator('[data-faction-name]').first()
    await expect(card).toBeVisible({ timeout: 60_000 })
    await card.click()

    const colours = page.getByRole('group', { name: 'Colour' })
    const swatches = colours.getByRole('button')
    await expect(swatches).toHaveCount(10)
    const names = await swatches.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))
    // Named, each by a word, and no two alike: "Colour: red", "Colour: teal"…
    expect(names.every((n) => /^Colour: [a-z]+$/.test(n))).toBe(true)
    expect(new Set(names).size).toBe(10)
    // Pressed says which is the faction's; choosing one moves it.
    await swatches.nth(3).click()
    await expect(swatches.nth(3)).toHaveAttribute('aria-pressed', 'true')
    await expect(swatches.nth(4)).toHaveAttribute('aria-pressed', 'false')
    await expect(colours.getByRole('textbox', { name: 'Custom colour' }).or(colours.getByLabel('Custom colour'))).toHaveCount(1)

    // A new lore category's colours, the same way.
    await page.goto(`/#/worlds/${worldId}/lore`, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'New category' }).click({ timeout: 60_000 })
    const lore = page.getByRole('button', { name: /^Colour: [a-z]+$/ })
    expect(await lore.count()).toBeGreaterThan(4)
    const loreNames = await lore.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
    expect(new Set(loreNames).size).toBe(loreNames.length)
    await expect(lore.and(page.locator('[aria-pressed="true"]'))).toHaveCount(1)
  })

  test('the Arc grid has row headers, a heading, and a filter that says what it filters', async ({ page }) => {
    const worldId = await dracula(page)
    await page.goto(`/#/worlds/${worldId}/arc`, { waitUntil: 'load' })
    await expect(page.getByRole('heading', { level: 1, name: 'Character Arc' })).toBeVisible({ timeout: 60_000 })
    const grid = page.getByRole('grid', { name: 'Character arc grid' })
    await expect(grid.getByRole('rowheader').first()).toBeVisible()
    // One row header a row, the first column; the corner is a column header (UX-3-20).
    const rows = await grid.getByRole('row').count()
    expect(await grid.getByRole('rowheader').count()).toBe(rows - 1)
    expect(await grid.getByRole('columnheader').count()).toBeGreaterThan(1)
    await expect(page.getByPlaceholder('Filter characters…')).toBeVisible()

    // Over threads it said "characters" (UX-2-25).
    await page.goto(`/#/worlds/${worldId}/arc?lanes=threads`, { waitUntil: 'load' })
    await expect(page.getByPlaceholder('Filter threads…')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByPlaceholder('Filter characters…')).toHaveCount(0)
  })

  test('a trigger named by a plain label says its answer too, once one is chosen', async ({ page }) => {
    const worldId = await dracula(page)
    const pageId = await firstId(page, 'lorePages')
    await page.goto(`/#/worlds/${worldId}/lore/${pageId}`, { waitUntil: 'load' })
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toBeVisible({ timeout: 60_000 })
    // Its links say what they are: "1 linked" said nothing of what (UX-3-10).
    await expect(page.getByRole('button', { name: /^(\d+ linked entities|Link entities)$/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^\d+ linked$/ })).toHaveCount(0)

    // "Revealed at" and its value, never the label alone (UX-3-10, CLAUDE.md on <Field>).
    const revealed = page.getByRole('button', { name: /^Revealed at / })
    await expect(revealed).toBeVisible()
    const before = await revealed.textContent()
    await expect(revealed).toHaveAccessibleName(`Revealed at ${before?.trim()}`)
    await revealed.click()
    await page.getByRole('option').nth(2).click()
    const after = (await revealed.textContent())?.trim()
    expect(after).not.toBe(before?.trim())
    await expect(revealed).toHaveAccessibleName(`Revealed at ${after}`)

    // A fact's title and its two pickers, on Knowledge.
    const factTitle = await firstId(page, 'knowledgeFacts', 'title')
    await page.goto(`/#/worlds/${worldId}/knowledge`, { waitUntil: 'load' })
    await page.getByRole('main').getByText(factTitle!, { exact: true }).first().click({ timeout: 60_000 })
    await expect(page.getByRole('textbox', { name: 'Fact', exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: /^Reader learns at .+/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Becomes true at .+/ })).toBeVisible()
    // Who would have learned it where: each "+ learned it" says whose row it is (UX-3-10).
    const learned = page.getByRole('button', { name: /^\+ learned it/ })
    await expect.poll(() => learned.count(), { timeout: 15_000 }).toBeGreaterThan(0)
    const whose = await learned.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))
    expect(whose.every((w) => /^\+ learned it: \S/.test(w)), whose.join(' | ')).toBe(true)
  })

  test('a character: the colour field, and each goal box by its kind', async ({ page }) => {
    const worldId = await dracula(page)
    const characterId = await firstId(page, 'characterGoals', 'characterId')
    await page.goto(`/#/worlds/${worldId}/characters/${characterId}`, { waitUntil: 'load' })
    await page.getByRole('main').getByRole('button', { name: 'Edit', exact: true }).click({ timeout: 60_000 })
    // The swatch is the field's control, so its label names it (UX-2-25).
    const colour = page.getByLabel('Colour', { exact: true })
    await expect(colour).toBeVisible({ timeout: 60_000 })
    await expect(colour).toHaveAttribute('type', 'color')
    await expect(page.getByText('Arc colour')).toHaveCount(0)

    await page.goto(`/#/worlds/${worldId}/characters/${characterId}?tab=goals`, { waitUntil: 'load' })
    const goal = page.getByRole('textbox', { name: /^(Want|Need|Fear|Flaw)$/ }).first()
    await expect(goal).toBeVisible({ timeout: 30_000 })
    // Named for its kind, not its placeholder.
    await expect(page.getByRole('textbox', { name: 'What drives them…' })).toHaveCount(0)
  })
})

test.describe('Repeated controls say which row they are in', () => {
  test.describe.configure({ timeout: 180_000 })

  test('world cards, chapter rows and the binder count', async ({ page }) => {
    await resetDB(page)
    const ids = await page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown>; bulkAdd: (v: unknown[]) => Promise<unknown> }>
      const now = Date.now()
      const world = (id: string, name: string) => ({ id, name, description: '', coverImageId: null, theme: null, createdAt: now, updatedAt: now })
      await db.worlds.bulkAdd([world('w1', 'The Ferry'), world('w2', 'The Lighthouse')])
      await db.timelines.add({ id: 'tl', worldId: 'w1', name: 'Main', description: '', color: '#888', createdAt: now, updatedAt: now })
      await db.chapters.bulkAdd([1, 2].map((n) => ({ id: `c${n}`, worldId: 'w1', timelineId: 'tl', number: n, title: n === 1 ? 'Crossing' : 'Landing', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })))
      await db.events.bulkAdd([
        { id: 'e1', worldId: 'w1', chapterId: 'c1', timelineId: 'tl', title: 'Fog', description: '', locationMarkerId: null, involvedCharacterIds: [], involvedItemIds: [], tags: [], sortOrder: 0, status: 'draft', createdAt: now, updatedAt: now },
        { id: 'e2', worldId: 'w1', chapterId: 'c2', timelineId: 'tl', title: 'Dock', description: '', locationMarkerId: null, involvedCharacterIds: [], involvedItemIds: [], tags: [], sortOrder: 0, status: 'draft', createdAt: now, updatedAt: now },
        { id: 'e3', worldId: 'w1', chapterId: 'c2', timelineId: 'tl', title: 'Rope', description: '', locationMarkerId: null, involvedCharacterIds: [], involvedItemIds: [], tags: [], sortOrder: 1, status: 'draft', createdAt: now, updatedAt: now },
      ])
      return { w1: 'w1' }
    })
    await page.goto('/#/', { waitUntil: 'load' })

    // Two cards, each Export and Delete named for its world, so a list of them is not "Delete, Delete".
    for (const name of ['The Ferry', 'The Lighthouse']) {
      await expect(page.getByRole('button', { name: `Export ${name} (single file)` })).toHaveCount(1, { timeout: 30_000 })
      await expect(page.getByRole('button', { name: `Delete ${name}`, exact: true })).toHaveCount(1)
    }
    await expect(page.getByRole('button', { name: 'Delete world', exact: true })).toHaveCount(0)

    // A chapter row's button says which chapter.
    await page.goto(`/#/worlds/${ids.w1}/manuscript?view=cards`, { waitUntil: 'load' })
    const main = page.getByRole('main')
    // Nine "View from here" read alike (UX-1-12): each says its chapter.
    await expect(main.getByRole('button', { name: /^(View from here|Viewing): chapter 1$/ })).toHaveCount(1, { timeout: 30_000 })
    await expect(main.getByRole('button', { name: /^(View from here|Viewing): chapter 2$/ })).toHaveCount(1)

    // The binder counts in words: "1 scene", never "1 scenes"; and "2 scenes".
    const binder = page.getByRole('tree')
    await expect(binder.getByRole('treeitem', { name: /Crossing/ })).toHaveAccessibleName(/1 scene$/)
    await expect(binder.getByRole('treeitem', { name: /Landing/ })).toHaveAccessibleName(/2 scenes$/)
  })
})

test.describe('A trigger says its field and its answer once each (UX-4-8)', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Research, the family tree and a succession', async ({ page }) => {
    await resetDB(page)
    await page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown>; bulkAdd: (v: unknown[]) => Promise<unknown> }>
      const now = Date.now()
      await db.worlds.add({ id: 'w', name: 'The Heights', description: '', coverImageId: null, theme: null, createdAt: now, updatedAt: now })
      const person = (id: string, name: string) => ({ id, worldId: 'w', name, description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
      await db.characters.bulkAdd([person('a', 'Mr Earnshaw'), person('b', 'Hindley'), person('c', 'Catherine')])
      const kin = (id: string, parent: string, child: string, order: number) => ({ id, worldId: 'w', characterAId: parent, characterBId: child, label: 'parent and child', strength: 'bond', sentiment: 'neutral', description: '', isBidirectional: true, startEventId: null, kinship: { kind: 'parent', parent: 'birth', order, parentId: parent, own: true }, createdAt: now, updatedAt: now })
      await db.relationships.bulkAdd([kin('k1', 'a', 'b', 0), kin('k2', 'a', 'c', 1)])
      await db.successions.add({ id: 's', worldId: 'w', title: 'the Heights', founderId: 'a', rule: 'eldest', line: [], createdAt: now, updatedAt: now })
    })

    // Research: a plain label and its value; and a value that already says the label, said once.
    await page.goto('/#/worlds/w/research', { waitUntil: 'load' })
    await expect(page.getByRole('button', { name: 'Kind Every kind', exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Attached to anything', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Every kind Every kind|Attached to Attached to/ })).toHaveCount(0)

    // The family tree: who it is around, and how far — the second named by what it shows.
    await page.goto('/#/worlds/w/family', { waitUntil: 'load' })
    const around = page.getByRole('button', { name: /^Around (?!them$)/ })
    await expect(around).toBeVisible({ timeout: 30_000 })
    const who = (await around.textContent())!.trim()
    await expect(around).toHaveAccessibleName(`Around ${who}`)
    await expect(page.getByRole('button', { name: /^\d generations? each way$/ })).toBeVisible()

    // A succession's rule.
    await expect(page.getByRole('button', { name: 'Rule for the Heights Eldest first', exact: true })).toBeVisible()
  })
})
