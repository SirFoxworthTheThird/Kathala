import { test, expect } from '@playwright/test'
import { resetDB } from './helpers/reset'

/**
 * Series cover image editing & Library series support (download one book alone
 * or the entire series, plus Reading shelf placement and search across book titles).
 */

const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const PNG_1X1_BUFFER = Buffer.from(PNG_1X1_BASE64, 'base64')

function makeLibrarySeriesFile() {
  const now = 1_700_000_000_000
  const emptyTables = {
    mapLayers: [],
    locationMarkers: [],
    characters: [],
    items: [],
    characterSnapshots: [],
    characterMovements: [],
    itemPlacements: [],
    locationSnapshots: [],
    itemSnapshots: [],
    itemCustody: [],
    relationships: [],
    relationshipSnapshots: [],
    timelines: [],
    chapters: [],
    events: [],
    blobs: [],
    travelModes: [],
    timelineRelationships: [],
    crossTimelineArtifacts: [],
    mapRoutes: [],
    mapRegions: [],
    mapRegionSnapshots: [],
    mapAnnotations: [],
    loreCategories: [],
    lorePages: [],
    factions: [],
    factionMemberships: [],
    factionRelationships: [],
    knowledgeFacts: [],
    knowledgeReveals: [],
    characterGoals: [],
    sceneTexts: [],
    plotThreads: [],
    motifs: [],
    proseNotes: [],
    revisionTasks: [],
    customFieldDefs: [],
    fieldValues: [],
    researchItems: [],
    successions: [],
    continuitySuppressions: [],
    writingLogs: [],
    writingSprints: [],
    tombstones: [],
  }

  return {
    version: 24,
    type: 'series',
    exportedAt: now,
    series: {
      version: 24,
      type: 'full',
      exportedAt: now,
      ...emptyTables,
      world: {
        id: 'lib-salt-series',
        name: 'The Salt Chronicles',
        description: 'Two journeys across the salt flat.',
        coverImageId: 'lib-series-cover-blob',
        theme: null,
        continuityStaleThreshold: 5,
        readingMode: true,
        kind: 'series',
        createdAt: now,
        updatedAt: now,
      },
      characters: [
        {
          id: 'char-anna',
          worldId: 'lib-salt-series',
          name: 'Anna',
          description: 'Guide of the salt flats.',
          aliases: [],
          color: null,
          birthDate: null,
          portraitImageId: null,
          tags: [],
          isAlive: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'char-cara-b2',
          worldId: 'lib-salt-series',
          name: 'Cara',
          description: 'Appears only in the second book.',
          aliases: [],
          color: null,
          birthDate: null,
          portraitImageId: null,
          tags: [],
          isAlive: true,
          onlyInBook: 'lib-salt-book-2',
          createdAt: now,
          updatedAt: now,
        },
      ],
    },
    books: [
      {
        version: 24,
        type: 'full',
        exportedAt: now,
        ...emptyTables,
        world: {
          id: 'lib-salt-book-1',
          name: 'Salt One',
          description: 'The first crossing.',
          coverImageId: null,
          theme: null,
          continuityStaleThreshold: 5,
          readingMode: true,
          seriesId: 'lib-salt-series',
          seriesIndex: 1,
          createdAt: now,
          updatedAt: now,
        },
        timelines: [{ id: 'tl-1', worldId: 'lib-salt-book-1', name: 'Main', description: '', color: '#60a5fa', createdAt: now, updatedAt: now }],
        chapters: [{ id: 'ch-1', worldId: 'lib-salt-book-1', timelineId: 'tl-1', number: 1, title: 'Departure', synopsis: '', createdAt: now, updatedAt: now }],
        events: [{
          id: 'ev-1',
          worldId: 'lib-salt-book-1',
          chapterId: 'ch-1',
          timelineId: 'tl-1',
          title: 'Leaving the well',
          description: 'Anna packs salt.',
          locationMarkerId: null,
          involvedCharacterIds: ['char-anna'],
          involvedItemIds: [],
          tags: [],
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
        }],
        sceneTexts: [{ id: 'st-1', worldId: 'lib-salt-book-1', eventId: 'ev-1', content: 'Anna stepped onto the white crust.', wordCount: 6, updatedAt: now }],
      },
      {
        version: 24,
        type: 'full',
        exportedAt: now,
        ...emptyTables,
        world: {
          id: 'lib-salt-book-2',
          name: 'Salt Two',
          description: 'The return crossing.',
          coverImageId: null,
          theme: null,
          continuityStaleThreshold: 5,
          readingMode: true,
          seriesId: 'lib-salt-series',
          seriesIndex: 2,
          createdAt: now,
          updatedAt: now,
        },
        timelines: [{ id: 'tl-2', worldId: 'lib-salt-book-2', name: 'Main', description: '', color: '#60a5fa', createdAt: now, updatedAt: now }],
        chapters: [{ id: 'ch-2', worldId: 'lib-salt-book-2', timelineId: 'tl-2', number: 1, title: 'Return', synopsis: '', createdAt: now, updatedAt: now }],
        events: [{
          id: 'ev-2',
          worldId: 'lib-salt-book-2',
          chapterId: 'ch-2',
          timelineId: 'tl-2',
          title: 'Meeting Cara',
          description: 'Cara waits at the cairn.',
          locationMarkerId: null,
          involvedCharacterIds: ['char-anna', 'char-cara-b2'],
          involvedItemIds: [],
          tags: [],
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
        }],
        sceneTexts: [{ id: 'st-2', worldId: 'lib-salt-book-2', eventId: 'ev-2', content: 'Cara raised the lantern.', wordCount: 4, updatedAt: now }],
      },
    ],
    blobs: [
      {
        id: 'lib-series-cover-blob',
        worldId: 'lib-salt-series',
        mimeType: 'image/png',
        dataBase64: PNG_1X1_BASE64,
        createdAt: now,
      },
    ],
  }
}

