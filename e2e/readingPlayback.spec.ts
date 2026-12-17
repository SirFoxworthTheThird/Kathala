import { test, expect, type Page } from '@playwright/test'
import { onCards } from './helpers/nav'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'

/**
 * Playback in reading mode, on a world whose bar is in merged mode.
 *
 * The bottom bar has four track modes, and three of them fed the playback timer
 * from an ungated list — `useTimelineEvents`, which does not stop at the
 * reader's position. Merged mode fed it `useWorldEvents`, which does. So in
 * reading mode the sequence handed to `useTimelinePlayback` ended at the cursor,
 * the first tick found itself already on the last event, and playback turned
 * itself off without moving. Pressing play held one scene for five seconds and
 * gave up.
 *
 * Merged mode needs two or more timelines with no frame relationship between
 * them, which is why nothing caught it until a world of that shape shipped in
 * the Library.
 *
 * The world below is the smallest thing with that shape: two timelines, and a
 * chapter 3 that sits *after* the cursor so the gated sequence really does stop
 * there. Chapter 3's tooltip is the pair — "not yet reached" before the play,
 * its title after — so neither half of this can pass vacuously: a bar that
 * never advanced keeps the first tooltip, and one that revealed everything
 * would have failed the first assertion.
 */

const bar = (page: Page) => page.locator('[data-chapter-bar]')

/** The time-cursor pill in the top bar, which names the scene the cursor is on. */
const cursorPill = (page: Page) => page.locator('header button[title]').filter({ hasText: /Ch\.|chapters/ }).first()

const cursorTitle = (page: Page) =>
  page.locator('header button').evaluateAll((els) => {
    const t = els.map((e) => e.getAttribute('title') ?? '').find((s) => /^(Playing… )?Ch\./.test(s))
    return t ?? '(none)'
  })

/**
 * Two timelines, three scenes, and the cursor parked on the last scene of
 * chapter 2 — the position at which the gated sequence has nothing after it.
 *
 * Built through the UI rather than seeded, because what is under test is which
 * of two lists the bar hands to the playback timer, and that wiring only exists
 * in the running app.
 */
async function twoTimelineWorld(page: Page) {
  await resetDB(page)

  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Merged')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().match(/#\/worlds\/([^/]+)/)![1]

  const gotoTimeline = async () => { await page.getByRole('link', { name: /manuscript/i }).first().click(); await onCards(page) }
  const addChapter = async (title: string, number?: number) => {
    await page.getByRole('button', { name: 'Add Chapter' }).first().click()
    if (number !== undefined) await page.getByRole('dialog').getByLabel('Number').fill(String(number))
    await page.getByPlaceholder('Chapter title').fill(title)
    await page.getByRole('button', { name: 'Add Chapter' }).last().click()
  }
  const addScene = async (chapterIndex: number, title: string) => {
    await page.getByTitle('Open chapter detail').nth(chapterIndex).click()
    await page.getByRole('main').getByRole('button', { name: 'Add Scene' }).first().click()
    await page.getByPlaceholder('Scene title').fill(title)
    await page.getByRole('button', { name: 'Add Scene' }).last().click()
    await gotoTimeline()
  }

  // Timeline 1: chapters 1 and 2, one scene each.
  await gotoTimeline()
  await page.getByRole('button', { name: 'Create Timeline' }).click()
  await addChapter('One')
  await addChapter('Two')
  await addScene(0, 'Alpha one')
  await addScene(1, 'Alpha two')

  // Timeline 2: one chapter, put at 2 — the book's numbers are shared, so
  // timeline 1's "Two" moves up to 3. Merged in reading order its scene lands
  // after Alpha one and before Alpha two.
  await gotoTimeline()
  await page.getByRole('button', { name: 'New Timeline' }).click()
  // A new timeline is named first.
  await page.getByRole('dialog').getByLabel('Timeline name').fill('Timeline 2')
  await page.getByRole('dialog').getByRole('button', { name: 'Add timeline' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await addChapter('Three', 2)
  await addScene(0, 'Beta one')

  // The cursor goes on Beta one: last in the merged sequence that the reading
  // gate lets through, and two scenes short of the end of the real one.
  await gotoTimeline()
  await settle(page)
  await bar(page).locator('button[title="Beta one"]').click()
  await expect.poll(() => cursorTitle(page)).toContain('Beta one')

  return worldId
}

async function startReading(page: Page, worldId: string) {
  await page.goto(`/#/worlds/${worldId}/settings/book`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: false }).click()
  await expect(page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true })).toBeVisible()
  await goToMap(page, worldId)
}

/**
 * The map, because that is where the transport controls are.
 *
 * They used to render in the bar on every world screen, and this pressed play
 * from the Timeline. Playback drives the map, so the controls went to the map
 * and this came with them; the bar itself is unchanged and app-wide, so every
 * assertion below about blocks and tooltips reads the same here.
 */
async function goToMap(page: Page, worldId: string) {
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await settle(page)
}

/** Press play and wait out one hold — 5s at normal speed, plus room to spare. */
async function playAndWait(page: Page) {
  await bar(page).getByTitle('Play all timelines on the map').click()
  await expect.poll(() => cursorTitle(page), { timeout: 40_000 }).toMatch(/^Playing… Ch\.3 · Alpha two$/)
}

test.describe('Playback in a merged bar', () => {
  test.describe.configure({ timeout: 300_000 })

  test('plays a reader the merged book up to their place, and no further (D-4)', async ({ page }) => {
    /*
      It used to carry the reader past their own position, into the chapter the
      gate was holding, and this test asserted that it did. Decision D-4 of the
      second UX plan turned that round: playback never moves a reader's place.
      It plays the map from the first scene up to the place and stops there.

      The fault this file was written for still shows here: on the gated list
      the sequence ended at the cursor and playback never moved. Walking from
      Alpha one, the first scene, needs the ungated merged sequence.
    */
    const worldId = await twoTimelineWorld(page)
    await startReading(page, worldId)

    // The gate is on and holding chapter 3 back: it has no block in the bar at
    // all, because no scene of it has been reached.
    await expect(cursorPill(page)).toBeVisible()
    await expect(bar(page).locator('[title*="Ch. 3"]')).toHaveCount(0)

    await bar(page).getByTitle('Play all timelines on the map').click()
    const seen: string[] = []
    await expect.poll(async () => { seen.push(await cursorTitle(page)); return seen.some((t) => /^Playing… Ch\.1 · Alpha one/.test(t)) }, { timeout: 40_000 }).toBe(true)
    // Up to the place, and stopped there: never into chapter 3.
    await expect.poll(async () => { const t = await cursorTitle(page); seen.push(t); return t }, { timeout: 60_000 }).toMatch(/^Ch\.2 · Three — Beta one/)
    expect(seen.filter((t) => /Alpha two/.test(t))).toEqual([])
    await expect(bar(page).locator('[title*="Ch. 3"]')).toHaveCount(0)
  })

  test('and with reading mode off, a writer’s playback goes on past it', async ({ page }) => {
    // The control: a writer's cursor is no place to hold, so playback carries on into chapter 3.
    const worldId = await twoTimelineWorld(page)
    await goToMap(page, worldId)
    await expect(bar(page).locator('[title="Ch. 3 — Two"]')).toHaveCount(1)

    await playAndWait(page)
  })
})
