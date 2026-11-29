import { describe, it, expect } from 'vitest'
import { daySaid, momentSaid } from '../when'
import { sentDraftName } from '@/db/hooks/useBookDrafts'

describe('one date format (UX-2-27)', () => {
  const at = new Date(2026, 10, 23, 18, 10).getTime()

  it('names the month and puts the day first, never a numeric date', () => {
    expect(daySaid(at)).toBe('23 Nov 2026')
    expect(daySaid(at)).not.toMatch(/\d+\/\d+/)
  })

  it('writes the clock 24-hour, as a draft name does', () => {
    expect(momentSaid(at)).toBe('23 Nov 2026, 18:10')
    expect(momentSaid(at)).not.toMatch(/PM|AM/i)
    // A sent draft's name and the line under it say the instant the same way.
    expect(sentDraftName('a.docx', at)).toContain('23 Nov, 18:10')
    expect(momentSaid(at).replace(' 2026', '')).toBe('23 Nov, 18:10')
  })
})
