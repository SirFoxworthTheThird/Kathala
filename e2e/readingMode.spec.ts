import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { openStoryTools } from './helpers/nav'
import { settle } from './helpers/settle'
import { downloadLibraryBook, DEFAULT_BOOK } from './helpers/library'
import { unmetNames } from './helpers/unmet'
import { parkCursor } from './helpers/cursor'

// Reading mode and spoiler gating, driven through the library so the
// test exercises the same path a reader takes. The reveal maths itself is unit
// tested in src/lib/__tests__/spoilers.test.ts.

const settleNav = (page: Page) => page.mouse.move(700, 400).then(() => page.waitForTimeout(150))

/**
 * How many characters the roster is showing, read from the count beside the
 * title — the same number the reader sees, rather than a guess at the markup.
 */
async function shownCount(page: Page): Promise<number> {
  const badge = page.getByRole('heading', { name: 'Characters', level: 1 }).locator('+ span')
  return Number((await badge.innerText()).trim())
}

/** The world id of whichever library world the test downloaded. */
async function worldPath(page: Page): Promise<string> {
  return new URL(page.url()).hash.replace(/^#/, '').split('/').slice(0, 3).join('/')
}

/** Where the cursor pill says the reader is — the position, spelled out. */
async function cursorTitle(page: Page): Promise<string> {
  const pill = page.locator('button[title$="(open timeline)"], button[title^="Viewing all chapters"]').first()
  return (await pill.getAttribute('title')) ?? ''
}

/** The reader's deliberate "show me everything", confirm and all. */
async function revealAll(page: Page) {
  // "Show everything" lives in a confirm the first click raises. This used to
  // retry the click until the dialog appeared, because on a loaded machine it
  // could land while the world was still opening — and the control then took
  // the *writing* path and cleared the cursor outright, confirm and all. That
  // was a real defect rather than a slow dialog (see `src/lib/revealAll.ts`);
  // the control now waits for the world, so one click is enough, and a
  // regression fails here instead of being retried away.
  const confirm = page.getByRole('button', { name: 'Show everything' })
  await page.getByRole('button', { name: 'View all chapters' }).click()
  await expect(confirm).toBeVisible({ timeout: 15_000 })
  await confirm.click()
}

async function downloadFirstLibraryWorld(page: Page) {
  await resetDB(page)
  await downloadLibraryBook(page, DEFAULT_BOOK)
  await settle(page)
}

test('a library world arrives in reading mode and hides the writing screens', async ({ page }) => {
  await downloadFirstLibraryWorld(page)

  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(nav.getByRole('link', { name: 'Characters' })).toBeVisible()
  await openStoryTools(page)
  // The manuscript is writing-only, and a library world carries no prose at all.
  await expect(nav.getByRole('link', { name: 'Manuscript' })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Structure' })).toHaveCount(0)
})

test('the roster shows only characters the reader has met', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('link', { name: /characters/i }).first().click()
  await settleNav(page)

  // A freshly downloaded book opens at its first moment, so most of the cast is
  // still unmet. Poll: the count renders as 0 until the live query resolves.
  await expect(page.getByRole('note')).toContainText(/not yet met by chapter 1 are hidden/)
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(0)
  const atOpening = await shownCount(page)

  // Asking for everything is what shows the whole cast, and it has to be asked
  // for — the pairing is the point, since a count that is merely small proves
  // nothing on its own.
  await revealAll(page)
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(atOpening)
  expect(await shownCount(page)).toBeGreaterThan(10)
})

test('a hidden character is revealed by moving the cursor forward', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('link', { name: /characters/i }).first().click()
  await settleNav(page)

  await expect(page.getByRole('note')).toBeVisible()
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(0)
  const atOpening = await shownCount(page)

  // Walking forward can only ever reveal more — never fewer.
  for (let i = 0; i < 12; i++) {
    await page.getByRole('button', { name: 'Next moment' }).click()
  }
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(atOpening)
})

test('reading mode offers no way to add to the cast, and can be turned off', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('link', { name: /characters/i }).first().click()
  await settleNav(page)
  await expect(page.getByRole('button', { name: 'Add Character' })).toHaveCount(0)

  // Turning it off is the escape hatch for anyone who wants to edit. Settings
  // lives in the collapsed half of the nav rail, so go there directly — the
  // rail's own behaviour is not what this test is about.
  await page.goto(`/#${await worldPath(page)}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await expect(page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: false })).toBeVisible()

  await page.goto(`/#${await worldPath(page)}/characters`)
  await settleNav(page)
  await expect(page.getByRole('button', { name: 'Add Character' }).first()).toBeVisible()
  await expect(page.getByRole('note')).toHaveCount(0)
})

test('the dashboard does not give away the body count', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  // "7 dead" in chapter one tells you the toll of a book you have not read.
  await expect(page.getByRole('main')).not.toContainText('dead')
})

test('the dashboard drops the draft scorecard and speaks to a reader', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  const main = page.getByRole('main')

  // Everything here measures the manuscript, not the story: what is left to
  // write, how fast it is being written, and who the author is neglecting.
  for (const heading of ['Recent Events', 'Scene Status', 'Writing Progress', 'Cast Balance', 'Plot Threads']) {
    await expect(main.getByText(heading, { exact: true })).toHaveCount(0)
  }
  await expect(main).not.toContainText('snapshot coverage')

  // The tiles belong to whoever owns the world, and a reader owns none of it.
  await expect(main).not.toContainText('in your cast')
  await expect(main).not.toContainText('in your catalogue')
  await expect(main).not.toContainText('root map layers')
  await expect(main).toContainText('you have met so far')
})

