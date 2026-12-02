import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { downloadLibraryBook } from './helpers/library'
import { inkUnder, belowAA, onTheme, fieldOutlines, allThemes, ratioOf, type Ink } from './helpers/ink'
import { parkCursor } from './helpers/cursor'
import { dismissFirstRunGuide } from './helpers/nav'

/**
 * Part 5 of the second UX plan: Paper and contrast (docs/records/ux-fix-2-part5.md).
 *
 * The run of 29 November measured text across the app on Paper and found the
 * Continuity Checker's warnings at **1.30:1**, and the same fault in about 180
 * palette colours (UX-6-3): Tailwind's light shades, tuned for a dark ground,
 * which Paper overrode none of. Fixed in one place — Paper points them at
 * darker shades — so the only test that holds it is one that reads every
 * screen, as a person sees it: the colour blended by opacity into the ground,
 * tinted grounds composited (`helpers/ink.ts`). It reads Dark Slate too,
 * because several of the same findings — the chapter bar's later chapters
 * (UX-6-10), the Arc's carried cells (UX-6-17), a pin's initials — were faint
 * on every theme.
 *
 * Each sweep pairs its "nothing under AA" with a count of what it measured, so
 * a screen that failed to draw cannot pass it.
 */

async function dracula(page: Page, theme: string | null) {
  await resetDB(page)
  const worldId = await downloadLibraryBook(page, 'Dracula')
  const ids = await page.evaluate(async ([id, th]) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, {
      update: (k: string, v: unknown) => Promise<unknown>
      where: (f: string) => { equals: (v: string) => { toArray: () => Promise<Array<{ id: string }>> } }
    }>
    await db.worlds.update(id as string, { readingMode: false, theme: th })
    const first = async (table: string) => (await db[table].where('worldId').equals(id as string).toArray())
    return {
      chapter: (await first('chapters'))[2].id,
      character: (await first('characters'))[0].id,
      item: (await first('items'))[0].id,
      lore: (await first('lorePages'))[0].id,
    }
  }, [worldId, theme])
  return { worldId, ids }
}

async function at(page: Page, worldId: string, route: string, theme: string | null) {
  await page.goto(`/#/worlds/${worldId}/${route}`, { waitUntil: 'load' })
  await expect(page.getByRole('main')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('html')).toHaveClass(theme ? new RegExp(`\\b${theme}\\b`) : /^(?![\s\S]*\btheme-)/)
  await settle(page, { floor: 600, ceiling: 8000 })
}

/** Under AA, by route, with where each text was, so a failure names its screen. */
function failures(route: string, inks: Ink[]): string[] {
  return belowAA(inks).map((f) => `${route || 'dashboard'}: ${f}`)
}

for (const [label, theme] of [['Paper', 'theme-paper'], ['Dark Slate', null]] as const) {
  test(`every screen of a book reads at AA, its fields are outlined at 3:1, on ${label} (UX-6-3, UX-6-10, UX-6-13, UX-6-17)`, async ({ page }) => {
    test.setTimeout(420_000)
    const { worldId, ids } = await dracula(page, theme)
    const routes = [
      '', 'manuscript', `manuscript/${ids.chapter}`, 'calendar', 'structure', 'characters',
      `characters/${ids.character}`, `characters/${ids.character}?tab=goals`, 'maps', 'items', `items/${ids.item}`, 'relationships',
      'family', 'arc', 'lore', `lore/${ids.lore}`, 'factions', 'knowledge', 'research', 'settings',
    ]
    const under: string[] = []
    const faint: string[] = []
    let measured = 0
    let fields = 0
    for (const route of routes) {
      await at(page, worldId, route, theme)
      const inks = await inkUnder(page, 'body')
      measured += inks.length
      under.push(...failures(route, inks))
      const outlines = await fieldOutlines(page)
      fields += outlines.length
      faint.push(...outlines.filter((o) => o.ratio < 3).map((o) => `${route || 'dashboard'}: field "${o.name}" ${o.border} on ${o.ground} = ${o.ratio.toFixed(2)}`))
    }
    expect(measured, 'texts measured across the screens').toBeGreaterThan(3000)
    expect(fields, 'text fields measured across the screens').toBeGreaterThan(10)
    expect(under, `text under AA on ${label}`).toEqual([])
    expect(faint, `field outlines under 3:1 on ${label}`).toEqual([])

    /*
      UX-6-10, named: the chapters after the cursor are on the bar, measured.
      With the world opened at its first scene that is every chapter but one, so
      a sweep that read the bar at all read them; this makes sure it did.
    */
    /*
      A goal not held at the cursor, named: Arthur's want starts at scene 13. The
      cursor is put at the first scene here rather than trusted to be there: the
      screens above can move it, and a run once found the goal held. It was the
      row at 0.6, its words under AA.
    */
    await at(page, worldId, `characters/${ids.character}?tab=goals`, theme)
    await parkCursor(page, 'dracula-event-1')
    await expect(page.getByRole('tabpanel').getByText('inactive here')).toBeVisible({ timeout: 30_000 })
    await settle(page, { floor: 600, ceiling: 8000 })
    const goals = await inkUnder(page, '[role="tabpanel"]')
    expect(goals.map((n) => n.text), 'an inactive goal is on the tab').toContain('inactive here')
    expect(belowAA(goals)).toEqual([])

    await at(page, worldId, 'manuscript', theme)
    const bar = await inkUnder(page, '[data-chapter-bar]')
    expect(bar.filter((n) => /Seward/.test(n.text)).length, 'a later chapter’s title is on the bar').toBeGreaterThan(0)
    expect(belowAA(bar)).toEqual([])
  })
}

