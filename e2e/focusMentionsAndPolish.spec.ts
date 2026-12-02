import { test, expect, type Page } from '@playwright/test'
import { onCards } from './helpers/nav'
import { resetDB } from './helpers/reset'

const MANUSCRIPT = [
  '# The Salt-Glass Archive',
  '',
  '## Chapter 1: Low Water',
  '',
  'Maren Voss set her lantern beside the ledger.',
].join('\n')

function longParagraphs(prefix: string, count: number): string {
  return Array.from({ length: count }, (_, i) => `${prefix} paragraph ${i + 1} with enough words to fill a full line on screen.`).join('\n\n')
}

const MULTI_CHAPTER_MANUSCRIPT = [
  '# Chapter 1: Low Water',
  '',
  '## The Ledger',
  '',
  longParagraphs('Chapter one', 35),
  '',
  '# Chapter 2: High Tide',
  '',
  '## The Bell Tower',
  '',
  longParagraphs('Chapter two', 35),
].join('\n')

async function importAndOpenPage(page: Page, manuscript = MANUSCRIPT): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'Import Manuscript' }).first().click()
  await page.getByLabel('Manuscript text').fill(manuscript)
  await page.getByRole('button', { name: /^Import/ }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await page.goto(`/#/worlds/${worldId}/manuscript`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Page', exact: true }).click()
  await expect(page.locator('.cm-content')).toBeVisible()
  return worldId
}

async function addCharacter(page: Page, worldId: string, name: string) {
  await page.goto(`/#/worlds/${worldId}/characters`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Add Character' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('input').first().fill(name)
  await dialog.getByRole('button', { name: /create|add|save/i }).last().click()
  await expect(page.getByRole('main')).toContainText(name)
}

test('Focus mode supports @ and @@ mention autocomplete, scene shortcuts take priority, and first Escape only closes the menu', async ({ page }) => {
  const worldId = await importAndOpenPage(page)
  await addCharacter(page, worldId, 'Tomas Hale')

  // Return to Page and enter Focus mode.
  await page.goto(`/#/worlds/${worldId}/manuscript`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Page', exact: true }).click()
  const editor = page.locator('.cm-content')
  await expect(editor).toContainText('Maren Voss set her lantern beside the ledger.')
  await editor.click()
  await page.getByRole('button', { name: 'Focus', exact: true }).click()

  const overlay = page.locator('[data-focus-mode]')
  await expect(overlay).toBeVisible()
  const ta = overlay.locator('textarea')

  // Type @Tom -> autocomplete appears cleanly above Focus mode.
  await ta.pressSequentially(' @Tom')
  const option = overlay.getByRole('button', { name: /Tomas Hale/ })
  await expect(option).toBeVisible()

  // First Escape closes only the mention menu, leaving Focus mode open.
  await page.keyboard.press('Escape')
  await expect(option).toHaveCount(0)
  await expect(overlay).toBeVisible()

  // Reopen the mention menu and press Ctrl/Cmd+Enter: scene shortcut wins over mention selection.
  await ta.press('Backspace')
  await ta.pressSequentially('m')
  await expect(option).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Enter')
  const promptInput = overlay.getByLabel('Title for the new scene')
  await expect(promptInput).toBeVisible()
  await expect(option).toHaveCount(0)
  await expect(ta).toHaveValue(/@Tom$/)
  await promptInput.press('Escape')
  await expect(promptInput).toHaveCount(0)

  // Reopen the mention menu and press Enter to insert plain prose without raw '@'.
  await ta.press('Backspace')
  await ta.pressSequentially('m')
  await expect(option).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(option).toHaveCount(0)
  await expect(ta).toHaveValue(/Tomas Hale\s*$/)
  await expect(ta).not.toHaveValue(/@Tom/)

  // Second Escape (with no menu open) exits Focus mode.
  await page.keyboard.press('Escape')
  await expect(overlay).toHaveCount(0)

  // The @ mention recorded Tomas Hale as mentioned on this scene.
  await page.goto(`/#/worlds/${worldId}/characters`, { waitUntil: 'load' })
  await page.getByRole('main').getByText('Tomas Hale').first().click()
  await expect(page.getByRole('tab', { name: /Appearances/ })).toContainText('1 mentioned')
})

test('Focus mode keeps a mid-sentence caret across autosave and mention picks', async ({ page }) => {
  const worldId = await importAndOpenPage(page)
  await addCharacter(page, worldId, 'Tomas Hale')

  await page.goto(`/#/worlds/${worldId}/manuscript`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Page', exact: true }).click()
  const editor = page.locator('.cm-content')
  await expect(editor).toContainText('Maren Voss set her lantern beside the ledger.')
  await editor.click()
  await page.getByRole('button', { name: 'Focus', exact: true }).click()

  const overlay = page.locator('[data-focus-mode]')
  const ta = overlay.locator('textarea')
  await expect(ta).toHaveValue('Maren Voss set her lantern beside the ledger.')

  // Place caret right after "Maren Voss" (mid-sentence).
  await ta.evaluate((el: HTMLTextAreaElement) => {
    el.focus()
    el.setSelectionRange(10, 10)
  })

  // Type, wait past the 1s autosave (which re-renders the host), then pick a mention and keep typing.
  await ta.pressSequentially(' and')
  await page.waitForTimeout(1400)
  await ta.pressSequentially(' @Tom')
  const option = overlay.getByRole('button', { name: /Tomas Hale/ })
  await expect(option).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(option).toHaveCount(0)
  await ta.pressSequentially(' walked')

  // Words must land right after Tomas Hale, never at the end of the scene.
  await expect(ta).toHaveValue('Maren Voss and Tomas Hale walked set her lantern beside the ledger.')
})

test('Focus mode opened from a scene card supports @ mention autocomplete', async ({ page }) => {
  const cardManuscript = [
    '# Chapter 1: Low Water',
    '',
    '## The Ledger',
    '',
    'Maren Voss set her lantern beside the ledger.',
  ].join('\n')
  const worldId = await importAndOpenPage(page, cardManuscript)
  await addCharacter(page, worldId, 'Tomas Hale')

  await page.goto(`/#/worlds/${worldId}/manuscript`, { waitUntil: 'load' })
  await onCards(page)
  const main = page.getByRole('main')
  await main.getByTitle('Open chapter detail').first().click()
  await main.getByRole('button', { name: 'The Ledger', exact: true }).click()
  await main.getByRole('button', { name: 'Focus', exact: true }).click()

  const overlay = page.locator('[data-focus-mode]')
  await expect(overlay).toBeVisible()
  const ta = overlay.locator('textarea')
  await ta.pressSequentially(' @Tom')
  const option = overlay.getByRole('button', { name: /Tomas Hale/ })
  await expect(option).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(option).toHaveCount(0)
  await expect(ta).toHaveValue(/Tomas Hale\s*$/)

  await page.keyboard.press('Escape')
  await expect(overlay).toHaveCount(0)

  await page.goto(`/#/worlds/${worldId}/characters`, { waitUntil: 'load' })
  await page.getByRole('main').getByText('Tomas Hale').first().click()
  await expect(page.getByRole('tab', { name: /Appearances/ })).toContainText('1 mentioned')
})

test('opening Page on a later chapter’s first scene keeps that chapter’s heading unclipped', async ({ page }) => {
  await importAndOpenPage(page, MULTI_CHAPTER_MANUSCRIPT)
  await expect(page.locator('.cm-content')).toContainText('Chapter one paragraph 1')

  // Expand Chapter 2 in the binder without scrolling, then click its first scene ("The Bell Tower").
  const tree = page.getByRole('tree', { name: 'Chapters and scenes' })
  await expect(tree).toBeVisible()
  const ch2Row = tree.getByRole('treeitem').filter({ hasText: /High Tide/ }).first()
  await ch2Row.focus()
  await page.keyboard.press('ArrowRight')
  await tree.getByRole('treeitem', { name: /The Bell Tower/ }).click()

  const scroller = page.locator('.cm-scroller').first()
  const ch2Heading = page.locator('.cm-draft-chapter').filter({ hasText: /High Tide/ }).first()
  await expect(ch2Heading).toBeVisible()
  await expect.poll(async () => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)

  const [headingMetrics, scrollerBox] = await Promise.all([
    ch2Heading.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const paddingTop = Number.parseFloat(getComputedStyle(el).paddingTop) || 0
      return { textTop: rect.top + paddingTop, bottom: rect.bottom }
    }),
    scroller.boundingBox(),
  ])
  expect(scrollerBox).not.toBeNull()
  expect(headingMetrics.textTop).toBeGreaterThanOrEqual(scrollerBox!.y)
})

test('onboarding 4-step progress stays on a single row at desktop width', async ({ page }) => {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('input').first().fill('Single Row Wizard')
  await dialog.getByRole('button', { name: 'Create World' }).click()

  const nav = page.getByRole('navigation', { name: 'Wizard progress' })
  await expect(nav).toBeVisible()
  const dots = nav.locator('li > span:first-child')
  await expect(dots).toHaveCount(4)

  const ys = await Promise.all([0, 1, 2, 3].map(async (i) => (await dots.nth(i).boundingBox())!.y))
  for (const y of ys) {
    expect(Math.abs(y - ys[0])).toBeLessThanOrEqual(2)
  }
})

test('dashboard Maps tile uses singular "1 place" and plural "2 places"', async ({ page }) => {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('input').first().fill('Place Grammar')
  await dialog.getByRole('button', { name: 'Create World' }).click()
  await page.getByRole('button', { name: /Skip and explore/ }).click()
  const worldId = page.url().split('/worlds/')[1].split('/')[0]

  // Add 1 mapless place -> Dashboard says "1 place" (not "1 places").
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Add a place' }).click()
  const d1 = page.getByRole('dialog')
  await d1.locator('input').first().fill('Tidal Vault')
  await d1.getByRole('button', { name: /add|create|save/i }).last().click()
  await expect(page.getByRole('main')).toContainText('Tidal Vault')

  await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
  const mapsTile = page.getByRole('main').getByRole('button', { name: /Maps/ })
  await expect(mapsTile).toContainText(/1\s*place\b/)
  await expect(mapsTile).not.toContainText('places')

  // Add a 2nd place -> Dashboard says "2 places".
  await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Add a place' }).click()
  const d2 = page.getByRole('dialog')
  await d2.locator('input').first().fill('Lantern Quay')
  await d2.getByRole('button', { name: /add|create|save/i }).last().click()
  await expect(page.getByRole('main')).toContainText('Lantern Quay')

  await page.goto(`/#/worlds/${worldId}/`, { waitUntil: 'load' })
  await expect(mapsTile).toContainText(/2\s*places\b/)
})
