/**
 * Where story playback goes, and where it may not (D-4, UX-5-1).
 *
 * Playback walks the time cursor from scene to scene. To a writer the cursor is
 * a viewfinder. To a reader it is their place in the book, and reading mode
 * reveals everything up to it, so playback carrying it on reveals the book:
 * measured, a reader sat on the first paragraph while playback moved their place
 * three scenes on in 24 seconds.
 *
 * So for a reader, playback holds their place when it starts (`HeldPlace`),
 * plays the map from the first scene up to that place, and no further, and the
 * place is put back when it ends, stops, or the reader leaves the map. Kept pure
 * so the rule can be tested without a timer, a map or a store.
 */

/** The reader's place when playback started: the scene, or null for all chapters (nothing withheld). */
export interface HeldPlace { eventId: string | null }

export interface PlayInput {
  /** The scenes playback walks, in order. */
  order: readonly string[]
  /** The time cursor now. */
  cursor: string | null
  /** The reader's place, held since playback started; null for a writer, or a reader not yet playing. */
  held: HeldPlace | null
  /** Reading mode: the cursor is the reader's place. */
  reading: boolean
}

/** The last scene playback may reach: the end of the book for a writer, the reader's place for a reader. */
export function lastPlayable({ order, held, reading }: Pick<PlayInput, 'order' | 'held' | 'reading'>): number {
  if (!reading || !held || held.eventId === null) return order.length - 1
  // A place playback cannot find in this sequence is not one it may play towards.
  return order.indexOf(held.eventId)
}

/**
 * Where **Play** starts, and the place it holds.
 *
 * - A writer resumes from the cursor, and starts again from the first scene at
 *   the end or with no cursor.
 * - A reader starting afresh holds their place and starts from the first scene,
 *   so the map plays the story up to where they have read. A reader resuming a
 *   pause carries on from where it paused.
 */
export function startOfPlay(input: PlayInput): { from: string | null; held: HeldPlace | null } {
  const { order, cursor, reading } = input
  if (!reading) {
    const at = cursor === null ? -1 : order.indexOf(cursor)
    const from = at === -1 || at >= order.length - 1 ? order[0] ?? null : cursor
    return { from, held: null }
  }
  const held = input.held ?? { eventId: cursor }
  const limit = lastPlayable({ order, held, reading })
  const at = cursor === null ? -1 : order.indexOf(cursor)
  const resuming = !!input.held && at !== -1 && at < limit
  return { from: resuming ? cursor : order[0] ?? null, held }
}

/** The scene playback moves to next, or null where it stops: the end of the book, or the reader's place. */
export function stepOfPlay(input: PlayInput): string | null {
  const { order, cursor } = input
  const at = cursor === null ? -1 : order.indexOf(cursor)
  if (at === -1) return null
  const limit = lastPlayable(input)
  if (at >= limit) return null
  return order[at + 1] ?? null
}
