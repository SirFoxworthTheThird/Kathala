import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { db } from '@/db/database'
import { createWorld } from '@/db/hooks/useWorlds'
import { createTimeline, createChapter, createEvent } from '@/db/hooks/useTimeline'
import { recordMention, createHeaderPlace } from '@/db/hooks/useMentions'
import { createMapLayer } from '@/db/hooks/useMapLayers'
import { createLocationMarker } from '@/db/hooks/useLocationMarkers'
import type { MapLayer } from '@/types'

/**
 * What the "@" picker writes, against the real hooks: the scene card's draft and
 * the Manuscript's Page both go through `recordMention`, so this is the one
 * place its claims are pinned.
 */

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterAll(async () => {
  await db.delete()
})

async function seed(scene: { involved?: string[]; mentioned?: string[]; place?: string | null } = {}) {
  const world = await createWorld({ name: 'W', description: '' })
  const tl = await createTimeline({ worldId: world.id, name: 'Main', description: '', color: '#fff' })
  const ch = await createChapter({ worldId: world.id, timelineId: tl.id, number: 1, title: 'One', synopsis: '' })
  const e = await createEvent({
    worldId: world.id, chapterId: ch.id, timelineId: tl.id, title: 'The quay', description: '',
    locationMarkerId: scene.place ?? null, involvedCharacterIds: scene.involved ?? [], involvedItemIds: [],
    tags: [], sortOrder: 1, status: 'draft',
  })
  if (scene.mentioned) await db.events.update(e.id, { mentionedCharacterIds: scene.mentioned })
  return { worldId: world.id, eventId: e.id }
}
const none = { markers: [], mapLayers: [] }
const scene = async (id: string) => (await db.events.get(id))!

