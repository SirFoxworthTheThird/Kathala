/**
 * A colour's everyday name, for a swatch's accessible name (UX-3-8). The
 * faction panel's ten swatches were buttons with no name at all, and Lore's
 * read their hex code: *"Color: #ef4444"* is a number, not a colour.
 *
 * Named by hue, with greys, black, white and brown by lightness and
 * saturation. Close enough to tell ten swatches apart; not a colour science.
 */
export function colorName(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const n = parseInt(m[1], 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (l > 0.93) return 'white'
  if (l < 0.08) return 'black'
  if (s < 0.25) return l > 0.6 ? 'light grey' : l < 0.3 ? 'dark grey' : 'grey'
  let h = 0
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h = (h * 60 + 360) % 360
  // Brown is a dark orange or amber.
  if (h >= 15 && h < 50 && l < 0.4) return 'brown'
  const names: Array<[number, string]> = [
    [12, 'red'], [35, 'orange'], [48, 'amber'], [64, 'yellow'], [85, 'lime'], [150, 'green'], [178, 'teal'],
    [195, 'cyan'], [212, 'sky blue'], [235, 'blue'], [252, 'indigo'], [272, 'violet'], [292, 'purple'],
    [338, 'pink'], [352, 'rose'], [360, 'red'],
  ]
  return names.find(([upTo]) => h < upTo)?.[1] ?? 'red'
}
