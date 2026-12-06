import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { dismissFirstRunGuide } from './helpers/nav'

async function seedTwoChapterBook(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Tide Ledger')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
    const now = Date.now()
    await db.timelines.add({ id: 'tl', worldId: id, name: 'Main Timeline', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
    await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'Harbor Watch', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
    await db.chapters.add({ id: 'c2', worldId: id, timelineId: 'tl', number: 2, title: 'Open Water', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
    await db.events.add({
      id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'Lantern Pier', description: '', sortOrder: 1,
      tags: [], locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
      threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
      povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
    })
    await db.events.add({
      id: 'e2', worldId: id, chapterId: 'c2', timelineId: 'tl', title: 'Crossing the Bar', description: '', sortOrder: 1,
      tags: [], locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
      threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
      povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
    })
    const ch1Text = 'The brass bell struck midnight above the granite quay while lanterns swung over the wet cobbles.'
    const ch2Text = 'Beyond the breakwater the dark swell lifted the prow.'
    await db.sceneTexts.add({ id: 't1', worldId: id, eventId: 'e1', text: ch1Text, wordCount: ch1Text.split(/\s+/).length, updatedAt: now })
    await db.sceneTexts.add({ id: 't2', worldId: id, eventId: 'e2', text: ch2Text, wordCount: ch2Text.split(/\s+/).length, updatedAt: now })
    await db.proseNotes.add({
      id: 'n1',
      worldId: id,
      eventId: 'e1',
      quote: 'brass bell struck midnight',
      prefix: 'The ',
      suffix: ' above the granite quay',
      kind: 'note',
      author: { kind: 'editor', name: 'Copy Editor' },
      body: 'Confirm whether midnight matches the harbor watch schedule.',
      status: 'open',
      replies: [],
      createdAt: now,
      updatedAt: now,
    })
    await db.proseNotes.add({
      id: 'n2',
      worldId: id,
      eventId: 'e2',
      quote: 'dark swell lifted the prow',
      prefix: 'Beyond the breakwater the ',
      suffix: '.',
      kind: 'note',
      author: { kind: 'me' },
      body: 'Tightened verb choice here.',
      status: 'resolved',
      replies: [],
      createdAt: now,
      updatedAt: now,
      resolvedAt: now,
    })
    await db.editSuggestions.add({
      id: 'ed1',
      worldId: id,
      eventId: 'e1',
      importId: 'imp1',
      source: 'editor-pass.docx',
      kind: 'tracked',
      before: 'granite quay',
      after: 'stone quay',
      prefix: 'struck midnight above the ',
      suffix: ' while lanterns swung',
      author: 'Copy Editor',
      order: 0,
      createdAt: now,
    })
    await db.editSuggestions.add({
      id: 'ed2',
      worldId: id,
      eventId: 'e2',
      importId: 'imp1',
      source: 'editor-pass.docx',
      kind: 'tracked',
      before: 'dark swell',
      after: 'heavy swell',
      prefix: 'Beyond the breakwater the ',
      suffix: ' lifted the prow.',
      author: 'Copy Editor',
      order: 0,
      createdAt: now,
    })
  }, worldId)
  return worldId
}

test.describe('Editorial Notes, Changes jump, Focus row, and Sprint stop recap', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Tablet (768×1024) places Notes beside Page without clipping prose, and Show=Resolved + Every chapter + Anyone all fit cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 })
    const worldId = await seedTwoChapterBook(page)

    await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })

    // Open Book tools -> Notes on tablet
    await page.getByRole('main').getByRole('button', { name: 'Book tools' }).click()
    await page.getByRole('main').getByRole('button', { name: /^Notes/ }).click()

    const notes = page.getByRole('complementary', { name: 'Notes' })
    await expect(notes).toBeVisible()

    // Notes sits beside CodeMirror rather than floating on top of clipped prose
    const editorBox = (await page.locator('.cm-editor').boundingBox())!
    const notesBox = (await notes.boundingBox())!
    expect(editorBox.x + editorBox.width, `editor right (${editorBox.x + editorBox.width}) overlapped Notes left (${notesBox.x})`).toBeLessThanOrEqual(notesBox.x + 1)

    const overflow = await page.locator('.cm-scroller').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow, `CodeMirror scroller overflowed horizontally by ${overflow}px`).toBeLessThanOrEqual(1)

    // Switch Show filter to Resolved and verify all three filter labels fit with 0px clipping
    const showTrigger = notes.getByLabel('Show')
    await showTrigger.click()
    await page.getByRole('option', { name: 'Resolved', exact: true }).click()
    await expect(showTrigger).toContainText('Resolved')

    for (const pattern of [/Show Resolved/, /Chapter Every chapter/, /From Anyone/]) {
      const trigger = notes.getByRole('button', { name: pattern })
      await expect(trigger).toBeVisible()
      const clipped = await trigger.evaluate((btn) => {
        const span = btn.querySelector('span')
        return span ? span.scrollWidth - span.clientWidth : 0
      })
      expect(clipped, `${pattern} clipped by ${clipped}px`).toBeLessThanOrEqual(0)
    }
  })

  test('Notes "Go to it" and DraftBook Changes "Go to scene" both sync top-bar cursor and URL across chapters', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const worldId = await seedTwoChapterBook(page)

    // Start in Chapter 2 Scene 2
    await page.goto(`/#/worlds/${worldId}/manuscript/c2?view=page`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })
    await page.locator('.cm-line', { hasText: 'Beyond the breakwater' }).click()
    await expect(page.getByRole('banner')).toContainText('Ch.2')

    // 1. Notes "Go to it" jumps from Ch. 2 -> Ch. 1 and syncs cursor + URL
    await page.getByRole('main').getByRole('button', { name: /^Notes/ }).click()
    const notes = page.getByRole('complementary', { name: 'Notes' })
    await expect(notes).toBeVisible()
    await notes.getByRole('button', { name: 'Go to it' }).first().click()
    await expect(page).toHaveURL(new RegExp(`/worlds/${worldId}/manuscript/c1`))
    await expect(page.getByRole('banner')).toContainText('Ch.1')
    await expect(page.getByRole('banner')).toContainText('Lantern Pier')
    await notes.getByRole('button', { name: 'Close notes' }).click()

    // Return to Chapter 2 Scene 2
    await page.locator('.cm-line', { hasText: 'Beyond the breakwater' }).click()
    await expect(page).toHaveURL(new RegExp(`/worlds/${worldId}/manuscript/c2`))
    await expect(page.getByRole('banner')).toContainText('Ch.2')

    // 2. Clicking an inline edit mark opens DraftBook's ChangesDialog; "Go to scene" syncs back to Ch. 1
    await page.locator('[data-edit-id="ed2"]').first().click()
    const changesDialog = page.getByRole('dialog', { name: 'Changes from the editor' })
    await expect(changesDialog).toBeVisible()
    await changesDialog.getByRole('button', { name: 'Go to scene: Lantern Pier' }).click()
    await expect(changesDialog).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`/worlds/${worldId}/manuscript/c1`))
    await expect(page.getByRole('banner')).toContainText('Ch.1')
    await expect(page.getByRole('banner')).toContainText('Lantern Pier')
  })

  test('Focus stays single-row with ChapterPanel open at 1280×800, and stopping a Sprint shows recap toast', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const worldId = await seedTwoChapterBook(page)

    await page.goto(`/#/worlds/${worldId}/manuscript?view=page`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('textbox', { name: 'The book, as one page' })).toBeVisible({ timeout: 20_000 })

    // Open ChapterPanel via Binder click at 1280×800
    const binder = page.locator('#timeline-binder')
    await binder.getByRole('treeitem', { name: /Open Water/ }).click()
    await expect(page.getByRole('heading', { name: /Ch\. 2 — Open Water/ })).toBeVisible({ timeout: 10_000 })

    // Focus stays on the same single row as Header cheat sheet even with ChapterPanel open
    const cheatBox = (await page.getByRole('main').getByRole('button', { name: 'Header cheat sheet' }).boundingBox())!
    const focusBox = (await page.getByRole('main').getByRole('button', { name: 'Focus', exact: true }).boundingBox())!
    expect(Math.abs(focusBox.y - cheatBox.y), `Focus wrapped below Header cheat sheet: focus=${focusBox.y}, cheat=${cheatBox.y}`).toBeLessThan(12)

    // Starting a sprint, writing words, and stopping early shows a recap toast
    await page.getByRole('main').getByRole('button', { name: 'Sprint', exact: true }).click()
    await page.getByRole('group', { name: 'Start a sprint' }).getByRole('button', { name: '15 min', exact: true }).click()
    await expect(page.getByRole('timer')).toBeVisible()

    await page.locator('.cm-line', { hasText: 'Beyond the breakwater' }).click()
    await page.keyboard.press('End')
    await page.keyboard.type(' Four fresh words added.')
    await page.getByRole('button', { name: 'Stop sprint' }).click()

    await expect(page.getByRole('status').filter({ hasText: /Sprint stopped: .*word.*added, 0 cut/ })).toBeVisible({ timeout: 10_000 })
  })
})
