import { test, expect, type Page, type Locator } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { downloadLibraryBook } from './helpers/library'
import { parkCursor } from './helpers/cursor'
import { dismissFirstRunGuide } from './helpers/nav'
import { waitForMapReady } from './helpers/map'

/*
  Second plan, Part 4 (docs/records/ux-fix-2-part4.md): the phone. Each test
  pairs the phone with the laptop where the fix is a layout one, so a change
  that broke both, or neither, cannot pass.
*/

const PHONE = { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }
const LAPTOP = { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false }

type Box = { x: number; y: number; width: number; height: number }
const boxOf = async (l: Locator): Promise<Box> => (await l.boundingBox())!

/** The smaller side of a control's own box: what a finger has to hit. */
const side = async (l: Locator) => { const b = await boxOf(l); return Math.min(b.width, b.height) }

/** A tap at `dx` from the control's centre reaches it: for a control enlarged by an overlay rather than its own box. */
const tapReaches = (l: Locator, dx: number) => l.evaluate((el, d) => {
  const r = el.getBoundingClientRect()
  const hit = document.elementFromPoint(r.left + r.width / 2 + d, r.top + r.height / 2)
  return !!hit && (hit === el || el.contains(hit))
}, dx)

async function book(page: Page, title: string): Promise<string> {
  await resetDB(page)
  const worldId = await downloadLibraryBook(page, title)
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { update: (id: string, v: unknown) => Promise<unknown> } }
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

