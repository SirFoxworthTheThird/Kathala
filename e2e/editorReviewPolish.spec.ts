import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'fs/promises'
import { resetDB } from './helpers/reset'
import { readStoredZip, zipStore } from '../src/lib/zip'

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

const BOOK_WITH_H3_SCENES = [
  '# The Salt Ledger',
  '',
  '## Chapter 1: Low Water',
  '',
  '### The Pier',
  '',
  '*Mira* *left* *before* *dawn* *carrying* *her* *brass* *lantern* *two* *iron* *keys* *and* *the* *old* *salt* *ledger*.',
  '',
  'The road was hers.',
  '',
  Array.from({ length: 16 }, () => 'Across the harbour, timber barges shifted slowly against the tarred pilings while salt mist rolled past the iron arch and into the customs yard.').join(' '),
  '',
  '### The Customs House',
  '',
  fillerParagraphs(14),
  '',
  '## Chapter 2: High Water',
  '',
  '### The Bell Tower',
  '',
  'She did not look back.',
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
  // 1440x560 keeps SceneXRay mounted (xl >= 1280) while giving Settings enough
  // scroll slack below Prose checks so a fixed 64px scroll-mt-16 would land under the wrapped index bar.
  await page.setViewportSize({ width: 1440, height: 560 })
  const worldId = await importManuscript(page)
  await page.goto(`/#/worlds/${worldId}/manuscript?view=read`, { waitUntil: 'load' })

  await page.getByRole('button', { name: 'Prose pass', exact: true }).click()
  const card = page.getByRole('complementary', { name: 'Prose pass' })
  await expect(card).toContainText('Nothing found in this scene.')
  await expect(card).toContainText('1 finding in 1 other scene.')

  // Jumping to the next scene with findings brings Chapter 2's dialogue-tag finding into view.
  await card.getByRole('button', { name: 'Next scene with findings' }).click()
  await expect(card.getByRole('listitem', { name: /Dialogue tag:.*said softly/ })).toBeVisible({ timeout: 10_000 })

  // Following "Change what is checked" opens Prose checks cleanly below the wrapped sticky Settings index bar.
  await card.getByRole('link', { name: 'Change what is checked' }).click()
  const nav = page.getByRole('navigation', { name: 'Settings sections' })
  const section = page.locator('#settings-prose-checks')
  await expect(nav).toBeVisible()
  await expect(section).toBeVisible()
  await expect(section.getByRole('button', { name: 'Prose checks' })).toHaveAttribute('aria-expanded', 'true')

  const navBoxNow = await nav.boundingBox()
  expect(navBoxNow).not.toBeNull()
  expect(navBoxNow!.height, 'Settings index must wrap taller than scroll-mt-16 (64px) to exercise dynamic scrollMarginTop').toBeGreaterThan(64)

  await expect.poll(async () => {
    const [navBox, secBox] = await Promise.all([nav.boundingBox(), section.boundingBox()])
    if (!navBox || !secBox) return -1
    // Ignore the initial pre-scroll frame where Prose checks is still far below the viewport.
    if (secBox.y >= 560) return -1
    return secBox.y - (navBox.y + navBox.height)
  }, { timeout: 5_000 }).toBeGreaterThanOrEqual(0)
})

test('Notes panel filters fit Show, "Every chapter", and "Anyone" without ellipsis truncation', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const worldId = await importManuscript(page)
  await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
  await page.getByRole('button', { name: /^Notes/ }).click()

  const panel = page.getByRole('complementary', { name: 'Notes' })
  await expect(panel).toBeVisible()
  for (const pattern of [/Show Open/, /Chapter Every chapter/, /From Anyone/]) {
    const trigger = panel.getByRole('button', { name: pattern })
    await expect(trigger).toBeVisible()
    const clipped = await trigger.evaluate((btn) => {
      const span = btn.querySelector('span')
      return span ? span.scrollWidth - span.clientWidth : 0
    })
    expect(clipped, `${pattern} must not clip`).toBeLessThanOrEqual(0)
  }
})

