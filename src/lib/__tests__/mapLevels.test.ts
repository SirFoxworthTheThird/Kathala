import { describe, it, expect } from 'vitest'
import {
  levelsInGroup, groupRepresentativeId, isTreeVisible, treeVisibleLayers, nextLevelIndexAbove,
  buildingLinkTargetId, isSameBuilding, layerTitle, placeTargets, type LevelLayer,
} from '@/lib/mapLevels'

// A world: standalone map S; a castle group G with dungeons(-1), ground(0), first(1).
const S: LevelLayer = { id: 'S', levelGroupId: null, levelIndex: 0 }
const G_dungeon: LevelLayer = { id: 'Gd', levelGroupId: 'G', levelIndex: -1 }
const G_ground: LevelLayer = { id: 'Gg', levelGroupId: 'G', levelIndex: 0 }
const G_first: LevelLayer = { id: 'G1', levelGroupId: 'G', levelIndex: 1 }
const layers = [S, G_first, G_dungeon, G_ground]

describe('levelsInGroup', () => {
  it('orders a group bottom → top', () => {
    expect(levelsInGroup(layers, 'G').map((l) => l.id)).toEqual(['Gd', 'Gg', 'G1'])
  })
  it('is empty for null or an unknown group', () => {
    expect(levelsInGroup(layers, null)).toEqual([])
    expect(levelsInGroup(layers, 'nope')).toEqual([])
  })
})

describe('groupRepresentativeId', () => {
  it('is the ground floor (index 0)', () => {
    expect(groupRepresentativeId(layers, 'G')).toBe('Gg')
  })
  it('falls back to the member nearest index 0', () => {
    const noGround = [G_dungeon, G_first]
    // |−1| < |1| → dungeon represents.
    expect(groupRepresentativeId(noGround, 'G')).toBe('Gd')
  })
})

describe('isTreeVisible / treeVisibleLayers', () => {
  it('shows standalone maps and only the representative floor of a group', () => {
    expect(isTreeVisible(layers, S)).toBe(true)
    expect(isTreeVisible(layers, G_ground)).toBe(true)   // representative
    expect(isTreeVisible(layers, G_first)).toBe(false)   // hidden floor
    expect(isTreeVisible(layers, G_dungeon)).toBe(false) // hidden floor
    expect(treeVisibleLayers(layers).map((l) => l.id).sort()).toEqual(['Gg', 'S'])
  })
})

describe('nextLevelIndexAbove', () => {
  it('is one above the top floor', () => {
    expect(nextLevelIndexAbove(layers, 'G')).toBe(2)
  })
})

describe('buildingLinkTargetId', () => {
  it('returns a standalone layer unchanged', () => {
    expect(buildingLinkTargetId(layers, 'S')).toBe('S')
  })
  it('maps any floor to the group representative (the pin target)', () => {
    expect(buildingLinkTargetId(layers, 'G1')).toBe('Gg')   // first floor → ground
    expect(buildingLinkTargetId(layers, 'Gd')).toBe('Gg')   // dungeon → ground
    expect(buildingLinkTargetId(layers, 'Gg')).toBe('Gg')   // ground → itself
  })
})

describe('floors named, offered and current (UX-5-6, UX-5-16)', () => {
  type Named = LevelLayer & { name: string; levelLabel: string }
  const named: Named[] = [
    { id: 'S', levelGroupId: null, levelIndex: 0, name: 'Wonderland', levelLabel: '' },
    { id: 'H1', levelGroupId: 'H', levelIndex: 1, name: 'The White Rabbit’s House', levelLabel: 'Upper floor' },
    { id: 'H0', levelGroupId: 'H', levelIndex: 0, name: 'The White Rabbit’s House', levelLabel: 'Ground floor' },
    { id: 'Hb', levelGroupId: 'H', levelIndex: -1, name: 'The White Rabbit’s House', levelLabel: '' },
    { id: 'L0', levelGroupId: 'L', levelIndex: 0, name: 'The Long Hall', levelLabel: 'Ground floor' },
  ]

  it('a floor of several says which, after its building; a map alone, or a group of one, is its name', () => {
    expect(layerTitle(named, named[1])).toBe('The White Rabbit’s House · Upper floor')
    expect(layerTitle(named, named[3])).toBe('The White Rabbit’s House · Level')
    expect(layerTitle(named, named[0])).toBe('Wonderland')
    expect(layerTitle(named, named[4])).toBe('The Long Hall')
  })

  it('offers every floor of a building, bottom to top, where the tree shows the building once', () => {
    expect(treeVisibleLayers(named).map((l) => l.id)).toEqual(['S', 'H0', 'L0'])
    expect(placeTargets(named).map((l) => l.id)).toEqual(['S', 'Hb', 'H0', 'H1', 'L0'])
  })

  it('marks the building’s row current on any of its floors, and no other row', () => {
    expect(isSameBuilding(named, 'H0', 'H1')).toBe(true)
    expect(isSameBuilding(named, 'H0', 'H0')).toBe(true)
    expect(isSameBuilding(named, 'H0', 'L0')).toBe(false)
    expect(isSameBuilding(named, 'S', 'H1')).toBe(false)
    expect(isSameBuilding(named, 'H0', null)).toBe(false)
  })
})