/** A family of five over three scenes, as `familyTree.spec.ts` builds it, and the cursor on the second. */
async function family(page: Page): Promise<string> {
  const worldId = await blank(page, 'The Heights')
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown>; bulkAdd: (v: unknown[]) => Promise<unknown> }>
    const now = Date.now()
    await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
    const person = (pid: string, name: string) => ({ id: pid, worldId: id, name, description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
    await db.characters.bulkAdd([person('earnshaw', 'Mr Earnshaw'), person('hindley', 'Hindley'), person('frances', 'Frances'), person('hareton', 'Hareton'), person('cathy', 'Catherine')])
    const base = {
      worldId: id, timelineId: 'tl', description: '', tags: [], locationMarkerId: null, mentionedCharacterIds: [],
      threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
      povCharacterId: null, tension: null, isFlashback: false, involvedItemIds: [], sortOrder: 0, createdAt: now, updatedAt: now,
    }
    for (const n of [1, 2]) {
      await db.chapters.add({ id: `ch${n}`, worldId: id, timelineId: 'tl', number: n, title: `Chapter ${n}`, synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      await db.events.add({ ...base, id: `ev${n}`, chapterId: `ch${n}`, title: `Scene ${n}`, involvedCharacterIds: ['earnshaw', 'hindley', 'frances', 'hareton', 'cathy'] })
    }
    const rel = (rid: string, a: string, b: string, kinship: object) => ({
      id: rid, worldId: id, characterAId: a, characterBId: b, label: 'family', strength: 'bond', sentiment: 'neutral', description: '',
      isBidirectional: true, startEventId: null, kinship: { ...kinship, own: true }, createdAt: now, updatedAt: now,
    })
    await db.relationships.bulkAdd([
      rel('k1', 'earnshaw', 'hindley', { kind: 'parent', parentId: 'earnshaw', parent: 'birth', order: 0 }),
      rel('k5', 'earnshaw', 'cathy', { kind: 'parent', parentId: 'earnshaw', parent: 'birth', order: 1 }),
      rel('k2', 'hindley', 'frances', { kind: 'partner', partner: 'married' }),
      rel('k3', 'hindley', 'hareton', { kind: 'parent', parentId: 'hindley', parent: 'birth', order: 0 }),
    ])
  }, worldId)
  await page.goto(`/#/worlds/${worldId}/family`, { waitUntil: 'load' })
  await parkCursor(page, 'ev2')
  await settle(page)
  return worldId
}

test.describe('On a phone', () => {
  test.describe.configure({ timeout: 180_000 })
  test.use(PHONE)

  test('the family tree has the screen, its panel below it, and editing brings the panel up (UX-4-1)', async ({ page }) => {
    await family(page)
    const tree = page.getByRole('region', { name: 'Family tree' })
    const aside = page.getByRole('complementary', { name: 'Beside the tree' })
    await expect(tree).toBeVisible({ timeout: 20_000 })
    const t = await boxOf(tree)
    // It had 70px of a 390 screen.
    expect(t.width).toBeGreaterThanOrEqual(360)
    expect(t.height).toBeGreaterThanOrEqual(280)
    expect((await boxOf(aside)).y).toBeGreaterThanOrEqual(t.y + t.height - 1)

    // The pencil opens the family editor below the tree, and brings it on screen.
    await page.getByRole('button', { name: 'Edit Mr Earnshaw’s family' }).tap()
    await expect(aside.getByRole('region', { name: 'Family' })).toBeInViewport({ timeout: 10_000 })
    // His two children's order buttons and ✕ are a finger's size.
    for (const name of [/: earlier$/, /: later$/, /^Take .* off as Mr Earnshaw’s child$/]) {
      expect(await side(aside.getByRole('button', { name }).first())).toBeGreaterThanOrEqual(44)
    }
  })

  test('a month’s name has room to be read and renamed, its buttons a finger’s size (UX-4-4)', async ({ page }) => {
    const worldId = await blank(page, 'Calendar')
    await page.goto(`/#/worlds/${worldId}/settings/book`, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Enable calendar' }).click()
    await page.getByRole('button', { name: /^Months/ }).click()
    // It was 26px wide, at every phone width.
    expect((await boxOf(page.getByLabel('Month 1 name'))).width).toBeGreaterThanOrEqual(200)
    expect(await side(page.getByRole('button', { name: 'Insert a named day after entry 1', exact: true }))).toBeGreaterThanOrEqual(44)
    expect(await side(page.getByRole('button', { name: 'Remove month 1', exact: true }))).toBeGreaterThanOrEqual(44)
  })

  test('Research is under Book tools on the Page, as Notes is (UX-4-5)', async ({ page }) => {
    const worldId = await book(page, 'Dracula')
    await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
    await settle(page)
    const research = page.getByRole('button', { name: 'Research', exact: true })
    // Folded away until asked for, with the rest of the book's tools.
    await expect(research).toHaveCount(0)
    await page.getByRole('button', { name: 'Book tools' }).tap()
    await expect(research).toBeVisible()
    await research.tap()
    const panel = page.getByRole('complementary', { name: 'Scene research' })
    await expect(panel).toBeVisible()
    expect(await side(panel.getByRole('button', { name: 'Close research' }))).toBeGreaterThanOrEqual(44)
  })

  test('Read aloud started from Book tools folds them away, so what is read is on screen (UX-5-19)', async ({ page }) => {
    await page.addInitScript(() => {
      class Utterance { text: string; rate = 1; lang = ''; onend?: () => void; onerror?: () => void; constructor(t: string) { this.text = t } }
      ;(window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = Utterance
      const synth = {
        getVoices: () => [{ name: 'Local Voice', lang: 'en-GB', localService: true, default: true, voiceURI: 'local-1' }],
        speak() {}, cancel() {}, pause() {}, resume() {}, addEventListener() {}, removeEventListener() {}, speaking: false,
      }
      Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
    })
    const worldId = await book(page, 'Dracula')
    await page.goto(`/#/worlds/${worldId}/manuscript?view=read`, { waitUntil: 'load' })
    await settle(page)
    const tools = page.getByRole('button', { name: 'Book tools' })
    await tools.tap()
    await expect(tools).toHaveAttribute('aria-expanded', 'true')
    await page.getByRole('button', { name: 'Read aloud', exact: true }).tap()
    const bar = page.getByRole('toolbar', { name: 'Read aloud' })
    await expect(bar).toBeVisible()
    await expect(tools).toHaveAttribute('aria-expanded', 'false')
    // And the bar's own controls are a finger's size (UX-5-14).
    for (const name of ['Previous sentence', 'Next sentence']) expect(await side(bar.getByRole('button', { name }))).toBeGreaterThanOrEqual(44)
    expect((await boxOf(bar.getByRole('button', { name: /^(Pause|Resume)$/ }))).height).toBeGreaterThanOrEqual(44)
  })

  test('a research card’s controls are a finger’s size (UX-4-15)', async ({ page }) => {
    const worldId = await blank(page, 'Sources')
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
      const now = Date.now()
      await db.characters.add({ id: 'mira', worldId: id, name: 'Mira', description: '', aliases: [], tags: [], portraitImageId: null, isAlive: true, color: null, createdAt: now, updatedAt: now })
      await db.researchItems.add({ id: 'tides', worldId: id, kind: 'link', title: 'Tide tables', note: '', url: 'https://example.org/tides', attachedTo: [{ kind: 'character', id: 'mira' }], toWorld: true, order: 0, createdAt: now, updatedAt: now })
    }, worldId)
    await page.goto(`/#/worlds/${worldId}/research`, { waitUntil: 'load' })
    await settle(page)
    const card = page.getByRole('article', { name: 'Research: Tide tables' })
    await expect(card).toBeVisible({ timeout: 20_000 })
    // The chip's ✕ was 12px; in a wrapped row of chips it is 32, the most the row holds.
    expect(await side(card.getByRole('button', { name: /^Take .* off / }).first())).toBeGreaterThanOrEqual(32)
    for (const name of [/^Edit research /, /^Delete research /]) expect(await side(card.getByRole('button', { name }))).toBeGreaterThanOrEqual(44)
    expect((await boxOf(card.getByRole('button', { name: /^Open / }))).height).toBeGreaterThanOrEqual(44)
    // And the Add research dialog's kinds, which were 24 tall.
    await page.getByRole('main').getByRole('button', { name: 'Add research' }).first().tap()
    const dialog = page.getByRole('dialog')
    for (const name of ['File', 'Link', 'Clipping']) expect((await boxOf(dialog.getByRole('button', { name, exact: true }))).height).toBeGreaterThanOrEqual(44)
  })

  test('drawing a route puts the drawer away, and the HUD stays small and says tap (UX-5-15)', async ({ page }) => {
    const worldId = await book(page, 'Dracula')
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: 'Open map panels' }).tap()
    const drawer = page.getByRole('button', { name: 'Close map panels' })
    await expect(drawer).toBeInViewport()
    await page.getByRole('button', { name: /^Routes/ }).tap()
    // On a phone the empty section offers only what a phone has.
    const newRoute = page.getByRole('button', { name: 'New route' })
    expect((await boxOf(newRoute)).height).toBeGreaterThanOrEqual(44)
    await newRoute.tap()
    // The drawer covered the map the points go on.
    await expect(drawer).not.toBeInViewport()
    const hud = page.getByText('Drawing route — tap the map to add points').locator('xpath=../..')
    await expect(hud).toBeVisible()
    // It was 225px tall at 390, where the points go; one tap in three landed on it.
    expect((await boxOf(hud)).height).toBeLessThanOrEqual(190)
    await expect(hud.getByRole('combobox', { name: 'Kind of route' })).toBeVisible()
    expect(await side(hud.getByRole('button', { name: 'Stop drawing the route' }))).toBeGreaterThanOrEqual(44)
    for (const name of ['Undo', 'Save route']) expect((await boxOf(hud.getByRole('button', { name }))).height).toBeGreaterThanOrEqual(44)
  })

  test('the dashboard’s, the calendar’s and the settings’ small controls are a finger’s size (UX-6-18)', async ({ page }) => {
    const worldId = await book(page, 'Dracula')
    await page.goto(`/#/worlds/${worldId}`, { waitUntil: 'load' })
    await settle(page)
    // A plot thread's and a motif's attach and delete were 14px.
    const attach = page.getByRole('button', { name: /^Attach scenes to / }).first()
    await expect(attach).toBeVisible({ timeout: 20_000 })
    expect(await side(attach)).toBeGreaterThanOrEqual(44)
    expect(await side(page.getByRole('button', { name: /^Delete (thread|motif) / }).first())).toBeGreaterThanOrEqual(44)
    // A suggestion's way on, and its dismiss.
    const suggestion = page.getByRole('button', { name: /^Dismiss: / }).first()
    await expect(suggestion).toBeVisible()
    expect(await side(suggestion)).toBeGreaterThanOrEqual(44)
    expect((await boxOf(page.getByRole('button', { name: / — / }).first())).height).toBeGreaterThanOrEqual(44)

    await page.goto(`/#/worlds/${worldId}/calendar`, { waitUntil: 'load' })
    await settle(page)
    const chip = page.getByRole('main').locator('button[draggable]').first()
    await expect(chip).toBeVisible({ timeout: 20_000 })
    expect((await boxOf(chip)).height).toBeGreaterThanOrEqual(32)

    await page.goto(`/#/worlds/${worldId}/settings/story`, { waitUntil: 'load' })
    await settle(page)
    const prose = page.locator('#settings-prose-checks')
    const head = prose.getByRole('button', { name: 'Prose checks' }).first()
    if ((await head.getAttribute('aria-expanded')) === 'false') await head.tap()
    const field = prose.getByRole('spinbutton').first()
    await expect(field).toBeVisible()
    expect((await boxOf(field)).height).toBeGreaterThanOrEqual(44)
  })

  test('the Help panel and the Continuity Checker close with a finger (UX-6-18)', async ({ page }) => {
    const worldId = await book(page, 'Dracula')
    await page.goto(`/#/worlds/${worldId}`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: 'Open navigation menu' }).tap()
    await page.getByRole('dialog', { name: 'Navigation menu' }).getByRole('button', { name: 'Help' }).tap()
    const close = page.getByRole('button', { name: 'Close help' })
    await expect(close).toBeVisible()
    // 16px, with no overlay: a tap 18px off its centre missed it.
    expect(await tapReaches(close, 18)).toBe(true)
    await close.tap()

    await page.getByRole('button', { name: 'Open navigation menu' }).tap()
    await page.getByRole('dialog', { name: 'Navigation menu' }).getByRole('button', { name: 'Continuity Checker' }).tap()
    const checker = page.getByRole('button', { name: 'Close Continuity Checker' })
    await expect(checker).toBeVisible()
    expect(await tapReaches(checker, 18)).toBe(true)
  })

  test('a character’s first tab (Overview) is unclipped and reachable when the tab bar overflows', async ({ page }) => {
    const worldId = await book(page, 'Dracula')
    const charId = await page.evaluate(async (id) => {
      const db = (window as unknown as { __pwdb: { characters: { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<Array<{ id: string }>> } } } } }).__pwdb
      return (await db.characters.where('worldId').equals(id).toArray())[0].id
    }, worldId)
    await page.goto(`/#/worlds/${worldId}/characters/${charId}`, { waitUntil: 'load' })
    await settle(page)

    const list = page.getByRole('tablist')
    await expect(list).toBeVisible({ timeout: 20_000 })

    // Confirm the strip genuinely overflows on a phone so the check cannot pass vacuously.
    const metrics = await list.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      scrollLeft: el.scrollLeft,
    }))
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth)
    expect(metrics.scrollLeft).toBe(0)

    const overview = list.getByRole('tab', { name: 'Overview', exact: true })
    const currentState = list.getByRole('tab', { name: 'Current State', exact: true })
    const listBox = await boxOf(list)
    const overviewBox = await boxOf(overview)
    // With justify-center on an overflow-x-auto flex container, Overview sat at negative x past the left edge.
    expect(overviewBox.x).toBeGreaterThanOrEqual(listBox.x)
    expect(overviewBox.x + overviewBox.width).toBeLessThanOrEqual(listBox.x + listBox.width)
    expect(await tapReaches(overview, 0)).toBe(true)

    await currentState.tap()
    await expect(currentState).toHaveAttribute('aria-selected', 'true')
    await overview.tap()
    await expect(overview).toHaveAttribute('aria-selected', 'true')

    // Scrolling to the right edge reaches the final tab without clipping it.
    const lastEnd = await list.evaluate((el) => {
      el.scrollLeft = el.scrollWidth
      const lr = el.getBoundingClientRect()
      const tabs = el.querySelectorAll('[role="tab"]')
      const last = tabs[tabs.length - 1].getBoundingClientRect()
      return { listRight: lr.right, lastRight: last.right }
    })
    expect(lastEnd.lastRight).toBeLessThanOrEqual(lastEnd.listRight + 1)
  })
})

