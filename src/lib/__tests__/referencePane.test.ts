import { beforeEach, describe, expect, it } from 'vitest'
import { compareByPosition } from '@/lib/fractionalOrder'
import {
  coerceReferenceByWorld,
  orderReferenceCharacters,
  orderReferenceLore,
  orderReferenceScenes,
  resolveReferenceTarget,
} from '@/lib/referencePane'
import { useAppStore } from '@/store'

const ch = (id: string, number: number, timelineId = 'tl-1', title = `Chapter ${number}`) => ({
  id,
  number,
  timelineId,
  title,
})

const ev = (id: string, chapterId: string, sortOrder: number, timelineId = 'tl-1', title = id) => ({
  id,
  chapterId,
  timelineId,
  sortOrder,
  title,
})

describe('orderReferenceScenes', () => {
  const chapters = [ch('ch-2', 2), ch('ch-1', 1)]
  const events = [
    ev('e-2b', 'ch-2', 20),
    ev('e-1b', 'ch-1', 20),
    ev('e-1a', 'ch-1', 10),
    ev('e-2a', 'ch-2', 10),
    ev('e-orphan', 'ch-missing', 5),
  ]

  it('lifts the immediately preceding scene to index 0, even across chapter boundaries', () => {
    const ordered = orderReferenceScenes(chapters, events, 'e-2a')
    expect(ordered.map((s) => s.event.id)).toEqual(['e-1b', 'e-1a', 'e-2a', 'e-2b'])
    expect(ordered[0]).toMatchObject({ isPrevious: true, isCurrent: false })
    expect(ordered[1]).toMatchObject({ isPrevious: false, isCurrent: false })
    expect(ordered[2]).toMatchObject({ isPrevious: false, isCurrent: true })
    expect(ordered[3]).toMatchObject({ isPrevious: false, isCurrent: false })
  })

  it('keeps reading order when on the very first scene and omits orphaned events', () => {
    const ordered = orderReferenceScenes(chapters, events, 'e-1a')
    expect(ordered.map((s) => s.event.id)).toEqual(['e-1a', 'e-1b', 'e-2a', 'e-2b'])
    expect(ordered.some((s) => s.isPrevious)).toBe(false)
    expect(ordered[0].isCurrent).toBe(true)
  })

  it('respects timeline order when two timelines share a chapter number', () => {
    const timelines = [
      { id: 'tl-b', createdAt: 100, position: 1 },
      { id: 'tl-a', createdAt: 200, position: 0 },
    ]
    const multiChapters = [ch('c-b', 1, 'tl-b'), ch('c-a', 1, 'tl-a')]
    const multiEvents = [ev('e-b', 'c-b', 1, 'tl-b'), ev('e-a', 'c-a', 1, 'tl-a')]
    const ordered = orderReferenceScenes(multiChapters, multiEvents, 'e-b', timelines)
    expect(ordered.map((s) => s.event.id)).toEqual(['e-a', 'e-b'])
    expect(ordered[0].isPrevious).toBe(true)
  })

  it('uses the Page’s compareByPosition tiebreaker when scenes share a sortOrder', () => {
    const tiedChapters = [ch('ch-tied', 1)]
    const tiedEvents = [
      ev('a', 'ch-tied', 1),
      ev('next', 'ch-tied', 2),
      ev('Z', 'ch-tied', 1),
    ]
    // The Page (`draftDocument.ts`) sorts via `compareByPosition`: 'Z' < 'a' in codepoint order,
    // so reading order is Z → a → next, and the scene immediately before `next` is `a`.
    const pageOrder = [...tiedEvents].sort(compareByPosition).map((e) => e.id)
    expect(pageOrder).toEqual(['Z', 'a', 'next'])

    const ordered = orderReferenceScenes(tiedChapters, tiedEvents, 'next')
    expect(ordered.map((s) => s.event.id)).toEqual(['a', 'Z', 'next'])
    expect(ordered[0]).toMatchObject({ isPrevious: true, isCurrent: false })

    const resolved = resolveReferenceTarget(null, { scenes: ordered, characters: [], lore: [] })
    expect(resolved).toEqual({ kind: 'scene', id: 'a' })
  })

  it('returns an empty list for an empty world', () => {
    expect(orderReferenceScenes([], [], null)).toEqual([])
  })
})

