import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'

const VARIED_PARAGRAPHS = [
  'Rain thinned.',
  'Across the harbour, three timber barges shifted against tarred pilings while gulls wheeled over the salt flats and vanished into mist.',
  'Nobody spoke.',
  'A watchman checked his pocket timepiece beneath the iron arch, tapped the glass twice, and walked east along the cobbles toward the dry dock.',
  'Cold air smelled of cedar and brine.',
  'Inside the customs house, clerks stacked green ledgers beside brass scales and waited for the morning bell to strike seven.',
  'The tide turned.',
  'Beyond the breakwater, a single schooner trimmed its topsail and slipped past the red buoy into calmer channel water.',
]

function fillerParagraphs(count: number): string {
  return Array.from({ length: count }, (_, i) => VARIED_PARAGRAPHS[i % VARIED_PARAGRAPHS.length]).join('\n\n')
}

const BOOK_WITH_LATER_FINDING = [
  '# Chapter 1: Quiet Crossing',
  '',
  '## The Crossing',
  '',
  fillerParagraphs(20),
  '',
  '# Chapter 2: High Tide',
  '',
  '## The Bell Tower',
  '',
  '“We leave before dark,” Tomas said softly.',
  '',
  fillerParagraphs(16),
].join('\n')

async function importManuscript(page: Page, text = BOOK_WITH_LATER_FINDING): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'Import Manuscript' }).first().click()
  await page.getByLabel('Manuscript text').fill(text)
  await page.getByRole('button', { name: /^Import/ }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  return page.url().split('/worlds/')[1].split('/')[0]
}

test('Export dialog renders all six format labels unclipped and keeps Download .docx visible when Submission + For an editor are open', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const worldId = await importManuscript(page)
  await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Export', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: 'Export manuscript' })
  await expect(dialog).toBeVisible()

  // Every format tab label must fit inside its cell without clipping ("Markdov").
  for (const label of ['Markdown', 'HTML', 'Plain text', 'Word', 'EPUB', 'PDF']) {
    const btn = dialog.getByRole('button', { name: label, exact: true })
    await expect(btn).toBeVisible()
    const overflow = await btn.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow, `"${label}" button must not overflow horizontally`).toBeLessThanOrEqual(0)
  }

  // Switching to Word + Submission + For an editor must keep Download .docx inside the viewport.
  await dialog.getByRole('button', { name: 'Word', exact: true }).click()
  await dialog.getByRole('button', { name: 'Submission', exact: true }).click()
  await dialog.getByLabel(/For an editor/i).check()

  const downloadBtn = dialog.getByRole('button', { name: /Download \.docx/i })
  await expect(downloadBtn).toBeVisible()
  const box = await downloadBtn.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.y + box!.height).toBeLessThanOrEqual(800)
})

test('Prose pass reports findings in other scenes, jumps to them, and Change what is checked lands below the sticky Settings index', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const worldId = await importManuscript(page)
  await page.goto(`/#/worlds/${worldId}/manuscript?view=read`, { waitUntil: 'load' })

  await page.getByRole('button', { name: 'Prose pass', exact: true }).click()
  const card = page.getByRole('complementary', { name: 'Prose pass' })
  await expect(card).toContainText('Nothing found in this scene.')
  await expect(card).toContainText('1 finding in 1 other scene.')

  // Jumping to the next scene with findings brings Chapter 2's dialogue-tag finding into view.
  await card.getByRole('button', { name: 'Next scene with findings' }).click()
  await expect(card.getByRole('listitem', { name: /Dialogue tag:.*said softly/ })).toBeVisible({ timeout: 10_000 })

  // Following "Change what is checked" opens Prose checks cleanly below the sticky Settings index bar.
  await card.getByRole('link', { name: 'Change what is checked' }).click()
  const nav = page.getByRole('navigation', { name: 'Settings sections' })
  const section = page.locator('#settings-prose-checks')
  await expect(nav).toBeVisible()
  await expect(section).toBeVisible()
  await expect(section.getByRole('button', { name: 'Prose checks' })).toHaveAttribute('aria-expanded', 'true')

  await expect.poll(async () => {
    const [navBox, secBox] = await Promise.all([nav.boundingBox(), section.boundingBox()])
    if (!navBox || !secBox) return -1
    return secBox.y - (navBox.y + navBox.height)
  }, { timeout: 5_000 }).toBeGreaterThanOrEqual(0)
})

test('Notes panel Chapter filter fits "Every chapter" without ellipsis truncation', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const worldId = await importManuscript(page)
  await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
  await page.getByRole('button', { name: /^Notes/ }).click()

  const panel = page.getByRole('complementary', { name: 'Notes' })
  await expect(panel).toBeVisible()
  const chapterTrigger = panel.getByRole('button', { name: /Chapter Every chapter/ })
  await expect(chapterTrigger).toBeVisible()

  const clipped = await chapterTrigger.evaluate((btn) => {
    const span = btn.querySelector('span')
    return span ? span.scrollWidth - span.clientWidth : 0
  })
  expect(clipped).toBeLessThanOrEqual(0)
})
