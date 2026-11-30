import { describe, it, expect } from 'vitest'
import { typedNumber } from '@/lib/typedNumber'

describe('typedNumber (UX-4-7)', () => {
  it('reads a whole number from what was typed', () => {
    expect(typedNumber('1893')).toBe(1893)
    expect(typedNumber(' 17 ')).toBe(17)
    expect(typedNumber('0')).toBe(0)
    expect(typedNumber('-44')).toBe(-44)
    expect(typedNumber('7.9')).toBe(7)
  })
  it('reads nothing from a field left empty, or half-typed, so nothing is written', () => {
    expect(typedNumber('')).toBeNull()
    expect(typedNumber('  ')).toBeNull()
    expect(typedNumber('-')).toBeNull()
    expect(typedNumber('e')).toBeNull()
  })
})