test.describe('Series cover images and Library series downloads', () => {
  test.describe.configure({ timeout: 120_000 })

  test('allows editing a series name, description, and cover image with reload persistence', async ({ page }) => {
    await resetDB(page)
    const main = page.getByRole('main')

    await page.getByRole('button', { name: 'New World' }).click()
    await page.getByLabel('Name').fill('Salt One')
    await page.getByRole('button', { name: 'Create World' }).last().click()
    await expect(page).toHaveURL(/#\/worlds\//)
    await page.goto('/#/', { waitUntil: 'load' })

    await main.getByRole('button', { name: 'More actions for Salt One' }).click()
    await main.getByRole('menuitem', { name: /Make a series/ }).click()
    const makeDialog = page.getByRole('dialog', { name: 'Make a series' })
    await makeDialog.getByLabel('Series name').fill('The Salt Books')
    await makeDialog.getByRole('button', { name: 'Make the series' }).click()
    await expect(makeDialog).toHaveCount(0)

    const card = main.getByRole('region', { name: 'Series: The Salt Books' })
    await expect(card).toBeVisible()
    await card.hover()
    await card.getByRole('button', { name: 'Edit the series The Salt Books' }).click()

    // Uploading a cover and pressing Cancel must leave zero orphan blobs in IndexedDB.
    const cancelDialog = page.getByRole('dialog', { name: 'Edit series' })
    await expect(cancelDialog).toBeVisible()
    await cancelDialog.getByLabel('Upload series cover image').setInputFiles({
      name: 'cancelled-cover.png',
      mimeType: 'image/png',
      buffer: PNG_1X1_BUFFER,
    })
    await expect(cancelDialog.getByRole('button', { name: 'Remove cover' })).toBeVisible()
    await cancelDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(cancelDialog).toHaveCount(0)
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const db = (window as { __pwdb?: { blobs: { count: () => Promise<number> } } }).__pwdb
          return db ? db.blobs.count() : -1
        }),
      )
      .toBe(0)

    await card.hover()
    await card.getByRole('button', { name: 'Edit the series The Salt Books' }).click()
    const editDialog = page.getByRole('dialog', { name: 'Edit series' })
    await expect(editDialog).toBeVisible()
    await editDialog.getByLabel('Series name').fill('The Salt Saga')
    await editDialog.getByLabel('Description').fill('Two journeys across the white flat.')
    await editDialog.getByLabel('Upload series cover image').setInputFiles({
      name: 'series-cover.png',
      mimeType: 'image/png',
      buffer: PNG_1X1_BUFFER,
    })
    await expect(editDialog.getByRole('button', { name: 'Remove cover' })).toBeVisible()
    await editDialog.getByRole('button', { name: 'Save' }).click()
    await expect(editDialog).toHaveCount(0)

    const updatedCard = main.getByRole('region', { name: 'Series: The Salt Saga' })
    await expect(updatedCard).toBeVisible()
    await expect(updatedCard.getByText('Two journeys across the white flat.')).toBeVisible()
    const coverImg = updatedCard.locator('img').first()
    await expect(coverImg).toBeVisible()
    await expect.poll(() => coverImg.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)

    // Reload and verify the edited name, description, and cover image persist from IndexedDB.
    await page.reload({ waitUntil: 'load' })
    const persisted = page.getByRole('main').getByRole('region', { name: 'Series: The Salt Saga' })
    await expect(persisted).toBeVisible()
    await expect(persisted.getByText('Two journeys across the white flat.')).toBeVisible()
    await expect.poll(() => persisted.locator('img').first().evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  })

  test('lets Library users search by book title, download one book alone, then upgrade to the full series on the Reading shelf', async ({ page }) => {
    const seriesPayload = JSON.stringify(makeLibrarySeriesFile())
    const indexPayload = JSON.stringify({
      version: 1,
      entries: [
        {
          id: 'salt-chronicles',
          worldId: 'lib-salt-series',
          kind: 'series',
          title: 'The Salt Chronicles',
          author: 'Test Author',
          blurb: 'Two journeys across the salt flat.',
          data: 'salt-chronicles.pwk',
          dataBytes: Buffer.byteLength(seriesPayload),
          counts: { characters: 2, chapters: 2, events: 2, locations: 0 },
          hasProse: true,
          notice: 'Unofficial test fixture.',
          books: [
            { worldId: 'lib-salt-book-1', title: 'Salt One', counts: { chapters: 1, events: 1 }, hasProse: true },
            { worldId: 'lib-salt-book-2', title: 'Salt Two', counts: { chapters: 1, events: 1 }, hasProse: true },
          ],
        },
      ],
    })

    await page.route('**/library/index.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: indexPayload }),
    )
    await page.route('**/library/salt-chronicles.pwk', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: seriesPayload }),
    )

    await resetDB(page)
    await page.getByRole('button', { name: 'Library' }).click()
    const lib = page.getByRole('dialog', { name: 'Library' })
    await expect(lib).toBeVisible()

    // Searching by Book 2's title finds the series entry.
    await lib.getByLabel('Search the library by title or author').fill('Salt Two')
    await expect(lib.getByRole('heading', { name: 'The Salt Chronicles' })).toBeVisible()
    await lib.getByLabel('Search the library by title or author').fill('')

    // 1. Download Book 1 alone.
    await lib.getByRole('button', { name: 'Download Salt One alone' }).click()
    await expect(page).toHaveURL(/#\/worlds\/lib-salt-book-1/)

    // Verify Book-2-only character Cara is NOT in standalone Book 1, while Anna is.
    await page.goto('/#/worlds/lib-salt-book-1/characters', { waitUntil: 'load' })
    await expect(page.getByRole('main').getByText('Anna')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('main').getByText('Cara')).toHaveCount(0)

    // Back on the shelf: Salt One stands as a standalone book on the Reading shelf, not a series.
    await page.goto('/#/', { waitUntil: 'load' })
    const main = page.getByRole('main')
    await expect(main.getByRole('heading', { name: 'Reading' })).toBeVisible()
    await expect(main.getByRole('region', { name: /^Series:/ })).toHaveCount(0)
    await expect(main.getByRole('heading', { name: 'Salt One' })).toBeVisible()

    // 2. Re-open Library and upgrade to the full series.
    await page.getByRole('button', { name: 'Library' }).click()
    await expect(lib).toBeVisible()
    await expect(lib.getByRole('button', { name: 'Open Salt One' })).toBeVisible()
    await lib.getByRole('button', { name: /Download series.*The Salt Chronicles/ }).click()

    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toBeVisible()
    await expect(confirm).toContainText('Salt One')
    await confirm.getByRole('button', { name: 'Replace' }).click()
    await expect(page).toHaveURL(/#\/worlds\/lib-salt-book-1/)

    // Back on the shelf: The Salt Chronicles is now a SeriesCard on the Reading shelf with both books,
    // per-book reading progress, its cover image, and no writer-only controls.
    await page.goto('/#/', { waitUntil: 'load' })
    const readingSection = main.locator('section', { has: page.getByRole('heading', { name: 'Reading' }) })
    const seriesCard = readingSection.getByRole('region', { name: 'Series: The Salt Chronicles' })
    await expect(seriesCard).toBeVisible()
    await expect(seriesCard.getByRole('button', { name: /1\.\s*Salt One/ })).toBeVisible()
    await expect(seriesCard.getByRole('button', { name: /2\.\s*Salt Two/ })).toBeVisible()
    await expect(seriesCard.getByText('Ch. 1/1').first()).toBeVisible()
    await expect(seriesCard.getByRole('button', { name: 'Add a book' })).toHaveCount(0)
    await expect(seriesCard.getByRole('button', { name: 'Dissolve series' })).toHaveCount(0)
    await expect(seriesCard.getByRole('button', { name: 'Export series' })).toHaveCount(0)
    await expect.poll(() => seriesCard.locator('img').first().evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  })
})