test('the Book tile counts the chapters reached, as its scenes do (UX-1-15)', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  const tile = page.getByRole('main').getByRole('button', { name: /^\d+ Book chapters?/ })
  const line = async () => (await tile.innerText()).replace(/\s+/g, ' ').trim()
  // At the opening: the first chapter, and its first scene, "so far".
  await expect.poll(line, { timeout: 15_000 }).toMatch(/^1 Book chapter so far 1 scene\b/)
  // Shown everything, the whole book: more chapters than one, and still in step with the scenes.
  await revealAll(page)
  await expect.poll(async () => Number((await line()).match(/^(\d+) Book/)?.[1] ?? 0), { timeout: 15_000 }).toBeGreaterThan(1)
})

test('settings keeps only what a reader can decide', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  const world = await worldPath(page)
  const pages = page.getByRole('navigation', { name: 'Settings pages' })
  const sectionsOn = async (group: string) => {
    await page.goto(`/#${world}/settings/${group}`)
    await settleNav(page)
    return page.locator('[data-settings-section]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.settingsSection))
  }

  // How it looks, whether to keep reading this way, and whether the pictures
  // come with the book — a downloaded world whose art is still links draws
  // nothing on a train, so saving them is the reader's decision about their own
  // device rather than an authoring act. Nothing else here is the reader's to
  // decide, and Export as HTML would write out the whole book.
  await expect.poll(() => sectionsOn('book'), { timeout: 15_000 }).toEqual(['Reading mode'])
  await expect(pages.getByRole('link')).toHaveText(['This book', 'Backup & sharing', 'Look', /^App settings/])
  expect(await sectionsOn('backup')).toEqual(['Pictures'])
  await expect(page.getByRole('button', { name: 'Export as HTML' })).toHaveCount(0)
  expect(await sectionsOn('look')).toEqual(['Theme'])

  // Turning reading mode off is the escape hatch, and it brings the rest back.
  await sectionsOn('book')
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await expect(pages.getByRole('link')).toHaveCount(6, { timeout: 15_000 })
  await expect.poll(() => sectionsOn('book'), { timeout: 15_000 }).toContain('World')
  await sectionsOn('backup')
  await expect(page.getByRole('button', { name: 'Export as HTML' })).toBeVisible()
})

test('showing the whole book asks first, but only while reading', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)
  await page.getByRole('link', { name: /characters/i }).first().click()
  await settleNav(page)
  // The badge renders 0 until the live query resolves, so wait for the real
  // number before taking it as the baseline — otherwise "unchanged" is
  // measured against a count that was never on screen.
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(0)
  const met = await shownCount(page)

  // The control is an X beside the cursor, which reads as "dismiss" — so while
  // reading it must not silently hand over the whole cast.
  await page.getByRole('button', { name: 'View all chapters' }).click()
  await expect(page.getByRole('heading', { name: 'Show the whole book?' })).toBeVisible()
  await expect.poll(() => shownCount(page), { timeout: 10_000 }).toBe(met)

  // Confirming is the reader's deliberate choice, and it does reveal everything.
  await page.getByRole('button', { name: 'Show everything' }).click()
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(met)

  // A writer reaches for this constantly; it must stay a single click for them.
  await page.goto(`/#${await worldPath(page)}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/characters`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)
  await page.getByRole('button', { name: 'View all chapters' }).click()
  await expect(page.getByRole('heading', { name: 'Show the whole book?' })).toHaveCount(0)
})

/*
  The other ✕, which is the one a thumb finds.

  A blind reader run measured this: the bottom bar's clear — then labelled
  "Clear selection", now named for what it costs — is 16×16
  CSS px, sits between the speed toggle and a collapse chevron — so it reads as
  "close this bar" — and on a 390px phone it lands 40px from the bottom of the
  screen. One tap took a reader at chapter 7 of *Dracula* from 14 characters to
  25 and 21 map markers to 60, with no dialog and no way back, while its
  properly-guarded twin sat 750px away at the top of the same screen.

  The test above covers the twin. This is the half that was missing, which is
  exactly why the two drifted: both now route through `useRevealAll`.
*/
test('the bottom bar\'s clear asks first too, and is reachable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await downloadFirstLibraryWorld(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/characters`)
  await settleNav(page)
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(0)
  const met = await shownCount(page)

  // Present, and on the phone — an absence asserted on a control that never
  // renders at this width would pass for the wrong reason.
  const clear = page.getByRole('button', { name: 'Clear where you have read to' })
  await expect(clear).toBeVisible({ timeout: 15_000 })

  await clear.click()
  await expect(page.getByRole('heading', { name: 'Show the whole book?' })).toBeVisible()
  await expect.poll(() => shownCount(page), { timeout: 10_000 }).toBe(met)

  // …and confirming still does the thing, so the guard is a question and not a
  // block.
  await page.getByRole('button', { name: 'Show everything' }).click()
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(met)
})

/*
  The writer's half, on the same control. Without this the test above would be
  satisfied by a confirm that fires for everyone, which would put a dialog in
  front of a control a writer reaches for constantly.
*/
test('the bottom bar\'s clear stays one click while writing', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.goto(`/#${await worldPath(page)}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/characters`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)

  // The writer's wording. The control is named for what it costs, and what it
  // costs a writer is a selected moment rather than a place in a book.
  await page.getByRole('button', { name: 'Clear the selected moment' }).click()
  await expect(page.getByRole('heading', { name: 'Show the whole book?' })).toHaveCount(0)
  // It really cleared, rather than the control having quietly stopped working.
  await expect(page.getByRole('button', { name: 'Clear the selected moment' })).toHaveCount(0)
})

