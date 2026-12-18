import { test, expect } from '@playwright/test'
import { resetDB } from './helpers/reset'

/**
 * Desktop right-hand Library column on the world selector:
 * - opens automatically on desktop (`>= 1024px`) when the page has no worlds yet;
 * - remembers the user's open/closed choice once they toggle it;
 * - stays closed by default for users who already have worlds until opened;
 * - stacks Escape cleanly beneath dialogs;
 * - shows a calm offline notice when unreachable offline;
 * - falls back to the modal dialog below desktop width.
 */

const MOCK_INDEX = JSON.stringify({
  version: 1,
  entries: [
    {
      id: 'rail-fixture',
      worldId: 'rail-fixture-world',
      title: 'The Salt Ledger',
      author: 'Test Author',
      blurb: 'A short fixture for testing the desktop Library column.',
      data: 'rail-fixture.pwk',
      dataBytes: 512,
      counts: { characters: 1, chapters: 1, events: 1, locations: 0 },
      hasProse: true,
      notice: 'Unofficial test fixture.',
    },
    {
      id: 'rail-structure',
      worldId: 'rail-structure-world',
      title: 'Chronicle Map',
      author: 'Another Author',
      blurb: 'Structure-only reference world.',
      data: 'rail-structure.pwk',
      dataBytes: 256,
      counts: { characters: 1, chapters: 1, events: 1, locations: 1 },
      hasProse: false,
      notice: 'Unofficial structural reference. No text from the book is included.',
    },
  ],
})