test('the panels and dialogs read at AA, on Paper and on Dark Slate (UX-6-3)', async ({ page }) => {
  test.setTimeout(300_000)
  const { worldId } = await dracula(page, 'theme-paper')
  const panels: Array<[string, string, () => Promise<void>, string]> = [
    ['Continuity Checker', '', async () => {
      await page.getByRole('button', { name: 'Continuity Checker' }).click()
      // The warnings this is about: amber-300 titles on an amber tint, 1.30:1.
      await expect(page.getByText(/warnings?$/).first()).toBeVisible({ timeout: 30_000 })
    }, '[role="dialog"], [aria-label="Continuity Checker"]'],
    ["Writer's Brief", 'manuscript', async () => {
      await page.getByRole('button', { name: "Writer's Brief" }).click()
      await expect(page.getByText('Want', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
    }, 'body'],
    ['Help', '', async () => { await page.getByRole('button', { name: 'Help', exact: true }).click() }, 'body'],
    ['Recent changes', '', async () => { await page.getByRole('button', { name: 'Recent changes' }).click() }, 'body'],
    ['a faction', 'factions', async () => {
      await page.getByRole('main').getByRole('button', { name: /Seward.s Asylum/ }).first().click()
    }, 'body'],
  ]
  for (const theme of ['theme-paper', ''] as const) {
    for (const [name, route, open, sel] of panels) {
      await page.goto(`/#/worlds/${worldId}/${route}`, { waitUntil: 'load' })
      await expect(page.getByRole('main')).toBeVisible({ timeout: 60_000 })
      await settle(page, { floor: 600, ceiling: 8000 })
      await onTheme(page, theme)
      await open()
      await settle(page, { floor: 600, ceiling: 8000 })
      const inks = await inkUnder(page, sel)
      expect(inks.length, `${name} drew its text on ${theme || 'Dark Slate'}`).toBeGreaterThan(5)
      expect(belowAA(inks), `${name} on ${theme || 'Dark Slate'}`).toEqual([])
      await page.keyboard.press('Escape')
    }
  }
  // The Checker's own warning titles were the worst of it: measured by name, so the dialog sweep above cannot have missed them.
  await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
  await onTheme(page, 'theme-paper')
  await page.getByRole('button', { name: 'Continuity Checker' }).click()
  const titles = page.locator('p.font-medium.text-amber-300, p.font-medium.text-red-300')
  await expect(titles.first()).toBeVisible({ timeout: 30_000 })
  const titleInk = await inkUnder(page, 'p.font-medium.text-amber-300, p.font-medium.text-red-300')
  expect(titleInk.length).toBeGreaterThan(3)
  expect(belowAA(titleInk)).toEqual([])
})

test('an error message reads at AA in every theme (UX-4-3)', async ({ page }) => {
  test.setTimeout(180_000)
  const { worldId, ids } = await dracula(page, null)
  await page.goto(`/#/worlds/${worldId}/characters/${ids.character}`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Add a parent' }).click()
  // Nobody chosen: the refusal the Family section gives first.
  await page.getByRole('group', { name: 'Add a parent' }).getByRole('button', { name: 'Add', exact: true }).click()
  const alert = page.getByRole('alert').filter({ hasText: 'Choose who.' })
  await expect(alert).toBeVisible()
  const themes = await allThemes(page)
  expect(themes.length).toBeGreaterThan(10)
  const seen: string[] = []
  for (const theme of themes) {
    await onTheme(page, theme)
    const [ink] = await inkUnder(page, '[role="alert"]')
    expect(ink.text).toBe('Choose who.')
    seen.push(`${theme || 'default'} ${ink.ratio.toFixed(2)}`)
    // It was the destructive button's fill: 1.81:1 on Dark Slate, 2.48 on Gothic.
    expect(ink.ratio, `the refusal on ${theme || 'Dark Slate'} (${seen.join(', ')})`).toBeGreaterThanOrEqual(4.5)
  }
})

test('dark: follows the theme, not the computer (UX-6-9)', async ({ browser }) => {
  /*
    Tailwind's `dark:` read the operating system's setting, so on Paper the same
    file's "Changed in both copies" was 2.87:1 with the OS light and 1.54:1 with
    it dark. A class pair the app uses, `text-amber-800 dark:text-amber-400`, on
    both themes under both OS settings: the answer has to depend on the theme
    alone, and has to differ between the themes, or the variant did nothing.
  */
  const results: Record<string, string> = {}
  for (const scheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ colorScheme: scheme })
    const page = await context.newPage()
    await page.goto('/', { waitUntil: 'load' })
    for (const theme of ['theme-paper', ''] as const) {
      await onTheme(page, theme)
      const [color, card] = await page.evaluate(() => {
        const probe = document.createElement('span')
        probe.className = 'text-amber-800 dark:text-amber-400'
        probe.textContent = 'Changed in both copies'
        const ground = document.createElement('div')
        ground.style.background = 'hsl(var(--card))'
        ground.append(probe)
        document.body.append(ground)
        const out = [getComputedStyle(probe).color, getComputedStyle(ground).backgroundColor]
        ground.remove()
        return out
      })
      results[`${theme || 'default'}/${scheme}`] = color
      // And what it picks reads, on the card: the light half was amber-600, 3.14:1 on Paper.
      const inks = await page.evaluate(([c, g]) => {
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        return [c, g].map((v) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = v; ctx.fillRect(0, 0, 1, 1); return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3) })
      }, [color, card])
      expect(ratioOf(inks[0], inks[1]), `${theme || 'Dark Slate'} with the OS ${scheme}`).toBeGreaterThanOrEqual(4.5)
    }
    await context.close()
  }
  expect(results['theme-paper/light'], 'Paper, whatever the OS says').toBe(results['theme-paper/dark'])
  expect(results['default/light'], 'Dark Slate, whatever the OS says').toBe(results['default/dark'])
  expect(results['theme-paper/light'], 'and the two themes differ').not.toBe(results['default/light'])
})

