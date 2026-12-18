import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { dismissFirstRunGuide } from './helpers/nav'

/*
  World settings as a page per group (docs/records/settings-plan.md, D-1, Part 2).

  It was one page of up to fifteen sections, 4,400px tall on a laptop and
  6,600px on a phone, with Cloud Sync last. Each group is its own page now: a
  list beside it on a laptop, a list screen of its own on a phone.
*/

type Db = Record<string, { add: (v: unknown) => Promise<unknown>; update: (id: string, v: unknown) => Promise<unknown> }>

async function newWorld(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Thaw')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  return worldId
}

const pages = (page: Page) => page.getByRole('navigation', { name: 'Settings pages' })
const heading = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 })

test.describe('World settings, a page per group', () => {
  test.describe.configure({ timeout: 180_000 })

  test('on a laptop, Settings opens on This book with every page listed beside it, and each page holds its own sections', async ({ page }) => {
    const worldId = await newWorld(page)
    await page.goto(`/#/worlds/${worldId}/settings`, { waitUntil: 'load' })
    await expect(page).toHaveURL(/\/settings\/book$/)
    await expect(heading(page)).toHaveText('This book')
    // Each page says once what its settings apply to (D-3).
    await expect(page.getByRole('main').getByText('Applies to this book only.')).toBeVisible()
    await expect(pages(page).getByRole('link')).toHaveText(['This book', 'Story tools', 'Backup & sharing', 'Look', 'Repair', /^App settings/])
    await expect(pages(page).getByRole('link', { name: 'This book' })).toHaveAttribute('aria-current', 'page')
    // App settings is every book's, so it is a list of its own below this book's five.
    const lists = pages(page).getByRole('list')
    await expect(lists).toHaveCount(2)
    await expect(lists.first().getByRole('link')).toHaveCount(5)
    await expect(lists.last().getByRole('link')).toHaveText([/^App settings/])
    await expect(lists.last().getByRole('link', { name: 'App settings' })).toHaveAccessibleDescription('For every book on this device')

    // Each page, from the list: its own sections, and none of another page's.
    const expected: [string, string, string][] = [
      ['Story tools', '#settings-prose-checks', '#settings-world'],
      ['Backup & sharing', '#settings-cloud-sync', '#settings-prose-checks'],
      ['Look', '#settings-theme', '#settings-cloud-sync'],
      ['Repair', '#settings-db-health', '#settings-theme'],
      ['This book', '#settings-world', '#settings-db-health'],
      ['App settings', '#settings-app-theme', '#settings-theme'],
    ]
    for (const [name, own, other] of expected) {
      await pages(page).getByRole('link', { name }).click()
      await expect(heading(page)).toHaveText(name)
      await expect(pages(page).getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
      await expect(page.locator(own)).toBeVisible()
      await expect(page.locator(other)).toHaveCount(0)
    }
    // App settings is every book's, and says so where this book's pages do not.
    await expect(page.getByRole('main').getByText('Applies to every book on this device.')).toBeVisible()
    await expect(page.getByRole('main').getByText('Applies to this book only.')).toHaveCount(0)
    // Repair's section and button say what they do (settings-plan.md, D-5).
    await pages(page).getByRole('link', { name: 'Repair' }).click()
    const repair = page.locator('#settings-db-health')
    await expect(repair.getByRole('heading', { name: 'Broken records' })).toBeVisible()
    await expect(repair.getByRole('button', { name: 'Look for broken records' })).toBeVisible()
    await expect(page.getByText('DB Health')).toHaveCount(0)
    // The old index across the top is gone with the one long page.
    await expect(page.getByRole('navigation', { name: 'Settings sections' })).toHaveCount(0)
  })

  test('the long pages fold their sections, and the short ones do not', async ({ page }) => {
    const worldId = await newWorld(page)
    // Story tools runs past two screens on a phone, so its headings fold.
    await page.goto(`/#/worlds/${worldId}/settings/story`, { waitUntil: 'load' })
    const prose = page.locator('#settings-prose-checks')
    const fold = prose.getByRole('button', { name: 'Prose checks' })
    await expect(fold).toHaveAttribute('aria-expanded', 'true')
    await fold.click()
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await expect(prose.getByRole('heading', { name: 'Prose checks' })).toBeVisible()
    await fold.click()

    // Backup & sharing is short: a heading, not a control, and always open, even
    // where a fold was remembered for it.
    await page.evaluate(() => localStorage.setItem('kathala-settings-collapsed', JSON.stringify(['settings-cloud-sync'])))
    await page.goto(`/#/worlds/${worldId}/settings/backup`, { waitUntil: 'load' })
    const sync = page.locator('#settings-cloud-sync')
    await expect(sync.getByRole('heading', { name: 'Cloud Sync' })).toBeVisible()
    await expect(sync.getByRole('button', { name: 'Cloud Sync' })).toHaveCount(0)
    await expect(sync.getByRole('button', { name: /Choose sync folder/ })).toBeVisible()
  })

  test('on a phone, Settings is the list of pages; a page has its way back', async ({ page }) => {
    const worldId = await newWorld(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/#/worlds/${worldId}/settings`, { waitUntil: 'load' })
    await expect(heading(page)).toHaveText('Settings')
    const list = pages(page)
    await expect(list.getByRole('link')).toHaveText([/This book/, /Story tools/, /Backup & sharing/, /Look/, /Repair/, /App settings/])
    // Named by the page alone, and described by what it holds.
    await expect(list.getByRole('link', { name: 'Story tools', exact: true })).toHaveAccessibleDescription('Custom fields, travel modes, continuity, prose checks')
    await expect(page.locator('[data-settings-section]')).toHaveCount(0)

    await list.getByRole('link', { name: 'Story tools', exact: true }).click()
    await expect(page).toHaveURL(/\/settings\/story$/)
    await expect(heading(page)).toHaveText('Story tools')
    await expect(page.locator('#settings-prose-checks')).toBeAttached()
    // No list beside the page on a phone: only the way back to it.
    await expect(pages(page)).toHaveCount(0)
    await page.getByRole('link', { name: 'All settings' }).click()
    await expect(page).toHaveURL(/\/settings$/)
    await expect(heading(page)).toHaveText('Settings')
  })

  test('the backup chip opens Backup & sharing, with Cloud Sync on screen and nothing scrolled', async ({ page }) => {
    const worldId = await newWorld(page)
    await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: /^Backup:/ }).click()
    await expect(page).toHaveURL(/\/settings\/backup$/)
    const sync = page.locator('#settings-cloud-sync')
    await expect(sync).toBeInViewport()
    expect(await page.evaluate(() => document.querySelector('main')?.scrollTop ?? 0)).toBe(0)
  })

  test('a link that names a section, to Settings as it was, lands on its page and section', async ({ page }) => {
    const worldId = await newWorld(page)
    // A scene, so the dashboard offers the backup suggestion; it navigates to
    // `settings` with the section in router state, as links did before pages.
    await page.evaluate(async (id: string) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Db
      const now = Date.now()
      await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
      await db.chapters.add({ id: 'ch1', worldId: id, timelineId: 'tl', number: 1, title: 'One', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      await db.events.add({
        id: 'ev1', worldId: id, chapterId: 'ch1', timelineId: 'tl', title: 'The gate opens', description: '',
        locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], tags: [], sortOrder: 0, travelDays: null, inWorldTime: null,
        tension: null, structureBeat: null, status: 'draft', povCharacterId: null, isFlashback: false,
        createdAt: now, updatedAt: now,
      })
    }, worldId)
    await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: 'Choose a folder' }).click()
    await expect(page).toHaveURL(/\/settings\/backup$/)
    await expect(page.locator('#settings-cloud-sync')).toBeInViewport()
  })

  test('a book of a series says, on the pages where it is so, what its series shares; a book on its own does not', async ({ page }) => {
    await newWorld(page)
    await page.goto('/#/', { waitUntil: 'load' })
    const main = page.getByRole('main')
    await main.getByRole('button', { name: 'More actions for Thaw' }).click()
    await main.getByRole('menuitem', { name: /Make a series/ }).click()
    await page.getByRole('dialog', { name: 'Make a series' }).getByLabel('Series name').fill('The Salt Books')
    await page.getByRole('dialog', { name: 'Make a series' }).getByRole('button', { name: 'Make the series' }).click()
    await main.getByRole('region', { name: 'Series: The Salt Books' }).getByRole('button', { name: 'Add a book' }).click()
    await page.getByLabel('Title').fill('The Second Road')
    await page.getByRole('button', { name: 'Add the book' }).click()
    await expect(page).toHaveURL(/#\/worlds\//)
    const two = page.url().split('/worlds/')[1].split('/')[0]

    const scope = page.getByRole('main').getByText(/^Applies to /)
    await page.goto(`/#/worlds/${two}/settings/story`, { waitUntil: 'load' })
    await expect(scope).toHaveText('Applies to this book. Custom fields are its series’, shared by every book in it.')
    await page.goto(`/#/worlds/${two}/settings/backup`, { waitUntil: 'load' })
    await expect(scope).toHaveText('Applies to this book. Cloud Sync keeps its whole series, as one file.')
    await page.goto(`/#/worlds/${two}/settings/book`, { waitUntil: 'load' })
    await expect(scope).toHaveText('Applies to this book only.')
  })

  test('in reading mode, a reader has This book, Backup & sharing and Look, and a writer all five', async ({ page }) => {
    const worldId = await newWorld(page)
    await page.evaluate(async (id: string) => {
      await ((window as { __pwdb?: never }).__pwdb as unknown as Db).worlds.update(id, { readingMode: true })
    }, worldId)
    await page.goto(`/#/worlds/${worldId}/settings`, { waitUntil: 'load' })
    await expect(pages(page).getByRole('link')).toHaveText(['This book', 'Backup & sharing', 'Look', /^App settings/])
    // This book holds only reading mode; Backup & sharing only pictures.
    await expect(page.locator('#settings-reading-mode')).toBeVisible()
    await expect(page.locator('#settings-world')).toHaveCount(0)
    await pages(page).getByRole('link', { name: 'Backup & sharing' }).click()
    await expect(page.locator('#settings-pictures')).toBeVisible()
    await expect(page.locator('#settings-cloud-sync')).toHaveCount(0)

    // A writer's page, asked for by address, is This book instead.
    await page.goto(`/#/worlds/${worldId}/settings/story`, { waitUntil: 'load' })
    await expect(page).toHaveURL(/\/settings\/book$/)
    await expect(page.locator('#settings-prose-checks')).toHaveCount(0)

    // Reading mode off: all five, the same list.
    await page.getByRole('button', { name: 'Use reading mode', exact: true }).click()
    await expect(pages(page).getByRole('link')).toHaveText(['This book', 'Story tools', 'Backup & sharing', 'Look', 'Repair', /^App settings/])
  })
})