describe('recording what "@" named', () => {
  it('@ on a character records them as mentioned, once', async () => {
    const { eventId } = await seed()
    const marn = { type: 'existing', kind: 'character', id: 'marn', name: 'Marn', insert: 'Marn' } as const
    await recordMention(eventId, marn, 'mention', none)
    await recordMention(eventId, marn, 'mention', none)
    const e = await scene(eventId)
    expect(e.mentionedCharacterIds).toEqual(['marn'])
    expect(e.involvedCharacterIds).toEqual([])
  })

  it('but not someone already in the room: that is the stronger claim', async () => {
    const { eventId } = await seed({ involved: ['marn'] })
    await recordMention(eventId, { type: 'existing', kind: 'character', id: 'marn', name: 'Marn', insert: 'Marn' }, 'mention', none)
    expect((await scene(eventId)).mentionedCharacterIds ?? []).toEqual([])
  })

  it('@@ puts a character in the room and takes them off the mentioned list, in one write', async () => {
    const { eventId } = await seed({ mentioned: ['marn', 'vey'] })
    await recordMention(eventId, { type: 'existing', kind: 'character', id: 'marn', name: 'Marn', insert: 'Marn' }, 'present', none)
    const e = await scene(eventId)
    expect(e.involvedCharacterIds).toEqual(['marn'])
    expect(e.mentionedCharacterIds).toEqual(['vey'])
  })

  it('a new character is made, and mentioned', async () => {
    const { worldId, eventId } = await seed()
    await recordMention(eventId, { type: 'create', kind: 'character', name: 'Wenmere' }, 'mention', none)
    const made = (await db.characters.where('worldId').equals(worldId).toArray()).find((c) => c.name === 'Wenmere')
    expect(made).toBeDefined()
    expect((await scene(eventId)).mentionedCharacterIds).toEqual([made!.id])
  })

  it('an item, new or not, goes with the scene', async () => {
    const { worldId, eventId } = await seed()
    await recordMention(eventId, { type: 'existing', kind: 'item', id: 'knife', name: 'Knife', insert: 'Knife' }, 'mention', none)
    await recordMention(eventId, { type: 'create', kind: 'item', name: 'Ledger' }, 'mention', none)
    const ledger = (await db.items.where('worldId').equals(worldId).toArray()).find((i) => i.name === 'Ledger')
    expect((await scene(eventId)).involvedItemIds).toEqual(['knife', ledger!.id])
  })

  it('a place sets the scene’s setting only when it has none', async () => {
    const empty = await seed()
    await recordMention(empty.eventId, { type: 'existing', kind: 'location', id: 'quay', name: 'Quay', insert: 'Quay' }, 'mention', none)
    expect((await scene(empty.eventId)).locationMarkerId).toBe('quay')
    const set = await seed({ place: 'court' })
    await recordMention(set.eventId, { type: 'existing', kind: 'location', id: 'quay', name: 'Quay', insert: 'Quay' }, 'mention', none)
    expect((await scene(set.eventId)).locationMarkerId).toBe('court')
  })

  it('a new place goes at the centre of the first map, or on none when there is no map', async () => {
    const { worldId, eventId } = await seed()
    const layer = { id: 'm1', imageWidth: 400, imageHeight: 200 } as MapLayer
    await recordMention(eventId, { type: 'create', kind: 'location', name: 'The Ossuary' }, 'mention', { markers: [], mapLayers: [layer] })
    const made = (await db.locationMarkers.where('worldId').equals(worldId).toArray()).find((m) => m.name === 'The Ossuary')!
    expect([made.mapLayerId, made.x, made.y]).toEqual(['m1', 200, 100])
    expect((await scene(eventId)).locationMarkerId).toBe(made.id)

    const bare = await seed()
    await recordMention(bare.eventId, { type: 'create', kind: 'location', name: 'The Kitchen' }, 'mention', none)
    const kitchen = (await db.locationMarkers.toArray()).find((m) => m.name === 'The Kitchen')!
    expect(kitchen.mapLayerId).toBeNull()
  })

  it('a caller’s own mention is used in place of the scene’s', async () => {
    const { eventId } = await seed()
    const asked: string[] = []
    await recordMention(eventId, { type: 'existing', kind: 'character', id: 'marn', name: 'Marn', insert: 'Marn' }, 'mention',
      { ...none, mention: (id) => { asked.push(id) } })
    expect(asked).toEqual(['marn'])
    expect((await scene(eventId)).mentionedCharacterIds ?? []).toEqual([])
  })

  it('@@ on a scene with a setting records the character snapshot at that place, in one undo group', async () => {
    const { worldId, eventId } = await seed()
    const layer = await createMapLayer({
      worldId, parentMapId: null, name: 'City', description: '', imageId: 'img',
      imageWidth: 1000, imageHeight: 800, scalePixelsPerUnit: null, scaleUnit: null,
    })
    const quay = await createLocationMarker({ worldId, name: 'Quay', description: '', iconType: 'landmark', mapLayerId: layer.id })
    await db.events.update(eventId, { locationMarkerId: quay.id })

    // Plain @ mention does NOT place the character there.
    await recordMention(eventId, { type: 'existing', kind: 'character', id: 'marn', name: 'Marn', insert: 'Marn' }, 'mention', none)
    expect(await db.characterSnapshots.where('eventId').equals(eventId).count()).toBe(0)

    // @@ (present) places an existing character at the scene's setting.
    await recordMention(eventId, { type: 'existing', kind: 'character', id: 'marn', name: 'Marn', insert: 'Marn' }, 'present', none)
    const marnSnap = await db.characterSnapshots.where('[characterId+eventId]').equals(['marn', eventId]).first()
    expect(marnSnap).toMatchObject({ currentLocationMarkerId: quay.id, currentMapLayerId: layer.id })

    // Both the scene cast update and snapshot share one undo group.
    const ops = (await db.operations.orderBy('seq').toArray()).slice(-2)
    expect(ops).toHaveLength(2)
    expect(ops[0].groupId).toBeTruthy()
    expect(ops[0].groupId).toBe(ops[1].groupId)

    // Creating a new character as present also places them at the scene's setting.
    const made = await recordMention(eventId, { type: 'create', kind: 'character', name: 'Sable' }, 'present', none)
    expect(made).not.toBeNull()
    const sableSnap = await db.characterSnapshots.where('[characterId+eventId]').equals([made!.id, eventId]).first()
    expect(sableSnap).toMatchObject({ currentLocationMarkerId: quay.id, currentMapLayerId: layer.id })

    // Header-line autocomplete passes place: false so :phone / :dead elsewhere modifiers can still be typed before leaving the line.
    await recordMention(eventId, { type: 'existing', kind: 'character', id: 'edmund', name: 'Edmund', insert: 'Edmund' }, 'present', { ...none, place: false })
    expect(await db.characterSnapshots.where('[characterId+eventId]').equals(['edmund', eventId]).first()).toBeUndefined()
  })

  it('@ on an existing or new place records already-present cast snapshots at that place', async () => {
    const { worldId, eventId } = await seed({ involved: ['marn'] })
    const quay = await createLocationMarker({ worldId, name: 'Quay', description: '', iconType: 'landmark', mapLayerId: null })
    await recordMention(eventId, { type: 'existing', kind: 'location', id: quay.id, name: 'Quay', insert: 'Quay' }, 'mention', none)
    expect(await db.characterSnapshots.where('[characterId+eventId]').equals(['marn', eventId]).first())
      .toMatchObject({ currentLocationMarkerId: quay.id, currentMapLayerId: null })

    const second = await seed({ involved: ['vey'] })
    await recordMention(second.eventId, { type: 'create', kind: 'location', name: 'The Foundry' }, 'mention', none)
    const foundry = (await db.locationMarkers.where('worldId').equals(second.worldId).toArray()).find((m) => m.name === 'The Foundry')!
    expect(await db.characterSnapshots.where('[characterId+eventId]').equals(['vey', second.eventId]).first())
      .toMatchObject({ currentLocationMarkerId: foundry.id, currentMapLayerId: null })
  })
})

describe('a place the scene header names, made from its warning', () => {
  it('is made without a map, as typed, and the scene is set there', async () => {
    const { worldId, eventId } = await seed()
    // A world with a map: the header's place still is not put on it.
    await createMapLayer({
      worldId, parentMapId: null, name: 'The Coast', description: '', imageId: 'img',
      imageWidth: 1000, imageHeight: 800, scalePixelsPerUnit: null, scaleUnit: null,
    })
    const id = await createHeaderPlace(eventId, '  The Salt Kitchen ')
    const place = (await db.locationMarkers.get(id))!
    expect(place).toMatchObject({ worldId, name: 'The Salt Kitchen', mapLayerId: null })
    expect((await scene(eventId)).locationMarkerId).toBe(id)
  })

  it('replaces the setting the scene had: the header said where it happens', async () => {
    const { worldId, eventId } = await seed()
    const quay = await createLocationMarker({ worldId, name: 'The Quay', description: '', iconType: 'landmark', mapLayerId: null })
    await db.events.update(eventId, { locationMarkerId: quay.id })
    const id = await createHeaderPlace(eventId, 'The Salt Kitchen')
    expect(id).not.toBe(quay.id)
    expect((await scene(eventId)).locationMarkerId).toBe(id)
  })

  it('is made once: a second press, or a differently-cased name, finds the first', async () => {
    const { worldId, eventId } = await seed()
    const first = await createHeaderPlace(eventId, 'The Salt Kitchen')
    const again = await createHeaderPlace(eventId, 'the salt kitchen')
    expect(again).toBe(first)
    expect(await db.locationMarkers.where('worldId').equals(worldId).count()).toBe(1)
  })
})
