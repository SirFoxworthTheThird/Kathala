import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '@/db/database'
import { createWorldFromSpec, type WorldSpec } from '@/lib/worldSpec'
import { sayPerson } from '@/db/hooks/useSnapshots'
import { createLocationMarker } from '@/db/hooks/useLocationMarkers'
import { personAtScene } from '@/lib/stateAt'
import { storyOf } from '@/lib/stateEngine'
import type { PersonRecord } from '@/lib/personState'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const SPEC: WorldSpec = {
  world: { name: 'Eldoria' },
  characters: [{ name: 'Aria' }, { name: 'Cael' }],
  items: [{ name: 'Sunblade', icon: 'weapon' }],
  factions: [{ name: 'The Order', members: ['Aria'] }],
  relationships: [{ a: 'Aria', b: 'Cael', label: 'allies', strength: 'strong', sentiment: 'positive' }],
  chapters: [
    {
      title: 'The Call', synopsis: 'It begins.',
      events: [
        { id: 'e1', title: 'Aria takes up the blade', characters: ['Aria'], changes: [{ who: 'Aria', gains: ['Sunblade'] }] },
      ],
    },
    {
      title: 'The Fall',
      events: [
        { id: 'e2', title: 'Cael betrays the Order', characters: ['Aria', 'Cael'], changes: [{ who: 'Cael', note: 'Turns.' }] },
      ],
    },
  ],
  knowledge: [{ title: 'Cael is a traitor', origin: 'e2', revealedTo: [{ who: 'Aria', at: 'e2' }] }],
}

describe('createWorldFromSpec', () => {
  it('expands a spec and imports it as a fully-wired world', async () => {
    const worldId = await createWorldFromSpec(SPEC)

    expect((await db.worlds.get(worldId))?.name).toBe('Eldoria')

    const chapters = await db.chapters.where('worldId').equals(worldId).sortBy('number')
    expect(chapters.map((c) => c.title)).toEqual(['The Call', 'The Fall'])

    const characters = await db.characters.where('worldId').equals(worldId).toArray()
    const aria = characters.find((c) => c.name === 'Aria')!
    expect(aria).toBeDefined()

    // Aria holds the Sunblade from the scene she takes it up: custody, on the real item id.
    const items = await db.items.where('worldId').equals(worldId).toArray()
    const sunblade = items.find((i) => i.name === 'Sunblade')!
    const custody = await db.itemCustody.where('worldId').equals(worldId).toArray()
    expect(custody).toEqual([expect.objectContaining({ itemId: sunblade.id, holderId: aria.id })])
    const records = await db.characterSnapshots.where('worldId').equals(worldId).toArray()
    expect(records.every((r) => !('inventoryItemIds' in r))).toBe(true)

    // Faction membership resolved by name.
    const memberships = await db.factionMemberships.where('worldId').equals(worldId).toArray()
    expect(memberships).toHaveLength(1)
    expect(memberships[0].characterId).toBe(aria.id)

    // Knowledge fact + reveal wired to real event/character ids.
    const events = await db.events.where('worldId').equals(worldId).toArray()
    const e2 = events.find((e) => e.title === 'Cael betrays the Order')!
    const facts = await db.knowledgeFacts.where('worldId').equals(worldId).toArray()
    expect(facts[0].originEventId).toBe(e2.id)
    const reveals = await db.knowledgeReveals.where('worldId').equals(worldId).toArray()
    expect(reveals[0].eventId).toBe(e2.id)
    expect(reveals[0].characterId).toBe(aria.id)

    // No scene prose is generated.
    expect(await db.sceneTexts.where('worldId').equals(worldId).count()).toBe(0)
  })

  it('keeps a place the writer sets later: an imported record does not say "nowhere"', async () => {
    const worldId = await createWorldFromSpec({
      world: { name: 'W' },
      characters: [{ name: 'Aria' }],
      chapters: [
        { title: 'One', events: [{ title: 'e1', characters: ['Aria'], changes: [{ who: 'Aria', note: 'Brave.' }] }] },
        { title: 'Two', events: [{ title: 'e2', characters: ['Aria'] }] },
        { title: 'Three', events: [{ title: 'e3', characters: ['Aria'], changes: [{ who: 'Aria', note: 'Tired.' }] }] },
      ],
    })
    const aria = (await db.characters.where('worldId').equals(worldId).first())!
    const byTitle = new Map((await db.events.where('worldId').equals(worldId).toArray()).map((e) => [e.title, e.id]))
    const keep = await createLocationMarker({ worldId, mapLayerId: null, name: 'Keep', description: '', iconType: 'building' })
    await sayPerson(worldId, aria.id, byTitle.get('e1')!, { currentLocationMarkerId: keep.id, currentMapLayerId: null, statusNotes: 'Afraid.' })

    const story = storyOf(
      await db.events.where('worldId').equals(worldId).toArray(),
      await db.chapters.where('worldId').equals(worldId).toArray(),
      await db.timelines.where('worldId').equals(worldId).toArray(),
    )
    const records = (await db.characterSnapshots.where('worldId').equals(worldId).toArray()) as PersonRecord[]
    const at = (title: string) => personAtScene(records, byTitle.get(title)!, story)
    // Still at the Keep two scenes on, where the import only noted she was tired.
    expect(at('e2')?.currentLocationMarkerId).toBe(keep.id)
    expect(at('e3')?.currentLocationMarkerId).toBe(keep.id)
    expect(at('e3')?.statusNotes).toBe('Tired.')
    // The correction at e1 reaches e2, where the import said nothing new.
    expect(at('e2')?.statusNotes).toBe('Afraid.')
  })
})

