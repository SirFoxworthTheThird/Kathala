import { describe, it, expect } from 'vitest'
import { fieldLabel, valueInWords } from '@/lib/valueWords'

describe('a stored value in words (UX-6-8)', () => {
  it('never reads [object Object]: an object says what it holds, without its ids', () => {
    const changes = [
      { id: 'n1', name: 'Count Dracula', fromEventId: 'e-12', reason: 'revealed' },
      { id: 'n2', name: 'Vlad', fromEventId: 'e-40' },
    ]
    const said = valueInWords(changes)
    expect(said).not.toContain('[object Object]')
    expect(said).toBe('Name: Count Dracula, Reason: revealed; Vlad')
    expect(said).not.toContain('e-12')
  })

  it('a single fact of an object is the fact alone, and a list of words is a list', () => {
    expect(valueInWords({ id: 'x', name: 'Mina' })).toBe('Mina')
    expect(valueInWords(['Mina', 'Lucy'])).toBe('Mina, Lucy')
  })

  it('says nothing held as "(empty)", and a yes or no as words', () => {
    for (const nothing of [null, undefined, '', [], {}, { id: 'only-an-id' }]) expect(valueInWords(nothing)).toBe('(empty)')
    expect(valueInWords(true)).toBe('yes')
    expect(valueInWords(false)).toBe('no')
    expect(valueInWords(0)).toBe('0')
  })

  it('cuts a long value short', () => {
    expect(valueInWords('x'.repeat(200))).toBe(`${'x'.repeat(90)}…`)
  })

  it('a field name as words', () => {
    expect(fieldLabel('povCharacterId')).toBe('Pov character')
    expect(fieldLabel('nameChanges')).toBe('Name changes')
    expect(fieldLabel('description')).toBe('Description')
  })
})
