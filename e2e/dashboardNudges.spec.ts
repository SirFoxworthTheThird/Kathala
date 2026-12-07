import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { dismissFirstRunGuide } from './helpers/nav'
import { settle } from './helpers/settle'

/**
 * Contextual DashboardSuggestion nudges at the moment of need:
 *
 * - High-confidence Continuity nudge: flags a deceased character appearing in
 *   a later non-flashback scene's cast (and opens the Continuity Checker in one
 *   click), while ignoring prose mentions (`mentionedCharacterIds`), the death
 *   scene itself, flashbacks, and suppressed findings.
 * - Moment-of-need Story tools nudges: Calendar surfaces when 2+ scenes carry
 *   day counts without a calendar configured, and disappears once Calendar is
 *   enabled; Structure surfaces at 3+ chapters without beats; Arc surfaces once
 *   multi-chapter snapshots exist and disappears after visiting Arc; Knowledge
 *   surfaces at 3+ characters and 4+ scenes with no facts.
 * - Reading Mode suppresses all suggestions.
 */

async function createWorld(page: Page, name = 'Nudge World'): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)
  return worldId
}

async function openDashboard(page: Page, worldId: string) {
  await page.goto(`/#/worlds/${worldId}`, { waitUntil: 'load' })
  await settle(page)
}

const suggestions = (page: Page) => page.getByRole('region', { name: 'Suggested next steps' })

