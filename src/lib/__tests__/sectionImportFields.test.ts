import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '@/db/database'
import {
  parseCharactersSpec, addCharactersToWorld,
  parseItemsSpec, addItemsToWorld,
  parseFactionsSpec, addFactionsToWorld,
  parseRelationshipsSpec, addRelationshipsToWorld,
  parseLoreSpec, addLoreToWorld,
  parseKnowledgeSpec, addKnowledgeToWorld,
  parseLocationsSpec, addLocationsToWorld,
} from '@/lib/sectionImport'
import { createFieldDef } from '@/db/hooks/useCustomFields'
import type { Character } from '@/types'

/*
  What the section imports carry since the app learnt it: a character's reveal,
  later names and off-stage, collective items, when a member joins and leaves,
  stances between factions, family links, lore links, spoiler words, custom
  fields. Each through the JSON an AI writes, parse to store.
*/

const worldId = 'w1'

async function putEvent(id: string, title: string, sortOrder: number) {
  await db.events.put({ id, worldId, chapterId: 'ch1', timelineId: 't', title, description: '', locationMarkerId: null, involvedCharacterIds: [], mentionedCharacterIds: [], threadIds: [], involvedItemIds: [], tags: [], sortOrder, travelDays: null, inWorldTime: null, tension: null, structureBeat: null, status: 'draft', povCharacterId: null, isFlashback: false, createdAt: 0, updatedAt: 0 })
}

async function putChar(id: string, name: string, extra: Partial<Character> = {}) {
  await db.characters.put({ id, worldId, name, aliases: [], description: '', portraitImageId: null, tags: [], isAlive: true, color: null, createdAt: 0, updatedAt: 0, ...extra })
}

const char = async (name: string) => (await db.characters.where('worldId').equals(worldId).toArray()).find((c) => c.name === name)!

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.worlds.put({ id: worldId, name: 'W', description: '', coverImageId: null, theme: null, continuityStaleThreshold: 5, createdAt: 0, updatedAt: 0 })
  await db.timelines.put({ id: 't', worldId, name: 'Main', description: '', color: '#000', createdAt: 0 })
  await db.chapters.put({ id: 'ch1', worldId, timelineId: 't', number: 1, title: 'One', synopsis: '', notes: '', wordGoal: null, createdAt: 0, updatedAt: 0 })
  await putEvent('e-fog', 'Fog', 0)
  await putEvent('e-door', 'The Door', 1)
})