test.describe('On a narrow phone', () => {
  test.describe.configure({ timeout: 180_000 })
  for (const width of [360, 320]) {
    test.describe(`at ${width}px`, () => {
      test.use({ ...PHONE, viewport: { width, height: 700 } })

      test('Arc’s PNG and Relationships’ Generate with AI are on screen and uncovered (UX-6-16)', async ({ page }) => {
        const worldId = await book(page, 'Dracula')
        await page.goto(`/#/worlds/${worldId}/arc`, { waitUntil: 'load' })
        await settle(page)
        const png = page.getByTitle('Export arc as PNG')
        await expect(png).toBeVisible({ timeout: 20_000 })
        const p = await boxOf(png)
        expect(p.x + p.width).toBeLessThanOrEqual(width)
        expect(await tapReaches(png, 0)).toBe(true)

        await page.goto(`/#/worlds/${worldId}/relationships`, { waitUntil: 'load' })
        await settle(page)
        const generate = page.getByRole('button', { name: /Generate with AI/ })
        const factions = page.getByRole('button', { name: /^Factions$/ })
        await expect(factions).toBeVisible({ timeout: 20_000 })
        const g = await boxOf(generate)
        const f = await boxOf(factions)
        const overlap = g.x < f.x + f.width && f.x < g.x + g.width && g.y < f.y + f.height && f.y < g.y + g.height
        expect(overlap, 'the Factions toggle lies over Generate with AI').toBe(false)
        expect(g.x + g.width).toBeLessThanOrEqual(width)
      })
    })
  }
})