test.describe('Desktop Library column', () => {
  test.describe.configure({ timeout: 90_000 })

  test('opens automatically on an empty desktop shelf, remembers close/open across reloads, and stays tidy at 1024px', async ({ page }) => {
    await page.route('**/library/index.json*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_INDEX }),
    )

    await page.setViewportSize({ width: 1024, height: 768 })
    await resetDB(page)

    const rail = page.getByRole('complementary', { name: 'Library' })
    const headerToggle = page.getByRole('button', { name: 'Library', exact: true })

    // Opens immediately on an empty desktop page without clicking anything.
    await expect(rail).toBeVisible()
    await expect(headerToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(rail.getByRole('heading', { name: 'The Salt Ledger' })).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Library' })).toHaveCount(0)

    // No horizontal overflow inside the rail even at the narrowest desktop breakpoint (1024px).
    const overflow = await rail.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)

    // Opening a modal dialog over the page and pressing Escape closes ONLY the modal,
    // keeping the Library column open beside the shelf.
    await page.getByRole('button', { name: 'New World', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Create New World' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Create New World' })).toHaveCount(0)
    await expect(rail).toBeVisible()

    // Closing the rail records the user's choice and survives a reload, even with 0 worlds.
    await rail.getByRole('button', { name: 'Close library' }).click()
    await expect(rail).toHaveCount(0)
    await expect(headerToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(headerToggle).toBeFocused()

    await page.reload({ waitUntil: 'load' })
    await expect(page.getByRole('main').getByRole('heading', { name: 'Know what is true at every moment of your story.' })).toBeVisible()
    await expect(rail).toHaveCount(0)
    await expect(headerToggle).toHaveAttribute('aria-expanded', 'false')

    // Reopening via the header button also persists across reload.
    await headerToggle.click()
    await expect(rail).toBeVisible()
    await expect(headerToggle).toHaveAttribute('aria-expanded', 'true')

    await page.reload({ waitUntil: 'load' })
    await expect(rail).toBeVisible()
    await expect(headerToggle).toHaveAttribute('aria-expanded', 'true')
  })

  test('starts closed once worlds exist if untouched, and remembers opening it alongside worlds', async ({ page }) => {
    await page.route('**/library/index.json*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_INDEX }),
    )

    await resetDB(page)
    const rail = page.getByRole('complementary', { name: 'Library' })
    const headerToggle = page.getByRole('button', { name: 'Library', exact: true })

    // Create a world without ever clicking the Library toggle (preference remains null).
    await page.getByRole('button', { name: 'New World', exact: true }).click()
    await page.getByLabel('Name').fill('My Draft')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)

    // Returning to a populated shelf with no explicit preference keeps the rail tucked away.
    await page.goto('/#/', { waitUntil: 'load' })
    await expect(page.getByRole('main').getByText('My Draft')).toBeVisible()
    await expect(rail).toHaveCount(0)
    await expect(headerToggle).toHaveAttribute('aria-expanded', 'false')

    // Explicitly opening the rail beside the shelf is remembered across reload.
    await headerToggle.click()
    await expect(rail).toBeVisible()
    await expect(rail.getByRole('heading', { name: 'The Salt Ledger' })).toBeVisible()

    await page.reload({ waitUntil: 'load' })
    await expect(page.getByRole('main').getByText('My Draft')).toBeVisible()
    await expect(rail).toBeVisible()
  })

  test('shows a calm offline notice when offline and retries cleanly once back online', async ({ page, context }) => {
    let allowFetch = false
    await page.route('**/library/index.json*', (route) => {
      if (!allowFetch) return route.abort('internetdisconnected')
      return route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_INDEX })
    })

    await resetDB(page)
    const rail = page.getByRole('complementary', { name: 'Library' })
    await expect(rail).toBeVisible()
    // First load failed while online — now close, go genuinely offline, and reopen.
    await rail.getByRole('button', { name: 'Close library' }).click()
    await context.setOffline(true)
    await page.getByRole('button', { name: 'Library', exact: true }).click()
    await expect(rail).toBeVisible()
    await expect(rail.getByText(/You’re offline/)).toBeVisible({ timeout: 15_000 })

    // Going back online and pressing Try again loads the catalogue cleanly.
    allowFetch = true
    await context.setOffline(false)
    await rail.getByRole('button', { name: 'Try again' }).click()
    await expect(rail.getByRole('heading', { name: 'The Salt Ledger' })).toBeVisible({ timeout: 15_000 })
  })

  test('does not dock the column below desktop width, keeping the modal dialog on narrow screens', async ({ page }) => {
    await page.route('**/library/index.json*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_INDEX }),
    )

    await page.setViewportSize({ width: 768, height: 900 })
    await resetDB(page)

    await expect(page.getByRole('main').getByRole('heading', { name: 'Know what is true at every moment of your story.' })).toBeVisible()
    await expect(page.getByRole('complementary', { name: 'Library' })).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: 'Library' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Library', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Library' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('heading', { name: 'The Salt Ledger' })).toBeVisible()
  })

  test('traps focus inside the desktop replace confirmation and restores focus to its opener on dismiss', async ({ page }) => {
    const worldFixture = JSON.stringify({
      version: 24,
      type: 'full',
      exportedAt: 1_700_000_000_000,
      world: {
        id: 'rail-fixture-world',
        name: 'The Salt Ledger',
        description: 'Fixture.',
        coverImageId: null,
        theme: null,
        continuityStaleThreshold: 5,
        readingMode: true,
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
      },
      mapLayers: [], locationMarkers: [], characters: [], items: [],
      characterSnapshots: [], characterMovements: [], itemPlacements: [],
      locationSnapshots: [], itemSnapshots: [], itemCustody: [],
      relationships: [], relationshipSnapshots: [], timelines: [],
      chapters: [], events: [], blobs: [], travelModes: [],
      timelineRelationships: [], crossTimelineArtifacts: [], mapRoutes: [],
      mapRegions: [], mapRegionSnapshots: [], mapAnnotations: [],
      loreCategories: [], lorePages: [], factions: [], factionMemberships: [],
      factionRelationships: [], knowledgeFacts: [], knowledgeReveals: [],
      characterGoals: [], sceneTexts: [], plotThreads: [], motifs: [],
      proseNotes: [], revisionTasks: [], customFieldDefs: [], fieldValues: [],
      researchItems: [], successions: [], continuitySuppressions: [],
      writingLogs: [], writingSprints: [], tombstones: [],
    })

    await page.route('**/library/index.json*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_INDEX }),
    )
    await page.route('**/library/rail-fixture.pwk*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: worldFixture }),
    )

    await resetDB(page)
    const rail = page.getByRole('complementary', { name: 'Library' })
    await expect(rail).toBeVisible()

    // Download the fixture once so Download again appears on return.
    await rail.getByRole('button', { name: /^Download \(/ }).click()
    await expect(page).toHaveURL(/#\/worlds\/rail-fixture-world/)

    await page.goto('/#/', { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Library', exact: true }).click()
    await expect(rail).toBeVisible()

    const opener = rail.getByRole('button', { name: /Download again.*The Salt Ledger/ })
    await expect(opener).toBeVisible()
    await opener.focus()
    await page.keyboard.press('Enter')

    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toBeVisible()
    const focusInsideConfirm = () => confirm.evaluate((el) => el.contains(document.activeElement))
    expect(await focusInsideConfirm()).toBe(true)

    // Both Shift+Tab from Cancel and Tab past Replace stay strictly inside the confirmation.
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Shift+Tab')
      expect(await focusInsideConfirm()).toBe(true)
    }
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab')
      expect(await focusInsideConfirm()).toBe(true)
    }

    // Dismissing with Escape leaves the rail open and puts focus back on Download again.
    await page.keyboard.press('Escape')
    await expect(confirm).toHaveCount(0)
    await expect(rail).toBeVisible()
    await expect(opener).toBeFocused()
  })

  test('Try again retries a failed book download rather than only clearing the error', async ({ page }) => {
    const worldFixture = JSON.stringify({
      version: 24,
      type: 'full',
      exportedAt: 1_700_000_000_000,
      world: {
        id: 'rail-fixture-world',
        name: 'The Salt Ledger',
        description: 'Fixture.',
        coverImageId: null,
        theme: null,
        continuityStaleThreshold: 5,
        readingMode: true,
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
      },
      mapLayers: [], locationMarkers: [], characters: [], items: [],
      characterSnapshots: [], characterMovements: [], itemPlacements: [],
      locationSnapshots: [], itemSnapshots: [], itemCustody: [],
      relationships: [], relationshipSnapshots: [], timelines: [],
      chapters: [], events: [], blobs: [], travelModes: [],
      timelineRelationships: [], crossTimelineArtifacts: [], mapRoutes: [],
      mapRegions: [], mapRegionSnapshots: [], mapAnnotations: [],
      loreCategories: [], lorePages: [], factions: [], factionMemberships: [],
      factionRelationships: [], knowledgeFacts: [], knowledgeReveals: [],
      characterGoals: [], sceneTexts: [], plotThreads: [], motifs: [],
      proseNotes: [], revisionTasks: [], customFieldDefs: [], fieldValues: [],
      researchItems: [], successions: [], continuitySuppressions: [],
      writingLogs: [], writingSprints: [], tombstones: [],
    })

    let downloadAttempts = 0
    await page.route('**/library/index.json*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_INDEX }),
    )
    await page.route('**/library/rail-fixture.pwk*', (route) => {
      downloadAttempts += 1
      if (downloadAttempts === 1) {
        return route.fulfill({ status: 503, contentType: 'text/plain', body: 'Temporary outage' })
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: worldFixture })
    })

    await resetDB(page)
    const rail = page.getByRole('complementary', { name: 'Library' })
    await expect(rail).toBeVisible()

    await rail.getByRole('button', { name: /^Download \(/ }).click()
    await expect(rail.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 15_000 })
    expect(downloadAttempts).toBe(1)

    await rail.getByRole('button', { name: 'Try again' }).click()
    await expect(page).toHaveURL(/#\/worlds\/rail-fixture-world/, { timeout: 20_000 })
    expect(downloadAttempts).toBe(2)
  })
})