describe('characters', () => {
  it('a reveal (to someone in the same batch), later names, aliases known from a scene, off stage', async () => {
    const { characters } = parseCharactersSpec(JSON.stringify({ characters: [
      { name: 'Edward Hyde', revealedAs: { who: 'Henry Jekyll', at: 'The Door' }, aliasesFrom: [{ alias: 'the Beast', at: 'Fog' }] },
      { name: 'Henry Jekyll' },
      { name: 'Strider', nameChanges: [{ at: 'the door', name: 'Aragorn' }, { at: 'No such scene', name: 'Elessar' }] },
      { name: 'Old King', offStage: true },
    ] }))
    const res = await addCharactersToWorld(worldId, characters!)
    expect(res).toMatchObject({ added: 4, updated: 0, skipped: 0 })
    expect((await char('Edward Hyde')).revealedAs).toEqual({ characterId: (await char('Henry Jekyll')).id, eventId: 'e-door' })
    expect((await char('Edward Hyde')).aliasesFrom).toEqual([{ alias: 'the Beast', eventId: 'e-fog' }])
    expect((await char('Edward Hyde')).aliases).toEqual(['the Beast'])
    expect((await char('Strider')).nameChanges).toEqual([{ eventId: 'e-door', name: 'Aragorn' }])
    expect((await char('Old King')).offStage).toBe(true)
    expect(await char('Henry Jekyll')).not.toHaveProperty('offStage')
  })

  it('on an existing character: merges a later name and a reveal, and counts the update', async () => {
    await putChar('c-jekyll', 'Henry Jekyll')
    await putChar('c-strider', 'Strider', { nameChanges: [{ eventId: 'e-fog', name: 'Longshanks' }] })
    const res = await addCharactersToWorld(worldId, [
      { name: 'Strider', nameChanges: [{ at: 'The Door', name: 'Aragorn' }], revealedAs: { who: 'Henry Jekyll', at: 'Fog' } },
      { name: 'Henry Jekyll' },
    ])
    expect(res).toMatchObject({ added: 0, updated: 1, skipped: 1, updatedNames: ['Strider'] })
    const strider = await char('Strider')
    expect(strider.nameChanges).toEqual([{ eventId: 'e-fog', name: 'Longshanks' }, { eventId: 'e-door', name: 'Aragorn' }])
    expect(strider.revealedAs).toEqual({ characterId: 'c-jekyll', eventId: 'e-fog' })
  })

  it('custom fields by name: a choice by its label, a number from text, over time at a scene; a bad value left out', async () => {
    const school = await createFieldDef(worldId, 'character', { name: 'School', type: 'choice', overTime: false, options: ['Fire', 'Water'] })
    const age = await createFieldDef(worldId, 'character', { name: 'Age', type: 'number', overTime: false })
    const mood = await createFieldDef(worldId, 'character', { name: 'Mood', type: 'text', overTime: true })
    await putChar('c-aria', 'Aria')
    const { characters } = parseCharactersSpec(JSON.stringify({ characters: [
      { name: 'Aria', fields: { school: 'WATER', Age: '31', Mood: [{ at: 'The Door', value: 'Grim' }], Nope: 1 } },
      { name: 'Bran', fields: { Age: 'old' } },
    ] }))
    const res = await addCharactersToWorld(worldId, characters!)
    expect(res).toMatchObject({ added: 1, updated: 1, updatedNames: ['Aria'] })
    const water = school.options!.find((o) => o.label === 'Water')!
    expect((await char('Aria')).customValues).toEqual({ [school.id]: water.id, [age.id]: 31 })
    expect(await char('Bran')).not.toHaveProperty('customValues')
    const rows = await db.fieldValues.where('worldId').equals(worldId).toArray()
    expect(rows).toEqual([expect.objectContaining({ defId: mood.id, entityId: 'c-aria', eventId: 'e-door', value: 'Grim' })])

    // The same values again change nothing.
    const again = await addCharactersToWorld(worldId, [{ name: 'Aria', fields: { School: 'Water', Age: 31 } }])
    expect(again).toMatchObject({ updated: 0, skipped: 1 })
  })
})

describe('items', () => {
  it('collective, stays in its era, and fields', async () => {
    const forged = await createFieldDef(worldId, 'item', { name: 'Forged', type: 'yesNo', overTime: false })
    await db.items.put({ id: 'i-letter', worldId, name: 'Letter', description: '', iconType: 'other', imageId: null, tags: [] })
    const { items } = parseItemsSpec(JSON.stringify({ items: [
      { name: 'Rations', collective: true, fields: { Forged: 'no' } },
      { name: 'Letter', staysInEra: true },
    ] }))
    const res = await addItemsToWorld(worldId, items!)
    expect(res).toMatchObject({ added: 1, updated: 1 })
    const all = await db.items.where('worldId').equals(worldId).toArray()
    expect(all.find((i) => i.name === 'Rations')).toMatchObject({ isCollective: true, customValues: { [forged.id]: false } })
    expect(all.find((i) => i.name === 'Letter')).toMatchObject({ staysInEra: true })
  })
})