/*
  R5 from a blind reader run, which opened the author's Add Scene dialog while
  reading *Dracula*, filled it in, and measured `events` 216 → 217 — then found
  no way to remove the row, because `EventRow` is gated and the button that made
  it was not.
*/
test('a reader cannot add a scene to the book they are reading', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.goto(`/#${await worldPath(page)}/manuscript`)
  await settleNav(page)

  const main = page.getByRole('main')
  const firstChapter = main.getByRole('button', { name: /^Ch\. 1/ }).first()
  await expect(firstChapter).toBeVisible({ timeout: 20_000 })
  await firstChapter.click()
  await settle(page)

  await expect(main.getByRole('button', { name: 'Add Scene' })).toHaveCount(0)

  // The presence half, on the same expanded row: a writer still has it, so the
  // absence above is about the gate and not about the row being collapsed.
  await page.goto(`/#${await worldPath(page)}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/manuscript?view=cards`)
  await settleNav(page)
  await main.getByRole('button', { name: /^Ch\. 1/ }).first().click()
  await settle(page)
  await expect(main.getByRole('button', { name: 'Add Scene' }).first()).toBeVisible({ timeout: 20_000 })
})

/*
  R4 from the same run: the Lore screen's "Revealed" toggle is a writer's
  preview of their own gating, and while reading it can only ever be inert —
  the real gate has already filtered the list. Pressed, nothing happened in
  either direction, and its default-off state with a "Show all lore" tooltip
  suggested the reader was looking at the unfiltered set.
*/
test('the lore screen does not offer a filter that cannot do anything', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/lore`)
  await settleNav(page)

  // There is a lore screen with pages on it, or the absence below means nothing.
  await expect(page.getByRole('heading', { name: 'Lore', level: 1 })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Revealed' })).toHaveCount(0)

  // …and the writer, who can act on it, still has it.
  await page.goto(`/#${await worldPath(page)}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/lore`)
  await settleNav(page)
  await expect(page.getByRole('button', { name: 'Revealed' })).toBeVisible({ timeout: 20_000 })
})

/*
  R10: Mr Swales, one click from the roster, showed eight tabs of which four read
  Goals 0, Relationships 0, Lore 0, Factions 0 — one click each to a panel
  explaining how to fill it in, one of them advising the reader to "type @ in a
  scene's draft" on a screen where there are no scene drafts. CH-3 draws a zero
  deliberately, because for a writer *none* is an answer; a reader cannot act on
  it.
*/
test('a character page does not offer tabs with nothing behind them', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.goto(`/#${await worldPath(page)}/characters`)
  await settleNav(page)
  const firstCharacter = page.getByRole('main').getByRole('link').first()
  await expect(firstCharacter).toBeVisible({ timeout: 20_000 })
  await firstCharacter.click()
  await settle(page)

  const tabs = page.getByRole('tab')
  await expect(tabs.first()).toBeVisible({ timeout: 20_000 })
  const reading = await tabs.allTextContents()
  // Whatever is offered, none of it is empty.
  expect(reading.filter((t) => /\b0$/.test(t.trim())), `empty tabs: ${reading.join(' | ')}`).toEqual([])
  // …and the two that answer "who is this again" are always there.
  expect(reading.some((t) => t.includes('Overview'))).toBe(true)

  /*
    The presence half. A writer sees the zeros, which is the point of CH-3 — so
    the absence above is the gate and not the tabs having been deleted.
  */
  await page.goto(`/#${await worldPath(page)}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/characters`)
  await settleNav(page)
  await page.getByRole('main').getByRole('link').first().click()
  await settle(page)
  // Waited for, as the reader's were: read straight after the page opens, there are none yet.
  await expect.poll(async () => (await page.getByRole('tab').allTextContents()).length, { timeout: 20_000 })
    .toBeGreaterThan(reading.length)
})

/*
  R7 and R9: on a 390px phone the pacing chart and the plot-thread strip pushed
  the first chapter row to y=436 of 844 — more than half the screen was author
  analytics before any chapter. The thread names spoil besides: at chapter 7 of
  Dracula, where Lucy has sleepwalked once, a chip read "Lucy's Illness and
  Undeath", which is chapter 16.
*/
test('the timeline leads with chapters, not with the author\'s instruments', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await downloadFirstLibraryWorld(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/manuscript`)
  await settleNav(page)

  const main = page.getByRole('main')
  await expect(main.getByText(/^Ch\. 1/).first()).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('Pacing — dramatic tension')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Filter by plot thread' })).toHaveCount(0)

  /*
    And the line the reader actually came for is on the phone. Below `lg` the
    chapter summary was `hidden`, so "what happened in chapter 3 again?" was
    answerable only on the device you are not reading on. Paired against a
    chapter beyond the cursor, whose summary must still be withheld — so this
    cannot pass by simply printing every synopsis.
  */
  const synopses = await page.evaluate(async () => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as
      { chapters: { toArray: () => Promise<Array<{ number: number; synopsis?: string }>> } }
    const all = (await db.chapters.toArray()).sort((a, b) => a.number - b.number)
    return { first: all[0]?.synopsis ?? '', last: all[all.length - 1]?.synopsis ?? '' }
  })
  expect(synopses.first.length, 'the fixture needs a synopsis to look for').toBeGreaterThan(10)
  expect(synopses.last.length).toBeGreaterThan(10)

  const bodyText = async () => (await page.evaluate(`(() => document.body.innerText)()`)) as string
  const text = await bodyText()
  expect(text, 'the reached chapter summary should be on the phone').toContain(synopses.first)
  expect(text, 'a chapter beyond the cursor keeps its summary').not.toContain(synopses.last)

  // The presence half: both are a writer's, and a writer still has them — on a
  // phone folded under one button, so the chapters come first there too.
  await page.goto(`/#${await worldPath(page)}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/manuscript?view=cards`)
  await settleNav(page)
  await main.getByRole('button', { name: /^Pacing and plot threads/ }).click({ timeout: 20_000 })
  await expect(page.getByRole('group', { name: 'Filter by plot thread' })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('Pacing — dramatic tension')).toBeVisible()
})

