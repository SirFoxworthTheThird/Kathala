import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { downloadLibraryBook } from './helpers/library'
import { readAt } from './helpers/cursor'
import { settle } from './helpers/settle'

/*
  Second plan, Part 3 (docs/records/ux-fix-2-part3.md): playback and the
  chapter bar. Leaving the map pauses playback (D-4, UX-5-1), a reader's
  playback never passes their place, the bar keeps its own controls on a
  phone's screen (UX-5-2, UX-6-11), and what playback and a measurement do is
  said aloud (UX-5-18).
*/

const cursor = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('kathala-ui') ?? '{}').state?.activeEventId ?? null)

/** The scenes in the order the bar plays them: chapter by number, then each chapter's own order. */
const playOrder = (page: Page, worldId: string) => page.evaluate(async (w) => {
  const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<Array<Record<string, unknown>>> } } }>
  const chapters = await db.chapters.where('worldId').equals(w).toArray()
  const events = await db.events.where('worldId').equals(w).toArray()
  const number = new Map(chapters.map((c) => [c.id as string, c.number as number]))
  return events
    .filter((e) => number.has(e.chapterId as string))
    .sort((a, b) => number.get(a.chapterId as string)! - number.get(b.chapterId as string)! || (a.sortOrder as number) - (b.sortOrder as number))
    .map((e) => e.id as string)
}, worldId)

async function dracula(page: Page, reading: boolean): Promise<string> {
  await resetDB(page)
  const worldId = await downloadLibraryBook(page, 'Dracula')
  await page.evaluate(async ([id, r]) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { update: (id: string, v: unknown) => Promise<unknown> } }
    await db.worlds.update(id as string, { readingMode: r })
  }, [worldId, reading] as const)
  return worldId
}

async function onMap(page: Page, worldId: string) {
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await settle(page)
  await expect(page.getByRole('button', { name: 'Play story on the map' })).toBeVisible({ timeout: 30_000 })
  // 2×, so a scene goes by in seconds.
  await page.getByRole('button', { name: 'Playback speed: 1×' }).click()
  await expect(page.getByRole('button', { name: 'Playback speed: 2×' })).toBeVisible()
}

/** Go by the rail, as a person does, and move off it: hovered, it opens over the chapter bar's Play. */
async function byRail(page: Page, name: string) {
  await page.getByRole('navigation').getByRole('link', { name, exact: true }).first().click()
  await page.mouse.move(800, 300)
}

test.describe('Playback and the chapter bar', () => {
  test.describe.configure({ timeout: 180_000 })

  test('leaving the map pauses playback where it reached, and Play there resumes it (UX-5-1, D-4)', async ({ page }) => {
    const worldId = await dracula(page, false)
    const order = await playOrder(page, worldId)
    await onMap(page, worldId)
    await page.getByRole('button', { name: 'Play story on the map' }).click()
    // Moving: past the first scene.
    await expect.poll(async () => order.indexOf(await cursor(page)), { timeout: 60_000 }).toBeGreaterThan(0)
    // Said aloud as it goes (UX-5-18).
    await expect(page.locator('[data-map-said="playback"]')).toHaveText(/^Playing Ch\. \d+: /)

    await byRail(page, 'Characters')
    await expect(page).toHaveURL(/\/characters/)
    const reached = await cursor(page)
    // Longer than a scene's hold at 2×: playing, it would have moved on.
    await page.waitForTimeout(12_000)
    expect(await cursor(page), 'the cursor stays where playback reached').toBe(reached)
    // The top bar's steppers, off while it played, work again.
    await expect(page.getByRole('button', { name: 'Next moment' })).toBeEnabled()

    // Back on the map, Play carries on from there.
    await byRail(page, 'Maps')
    await page.getByRole('button', { name: 'Play story on the map' }).click()
    await expect.poll(async () => order.indexOf(await cursor(page)), { timeout: 60_000 }).toBe(order.indexOf(reached) + 1)
    await page.getByRole('button', { name: 'Pause' }).click()
    await expect(page.locator('[data-map-said="playback"]')).toHaveText(/^Playback stopped at Ch\. \d+: /)
  })

  test('a reader’s playback plays the map up to their place, never past it, and leaves it where it was (D-4)', async ({ page }) => {
    const worldId = await dracula(page, true)
    const order = await playOrder(page, worldId)
    const place = order[3]
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await readAt(page, place)
    await onMap(page, worldId)

    await page.getByRole('button', { name: 'Play story on the map' }).click()
    // From the first scene, up to the place, and stopped there.
    const seen: number[] = []
    await expect.poll(async () => {
      seen.push(order.indexOf(await cursor(page)))
      return page.getByRole('button', { name: 'Play story on the map' }).isVisible()
    }, { timeout: 90_000, intervals: [400] }).toBe(true)
    expect(seen.length).toBeGreaterThan(3)
    expect(Math.min(...seen), 'it began at the first scene').toBe(0)
    expect(Math.max(...seen), 'it never went past the place').toBe(3)
    expect(await cursor(page)).toBe(place)

    // Playing again, then leaving the map part-way: the place is put back.
    await page.getByRole('button', { name: 'Play story on the map' }).click()
    await expect.poll(async () => order.indexOf(await cursor(page)), { timeout: 30_000 }).toBeLessThan(3)
    await byRail(page, 'Characters')
    await expect.poll(() => cursor(page)).toBe(place)
  })

  test('a distance measured is said aloud (UX-5-18)', async ({ page }) => {
    const worldId = await dracula(page, false)
    await page.evaluate(async (w) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { mapLayers: { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<Array<{ id: string }>> } }; update: (id: string, v: unknown) => Promise<unknown> } }
      for (const layer of await db.mapLayers.where('worldId').equals(w).toArray()) await db.mapLayers.update(layer.id, { scalePixelsPerUnit: 4, scaleUnit: 'km' })
    }, worldId)
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await settle(page)
    const said = page.locator('[data-map-said="measure"]')
    await expect(said).toHaveText('')
    await page.getByRole('button', { name: 'Measure' }).click()
    const map = page.locator('.leaflet-container').first()
    const box = (await map.boundingBox())!
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5)
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5)
    await expect(said).toHaveText(/^Distance [\d.,]+ km$/)
  })
})