test.describe('Contextual dashboard nudges', () => {
  test.describe.configure({ timeout: 180_000 })

  test('dead character in later cast opens Continuity Checker; mentions alone do not fire; suppressing clears it', async ({ page }) => {
    const worldId = await createWorld(page, 'Westenra World')
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown>; update: (k: string, v: unknown) => Promise<unknown> }>
      const now = Date.now()
      await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
      await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'Ch 1', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      await db.characters.add({ id: 'lucy', worldId: id, name: 'Lucy Westenra', aliases: [], description: '', portraitImageId: null, tags: [], isAlive: false, color: null, createdAt: now, updatedAt: now })
      await db.characters.add({ id: 'mina', worldId: id, name: 'Mina Murray', aliases: [], description: '', portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now })
      await db.events.add({
        id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'The Deathbed', description: '', sortOrder: 1,
        tags: [], locationMarkerId: null, involvedCharacterIds: ['lucy', 'mina'], mentionedCharacterIds: [], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      // Scene 2 ONLY mentions Lucy (e.g. "the late Miss Westenra"): must NOT trigger the dead-in-cast nudge.
      await db.events.add({
        id: 'e2', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'Reading the Will', description: '', sortOrder: 2,
        tags: [], locationMarkerId: null, involvedCharacterIds: ['mina'], mentionedCharacterIds: ['lucy'], involvedItemIds: [],
        threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
        povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
      })
      await db.characterSnapshots.add({
        id: 's1', worldId: id, characterId: 'lucy', eventId: 'e1', sortKey: 1.000001, isAlive: false,
        currentLocationMarkerId: null, currentMapLayerId: null, inventoryItemIds: [], inventoryNotes: '', statusNotes: '', travelModeId: null,
        createdAt: now, updatedAt: now,
      })
    }, worldId)

    await openDashboard(page, worldId)
    // Only mentioned in Scene 2 -> no dead-in-cast nudge!
    await expect(page.getByText(/after dying/)).toHaveCount(0)

    // Now put Lucy into Scene 2's cast -> high-confidence nudge fires immediately.
    await page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { events: { update: (k: string, v: unknown) => Promise<unknown> } }
      await db.events.update('e2', { involvedCharacterIds: ['mina', 'lucy'], mentionedCharacterIds: [] })
    })
    const banner = suggestions(page).getByText('Lucy Westenra is in the cast of “Reading the Will” after dying')
    await expect(banner).toBeVisible({ timeout: 15_000 })

    // Clicking the nudge opens the Continuity Checker directly.
    await suggestions(page).getByRole('button', { name: /Review in Continuity/ }).click()
    const checker = page.getByRole('dialog', { name: 'Continuity Checker' })
    await expect(checker).toBeVisible({ timeout: 15_000 })
    await expect(checker.getByText(/Dead character Lucy Westenra in "Reading the Will"/)).toBeVisible()

    // Suppressing the issue clears the dashboard nudge.
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { continuitySuppressions: { add: (v: unknown) => Promise<unknown> } }
      await db.continuitySuppressions.add({ id: 'sup1', worldId: id, issueId: 'dead-in-event-lucy-e2', note: 'Intentional', createdAt: Date.now() })
    }, worldId)
    await expect(banner).toHaveCount(0, { timeout: 15_000 })
  })

  test('moment-of-need Story tools nudges surface Calendar, Structure, Arc, and Knowledge and clear once acted on', async ({ page }) => {
    const worldId = await createWorld(page, 'Milestone World')
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
      const now = Date.now()
      // Satisfy earlier richness rules (relationships, maps, lore, factions) so Story tools nudges take the 3 slots.
      await db.mapLayers.add({ id: 'm1', worldId: id, parentMapId: null, name: 'Realm', description: '', imageId: 'img', imageWidth: 800, imageHeight: 600, scalePixelsPerUnit: null, scaleUnit: null, createdAt: now, updatedAt: now })
      await db.lorePages.add({ id: 'lp1', worldId: id, categoryId: null, title: 'Laws', body: '', tags: [], visibility: 'always', createdAt: now, updatedAt: now })
      await db.factions.add({ id: 'f1', worldId: id, name: 'Guild', description: '', color: '#6366f1', icon: null, imageId: null, tags: [], createdAt: now, updatedAt: now })
      await db.timelines.add({ id: 'tl', worldId: id, name: 'Main', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
      for (const [cid, name] of [['c1', 'A'], ['c2', 'B'], ['c3', 'C']] as const) {
        await db.characters.add({ id: cid, worldId: id, name, aliases: [], description: '', portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now })
      }
      await db.relationships.add({ id: 'r1', worldId: id, characterAId: 'c1', characterBId: 'c2', label: 'Allies', sentiment: 'positive', strength: 3, description: '', startEventId: null, endEventId: null, createdAt: now, updatedAt: now })
      for (let n = 1; n <= 3; n++) {
        await db.chapters.add({ id: `ch${n}`, worldId: id, timelineId: 'tl', number: n, title: `Chapter ${n}`, synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
      }
      // 4 scenes across 3 chapters, 2 of them carrying day counts -> Calendar, Structure, Arc, Knowledge all qualify.
      const scenes = [
        ['e1', 'ch1', 1, 1],
        ['e2', 'ch1', 2, 2],
        ['e3', 'ch2', 1, null],
        ['e4', 'ch3', 1, null],
      ] as const
      for (const [eid, cid, sortOrder, travelDays] of scenes) {
        await db.events.add({
          id: eid, worldId: id, chapterId: cid, timelineId: 'tl', title: eid, description: '', sortOrder,
          tags: [], locationMarkerId: null, involvedCharacterIds: ['c1', 'c2'], mentionedCharacterIds: [], involvedItemIds: [],
          threadIds: [], motifIds: [], travelDays, inWorldTime: null, structureBeat: null, status: 'draft',
          povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
        })
        await db.characterSnapshots.add({
          id: `snap-${eid}`, worldId: id, characterId: 'c1', eventId: eid, sortKey: sortOrder, isAlive: true,
          currentLocationMarkerId: null, currentMapLayerId: null, inventoryItemIds: [], inventoryNotes: '', statusNotes: '', travelModeId: null,
          createdAt: now, updatedAt: now,
        })
      }
    }, worldId)

    await openDashboard(page, worldId)
    const area = suggestions(page)
    // Dismiss the backup/export nudge via the UI so all 3 slots showcase the Story tools nudges.
    await area.getByRole('button', { name: /^Dismiss: Keep a copy of this world/ }).click()
    await expect(area.getByText('Turn your scene day counts into in-world dates')).toBeVisible({ timeout: 15_000 })
    await expect(area.getByText('Map your chapters onto a story structure')).toBeVisible()
    await expect(area.getByText('See how your cast changes chapter by chapter')).toBeVisible()

    // Click Open Calendar -> enable calendar -> return to Dashboard: Calendar nudge is gone, Knowledge slots in!
    await area.getByRole('button', { name: /Open Calendar/ }).click()
    await expect(page).toHaveURL(new RegExp(`#/worlds/${worldId}/calendar$`))
    await page.getByRole('button', { name: 'Enable calendar' }).click()
    await openDashboard(page, worldId)

    await expect(area.getByText('Turn your scene day counts into in-world dates')).toHaveCount(0)
    await expect(area.getByText('Track who knows which secrets')).toBeVisible()

    // Click Open Arc -> wait for lazy-loaded Arc screen to mount -> return to Dashboard: Arc nudge clears automatically.
    await area.getByRole('button', { name: /Open Arc/ }).click()
    await expect(page).toHaveURL(new RegExp(`#/worlds/${worldId}/arc$`))
    await expect(page.getByRole('heading', { name: 'Character Arc' })).toBeVisible({ timeout: 15_000 })
    await openDashboard(page, worldId)
    await expect(area.getByText('See how your cast changes chapter by chapter')).toHaveCount(0)

    // Reading Mode suppresses all suggestions.
    await page.evaluate(async (id) => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { worlds: { update: (k: string, v: unknown) => Promise<unknown> } }
      await db.worlds.update(id, { readingMode: true })
    }, worldId)
    await expect(suggestions(page)).toHaveCount(0)
  })
})