describe('orderReferenceCharacters', () => {
  const cast = [
    { id: 'c-z', name: 'Zeus' },
    { id: 'c-a', name: 'Achilles' },
    { id: 'c-p', name: 'Patroclus' },
    { id: 'c-h', name: 'Hector' },
  ]

  it('lists current-scene cast alphabetically first, then remaining cast alphabetically', () => {
    const ordered = orderReferenceCharacters(cast, ['c-z', 'c-p'])
    expect(ordered.map((c) => [c.character.id, c.inCurrentScene])).toEqual([
      ['c-p', true],
      ['c-z', true],
      ['c-a', false],
      ['c-h', false],
    ])
  })

  it('sorts all characters alphabetically when nobody is in the current scene', () => {
    const ordered = orderReferenceCharacters(cast, [])
    expect(ordered.map((c) => c.character.name)).toEqual(['Achilles', 'Hector', 'Patroclus', 'Zeus'])
    expect(ordered.every((c) => !c.inCurrentScene)).toBe(true)
  })
})

describe('orderReferenceLore', () => {
  const pages = [
    { id: 'l-plain', title: 'Plain of Scamander', linkedEntityIds: ['loc-troy'], visibleFromEventId: null },
    { id: 'l-oath', title: 'Sceptre Oath', linkedEntityIds: ['c-achilles'], visibleFromEventId: null },
    { id: 'l-plague', title: 'Apollo Plague', linkedEntityIds: [], visibleFromEventId: 'e-1' },
    { id: 'l-camp', title: 'Achaean Camp', linkedEntityIds: ['loc-camp'], visibleFromEventId: null },
  ]

  it('puts lore linked to present characters, current place, or revealed at the current scene first', () => {
    const ordered = orderReferenceLore(pages, ['c-achilles'], 'e-1', 'loc-camp')
    expect(ordered.map((l) => [l.page.id, l.linkedToScene])).toEqual([
      ['l-camp', true],
      ['l-plague', true],
      ['l-oath', true],
      ['l-plain', false],
    ])
  })

  it('does not treat visibleFromEventId: null as matching currentSceneId: null', () => {
    const ordered = orderReferenceLore(pages, [], null, null)
    expect(ordered.every((l) => !l.linkedToScene)).toBe(true)
    expect(ordered.map((l) => l.page.id)).toEqual(['l-camp', 'l-plague', 'l-plain', 'l-oath'])
  })
})

describe('resolveReferenceTarget', () => {
  const chapters = [ch('ch-1', 1)]
  const events = [ev('e-1', 'ch-1', 10), ev('e-2', 'ch-1', 20), ev('e-3', 'ch-1', 30)]
  const characters = orderReferenceCharacters(
    [{ id: 'c-1', name: 'Achilles' }, { id: 'c-2', name: 'Hector' }],
    ['c-2'],
  )
  const lore = orderReferenceLore(
    [
      { id: 'l-1', title: 'Walls of Troy', linkedEntityIds: [], visibleFromEventId: null },
      { id: 'l-2', title: 'Hector’s Crest', linkedEntityIds: ['c-2'], visibleFromEventId: null },
    ],
    ['c-2'],
    'e-2',
  )

  it('keeps a valid saved target for each kind', () => {
    const scenes = orderReferenceScenes(chapters, events, 'e-2')
    const candidates = { scenes, characters, lore }
    expect(resolveReferenceTarget({ kind: 'scene', id: 'e-3' }, candidates)).toEqual({ kind: 'scene', id: 'e-3' })
    expect(resolveReferenceTarget({ kind: 'character', id: 'c-1' }, candidates)).toEqual({ kind: 'character', id: 'c-1' })
    expect(resolveReferenceTarget({ kind: 'lore', id: 'l-1' }, candidates)).toEqual({ kind: 'lore', id: 'l-1' })
  })

  it('defaults to the previous scene, or skips the current scene when on scene 1', () => {
    const onScene2 = orderReferenceScenes(chapters, events, 'e-2')
    expect(resolveReferenceTarget(null, { scenes: onScene2, characters, lore })).toEqual({ kind: 'scene', id: 'e-1' })

    const onScene1 = orderReferenceScenes(chapters, events, 'e-1')
    expect(resolveReferenceTarget(null, { scenes: onScene1, characters, lore })).toEqual({ kind: 'scene', id: 'e-2' })

    const singleScene = orderReferenceScenes(chapters, [ev('e-only', 'ch-1', 10)], 'e-only')
    expect(resolveReferenceTarget(null, { scenes: singleScene, characters: [], lore: [] })).toEqual({ kind: 'scene', id: 'e-only' })
  })

  it('falls back cleanly when a previously pinned entity was deleted or world is empty', () => {
    const scenes = orderReferenceScenes(chapters, events, 'e-2')
    const candidates = { scenes, characters, lore }

    expect(resolveReferenceTarget({ kind: 'character', id: 'c-deleted' }, candidates)).toEqual({ kind: 'character', id: 'c-2' })
    expect(resolveReferenceTarget({ kind: 'lore', id: 'l-deleted' }, candidates)).toEqual({ kind: 'lore', id: 'l-2' })
    expect(resolveReferenceTarget({ kind: 'scene', id: 'e-deleted' }, candidates)).toEqual({ kind: 'scene', id: 'e-1' })

    expect(resolveReferenceTarget({ kind: 'character', id: 'c-deleted' }, { scenes: [], characters: [], lore: [] }))
      .toEqual({ kind: 'character', id: null })
    expect(resolveReferenceTarget(undefined, { scenes: [], characters: [], lore: [] }))
      .toEqual({ kind: 'scene', id: null })
  })
})

