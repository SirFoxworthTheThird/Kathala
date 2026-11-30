import { describe, it, expect } from 'vitest'
import { fileWorld, fileWorldId, sameWorldFile } from '@/lib/syncFile'

const world = (over: Record<string, unknown> = {}) => JSON.stringify({
  version: 1, type: 'full', exportedAt: 1,
  world: { id: 'w1', name: 'Thaw' },
  characters: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo' }],
  ...over,
})

describe('what a file in a sync folder is (D-1)', () => {
  it('names the world a world file is, and the series a series file is', () => {
    expect(fileWorld(world())).toEqual({ id: 'w1', name: 'Thaw' })
    const series = JSON.stringify({ type: 'series', exportedAt: 1, series: { world: { id: 's1', name: 'The Salt Books' } }, books: [], blobs: [] })
    expect(fileWorld(series)).toEqual({ id: 's1', name: 'The Salt Books' })
  })

  it('is null for a file Kathala cannot read', () => {
    for (const text of ['not json', '42', 'null', '{"world":{}}', '{"type":"series"}']) expect(fileWorldId(text)).toBeNull()
  })

  it('two copies holding the same are the same, whenever written and in whatever order', () => {
    const later = world({ exportedAt: 999, characters: [{ id: 'b', name: 'Bo' }, { id: 'a', name: 'Ana' }] })
    expect(sameWorldFile(world(), later)).toBe(true)
  })

  it('nor when and how often each record was written', () => {
    const rewritten = world({ characters: [{ id: 'a', name: 'Ana', updatedAt: 9, version: 1 }, { id: 'b', name: 'Bo' }] })
    expect(sameWorldFile(world(), rewritten)).toBe(true)
  })

  it('a copy holding anything else is not', () => {
    expect(sameWorldFile(world(), world({ characters: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo B.' }] }))).toBe(false)
    expect(sameWorldFile(world(), world({ characters: [{ id: 'a', name: 'Ana' }] }))).toBe(false)
    expect(sameWorldFile(world(), 'not json')).toBe(false)
  })
})
