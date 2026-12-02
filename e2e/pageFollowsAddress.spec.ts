import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { dismissFirstRunGuide } from './helpers/nav'

/**
 * UX-P0-2 (docs/records/ux-fix-2-part0.md, part 7): the Page goes to a chapter
 * address it did not make. Only the binder's moved it. An address typed, a
 * link, Back and Forward changed the address and left the Page where it was.
 *
 * Two causes. An entry made by a typed address has no history state, and the
 * router keys every such entry alike, the first page loaded included, so the
 * Page's arrival was never heard. And an entry the Page had itself moved
 * (`fromPage`, as the caret crossed into another chapter) was still taken for
 * the Page's own move when Back or Forward returned to it.
 */

const FILLER = Array.from({ length: 200 }, (_, i) => `Line ${i + 1} of the ledger, copied fair.`).join('\n\n')
const CHAPTERS = [['c1', 'First Ledger'], ['c2', 'Second Ledger'], ['c3', 'Third Ledger'], ['c4', 'Fourth Ledger']] as const

async function book(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('The Counting House')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  await page.evaluate(async ([id, filler, chapters]) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
    const now = Date.now()
    await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
    let i = 0
    for (const [cid, title] of chapters) {
      i++
      await db.chapters.add({ id: cid, worldId: id, timelineId: 'tl', number: i, title, synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      await db.events.add({
        id: `e${i}`, worldId: id, chapterId: cid, timelineId: 'tl', title: `The entries of ${title}`, description: '', sortOrder: i,
        tags: [], locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      await db.sceneTexts.add({ id: `t${i}`, worldId: id, eventId: `e${i}`, text: filler, wordCount: 1600, updatedAt: now })
    }
  }, [worldId, FILLER, CHAPTERS] as const)
  return worldId
}

/** How far a chapter's heading is below the top of the page, or null where it is not drawn. */
const headingTop = (page: Page, title: string) => page.evaluate((title) => {
  const scroller = document.querySelector('.cm-scroller')
  const line = [...document.querySelectorAll('.cm-line')].find((l) => l.textContent === `# ${title}`)
  if (!scroller || !line) return null
  return line.getBoundingClientRect().top - scroller.getBoundingClientRect().top
}, title)

/** The chapter whose heading is at the top of the page. */
const atTop = (page: Page) => page.evaluate((titles) => {
  const scroller = document.querySelector('.cm-scroller')!.getBoundingClientRect().top
  for (const title of titles) {
    const line = [...document.querySelectorAll('.cm-line')].find((l) => l.textContent === `# ${title}`)
    if (!line) continue
    const top = line.getBoundingClientRect().top - scroller
    // Arriving puts a heading at the top, a line's height above the scroller's edge: measured at -23.
    if (top >= -40 && top < 80) return title
  }
  return null
}, CHAPTERS.map(([, t]) => t))

const chapterInAddress = (page: Page) => page.url().split('/manuscript/')[1] ?? null

test.describe('the Page follows the address (UX-P0-2)', () => {
  test.describe.configure({ timeout: 180_000 })

  test('an address typed, then Back and Forward', async ({ page }) => {
    const worldId = await book(page)
    await page.goto(`/#/worlds/${worldId}/manuscript/c1`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('group', { name: 'Layout', exact: true }).getByRole('button', { name: 'Page', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })
    await expect.poll(() => atTop(page), { timeout: 10_000 }).toBe('First Ledger')
    // Not drawn, or far down: the third chapter is somewhere else to begin with.
    expect(await headingTop(page, 'Third Ledger') ?? Infinity).toBeGreaterThan(200)

    // Typed into the address bar: an entry with no history state.
    await page.evaluate((id) => { location.hash = `#/worlds/${id}/manuscript/c3` }, worldId)
    await expect.poll(() => atTop(page), { timeout: 10_000 }).toBe('Third Ledger')

    await page.goBack()
    expect(chapterInAddress(page)).toBe('c1')
    await expect.poll(() => atTop(page), { timeout: 10_000 }).toBe('First Ledger')

    await page.goForward()
    expect(chapterInAddress(page)).toBe('c3')
    await expect.poll(() => atTop(page), { timeout: 10_000 }).toBe('Third Ledger')
  })

  test('Back into a chapter the page itself moved to', async ({ page }) => {
    const worldId = await book(page)
    await page.goto(`/#/worlds/${worldId}/manuscript/c2`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('group', { name: 'Layout', exact: true }).getByRole('button', { name: 'Page', exact: true }).click()
    const editor = page.getByRole('textbox', { name: 'The book, as one page' })
    await expect(editor).toBeVisible({ timeout: 20_000 })
    await expect.poll(() => atTop(page), { timeout: 10_000 }).toBe('Second Ledger')

    // The caret to the end of the book: the page moves the chapter in place, to the fourth.
    await page.locator('.cm-line', { hasText: 'Line 3 of the ledger' }).first().click()
    await page.keyboard.press('Control+End')
    await expect.poll(() => chapterInAddress(page), { timeout: 10_000 }).toBe('c4')

    // Then the binder to the first, and Back: to the fourth, where the page had gone.
    await page.getByRole('tree', { name: 'Chapters and scenes' }).getByRole('treeitem', { name: /Ch\. 1 · First Ledger/ }).click()
    await expect.poll(() => atTop(page), { timeout: 10_000 }).toBe('First Ledger')
    await page.goBack()
    expect(chapterInAddress(page)).toBe('c4')
    await expect.poll(() => atTop(page), { timeout: 10_000 }).toBe('Fourth Ledger')
  })
})
