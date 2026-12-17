import { test, expect, type Page, type Locator } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { downloadLibraryBook } from './helpers/library'
import { dismissFirstRunGuide } from './helpers/nav'
import { waitForMapReady } from './helpers/map'

/**
 * Part 6 of the second UX plan: keyboard, focus and screen readers
 * (docs/records/ux-fix-2-part6.md).
 *
 * Every one of these is about where focus is, or what a control says it is, so
 * each is read from the page as a keyboard or a screen reader meets it: the
 * element that has focus, and the role and name of what is there. Each "focus
 * kept" check says *which* element has it — `<body>` would pass a check that
 * focus is merely "not in the dialog".
 */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

/** What has focus, as a screen reader would name it: role-ish tag and name. */
const focused = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null
  if (!a || a === document.body) return 'BODY'
  return `${a.tagName}:${a.getAttribute('aria-label') ?? (a.textContent ?? '').trim().slice(0, 40)}`
})

const inside = (_page: Page, dialog: Locator) => dialog.evaluate((d) => d.contains(document.activeElement) && document.activeElement !== document.body)

async function dracula(page: Page): Promise<string> {
  await resetDB(page)
  const worldId = await downloadLibraryBook(page, 'Dracula')
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { update: (k: string, v: unknown) => Promise<unknown> } }
    await db.worlds.update(id, { readingMode: false })
  }, worldId)
  return worldId
}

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

test.describe('Overlays take focus, hold it, and give it back (UX-4-9, UX-6-12)', () => {
  test.describe.configure({ timeout: 240_000 })

  test('the Brief, Recent changes, Compare chapters, Search and the Checker', async ({ page }) => {
    const worldId = await dracula(page)
    const overlays: Array<{ name: string; route: string; opener: () => Locator; dialog: () => Locator }> = [
      { name: "Writer's Brief", route: 'manuscript', opener: () => page.getByRole('button', { name: "Writer's Brief", exact: true }), dialog: () => page.getByRole('dialog', { name: /Writer.s Brief/ }) },
      { name: 'Recent changes', route: '', opener: () => page.getByRole('button', { name: 'Recent changes', exact: true }), dialog: () => page.getByRole('dialog', { name: 'Recent changes' }) },
      { name: 'Compare chapters', route: 'manuscript', opener: () => page.getByRole('button', { name: 'Compare chapters' }), dialog: () => page.getByRole('dialog', { name: 'Chapter Diff' }) },
      { name: 'Search', route: '', opener: () => page.getByRole('button', { name: /^Search/ }), dialog: () => page.locator('[role="dialog"][aria-modal="true"]').filter({ has: page.getByRole('combobox').or(page.getByRole('textbox')) }) },
      { name: 'Continuity Checker', route: '', opener: () => page.getByRole('button', { name: 'Continuity Checker', exact: true }), dialog: () => page.getByRole('dialog', { name: /Continuity Checker/ }) },
    ]
    for (const o of overlays) {
      await page.goto(`/#/worlds/${worldId}/${o.route}`, { waitUntil: 'load' })
      await expect(page.getByRole('main')).toBeVisible({ timeout: 60_000 })
      await settle(page, { floor: 600, ceiling: 8000 })
      const opener = o.opener().first()
      await opener.focus()
      await page.keyboard.press('Enter')
      const dialog = o.dialog().first()
      await expect(dialog).toBeVisible()
      // In: focus moved into it, not left on the button behind it.
      await expect.poll(() => inside(page, dialog), { message: `${o.name} takes focus` }).toBe(true)
      // Held: Tab walks it, not the page behind its backdrop.
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Tab')
        expect(await inside(page, dialog), `${o.name}: Tab ${i + 1} stays inside (${await focused(page)})`).toBe(true)
      }
      // Given back: Escape returns focus to the button that opened it, not to <body>.
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(opener, `${o.name} gives focus back to its opener`).toBeFocused()
    }
  })

  test('a picture opened from research', async ({ page }) => {
    const worldId = await researchWorld(page)
    await page.goto(`/#/worlds/${worldId}/characters/mira`, { waitUntil: 'load' })
    // The tile's: a card's title opens the same picture, and is the same name.
    const open = page.getByRole('list', { name: 'Mood board' }).getByRole('button', { name: 'Open the-ford' })
    await expect(open).toBeVisible({ timeout: 30_000 })
    await open.focus()
    await page.keyboard.press('Enter')
    const box = page.getByTestId('image-lightbox')
    await expect(box).toBeVisible()
    await expect.poll(() => focused(page)).toBe('BUTTON:Close image')
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Tab')
      expect(await inside(page, box), `Tab ${i + 1} stays on the picture`).toBe(true)
    }
    // Its close has a focus you can see: it had focus:outline-none and nothing in its place.
    expect(await page.getByRole('button', { name: 'Close image' }).evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none')
    await page.keyboard.press('Escape')
    await expect(box).toBeHidden()
    await expect(open).toBeFocused()
  })
})