/*
  R12: twenty-nine help sections, five hidden while reading, and none about
  reading — so a reader wondering what the ✕ beside their place does had
  twenty-four wrong answers and no right one.
*/
test('help answers the question a reader actually has', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('button', { name: 'Help' }).click()
  await settle(page)

  const help = page.getByRole('dialog', { name: 'Help' })
  const reading = await help.locator('button[aria-expanded]').allTextContents()
  expect(reading.some((t) => t.includes('Reading a book')), `sections: ${reading.join(' | ')}`).toBe(true)
  // And the ones describing screens a reader does not have are gone.
  expect(reading.some((t) => t.includes('Repair: broken records'))).toBe(false)
  expect(reading.some((t) => t.includes('Find, replace & export'))).toBe(false)

  // The mirror: a writer gets those and not the reading section.
  await page.keyboard.press('Escape')
  await page.goto(`/#${await worldPath(page)}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.getByRole('button', { name: 'Help' }).click()
  await settle(page)
  const writing = await help.locator('button[aria-expanded]').allTextContents()
  expect(writing.some((t) => t.includes('Repair: broken records'))).toBe(true)
  expect(writing.some((t) => t.includes('Reading a book'))).toBe(false)
})

/*
  Two bits of copy addressed to the wrong person. The character page led with
  "Colour ● on the map and the Arc grid" — where this app draws them, a fact
  about the tool — above the description a reader opened the page for. And the
  search box called the book "your world and the prose you wrote".
*/
test('the app does not address a reader as the author', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.goto(`/#${await worldPath(page)}/characters`)
  await settleNav(page)
  const firstCharacter = page.getByRole('main').getByRole('link').first()
  await expect(firstCharacter).toBeVisible({ timeout: 20_000 })
  await firstCharacter.click()
  await settle(page)

  // The page rendered — so the absence below is the gate, not an empty screen.
  await expect(page.getByRole('tab', { name: /Overview/ })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('on the map and the Arc grid')).toHaveCount(0)

  await page.getByTitle('Search (Ctrl+K)').click()
  await expect(page.getByPlaceholder('Search this book, as far as you have read…')).toBeVisible()
  await expect(page.getByPlaceholder('Search your world and the prose you wrote…')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // The writer's half: the same two say the author's version.
  await page.goto(`/#${await worldPath(page)}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.getByTitle('Search (Ctrl+K)').click()
  await expect(page.getByPlaceholder('Search your world and the prose you wrote…')).toBeVisible()
})

test('relationship counts do not betray the size of the cast', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)

  // Every relationship on show must join two characters the reader has met —
  // otherwise "61 connections" between three people gives the game away.
  const unmet = await unmetNames(page)
  const stray = await page.evaluate(`(() => new Promise((resolve) => {
    const req = indexedDB.open('KathalaDB')
    req.onsuccess = () => {
      const db = req.result
      const read = (s) => new Promise((r) => {
        const q = db.transaction(s, 'readonly').objectStore(s).getAll(); q.onsuccess = () => r(q.result)
      })
      Promise.all([read('relationships'), read('characters')]).then(([rels, chars]) => {
        const nameById = new Map(chars.map((c) => [c.id, c.name]))
        resolve(rels.map((r) => [nameById.get(r.characterAId), nameById.get(r.characterBId)]))
      })
    }
  }))()`) as [string, string][]

  const unmetSet = new Set(unmet.characters)
  const hidden = stray.filter(([a, b]) => unmetSet.has(a) || unmetSet.has(b))
  expect(hidden.length, 'the fixture should hold relationships involving unmet characters').toBeGreaterThan(0)

  await page.goto(`/#${await worldPath(page)}/relationships`)
  await settle(page)
  const shown = await page.getByRole('main').innerText()
  const leaked = hidden.filter(([a, b]) => shown.includes(a) && shown.includes(b))
  expect(leaked, `relationships shown between unmet characters: ${JSON.stringify(leaked)}`).toEqual([])
})

test('a character page has nothing to edit and no future', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)
  await page.getByRole('link', { name: /characters/i }).first().click()
  await settleNav(page)

  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(0)
  // Roster cards are links now (X-7): reachable by Tab, openable with Enter.
  await page.getByRole('main').getByRole('link').first().click()
  await expect(page).toHaveURL(/#\/worlds\/[^/]+\/characters\/./, { timeout: 15_000 })

  // Delete lives behind a menu now, so the menu itself has to be gone — the
  // old assertion would pass on a page that still offered the trigger.
  await expect(page.getByRole('button', { name: /^More actions for/ })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Delete character' })).toHaveCount(0)
  // The portrait's controls are behind a menu of their own now (CH-5), so the
  // trigger is what has to be gone. The old assertion named a control that no
  // longer exists under that role anywhere, which would have passed on a page
  // still offering the whole menu.
  await expect(page.getByRole('button', { name: /^Portrait for/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0)

  // Current State is a form for a writer; a reader gets the same facts as text.
  await page.getByRole('tab', { name: 'Current State' }).click()
  await settle(page)
  await expect(page.getByRole('button', { name: 'Save State' })).toHaveCount(0)
  await expect(page.getByRole('main').locator('textarea')).toHaveCount(0)

  // History is a character's whole future — every chapter it lists must be one
  // the reader has already reached.
  await page.getByRole('tab', { name: 'History' }).click()
  await settle(page)
  const history = await page.getByRole('main').innerText()
  const chapters = [...history.matchAll(/\bCh\.\s*(\d+)/g)].map((m) => Number(m[1]))
  expect(Math.max(0, ...chapters), `history listed ${history}`).toBeLessThanOrEqual(1)
})

test('a lore page reads as an article rather than a document', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.goto(`/#${await worldPath(page)}/lore`)
  await settleNav(page)
  await expect(page.getByRole('button', { name: 'New Page' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New category' })).toHaveCount(0)

  /*
    A page the reader is certain to be able to open: the first one their own
    lore list shows, so the reading gate decides rather than this test. This used
    to click the first button in the screen and assert only if there was one — so
    a category button, or no button at all, passed without a page being opened.
  */
  /*
    At the opening the reader has met no lore at all — the list is "No lore pages
    yet" — so the reader is put at the book's last scene, where it has all been
    reached, the way a reader who has finished the book would come to it.
  */
  const last = await page.evaluate(async () => {
    const db = (window as unknown as { __pwdb: {
      chapters: { toArray: () => Promise<Array<{ id: string; number: number }>> }
      events: { toArray: () => Promise<Array<{ id: string; chapterId: string; sortOrder: number }>> }
    } }).__pwdb
    const number = new Map((await db.chapters.toArray()).map((c) => [c.id, c.number]))
    const events = (await db.events.toArray())
      .sort((a, b) => (number.get(a.chapterId) ?? 0) - (number.get(b.chapterId) ?? 0) || a.sortOrder - b.sortOrder)
    return events[events.length - 1].id
  })
  await parkCursor(page, last)
  await settleNav(page)
  const pages = await page.evaluate(async () => {
    const db = (window as unknown as { __pwdb: { lorePages: { toArray: () => Promise<Array<{ id: string; title: string }>> } } }).__pwdb
    return (await db.lorePages.toArray()).map((p) => ({ id: p.id, title: p.title }))
  })
  let lore: { id: string; title: string } | null = null
  await expect.poll(async () => {
    for (const p of pages) {
      if (await page.getByRole('main').getByText(p.title, { exact: true }).count()) { lore = p; return p.title }
    }
    return null
  }, { timeout: 20_000, message: 'the reader is shown a lore page to open' }).not.toBeNull()
  const article = async () => {
    await page.goto(`/#${await worldPath(page)}/lore/${lore!.id}`)
    await settleNav(page)
    await expect(page.getByRole('main').getByText(lore!.title, { exact: true }).first()).toBeVisible({ timeout: 20_000 })
  }
  await article()
  await expect(page.locator('main textarea')).toHaveCount(0)
  await expect(page.getByPlaceholder('Add tag…')).toHaveCount(0)

  // The same page for its writer is a document: the absences above are reading mode's doing.
  await page.evaluate(async (path) => {
    const db = (window as unknown as { __pwdb: { worlds: { update: (id: string, c: object) => Promise<unknown> } } }).__pwdb
    await db.worlds.update(path.split('/')[2], { readingMode: false })
  }, await worldPath(page))
  await page.goto(`/#${await worldPath(page)}/lore/${lore!.id}`)
  await settleNav(page)
  // The writer's title is a field holding the same words the reader read as text.
  await expect(page.getByRole('main').getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(lore!.title, { timeout: 20_000 })
  await expect(page.getByPlaceholder('Add tag…')).toBeVisible()
})

test('undo and redo shortcuts are inert while reading', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.goto(`/#${await worldPath(page)}/characters`)
  await settleNav(page)

  // Nothing must reach the store. Watching the journal is the direct check:
  // an undo of its own writes an operation, so a changed count means it ran.
  const ops = async () => page.evaluate(`(() => new Promise((resolve) => {
    const req = indexedDB.open('KathalaDB')
    req.onsuccess = () => {
      const q = req.result.transaction('operations', 'readonly').objectStore('operations').count()
      q.onsuccess = () => resolve(q.result)
    }
  }))()`)

  const before = await ops()
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+y')
  await page.waitForTimeout(1000)
  expect(await ops()).toBe(before)
})

test('the map list keeps back places the reader has not been', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)

  // A sub-map is reached through the marker that links to it, so it is exactly
  // as much of a spoiler as that marker. Work out which maps are behind a
  // marker the reader has not met, and hold the sidebar to it.
  const unmet = await unmetNames(page)
  const behindUnmetMarkers = await page.evaluate(`(() => new Promise((resolve) => {
    const req = indexedDB.open('KathalaDB')
    req.onsuccess = () => {
      const db = req.result
      const read = (s) => new Promise((r) => {
        const q = db.transaction(s, 'readonly').objectStore(s).getAll(); q.onsuccess = () => r(q.result)
      })
      Promise.all([read('mapLayers'), read('locationMarkers')]).then(([layers, markers]) => {
        const linkers = new Map()
        for (const m of markers) {
          if (!m.linkedMapLayerId) continue
          if (!linkers.has(m.linkedMapLayerId)) linkers.set(m.linkedMapLayerId, [])
          linkers.get(m.linkedMapLayerId).push(m.name)
        }
        resolve(layers
          .filter((l) => linkers.has(l.id))
          .map((l) => ({ layer: l.name, via: linkers.get(l.id) })))
      })
    }
  }))()`) as { layer: string; via: string[] }[]

  const unmetMarkers = new Set(unmet.locations)
  const shouldHide = behindUnmetMarkers.filter((l) => l.via.every((n) => unmetMarkers.has(n)))
  expect(shouldHide.length, 'the fixture should put at least one map behind an unmet place').toBeGreaterThan(0)

  await page.goto(`/#${await worldPath(page)}/maps`)
  await settle(page)

  // Read the layer tree itself rather than the page text: a chapter titled
  // after a place would otherwise look like a leak, and chapter titles stay
  // visible on purpose.
  const layerNames = () => page.evaluate(
    `(() => [...document.querySelectorAll('[data-map-layer]')].map((n) => (n.textContent ?? '').trim()))()`,
  ) as Promise<string[]>

  // Polled, not read once after a sleep. The tree is filled by a live query, so
  // a single reading is a race — and the half that loses it is this one, the
  // presence guard that stops the absence check below passing on an empty
  // sidebar. It went red once in a full run and green on the retry, which in
  // this repo means a real race rather than a flake.
  await expect.poll(async () => (await layerNames()).length,
    { timeout: 30_000, message: 'the sidebar should be listing some maps' }).toBeGreaterThan(0)
  const inTree = await layerNames()

  const listed = shouldHide.filter((l) => inTree.includes(l.layer)).map((l) => l.layer)
  expect(listed, `maps listed for places not yet reached: ${listed.join(', ')}`).toEqual([])
})

test('map territories wait for the story to reach them', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)

  // No library world records region state yet, so the rule would go untested on
  // the fixture as it stands — and a skipped test protects nothing. Seed both
  // cases instead: one territory whose state is first recorded at the moment
  // the reader is on, and one whose state is not recorded until the last event
  // in the book. The first should be on the map; the second gives away that the
  // story goes somewhere the reader has not been.
  const seeded = await page.evaluate(`(() => new Promise((resolve) => {
    const req = indexedDB.open('KathalaDB')
    req.onsuccess = () => {
      const db = req.result
      const read = (s) => new Promise((r) => {
        const q = db.transaction(s, 'readonly').objectStore(s).getAll(); q.onsuccess = () => r(q.result)
      })
      Promise.all([read('events'), read('chapters'), read('mapLayers'), read('worlds')])
        .then(([events, chapters, layers, worlds]) => {
          const chapNum = new Map(chapters.map((c) => [c.id, c.number]))
          const key = (e) => (chapNum.get(e.chapterId) ?? 0) + e.sortOrder / 1e6
          const ordered = [...events].sort((a, b) => key(a) - key(b))
          const first = ordered[0]
          const last = ordered[ordered.length - 1]
          const worldId = worlds[0].id
          const now = Date.now()
          const region = (id, layerId, name) => ({
            id, worldId, mapLayerId: layerId, name,
            vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
            fillColor: '#888888', opacity: 0.3,
            linkedMapLayerId: null, factionId: null, createdAt: now, updatedAt: now,
          })
          const snap = (id, regionId, eventId) => ({
            id, worldId, regionId, eventId, status: 'held', updatedAt: now,
          })
          // Which layer the map opens on is the view's business, not this
          // test's, so put a pair on every one of them.
          const tx = db.transaction(['mapRegions', 'mapRegionSnapshots'], 'readwrite')
          layers.forEach((l, i) => {
            tx.objectStore('mapRegions').put(region('rgn-early-' + i, l.id, 'Marchlands of Testing'))
            tx.objectStore('mapRegions').put(region('rgn-late-' + i, l.id, 'Sundered Vale of Testing'))
            tx.objectStore('mapRegionSnapshots').put(snap('rs-early-' + i, 'rgn-early-' + i, first.id))
            tx.objectStore('mapRegionSnapshots').put(snap('rs-late-' + i, 'rgn-late-' + i, last.id))
          })
          tx.oncomplete = () => resolve({ layers: layers.length, lastEvent: last.id })
        })
    }
  }))()`) as { layers: number; lastEvent: string }
  expect(seeded.layers, 'the fixture should carry maps to put a territory on').toBeGreaterThan(0)

  // Seeding through raw IndexedDB is invisible to Dexie's live queries, and
  // moving between hash routes does not reload the document — so reload, or the
  // gate answers from the data it read before any of this existed.
  await page.reload()
  await settle(page)

  // The reload drops the persisted cursor, and a null cursor means "all
  // chapters", where everything is revealed on purpose. Step back onto the
  // opening moment or this asserts against a gate that is deliberately open.
  await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)
  await page.goto(`/#${await worldPath(page)}/maps`)

  // Both directions: the rule has to hide the later one *and* keep the earlier
  // one, or it is not gating, it is just hiding regions.
  //
  // The presence half is an auto-waiting assertion rather than a snapshot of
  // body text taken after a fixed pause. That pause used to decide the result
  // under load — the snapshot caught the page shell before the map had drawn
  // anything — and waiting for the region that *must* appear also guarantees
  // the page has rendered before the absence half reads it.
  await expect(page.getByText('Marchlands of Testing').first(),
    'a territory recorded at the cursor should still be on the map').toBeVisible({ timeout: 30_000 })

  const shown = await page.evaluate(`(() => document.body.innerText)()`) as string
  expect(shown, 'a territory not recorded until the end of the book should not').not.toContain('Sundered Vale of Testing')
})

test('the map can be read and exported but not redrawn', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  await page.goto(`/#${await worldPath(page)}/maps`)
  await settle(page)

  await expect(page.getByTitle('Add a location marker')).toHaveCount(0)
  await expect(page.getByTitle('Place a text label on the map')).toHaveCount(0)

  // The overflow menu keeps the one command that only reads the map.
  await page.getByRole('button', { name: 'Map tools' }).click()
  await expect(page.getByRole('menuitem', { name: 'Export as PNG' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'AI Locations' })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Replace image' })).toHaveCount(0)
})


test('a book opens where it was left, not at the whole plot', async ({ page }) => {
  // The bug this replaces: leaving a world cleared the cursor, and a null
  // cursor means "all chapters". A reader part-way through a book who closed it
  // and came back was handed the entire plot, silently, by the one feature
  // whose job is to prevent exactly that.
  await downloadFirstLibraryWorld(page)
  const book = await worldPath(page)

  // A freshly downloaded book starts at its opening moment rather than revealed.
  await expect.poll(() => cursorTitle(page), { timeout: 15_000 }).toMatch(/^Ch\.1 /)

  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)
  const place = await cursorTitle(page)
  expect(place).toMatch(/^Ch\./)

  await page.getByRole('link', { name: /characters/i }).first().click()
  await settleNav(page)
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(0)
  const met = await shownCount(page)

  // Leave to the shelf and come back, the way a reader does between sittings.
  await page.goto('/#/')
  await settle(page)
  await page.goto(`/#${book}/characters`)
  await settleNav(page)
  // Settle before asserting: the position is restored synchronously, but the
  // first-open rule runs after two Dexie reads, and an assertion that fires
  // before it would pass whatever it did.
  await page.waitForTimeout(2500)

  expect(await cursorTitle(page)).toBe(place)
  expect(await shownCount(page)).toBe(met)
})

