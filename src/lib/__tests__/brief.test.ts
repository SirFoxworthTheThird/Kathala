import { describe, it, expect } from 'vitest'
import { brief } from '@/lib/brief'

describe('brief (UX-2-20)', () => {
  it('a short text is itself', () => {
    expect(brief('Name the road.')).toBe('Name the road.')
  })
  it('a long one is cut at a word, and says so', () => {
    const letter = 'Thank you for sending me Ilse. I read the book in two sittings and the middle held me, but the opening chapters ask a lot.'
    const b = brief(letter)
    expect(b).toBe('Thank you for sending me Ilse. I read the book in two…')
    expect(b.length).toBeLessThanOrEqual(61)
  })
  it('one long word is cut where it must be', () => {
    expect(brief('x'.repeat(80), 10)).toBe(`${'x'.repeat(10)}…`)
  })
})
