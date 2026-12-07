import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { dismissFirstRunGuide } from './helpers/nav'

async function seedClockworkWorld(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('The Clockwork Schism')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)

  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, {
      add: (v: unknown) => Promise<unknown>
      update: (k: string, v: unknown) => Promise<unknown>
    }>
    const now = Date.now()
    // 12×30 + 5 festival days = 365 days/year, Start year 812 GE
    const months = [
      { name: 'Clockwright', days: 30 },
      { name: 'Cinderturn', days: 30 },
      { name: 'Gearfall', days: 30 },
      { name: 'Fourth', days: 30 },
      { name: 'Fifth', days: 30 },
      { name: 'Sixth', days: 30 },
      { name: 'Seventh', days: 30 },
      { name: 'Eighth', days: 30 },
      { name: 'Ninth', days: 30 },
      { name: 'Tenth', days: 30 },
      { name: 'Eleventh', days: 30 },
      { name: 'Twelfth', days: 30 },
      { name: 'Festival Days', days: 5, intercalary: true },
    ]
    await db.worlds.update(id, {
      calendar: { startYear: 812, yearSuffix: 'GE', months },
    })

    await db.timelines.add({
      id: 'tl-present', worldId: id, name: 'Present Investigation', description: '', color: '#6366f1',
      createdAt: now,
    })
    await db.timelines.add({
      id: 'tl-past', worldId: id, name: 'Ten Years Prior', description: '', color: '#10b981',
      createdAt: now + 1,
    })
    await db.timelineRelationships.add({
      id: 'trel-1', worldId: id, sourceTimelineId: 'tl-present', targetTimelineId: 'tl-past',
      type: 'frame_narrative', label: 'Ten years earlier', description: '',
      anchors: [], syncPoints: [], createdAt: now, updatedAt: now,
    })

    await db.chapters.add({
      id: 'c1', worldId: id, timelineId: 'tl-present', number: 1, title: 'The Stopped Pendulum',
      synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now,
    })
    await db.chapters.add({
      id: 'c2', worldId: id, timelineId: 'tl-present', number: 2, title: 'The Guild Vault',
      synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now,
    })
    await db.chapters.add({
      id: 'c3', worldId: id, timelineId: 'tl-past', number: 3, title: 'Before the Fracture',
      synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now,
    })

    await db.characters.add({
      id: 'elias', worldId: id, name: 'Horologist Elias Wren', aliases: [], description: '',
      portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
    })

    // Present Investigation:
    // - e1 on Day 0 (1 Clockwright, 812 GE), Elias dies
    // - e2 on Day 6 (7 Clockwright, 812 GE)
    // - e3 on Day 3 (4 Clockwright, 812 GE) -> intentionally out of order after e2 to trigger time-backwards
    // - e4 pinned flashback dated 12 Clockwright, 805 GE (day -2544) — stays separate from Ten Years Prior's 802 GE span
    await db.events.add({
      id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl-present', title: 'The Stopped Pendulum',
      description: '', sortOrder: 0, tags: [], locationMarkerId: null, involvedCharacterIds: ['elias'],
      mentionedCharacterIds: [], involvedItemIds: [], threadIds: [], motifIds: [],
      travelDays: null, inWorldTime: 0, tension: 3, structureBeat: null, status: 'draft',
      povCharacterId: null, isFlashback: false, createdAt: now, updatedAt: now,
    })
    await db.events.add({
      id: 'e2', worldId: id, chapterId: 'c2', timelineId: 'tl-present', title: 'Midnight Interrogation',
      description: '', sortOrder: 0, tags: [], locationMarkerId: null, involvedCharacterIds: [],
      mentionedCharacterIds: [], involvedItemIds: [], threadIds: [], motifIds: [],
      travelDays: null, inWorldTime: 6, tension: 4, structureBeat: null, status: 'draft',
      povCharacterId: null, isFlashback: false, createdAt: now, updatedAt: now,
    })
    await db.events.add({
      id: 'e3', worldId: id, chapterId: 'c2', timelineId: 'tl-present', title: 'Docks Confrontation',
      description: '', sortOrder: 1, tags: [], locationMarkerId: null, involvedCharacterIds: [],
      mentionedCharacterIds: [], involvedItemIds: [], threadIds: [], motifIds: [],
      travelDays: null, inWorldTime: 3, tension: 5, structureBeat: null, status: 'draft',
      povCharacterId: null, isFlashback: false, createdAt: now, updatedAt: now,
    })
    await db.events.add({
      id: 'e4', worldId: id, chapterId: 'c2', timelineId: 'tl-present', title: 'Memory of the Foundry',
      description: '', sortOrder: 2, tags: [], locationMarkerId: null, involvedCharacterIds: [],
      mentionedCharacterIds: [], involvedItemIds: [], threadIds: [], motifIds: [],
      travelDays: null, inWorldTime: -2544, tension: 2, structureBeat: null, status: 'draft',
      povCharacterId: null, isFlashback: true, createdAt: now, updatedAt: now,
    })

    // Ten Years Prior (disjoint earlier era, 802 GE):
    // - e5 pinned on 3 Clockwright, 802 GE (day -3648) where Elias is alive
    // - e5b unpinned (+7 travelDays -> derived day -3641 = 10 Clockwright, 802 GE) to exercise unpinned negative-day pill
    // - e6 undated (to verify singular "1 scene has no timing yet — ... before it landed on")
    await db.events.add({
      id: 'e5', worldId: id, chapterId: 'c3', timelineId: 'tl-past', title: 'The Master Blueprint',
      description: '', sortOrder: 0, tags: [], locationMarkerId: null, involvedCharacterIds: ['elias'],
      mentionedCharacterIds: [], involvedItemIds: [], threadIds: [], motifIds: [],
      travelDays: null, inWorldTime: -3648, tension: 2, structureBeat: null, status: 'draft',
      povCharacterId: null, isFlashback: false, createdAt: now, updatedAt: now,
    })
    await db.events.add({
      id: 'e5b', worldId: id, chapterId: 'c3', timelineId: 'tl-past', title: 'Sabotage in the Belltower',
      description: '', sortOrder: 1, tags: [], locationMarkerId: null, involvedCharacterIds: [],
      mentionedCharacterIds: [], involvedItemIds: [], threadIds: [], motifIds: [],
      travelDays: 7, inWorldTime: null, tension: 4, structureBeat: null, status: 'draft',
      povCharacterId: null, isFlashback: false, createdAt: now, updatedAt: now,
    })
    await db.events.add({
      id: 'e6', worldId: id, chapterId: 'c3', timelineId: 'tl-past', title: 'An Undated Fragment',
      description: '', sortOrder: 2, tags: [], locationMarkerId: null, involvedCharacterIds: [],
      mentionedCharacterIds: [], involvedItemIds: [], threadIds: [], motifIds: [],
      travelDays: null, inWorldTime: null, tension: null, structureBeat: null, status: 'draft',
      povCharacterId: null, isFlashback: false, createdAt: now, updatedAt: now,
    })

    // Elias dies in Ch. 1 (Present, 812 GE) and is alive in Ch. 3 (Ten Years Prior, 802 GE)
    await db.characterSnapshots.add({
      id: 'sn1', worldId: id, characterId: 'elias', eventId: 'e1', isAlive: false,
      currentLocationMarkerId: null, currentMapLayerId: null, inventoryItemIds: [],
      inventoryNotes: '', statusNotes: 'Found dead', travelModeId: null, createdAt: now, updatedAt: now,
    })
    await db.characterSnapshots.add({
      id: 'sn5', worldId: id, characterId: 'elias', eventId: 'e5', isAlive: true,
      currentLocationMarkerId: null, currentMapLayerId: null, inventoryItemIds: [],
      inventoryNotes: '', statusNotes: '', travelModeId: null, createdAt: now, updatedAt: now,
    })
  }, worldId)

  return worldId
}