test('coming back honours a deliberate "show everything"', async ({ page }) => {
  // The other half: once a reader has asked for the whole book, returning must
  // not quietly re-hide it or drag them back to chapter one.
  await downloadFirstLibraryWorld(page)
  const book = await worldPath(page)

  await revealAll(page)
  await expect.poll(() => cursorTitle(page), { timeout: 15_000 }).toMatch(/^Viewing all chapters/)
  await page.getByRole('link', { name: /characters/i }).first().click()
  await settleNav(page)
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBeGreaterThan(10)
  const all = await shownCount(page)

  await page.goto('/#/')
  await settle(page)
  await page.goto(`/#${book}/characters`)
  await settleNav(page)
  await page.waitForTimeout(2500)

  // Still all chapters — not snapped back to the opening moment.
  expect(await cursorTitle(page)).toMatch(/^Viewing all chapters/)
  expect(await shownCount(page)).toBe(all)
})


/**
 * Wait for the shelf itself before reading anything off it.
 *
 * `goto('/#/')` returns before the world list's live query has resolved, so an
 * assertion fired straight after it is racing the render — which is how this
 * test came back flaky. Worse, the *absence* check at the end passed trivially
 * in that window: no shelf, no progress bars, nothing to count. Waiting on the
 * heading makes both halves mean what they say.
 */