test('a pressed tension level reads at AA on its colour, in every theme (UX-6-14)', async ({ page }) => {
  test.setTimeout(240_000)
  const { worldId, ids } = await dracula(page, null)
  await page.goto(`/#/worlds/${worldId}/manuscript/${ids.chapter}`, { waitUntil: 'load' })
  const scene = page.getByRole('region', { name: 'This scene' })
  await expect(scene).toBeVisible({ timeout: 60_000 })
  const themes = await allThemes(page)
  const failing: string[] = []
  let measured = 0
  for (const level of [1, 2, 3, 4, 5]) {
    const button = scene.getByRole('button', { name: String(level), exact: true })
    if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    for (const theme of themes) {
      await page.evaluate((t) => {
        const r = document.documentElement
        for (const n of Array.from(r.classList)) if (n.startsWith('theme-')) r.classList.remove(n)
        if (t) r.classList.add(t)
      }, theme)
      const m = await button.evaluate((el) => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        const rgb = (v: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = v; ctx.fillRect(0, 0, 1, 1); return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3) }
        // Read without its transition: the ink is chosen from the fill, and the fill is what is measured.
        const cs = getComputedStyle(el)
        return { ink: rgb(cs.color), fill: rgb(cs.backgroundColor) }
      })
      measured++
      const r = ratioOf(m.ink, m.fill)
      if (r < 4.5) failing.push(`level ${level} on ${theme || 'default'}: ${m.ink} on ${m.fill} = ${r.toFixed(2)}`)
    }
  }
  expect(measured).toBe(5 * themes.length)
  expect(failing).toEqual([])
})