/** Mira, two pictures and a link on her, as `research.spec.ts` keeps them. */
async function researchWorld(page: Page): Promise<string> {
  const worldId = await blank(page, 'The Salt Road')
  await page.evaluate(async ({ id, png }) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
    const now = Date.now()
    await db.characters.add({ id: 'mira', worldId: id, name: 'Mira', description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
    let order = 0
    for (const title of ['the-ford', 'the-quay']) {
      await db.blobs.add({ id: `b-${title}`, worldId: id, mimeType: 'image/png', data: new Blob([bytes], { type: 'image/png' }), createdAt: now })
      await db.researchItems.add({ id: title, worldId: id, kind: 'file', title, note: '', blobId: `b-${title}`, mimeType: 'image/png', size: bytes.length, fileName: `${title}.png`, attachedTo: [{ kind: 'character', id: 'mira' }], toWorld: false, order: order++, createdAt: now, updatedAt: now })
    }
    await db.researchItems.add({ id: 'tides', worldId: id, kind: 'link', title: 'Tide tables', note: '', url: 'https://example.org/tides', attachedTo: [{ kind: 'character', id: 'mira' }], toWorld: false, order: order++, createdAt: now, updatedAt: now })
  }, { id: worldId, png: PNG.toString('base64') })
  return worldId
}

test.describe('Research by keyboard (UX-4-11, UX-4-12, UX-4-18)', () => {
  test.describe.configure({ timeout: 180_000 })

  test('the mood board moves by keyboard, with its focus shown, and focus stays on the tile moved', async ({ page }) => {
    const worldId = await researchWorld(page)
    await page.goto(`/#/worlds/${worldId}/characters/mira`, { waitUntil: 'load' })
    const board = page.getByRole('list', { name: 'Mood board' })
    await expect(board.getByRole('listitem')).toHaveCount(2, { timeout: 30_000 })
    const order = () => board.locator('[data-board-tile]').evaluateAll((els) => els.map((e) => e.getAttribute('data-board-tile')))
    expect(await order()).toEqual(['the-ford', 'the-quay'])

    // A tile's Open shows its focus, inside the tile that clips: Tab to it, as a keyboard would.
    await page.getByRole('button', { name: 'Add research' }).focus()
    const open = board.getByRole('button', { name: 'Open the-ford' })
    for (let i = 0; i < 6 && !(await open.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
    await expect(open).toBeFocused()
    // Drawn inside the button: the tile clips what is outside it, which is how the ring went unseen.
    expect(await open.evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).boxShadow.includes('inset'))).toBe(true)

    // Later, by its own button: the first tile's earlier is not offered, its later is.
    await expect(board.getByRole('button', { name: 'Move the-ford earlier' })).toBeHidden()
    const later = board.getByRole('button', { name: 'Move the-ford later' })
    await later.focus()
    await page.keyboard.press('Enter')
    await expect.poll(order).toEqual(['the-quay', 'the-ford'])
    // At the end, *later* goes, and focus to *earlier* on the same tile rather than to <body>.
    await expect.poll(() => focused(page)).toBe('BUTTON:Move the-ford earlier')
    await page.keyboard.press('Enter')
    await expect.poll(order).toEqual(['the-ford', 'the-quay'])
    await expect.poll(() => focused(page)).toBe('BUTTON:Move the-ford later')
  })

  test('Take off says what it takes off and that it did, with an Undo; focus goes on, and after a delete', async ({ page }) => {
    const worldId = await researchWorld(page)
    await page.goto(`/#/worlds/${worldId}/characters/mira`, { waitUntil: 'load' })
    const panel = page.getByRole('region', { name: 'Research', exact: true }).first()
    const takeOffs = panel.getByRole('button', { name: /^Take off “/ })
    await expect(takeOffs).toHaveCount(3, { timeout: 30_000 })
    // Named, each, with its visible words first.
    await expect(panel.getByRole('button', { name: 'Take off “Tide tables” from Mira' })).toHaveText('Take off')

    const tides = panel.getByRole('button', { name: 'Take off “Tide tables” from Mira' })
    await tides.focus()
    await page.keyboard.press('Enter')
    const toast = page.getByText('Took “Tide tables” off Mira')
    await expect(toast).toBeVisible()
    await expect(takeOffs).toHaveCount(2)
    // Tide tables was the last card: focus goes to the one before, not to <body>.
    await expect.poll(() => focused(page)).toBe('BUTTON:Take off “the-quay” from Mira')
    // And the Undo puts it back.
    await toast.locator('..').getByRole('button', { name: 'Undo' }).click()
    await expect(takeOffs).toHaveCount(3)

    // A delete, confirmed: focus goes on to the next card's delete.
    const del = panel.getByRole('button', { name: 'Delete research the-ford' })
    await del.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Delete research' }).click()
    await expect(panel.getByRole('button', { name: 'Delete research the-ford' })).toHaveCount(0)
    await expect.poll(() => focused(page)).toMatch(/^BUTTON:Delete research (the-quay|Tide tables)$/)
  })
})

test.describe('Family, succession and the calendar keep focus (UX-4-11, UX-4-16)', () => {
  test.describe.configure({ timeout: 180_000 })

  async function earnshaws(page: Page): Promise<string> {
    const worldId = await blank(page, 'The Heights')
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown>; bulkAdd: (v: unknown[]) => Promise<unknown> }>
      const now = Date.now()
      const person = (pid: string, name: string) => ({ id: pid, worldId: id, name, description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
      await db.characters.bulkAdd([person('earnshaw', 'Mr Earnshaw'), person('hindley', 'Hindley'), person('cathy', 'Catherine'), person('heathcliff', 'Heathcliff')])
      const rel = (rid: string, child: string, parent: string, order: number) => ({
        id: rid, worldId: id, characterAId: 'earnshaw', characterBId: child, label: 'family', strength: 'bond', sentiment: 'neutral', description: '',
        isBidirectional: true, startEventId: null, kinship: { kind: 'parent', parentId: 'earnshaw', parent, order, own: true }, createdAt: now, updatedAt: now,
      })
      await db.relationships.bulkAdd([rel('k1', 'hindley', 'birth', 0), rel('k2', 'cathy', 'birth', 1), rel('k3', 'heathcliff', 'adoptive', 2)])
    }, worldId)
    return worldId
  }

  test('an adopted child’s line is read once; the Add forms, the order arrows and Take off keep focus', async ({ page }) => {
    const worldId = await earnshaws(page)
    // UX-4-16: "adoptive parent parent of" — and a birth parent still "parent of".
    await page.goto(`/#/worlds/${worldId}/family?focus=earnshaw`, { waitUntil: 'load' })
    await expect(page.locator('.react-flow__edge[aria-label="Mr Earnshaw, adoptive parent of Heathcliff"]')).toHaveCount(1, { timeout: 30_000 })
    await expect(page.locator('.react-flow__edge[aria-label="Mr Earnshaw, parent of Hindley"]')).toHaveCount(1)
    await expect(page.locator('.react-flow__edge[aria-label*="parent parent"]')).toHaveCount(0)

    await page.goto(`/#/worlds/${worldId}/characters/earnshaw`, { waitUntil: 'load' })
    const family = page.getByRole('region', { name: 'Family' })
    await expect(family).toBeVisible({ timeout: 30_000 })

    // Opening an Add form puts focus in it; Cancel gives it back to the button that opened it.
    const addChild = family.getByRole('button', { name: 'Add a child' })
    await addChild.focus()
    await page.keyboard.press('Enter')
    const form = family.getByRole('group', { name: 'Add a child' })
    await expect.poll(() => inside(page, form)).toBe(true)
    await form.getByRole('button', { name: 'Cancel' }).focus()
    await page.keyboard.press('Enter')
    await expect(form).toHaveCount(0)
    await expect(family.getByRole('button', { name: 'Add a child' })).toBeFocused()

    // An order arrow: in the middle it keeps focus; at the end, where it is disabled, focus goes to the other arrow.
    const children = () => family.getByRole('list', { name: 'Children' }).getByRole('link').allTextContents()
    await expect.poll(children).toEqual(['Hindley', 'Catherine', 'Heathcliff'])
    await family.getByRole('button', { name: 'Hindley: later' }).focus()
    await page.keyboard.press('Enter')
    await expect.poll(children).toEqual(['Catherine', 'Hindley', 'Heathcliff'])
    await expect.poll(() => focused(page)).toBe('BUTTON:Hindley: later')
    await page.keyboard.press('Enter')
    await expect.poll(children).toEqual(['Catherine', 'Heathcliff', 'Hindley'])
    await expect.poll(() => focused(page)).toBe('BUTTON:Hindley: earlier')

    // Take off: focus goes to the next ✕ along, and after the last, to the first Add.
    await family.getByRole('button', { name: 'Take Catherine off as Mr Earnshaw’s child' }).focus()
    await page.keyboard.press('Enter')
    await expect.poll(children).toEqual(['Heathcliff', 'Hindley'])
    await expect.poll(() => focused(page)).toBe('BUTTON:Take Heathcliff off as Mr Earnshaw’s child')
    await page.keyboard.press('Enter')
    await expect.poll(children).toEqual(['Hindley'])
    await expect.poll(() => focused(page)).toBe('BUTTON:Take Hindley off as Mr Earnshaw’s child')
    await page.keyboard.press('Enter')
    await expect(family.getByText('No family recorded.')).toBeVisible()
    await expect(family.getByRole('button', { name: 'Add a parent' })).toBeFocused()
  })

  test('a line chosen by hand keeps focus on its arrows, and Take out moves it on', async ({ page }) => {
    const worldId = await earnshaws(page)
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
      const now = Date.now()
      await db.successions.add({ id: 's1', worldId: id, title: 'The Heights', founderId: 'earnshaw', rule: 'byHand', line: ['hindley', 'cathy', 'heathcliff'], createdAt: now, updatedAt: now })
    }, worldId)
    await page.goto(`/#/worlds/${worldId}/family`, { waitUntil: 'load' })
    const line = page.getByRole('list', { name: 'Line of The Heights' })
    await expect(line.getByRole('listitem')).toHaveCount(3, { timeout: 30_000 })
    const names = () => line.getByRole('listitem').evaluateAll((els) => els.map((e) => (e.textContent ?? '').replace(/^\d+\.\s*/, '').trim()))
    await page.getByRole('button', { name: 'Catherine: later in The Heights' }).focus()
    await page.keyboard.press('Enter')
    await expect.poll(names).toEqual(['Hindley', 'Heathcliff', 'Catherine'])
    await expect.poll(() => focused(page)).toBe('BUTTON:Catherine: earlier in The Heights')
    await page.getByRole('button', { name: 'Catherine out of The Heights', exact: false }).first().focus()
    await page.keyboard.press('Enter')
    await expect.poll(names).toEqual(['Hindley', 'Heathcliff'])
    await expect.poll(() => focused(page)).toBe('BUTTON:Take Heathcliff out of The Heights')
  })

  test('Add a succession puts focus in its form and back; Enable calendar puts it in the calendar', async ({ page }) => {
    const worldId = await earnshaws(page)
    await page.goto(`/#/worlds/${worldId}/family`, { waitUntil: 'load' })
    const add = page.getByRole('button', { name: 'Add a succession' })
    await expect(add).toBeVisible({ timeout: 30_000 })
    await add.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('What is inherited')).toBeFocused()
    await page.getByRole('group', { name: 'New succession' }).getByRole('button', { name: 'Cancel' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Add a succession' })).toBeFocused()

    await page.goto(`/#/worlds/${worldId}/settings/book`, { waitUntil: 'load' })
    const enable = page.getByRole('button', { name: 'Enable calendar' })
    await expect(enable).toBeVisible({ timeout: 30_000 })
    await enable.focus()
    await page.keyboard.press('Enter')
    await expect(enable).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => {
      const a = document.activeElement
      return !!a && a.tagName === 'INPUT' && !!a.closest('#settings-calendar')
    }), { message: 'focus is in the calendar it made, not on <body>' }).toBe(true)
  })
})

