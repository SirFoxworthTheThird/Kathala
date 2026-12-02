import { describe, it, expect } from 'vitest'
import { colorName } from '@/lib/colorName'

describe('colorName (UX-3-8)', () => {
  it('names the faction panel’s ten presets, each differently', () => {
    const presets = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#64748b', '#a16207']
    const names = presets.map(colorName)
    expect(names).toEqual(['red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink', 'grey', 'brown'])
    expect(new Set(names).size).toBe(presets.length)
  })
  it('white, black and greys; and anything not a hex code is given back as it is', () => {
    expect(['#ffffff', '#000000', '#cccccc', '#333333'].map(colorName)).toEqual(['white', 'black', 'light grey', 'dark grey'])
    expect(colorName('hsl(1 2% 3%)')).toBe('hsl(1 2% 3%)')
  })
})
