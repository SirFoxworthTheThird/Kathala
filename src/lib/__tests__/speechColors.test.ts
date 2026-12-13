import { describe, it, expect } from 'vitest'
import { assignSceneSpeechColors, hexToHue, SPEECH_PALETTE } from '../speechColors'

describe('hexToHue', () => {
  it('parses 6-digit and 3-digit chromatic hex colours', () => {
    expect(hexToHue('#dc2626')).toBe(0)
    expect(hexToHue('#2563eb')).toBe(221)
    expect(hexToHue('#0f0')).toBe(120)
  })

  it('returns null for achromatic or non-hex strings', () => {
    expect(hexToHue(null)).toBeNull()
    expect(hexToHue('#ffffff')).toBeNull()
    expect(hexToHue('#808080')).toBeNull()
    expect(hexToHue('hsl(120 50% 50%)')).toBeNull()
  })
})

describe('assignSceneSpeechColors', () => {
  it('separates muted near-identical family colours like Pride and Prejudice Bennets', () => {
    const bennets = [
      { id: 'elizabeth', color: '#8f6d78' },
      { id: 'jane', color: '#9a7a82' },
      { id: 'kitty', color: '#a17c8c' },
      { id: 'mrs-bennet', color: '#a06c70' },
      { id: 'lydia', color: '#b36c76' },
    ]
    const byId = new Map(bennets.map((c) => [c.id, c]))
    const colors = assignSceneSpeechColors(bennets.map((c) => c.id), byId)

    expect(colors.size).toBe(5)
    // All 5 Bennets get 5 distinct palette entries instead of five dusty pinks.
    expect(new Set(colors.values()).size).toBe(5)
    for (const hex of colors.values()) {
      expect(SPEECH_PALETTE.some((p) => p.hex === hex)).toBe(true)
    }
  })

  it('preserves exact palette matches when characters already have distinct vivid hues', () => {
    const cast = [
      { id: 'joao', color: '#2563eb' },
      { id: 'maria', color: '#db2777' },
      { id: 'pedro', color: '#059669' },
    ]
    const byId = new Map(cast.map((c) => [c.id, c]))
    const colors = assignSceneSpeechColors(['joao', 'maria', 'pedro'], byId)

    expect(colors.get('joao')).toBe('#2563eb')
    expect(colors.get('maria')).toBe('#db2777')
    expect(colors.get('pedro')).toBe('#059669')
  })

  it('is deterministic for characters without custom colours and wraps cleanly past palette size', () => {
    const ids = Array.from({ length: 15 }, (_, i) => `char-${i + 1}`)
    const byId = new Map(ids.map((id) => [id, { id, color: null }]))

    const first = assignSceneSpeechColors(ids, byId)
    const second = assignSceneSpeechColors(ids, byId)
    expect([...first.entries()]).toEqual([...second.entries()])
    expect(first.size).toBe(15)
    // First 12 speakers all receive unique colours before wrapping.
    expect(new Set(ids.slice(0, 12).map((id) => first.get(id))).size).toBe(12)
  })
})