test('Read view supports margin notes on selected prose, signing as an editor, and H3 scene splits under H2 chapters', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 })
  const worldId = await importManuscript(page, BOOK_WITH_H3_SCENES)
  await page.goto(`/#/worlds/${worldId}/manuscript?view=read`, { waitUntil: 'load' })

  // ### headings under ## chapters became separate titled scenes (2 scenes in Ch. 1, 1 in Ch. 2).
  await expect(page.locator('[data-chapter-number="1"]')).toContainText('2/2 scenes')
  await expect(page.locator('[data-chapter-number="1"]')).not.toContainText('### The Pier')

  // Clicking a paragraph without selecting text must NOT open the sticky Add note bar.
  const para = page.locator('[data-book-scroller] p[data-p]', { hasText: 'The road was hers.' })
  await para.click()
  await expect(page.locator('[data-read-note-bar]')).toHaveCount(0)

  // Selecting words via keyboard (Shift+Arrow / keyup) reveals the sticky Add note bar too.
  await para.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', shiftKey: true, bubbles: true }))
  })
  const bar = page.locator('[data-read-note-bar]')
  await expect(bar).toBeVisible()
  await expect(bar).toContainText('The road was hers.')
  await bar.getByRole('button', { name: 'Add note' }).click()

  // Notes panel opens beside Read view; signing as an editor attributes both the note and replies to that editor.
  const panel = page.getByRole('complementary', { name: 'Notes' })
  await expect(panel).toBeVisible()
  const form = panel.getByRole('form', { name: 'New note' })
  await expect(form).toContainText('The Pier')
  await form.getByLabel('Sign as (optional)').fill('Maren Hollis')
  await form.getByRole('textbox', { name: 'Note' }).fill('Tighten this opening beat.')
  await form.getByRole('button', { name: 'Save note' }).click()
  await expect(form).toHaveCount(0)

  const card = panel.getByRole('listitem').filter({ hasText: 'Tighten this opening beat.' })
  await expect(card).toContainText('Maren Hollis (editor)')
  await expect(page.getByRole('button', { name: 'Notes · 1' })).toBeVisible()

  // Reply uses the remembered editor signer as well.
  await card.getByRole('button', { name: 'Reply' }).click()
  await card.getByRole('textbox', { name: 'Reply' }).fill('Could cut the second clause.')
  await card.getByRole('button', { name: 'Reply', exact: true }).last().click()
  await expect(card.getByRole('list', { name: 'Replies' })).toContainText('Maren Hollis (editor): Could cut the second clause.')

  // Filtering From: Editor keeps the signed note visible.
  await panel.getByRole('button', { name: /^From / }).click()
  await page.getByRole('option', { name: 'Editor', exact: true }).click()
  await expect(card).toBeVisible()

  // Scroll to the bottom of the book, then click "Go to it": even with heavy italics in the
  // preceding paragraph, plain-text offset matching lands squarely on `para` (not the tall paragraph below it).
  await page.locator('[data-book-scroller]').evaluate((el) => { el.scrollTop = el.scrollHeight })
  await card.getByRole('button', { name: 'Go to it' }).click()
  await expect(para).toBeInViewport()
})

test('Changes from the editor supports in-modal Undo after Reject and Go to scene navigation', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const worldId = await importManuscript(page, BOOK_WITH_H3_SCENES)
  await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
  await expect(page.locator('.cm-content')).toContainText('The road was hers.')

  // Export for an editor and add a single tracked edit in Chapter 2.
  const main = page.getByRole('main')
  await main.getByRole('button', { name: 'Export', exact: true }).click()
  const exportDialog = page.getByRole('dialog', { name: 'Export manuscript' })
  await exportDialog.getByRole('button', { name: 'Word', exact: true }).click()
  await exportDialog.getByRole('checkbox', { name: /For an editor/ }).check()
  const pending = page.waitForEvent('download')
  await exportDialog.getByRole('button', { name: 'Download .docx' }).click()
  const sent = new Uint8Array(await readFile(await (await pending).path()))
  await page.keyboard.press('Escape')

  const zip = readStoredZip(sent)
  const dec = new TextDecoder()
  const enc = new TextEncoder()
  const run = (t: string) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`
  const doc = dec.decode(zip.get('word/document.xml')).replace(
    run('She did not look back.'),
    `${run('She did')}<w:del w:id="92" w:author="Maren Hollis" w:date="2026-11-08T10:00:00Z"><w:r><w:delText xml:space="preserve"> not</w:delText></w:r></w:del>${run(' look back.')}`,
  )
  const parts = new Map(zip)
  parts.set('word/document.xml', enc.encode(doc))
  const edited = zipStore([...parts].map(([name, data]) => ({ name, data })))

  // Bring the edited file back in from Read view, then review changes.
  await main.getByRole('button', { name: 'Read', exact: true }).click()
  await page.getByLabel('An edited Word file').setInputFiles({
    name: 'salt-ledger-maren.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(edited),
  })
  await page.getByRole('button', { name: /Review/ }).click()

  const dialog = page.getByRole('dialog', { name: 'Changes from the editor' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('1 change waiting.')

  // Rejecting the only change clears the list; in-modal Undo restores it right inside the dialog.
  await dialog.getByRole('button', { name: 'Reject', exact: true }).click()
  await expect(dialog).toContainText('No changes waiting.')
  const undoBtn = dialog.getByRole('button', { name: 'Undo last change', exact: true })
  await expect(undoBtn).toBeVisible()
  await undoBtn.click()
  await expect(dialog).toContainText('1 change waiting.')
  await expect(undoBtn).toHaveCount(0)

  // Clicking "Go to scene" closes the modal and switches to Page view on Chapter 2's scene.
  await dialog.getByRole('button', { name: 'Go to scene: The Bell Tower', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.cm-content')).toBeVisible()
  await expect(page.locator('.cm-line', { hasText: 'She did not look back.' })).toBeInViewport()
})