test.describe('The map by keyboard (UX-5-7, UX-5-8, UX-5-11, UX-5-13)', () => {
  test.describe.configure({ timeout: 240_000 })

  test('a skip to the map’s controls, early; its landmarks; the upload area reached', async ({ page }) => {
    const worldId = await dracula(page)
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await waitForMapReady(page)
    await settle(page, { floor: 800, ceiling: 10_000 })
    await expect(page.getByRole('complementary', { name: 'Map panels' })).toHaveCount(1)
    const controls = page.getByRole('region', { name: 'Map controls' })
    await expect(controls).toHaveCount(1)

    // From the top: the page's first stop skips the top bar, the rail and the chapter bar.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Tab')
    const toMain = page.getByRole('button', { name: 'Skip to main content' })
    await expect(toMain).toBeFocused()
    // Shown when it has focus: a skip nobody can see is a trap of its own.
    expect((await toMain.boundingBox())!.width).toBeGreaterThan(40)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toBeFocused()
    // And the map's first stop skips its sidebar.
    await page.keyboard.press('Tab')
    const skip = page.getByRole('button', { name: 'Skip to the map’s controls' })
    await expect(skip).toBeFocused()
    expect((await skip.boundingBox())!.width).toBeGreaterThan(40)
    await page.keyboard.press('Enter')
    await expect(controls).toBeFocused()
    // From there the chips and Map tools are a few stops, where they were some 220.
    let toTools = 0
    const tools = page.getByRole('button', { name: 'Map tools' })
    while (toTools < 20 && !(await tools.evaluate((el) => el === document.activeElement))) { await page.keyboard.press('Tab'); toTools++ }
    await expect(tools).toBeFocused()
    expect(toTools).toBeLessThan(20)

    // Add level: the upload area is a stop, and opens the file picker.
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: /Add level/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Add Level' })
    await expect(dialog).toBeVisible()
    const upload = dialog.getByRole('button', { name: /Click to upload map image/ })
    await expect(upload).toBeVisible()
    /*
      Reached by Tab, not only by the dialog's own first focus: a dialog puts
      focus on its first button as it opens, which a button taken out of the
      Tab order still gets — a mutant that did that passed a Tab loop from
      there. So from the field after it, Shift+Tab must land on it.
    */
    await dialog.getByPlaceholder('https://…/map.jpg').focus()
    await page.keyboard.press('Shift+Tab')
    await expect(upload).toBeFocused()
    /*
      Enter on it reaches the file input. Read from the click the input gets,
      not from Playwright's file chooser event, which was seen to miss it in two
      runs of four under load while the input's click had happened.
    */
    await page.evaluate(() => {
      const w = window as unknown as { fileInputClicks: number }
      w.fileInputClicks = 0
      document.addEventListener('click', (e) => { if ((e.target as HTMLElement).matches('input[type="file"]')) w.fileInputClicks++ }, true)
    })
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => (window as unknown as { fileInputClicks: number }).fileInputClicks)).toBe(1)
    // And a picture chosen there is taken: the button then offers another.
    await dialog.locator('input[type="file"]').setInputFiles({ name: 'cellar.png', mimeType: 'image/png', buffer: PNG })
    await expect(dialog.getByRole('button', { name: 'Choose another map image' })).toBeVisible()
  })

  test('the route types say which is chosen, the HUD’s buttons are named, the region’s swatches too; Stop keeps focus', async ({ page }) => {
    const worldId = await dracula(page)
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await waitForMapReady(page)
    await page.getByRole('button', { name: /^Routes/i }).first().click()
    await page.getByRole('button', { name: 'New route' }).click()
    const kinds = page.getByRole('group', { name: 'Kind of route' })
    await expect(kinds.getByRole('button')).toHaveCount(6)
    await expect(kinds.getByRole('button', { name: 'Road' })).toHaveAttribute('aria-pressed', 'true')
    await expect(kinds.getByRole('button', { name: 'River' })).toHaveAttribute('aria-pressed', 'false')
    await kinds.getByRole('button', { name: 'River' }).click()
    await expect(kinds.getByRole('button', { name: 'River' })).toHaveAttribute('aria-pressed', 'true')
    await expect(kinds.getByRole('button', { name: 'Road' })).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('button', { name: 'Stop drawing the route' })).toBeVisible()
    // Not the top bar's Undo, by name as well as by place.
    await expect(page.getByRole('button', { name: 'Undo the last point' })).toHaveCount(1)
    await page.getByRole('button', { name: 'Stop drawing the route' }).click()

    await page.getByRole('button', { name: /^Regions/i }).first().click()
    await page.getByRole('button', { name: 'New region' }).click()
    const colours = page.getByRole('group', { name: 'Color:' })
    await expect(colours.getByRole('button', { name: /^Colour: / })).toHaveCount(8)
    await expect(colours.locator('button[aria-pressed="true"]')).toHaveCount(1)
    await page.getByRole('button', { name: 'Stop drawing the region' }).click()

    // A route's own panel: its kind, said the same way.
    // Open since New route: a second press would fold it.
    const routesHead = page.getByRole('button', { name: /^Routes/i }).first()
    if ((await routesHead.getAttribute('aria-expanded')) !== 'true') await routesHead.click()
    // Whichever of Dracula's routes is on the map shown.
    const names = ['Jonathan’s Eastward Journey', 'The Demeter’s Voyage', 'The Hunters to Varna', 'Final Pursuit']
    let routeName = ''
    for (const n of names) if (await page.getByText(n, { exact: true }).first().isVisible()) { routeName = n; break }
    expect(routeName, 'a route is listed for the map shown').not.toBe('')
    await page.getByText(routeName, { exact: true }).first().click()
    const type = page.getByRole('group', { name: 'Type' })
    await expect(type.getByRole('button')).toHaveCount(6)
    // Each says whether it is the one: at most one as it opens (a kind of the book's own matches none), one once chosen.
    expect(await type.locator('button[aria-pressed="true"]').count()).toBeLessThanOrEqual(1)
    await expect(type.locator('button[aria-pressed]')).toHaveCount(6)
    const river = type.getByRole('button', { name: 'River' })
    await river.click()
    await expect(river).toHaveAttribute('aria-pressed', 'true')
    await expect(type.locator('button[aria-pressed="true"]')).toHaveCount(1)
    await page.getByRole('button', { name: 'Close route panel' }).click()

    // A region's panel: its colours named by colour, not by hex, and the chosen one said.
    await page.evaluate(async ({ id, routeName }) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, {
        add: (v: unknown) => Promise<unknown>
        where: (f: string) => { equals: (v: string) => { toArray: () => Promise<Array<Record<string, unknown>>> } }
      }>
      const route = (await db.mapRoutes.where('worldId').equals(id).toArray()).find((r) => r.name === routeName)!
      const now = Date.now()
      await db.mapRegions.add({
        id: 'rgn-k', worldId: id, mapLayerId: route.mapLayerId, name: 'The Borgo Pass', notes: '',
        vertices: [{ x: 10, y: 10 }, { x: 60, y: 10 }, { x: 60, y: 60 }],
        fillColor: '#22c55e', opacity: 0.5, factionId: null, linkedMapLayerId: null, createdAt: now, updatedAt: now,
      })
    }, { id: worldId, routeName })
    const regionsHead = page.getByRole('button', { name: /^Regions/i }).first()
    if ((await regionsHead.getAttribute('aria-expanded')) !== 'true') await regionsHead.click()
    await page.getByText('The Borgo Pass').first().click()
    const swatches = page.getByRole('button', { name: /^Colour: / })
    await expect(swatches.first()).toBeVisible()
    expect(await swatches.count()).toBeGreaterThan(4)
    expect(await swatches.evaluateAll((els) => els.filter((e) => /#[0-9a-f]{3,6}/i.test(e.getAttribute('aria-label') ?? '')).length)).toBe(0)
    // Chosen, it says so; the rest say they are not.
    await swatches.first().click()
    await expect(swatches.first()).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('button[aria-label^="Colour: "][aria-pressed="true"]')).toHaveCount(1)
    await page.getByRole('button', { name: 'Close region panel' }).click()

    // Play, then Stop: Stop goes, and focus to Play beside it.
    const play = page.locator('[data-tl-play]').first()
    await play.click()
    const stop = page.getByRole('button', { name: 'Stop', exact: true }).first()
    await expect(stop).toBeVisible()
    await stop.focus()
    await page.keyboard.press('Enter')
    await expect(stop).toHaveCount(0)
    await expect(play).toBeFocused()
  })
})