describe('factions', () => {
  it('members join and leave at scenes, and factions take stances', async () => {
    await putChar('c-a', 'Aria')
    await putChar('c-b', 'Bran')
    const parsed = parseFactionsSpec(JSON.stringify({
      factions: [
        { name: 'Guild', members: [{ name: 'Aria', joins: 'Fog', leaves: 'The Door', leavesForGood: true }, 'Bran'] },
        { name: 'Crown' },
      ],
      stances: [{ a: 'Guild', b: 'Crown', stance: 'hostile', notes: 'Old feud.' }, { a: 'Guild', b: 'Nobody' }],
    }))
    expect(parsed.stances).toHaveLength(2)
    const res = await addFactionsToWorld(worldId, parsed.factions!, parsed.stances)
    expect(res.added).toBe(3)
    const members = await db.factionMemberships.where('worldId').equals(worldId).toArray()
    expect(members.find((m) => m.characterId === 'c-a')).toMatchObject({ startEventId: 'e-fog', endEventId: 'e-door', leavesForGood: true })
    expect(members.find((m) => m.characterId === 'c-b')).toMatchObject({ startEventId: null, endEventId: null })
    expect(members.find((m) => m.characterId === 'c-b')).not.toHaveProperty('leavesForGood')
    const stances = await db.factionRelationships.where('worldId').equals(worldId).toArray()
    expect(stances).toEqual([expect.objectContaining({ stance: 'hostile', notes: 'Old feud.' })])

    // Again: Bran now leaves at the door, the stance thaws — updated in place, nothing doubled.
    const again = await addFactionsToWorld(worldId, [{ name: 'Guild', members: [{ name: 'Bran', leaves: 'The Door' }] }], [{ a: 'Crown', b: 'Guild', stance: 'neutral' }])
    expect(again.added).toBe(0)
    expect((await db.factionMemberships.where('worldId').equals(worldId).toArray()).find((m) => m.characterId === 'c-b')).toMatchObject({ endEventId: 'e-door' })
    expect(await db.factionMemberships.where('worldId').equals(worldId).count()).toBe(2)
    expect(await db.factionRelationships.where('worldId').equals(worldId).toArray()).toEqual([expect.objectContaining({ stance: 'neutral' })])
  })

  it('takes stances on their own', () => {
    const parsed = parseFactionsSpec('{"stances":[{"a":"Guild","b":"Crown","stance":"allied"}]}')
    expect(parsed.error).toBeUndefined()
    expect(parsed.factions).toEqual([])
    expect(parsed.stances).toEqual([{ a: 'Guild', b: 'Crown', stance: 'allied', notes: undefined }])
    expect(parseFactionsSpec('{"foo":1}').error).toBeDefined()
  })
})

describe('relationships', () => {
  it('family links: a parent, partners; a parent who is not one of the pair is left out', async () => {
    await putChar('c-king', 'Old King')
    await putChar('c-prince', 'Prince')
    await putChar('c-bride', 'Bride')
    const { relationships } = parseRelationshipsSpec(JSON.stringify({ relationships: [
      { a: 'Prince', b: 'Old King', family: { parent: 'Old King', kind: 'adoptive' } },
      { a: 'Prince', b: 'Bride', family: { partner: 'betrothed' } },
      { a: 'Bride', b: 'Old King', family: { parent: 'Nobody' } },
    ] }))
    await addRelationshipsToWorld(worldId, relationships!)
    const rels = await db.relationships.where('worldId').equals(worldId).toArray()
    const rel = (a: string, b: string) => rels.find((r) => r.characterAId === a && r.characterBId === b)!
    expect(rel('c-prince', 'c-king')).toMatchObject({ kinship: { kind: 'parent', parentId: 'c-king', parent: 'adoptive' }, label: 'adoptive parent' })
    expect(rel('c-prince', 'c-bride')).toMatchObject({ kinship: { kind: 'partner', partner: 'betrothed' }, label: 'betrothed' })
    expect(rel('c-bride', 'c-king')).not.toHaveProperty('kinship')
    expect(rel('c-bride', 'c-king').label).toBe('connected')
  })

  it('gives an existing relationship its family link, keeping the birth order the tree set', async () => {
    await putChar('c-king', 'Old King')
    await putChar('c-prince', 'Prince')
    await db.relationships.put({ id: 'r1', worldId, characterAId: 'c-king', characterBId: 'c-prince', label: 'father', strength: 'strong', sentiment: 'positive', description: '', isBidirectional: true, startEventId: null, kinship: { kind: 'parent', parentId: 'c-king', parent: 'step', order: 2 }, createdAt: 0, updatedAt: 0 })
    const res = await addRelationshipsToWorld(worldId, [{ a: 'Prince', b: 'Old King', family: { parent: 'Old King' } }])
    expect(res.updated).toBe(1)
    expect((await db.relationships.get('r1'))!.kinship).toEqual({ kind: 'parent', parentId: 'c-king', parent: 'birth', order: 2 })
    expect((await db.relationships.get('r1'))!.label).toBe('father')
  })
})