test.describe('The chapter bar on a phone, on the map', () => {
  test.describe.configure({ timeout: 180_000 })

  for (const width of [390, 320]) {
    test.describe(`at ${width}px`, () => {
      test.use({ viewport: { width, height: 700 }, hasTouch: true, isMobile: true })

      test('the scene steppers are on screen and answer a tap, and playing never scrolls Pause off (UX-6-11, UX-5-2)', async ({ page }) => {
        const worldId = await dracula(page, false)
        const order = await playOrder(page, worldId)
        await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
        await readAt(page, order[0])
        await onMap(page, worldId)
        const bar = page.locator('[data-chapter-bar]')

        // Each stepper is on screen, and a tap at its centre reaches it, not the strip's arrow over it.
        for (const name of ['Previous scene in this chapter', 'Next scene in this chapter']) {
          const button = bar.getByRole('button', { name })
          const b = (await button.boundingBox())!
          expect(b.x).toBeGreaterThanOrEqual(0)
          expect(b.x + b.width).toBeLessThanOrEqual(width)
          expect(await button.evaluate((el) => {
            const r = el.getBoundingClientRect()
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            return !!hit && (hit === el || el.contains(hit))
          }), `${name} is not covered`).toBe(true)
        }
        await bar.getByRole('button', { name: 'Next scene in this chapter' }).tap()
        await expect.poll(() => cursor(page)).toBe(order[1])

        // The player took Compare's place here; Compare is in the bar on any other screen.
        await expect(bar.getByRole('button', { name: 'Compare chapters' })).toHaveCount(0)

        // Playing through several scenes: the bar's row is never scrolled, so Pause stays where Play was.
        const row = bar.locator(':scope > div').first()
        await bar.getByRole('button', { name: 'Play story on the map' }).tap()
        await expect.poll(async () => order.indexOf(await cursor(page)), { timeout: 90_000 }).toBeGreaterThanOrEqual(4)
        expect(await row.evaluate((el) => el.scrollLeft)).toBe(0)
        const pause = (await bar.getByRole('button', { name: 'Pause' }).boundingBox())!
        expect(pause.x).toBeGreaterThanOrEqual(0)
        await bar.getByRole('button', { name: 'Pause' }).tap()

        await page.goto(`/#/worlds/${worldId}/characters`, { waitUntil: 'load' })
        await expect(page.locator('[data-chapter-bar]').getByRole('button', { name: 'Compare chapters' })).toBeVisible()
      })
    })
  }
})

test.describe('The chapter bar on the narrowest phone', () => {
  test.describe.configure({ timeout: 180_000 })
  /*
    A folded Galaxy Fold is 280px. There the map's bar is still a little wider
    than the screen, so this is where the bar's row could be scrolled: at 320
    and up it now fits, and nothing is there to scroll. The active tick is shown
    by scrolling its strip only, so the row stays put and Play and Pause stay
    where they are.
  */
  test.use({ viewport: { width: 280, height: 653 }, hasTouch: true, isMobile: true })

  test('playing scene after scene never scrolls the bar’s row (UX-5-2)', async ({ page }) => {
    const worldId = await dracula(page, false)
    const order = await playOrder(page, worldId)
    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await readAt(page, order[0])
    await onMap(page, worldId)
    const bar = page.locator('[data-chapter-bar]')
    const row = bar.locator(':scope > div').first()
    await bar.getByRole('button', { name: 'Play story on the map' }).tap()
    // Playing, with Stop beside Pause, the row really is wider than its box: the case the old scroll moved.
    await expect.poll(() => row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0)
    await expect.poll(async () => order.indexOf(await cursor(page)), { timeout: 90_000 }).toBeGreaterThanOrEqual(4)
    expect(await row.evaluate((el) => el.scrollLeft)).toBe(0)
    expect((await bar.getByRole('button', { name: 'Pause' }).boundingBox())!.x).toBeGreaterThanOrEqual(0)
  })
})

