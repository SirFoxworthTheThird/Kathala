import { test, expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'
import { dismissFirstRunGuide } from './helpers/nav'

async function seedHouseOfGlass(page: Page): Promise<string> {
  await resetDB(page)
  await page.getByRole('button', { name: 'New World' }).click()
  await page.getByLabel('Name').fill('House of Glass')
  await page.getByRole('button', { name: 'Create World' }).last().click()
  await expect(page).toHaveURL(/#\/worlds\//)
  const worldId = page.url().split('/worlds/')[1].split('/')[0]
  await dismissFirstRunGuide(page)

  await page.evaluate(async (id) => {
    const db = (window as { __pwdb?: never }).__pwdb as unknown as Record<string, {
      add: (v: unknown) => Promise<unknown>
    }>
    const now = Date.now()

    await db.timelines.add({
      id: 'tl-1', worldId: id, name: 'Main', description: '', color: '#6366f1', createdAt: now,
    })
    await db.chapters.add({
      id: 'c1', worldId: id, timelineId: 'tl-1', number: 1, title: 'The Glass Throne',
      synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now,
    })

    for (const [cid, name] of [
      ['aurelius', 'Aurelius Vane'],
      ['seraphina', 'Seraphina Cinder'],
      ['isolde', 'Isolde Vane'],
      ['vespera', 'Vespera Moon'],
      ['caelum', 'Caelum Vane'],
    ] as const) {
      await db.characters.add({
        id: cid, worldId: id, name, aliases: [], description: '',
        portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: now, updatedAt: now,
      })
    }

    await db.events.add({
      id: 'e1', worldId: id, chapterId: 'c1', timelineId: 'tl-1', title: 'The Coronation of Glass',
      description: '', sortOrder: 0, tags: [], locationMarkerId: null,
      involvedCharacterIds: ['aurelius', 'caelum'], mentionedCharacterIds: [],
      involvedItemIds: [], threadIds: [], motifIds: [],
      travelDays: null, inWorldTime: 0, tension: 4, structureBeat: null, status: 'draft',
      povCharacterId: 'caelum', isFlashback: false, createdAt: now, updatedAt: now,
    })

    // Aurelius dies in e1 while Caelum witnesses; Caelum is alive.
    await db.characterSnapshots.add({
      id: 'sn1', worldId: id, characterId: 'aurelius', eventId: 'e1',
      isAlive: false, currentLocationMarkerId: null, statusNotes: 'Falls at the throne',
      customFields: {}, createdAt: now, updatedAt: now,
    })
    await db.characterSnapshots.add({
      id: 'sn2', worldId: id, characterId: 'caelum', eventId: 'e1',
      isAlive: true, currentLocationMarkerId: null, statusNotes: 'Takes the Prism',
      customFields: {}, createdAt: now + 1, updatedAt: now + 1,
    })

    // Three marriages for Aurelius (Seraphina, Isolde, Vespera) + Caelum as child of Aurelius & Isolde.
    // Isolde (co-parent of Caelum) sits left of Aurelius, Seraphina sits immediately right, and Vespera's
    // marriage line arches over Seraphina rather than cutting behind her card.
    await db.relationships.add({
      id: 'rel-m1', worldId: id, characterAId: 'aurelius', characterBId: 'seraphina',
      type: 'married', label: 'Married', description: '', startEventId: null,
      kinship: { kind: 'partner', partner: 'married' }, createdAt: now, updatedAt: now,
    })
    await db.relationships.add({
      id: 'rel-m2', worldId: id, characterAId: 'aurelius', characterBId: 'isolde',
      type: 'married', label: 'Married', description: '', startEventId: null,
      kinship: { kind: 'partner', partner: 'married' }, createdAt: now + 1, updatedAt: now + 1,
    })
    await db.relationships.add({
      id: 'rel-m3', worldId: id, characterAId: 'aurelius', characterBId: 'vespera',
      type: 'married', label: 'Married', description: '', startEventId: null,
      kinship: { kind: 'partner', partner: 'married' }, createdAt: now + 2, updatedAt: now + 2,
    })
    await db.relationships.add({
      id: 'rel-p1', worldId: id, characterAId: 'aurelius', characterBId: 'caelum',
      type: 'parent', label: 'Parent', description: '', startEventId: null,
      kinship: { kind: 'parent', parentId: 'aurelius', parent: 'birth', order: 0 }, createdAt: now + 3, updatedAt: now + 3,
    })
    await db.relationships.add({
      id: 'rel-p2', worldId: id, characterAId: 'isolde', characterBId: 'caelum',
      type: 'parent', label: 'Parent', description: '', startEventId: null,
      kinship: { kind: 'parent', parentId: 'isolde', parent: 'birth', order: 0 }, createdAt: now + 4, updatedAt: now + 4,
    })

    await db.factions.add({
      id: 'fac-prism', worldId: id, name: 'The Prism Court', description: 'Ruling house of glass-wrights.',
      color: '#ef4444', tags: [], createdAt: now, updatedAt: now,
    })
    await db.factionMemberships.add({
      id: 'fm-1', worldId: id, factionId: 'fac-prism', characterId: 'caelum',
      role: 'Heir Apparent', startEventId: null, endEventId: null, notes: '',
      createdAt: now, updatedAt: now,
    })

    await db.lorePages.add({
      id: 'lore-1', worldId: id, categoryId: null, title: 'The First Kiln Pact',
      body: 'Original treaty text.', tags: [], linkedEntityIds: [],
      visibleFromEventId: null, createdAt: now, updatedAt: now,
    })
  }, worldId)

  return worldId
}

test.describe('Lore & Lineage Polish', () => {
  test.describe.configure({ timeout: 180_000 })

  test('Family tree multi-spouse layout & responsive succession, living-witness death facts, Lore faction link & blur/unmount flush, Arc overlay & PNG crop, Faction row expand, and tablet WorldCard actions', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const worldId = await seedHouseOfGlass(page)

    // 1. Family Tree: multi-spouse hub sits between Isolde (left, co-parent) and Seraphina (right);
    // third spouse Vespera's marriage line arches above Seraphina rather than cutting behind her card.
    await page.goto(`/#/worlds/${worldId}/family`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: 'Whole family' }).click()
    await expect(page.locator('[data-person="Aurelius Vane"]')).toBeVisible({ timeout: 10_000 })

    const aureliusBox = (await page.locator('[data-person="Aurelius Vane"]').boundingBox())!
    const seraphinaBox = (await page.locator('[data-person="Seraphina Cinder"]').boundingBox())!
    const isoldeBox = (await page.locator('[data-person="Isolde Vane"]').boundingBox())!
    const aureliusMid = aureliusBox.x + aureliusBox.width / 2
    const leftSpouseMid = Math.min(seraphinaBox.x + seraphinaBox.width / 2, isoldeBox.x + isoldeBox.width / 2)
    const rightSpouseMid = Math.max(seraphinaBox.x + seraphinaBox.width / 2, isoldeBox.x + isoldeBox.width / 2)
    expect(aureliusMid).toBeGreaterThan(leftSpouseMid)
    expect(aureliusMid).toBeLessThan(rightSpouseMid)

    // Non-adjacent partner edge (Aurelius ↔ Vespera) arches above the intervening card (Seraphina).
    const archEdgePath = page.locator('.react-flow__edge[aria-label="Aurelius Vane and Vespera Moon, married"] path.react-flow__edge-path')
    await expect(archEdgePath).toBeVisible({ timeout: 10_000 })
    const archBox = (await archEdgePath.boundingBox())!
    expect(archBox.y, '3rd-spouse marriage edge should arch above intervening spouse card').toBeLessThan(seraphinaBox.y)

    // Collapsible Succession sidebar at 1280px
    const treeRegion = page.getByRole('region', { name: 'Family tree' })
    const aside = page.getByRole('complementary', { name: 'Beside the tree' })
    await expect(aside).toBeVisible()
    const widthWithAside = (await treeRegion.boundingBox())!.width
    await page.getByRole('button', { name: 'Succession', exact: true }).click()
    await expect(aside).toHaveCount(0)
    const widthWithoutAside = (await treeRegion.boundingBox())!.width
    expect(widthWithoutAside).toBeGreaterThan(widthWithAside + 200)
    await page.getByRole('button', { name: 'Succession', exact: true }).click()
    await expect(aside).toBeVisible()

    // Responsive 1024×700 and 768×1024: aside stacks below tree and every card fits inside the tree canvas without clipping
    for (const vp of [{ width: 1024, height: 700 }, { width: 768, height: 1024 }]) {
      await page.setViewportSize(vp)
      await settle(page)
      const tBox = (await treeRegion.boundingBox())!
      const aBox = (await aside.boundingBox())!
      expect(aBox.y, `Aside should stack below tree at ${vp.width}px`).toBeGreaterThanOrEqual(tBox.y + tBox.height - 2)
      for (const person of ['Aurelius Vane', 'Seraphina Cinder', 'Isolde Vane', 'Vespera Moon', 'Caelum Vane']) {
        const cBox = (await page.locator(`[data-person="${person}"]`).boundingBox())!
        expect(cBox.x, `${person} left edge clipped at ${vp.width}px`).toBeGreaterThanOrEqual(tBox.x - 1)
        expect(cBox.x + cBox.width, `${person} right edge clipped at ${vp.width}px`).toBeLessThanOrEqual(tBox.x + tBox.width + 1)
      }
    }

    await page.setViewportSize({ width: 1280, height: 800 })

    // 2. Knowledge auto-suggested death fact seeds only living witness (Caelum), not deceased Aurelius
    await page.goto(`/#/worlds/${worldId}/knowledge`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: /Aurelius Vane is dead/ }).click()
    await expect(page.getByText('known by 1 / 5')).toBeVisible({ timeout: 10_000 })
    // Open detail panel already selected on click: Caelum is listed in Known by, Aurelius is not
    const knownList = page.getByText(/Known by \(1\)/i).locator('xpath=following-sibling::div[1]')
    await expect(knownList).toContainText('Caelum Vane')
    await expect(knownList).not.toContainText('Aurelius Vane')

    // 3. Lore Link entities includes Factions + independent blur flush and unmount-without-blur flush
    await page.goto(`/#/worlds/${worldId}/lore/lore-1`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: 'Link entities' }).click()
    const factionOption = page.getByRole('button', { name: 'The Prism Court' })
    await expect(factionOption).toBeVisible({ timeout: 5_000 })
    await factionOption.click()
    await expect(page.getByRole('button', { name: /1 linked/ })).toBeVisible()

    // 3a. Blur flush: blurring Title persists immediately (well before the 800ms autosave debounce)
    const titleInput = page.getByLabel('Title')
    await titleInput.fill('The Blurred Kiln Pact')
    await titleInput.blur()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 300 })
    const afterBlur = await page.evaluate(async () => {
      const db = (window as { __pwdb?: never }).__pwdb as unknown as { lorePages: { get: (k: string) => Promise<{ title: string } | undefined> } }
      return (await db.lorePages.get('lore-1'))?.title
    })
    expect(afterBlur).toBe('The Blurred Kiln Pact')

    // 3b. Unmount flush (without blur): fill Title keeping focus inside input, then change hash directly so onBlur never fires
    await titleInput.fill('The Amended Kiln Pact')
    await page.evaluate((id) => { window.location.hash = `#/worlds/${id}/factions` }, worldId)
    await expect(page).toHaveURL(/\/factions/)
    await settle(page)

    // 4. Factions: linked Lore page with unmount-flushed title appears in detail panel, and clicking member name expands the row
    await page.getByRole('main').getByText('The Prism Court', { exact: true }).first().click()
    await expect(page.getByText('The Amended Kiln Pact')).toBeVisible({ timeout: 10_000 })
    const memberToggle = page.getByRole('button', { name: 'Caelum Vane’s membership' })
    await expect(memberToggle).toHaveAttribute('aria-expanded', 'false')
    // Click directly on the member name text inside the row button
    await memberToggle.getByText('Caelum Vane', { exact: true }).click()
    await expect(memberToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByLabel('Role')).toHaveValue('Heir Apparent')

    // 5. Character Arc: Factions overlay renders inside-row left bar (not border-top seam) and PNG export crops tightly to table
    await page.goto(`/#/worlds/${worldId}/arc`, { waitUntil: 'load' })
    await settle(page)
    await page.getByRole('button', { name: 'Factions', exact: true }).last().click()
    const factionBar = page.locator('[data-faction-indicator="The Prism Court"]').first()
    await expect(factionBar).toBeVisible({ timeout: 10_000 })
    const parentCell = factionBar.locator('xpath=..')
    const borderTop = await parentCell.evaluate((el) => getComputedStyle(el).borderTopWidth)
    expect(borderTop).toBe('0px')

    const tableBox = (await page.locator('table[aria-label="Character arc grid"]').boundingBox())!
    const scrollBox = (await page.locator('table[aria-label="Character arc grid"]').locator('xpath=..').boundingBox())!
    expect(scrollBox.width).toBeGreaterThan(tableBox.width + 100)
    expect(scrollBox.height).toBeGreaterThan(tableBox.height + 100)

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'PNG' }).click(),
    ])
    const downloadPath = await download.path()
    expect(downloadPath).toBeTruthy()
    const pngBytes = fs.readFileSync(downloadPath!)
    const pngWidth = pngBytes.readUInt32BE(16)
    const pngHeight = pngBytes.readUInt32BE(20)
    // Export is pixelRatio: 2 of the tight table (not the full scroll container)
    expect(pngWidth).toBeLessThan(Math.round(scrollBox.width * 2) - 100)
    expect(pngHeight).toBeLessThan(Math.round(scrollBox.height * 2) - 100)
    expect(Math.abs(pngWidth - Math.round(tableBox.width * 2))).toBeLessThanOrEqual(16)
    expect(Math.abs(pngHeight - Math.round(tableBox.height * 2))).toBeLessThanOrEqual(16)

    // 6. World Card actions stay visible at <= 1024px without hover
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/#/', { waitUntil: 'load' })
    await settle(page)
    await page.mouse.move(0, 0)
    const moreActions = page.getByRole('button', { name: 'More actions for House of Glass' })
    await expect(moreActions).toBeVisible({ timeout: 10_000 })
    const actionsOpacity = await moreActions.evaluate((el) => {
      let cur: Element | null = el
      let minOpacity = 1
      while (cur && cur !== document.body) {
        minOpacity = Math.min(minOpacity, Number(getComputedStyle(cur).opacity))
        cur = cur.parentElement
      }
      return minOpacity
    })
    expect(actionsOpacity).toBe(1)
  })
})
