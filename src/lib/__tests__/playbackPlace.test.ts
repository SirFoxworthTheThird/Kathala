import { describe, it, expect } from 'vitest'
import { lastPlayable, startOfPlay, stepOfPlay } from '@/lib/playbackPlace'

const order = ['s1', 's2', 's3', 's4', 's5', 's6']

describe('playback for a writer', () => {
  it('resumes from the cursor, and starts again at the end or with no cursor', () => {
    expect(startOfPlay({ order, cursor: 's3', held: null, reading: false })).toEqual({ from: 's3', held: null })
    expect(startOfPlay({ order, cursor: 's6', held: null, reading: false }).from).toBe('s1')
    expect(startOfPlay({ order, cursor: null, held: null, reading: false }).from).toBe('s1')
  })

  it('walks to the end of the book', () => {
    expect(stepOfPlay({ order, cursor: 's5', held: null, reading: false })).toBe('s6')
    expect(stepOfPlay({ order, cursor: 's6', held: null, reading: false })).toBeNull()
  })
})

describe('playback for a reader never passes their place (D-4, UX-5-1)', () => {
  it('holds the place and plays the map from the first scene up to it', () => {
    const start = startOfPlay({ order, cursor: 's4', held: null, reading: true })
    expect(start).toEqual({ from: 's1', held: { eventId: 's4' } })
    expect(lastPlayable({ order, held: start.held, reading: true })).toBe(3)
  })

  it('steps up to the place and stops there, where a writer would carry on', () => {
    const held = { eventId: 's4' }
    expect(stepOfPlay({ order, cursor: 's3', held, reading: true })).toBe('s4')
    expect(stepOfPlay({ order, cursor: 's4', held, reading: true })).toBeNull()
    expect(stepOfPlay({ order, cursor: 's4', held: null, reading: false })).toBe('s5')
  })

  it('a pause resumes where it paused, not from the start again', () => {
    expect(startOfPlay({ order, cursor: 's2', held: { eventId: 's4' }, reading: true })).toEqual({ from: 's2', held: { eventId: 's4' } })
    // Paused at the place itself: there is nothing left before it, so it plays from the start again.
    expect(startOfPlay({ order, cursor: 's4', held: { eventId: 's4' }, reading: true }).from).toBe('s1')
  })

  it('a reader with every chapter open may play it all', () => {
    const start = startOfPlay({ order, cursor: null, held: null, reading: true })
    expect(start).toEqual({ from: 's1', held: { eventId: null } })
    expect(stepOfPlay({ order, cursor: 's5', held: { eventId: null }, reading: true })).toBe('s6')
  })

  it('a place playback cannot find is one it does not play towards', () => {
    expect(stepOfPlay({ order, cursor: 's1', held: { eventId: 'elsewhere' }, reading: true })).toBeNull()
  })
})
