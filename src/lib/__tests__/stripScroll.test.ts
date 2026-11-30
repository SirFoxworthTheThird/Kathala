import { describe, it, expect } from 'vitest'
import { stripScrollFor } from '@/lib/stripScroll'

describe('showing the active tick by scrolling only its strip (UX-5-2)', () => {
  const strip = { left: 200, right: 400 }

  it('leaves a tick already in view alone', () => {
    expect(stripScrollFor(50, strip, { left: 220, right: 242 })).toBeNull()
  })

  it('scrolls forward by just enough for a tick past the right edge', () => {
    expect(stripScrollFor(50, strip, { left: 420, right: 442 })).toBe(92)
  })

  it('scrolls back for a tick before the left edge', () => {
    expect(stripScrollFor(50, strip, { left: 170, right: 192 })).toBe(20)
  })

  it('a tick wider than the strip is shown from its start', () => {
    expect(stripScrollFor(0, strip, { left: 300, right: 700 })).toBe(100)
  })
})