async function shelfRendered(page: Page) {
  await expect(page.getByRole('heading', { name: 'Reading' })).toBeVisible({ timeout: 30_000 })
}

test('the shelf shows how far into each book the reader has got', async ({ page }) => {
  await downloadFirstLibraryWorld(page)
  const book = await worldPath(page)

  // Freshly downloaded: chapter 1, and the card says so.
  await page.goto('/#/')
  await settleNav(page)
  await shelfRendered(page)
  await expect(page.getByText(/^Chapter 1 of \d+$/)).toBeVisible()

  // Read on, and the shelf follows.
  await page.goto(`/#${book}`)
  await settleNav(page)
  for (let i = 0; i < 14; i++) await page.getByRole('button', { name: 'Next moment' }).click()
  await settle(page)
  const reached = (await cursorTitle(page)).match(/^Ch\.(\d+)/)![1]
  expect(Number(reached)).toBeGreaterThan(1)

  await page.goto('/#/')
  await settleNav(page)
  await shelfRendered(page)
  await expect(page.getByText(new RegExp(`^Chapter ${reached} of \\d+$`))).toBeVisible()

  // Asking for the whole book is not a place in it, so the bar goes away —
  // paired with the two assertions above so neither half can pass on its own.
  await page.goto(`/#${book}`)
  await settleNav(page)
  await revealAll(page)
  await page.waitForTimeout(800)
  await page.goto('/#/')
  await settleNav(page)
  await shelfRendered(page)
  await expect(page.getByText(/^Chapter \d+ of \d+$/)).toHaveCount(0)
})


