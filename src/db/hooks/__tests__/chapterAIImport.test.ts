import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { db } from '@/db/database'
import { createWorld } from '@/db/hooks/useWorlds'
import { createCharacter, updateCharacter } from '@/db/hooks/useCharacters'
import { createCharacterGoal } from '@/db/hooks/useCharacterGoals'
import { createItem } from '@/db/hooks/useItems'
import { createRelationship } from '@/db/hooks/useRelationships'
import { createChapter, createEvent, createTimeline } from '@/db/hooks/useTimeline'
import { sayPerson } from '@/db/hooks/useSnapshots'
import { custodyOf, giveTo, inventoryOf } from '@/db/hooks/useCustody'
import { upsertRelationshipSnapshot } from '@/db/hooks/useRelationshipSnapshots'
import { setSceneText } from '@/db/hooks/useManuscript'
import { pendingUndo, redoLast, undoLast } from '@/db/hooks/useOperations'
import { applyChapterAIImport, type ChapterAIImportData } from '@/db/hooks/useChapterAIImport'
import type { Chapter, CharacterSnapshot, RelationshipSnapshot, WorldEvent } from '@/types'
import { createLocationMarker } from '@/db/hooks/useLocationMarkers'
import { personAtScene } from '@/lib/stateAt'
import { storyOf } from '@/lib/stateEngine'
import type { PersonRecord } from '@/lib/personState'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterAll(async () => {
  await db.delete()
})

async function seedWorld() {
  const world = await createWorld({ name: 'Test World', description: '' })
  const tl = await createTimeline({ worldId: world.id, name: 'Main', description: '', color: '#6366f1' })
  const alice = await createCharacter({ worldId: world.id, name: 'Alice', description: '' })
  const bob = await createCharacter({ worldId: world.id, name: 'Bob', description: '' })
  const key = await createItem({ worldId: world.id, name: 'Iron Key', description: '', iconType: 'key', tags: [] })
  const rel = await createRelationship({
    worldId: world.id,
    characterAId: alice.id,
    characterBId: bob.id,
    label: 'Allies',
    sentiment: 'positive',
    strength: 'moderate',
    isBidirectional: true,
    description: '',
    startEventId: null,
  })
  const ch1 = await createChapter({ worldId: world.id, timelineId: tl.id, number: 1, title: 'Opening', synopsis: 'Start' })
  const e1 = await createEvent({
    worldId: world.id,
    timelineId: tl.id,
    chapterId: ch1.id,
    title: 'The Gate',
    description: 'They meet.',
    locationMarkerId: null,
    involvedCharacterIds: [alice.id, bob.id],
    involvedItemIds: [key.id],
    tags: [],
    sortOrder: 0,
  })
  await sayPerson(world.id, alice.id, e1.id, { isAlive: true, statusNotes: 'Carrying the key' })
  await sayPerson(world.id, bob.id, e1.id, { isAlive: true, statusNotes: 'Waiting by the gate' })
  await giveTo(world.id, key.id, e1.id, alice.id)
  await upsertRelationshipSnapshot({
    worldId: world.id,
    relationshipId: rel.id,
    eventId: e1.id,
    isActive: true,
    sentiment: 'positive',
    strength: 'moderate',
    label: 'Allies',
    description: 'Cautious trust',
  })
  await setSceneText(world.id, e1.id, 'The iron gate groaned open.')
  return { world, tl, alice, bob, key, rel, ch1, e1 }
}