test('the map’s Show chips say whether they are on, and off is not drawn as disabled (UX-5-10, UX-6-15)', async ({ page }) => {
  test.setTimeout(180_000)
  const { worldId } = await dracula(page, 'theme-paper')
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  const journeys = page.getByRole('button', { name: 'Journeys', exact: true })
  await expect(journeys).toBeVisible({ timeout: 60_000 })
  for (const name of ['Characters', 'Trails', 'Labels', 'Journeys', 'Locations']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', /^(true|false)$/)
  }
  // Journeys is off by default; pressing it says so, both ways.
  await expect(journeys).toHaveAttribute('aria-pressed', 'false')
  for (const theme of ['theme-paper', '']) {
    await onTheme(page, theme)
    const off = await inkUnder(page, '[aria-label="Journeys"]')
    expect(off.map((n) => n.text)).toEqual(['Journeys'])
    expect(off[0].ratio, `off, on ${theme || 'Dark Slate'}: a live control's ink`).toBeGreaterThanOrEqual(4.5)
    expect(await journeys.evaluate((el) => getComputedStyle(el).opacity)).toBe('1')
  }
  await journeys.click()
  await expect(journeys).toHaveAttribute('aria-pressed', 'true')
  await journeys.click()
  await expect(journeys).toHaveAttribute('aria-pressed', 'false')
})

test('a child not born yet reads at AA in the tree, and is still drawn apart (UX-4-17)', async ({ page }) => {
  test.setTimeout(180_000)
  // Hindley, and Hareton born at the second scene, as familyTree.spec.ts builds them; the cursor on the first.
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('The Heights')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown>; bulkAdd: (v: unknown[]) => Promise<unknown> }>
    const now = Date.now()
    await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
    const person = (pid: string, name: string) => ({ id: pid, worldId: id, name, description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
    await db.characters.bulkAdd([person('hindley', 'Hindley'), person('hareton', 'Hareton')])
    const base = {
      worldId: id, timelineId: 'tl', description: '', tags: [], locationMarkerId: null, mentionedCharacterIds: [],
      threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
      povCharacterId: null, tension: null, isFlashback: false, involvedItemIds: [], sortOrder: 0, createdAt: now, updatedAt: now,
    }
    for (const n of [1, 2]) {
      await db.chapters.add({ id: `ch${n}`, worldId: id, timelineId: 'tl', number: n, title: `Chapter ${n}`, synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      await db.events.add({ ...base, id: `ev${n}`, chapterId: `ch${n}`, title: `Scene ${n}`, involvedCharacterIds: ['hindley', 'hareton'] })
    }
    await db.relationships.add({
      id: 'k3', worldId: id, characterAId: 'hindley', characterBId: 'hareton', label: 'family', strength: 'bond', sentiment: 'neutral', description: '',
      isBidirectional: true, startEventId: 'ev2', kinship: { kind: 'parent', parentId: 'hindley', parent: 'birth', order: 0, own: true }, createdAt: now, updatedAt: now,
    })
  }, worldId)
  await page.goto(`/#/worlds/${worldId}/family`, { waitUntil: 'load' })
  await parkCursor(page, 'ev1')
  const tree = page.getByRole('region', { name: 'Family tree' })
  const unborn = tree.locator('[data-person="Hareton"]')
  await expect(unborn).toHaveAttribute('data-state', 'not born yet', { timeout: 30_000 })
  const living = tree.locator('[data-person="Hindley"]')
  await expect(living).toHaveAttribute('data-state', 'living')
  for (const theme of ['theme-paper', '']) {
    await onTheme(page, theme)
    const inks = await inkUnder(page, '[data-person="Hareton"]')
    expect(inks.map((n) => n.text)).toContain('not born yet')
    // It was the card at half strength: "not born yet" at 2.08:1 on Paper.
    expect(belowAA(inks), `not born yet, on ${theme || 'Dark Slate'}`).toEqual([])
    // Still drawn apart: its outline dashed, where a living person's is solid.
    expect(await unborn.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('dashed')
    expect(await living.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('solid')
  }
})
