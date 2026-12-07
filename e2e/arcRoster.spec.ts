import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settleNav, onCards, openStoryTools } from './helpers/nav'
import { parkCursor } from './helpers/cursor'

/**
 * ARC-1, ARC-2 and ARC-3 — what the Arc grid puts in front of you.
 *
 * The ordering and filtering maths is unit-tested in
 * `src/lib/__tests__/arcRoster.test.ts`; this drives the grid itself, where the
 * question is whether the rows and cells actually read differently.
 */

/** The character name down the left-hand column, top to bottom. */
const rowNames = (page: Page) => page.evaluate(() =>
  Array.from(document.querySelectorAll('[role="grid"] tbody tr'))
    .map((tr) => (tr.querySelector('td')?.textContent ?? '').trim().split('\n')[0])
    .filter(Boolean),
)

test('the grid leads with who is in the book, and can put the blanks away', async ({ page }) => {
  test.setTimeout(120000)
  await resetDB(page)

  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Arc Roster')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)

  await page.getByTitle('Characters').click()
  await settleNav(page)
  for (const name of ['Frodo', 'Bill the Pony', 'Barrow-wight']) {
    await page.getByRole('button', { name: 'Add Character' }).first().click()
    await page.getByPlaceholder('Character name').fill(name)
    await page.getByRole('button', { name: 'Add Character' }).last().click()
    await expect(page.getByText(name).first()).toBeVisible()
  }

  await page.getByTitle('Manuscript').click()

  await onCards(page)
  await settleNav(page)
  await page.getByRole('button', { name: 'Create Timeline' }).click()
  for (const title of ['The Shire', 'Rivendell']) {
    await page.getByRole('button', { name: 'Add Chapter' }).first().click()
    await page.getByPlaceholder('Chapter title').fill(title)
    await page.getByRole('button', { name: 'Add Chapter' }).last().click()
    await expect(page.getByText(title).first()).toBeVisible()
  }
  for (const [idx, title] of [['0', 'Departure'], ['1', 'Council']] as const) {
    await page.getByTitle('Open chapter detail').nth(Number(idx)).click()
    await page.getByRole('main').getByRole('button', { name: 'Add Scene' }).first().click()
    await page.getByPlaceholder('Scene title').fill(title)
    await page.getByRole('button', { name: 'Add Scene' }).last().click()
    await expect(page.getByText(title).first()).toBeVisible()
    await page.getByRole('link', { name: /manuscript/i }).first().click()
    await onCards(page)
    await settleNav(page)
  }

  // Frodo is in both scenes and has state recorded in the first; Bill is in one
  // scene with nothing recorded; the Barrow-wight is in neither. Seeded through
  // the dev-only Dexie seam, as `characterArc.spec.ts` does — live queries pick
  // it up in place.
  await page.evaluate(async () => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as {
      characters: { toArray: () => Promise<{ id: string; name: string; worldId: string }[]> }
      events: { toArray: () => Promise<{ id: string; sortOrder: number; chapterId: string }[]>
                update: (id: string, changes: object) => Promise<unknown> }
      chapters: { toArray: () => Promise<{ id: string; number: number }[]> }
      characterSnapshots: { add: (r: object) => Promise<unknown> }
    }
    const chars = await db.characters.toArray()
    const chapters = (await db.chapters.toArray()).sort((a, b) => a.number - b.number)
    const events = await db.events.toArray()
    const first = events.find((e) => e.chapterId === chapters[0].id)!
    const second = events.find((e) => e.chapterId === chapters[1].id)!
    const frodo = chars.find((c) => c.name === 'Frodo')!
    const bill = chars.find((c) => c.name === 'Bill the Pony')!

    await db.events.update(first.id, { involvedCharacterIds: [frodo.id, bill.id] })
    await db.events.update(second.id, { involvedCharacterIds: [frodo.id] })
    await db.characterSnapshots.add({
      id: crypto.randomUUID(), worldId: frodo.worldId, characterId: frodo.id, eventId: first.id,
      isAlive: true, currentLocationMarkerId: null, currentMapLayerId: null,
      inventoryItemIds: [], inventoryNotes: '', statusNotes: '', travelModeId: null,
      sortKey: 10_000, createdAt: Date.now(), updatedAt: Date.now(),
    })
  })

  await openStoryTools(page)
  await page.getByRole('link', { name: 'Arc', exact: true }).click()
  await settleNav(page)

  // ── ARC-3 ────────────────────────────────────────────────────────────────
  // Most-seen first by default: Frodo (2 scenes), Bill (1), the Barrow-wight (0).
  await expect.poll(() => rowNames(page), { timeout: 20_000 })
    .toEqual(['Frodo', 'Bill the Pony', 'Barrow-wight'])

  // A–Z is still there, and it is the order the finding complained about — so
  // the assertion above is about the default, not about the only order there is.
  await page.getByRole('button', { name: 'A–Z' }).click()
  await expect.poll(() => rowNames(page), { timeout: 10_000 })
    .toEqual(['Barrow-wight', 'Bill the Pony', 'Frodo'])
  await page.getByRole('button', { name: 'Most seen' }).click()
  await expect.poll(() => rowNames(page), { timeout: 10_000 })
    .toEqual(['Frodo', 'Bill the Pony', 'Barrow-wight'])

  // ── ARC-1 ────────────────────────────────────────────────────────────────
  // Only Frodo has state recorded, so the control offers to put two away and
  // says so before you press it.
  const hide = page.getByRole('button', { name: 'Hide 2 with no recorded state' })
  await expect(hide).toBeVisible()
  await hide.click()
  await expect.poll(() => rowNames(page), { timeout: 10_000 }).toEqual(['Frodo'])
  const showing = page.getByRole('button', { name: 'Showing recorded only (2 hidden)' })
  await expect(showing).toBeVisible()
  // And it goes back, so this is a filter rather than a deletion.
  await showing.click()
  await expect.poll(() => rowNames(page), { timeout: 10_000 })
    .toEqual(['Frodo', 'Bill the Pony', 'Barrow-wight'])

  // ── ARC-2, UX-6-17 ───────────────────────────────────────────────────────
  // Frodo's state was authored in The Shire and carried into Rivendell. The
  // carried cell says so and recedes; the authored one does neither. It
  // recedes by its ink, the muted one, where it used to by opacity, which took
  // its words under AA (2.0:1 on Paper). Measured in the same read, so neither
  // half can pass vacuously.
  const cells = await page.evaluate(() => {
    const probe = document.createElement('span')
    document.body.append(probe)
    const ink = (v: string) => { probe.style.color = `hsl(var(${v}))`; return getComputedStyle(probe).color }
    const [foreground, muted] = [ink('--foreground'), ink('--muted-foreground')]
    probe.remove()
    const tds = Array.from(document.querySelectorAll('[role="grid"] tbody tr td'))
      .filter((td) => (td.textContent ?? '').includes('Alive'))
    return tds.map((td) => {
      const body = getComputedStyle(td.firstElementChild as Element)
      return {
        carried: (td.textContent ?? '').includes('Carried forward'),
        opacity: Number(body.opacity),
        ink: body.color === foreground ? 'foreground' : body.color === muted ? 'muted' : body.color,
      }
    })
  })
  expect(cells, 'two chapters of state for Frodo').toHaveLength(2)
  expect(cells[0]).toEqual({ carried: false, opacity: 1, ink: 'foreground' })
  expect(cells[1], 'the second chapter inherits, and recedes by its ink, not by fading').toEqual({ carried: true, opacity: 1, ink: 'muted' })
})