describe('applyChapterAIImport', () => {
  it('imports a new chapter via journalled singles, preserves prior Undo history, and round-trips Undo/Redo', async () => {
    const { world, tl, alice, bob, key, rel } = await seedWorld()

    // Make a distinct edit right before the AI import — must survive on the Undo stack underneath the import.
    await updateCharacter(alice.id, { description: 'Keeper of the gate' })

    const now = Date.now()
    const ch2Id = 'ai-ch-2'
    const ev2aId = 'ai-ev-2a'
    const ev2bId = 'ai-ev-2b'
    const payload: ChapterAIImportData = {
      chapter: {
        id: ch2Id,
        worldId: world.id,
        timelineId: tl.id,
        number: 2,
        title: 'The Crossing',
        synopsis: 'Alice hands Bob the Iron Key.',
        notes: '',
        wordGoal: 2500,
        createdAt: now,
        updatedAt: now,
      } as Chapter,
      events: [
        {
          id: ev2bId,
          worldId: world.id,
          chapterId: ch2Id,
          timelineId: tl.id,
          title: 'The Bridge',
          description: 'Bob crosses alone.',
          locationMarkerId: null,
          involvedCharacterIds: [bob.id],
          mentionedCharacterIds: [],
          involvedItemIds: [key.id],
          tags: [],
          sortOrder: 1,
          travelDays: null,
          inWorldTime: null,
          tension: 4,
          structureBeat: null,
          status: 'revised',
          povCharacterId: bob.id,
          isFlashback: false,
          threadIds: [],
          createdAt: now,
          updatedAt: now,
        } as WorldEvent,
        {
          // Deliberately passed out of order AND without `status` to verify sorting + default status normalisation.
          id: ev2aId,
          worldId: world.id,
          chapterId: ch2Id,
          timelineId: tl.id,
          title: 'The Hand-off',
          description: 'Alice passes the key to Bob.',
          locationMarkerId: null,
          involvedCharacterIds: [alice.id, bob.id],
          mentionedCharacterIds: [],
          involvedItemIds: [key.id],
          tags: [],
          sortOrder: 0,
          travelDays: null,
          inWorldTime: null,
          tension: 3,
          structureBeat: null,
          povCharacterId: null,
          isFlashback: false,
          threadIds: [],
          createdAt: now,
          updatedAt: now,
        } as unknown as WorldEvent,
      ],
      characterSnapshots: [
        {
          id: 'snap-a-2a', worldId: world.id, characterId: alice.id, eventId: ev2aId,
          isAlive: true, currentLocationMarkerId: null, currentMapLayerId: null,
          inventoryItemIds: [], inventoryNotes: '', statusNotes: 'Empty-handed', travelModeId: null,
          createdAt: now, updatedAt: now,
        },
        {
          id: 'snap-b-2a', worldId: world.id, characterId: bob.id, eventId: ev2aId,
          isAlive: true, currentLocationMarkerId: null, currentMapLayerId: null,
          inventoryItemIds: [key.id], inventoryNotes: '', statusNotes: 'Holds the key', travelModeId: null,
          createdAt: now, updatedAt: now,
        },
        // Carry-forward duplicate at ev2b: nothing changed for Alice or Bob -> sparse write should skip storing redundant rows.
        {
          id: 'snap-a-2b', worldId: world.id, characterId: alice.id, eventId: ev2bId,
          isAlive: true, currentLocationMarkerId: null, currentMapLayerId: null,
          inventoryItemIds: [], inventoryNotes: '', statusNotes: 'Empty-handed', travelModeId: null,
          createdAt: now, updatedAt: now,
        },
        {
          id: 'snap-b-2b', worldId: world.id, characterId: bob.id, eventId: ev2bId,
          isAlive: true, currentLocationMarkerId: null, currentMapLayerId: null,
          inventoryItemIds: [key.id], inventoryNotes: '', statusNotes: 'Holds the key', travelModeId: null,
          createdAt: now, updatedAt: now,
        },
      ] as CharacterSnapshot[],
      relationshipSnapshots: [
        {
          id: 'rs-2a', worldId: world.id, relationshipId: rel.id, eventId: ev2aId,
          isActive: true, sentiment: 'positive', strength: 'strong', label: 'Sworn',
          description: 'Entrusted with the key', createdAt: now, updatedAt: now,
        },
        // Identical carry-forward at ev2b -> deduplicated by upsertRelationshipSnapshot.
        {
          id: 'rs-2b', worldId: world.id, relationshipId: rel.id, eventId: ev2bId,
          isActive: true, sentiment: 'positive', strength: 'strong', label: 'Sworn',
          description: 'Entrusted with the key', createdAt: now, updatedAt: now,
        },
      ] as RelationshipSnapshot[],
    }

    const returnedId = await applyChapterAIImport(payload, false)
    expect(returnedId).toBe(ch2Id)

    // Chapter and normalised events landed.
    const storedCh2 = await db.chapters.get(ch2Id)
    expect(storedCh2?.title).toBe('The Crossing')
    expect(storedCh2?.wordGoal).toBe(2500)
    expect((await db.events.get(ev2aId))?.status).toBe('draft')
    expect((await db.events.get(ev2bId))?.status).toBe('revised')

    // Sparse snapshots: ev2b carried forward unchanged, so only ev2a wrote person records.
    expect(await db.characterSnapshots.where('eventId').equals(ev2aId).count()).toBe(2)
    expect(await db.characterSnapshots.where('eventId').equals(ev2bId).count()).toBe(0)

    // Custody: single clean hand-off at ev2a (Bob holds key, Alice does not), no copy at ev2b.
    expect(await custodyOf(world.id, key.id, ev2aId)).toEqual({ holderId: bob.id, placeId: null })
    expect(await inventoryOf(world.id, alice.id, ev2aId)).toEqual([])
    expect(await inventoryOf(world.id, bob.id, ev2bId)).toEqual([key.id])
    expect(await db.itemCustody.where('eventId').equals(ev2aId).count()).toBe(1)
    expect(await db.itemCustody.where('eventId').equals(ev2bId).count()).toBe(0)

    // Relationship snapshot deduplicated across ev2a -> ev2b.
    expect(await db.relationshipSnapshots.where('eventId').equals(ev2aId).count()).toBe(1)
    expect(await db.relationshipSnapshots.where('eventId').equals(ev2bId).count()).toBe(0)

    // Top of Undo stack is the named AI import group.
    const head = await pendingUndo(world.id)
    expect(head.length).toBeGreaterThan(1)
    expect(head[0].groupLabel).toBe('Imported Ch. 2 — “The Crossing”')

    // 1st Undo reverses the ENTIRE AI chapter import cleanly.
    await undoLast(world.id)
    expect(await db.chapters.get(ch2Id)).toBeUndefined()
    expect(await db.events.where('chapterId').equals(ch2Id).count()).toBe(0)
    expect(await db.characterSnapshots.where('eventId').anyOf([ev2aId, ev2bId]).count()).toBe(0)
    expect(await db.itemCustody.where('eventId').anyOf([ev2aId, ev2bId]).count()).toBe(0)
    expect(await db.relationshipSnapshots.where('eventId').anyOf([ev2aId, ev2bId]).count()).toBe(0)
    // Prior edit is STILL intact!
    expect((await db.characters.get(alice.id))?.description).toBe('Keeper of the gate')

    // 2nd Undo reverses the edit made BEFORE the AI import (proving journal was NOT wiped!).
    await undoLast(world.id)
    expect((await db.characters.get(alice.id))?.description).toBe('')

    // Redo twice brings back both the prior edit and the entire AI chapter import.
    await redoLast(world.id)
    expect((await db.characters.get(alice.id))?.description).toBe('Keeper of the gate')
    await redoLast(world.id)
    expect((await db.chapters.get(ch2Id))?.title).toBe('The Crossing')
    expect(await db.events.where('chapterId').equals(ch2Id).count()).toBe(2)
    expect(await custodyOf(world.id, key.id, ev2aId)).toEqual({ holderId: bob.id, placeId: null })
    expect(await db.relationshipSnapshots.where('eventId').equals(ev2aId).count()).toBe(1)
  })

  it('updates an existing chapter via journalled singles and Undo restores previous title, scenes, prose, snapshots, custody, and bounded goals', async () => {
    const { world, tl, alice, bob, key, rel, ch1, e1 } = await seedWorld()
    const goal = await createCharacterGoal({
      worldId: world.id,
      characterId: alice.id,
      type: 'want',
      text: 'Guard the gate',
      startEventId: e1.id,
      endEventId: e1.id,
    })

    const now = Date.now()
    const newEvId = 'ai-ev-1-new'
    const payload: ChapterAIImportData = {
      chapter: {
        id: ch1.id,
        worldId: world.id,
        timelineId: tl.id,
        number: 1,
        title: 'Rewritten Dawn',
        synopsis: 'A fresh opening.',
        notes: '',
        wordGoal: null,
        createdAt: now,
        updatedAt: now,
      },
      events: [
        {
          id: newEvId,
          worldId: world.id,
          chapterId: ch1.id,
          timelineId: tl.id,
          title: 'The Courtyard',
          description: 'Bob already has the key.',
          locationMarkerId: null,
          involvedCharacterIds: [bob.id],
          mentionedCharacterIds: [],
          involvedItemIds: [key.id],
          tags: [],
          sortOrder: 0,
          travelDays: null,
          inWorldTime: null,
          tension: 2,
          structureBeat: 'hook',
          status: 'draft',
          povCharacterId: null,
          isFlashback: false,
          threadIds: [],
          createdAt: now,
          updatedAt: now,
        },
      ],
      characterSnapshots: [
        {
          id: 'snap-b-new', worldId: world.id, characterId: bob.id, eventId: newEvId,
          isAlive: true, currentLocationMarkerId: null, currentMapLayerId: null,
          inventoryItemIds: [key.id], inventoryNotes: '', statusNotes: 'Starts with key', travelModeId: null,
          createdAt: now, updatedAt: now,
        },
      ],
      relationshipSnapshots: [],
    }

    await applyChapterAIImport(payload, true)

    // Updated state is live, and the bounded goal's scene pointers were cleared rather than left dangling.
    expect((await db.chapters.get(ch1.id))?.title).toBe('Rewritten Dawn')
    expect(await db.events.get(e1.id)).toBeUndefined()
    expect((await db.events.get(newEvId))?.title).toBe('The Courtyard')
    expect(await custodyOf(world.id, key.id, newEvId)).toEqual({ holderId: bob.id, placeId: null })
    expect((await db.characterGoals.get(goal.id))?.startEventId).toBeNull()
    expect((await db.characterGoals.get(goal.id))?.endEventId).toBeNull()
    expect((await pendingUndo(world.id))[0].groupLabel).toBe('Updated Ch. 1 — “Rewritten Dawn”')

    // Single Undo restores previous chapter, old scene, old prose, old snapshots, old custody, old relationship snapshot, AND bounded goal pointers.
    await undoLast(world.id)
    expect((await db.chapters.get(ch1.id))?.title).toBe('Opening')
    expect((await db.events.get(e1.id))?.title).toBe('The Gate')
    expect(await db.events.get(newEvId)).toBeUndefined()
    expect((await db.sceneTexts.where('eventId').equals(e1.id).first())?.text).toBe('The iron gate groaned open.')
    expect(await custodyOf(world.id, key.id, e1.id)).toEqual({ holderId: alice.id, placeId: null })
    expect(await db.characterSnapshots.where('eventId').equals(e1.id).count()).toBe(2)
    expect(await db.relationshipSnapshots.where('relationshipId').equals(rel.id).count()).toBe(1)
    expect((await db.characterGoals.get(goal.id))?.startEventId).toBe(e1.id)
    expect((await db.characterGoals.get(goal.id))?.endEventId).toBe(e1.id)

    // Redo re-applies the AI rewrite cleanly (and clears the goal bounds again).
    await redoLast(world.id)
    expect((await db.chapters.get(ch1.id))?.title).toBe('Rewritten Dawn')
    expect(await db.events.get(e1.id)).toBeUndefined()
    expect((await db.events.get(newEvId))?.title).toBe('The Courtyard')
    expect((await db.characterGoals.get(goal.id))?.startEventId).toBeNull()
    expect((await db.characterGoals.get(goal.id))?.endEventId).toBeNull()
  })

  it('an entry says only what it gives: a note, an item or a place left out stays as it was', async () => {
    const { world, tl, alice, bob, key, e1 } = await seedWorld()
    const keep = await createLocationMarker({ worldId: world.id, mapLayerId: null, name: 'Keep', description: '', iconType: 'building' })
    await sayPerson(world.id, alice.id, e1.id, { currentLocationMarkerId: keep.id, currentMapLayerId: null })
    const now = Date.now()
    const ev = (id: string, sortOrder: number) => ({
      id, worldId: world.id, chapterId: 'ch-2', timelineId: tl.id, title: id, description: '',
      locationMarkerId: null, involvedCharacterIds: [alice.id, bob.id], mentionedCharacterIds: [], involvedItemIds: [],
      tags: [], sortOrder, travelDays: null, inWorldTime: null, tension: null, structureBeat: null, status: 'draft',
      povCharacterId: null, isFlashback: false, threadIds: [], createdAt: now, updatedAt: now,
    }) as WorldEvent
    await applyChapterAIImport({
      chapter: { id: 'ch-2', worldId: world.id, timelineId: tl.id, number: 2, title: 'Two', synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now } as Chapter,
      events: [ev('ev-a', 0)],
      characterSnapshots: [
        // As the old prompt wrote every entry: a null place where unknown, empty notes, no inventory.
        { id: 's1', worldId: world.id, characterId: alice.id, eventId: 'ev-a', isAlive: true, currentLocationMarkerId: null, currentMapLayerId: null, statusNotes: '', inventoryNotes: '' } as unknown as CharacterSnapshot,
        // A change: Bob's note.
        { id: 's2', worldId: world.id, characterId: bob.id, eventId: 'ev-a', statusNotes: 'Crossing' } as unknown as CharacterSnapshot,
      ],
    }, false)

    const story = storyOf(await db.events.where('worldId').equals(world.id).toArray(), await db.chapters.where('worldId').equals(world.id).toArray(), [tl])
    const records = (await db.characterSnapshots.where('worldId').equals(world.id).toArray()) as PersonRecord[]
    const alicesAt = personAtScene(records.filter((r) => r.characterId === alice.id), 'ev-a', story)
    expect(alicesAt?.statusNotes).toBe('Carrying the key')
    expect(alicesAt?.currentLocationMarkerId).toBe(keep.id)
    expect(await inventoryOf(world.id, alice.id, 'ev-a')).toEqual([key.id])
    expect(personAtScene(records.filter((r) => r.characterId === bob.id), 'ev-a', story)?.statusNotes).toBe('Crossing')
  })
})

