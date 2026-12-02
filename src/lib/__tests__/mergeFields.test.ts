import { describe, it, expect } from 'vitest'
import { changedBy, mergeRecords, sameRecord, sameValue } from '@/lib/mergeFields'
import type { WorldEvent } from '@/types'

/**
 * Merging two copies of a world that were edited apart.
 *
 * The rule the whole file turns on: a `.pwk` carries no record of *what* each
 * side changed, only the state each side ended up in. So a scalar that differs
 * is a genuine conflict — one of the two has to win, and the newer write does.
 * A set-like field is different: additions and removals commute, so both sides'
 * changes can be kept without choosing between them.
 */

const event = (over: Partial<WorldEvent> = {}): WorldEvent => ({
  id: 'ev-1',
  worldId: 'w1',
  chapterId: 'ch-1',
  title: 'The Meeting',
  description: '',
  sortOrder: 1,
  involvedCharacterIds: [],
  mentionedCharacterIds: [],
  involvedItemIds: [],
  tags: [],
  threadIds: [],
  povCharacterId: null,
  locationMarkerId: null,
  status: 'draft',
  createdAt: 1_000,
  updatedAt: 1_000,
  ...over,
} as WorldEvent)

describe('mergeRecords', () => {
  it('keeps both sides when each adds to a set', () => {
    // The case that matters most: two people add a different character to the
    // same scene's cast. Neither addition contradicts the other.
    const local = event({ involvedCharacterIds: ['c-ana'], updatedAt: 2_000 })
    const incoming = event({ involvedCharacterIds: ['c-bo'], updatedAt: 3_000 })

    const { record } = mergeRecords(local, incoming)
    expect(record.involvedCharacterIds.sort()).toEqual(['c-ana', 'c-bo'])
  })

  it('unions tags rather than replacing the array', () => {
    const local = event({ tags: ['heist', 'night'], updatedAt: 2_000 })
    const incoming = event({ tags: ['heist', 'rain'], updatedAt: 1_000 })

    const { record } = mergeRecords(local, incoming)
    expect(record.tags.sort()).toEqual(['heist', 'night', 'rain'])
  })

  it('preserves the order each side already had, newcomers last', () => {
    // Cast order is meaningful — it drives who reads as the focus of a scene —
    // so a merge must not reshuffle what either side deliberately arranged.
    const local = event({ involvedCharacterIds: ['c-ana', 'c-bo'], updatedAt: 2_000 })
    const incoming = event({ involvedCharacterIds: ['c-bo', 'c-cy'], updatedAt: 3_000 })

    const { record } = mergeRecords(local, incoming)
    expect(record.involvedCharacterIds).toEqual(['c-ana', 'c-bo', 'c-cy'])
  })

  it('gives a differing scalar to whichever side wrote last', () => {
    const local = event({ title: 'The Meeting', updatedAt: 2_000 })
    const incoming = event({ title: 'The Reckoning', updatedAt: 3_000 })

    const { record } = mergeRecords(local, incoming)
    expect(record.title).toBe('The Reckoning')
  })

  it('keeps the local scalar when local wrote last', () => {
    const local = event({ title: 'The Meeting', updatedAt: 4_000 })
    const incoming = event({ title: 'The Reckoning', updatedAt: 3_000 })

    const { record } = mergeRecords(local, incoming)
    expect(record.title).toBe('The Meeting')
  })

  it('reports a scalar that both sides changed, so it can be shown rather than silently dropped', () => {
    const local = event({ title: 'The Meeting', description: 'Rain.', updatedAt: 2_000 })
    const incoming = event({ title: 'The Reckoning', description: 'Rain.', updatedAt: 3_000 })

    const { conflicts } = mergeRecords(local, incoming)
    expect(conflicts).toEqual([
      { field: 'title', local: 'The Meeting', incoming: 'The Reckoning', kept: 'incoming' },
    ])
  })

  it('reports nothing when the two copies agree', () => {
    const { conflicts, record } = mergeRecords(event(), event())
    expect(conflicts).toEqual([])
    expect(record).toEqual(event())
  })

  it('lets an explicit preference overrule the timestamp', () => {
    // Once someone has been shown both versions, their answer beats a clock —
    // which is the whole reason for showing them.
    const local = event({ title: 'The Meeting', updatedAt: 2_000 })
    const incoming = event({ title: 'The Reckoning', updatedAt: 9_000 })

    expect(mergeRecords(local, incoming, 'newer').record.title).toBe('The Reckoning')
    expect(mergeRecords(local, incoming, 'local').record.title).toBe('The Meeting')
    expect(mergeRecords(local, incoming, 'incoming').record.title).toBe('The Reckoning')
  })

  it('reports which side a preference took, not which the clock would have', () => {
    const local = event({ title: 'The Meeting', updatedAt: 2_000 })
    const incoming = event({ title: 'The Reckoning', updatedAt: 9_000 })

    const { conflicts } = mergeRecords(local, incoming, 'local')
    expect(conflicts).toEqual([
      { field: 'title', local: 'The Meeting', incoming: 'The Reckoning', kept: 'local' },
    ])
  })

  it('still unions sets whatever the preference says', () => {
    // A union is not a choice between two versions, so there is nothing for a
    // preference to settle — picking "keep mine" must not throw away a tag
    // somebody else added.
    const local = event({ tags: ['heist'], updatedAt: 9_000 })
    const incoming = event({ tags: ['rain'], updatedAt: 1_000 })

    for (const prefer of ['newer', 'local', 'incoming'] as const) {
      expect(mergeRecords(local, incoming, prefer).record.tags.sort()).toEqual(['heist', 'rain'])
    }
  })

  it('does not lose a set edit to a scalar edit made later elsewhere', () => {
    // The shipped behaviour this replaces took the whole newer record, so the
    // local cast addition vanished because someone else retitled the scene.
    const local = event({ involvedCharacterIds: ['c-ana'], updatedAt: 2_000 })
    const incoming = event({ title: 'The Reckoning', updatedAt: 9_000 })

    const { record } = mergeRecords(local, incoming)
    expect(record.title).toBe('The Reckoning')
    expect(record.involvedCharacterIds).toEqual(['c-ana'])
  })
})

