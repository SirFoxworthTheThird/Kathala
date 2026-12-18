import type { FolderBinding } from './folderSync'

/** What `booksKeptIn` needs of a world: whether it is a series, and which series a book is in. */
export interface WorldKind {
  id: string
  kind?: 'series'
  seriesId?: string
}

/**
 * How many books on this device are kept where `kept` says: what signing out
 * of an account pauses (settings-plan.md, D-7).
 *
 * A binding is keyed by the world it keeps, and a book of a series is kept as
 * its series is, in one file under the series' key. So a series' binding is
 * every book of the series, and counts each one: signing out pauses them all.
 * A binding for a world no longer on this device counts for nothing.
 */
export function booksKeptIn(bindings: readonly FolderBinding[], worlds: readonly WorldKind[], kept: (b: FolderBinding) => boolean): number {
  let n = 0
  for (const b of bindings) {
    if (!kept(b)) continue
    const world = worlds.find((w) => w.id === b.worldId)
    if (!world) continue
    n += world.kind === 'series' ? worlds.filter((w) => w.seriesId === world.id).length : 1
  }
  return n
}

/** "3 books", "1 book", for a line that says what is kept where. */
export const booksLine = (n: number) => `${n} ${n === 1 ? 'book' : 'books'}`
