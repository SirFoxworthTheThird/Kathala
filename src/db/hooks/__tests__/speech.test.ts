import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/database'
import { createCharacter } from '@/db/hooks/useCharacters'
import { setSceneText } from '@/db/hooks/useManuscript'
import { joinWithNext, splitScene } from '@/db/hooks/useSceneStructure'
import { pinSpeechTurn, setWorldDialogueStyle, unpinSpeechTurn } from '@/db/hooks/useSpeech'
import { createChapter, createEvent, createTimeline } from '@/db/hooks/useTimeline'
import { createWorld } from '@/db/hooks/useWorlds'
import { extractDialogueSpans } from '@/lib/dialogue'
import { plainScene } from '@/lib/proseChecks/text'
import { attributeSceneSpeech } from '@/lib/speech'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterAll(async () => {
  await db.delete()
})

async function seed() {
  const world = await createWorld({ name: 'Speech DB World', description: '' })
  const tl = await createTimeline({ worldId: world.id, name: 'Main', description: '', color: '#fff' })
  const ch = await createChapter({ worldId: world.id, timelineId: tl.id, number: 1, title: 'One', synopsis: '' })
  const ana = await createCharacter({ worldId: world.id, name: 'Ana', description: '' })
  const bruno = await createCharacter({ worldId: world.id, name: 'Bruno', description: '' })
  const carla = await createCharacter({ worldId: world.id, name: 'Carla', description: '' })
  const ev = await createEvent({
    worldId: world.id,
    chapterId: ch.id,
    timelineId: tl.id,
    title: 'Scene',
    description: '',
    locationMarkerId: null,
    involvedCharacterIds: [ana.id, bruno.id, carla.id],
    involvedItemIds: [],
    tags: [],
    sortOrder: 0,
  })
  return { world, ev, ana, bruno, carla }
}

describe('speech persistence hooks', () => {
  it('pins, updates without duplicating, marks non-dialogue, and unpins a spoken turn', async () => {
    const { ev, ana, bruno } = await seed()
    const plain = plainScene('— Talvez amanhã — disse ele.')
    const span = extractDialogueSpans(plain)[0]

    const pin1 = await pinSpeechTurn({
      eventId: ev.id,
      plainText: plain.text,
      start: span.start,
      end: span.end,
      speakerId: ana.id,
    })
    expect(pin1).not.toBeNull()
    expect((await db.events.get(ev.id))?.speechPins).toHaveLength(1)

    // Re-pinning the same line updates the pin in place rather than accumulating duplicates.
    const pin2 = await pinSpeechTurn({
      eventId: ev.id,
      plainText: plain.text,
      start: span.start,
      end: span.end,
      speakerId: bruno.id,
      existingPinId: pin1!.id,
    })
    expect(pin2?.id).toBe(pin1!.id)
    const afterUpdate = (await db.events.get(ev.id))?.speechPins ?? []
    expect(afterUpdate).toHaveLength(1)
    expect(afterUpdate[0].speakerId).toBe(bruno.id)

    // Marking as non-dialogue stores speakerId: null.
    await pinSpeechTurn({
      eventId: ev.id,
      plainText: plain.text,
      start: span.start,
      end: span.end,
      speakerId: null,
      existingPinId: pin1!.id,
    })
    expect((await db.events.get(ev.id))?.speechPins?.[0].speakerId).toBeNull()

    // Unpinning removes the pin and clears the field cleanly.
    await unpinSpeechTurn(ev.id, pin1!.id)
    expect((await db.events.get(ev.id))?.speechPins).toBeUndefined()
  })

  it('preserves speechPins across splitScene and joinWithNext', async () => {
    const { world, ev, ana, bruno, carla } = await seed()
    const headProse = '“First ambiguous line,” he murmured.'
    const tailProse = '“Second ambiguous line,” she whispered.'
    const fullProse = `${headProse}\n\n${tailProse}`
    await setSceneText(world.id, ev.id, fullProse)

    const plain = plainScene(fullProse)
    const spans = extractDialogueSpans(plain)
    await pinSpeechTurn({
      eventId: ev.id,
      plainText: plain.text,
      start: spans[0].start,
      end: spans[0].end,
      speakerId: ana.id,
    })
    await pinSpeechTurn({
      eventId: ev.id,
      plainText: plain.text,
      start: spans[1].start,
      end: spans[1].end,
      speakerId: null, // Not dialogue
    })

    // Split between the two paragraphs: first pin stays on ev, second pin moves to created.
    const splitAt = headProse.length + 2
    const created = await splitScene(ev.id, splitAt, 'Second half')
    expect(created).toBeDefined()

    const firstAfterSplit = (await db.events.get(ev.id))!
    const secondAfterSplit = (await db.events.get(created!.id))!
    expect(firstAfterSplit.speechPins).toHaveLength(1)
    expect(firstAfterSplit.speechPins![0].speakerId).toBe(ana.id)
    expect(secondAfterSplit.speechPins).toHaveLength(1)
    expect(secondAfterSplit.speechPins![0].speakerId).toBeNull()

    const firstRes = attributeSceneSpeech({ event: firstAfterSplit, prose: headProse, characters: [ana, bruno, carla] })
    const secondRes = attributeSceneSpeech({ event: secondAfterSplit, prose: tailProse, characters: [ana, bruno, carla] })
    expect(firstRes.turns[0]).toMatchObject({ speakerId: ana.id, source: 'pinned' })
    expect(secondRes.allTurns[0].excluded).toBe(true)

    // Join the two scenes back together: both pins survive on the remaining scene.
    const joinedOk = await joinWithNext(ev.id)
    expect(joinedOk).toBe(true)
    const afterJoin = (await db.events.get(ev.id))!
    expect(afterJoin.speechPins).toHaveLength(2)

    const joinedText = (await db.sceneTexts.where('eventId').equals(ev.id).first())!.text
    const joinedRes = attributeSceneSpeech({ event: afterJoin, prose: joinedText, characters: [ana, bruno, carla] })
    expect(joinedRes.allTurns).toHaveLength(2)
    expect(joinedRes.turns).toHaveLength(1)
    expect(joinedRes.turns[0]).toMatchObject({ speakerId: ana.id, source: 'pinned' })
    expect(joinedRes.allTurns[1].excluded).toBe(true)
  })

  it('persists dialogueStyle on the world and clears it when reset to auto', async () => {
    const { world } = await seed()
    await setWorldDialogueStyle(world.id, 'dash')
    expect((await db.worlds.get(world.id))?.dialogueStyle).toBe('dash')

    await setWorldDialogueStyle(world.id, 'auto')
    expect((await db.worlds.get(world.id))?.dialogueStyle).toBeUndefined()
  })
})
