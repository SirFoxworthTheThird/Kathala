import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/database'
import { createWorld } from '@/db/hooks/useWorlds'
import { createCharacter } from '@/db/hooks/useCharacters'
import { createItem } from '@/db/hooks/useItems'
import { createFaction } from '@/db/hooks/useFactions'
import { createRelationship } from '@/db/hooks/useRelationships'
import { createLorePage } from '@/db/hooks/useLore'
import { createKnowledgeFact } from '@/db/hooks/useKnowledge'
import { createChapter, createEvent, createTimeline } from '@/db/hooks/useTimeline'
import { pendingUndo, redoLast, undoLast } from '@/db/hooks/useOperations'
import {
  addCharactersToWorld,
  addFactionsToWorld,
  addItemsToWorld,
  addKnowledgeToWorld,
  addLocationsToWorld,
  addLoreToWorld,
  addRelationshipsToWorld,
} from '@/lib/sectionImport'

const fakeImage = async () => ({
  blob: new Blob(['png'], { type: 'image/png' }),
  width: 1000,
  height: 800,
})

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('journalled bulk AI section imports', () => {
  it('addCharactersToWorld: creates + updates in one undoable step while preserving prior Undo history', async () => {
    const world = await createWorld({ name: 'Chars', description: '' })
    const existing = await createCharacter({ worldId: world.id, name: 'Vela', description: 'Original bio' })

    const res = await addCharactersToWorld(world.id, [
      { name: 'Vela', description: 'Updated bio', aliases: ['V'], tags: ['lead'] },
      { name: 'Orin', description: 'Cartographer' },
      { name: 'Nyx', description: 'Scout', alive: false },
    ])
    expect(res.added).toBe(2)
    expect(res.updated).toBe(1)

    const head = await pendingUndo(world.id)
    expect(head.length).toBe(3)
    expect(head[0].groupLabel).toBe('Imported 2 & updated 1 characters')

    // Single Undo reverts all creates AND the in-place update.
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    const afterUndo = await db.characters.where('worldId').equals(world.id).toArray()
    expect(afterUndo).toHaveLength(1)
    expect(afterUndo[0].id).toBe(existing.id)
    expect(afterUndo[0].description).toBe('Original bio')
    expect(afterUndo[0].aliases).toEqual([])

    // Prior manual edit is still on the Undo stack and undoable.
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.characters.where('worldId').equals(world.id).count()).toBe(0)

    // Redo restores both in order.
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.characters.where('worldId').equals(world.id).count()).toBe(1)
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    const afterRedo = await db.characters.where('worldId').equals(world.id).toArray()
    expect(afterRedo).toHaveLength(3)
    expect(afterRedo.find((c) => c.id === existing.id)?.description).toBe('Updated bio')

    // Unchanged re-run adds no new operations.
    const opsBefore = await db.operations.where('worldId').equals(world.id).count()
    const noop = await addCharactersToWorld(world.id, [{ name: 'Orin', description: 'Cartographer' }])
    expect(noop.added).toBe(0)
    expect(noop.updated).toBe(0)
    expect(await db.operations.where('worldId').equals(world.id).count()).toBe(opsBefore)
  })

  it('addItemsToWorld: creates + updates in one undoable step and redoes cleanly', async () => {
    const world = await createWorld({ name: 'Items', description: '' })
    const key = await createItem({ worldId: world.id, name: 'Brass Key', description: 'Old', iconType: 'other', tags: [] })

    await addItemsToWorld(world.id, [
      { name: 'Brass Key', description: 'Tarnished harbor key', icon: 'key' },
      { name: 'Salt Ledger', description: 'Harbor accounts', icon: 'document' },
    ])

    const head = await pendingUndo(world.id)
    expect(head[0].groupLabel).toBe('Imported 1 & updated 1 items')

    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    const afterUndo = await db.items.where('worldId').equals(world.id).toArray()
    expect(afterUndo).toHaveLength(1)
    expect(afterUndo[0].description).toBe('Old')
    expect(afterUndo[0].iconType).toBe('other')

    // Prior edit survives.
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.items.where('worldId').equals(world.id).count()).toBe(0)

    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    const afterRedo = await db.items.where('worldId').equals(world.id).toArray()
    expect(afterRedo).toHaveLength(2)
    expect(afterRedo.find((i) => i.id === key.id)?.description).toBe('Tarnished harbor key')
  })

  it('addFactionsToWorld: creates factions + memberships and updates existing faction in one undoable step', async () => {
    const world = await createWorld({ name: 'Factions', description: '' })
    await createCharacter({ worldId: world.id, name: 'Sabine', description: '' })
    await createCharacter({ worldId: world.id, name: 'Idris', description: '' })
    const guild = await createFaction({
      worldId: world.id, name: 'Tidewatch', description: 'Old desc', color: '#3b82f6', coverImageId: null, tags: [],
    })

    await addFactionsToWorld(world.id, [
      { name: 'Tidewatch', description: 'Harbor wardens', members: [{ name: 'Sabine', role: 'Captain' }] },
      { name: 'Lantern Guild', description: 'Keepers', members: ['Idris'] },
    ])

    expect((await pendingUndo(world.id))[0].groupLabel).toBe('Imported 1 & updated 1 factions')

    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    const factionsAfterUndo = await db.factions.where('worldId').equals(world.id).toArray()
    expect(factionsAfterUndo).toHaveLength(1)
    expect(factionsAfterUndo[0].id).toBe(guild.id)
    expect(factionsAfterUndo[0].description).toBe('Old desc')
    expect(await db.factionMemberships.where('worldId').equals(world.id).count()).toBe(0)

    // Prior manual createFaction is still undoable.
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.factions.where('worldId').equals(world.id).count()).toBe(0)

    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.factions.where('worldId').equals(world.id).count()).toBe(2)
    expect(await db.factionMemberships.where('worldId').equals(world.id).count()).toBe(2)
  })

  it('addRelationshipsToWorld: creates/updates relationships and snapshots in one undoable step', async () => {
    const world = await createWorld({ name: 'Rels', description: '' })
    const tl = await createTimeline({ worldId: world.id, name: 'Main', description: '', color: '#fff' })
    const ch = await createChapter({ worldId: world.id, timelineId: tl.id, number: 1, title: 'One', synopsis: '' })
    await createEvent({
      worldId: world.id, chapterId: ch.id, timelineId: tl.id, title: 'The Betrayal', description: '',
      locationMarkerId: null, involvedCharacterIds: [], involvedItemIds: [], tags: [], sortOrder: 1,
    })
    const a = await createCharacter({ worldId: world.id, name: 'Sabine', description: '' })
    const b = await createCharacter({ worldId: world.id, name: 'Idris', description: '' })
    await createCharacter({ worldId: world.id, name: 'Wren', description: '' })
    const relAB = await createRelationship({
      worldId: world.id, characterAId: a.id, characterBId: b.id,
      label: 'Allies', strength: 'strong', sentiment: 'positive', description: '', isBidirectional: true,
    })

    await addRelationshipsToWorld(world.id, [
      {
        a: 'Sabine', b: 'Idris', description: 'Tested by war',
        changes: [{ at: 'The Betrayal', label: 'Estranged', sentiment: 'negative' }],
      },
      {
        a: 'Sabine', b: 'Wren', label: 'Mentor', strength: 'moderate', sentiment: 'positive',
        changes: [{ at: 'The Betrayal', label: 'Fugitives', strength: 'bond' }],
      },
    ])

    expect((await pendingUndo(world.id))[0].groupLabel).toBe('Imported 1 & updated 1 relationships')
    expect(await db.relationships.where('worldId').equals(world.id).count()).toBe(2)
    expect(await db.relationshipSnapshots.where('worldId').equals(world.id).count()).toBe(2)

    // Single Undo reverts both the new relationship, the updated relationship, and both snapshots.
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    const relsAfterUndo = await db.relationships.where('worldId').equals(world.id).toArray()
    expect(relsAfterUndo).toHaveLength(1)
    expect(relsAfterUndo[0].id).toBe(relAB.id)
    expect(relsAfterUndo[0].description).toBe('')
    expect(await db.relationshipSnapshots.where('worldId').equals(world.id).count()).toBe(0)

    // Prior createRelationship survives on Undo stack.
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.relationships.where('worldId').equals(world.id).count()).toBe(0)

    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.relationships.where('worldId').equals(world.id).count()).toBe(2)
    expect(await db.relationshipSnapshots.where('worldId').equals(world.id).count()).toBe(2)
  })

  it('addLoreToWorld: undoes and redoes both lore pages and auto-created lore categories in one step', async () => {
    const world = await createWorld({ name: 'Lore', description: '' })
    const existing = await createLorePage({ worldId: world.id, categoryId: null, title: 'Tide Laws' })

    await addLoreToWorld(world.id, [
      { title: 'Tide Laws', category: 'Law', body: 'Harbor statutes.' },
      { title: 'Salt Oath', category: 'Customs', body: 'Sworn at low water.' },
    ])

    expect((await pendingUndo(world.id))[0].groupLabel).toBe('Imported 1 & updated 1 lore pages')
    expect(await db.lorePages.where('worldId').equals(world.id).count()).toBe(2)
    expect(await db.loreCategories.where('worldId').equals(world.id).count()).toBe(2)

    // Single Undo removes the new page, restores the updated page, AND deletes the auto-created categories.
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    const pagesAfterUndo = await db.lorePages.where('worldId').equals(world.id).toArray()
    expect(pagesAfterUndo).toHaveLength(1)
    expect(pagesAfterUndo[0].id).toBe(existing.id)
    expect(pagesAfterUndo[0].categoryId).toBeNull()
    expect(pagesAfterUndo[0].body).toBe('')
    expect(await db.loreCategories.where('worldId').equals(world.id).count()).toBe(0)

    // Prior createLorePage survives.
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.lorePages.where('worldId').equals(world.id).count()).toBe(0)

    // Redo restores the manual page, the AI pages, AND the auto-created categories.
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.lorePages.where('worldId').equals(world.id).count()).toBe(2)
    expect(await db.loreCategories.where('worldId').equals(world.id).count()).toBe(2)
  })

  it('addKnowledgeToWorld: creates/updates facts and reveals in one undoable step', async () => {
    const world = await createWorld({ name: 'Knowledge', description: '' })
    const tl = await createTimeline({ worldId: world.id, name: 'Main', description: '', color: '#fff' })
    const ch = await createChapter({ worldId: world.id, timelineId: tl.id, number: 1, title: 'One', synopsis: '' })
    await createEvent({
      worldId: world.id, chapterId: ch.id, timelineId: tl.id, title: 'Midnight', description: '',
      locationMarkerId: null, involvedCharacterIds: [], involvedItemIds: [], tags: [], sortOrder: 1,
    })
    await createCharacter({ worldId: world.id, name: 'Sabine', description: '' })
    const fact = await createKnowledgeFact({
      worldId: world.id, title: 'The Seal is Forged', description: 'Short', tags: [],
      originEventId: null, readerLearnsAtEventId: null,
    })

    await addKnowledgeToWorld(world.id, [
      { title: 'The Seal is Forged', description: 'Forged in winter', revealedTo: [{ who: 'Sabine', at: 'Midnight' }] },
      { title: 'The Gate Has Two Keys', description: 'Hidden in the harbor', origin: 'Midnight' },
    ])

    expect((await pendingUndo(world.id))[0].groupLabel).toBe('Imported 1 & updated 1 knowledge facts')
    expect(await db.knowledgeFacts.where('worldId').equals(world.id).count()).toBe(2)
    expect(await db.knowledgeReveals.where('worldId').equals(world.id).count()).toBe(1)

    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    const factsAfterUndo = await db.knowledgeFacts.where('worldId').equals(world.id).toArray()
    expect(factsAfterUndo).toHaveLength(1)
    expect(factsAfterUndo[0].id).toBe(fact.id)
    expect(factsAfterUndo[0].description).toBe('Short')
    expect(await db.knowledgeReveals.where('worldId').equals(world.id).count()).toBe(0)

    // Prior createKnowledgeFact survives.
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.knowledgeFacts.where('worldId').equals(world.id).count()).toBe(0)

    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.knowledgeFacts.where('worldId').equals(world.id).count()).toBe(2)
    expect(await db.knowledgeReveals.where('worldId').equals(world.id).count()).toBe(1)
  })

  it('addLocationsToWorld: undoes/redoes nested maps, floors, and markers in one step and skips makeImage on unchanged re-runs', async () => {
    const world = await createWorld({ name: 'Locations', description: '' })
    await createCharacter({ worldId: world.id, name: 'Prior Edit', description: '' })

    const spec = [
      {
        name: 'Harbor',
        children: [{ name: 'Old Pier', description: 'Rotting pilings' }],
      },
      {
        name: 'Keep',
        type: 'building',
        levels: [
          { name: 'Cellar', children: [{ name: 'Vault' }] },
          { name: 'Hall', children: [{ name: 'Throne' }] },
        ],
      },
    ]

    const makeImg = vi.fn(fakeImage)
    const res = await addLocationsToWorld(world.id, spec, makeImg)
    expect(res.added).toBe(5)
    expect(makeImg).toHaveBeenCalledTimes(1)
    expect((await pendingUndo(world.id))[0].groupLabel).toBe('Imported locations')

    // Unchanged re-run does not call makeImage and writes zero operations.
    const opsBefore = await db.operations.where('worldId').equals(world.id).count()
    const rerun = await addLocationsToWorld(world.id, spec, makeImg)
    expect(rerun.added).toBe(0)
    expect(rerun.updated).toBe(0)
    expect(makeImg).toHaveBeenCalledTimes(1)
    expect(await db.operations.where('worldId').equals(world.id).count()).toBe(opsBefore)

    // Single Undo removes all 5 markers and all created map layers (root + sub-map + 2 floors).
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.locationMarkers.where('worldId').equals(world.id).count()).toBe(0)
    expect(await db.mapLayers.where('worldId').equals(world.id).count()).toBe(0)

    // Prior manual edit survives on the Undo stack!
    expect((await undoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.characters.where('worldId').equals(world.id).count()).toBe(0)

    // Redo restores both the prior edit and the entire nested location tree.
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect((await redoLast(world.id)).length).toBeGreaterThan(0)
    expect(await db.locationMarkers.where('worldId').equals(world.id).count()).toBe(5)
    expect(await db.mapLayers.where('worldId').equals(world.id).count()).toBe(4)
  })
})