describe('coerceReferenceByWorld', () => {
  it('keeps valid entries, normalises empty ids to null, and drops malformed data', () => {
    expect(coerceReferenceByWorld({
      'w-1': { kind: 'character', id: 'c-1' },
      'w-2': { kind: 'lore', id: null },
      'w-3': { kind: 'scene', id: '' },
      'w-bad-kind': { kind: 'map', id: 'm-1' },
      'w-bad-val': 'scene',
      'w-null': null,
      'w-arr': ['scene', 'e-1'],
    })).toEqual({
      'w-1': { kind: 'character', id: 'c-1' },
      'w-2': { kind: 'lore', id: null },
      'w-3': { kind: 'scene', id: null },
    })
    expect(coerceReferenceByWorld(null)).toEqual({})
    expect(coerceReferenceByWorld(['not', 'an', 'object'])).toEqual({})
  })
})

describe('useAppStore reference persistence', () => {
  beforeEach(() => {
    localStorage.clear()
    useAppStore.setState({
      activeWorldId: null,
      referenceByWorld: {},
      pendingReference: null,
    })
  })

  it('persists referenceByWorld per world and removes the key when cleared', () => {
    useAppStore.getState().setWorldReference('w-1', { kind: 'character', id: 'c-achilles' })
    useAppStore.getState().setWorldReference('w-2', { kind: 'lore', id: 'l-plague' })

    expect(useAppStore.getState().referenceByWorld).toEqual({
      'w-1': { kind: 'character', id: 'c-achilles' },
      'w-2': { kind: 'lore', id: 'l-plague' },
    })

    const persisted = JSON.parse(localStorage.getItem('kathala-ui') ?? '{}') as {
      state?: { referenceByWorld?: unknown; pendingReference?: unknown }
    }
    expect(persisted.state?.referenceByWorld).toEqual({
      'w-1': { kind: 'character', id: 'c-achilles' },
      'w-2': { kind: 'lore', id: 'l-plague' },
    })

    useAppStore.getState().setWorldReference('w-1', null)
    expect(useAppStore.getState().referenceByWorld).toEqual({
      'w-2': { kind: 'lore', id: 'l-plague' },
    })
  })

  it('keeps pendingReference ephemeral and clears it on world switch', () => {
    useAppStore.getState().setActiveWorldId('w-1')
    useAppStore.getState().setPendingReference({ kind: 'lore', id: 'l-oath' })
    expect(useAppStore.getState().pendingReference).toEqual({ kind: 'lore', id: 'l-oath' })

    const persisted = JSON.parse(localStorage.getItem('kathala-ui') ?? '{}') as {
      state?: { pendingReference?: unknown }
    }
    expect(persisted.state?.pendingReference).toBeUndefined()

    useAppStore.getState().setActiveWorldId('w-2')
    expect(useAppStore.getState().pendingReference).toBeNull()
  })
})
