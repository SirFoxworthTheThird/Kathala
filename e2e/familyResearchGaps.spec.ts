import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide } from './helpers/nav'

/**
 * Part 7 of the second UX plan, family, research and the calendar
 * (docs/records/ux-fix-2-part7.md): *Chosen by hand* starts from the line
 * *Eldest first* had (UX-4-10, D-7); the long pickers filter (UX-4-14); and
 * UX-4-19's smaller gaps, each where a writer meets it.
 */

test.describe.configure({ timeout: 180_000 })

type Db = Record<string, {
  add: (v: unknown) => Promise<unknown>
  bulkAdd: (v: unknown[]) => Promise<unknown>
  get: (k: string) => Promise<Record<string, unknown> | undefined>
}>

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

const focusedName = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null
  if (!a || a === document.body) return 'BODY'
  return a.getAttribute('aria-label') ?? (a.textContent ?? '').trim()
})

const get = (page: Page, table: string, id: string) => page.evaluate(async ({ table, id }) => {
  const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
  return db[table].get(id)
}, { table, id })

async function blank(page: Page, name: string): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  return worldId
}

/** Mr Earnshaw and his three children, the third adopted: `keyboardFocus.spec.ts`'s. */
async function earnshaws(page: Page): Promise<string> {
  const worldId = await blank(page, 'The Heights')
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    const now = Date.now()
    const person = (pid: string, name: string) => ({ id: pid, worldId: id, name, description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
    await db.characters.bulkAdd([person('earnshaw', 'Mr Earnshaw'), person('hindley', 'Hindley'), person('cathy', 'Catherine'), person('heathcliff', 'Heathcliff')])
    const rel = (rid: string, child: string, parent: string, order: number) => ({
      id: rid, worldId: id, characterAId: 'earnshaw', characterBId: child, label: 'family', strength: 'bond', sentiment: 'neutral', description: '',
      isBidirectional: true, startEventId: null, kinship: { kind: 'parent', parentId: 'earnshaw', parent, order, own: true }, createdAt: now, updatedAt: now,
    })
    await db.relationships.bulkAdd([rel('k1', 'hindley', 'birth', 0), rel('k2', 'cathy', 'birth', 1), rel('k3', 'heathcliff', 'adoptive', 2)])
    await db.successions.add({ id: 's1', worldId: id, title: 'The Heights', founderId: 'earnshaw', rule: 'eldest', line: [], createdAt: now, updatedAt: now })
  }, worldId)
  return worldId
}

test('Chosen by hand starts from the eldest-first line, and keeps a line already made (UX-4-10, D-7)', async ({ page }) => {
  const worldId = await earnshaws(page)
  await page.goto(`/#/worlds/${worldId}/family`, { waitUntil: 'load' })
  const card = page.getByRole('article', { name: 'Succession: The Heights' })
  const heirs = card.getByRole('list', { name: 'Heirs to The Heights' })
  await expect(heirs.getByRole('listitem')).toHaveText(['Hindley', 'Catherine', 'Heathcliff'], { timeout: 30_000 })

  const rule = card.getByRole('button', { name: /^Rule for The Heights/ })
  await rule.click()
  await page.getByRole('option', { name: 'Chosen by hand' }).click()
  // The line as Eldest first had it, to reorder: not empty, and not "Held by no one living".
  const line = card.getByRole('list', { name: 'Line of The Heights' })
  const names = () => line.getByRole('listitem').evaluateAll((els) => els.map((e) => (e.textContent ?? '').replace(/^\d+\.\s*/, '').trim()))
  await expect.poll(names).toEqual(['Hindley', 'Catherine', 'Heathcliff'])
  await expect(card.locator('[data-holder]')).toHaveText('Mr Earnshaw')
  await expect(heirs.getByRole('listitem')).toHaveText(['Hindley', 'Catherine', 'Heathcliff'])

  // Reordered by hand, then the rule turned away and back: the writer's order stays.
  await card.getByRole('button', { name: 'Heathcliff: earlier in The Heights' }).click()
  await expect.poll(names).toEqual(['Hindley', 'Heathcliff', 'Catherine'])
  await rule.click()
  await page.getByRole('option', { name: 'Eldest first' }).click()
  await expect(line).toHaveCount(0)
  await rule.click()
  await page.getByRole('option', { name: 'Chosen by hand' }).click()
  await expect.poll(names).toEqual(['Hindley', 'Heathcliff', 'Catherine'])
})

