import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/database'
import { createCharacter } from '@/db/hooks/useCharacters'
import { pinSpeechTurn, setWorldDialogueStyle, unpinSpeechTurn } from '@/db/hooks/useSpeech'
import { createChapter, createEvent, createTimeline } from '@/db/hooks/useTimeline'
import { createWorld } from '@/db/hooks/useWorlds'
import { plainScene } from '@/lib/proseChecks/text'
import { extractDialogueSpans } from '@/lib/dialogue'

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
  const ev = await createEvent({
    worldId: world.id,
    chapterId: ch.id,
    timelineId: tl.id,
    title: 'Scene',
    description: '',
    locationMarkerId: null,
    involvedCharacterIds: [],
    involvedItemIds: [],
    tags: [],
    sortOrder: 0,
  })
  const ana = await createCharacter({ worldId: world.id, name: 'Ana', description: '' })
  const bruno = await createCharacter({ worldId: world.id, name: 'Bruno', description: '' })
  return { world, ev, ana, bruno }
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

  it('persists dialogueStyle on the world and clears it when reset to auto', async () => {
    const { world } = await seed()
    await setWorldDialogueStyle(world.id, 'dash')
    expect((await db.worlds.get(world.id))?.dialogueStyle).toBe('dash')

    await setWorldDialogueStyle(world.id, 'auto')
    expect((await db.worlds.get(world.id))?.dialogueStyle).toBeUndefined()
  })
})