describe('lore', () => {
  it('links pages to characters, items, places and factions by name, and shows them from a scene', async () => {
    await putChar('c-a', 'Aria')
    await db.items.put({ id: 'i-1', worldId, name: 'Sunblade', description: '', iconType: 'other', imageId: null, tags: [] })
    await db.factions.put({ id: 'f-1', worldId, name: 'Guild', description: '', color: '#000', coverImageId: null, tags: [], createdAt: 0, updatedAt: 0 })
    await db.locationMarkers.put({ id: 'm-1', worldId, mapLayerId: null, linkedMapLayerId: null, name: 'Soho', description: '', x: 0, y: 0, imageId: null, iconType: 'landmark', tags: [], factionId: null, createdAt: 0, updatedAt: 0 })
    const { lore } = parseLoreSpec(JSON.stringify({ lore: [{ title: 'Soho', links: ['Aria', 'sunblade', 'Guild', 'Soho', 'Nobody'], visibleFrom: 'The Door' }] }))
    await addLoreToWorld(worldId, lore!)
    const [page] = await db.lorePages.where('worldId').equals(worldId).toArray()
    expect(page.linkedEntityIds).toEqual(['c-a', 'i-1', 'f-1', 'm-1'])
    expect(page.visibleFromEventId).toBe('e-door')

    // Linking again adds to the links rather than replacing them.
    await putChar('c-b', 'Bran')
    await addLoreToWorld(worldId, [{ title: 'Soho', links: ['Bran'] }])
    expect((await db.lorePages.get(page.id))!.linkedEntityIds).toEqual(['c-a', 'i-1', 'f-1', 'm-1', 'c-b'])
  })
})

describe('knowledge', () => {
  it('spoiler words, cleaned, and added to on a later run', async () => {
    const { knowledge } = parseKnowledgeSpec(JSON.stringify({ knowledge: [{ title: 'Hyde is Jekyll', spoilerWords: [' Jekyll ', 'Jekyll', ''] }] }))
    await addKnowledgeToWorld(worldId, knowledge!)
    const [fact] = await db.knowledgeFacts.where('worldId').equals(worldId).toArray()
    expect(fact.spoilerWords).toEqual(['Jekyll'])
    const res = await addKnowledgeToWorld(worldId, [{ title: 'Hyde is Jekyll', spoilerWords: ['the doctor'] }])
    expect(res.updated).toBe(1)
    expect((await db.knowledgeFacts.get(fact.id))!.spoilerWords).toEqual(['Jekyll', 'the doctor'])
  })
})

describe('locations', () => {
  it('fields on a place, new or existing', async () => {
    const pop = await createFieldDef(worldId, 'place', { name: 'Population', type: 'number', overTime: false })
    const parsed = parseLocationsSpec(JSON.stringify({ locations: [{ name: 'Soho', fields: { Population: 900 } }] }))
    expect(parsed.warning).toBeUndefined()
    await addLocationsToWorld(worldId, parsed.locations!, async () => ({ blob: new Blob(['x']), width: 10, height: 10 }))
    const soho = (await db.locationMarkers.where('worldId').equals(worldId).toArray()).find((m) => m.name === 'Soho')!
    expect(soho.customValues).toEqual({ [pop.id]: 900 })
    const res = await addLocationsToWorld(worldId, [{ name: 'Soho', fields: { Population: 1200 } }], async () => ({ blob: new Blob(['x']), width: 10, height: 10 }))
    expect(res.updatedNames).toEqual(['Soho'])
    expect((await db.locationMarkers.get(soho.id))!.customValues).toEqual({ [pop.id]: 1200 })
  })
})
