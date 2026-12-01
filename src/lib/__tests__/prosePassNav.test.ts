import { describe, expect, it } from 'vitest'
import { prosePassRollup } from '@/lib/prosePassNav'

describe('prosePassRollup', () => {
  it('counts findings in other scenes and picks the next scene in reading order', () => {
    const counts = new Map([['s1', 0], ['s2', 2], ['s3', 0], ['s4', 1]])
    const countOf = (id: string) => counts.get(id) ?? 0
    const order = ['s1', 's2', 's3', 's4']

    expect(prosePassRollup(order, countOf, 's1')).toEqual({
      otherFindings: 3,
      otherScenes: 2,
      nextSceneId: 's2',
    })
    expect(prosePassRollup(order, countOf, 's2')).toEqual({
      otherFindings: 1,
      otherScenes: 1,
      nextSceneId: 's4',
    })
    // Wraps around from the last scene back to the first scene with findings.
    expect(prosePassRollup(order, countOf, 's4')).toEqual({
      otherFindings: 2,
      otherScenes: 1,
      nextSceneId: 's2',
    })
  })

  it('returns null nextSceneId when only the current scene or no scene has findings', () => {
    const counts = new Map([['s1', 3], ['s2', 0]])
    expect(prosePassRollup(['s1', 's2'], (id) => counts.get(id) ?? 0, 's1')).toEqual({
      otherFindings: 0,
      otherScenes: 0,
      nextSceneId: null,
    })
    expect(prosePassRollup(['s1', 's2'], () => 0, null)).toEqual({
      otherFindings: 0,
      otherScenes: 0,
      nextSceneId: null,
    })
  })
})
