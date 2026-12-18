import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { downloadLibraryBook } from './helpers/library'

/**
 * Second plan, Part 1 (docs/records/ux-fix-2-part1.md): the world's own record
 * on the journal, the calendar's disable asking first, the pin's line saying
 * the book's own rule, and a date field that writes once, when it is left.
 */

const ops = (page: Page, worldId: string) => page.evaluate(async (id) => {
  const db = (window as { __pwdb?: never }).__pwdb as unknown as { operations: { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<Array<{ entityType: string }>> } } } }
  return (await db.operations.where('worldId').equals(id).toArray()).length
}, worldId)

const world = (page: Page, worldId: string) => page.evaluate(async (id) => {
  const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { get: (id: string) => Promise<Record<string, unknown>> } }
  return db.worlds.get(id)
}, worldId)

async function blank(page: Page, name: string): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  return page.url().split('/worlds/')[1].split('/')[0]
}

test.describe('The world on the journal', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Disable calendar asks, naming what goes, and Undo brings the calendar back (UX-4-2)', async ({ page }) => {
    const worldId = await blank(page, 'Thaw')
    await page.goto(`/#/worlds/${worldId}/settings/book`, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Enable calendar' }).click()
    const suffix = page.getByLabel('Year suffix')
    await suffix.fill('AC')
    await expect.poll(async () => ((await world(page, worldId)).calendar as { yearSuffix?: string })?.yearSuffix).toBe('AC')
    const built = (await world(page, worldId)).calendar

    // It asks, and says what goes.
    await page.getByRole('button', { name: 'Disable calendar' }).click()
    const confirm = page.getByRole('dialog', { name: 'Disable the calendar?' })
    await expect(confirm).toContainText(/This takes away 12 months, a week of 7 days.*Undo brings it back\./)
    // Cancel keeps it.
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    expect((await world(page, worldId)).calendar).toEqual(built)

    await page.getByRole('button', { name: 'Disable calendar' }).click()
    await page.getByRole('dialog', { name: 'Disable the calendar?' }).getByRole('button', { name: 'Disable calendar' }).click()
    await expect.poll(async () => (await world(page, worldId)).calendar).toBeNull()

    // And Undo — the top bar's, which said "Nothing to undo" for any calendar edit — puts it all back.
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    await expect.poll(async () => (await world(page, worldId)).calendar, { timeout: 15_000 }).toEqual(built)
  })

  test('a theme is an undo step, as any edit is (UX-6-6)', async ({ page }) => {
    const worldId = await blank(page, 'Themes')
    await page.goto(`/#/worlds/${worldId}/settings/look`, { waitUntil: 'load' })
    const before = await ops(page, worldId)
    await page.getByRole('button', { name: /Noir Silver gelatin/ }).click()
    await expect.poll(async () => (await world(page, worldId)).theme).toBe('theme-noir')
    expect(await ops(page, worldId)).toBe(before + 1)
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    await expect.poll(async () => (await world(page, worldId)).theme ?? null, { timeout: 15_000 }).not.toBe('theme-noir')
  })

  test('the pin says what it does in this book, and a year typed is written once, when left (UX-4-6, UX-4-7)', async ({ page }) => {
    await resetDB(page)
    // Dracula keeps its own dates.
    const worldId = await downloadLibraryBook(page, 'Dracula')
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { update: (id: string, v: unknown) => Promise<unknown> } }
      await db.worlds.update(id, { readingMode: false })
    }, worldId)
    const pinned = await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<Array<{ id: string; chapterId: string; inWorldTime: number | null; title: string }>> } } }>
      const events = await db.events.where('worldId').equals(id).toArray()
      const e = events.find((x) => x.inWorldTime !== null)!
      return { id: e.id, chapterId: e.chapterId, title: e.title }
    }, worldId)
    await page.goto(`/#/worlds/${worldId}/manuscript/${pinned.chapterId}?view=cards`, { waitUntil: 'load' })
    await settle(page)
    const main = page.getByRole('main')
    const card = main.getByRole('button', { name: pinned.title, exact: true })
    await card.click({ timeout: 60_000 })
    const panel = page.getByRole('group', { name: 'Pinned date' }).first()
    if (!(await panel.isVisible().catch(() => false))) {
      await page.getByRole('button', { name: 'More about this scene' }).first().click()
    }
    await expect(page.getByText(/Sets this scene’s day only: the scenes after it count on from where the clock was before it\./).first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Sets this scene’s day, and the scenes after it count on from it.')).toHaveCount(0)

    // And on the Page's scene panel, which is given the rule separately.
    await page.goto(`/#/worlds/${worldId}/manuscript/${pinned.chapterId}?view=page`, { waitUntil: 'load' })
    await settle(page)
    const lineOf = await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { sceneTexts: { where: (k: string) => { equals: (v: string) => { first: () => Promise<{ text: string } | undefined> } } } }
      return ((await db.sceneTexts.where('eventId').equals(id).first())?.text ?? '').split('\n').find((l) => l.trim().length > 20)!.trim().slice(0, 30)
    }, pinned.id)
    await page.locator('.cm-line', { hasText: lineOf }).first().click({ timeout: 60_000 })
    const scene = page.getByRole('complementary', { name: 'The open chapter' }).getByRole('region', { name: 'This scene' })
    await scene.getByRole('button', { name: 'More about this scene' }).click()
    await expect(scene.getByText(/Sets this scene’s day only/)).toBeVisible()
    await page.goto(`/#/worlds/${worldId}/manuscript/${pinned.chapterId}?view=cards`, { waitUntil: 'load' })
    await settle(page)
    await main.getByRole('button', { name: pinned.title, exact: true }).click({ timeout: 60_000 })
    if (!(await page.getByRole('group', { name: 'Pinned date' }).first().isVisible().catch(() => false))) {
      await page.getByRole('button', { name: 'More about this scene' }).first().click()
    }

    // The Year: emptied, typed afresh, and written once, on Enter.
    const year = page.getByRole('group', { name: 'Pinned date' }).first().getByLabel('Year', { exact: true })
    const pinOf = () => page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { events: { get: (id: string) => Promise<{ inWorldTime: number | null }> } }
      return (await db.events.get(id)).inWorldTime
    }, pinned.id)
    const startPin = await pinOf()
    const startOps = await ops(page, worldId)
    const startYear = await year.inputValue()
    await year.click()
    await year.press('ControlOrMeta+a')
    await year.press('Backspace')
    await expect(year).toHaveValue('')
    expect(await pinOf()).toBe(startPin)
    for (const k of String(Number(startYear) + 1)) await year.press(k)
    expect(await pinOf(), 'nothing written while typing').toBe(startPin)
    await year.press('Enter')
    await expect.poll(pinOf).not.toBe(startPin)
    expect(await ops(page, worldId), 'one write, one undo step').toBe(startOps + 1)
    await expect(year).toHaveValue(String(Number(startYear) + 1))

    // Escape puts back what was there; an empty field left writes nothing.
    const afterPin = await pinOf()
    await year.fill('12')
    await year.press('Escape')
    await expect(year).toHaveValue(String(Number(startYear) + 1))
    await year.fill('')
    await page.getByRole('group', { name: 'Pinned date' }).first().getByLabel('Day', { exact: true }).click()
    await expect(year).toHaveValue(String(Number(startYear) + 1))
    expect(await pinOf()).toBe(afterPin)
  })
})