test('a succession can be renamed and given another founder (UX-4-19)', async ({ page }) => {
  const worldId = await earnshaws(page)
  await page.goto(`/#/worlds/${worldId}/family`, { waitUntil: 'load' })
  const card = page.getByRole('article', { name: 'Succession: The Heights' })
  await expect(card).toBeVisible({ timeout: 30_000 })
  const edit = card.getByRole('button', { name: 'Edit succession The Heights' })
  await edit.focus()
  await page.keyboard.press('Enter')
  const form = page.getByRole('group', { name: 'Edit The Heights' })
  const title = form.getByLabel('What is inherited')
  await expect(title).toBeFocused()
  // Emptied, it says why it will not save.
  await title.fill('')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form.getByRole('alert')).toContainText('A succession needs a name')

  await title.fill('Wuthering Heights')
  await form.getByRole('button', { name: /^Founder/ }).click()
  await page.getByPlaceholder('Filter people…').fill('Hind')
  await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Hindley'])
  await page.getByRole('listbox').getByRole('option', { name: 'Hindley' }).click()
  await form.getByRole('button', { name: 'Save' }).click()

  const renamed = page.getByRole('article', { name: 'Succession: Wuthering Heights' })
  await expect(renamed).toContainText('Eldest first, from Hindley')
  await expect.poll(() => focusedName(page)).toBe('Edit succession Wuthering Heights')
  const stored = await get(page, 'successions', 's1')
  expect([stored?.title, stored?.founderId]).toEqual(['Wuthering Heights', 'hindley'])
})

test('Family’s long pickers, the line’s and research’s attach filter as the scene pickers do (UX-4-14)', async ({ page }) => {
  const worldId = await earnshaws(page)
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    const now = Date.now()
    await db.successions.add({ id: 's2', worldId: id, title: 'The Grange', founderId: 'earnshaw', rule: 'byHand', line: [], createdAt: now + 1, updatedAt: now })
    const item = { worldId: id, note: '', attachedTo: [], toWorld: true, createdAt: now, updatedAt: now }
    await db.researchItems.add({ ...item, id: 'r1', kind: 'link', title: 'Moorland birds', url: 'https://example.org/birds', order: 0 })
    await db.researchItems.add({ ...item, id: 'r2', kind: 'link', title: 'Yorkshire dialect', url: 'https://example.org/dialect', order: 1 })
  }, worldId)

  // Add a child: who, and when.
  await page.goto(`/#/worlds/${worldId}/characters/earnshaw`, { waitUntil: 'load' })
  const family = page.getByRole('region', { name: 'Family' })
  await family.getByRole('button', { name: 'Add a child' }).click()
  const form = family.getByRole('group', { name: 'Add a child' })
  await form.getByRole('button', { name: /^Child/ }).click()
  await page.getByPlaceholder('Filter people…').fill('heath')
  await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Heathcliff'])
  await page.keyboard.press('Escape')
  await form.getByRole('button', { name: /^Born in/ }).click()
  await expect(page.getByPlaceholder('Filter scenes…')).toBeVisible()
  await page.getByPlaceholder('Filter scenes…').fill('nothing like it')
  await expect(page.getByText('No scene matches')).toBeVisible()
  await page.keyboard.press('Escape')
  // The Kind picker has three entries, and no filter: not every picker gets one.
  await form.getByRole('button', { name: /^Kind/ }).click()
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(3)
  await expect(page.getByPlaceholder(/^Filter/)).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Research you have, on Mr Earnshaw.
  await page.getByRole('button', { name: 'Attach research you have…' }).click()
  await page.getByPlaceholder('Filter research…').fill('york')
  await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Yorkshire dialect'])
  await page.keyboard.press('Escape')

  // A line chosen by hand: Add to the line…
  await page.goto(`/#/worlds/${worldId}/family`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Add to the line of The Grange…' }).click()
  await page.getByPlaceholder('Filter people…').fill('cath')
  await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Catherine'])
})