test.describe('Plot, Calendar & Continuity Polish', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Narrative cards show Day 0 and negative-day dates, Chronological keeps era suffixes on one line, Link Timelines closes on Escape, and Continuity formats calendar dates without prequel death false positives', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const worldId = await seedClockworkWorld(page)

    // 1. Dashboard Book/Manuscript card says "1 link" (not "1 links")
    await page.goto(`/#/worlds/${worldId}`, { waitUntil: 'load' })
    await settle(page)
    const manuscriptTile = page.getByRole('button', { name: /Manuscript/ })
    await expect(manuscriptTile).toContainText(/1\s*link\b/, { timeout: 15_000 })
    await expect(manuscriptTile).not.toContainText(/1\s*links\b/)

    // 2. Narrative Cards view shows Day 0 (1 Clockwright, 812 GE) and pinned flashback (12 Clockwright, 805 GE)
    await page.goto(`/#/worlds/${worldId}/manuscript?view=cards`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('tab', { name: 'Present Investigation' }).click()
    await page.getByText('Ch. 1 — The Stopped Pendulum').click()
    await page.getByText('Ch. 2 — The Guild Vault').click()
    await expect(page.getByText('1 Clockwright, 812 GE').first()).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('12 Clockwright, 805 GE').first()).toBeVisible({ timeout: 10_000 })

    // Switch to prequel timeline -> both pinned (3 Clockwright, 802 GE) and unpinned derived (10 Clockwright, 802 GE) show
    await page.getByRole('tab', { name: 'Ten Years Prior' }).click()
    await page.getByText('Ch. 3 — Before the Fracture').click()
    await expect(page.getByText('3 Clockwright, 802 GE').first()).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('10 Clockwright, 802 GE').first()).toBeVisible({ timeout: 10_000 })

    // 3. All timelines Chronological date cell keeps "10 Clockwright, 802 GE" on a single line (no orphan "GE")
    await page.getByRole('tab', { name: 'All timelines' }).click()
    await page.getByRole('button', { name: 'Chronological', exact: true }).click()
    const chronoDate = page.getByText('10 Clockwright, 802 GE').first()
    await expect(chronoDate).toBeVisible({ timeout: 10_000 })
    const dateBox = (await chronoDate.boundingBox())!
    expect(dateBox.height, `Date "${await chronoDate.innerText()}" wrapped onto multiple lines (${dateBox.height}px)`).toBeLessThan(28)

    // 4. Link Timelines drawer has accessible close button and dismisses on Escape
    await page.getByRole('button', { name: 'Link Timelines' }).click()
    const linkDialog = page.getByRole('dialog', { name: 'Timeline Relationships' })
    await expect(linkDialog).toBeVisible({ timeout: 10_000 })
    await expect(linkDialog.getByRole('button', { name: 'Close Timeline Relationships' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(linkDialog).toHaveCount(0)

    // 5. Continuity Checker:
    //    - NO false positive "Alive again after dying" for Elias in 802 GE prequel era
    //    - Out-of-order scene warning formats Calendar dates (not raw "day 3" / "day 6")
    await page.getByRole('button', { name: /Continuity/i }).click()
    const checker = page.getByRole('dialog')
    await expect(checker).toBeVisible({ timeout: 10_000 })
    await expect(checker).toContainText('Docks Confrontation')
    await expect(checker).toContainText('4 Clockwright, 812 GE')
    await expect(checker).toContainText('7 Clockwright, 812 GE')
    await expect(checker).not.toContainText('on day 3')
    await expect(checker).not.toContainText('on day 6')
    await expect(checker).not.toContainText('alive again')
    await page.keyboard.press('Escape')

    // 6. Calendar undated-scene banner uses singular agreement ("before it" for 1 scene)
    await page.goto(`/#/worlds/${worldId}/calendar`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByText(/1 scene has no timing yet — shown dashed, on the day the scene before it landed on/)).toBeVisible({ timeout: 10_000 })
  })
})
