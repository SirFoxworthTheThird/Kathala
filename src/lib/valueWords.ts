/**
 * A stored value as words a person can read: the Load preview's two sides of a
 * difference (UX-6-8).
 *
 * It showed `String(value)`, so a character's list of name changes, or the
 * places an alias was used from, read *Yours `[object Object]` / Theirs
 * `[object Object]`*: a choice nobody could make. Ids are left out of an
 * object's words, since a reader cannot tell one from another; what the object
 * says besides them is what differs.
 */

const LIMIT = 90

export function valueInWords(value: unknown): string {
  const text = words(value)
  if (!text) return '(empty)'
  return text.length > LIMIT ? `${text.slice(0, LIMIT)}…` : text
}

function words(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (Array.isArray(value)) {
    const items = value.map(words).filter((w) => w !== '')
    // Objects read as "Name: Mina, Reason: married"; a list of them is set apart by semicolons.
    return items.join(value.some((v) => v && typeof v === 'object') ? '; ' : ', ')
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    const said = entries
      .filter(([k]) => !isIdKey(k))
      .map(([k, v]) => [k, words(v)] as const)
      .filter(([, w]) => w !== '')
    if (said.length === 0) return ''
    if (said.length === 1) return said[0][1]
    return said.map(([k, w]) => `${fieldLabel(k)}: ${w}`).join(', ')
  }
  return ''
}

const isIdKey = (key: string) => key === 'id' || /Ids?$/.test(key)

/** A field's name as words: `povCharacterId` → *Pov character*. */
export function fieldLabel(field: string): string {
  const spaced = field.replace(/([A-Z])/g, ' $1').replace(/\bIds?\b/i, '').trim()
  const lower = spaced.charAt(0) + spaced.slice(1).toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}
