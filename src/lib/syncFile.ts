import { sameValue } from './mergeFields'

/**
 * What a file in a sync folder is, read before anything is written over it
 * (UX-6-1, D-1).
 *
 * Choosing a folder used to bind it as *Not saved yet* whatever it held, and
 * auto-save then wrote this device's world over a copy another device had saved
 * there, the one case folder sync exists for. A folder is now read first: an
 * empty one is bound as new, one holding this world's copy is compared with this
 * device's, and one holding another world's file is never written over.
 */

/** The world a `.pwk` is a copy of — a series' own id for a series' file — or null where it is not one Kathala can read. */
export function fileWorldId(text: string): string | null {
  return fileWorld(text)?.id ?? null
}

/** The world a `.pwk` is a copy of, with its name: null where the file is not one Kathala can read. */
export function fileWorld(text: string): { id: string; name: string } | null {
  let data: unknown
  try { data = JSON.parse(text) } catch { return null }
  if (!data || typeof data !== 'object') return null
  const file = data as { type?: unknown; series?: { world?: unknown }; world?: unknown }
  const world = (file.type === 'series' ? file.series?.world : file.world) as { id?: unknown; name?: unknown } | undefined
  if (!world || typeof world.id !== 'string') return null
  return { id: world.id, name: typeof world.name === 'string' ? world.name : '' }
}

/**
 * Two copies of a world holding the same, whenever each was written: every
 * record alike, in whatever order the tables were read. When a copy was made,
 * and when and how often each record in it was written, are not what it holds,
 * so `exportedAt`, `updatedAt` and `version` are left out: an import gives a
 * record from before the journal a `version`, and a merge dates a record as the
 * newer of its two, and neither is anything this device wrote.
 *
 * A world written, read back and written again comes out identical (measured
 * on *Jekyll and Hyde* and *Dracula*), so this is a comparison of what the two
 * copies say, not of how they were spelled.
 */
export function sameWorldFile(a: string, b: string): boolean {
  let x: unknown, y: unknown
  try { x = JSON.parse(a); y = JSON.parse(b) } catch { return false }
  return sameValue(normal(x), normal(y))
}

const VOLATILE = new Set(['exportedAt', 'updatedAt', 'version'])

function normal(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(normal)
    const keyed = items.every((v) => !!v && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'string')
    return keyed
      ? items.slice().sort((p, q) => { const i = (p as { id: string }).id, j = (q as { id: string }).id; return i < j ? -1 : i > j ? 1 : 0 })
      : items
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) if (!VOLATILE.has(k)) out[k] = normal(v)
    return out
  }
  return value
}