test('Clear filter clears the filter box, and only shows while the box holds something; the moment stays (UX-3-17, D-11)', async ({ page }) => {
  test.setTimeout(120000)
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Clear Filter')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await page.evaluate(async (id: string) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown>; bulkAdd: (v: unknown[]) => Promise<unknown> }>
    const now = Date.now()
    await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#888', createdAt: now, updatedAt: now })
    await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'One', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
    await db.events.add({ id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'The ferry', description: '', locationMarkerId: null, involvedCharacterIds: ['f', 'b'], involvedItemIds: [], tags: [], sortOrder: 0, status: 'draft', createdAt: now, updatedAt: now })
    await db.characters.bulkAdd([['f', 'Frodo'], ['b', 'Bill the Pony']].map(([cid, name]) => ({ id: cid, worldId: id, name, aliases: [], description: '', portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now })))
    // A state recorded, so the grid has something to draw.
    await db.characterSnapshots.add({ id: 's1', worldId: id, characterId: 'f', eventId: 'e1', isAlive: true, sortKey: 1, createdAt: now, updatedAt: now })
  }, worldId)
  await parkCursor(page, 'e1')
  await page.goto(`/#/worlds/${worldId}/arc`, { waitUntil: 'load' })
  await settleNav(page)
  const box = page.getByPlaceholder('Filter characters…')
  await expect(box).toBeVisible({ timeout: 30_000 })
  const clear = page.getByRole('button', { name: 'Clear filter' })
  // A moment chosen and nothing filtered: nothing to clear. It used to show here, and clear the moment.
  await expect(clear).toHaveCount(0)
  await box.fill('Fro')
  await expect(clear).toBeVisible()
  await clear.click()
  await expect(box).toHaveValue('')
  await expect(clear).toHaveCount(0)
  // And the moment is where it was.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kathala-ui') ?? '{}').state?.activeEventId)).toBe('e1')
})
