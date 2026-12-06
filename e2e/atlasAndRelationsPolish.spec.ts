import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { dismissFirstRunGuide } from './helpers/nav'

async function seedAtlasAndCast(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('Shattered Archipelago')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)

  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, { add: (v: unknown) => Promise<unknown> }>
    const now = Date.now()
    // Create a clean 1000x700 PNG map image in memory
    const canvas = document.createElement('canvas')
    canvas.width = 1000
    canvas.height = 700
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(0, 0, 1000, 700)
    ctx.fillStyle = '#64748b'
    ctx.fillRect(100, 180, 260, 220)
    ctx.fillRect(620, 180, 260, 220)
    const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'))

    await db.blobs.add({ id: 'map-img-1', worldId: id, mimeType: 'image/png', data: blob, createdAt: now })
    await db.mapLayers.add({
      id: 'layer1',
      worldId: id,
      parentMapId: null,
      name: 'Archipelago',
      description: '',
      imageId: 'map-img-1',
      imageWidth: 1000,
      imageHeight: 700,
      scalePixelsPerUnit: 2,
      scaleUnit: 'km',
      levelGroupId: null,
      levelIndex: 0,
      levelLabel: '',
      createdAt: now,
      updatedAt: now,
    })
    await db.timelines.add({ id: 'tl', worldId: id, name: 'Main Timeline', description: '', color: '#6366f1', dayOffset: 0, createdAt: now, updatedAt: now })
    await db.chapters.add({ id: 'c1', worldId: id, timelineId: 'tl', number: 1, title: 'Stormspire', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now })
    await db.events.add({
      id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl', title: 'The Beacon', description: '', sortOrder: 1,
      tags: [], locationMarkerId: 'm1', involvedCharacterIds: ['ch1'], mentionedCharacterIds: [], involvedItemIds: [],
      threadIds: [], motifIds: [], travelDays: null, inWorldTime: null, structureBeat: null, status: 'draft',
      povCharacterId: null, tension: null, isFlashback: false, createdAt: now, updatedAt: now,
    })

    // Location m1 on the far-left island (x=180, y=350), m2 on the right island (x=760, y=350), m3 unoccupied on left (x=160, y=500)
    await db.locationMarkers.add({
      id: 'm1', worldId: id, mapLayerId: 'layer1', linkedMapLayerId: null,
      name: 'Stormspire Citadel', description: 'Seat of the Tidewardens, crowned by the Astronomer Tower.',
      x: 180, y: 350, imageId: null, iconType: 'city', tags: [], factionId: null, createdAt: now, updatedAt: now,
    })
    await db.locationMarkers.add({
      id: 'm2', worldId: id, mapLayerId: 'layer1', linkedMapLayerId: null,
      name: 'Sunspire Lighthouse', description: 'Eastern beacon overlooking the strait.',
      x: 760, y: 350, imageId: null, iconType: 'city', tags: [], factionId: null, createdAt: now, updatedAt: now,
    })
    await db.locationMarkers.add({
      id: 'm3', worldId: id, mapLayerId: 'layer1', linkedMapLayerId: null,
      name: 'Ashfall Forge', description: 'Volcanic foundry along the western basalt cliffs.',
      x: 60, y: 500, imageId: null, iconType: 'city', tags: [], factionId: null, createdAt: now, updatedAt: now,
    })

    // Region polygon covering m1
    await db.mapRegions.add({
      id: 'reg1', worldId: id, mapLayerId: 'layer1', name: 'Tidewarden Admiralty',
      description: 'Northern maritime domain.',
      vertices: [{ x: 80, y: 200 }, { x: 380, y: 200 }, { x: 380, y: 500 }, { x: 80, y: 500 }],
      fillColor: '#60a5fa', opacity: 0.35, createdAt: now, updatedAt: now,
    })

    // Four characters with relationships
    const chars = [
      ['ch1', 'Captain Veyra Solis'],
      ['ch2', 'Admiral Cassian Solis'],
      ['ch3', 'Lyra Ashborn'],
      ['ch4', 'Kaelen Vane'],
    ] as const
    for (const [cid, name] of chars) {
      await db.characters.add({
        id: cid, worldId: id, name, aliases: [], description: '', portraitImageId: null,
        tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
      })
    }

    // Place Captain Veyra Solis directly on Stormspire Citadel (m1) in Scene 1
    await db.characterSnapshots.add({
      id: 'snap1', worldId: id, characterId: 'ch1', eventId: 'e1', isAlive: true,
      currentLocationMarkerId: 'm1', currentMapLayerId: 'layer1',
      inventoryNotes: '', statusNotes: 'On watch', travelModeId: null, sortKey: 1001, createdAt: now, updatedAt: now,
    })

    await db.relationships.add({
      id: 'r1', worldId: id, characterAId: 'ch2', characterBId: 'ch1',
      type: 'family', label: 'parent and child', description: '', startEventId: null, createdAt: now, updatedAt: now,
    })
    await db.relationships.add({
      id: 'r2', worldId: id, characterAId: 'ch1', characterBId: 'ch3',
      type: 'ally', label: 'ally', description: '', startEventId: null, createdAt: now, updatedAt: now,
    })
    await db.relationships.add({
      id: 'r3', worldId: id, characterAId: 'ch1', characterBId: 'ch4',
      type: 'rival', label: 'rival', description: '', startEventId: null, createdAt: now, updatedAt: now,
    })
  }, worldId)

  return worldId
}

