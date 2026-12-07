import { beforeEach, describe, expect, it } from 'vitest'
import { parseSceneHeader } from '@/lib/sceneHeader'
import {
  WRAP_UP_MIN_WORDS,
  buildWrapUpHeader,
  dismissWrapUp,
  needsSceneWrapUp,
  readDismissedWrapUps,
  suggestWrapUpCharacters,
  wrapUpDismissedKey,
  type WrapUpEventShape,
} from '@/lib/sceneWrapUp'

function makeEvent(overrides: Partial<WrapUpEventShape> = {}): WrapUpEventShape {
  return {
    id: 'scene-1',
    involvedCharacterIds: [],
    remoteCharacterIds: [],
    locationMarkerId: null,
    travelDays: null,
    inWorldTime: null,
    ...overrides,
  }
}

const longProse = Array.from({ length: WRAP_UP_MIN_WORDS }, (_, i) => `word${i + 1}`).join(' ')
const shortProse = Array.from({ length: WRAP_UP_MIN_WORDS - 1 }, (_, i) => `word${i + 1}`).join(' ')

describe('needsSceneWrapUp', () => {
  it('fires for a freshly drafted scene with >= WRAP_UP_MIN_WORDS and no header, cast, place, or timing', () => {
    expect(needsSceneWrapUp({
      event: makeEvent(),
      prose: longProse,
      hasHeader: false,
      hasCastOrPlaces: true,
      dismissedIds: new Set(),
    })).toBe(true)
  })

  it('does not fire below WRAP_UP_MIN_WORDS', () => {
    expect(needsSceneWrapUp({
      event: makeEvent(),
      prose: shortProse,
      hasHeader: false,
      hasCastOrPlaces: true,
      dismissedIds: new Set(),
    })).toBe(false)
  })

  it('does not fire when the world has neither characters nor places', () => {
    expect(needsSceneWrapUp({
      event: makeEvent(),
      prose: longProse,
      hasHeader: false,
      hasCastOrPlaces: false,
      dismissedIds: new Set(),
    })).toBe(false)
  })

  it('does not fire when the scene already has a header, cast, remote cast, place, timing, or dismissal', () => {
    const base = { prose: longProse, hasHeader: false, hasCastOrPlaces: true, dismissedIds: new Set<string>() }
    expect(needsSceneWrapUp({ ...base, event: makeEvent(), hasHeader: true })).toBe(false)
    expect(needsSceneWrapUp({ ...base, event: makeEvent(), dismissedIds: new Set(['scene-1']) })).toBe(false)
    expect(needsSceneWrapUp({ ...base, event: makeEvent({ involvedCharacterIds: ['c1'] }) })).toBe(false)
    expect(needsSceneWrapUp({ ...base, event: makeEvent({ remoteCharacterIds: ['c2'] }) })).toBe(false)
    expect(needsSceneWrapUp({ ...base, event: makeEvent({ locationMarkerId: 'm1' }) })).toBe(false)
    expect(needsSceneWrapUp({ ...base, event: makeEvent({ travelDays: 1 }) })).toBe(false)
    expect(needsSceneWrapUp({ ...base, event: makeEvent({ inWorldTime: 3 }) })).toBe(false)
  })
})

describe('suggestWrapUpCharacters', () => {
  const roster = [
    { id: 'c1', name: 'Sabine Varro', aliases: ['Sabine'] },
    { id: 'c2', name: 'Ren', aliases: ['Fox'] },
    { id: 'c3', name: 'Idris Quell', aliases: [] },
  ]

  it('matches names and aliases as whole words case-insensitively and preserves roster order', () => {
    const prose = 'At dusk, idris quell waited by the pier while sabine checked the ledger.'
    expect(suggestWrapUpCharacters(prose, roster)).toEqual(['c1', 'c3'])
  })

  it('does not match partial substrings inside longer words', () => {
    const prose = 'The children gathered near the foxglove hedge before sunset.'
    expect(suggestWrapUpCharacters(prose, roster)).toEqual([])
  })

  it('ignores empty prose or single-character aliases', () => {
    expect(suggestWrapUpCharacters('   ', roster)).toEqual([])
    expect(suggestWrapUpCharacters('A quiet room.', [{ id: 'c4', name: 'A', aliases: ['X'] }])).toEqual([])
  })
})

describe('buildWrapUpHeader', () => {
  it('formats cast, place, and timing into a native header block that round-trips through parseSceneHeader', () => {
    const block = buildWrapUpHeader({
      place: 'The Kitchen',
      characters: ['Sabine Varro', 'Idris Quell'],
      when: '+2 days',
    })
    expect(block).toContain('Place: #The Kitchen')
    expect(block).toContain('Characters: @@Sabine Varro @@Idris Quell')
    expect(block).toContain('When: +2 days')

    const parsed = parseSceneHeader(block)
    expect(parsed.place).toBe('The Kitchen')
    expect(parsed.characters).toEqual(['Sabine Varro', 'Idris Quell'])
    expect(parsed.when).toBe('+2 days')
  })

  it('supports cast-only, place-only, and valid timing-only headers', () => {
    expect(parseSceneHeader(buildWrapUpHeader({ characters: ['Sabine Varro'] })).characters).toEqual(['Sabine Varro'])
    expect(parseSceneHeader(buildWrapUpHeader({ place: 'The Kitchen', characters: [] })).place).toBe('The Kitchen')
    expect(parseSceneHeader(buildWrapUpHeader({ characters: [], when: 'same day' })).when).toBe('same day')
  })

  it('returns empty string when nothing valid is entered or When-only text does not look like a time', () => {
    expect(buildWrapUpHeader({ characters: [] })).toBe('')
    expect(buildWrapUpHeader({ characters: [], when: 'sometime later' })).toBe('')
  })
})

describe('dismissed wrap-up persistence', () => {
  const worldId = 'world-wrapup-test'

  beforeEach(() => {
    localStorage.removeItem(wrapUpDismissedKey(worldId))
  })

  it('persists dismissed scene IDs per world in localStorage', () => {
    expect([...readDismissedWrapUps(worldId)]).toEqual([])
    const afterFirst = dismissWrapUp(worldId, 'scene-a')
    expect(afterFirst.has('scene-a')).toBe(true)
    const afterSecond = dismissWrapUp(worldId, 'scene-b')
    expect([...afterSecond].sort()).toEqual(['scene-a', 'scene-b'])
    expect([...readDismissedWrapUps(worldId)].sort()).toEqual(['scene-a', 'scene-b'])
  })

  it('handles malformed localStorage safely', () => {
    localStorage.setItem(wrapUpDismissedKey(worldId), '{bad json')
    expect([...readDismissedWrapUps(worldId)]).toEqual([])
  })
})