test('the map cannot be redrawn by dragging what is on it', async ({ page }) => {
  // The toolbar buttons were already gated, but a map is direct manipulation:
  // dragging a pin writes exactly as surely as a button does, and an edit a
  // reader makes to a downloaded book is thrown away the next time they
  // download it. Driven for real, because "is this draggable" is a Leaflet
  // question rather than a React one.
  test.setTimeout(180_000)
  await downloadFirstLibraryWorld(page)
  const world = await worldPath(page)
  await page.goto(`/#${world}/maps`)
  await settle(page)

  const marker = page.locator('.leaflet-marker-icon').first()
  await expect(marker).toBeVisible()

  // Leaflet marks a draggable marker with this class, and only then binds the
  // handler that writes x/y back to the record.
  await expect(marker).not.toHaveClass(/leaflet-marker-draggable/)

  // Right-click offers add-location, annotation, route and region — all writes.
  await page.locator('.leaflet-container').click({ button: 'right', position: { x: 260, y: 200 } })
  await page.waitForTimeout(500)
  await expect(page.getByRole('button', { name: /add location/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /annotation/i })).toHaveCount(0)

  // Paired with the writing case, so this cannot pass because the map simply
  // failed to load: turn reading mode off and the same marker becomes draggable.
  await page.goto(`/#${world}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.goto(`/#${world}/maps`)
  await settle(page)

  await expect(page.locator('.leaflet-marker-icon').first()).toHaveClass(/leaflet-marker-draggable/)
})


test('the writing screens are closed by URL, not just hidden from the nav', async ({ page }) => {
  // Hiding a link is not closing a door. The writing screens were reachable by
  // typing the address, and the Corkboard (since removed) then let a reader
  // drag scene cards between chapters — a write, on a world that gets replaced
  // the next time they download it.
  test.setTimeout(180_000)
  await downloadFirstLibraryWorld(page)
  const world = await worldPath(page)

  for (const screen of ['structure']) {
    await page.goto(`/#${world}/${screen}`)
    await settle(page)
    // Bounced back to the dashboard rather than served the writing screen.
    expect(new URL(page.url()).hash, screen).toBe(`#${world}`)
  }
  // The book is the reader's too, and is not bounced: the pairing, in reading mode.
  await page.goto(`/#${world}/manuscript`)
  await settle(page)
  expect(new URL(page.url()).hash).toBe(`#${world}/manuscript`)

  // Paired with the writing case, so this cannot pass because the routes are
  // broken for everyone: turn reading mode off and all three open.
  await page.goto(`/#${world}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)

  for (const screen of ['structure']) {
    await page.goto(`/#${world}/${screen}`)
    await settle(page)
    expect(new URL(page.url()).hash, screen).toBe(`#${world}/${screen}`)
  }
})

test('the chapter roll-up gives a reader the size but not the state', async ({ page }) => {
  // TL-4 put three numbers on every chapter row. Two of them — how many scenes,
  // how many words — are the shape of the book, which a contents page carries.
  // The third, how finished the chapter is, belongs to whoever is writing it.
  test.setTimeout(180_000)
  await downloadFirstLibraryWorld(page)
  const world = await worldPath(page)
  const main = page.getByRole('main')
  const rollupStatus = main.getByTitle(/^Every scene is |^Least advanced of /)

  await page.goto(`/#${world}/manuscript`)
  await settleNav(page)
  await expect(main.getByText(/^\d+ scenes?( · [\d,]+ words?)?$/).first())
    .toBeVisible({ timeout: 15_000 })
  await expect(rollupStatus).toHaveCount(0)

  // The presence half, on the same locator: turn reading mode off and the
  // status appears, so the absence above cannot be passing vacuously.
  await page.goto(`/#${world}/settings/book`)
  await settleNav(page)
  await page.getByRole('button', { name: 'Use reading mode', exact: true, pressed: true }).click()
  await settle(page)
  await page.goto(`/#${world}/manuscript?view=cards`)
  await expect(rollupStatus.first()).toBeVisible({ timeout: 15_000 })
})

test('reading volumes open future chapters and preserve the bookmark when revisiting', async ({ page }) => {
  await resetDB(page)
  const worldId = await downloadLibraryBook(page, DEFAULT_BOOK)
  const contents = page.getByRole('navigation', { name: 'Reading volumes', exact: true })
  await expect(page.getByText('Reading mode is on', { exact: true })).toBeVisible()
  await expect(contents).toHaveCount(0)

  const [first, second] = await page.evaluate(async (id) => {
    const db = (window as unknown as { __pwdb: {
      chapters: { where: (field: string) => { equals: (world: string) => {
        sortBy: (field: string) => Promise<Array<{ id: string; number: number }>>
      } } }
      worlds: { update: (world: string, changes: object) => Promise<unknown> }
    } }).__pwdb
    const [opening, continuation] = await db.chapters.where('worldId').equals(id).sortBy('number')
    await db.worlds.update(id, { readingVolumes: [
      { title: 'The Opening', sourceRange: 'Book I', firstChapter: opening.number, lastChapter: opening.number },
      { title: 'The Continuation', sourceRange: 'Book II', firstChapter: continuation.number, lastChapter: continuation.number },
    ] })
    return [opening.id, continuation.id]
  }, worldId)

  await contents.getByRole('button', { name: 'Volume 1 · Book I The Opening', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/manuscript/${first}$`))
  const navigation = page.getByRole('navigation', { name: 'Volume navigation', exact: true })
  await navigation.getByRole('button', { name: 'Start The Continuation', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/manuscript/${second}$`))
  await navigation.getByRole('link', { name: 'Reading volumes', exact: true }).click()
  const current = contents.getByRole('button', { name: 'Volume 2 · Book II The Continuation', exact: true })
  await expect(current).toHaveAttribute('aria-current', 'true')
  await contents.getByRole('button', { name: 'Volume 1 · Book I The Opening', exact: true }).click()
  await navigation.getByRole('link', { name: 'Reading volumes', exact: true }).click()
  await expect(current).toHaveAttribute('aria-current', 'true')
})