test.describe('A floor’s rename and delete', () => {
  test.describe.configure({ timeout: 180_000 })

  async function castle(page: Page) {
    const worldId = await blank(page, 'Aethel')
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Generate locations with AI' }).click()
    await page.getByRole('textbox', { name: 'locations JSON' }).fill(JSON.stringify({
      locations: [{ name: 'Castle', type: 'building', levels: [
        { name: 'Ground floor', children: [{ name: 'Great Hall' }] },
        { name: 'First floor', children: [{ name: 'Library' }] },
      ] }],
    }))
    await page.getByRole('button', { name: 'Add locations' }).click()
    await waitForMapReady(page)
    await page.locator('[data-layer-drop]').filter({ hasText: 'Castle' }).first().click()
    await expect(page.getByRole('button', { name: 'First floor', exact: true })).toBeVisible()
  }
  const opacity = (l: Locator) => l.evaluate((el) => {
    let o = 1
    for (let n: Element | null = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity)
    return o
  })

  test.describe('on a touch screen', () => {
    // A tablet's width keeps the map's panels beside it, where the castle is opened.
    test.use({ viewport: { width: 1100, height: 800 }, hasTouch: true, isMobile: true })

    test('are drawn, a finger’s size, and a tap on the floor’s name switches floor rather than deleting it (UX-5-4)', async ({ page }) => {
      await castle(page)
      const rename = page.getByRole('group', { name: 'Levels' }).getByRole('button', { name: /^Rename / }).first()
      const remove = page.getByRole('group', { name: 'Levels' }).getByRole('button', { name: /^Delete / }).first()
      // Drawn at 0 and still tappable, before.
      expect(await opacity(rename)).toBe(1)
      expect(await opacity(remove)).toBe(1)
      expect(await side(rename)).toBeGreaterThanOrEqual(32)
      expect(await side(remove)).toBeGreaterThanOrEqual(32)
      expect((await boxOf(page.getByRole('button', { name: 'First floor', exact: true }))).height).toBeGreaterThanOrEqual(44)
      expect((await boxOf(page.getByRole('button', { name: 'Add a level above' }))).height).toBeGreaterThanOrEqual(44)
      // A tap on the name, well left of the buttons.
      const ground = page.getByRole('button', { name: 'Ground floor', exact: true })
      const g = await boxOf(ground)
      await page.touchscreen.tap(g.x + 12, g.y + g.height / 2)
      await expect(page.getByRole('dialog', { name: /^Delete / })).toHaveCount(0)
      await expect(ground).toHaveAttribute('aria-current', 'true')

      // A touch screen has no right-click, so the empty Routes panel offers what it has (UX-5-15).
      await page.getByRole('button', { name: /^Routes/ }).click()
      await expect(page.getByText('No routes yet. Tap ‘New route’ above to start drawing.')).toBeVisible()
    })
  })

  test.describe('with a mouse and keyboard', () => {
    test.use(LAPTOP)

    test('are hidden until hovered, and shown when Tab reaches them (UX-5-4)', async ({ page }) => {
      await castle(page)
      await page.mouse.move(5, 5)
      const rename = page.getByRole('group', { name: 'Levels' }).getByRole('button', { name: /^Rename / }).first()
      expect(await opacity(rename)).toBe(0)
      await rename.focus()
      await expect.poll(() => opacity(rename)).toBe(1)

      await page.getByRole('button', { name: /^Routes/ }).click()
      await expect(page.getByText('No routes yet. Click ‘New route’ above, or right-click the map to start drawing.')).toBeVisible()
    })
  })
})

test.describe('On a laptop, the same screens as they were', () => {
  test.describe.configure({ timeout: 180_000 })
  test.use(LAPTOP)

  test('the family tree’s panel is beside it, a month’s entry on one line, and Research beside Notes', async ({ page }) => {
    await family(page)
    const t = await boxOf(page.getByRole('region', { name: 'Family tree' }))
    const a = await boxOf(page.getByRole('complementary', { name: 'Beside the tree' }))
    expect(a.x).toBeGreaterThanOrEqual(t.x + t.width - 1)

    const worldId = await blank(page, 'Calendar')
    await page.goto(`/#/worlds/${worldId}/settings/book`, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Enable calendar' }).click()
    await page.getByRole('button', { name: /^Months/ }).click()
    const name = await boxOf(page.getByLabel('Month 1 name'))
    const days = await boxOf(page.getByLabel('Month 1 length in days'))
    expect(Math.abs((name.y + name.height / 2) - (days.y + days.height / 2))).toBeLessThanOrEqual(2)

    const dracula = await book(page, 'Dracula')
    await page.goto(`/#/worlds/${dracula}/manuscript?view=page`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('button', { name: 'Book tools' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Research', exact: true })).toBeVisible()
  })
})
