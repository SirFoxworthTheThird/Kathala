import type { Character } from '@/types'

/**
 * Distinct, high-contrast categorical colours for the Speech pass and
 * Reading Mode speaker highlights.
 *
 * Character palette colours in Library books are often intentionally muted and
 * clustered by family (for instance, five Bennets in *Pride and Prejudice* all
 * sit within 21° of dusty pink at 13–32% saturation). Those colours work well
 * for subtle card accents, but as 2px dialogue underlines and 2px portrait
 * frames they blur together.
 *
 * Assigning per-scene colours from this 12-hue categorical palette — seeded
 * from each character's own hue (or id) in first-spoken order — keeps every
 * speaker in a scene visually distinct while remaining deterministic and
 * legible across both dark and light (Paper) themes.
 */
export interface SpeechPaletteEntry {
  readonly hex: string
  readonly hue: number
}

export const SPEECH_PALETTE: readonly SpeechPaletteEntry[] = [
  { hex: '#dc2626', hue: 0 },   // Crimson
  { hex: '#ea580c', hue: 21 },  // Burnt orange
  { hex: '#d97706', hue: 38 },  // Warm amber
  { hex: '#65a30d', hue: 85 },  // Olive lime
  { hex: '#059669', hue: 160 }, // Emerald
  { hex: '#0d9488', hue: 175 }, // Deep teal
  { hex: '#0891b2', hue: 192 }, // Cyan
  { hex: '#0284c7', hue: 201 }, // Sky blue
  { hex: '#2563eb', hue: 221 }, // Cobalt blue
  { hex: '#7c3aed', hue: 263 }, // Violet
  { hex: '#c026d3', hue: 292 }, // Orchid
  { hex: '#db2777', hue: 330 }, // Rose magenta
]

function idToHue(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 0xffff
  return h % 360
}

/** Extract circular hue (0..360) from a chromatic `#rgb` / `#rrggbb` hex colour, or null for neutral/unparseable values. */
export function hexToHue(color: string | null | undefined): number | null {
  if (!color) return null
  const trimmed = color.trim()
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed)
  if (!m) return null
  const hex = m[1].length === 3
    ? m[1].split('').map((c) => c + c).join('')
    : m[1]
  const r = parseInt(hex.slice(0, 2), 16) / 255
  const g = parseInt(hex.slice(2, 4), 16) / 255
  const b = parseInt(hex.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  // Near-achromatic colours (white, grey, black) carry no meaningful hue to seed from.
  const saturation = max === 0 ? 0 : delta / max
  if (delta < 1e-4 || saturation < 0.05) return null
  let h = 0
  if (max === r) h = ((g - b) / delta) % 6
  else if (max === g) h = (b - r) / delta + 2
  else h = (r - g) / delta + 4
  const deg = Math.round(h * 60)
  return ((deg % 360) + 360) % 360
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360
  return diff > 180 ? 360 - diff : diff
}

/** Minimum hue separation before spreading a colliding speaker away from taken colours in the scene. */
const MIN_HUE_GAP = 40

/**
 * Assign distinct, deterministic speech colours for the speakers in a scene.
 *
 * Speakers are assigned in order (typically first-spoken order in the scene).
 * Each speaker claims the closest unused hue in `SPEECH_PALETTE` to their own
 * colour's hue (falling back to a deterministic hash of their id) when that
 * slot is at least `MIN_HUE_GAP` degrees away from every colour already taken
 * in the scene; otherwise they take the unused slot maximally separated from
 * the taken colours so clustered family palettes (like the five Bennets) spread
 * across the full spectrum instead of crowding adjacent warm hues.
 */
export function assignSceneSpeechColors(
  speakerIdsInOrder: readonly string[],
  charById: ReadonlyMap<string, Pick<Character, 'id' | 'color'>>,
): Map<string, string> {
  const out = new Map<string, string>()
  const used = new Set<number>()

  for (const id of speakerIdsInOrder) {
    if (!id || out.has(id)) continue
    if (used.size >= SPEECH_PALETTE.length) used.clear()

    const char = charById.get(id)
    const targetHue = hexToHue(char?.color) ?? idToHue(id)

    const minGapFromUsed = (idx: number): number => {
      if (used.size === 0) return 360
      let min = Infinity
      for (const u of used) {
        const d = hueDistance(SPEECH_PALETTE[idx].hue, SPEECH_PALETTE[u].hue)
        if (d < min) min = d
      }
      return min
    }

    // First try the closest unused slot to the character's hue that clears MIN_HUE_GAP.
    let bestIdx = -1
    let bestDist = Infinity
    for (let i = 0; i < SPEECH_PALETTE.length; i++) {
      if (used.has(i)) continue
      if (minGapFromUsed(i) < MIN_HUE_GAP) continue
      const d = hueDistance(targetHue, SPEECH_PALETTE[i].hue)
      if (d < bestDist) {
        bestDist = d
        bestIdx = i
      }
    }

    // If every well-separated slot is gone (or the character's own hue collides with a taken one
    // and we fall back), pick the unused slot maximizing minimum angular distance from used slots.
    if (bestIdx < 0) {
      let bestSpread = -1
      bestDist = Infinity
      for (let i = 0; i < SPEECH_PALETTE.length; i++) {
        if (used.has(i)) continue
        const spread = minGapFromUsed(i)
        const d = hueDistance(targetHue, SPEECH_PALETTE[i].hue)
        if (spread > bestSpread || (spread === bestSpread && d < bestDist)) {
          bestSpread = spread
          bestDist = d
          bestIdx = i
        }
      }
    }

    if (bestIdx >= 0) {
      used.add(bestIdx)
      out.set(id, SPEECH_PALETTE[bestIdx].hex)
    }
  }

  return out
}
