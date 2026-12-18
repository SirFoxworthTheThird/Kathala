/**
 * What the world list shows someone who has no worlds yet: the book it offers,
 * and the small demonstration beside it.
 *
 * The demonstration is a handful of Jonathan Harker's states, copied from the
 * Library's Dracula, so that what a newcomer is shown is what the book they
 * are offered says. `src/lib/__tests__/newcomer.test.ts` holds each line to
 * the book's data where the Library is to hand (KATHALA_LIBRARY).
 */

/** The Library book offered first: its id in the Library's index, and its title. */
export const FIRST_BOOK = { id: 'dracula', title: 'Dracula' } as const

export interface DemoStop {
  chapter: number
  /** The scene's title, as the book has it. */
  scene: string
  /** The name of the place he is at, as the book has it. */
  place: string
  /** Where that place is, when its name alone does not say. */
  within?: string
  /** His state at that scene, as the book has it. */
  state: string
  /** Where the marker sits on the drawn map, in percent of its width and height. */
  x: number
  y: number
}

export const DEMO_CHARACTER = 'Jonathan Harker'

export const DEMO_STOPS: readonly DemoStop[] = [
  {
    chapter: 1,
    scene: 'Warnings at Bistritz',
    place: 'Bistritz',
    state: 'Uneasy but committed to his appointment; accepts the crucifix despite initial embarrassment.',
    x: 37, y: 61,
  },
  {
    chapter: 2,
    scene: 'A Prison Without Doors',
    place: 'Jonathan’s Locked Room',
    within: 'Castle Dracula',
    state: 'Trapped and fearful, but resolves to keep an exact record.',
    x: 70, y: 30,
  },
  {
    chapter: 4,
    scene: 'A Last Attempt at Escape',
    place: 'Battlements',
    within: 'Castle Dracula',
    state: 'Believes death is near and chooses a dangerous escape attempt.',
    x: 76, y: 16,
  },
  {
    chapter: 9,
    scene: 'Jonathan in Hospital',
    place: 'Budapest',
    state: 'Physically weak and traumatized, uncertain whether his memories are sane.',
    x: 13, y: 86,
  },
]

/** "Jonathan’s Locked Room, Castle Dracula", or the place alone. */
export function stopPlace(stop: DemoStop): string {
  return stop.within ? `${stop.place}, ${stop.within}` : stop.place
}

/** "a, b or c": the plain-English list. */
export function orList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`
}

/** What this copy of Kathala can keep a book in, beyond the device itself. */
export interface SyncPlaces {
  folder: boolean
  dropbox: boolean
  onedrive: boolean
  webdav: boolean
}

/**
 * The sentence promising sync, naming only the places this copy offers — or
 * null where it offers none, so nothing is promised that is not there.
 */
export function syncLine(places: SyncPlaces): string | null {
  const named = [
    places.folder && 'a folder you choose',
    places.dropbox && 'Dropbox',
    places.onedrive && 'OneDrive',
    places.webdav && 'a server of your own',
  ].filter((p): p is string => !!p)
  if (named.length === 0) return null
  return `Keep a book in ${orList(named)}, and open it on another device.`
}

/** "27 chapters, 25 characters, 60 places", from a Library entry's counts. */
export function bookCountsLine(counts: { chapters?: number; characters?: number; locations?: number } | undefined): string | null {
  if (!counts) return null
  const parts = [
    counts.chapters !== undefined && `${counts.chapters} chapter${counts.chapters === 1 ? '' : 's'}`,
    counts.characters !== undefined && `${counts.characters} character${counts.characters === 1 ? '' : 's'}`,
    counts.locations !== undefined && `${counts.locations} place${counts.locations === 1 ? '' : 's'}`,
  ].filter((p): p is string => !!p)
  return parts.length ? parts.join(', ') : null
}