test.describe('Atlas route drawing, 1024px toolbar, region tooltips, popup resize, and Relations Tidy up', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Atlas route drawing passes clicks through occupied pins/regions, keeps Save route clickable above inspector & Journey strip, and styles region tooltips darkly', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const worldId = await seedAtlasAndCast(page)

    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20_000 })
    // Activate Scene 1 so Captain Veyra Solis is pinned directly over Stormspire Citadel
    await page.locator('[data-chapter-bar]').getByRole('button', { name: 'The Beacon' }).click()
    await settle(page)

    // 1. Region label tooltip uses dark-theme styling (not default Leaflet white #ffffff) and pointer-events: none
    const regionTip = page.locator('.region-label-tooltip', { hasText: 'Tidewarden Admiralty' })
    await expect(regionTip).toBeVisible({ timeout: 10_000 })
    const tipStyle = await regionTip.evaluate((el) => {
      const cs = getComputedStyle(el)
      return { bg: cs.backgroundColor, pe: cs.pointerEvents }
    })
    expect(tipStyle.bg, 'region tooltip should not be default Leaflet bright white').not.toBe('rgb(255, 255, 255)')
    expect(tipStyle.pe, 'region tooltip should be pointer-events: none').toBe('none')

    // 2. Open Captain Veyra Solis inspector + bottom Journey strip so both are visible when route drawing starts
    await page.locator('[title="Captain Veyra Solis"]').first().click()
    await expect(page.getByRole('button', { name: 'Hide journey' })).toBeVisible({ timeout: 10_000 })

    // Record positions of Stormspire Citadel (occupied by Veyra & inside Tidewarden Admiralty) and Ashfall Forge
    const m1Box = (await page.locator('[title="Stormspire Citadel"]').first().boundingBox())!
    const m3Box = (await page.locator('[title="Ashfall Forge"]').first().boundingBox())!

    // Start drawing a new route from the Routes sidebar section
    await page.getByRole('button', { name: /^Routes/i }).first().click()
    await page.getByRole('button', { name: 'New route' }).click()

    const hudCard = page.getByText(/Drawing route/i).locator('xpath=../..')
    await expect(hudCard).toBeVisible({ timeout: 10_000 })

    // RouteDrawHud must not overlap the right inspector panel
    const inspector = page.getByRole('button', { name: 'Hide journey' }).locator('xpath=ancestor::div[contains(@class,"w-72")]').first()
    const [hudBox, inspBox] = [(await hudCard.boundingBox())!, (await inspector.boundingBox())!]
    expect(hudBox.x + hudBox.width, `RouteDrawHud right (${hudBox.x + hudBox.width}) overlapped right inspector (${inspBox.x})`).toBeLessThanOrEqual(inspBox.x + 1)

    // Click Stormspire Citadel (occupied by Veyra + inside Tidewarden Admiralty) and 12px inside the right end of
    // Ashfall Forge's label pill (well beyond SNAP_PX from the anchor) to verify location markers stay clickable
    // as named stops while character pins and regions pass clicks through.
    const labelClickX = m3Box.x + m3Box.width - 12
    expect(labelClickX - m3Box.x, 'click point should land on the label pill well past SNAP_PX from the anchor').toBeGreaterThan(80)
    await page.mouse.click(m1Box.x + m1Box.width / 2, m1Box.y + m1Box.height / 2)
    await page.mouse.click(labelClickX, m3Box.y + m3Box.height / 2)

    // Both points must register as named stops without opening a Location/Region inspector or Leaflet popup
    await expect(hudCard).toContainText('2 points')
    await expect(hudCard).toContainText('Stormspire Citadel')
    await expect(hudCard).toContainText('Ashfall Forge')
    await expect(hudCard).not.toContainText('Point')
    await expect(page.locator('.leaflet-popup')).toHaveCount(0)

    // Name and click Save route (verifies not intercepted by Leaflet zoom controls or Journey strip)
    await hudCard.getByPlaceholder('Route name…').fill('Tideway Crossing')
    const saveBtn = hudCard.getByRole('button', { name: 'Save route' })
    await expect(saveBtn).toBeEnabled()
    await saveBtn.click()
    await expect(hudCard).toHaveCount(0, { timeout: 10_000 })

    // Confirm route persisted to IndexedDB with named location waypoints
    await expect.poll(async () => page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { mapRoutes: { toArray: () => Promise<Array<{ name: string; waypoints: unknown[] }>> } }
      return (await db.mapRoutes.toArray()).find((r) => r.name === 'Tideway Crossing')?.waypoints ?? null
    }), { timeout: 10_000 }).toEqual(['m1', 'm3'])
  })

  test('Atlas at 1024×700 keeps MapToolbar inside map viewport beside right inspector and recenters open Leaflet popups on resize', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 700 })
    const worldId = await seedAtlasAndCast(page)

    await page.goto(`/#/worlds/${worldId}/maps`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20_000 })

    // Pin the navigation rail open to reproduce the tightest 1024px layout (NavRail + Maps sidebar + Location inspector)
    const pinBtn = page.getByRole('button', { name: 'Pin navigation open' })
    if (await pinBtn.isVisible()) await pinBtn.click()

    // Click Ashfall Forge on the left side of the map -> opens the Leaflet Popup and right Location Inspector
    await page.locator('[title="Ashfall Forge"]').first().click()
    await expect(page.getByRole('button', { name: 'Delete location' })).toBeVisible({ timeout: 10_000 })
    const popup = page.locator('.leaflet-popup')
    await expect(popup).toBeVisible({ timeout: 5_000 })

    // 1. Floating MapToolbar must stay completely inside [data-map-viewport] (no protrusion over right Location Inspector)
    const viewportBox = (await page.locator('[data-map-viewport]').boundingBox())!
    const toolbar = page.locator('[data-map-overlay="top"]').getByRole('button', { name: 'Map tools' }).locator('xpath=../..')
    const toolbarBox = (await toolbar.boundingBox())!
    expect(
      toolbarBox.x + toolbarBox.width,
      `MapToolbar right (${toolbarBox.x + toolbarBox.width}) protruded past map viewport right (${viewportBox.x + viewportBox.width})`,
    ).toBeLessThanOrEqual(viewportBox.x + viewportBox.width + 1)

    // 2. Ashfall Forge (near left edge) popup stays fully inside [data-map-viewport] after right inspector shrinks the map
    const popupHorizontalInset = async (target: ReturnType<typeof page.locator>) => {
      if ((await target.count()) === 0) return -999
      const pBox = await target.boundingBox()
      const vBox = await page.locator('[data-map-viewport]').boundingBox()
      if (!pBox || !vBox) return -999
      return Math.min(pBox.x - vBox.x, (vBox.x + vBox.width) - (pBox.x + pBox.width) + 1)
    }
    await expect.poll(() => popupHorizontalInset(page.locator('.leaflet-popup', { hasText: 'Ashfall Forge' })), { timeout: 5_000 }).toBeGreaterThanOrEqual(0)

    // 3. Close the right inspector (expanding the map), then click Sunspire Lighthouse (near right edge)
    //    so the right inspector shrinks [data-map-viewport] again while the new popup opens on the opposite edge.
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Delete location' })).toHaveCount(0)
    await page.locator('[title="Sunspire Lighthouse"]').first().click()
    await expect(page.getByRole('button', { name: 'Delete location' })).toBeVisible({ timeout: 10_000 })
    const sunspirePopup = page.locator('.leaflet-popup', { hasText: 'Sunspire Lighthouse' })
    await expect(sunspirePopup).toBeVisible({ timeout: 5_000 })
    await expect.poll(() => popupHorizontalInset(sunspirePopup), { timeout: 5_000 }).toBeGreaterThanOrEqual(0)
  })

  test('Relationship Graph Tidy up spaces connected cards cleanly so "parent and child" edge label is not occluded at 1024×700', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 700 })
    const worldId = await seedAtlasAndCast(page)

    await page.goto(`/#/worlds/${worldId}/relationships`, { waitUntil: 'load' })
    await settle(page)
    await expect(page.getByRole('button', { name: 'Tidy up' })).toBeVisible({ timeout: 20_000 })

    await page.getByRole('button', { name: 'Tidy up' }).click()
    await settle(page)

    const label = page.locator('.react-flow__edge-textwrapper, .react-flow__edgelabel-renderer', { hasText: 'parent and child' }).getByText('parent and child', { exact: true }).first()
    await expect(label).toBeVisible({ timeout: 10_000 })

    const labelBox = (await label.boundingBox())!
    const nodes = page.locator('.react-flow__node')
    const count = await nodes.count()
    expect(count).toBe(4)

    for (let i = 0; i < count; i++) {
      const nBox = (await nodes.nth(i).boundingBox())!
      const overlapX = Math.max(0, Math.min(labelBox.x + labelBox.width, nBox.x + nBox.width) - Math.max(labelBox.x, nBox.x))
      const overlapY = Math.max(0, Math.min(labelBox.y + labelBox.height, nBox.y + nBox.height) - Math.max(labelBox.y, nBox.y))
      expect(overlapX * overlapY, `Edge label "parent and child" overlapped node ${i} by ${overlapX}×${overlapY}px`).toBeLessThanOrEqual(4)
    }
  })
})