test('a large family opens readable around its person, and Whole family is fitted (UX-4-19)', async ({ page }) => {
  const worldId = await blank(page, 'The House of Usher')
  // A founder, ten children, nine grandchildren each: 101 people.
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    const now = Date.now()
    const people: unknown[] = []
    const rels: unknown[] = []
    const person = (pid: string, name: string) => people.push({ id: pid, worldId: id, name, description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
    const child = (parentId: string, childId: string, order: number) => rels.push({
      id: `k-${childId}`, worldId: id, characterAId: parentId, characterBId: childId, label: 'family', strength: 'bond', sentiment: 'neutral', description: '',
      isBidirectional: true, startEventId: null, kinship: { kind: 'parent', parentId, parent: 'birth', order, own: true }, createdAt: now, updatedAt: now,
    })
    person('usher', 'Old Usher')
    for (let c = 0; c < 10; c++) {
      person(`c${c}`, `Child ${c + 1}`)
      child('usher', `c${c}`, c)
      for (let g = 0; g < 9; g++) { person(`c${c}g${g}`, `Grandchild ${c + 1}.${g + 1}`); child(`c${c}`, `c${c}g${g}`, g) }
    }
    await db.characters.bulkAdd(people)
    await db.relationships.bulkAdd(rels)
  }, worldId)
  const zoom = () => page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)

  // Around Old Usher, three generations each way: all 101. Fitted, it would be a field of specks;
  // it opens at a zoom a name can be read at, on him.
  await page.goto(`/#/worlds/${worldId}/family?focus=usher`, { waitUntil: 'load' })
  const tree = page.getByRole('region', { name: 'Family tree' })
  await expect(tree.locator('[data-person]')).toHaveCount(101, { timeout: 30_000 })
  await expect.poll(zoom, { timeout: 30_000 }).toBeGreaterThanOrEqual(0.6)
  await expect(page.getByRole('button', { name: 'Open Old Usher', exact: true })).toBeInViewport()

  // Whole family is the overview asked for, and is fitted whatever its size: everyone inside the tree's area.
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Whole family' }).click()
  await expect.poll(zoom, { timeout: 30_000 }).toBeLessThan(0.6)
  await expect.poll(() => tree.evaluate((el) => {
    const box = el.getBoundingClientRect()
    return [...el.querySelectorAll('[data-person]')].filter((p) => {
      const r = p.getBoundingClientRect()
      return r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1
    }).length
  }), { timeout: 10_000 }).toBe(0)

  // A family that fits at a readable zoom is fitted as before: all of it on screen.
  const small = await earnshaws(page)
  await page.goto(`/#/worlds/${small}/family?focus=earnshaw`, { waitUntil: 'load' })
  for (const name of ['Mr Earnshaw', 'Hindley', 'Catherine', 'Heathcliff']) {
    await expect(page.getByRole('button', { name: `Open ${name}`, exact: true })).toBeInViewport({ timeout: 30_000 })
  }
})

/** A world with research: a file whose bytes this copy does not have, and a clipping titled by its own first line. */
async function researchWorld(page: Page): Promise<string> {
  const worldId = await blank(page, 'The Salt Road')
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
    const now = Date.now()
    await db.characters.add({ id: 'mira', worldId: id, name: 'Mira', description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
    const item = { worldId: id, toWorld: false, createdAt: now, updatedAt: now }
    await db.researchItems.add({ ...item, id: 'ford', kind: 'file', title: 'The ford', note: 'Where they cross.', blobId: 'not-in-this-copy', mimeType: 'image/png', size: 70, fileName: 'ford.png', attachedTo: [{ kind: 'character', id: 'mira' }], order: 0 })
    const text = 'The harbour of Whitby lies in a gorge\nwhere the river Esk runs into the sea.'
    await db.researchItems.add({ ...item, id: 'whitby', kind: 'clip', title: 'The harbour of Whitby lies in a gorge', note: '', text, source: 'A guide', attachedTo: [], toWorld: true, order: 1 })
  }, worldId)
  return worldId
}

test('a file not in this copy can be given back, keeping its note and where it is attached (UX-4-19)', async ({ page }) => {
  const worldId = await researchWorld(page)
  await page.goto(`/#/worlds/${worldId}/research`, { waitUntil: 'load' })
  const missing = page.getByText('File not in this copy')
  await expect(missing).toBeVisible({ timeout: 30_000 })
  const choose = page.getByRole('button', { name: 'Choose the file for “The ford”…' })
  await expect(choose).toBeVisible()
  const picked = page.waitForEvent('filechooser')
  await choose.click()
  await (await picked).setFiles({ name: 'ford.png', mimeType: 'image/png', buffer: PNG })
  await expect(missing).toHaveCount(0)
  await expect(choose).toHaveCount(0)

  const item = await get(page, 'researchItems', 'ford') as { blobId: string; note: string; attachedTo: unknown[]; fileName: string }
  expect(item.blobId).not.toBe('not-in-this-copy')
  expect([item.note, item.attachedTo, item.fileName]).toEqual(['Where they cross.', [{ kind: 'character', id: 'mira' }], 'ford.png'])
  expect(await get(page, 'blobs', item.blobId)).toBeTruthy()
})