describe('a difference that is not one (UX-6-8)', () => {
  it('an object or a list of them, read back from a file, is the same as before', () => {
    const changes = [{ name: 'Count Dracula', fromEventId: 'e-12' }]
    const local = { ...event(), nameChanges: changes } as WorldEvent
    const incoming = JSON.parse(JSON.stringify(local)) as WorldEvent
    expect(mergeRecords(local, incoming).conflicts).toEqual([])
    expect(sameValue(changes, JSON.parse(JSON.stringify(changes)))).toBe(true)
  })

  it('a field set to nothing is the same as one not there, and a deep difference is still one', () => {
    expect(sameValue({ a: 1, b: undefined }, { a: 1 })).toBe(true)
    expect(sameValue({ a: { b: [1, 2] } }, { a: { b: [1, 3] } })).toBe(false)
    expect(sameValue([1, 2], [2, 1])).toBe(false)
    expect(sameValue({ a: 1 }, [1])).toBe(false)
  })

  it('how often a record was written is bookkeeping, not a choice to offer', () => {
    const local = { ...event({ updatedAt: 2_000 }), version: 1 } as WorldEvent
    const incoming = { ...event({ updatedAt: 3_000 }), version: 2 } as WorldEvent
    const { record, conflicts } = mergeRecords(local, incoming)
    expect(conflicts).toEqual([])
    expect((record as unknown as { version: number }).version).toBe(2)
    expect(sameRecord(local, incoming)).toBe(true)
  })
})

describe('who changed a record since the copies last agreed', () => {
  const base = 5_000

  it('a record this device has not written since is the folder copy’s change, and the other way round', () => {
    expect(changedBy(event({ updatedAt: 4_000 }), event({ updatedAt: 9_000 }), base)).toBe('incoming')
    expect(changedBy(event({ updatedAt: 9_000 }), event({ updatedAt: 4_000 }), base)).toBe('local')
    expect(changedBy(event({ updatedAt: 9_000 }), event({ updatedAt: 8_000 }), base)).toBe('both')
  })

  it('without a base, or a time, nobody can tell', () => {
    expect(changedBy(event({ updatedAt: 4_000 }), event({ updatedAt: 9_000 }))).toBe('unknown')
    expect(changedBy({ id: 'x' }, { id: 'x', updatedAt: 9_000 }, base)).toBe('unknown')
  })

  it('a change one copy made is taken whole, whatever is preferred, and is no conflict', () => {
    const local = event({ description: 'as it was', tags: ['a', 'b'], updatedAt: 4_000 })
    const incoming = event({ description: 'theirs', tags: ['a'], updatedAt: 9_000 })
    for (const prefer of ['newer', 'local', 'incoming'] as const) {
      const { record, conflicts } = mergeRecords(local, incoming, prefer, 'incoming')
      expect(conflicts).toEqual([])
      expect(record.description).toBe('theirs')
      // A union would have put back the tag the folder's copy took off.
      expect(record.tags).toEqual(['a'])
    }
    const mine = mergeRecords(event({ title: 'Mine', updatedAt: 9_000 }), event({ updatedAt: 4_000 }), 'incoming', 'local')
    expect(mine.record.title).toBe('Mine')
    expect(mine.record.updatedAt).toBe(9_000)
  })

  it('a record both changed is still a conflict, decided as before', () => {
    const { record, conflicts } = mergeRecords(event({ title: 'Mine', updatedAt: 9_000 }), event({ title: 'Theirs', updatedAt: 8_000 }), 'newer', 'both')
    expect(record.title).toBe('Mine')
    expect(conflicts.map((c) => c.field)).toEqual(['title'])
  })
})