test('Add research opens on the kind last used, not on File (UX-4-19)', async ({ page }) => {
  const worldId = await researchWorld(page)
  await page.goto(`/#/worlds/${worldId}/research`, { waitUntil: 'load' })
  const opener = page.getByRole('button', { name: 'Add research' }).first()
  await expect(opener).toBeVisible({ timeout: 30_000 })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: 'Add research' })
  const kinds = dialog.getByRole('group', { name: 'Kind of research' })
  // The first time, File: the kind pressed, and where focus is.
  await expect(kinds.getByRole('button', { name: 'File' })).toBeFocused()
  await kinds.getByRole('button', { name: 'Clipping' }).click()
  await dialog.getByRole('textbox').first().fill('Jet is fossil wood.')
  await dialog.getByRole('button', { name: 'Add research', exact: true }).click()
  await expect(dialog).toBeHidden()

  await opener.click()
  await expect(kinds.getByRole('button', { name: 'Clipping' })).toHaveAttribute('aria-pressed', 'true')
  await expect(kinds.getByRole('button', { name: 'Clipping' })).toBeFocused()
})

test('a clipping’s search result says its first line once (UX-4-19)', async ({ page }) => {
  const worldId = await researchWorld(page)
  await page.goto(`/#/worlds/${worldId}/research`, { waitUntil: 'load' })
  await page.getByRole('button', { name: /^Search/ }).first().click()
  /*
    A word of the title: the snippet is taken around where the search matched, so a
    word further on (*Esk*) put the first line out of the snippet with or without the
    fix, and the test passed on the bug. A mutant that brought the repeat back survived it.
  */
  await page.keyboard.type('Whitby')
  const result = page.getByRole('button', { name: /The harbour of Whitby/ })
  await expect(result).toHaveCount(1, { timeout: 20_000 })
  const name = (await result.textContent()) ?? ''
  expect(name.split('The harbour of Whitby').length - 1, name).toBe(1)
  // What follows the title is the rest of the words.
  expect(name).toContain('river Esk')
})

test('a 0 typed into an entry outside the months is kept, and becomes the leap entry’s; Earth is not offered twice (UX-4-19)', async ({ page }) => {
  const worldId = await blank(page, 'The Shire')
  await page.goto(`/#/worlds/${worldId}/settings/book`, { waitUntil: 'load' })
  const section = page.locator('#settings-calendar')
  await expect(section.getByRole('button', { name: 'Enable calendar' })).toBeVisible({ timeout: 30_000 })
  // The shapes are offered, and Earth's is Enable calendar's alone.
  await expect(section.getByRole('button', { name: /^Four seasons/ })).toBeVisible()
  await expect(section.getByRole('button', { name: /^Earth/ })).toHaveCount(0)
  await section.getByRole('button', { name: /^Twelve months of thirty/ }).click()

  await section.getByRole('button', { name: /^Months/ }).click()
  const festival = section.getByRole('spinbutton', { name: 'Month 13 length in days' })
  await festival.fill('0')
  await expect(festival).toHaveValue('0')
  await expect(section.getByText('Counts as 1 day until the leap rule adds to it.')).toBeVisible()
  // A month proper still has a day at least.
  const first = section.getByRole('spinbutton', { name: 'Month 1 length in days' })
  await first.fill('0')
  await expect(first).toHaveValue('1')

  // Chosen for the leap rule afterwards, the 0 is what it has, and the note goes.
  await section.getByRole('button', { name: 'Add a leap rule' }).click()
  await section.getByRole('combobox', { name: 'Entry that gains the leap days' }).selectOption({ index: 12 })
  await expect(festival).toHaveValue('0')
  await expect(section.getByText('Counts as 1 day until the leap rule adds to it.')).toHaveCount(0)
  const world = await get(page, 'worlds', worldId) as { calendar: { months: Array<{ days: number }>; leap: { month: number } } }
  expect([world.calendar.months[12].days, world.calendar.leap.month]).toEqual([0, 12])
})
