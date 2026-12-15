import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, bibleOf } from '@/db/database'
import { useActiveEventId, useAppStore } from '@/store'
import { useWorld } from '@/db/hooks/useWorlds'
import {
  firstAppearances, hiddenCount, isRevealed, mapGatewayFirstAppearances, readingProgress, sortKeysByEvent,
  type Appearance, type ReadingProgress, type SortKey,
} from '@/lib/spoilers'
import { nameAt, aliasesAt, type Named } from '@/lib/characterNames'
import { identityFirstAppearances, revealReached, revealedHeads, presentRoster, type AlsoAs } from '@/lib/characterIdentity'
import type { Character } from '@/types'
import { metIn, type BookRows } from '@/lib/seriesAppearances'

/**
 * Reading mode, and what the reader has met so far.
 *
 * The gate is derived rather than stored: an entity is revealed at the earliest
 * event that uses it, which falls straight out of records the app already keeps
 * — cast lists on events, and the per-event snapshots that drive every other
 * view. Nothing had to be authored for a world to become spoiler-safe, which is
 * why the library worlds work without being rebuilt.
 */

export interface ReadingGate {
  /** Whether gating applies at all. */
  active: boolean
  /** The reader's position, or null for "all chapters" (full reveal). */
  cursor: SortKey | null
  /** Chapter number at the cursor, for the banner. */
  chapterNumber: number | null
  isRevealed: (entityId: string) => boolean
  filter: <T extends { id: string }>(records: readonly T[]) => T[]
  hidden: <T extends { id: string }>(records: readonly T[]) => number
  /**
   * How many of each group the cursor is holding back. Carried on the gate so a
   * list can say "47 not yet met" without separately loading the ungated set,
   * which is exactly the set it is trying not to have.
   */
  hiddenCounts: { characters: number; items: number; locations: number }
  /**
   * Whether a moment has been reached. Used by records that carry their own
   * reveal point rather than being discovered through appearances — a lore page
   * with `visibleFromEventId`, or a knowledge fact with `readerLearnsAtEventId`.
   */
  hasReached: (eventId: string | null | undefined) => boolean
  /**
   * Whether a record linked to other entities should be shown.
   *
   * A lore page about a character the reader has not met gives that character
   * away by existing, so it waits for all of its links. With no links there is
   * nothing to wait for and the page is shown.
   */
  linksRevealed: (entityIds: readonly string[] | null | undefined) => boolean
  /**
   * Characters as the reader knows them at the cursor: the name in effect, and
   * only the aliases learned by then (`src/lib/characterNames.ts`). Strider at
   * Bree, not Aragorn; no Elessar before Lothlórien. Applied after `filter` by
   * everything that hands a reader a character, so a screen added later cannot
   * forget it. A writer's gate returns the records as they are.
   */
  names: <T extends Named & Partial<Pick<Character, 'revealedAs'>>>(records: readonly T[]) => T[]
  /**
   * Who a character id is shown as, for a reader (**Part 2b**): from a reveal
   * the reader has reached, the head's id for anyone revealed to be them — so
   * Hyde's id resolves to Jekyll on every screen that looks a character up.
   * Any other id, and every id for a writer, is itself.
   */
  identityOf: (characterId: string) => string
  /**
   * Everyone a character is shown as, for a reader: themself, and anyone
   * revealed to be them by the cursor — Jekyll's page reads Hyde's records
   * too. Just the id for a writer, and for anyone revealed as somebody else.
   */
  selves: (characterId: string) => string[]
  /**
   * A roster as a reader is shown it after a reveal: one person for each pair,
   * carrying both names (`presentRoster`). Applied after `names`, by
   * `useCharacters`. A writer's gate returns the records as they are.
   */
  group: <T extends Pick<Character, 'id' | 'name' | 'aliases' | 'revealedAs'>>(records: readonly T[]) => Array<T & { alsoAs?: AlsoAs[] }>
}

/** A gate that hides nothing — used while data is loading, and when writing. */
export const OPEN_GATE: ReadingGate = {
  active: false,
  cursor: null,
  chapterNumber: null,
  isRevealed: () => true,
  filter: (records) => [...records],
  hidden: () => 0,
  hiddenCounts: { characters: 0, items: 0, locations: 0 },
  hasReached: () => true,
  linksRevealed: () => true,
  names: (records) => [...records],
  identityOf: (id) => id,
  selves: (id) => [id],
  group: (records) => [...records],
}

export function useReadingMode(worldId: string | null): boolean {
  return !!useWorld(worldId)?.readingMode
}

/**
 * Build the reveal gate for a world.
 *
 * Returns an open gate when reading mode is off, so callers can use it
 * unconditionally rather than branching at every list.
 */
/** The moment, before every scene of a book, at which what the earlier books met counts as met. No scene has it. */
const EARLIER_BOOKS = 'earlier-books'

/**
 * Everyone and everything the books before \`worldId\` in its series met, where
 * the reader has read them (D-3): the answer they gave, or yes until they give
 * one. Empty for a first book, a book on its own, or a reader who has not.
 */
export async function metEarlier(worldId: string): Promise<string[]> {
  const book = await db.worlds.get(worldId)
  if (!book?.seriesId || book.readEarlierBooks === false) return []
  const earlier = (await db.worlds.where('seriesId').equals(book.seriesId).toArray())
    .filter((b) => (b.seriesIndex ?? 0) < (book.seriesIndex ?? 0))
  const rows: BookRows[] = []
  const regions: Array<{ regionId: string }> = []
  for (const b of earlier) {
    const of = <T,>(table: string) => db.table(table).where('worldId').equals(b.id).toArray() as Promise<T[]>
    rows.push({
      book: b,
      events: await of('events'),
      characterSnapshots: await of('characterSnapshots'),
      itemCustody: await of('itemCustody'),
      itemSnapshots: await of('itemSnapshots'),
      itemPlacements: await of('itemPlacements'),
      locationSnapshots: await of('locationSnapshots'),
    })
    regions.push(...await of<{ regionId: string }>('mapRegionSnapshots'))
  }
  return [...metIn(rows, regions)]
}

export function useReadingGate(worldId: string | null): ReadingGate {
  const readingMode = useReadingMode(worldId)
  const activeEventId = useActiveEventId()

  const data = useLiveQuery(
    async () => {
      if (!worldId || !readingMode) return null
      const [
        events, chapters, charSnaps, itemPlacements, locSnaps, itemSnaps,
        regionSnaps, characters, items, markers, layers, custody,
      ] = await Promise.all([
        db.events.where('worldId').equals(worldId).toArray(),
        db.chapters.where('worldId').equals(worldId).toArray(),
        db.characterSnapshots.where('worldId').equals(worldId).toArray(),
        db.itemPlacements.where('worldId').equals(worldId).toArray(),
        db.locationSnapshots.where('worldId').equals(worldId).toArray(),
        db.itemSnapshots.where('worldId').equals(worldId).toArray(),
        db.mapRegionSnapshots.where('worldId').equals(worldId).toArray(),
        db.characters.where('worldId').equals(bibleOf(worldId)).toArray(),
        db.items.where('worldId').equals(bibleOf(worldId)).toArray(),
        db.locationMarkers.where('worldId').equals(bibleOf(worldId)).toArray(),
        db.mapLayers.where('worldId').equals(bibleOf(worldId)).toArray(),
        db.itemCustody.where('worldId').equals(worldId).toArray(),
      ])
      const book = await db.worlds.get(worldId)
      return { events, chapters, charSnaps, itemPlacements, locSnaps, itemSnaps, regionSnaps, characters, items, markers, layers, custody, inSeries: !!book?.seriesId, earlierMet: await metEarlier(worldId) }
    },
    [worldId, readingMode],
    null,
  )

  return useMemo(() => {
    if (!readingMode || !data) return OPEN_GATE

    const chapterNumberById = new Map(data.chapters.map((c) => [c.id, c.number]))
    const sortKeyByEvent = sortKeysByEvent(data.events, chapterNumberById)
    // What the earlier books of a series met, for a reader who has read them (issue #698, D-3): before every scene here.
    if (data.earlierMet.length) sortKeyByEvent.set(EARLIER_BOOKS, -Infinity)

    const cursor = activeEventId ? sortKeyByEvent.get(activeEventId) ?? null : null
    const cursorEvent = activeEventId ? data.events.find((e) => e.id === activeEventId) : undefined
    const chapterNumber = cursorEvent ? chapterNumberById.get(cursorEvent.chapterId) ?? null : null

    // Every way an entity can be tied to a moment in the story. A character
    // counts as met when they are on stage or their state is recorded — being
    // *mentioned* deliberately does not reveal them, since a name dropped in
    // dialogue is exactly the kind of foreshadowing a reader should meet in the
    // book rather than in an index.
    const appearances: Appearance[] = []
    for (const id of data.earlierMet) appearances.push({ entityId: id, eventId: EARLIER_BOOKS })
    for (const ev of data.events) {
      for (const id of ev.involvedCharacterIds) appearances.push({ entityId: id, eventId: ev.id })
      // A voice on the phone is met: the reader hears them speak, as a cast member would.
      for (const id of ev.remoteCharacterIds ?? []) appearances.push({ entityId: id, eventId: ev.id })
      if (ev.povCharacterId) appearances.push({ entityId: ev.povCharacterId, eventId: ev.id })
      for (const id of ev.involvedItemIds) appearances.push({ entityId: id, eventId: ev.id })
      if (ev.locationMarkerId) appearances.push({ entityId: ev.locationMarkerId, eventId: ev.id })
      // Threads and motifs are carried by the events that advance them, so the
      // first such event is when the reader meets the subplot. Their names are
      // among the sharpest a world holds — "The Philosopher's Stone Mystery"
      // gives away the book on its own.
      for (const id of ev.threadIds ?? []) appearances.push({ entityId: id, eventId: ev.id })
      for (const id of ev.motifIds ?? []) appearances.push({ entityId: id, eventId: ev.id })
    }
    for (const s of data.charSnaps) {
      appearances.push({ entityId: s.characterId, eventId: s.eventId })
      if (s.currentLocationMarkerId) {
        appearances.push({ entityId: s.currentLocationMarkerId, eventId: s.eventId })
      }
      // A record names only what its scene says (Part B2); a repeat is never anybody's first appearance.
      for (const id of s.inventoryItemIds ?? []) appearances.push({ entityId: id, eventId: s.eventId })
    }
    for (const p of data.itemPlacements) appearances.push({ entityId: p.itemId, eventId: p.eventId })
    // A thing given to somebody, or put somewhere, is met where custody says so (Part B1): a hand-off need not come with a record listing it.
    for (const c of data.custody) appearances.push({ entityId: c.itemId, eventId: c.eventId })
    for (const s of data.itemSnaps) appearances.push({ entityId: s.itemId, eventId: s.eventId })
    for (const s of data.locSnaps) {
      appearances.push({ entityId: s.locationMarkerId, eventId: s.eventId })
    }
    // A region's snapshots are the same shape as a location's — regionId and
    // eventId — so a territory enters the story the moment its state is first
    // recorded, on exactly the rule already used for the places inside it.
    for (const s of data.regionSnaps) {
      appearances.push({ entityId: s.regionId, eventId: s.eventId })
    }

    // A scene inside a sub-map also reveals the gateway marker on its parent
    // map, otherwise the map exists in the tree but has no visible way in.
    const firstSeen = mapGatewayFirstAppearances(
      identityFirstAppearances(data.characters, firstAppearances(appearances, sortKeyByEvent), id => sortKeyByEvent.get(id)),
      data.markers,
      data.layers,
    )

    /*
      Every id this gate can say something about.

      The rosters it loads — characters, items, places — plus everything that
      has actually appeared, which is how threads, motifs and regions get here.
      `linksRevealed` uses it to tell "not met yet" from "not a kind I model":
      the first should hold a record back and the second must not.
    */
    const modelled = new Set<string>([
      ...data.characters.map((c) => c.id),
      ...data.items.map((i) => i.id),
      ...data.markers.map((m) => m.id),
      ...firstSeen.keys(),
    ])

    // At the end of a series book, people and items still need a recorded
    // appearance in this book or an earlier book the reader has read.
    const sharedRoster = data.inSeries && cursor === null
      ? new Set([...data.characters, ...data.items].map(row => row.id))
      : null
    const visible = (id: string) => isRevealed(id, firstSeen, sharedRoster?.has(id) ? Infinity : cursor)

    // Reveals reached at the cursor whose head the reader has met: see `identityOf`.
    const heads = revealedHeads(data.characters, (c) =>
      revealReached(c, cursor, (id) => sortKeyByEvent.get(id)) && visible(c.revealedAs!.characterId))

    return {
      active: true,
      cursor,
      chapterNumber,
      identityOf: (id) => heads.get(id) ?? id,
      selves: (id) => [id, ...[...heads].filter(([, head]) => head === id).map(([member]) => member)],
      group: (records) => presentRoster(records, heads),
      isRevealed: visible,
      filter: <T extends { id: string }>(records: readonly T[]) => records.filter((row) => visible(row.id)),
      hidden: <T extends { id: string }>(records: readonly T[]) => hiddenCount(records, firstSeen, cursor),
      hiddenCounts: {
        characters: hiddenCount(data.characters, firstSeen, cursor),
        items: hiddenCount(data.items, firstSeen, cursor),
        locations: hiddenCount(data.markers, firstSeen, cursor),
      },
      hasReached: (eventId) => {
        if (cursor === null || !eventId) return true
        const at = sortKeyByEvent.get(eventId)
        /*
          An unplaceable event cannot be compared, so it does not hold anything
          back. This is the *opposite* of the choice `isRevealed` makes, and the
          comment here used to claim they were the same. They never were.

          Both are right for what they gate. An entity with no appearances is
          one the reader has not met. An event that cannot be placed is a broken
          reference, and hiding the record pointing at it takes something away
          for a reason that has nothing to do with the story.
        */
        return at === undefined || at <= cursor
      },
      linksRevealed: (entityIds) => {
        if (!entityIds || entityIds.length === 0) return true
        /*
          Only ids this gate has a model for hold a record back.

          `isRevealed` answers false for anything it has not seen appear, which
          is right for a character: the roster proves they exist, so silence
          means "not met yet". It is wrong for a faction, a map layer or the
          world itself, because no appearances are recorded for those kinds at
          all — silence there is absence of a model, not absence of a meeting.

          A lore page linked to one was unreachable at every cursor. Measured
          across the shipped Library: 51 pages in 12 books, linked to 18 worlds,
          22 map layers, 14 factions and 3 ids belonging to nothing — including
          the edition and provenance page each book's Library card points at.

          A character, item or place that never appears is still in a roster, so
          it stays hidden and the fault that rule exists for stays fixed.
        */
        return entityIds.every((id) => !modelled.has(id) || visible(id))
      },
      names: (records) => records.map((c) => {
        const renamed = !!(c.nameChanges?.length || c.aliasesFrom?.length)
        if (!renamed && !c.revealedAs) return c
        const sortKeyOf = (id: string) => sortKeyByEvent.get(id)
        /*
          The schedule itself goes: it is the list of reveals, and no screen
          should be able to show it. So does a "revealed to be" the reader has
          not reached — until then Hyde is nobody but Hyde, on every screen.
        */
        return {
          ...c,
          ...(renamed ? { name: nameAt(c, cursor, sortKeyOf), aliases: aliasesAt(c, cursor, sortKeyOf) } : {}),
          nameChanges: undefined, aliasesFrom: undefined,
          revealedAs: revealReached(c, cursor, sortKeyOf) ? c.revealedAs : undefined,
        }
      }),
    }
  }, [readingMode, data, activeEventId])
}


/**
 * How far into a book the reader has got, for the shelf.
 *
 * Reads the remembered position rather than the live cursor, so a card shows
 * where that book was left even while another one is open. Null whenever there
 * is nothing truthful to draw — see `readingProgress`.
 */
export function useReadingProgress(worldId: string | null): ReadingProgress | null {
  const readingMode = useReadingMode(worldId)
  const eventId = useAppStore((s) => (worldId ? s.eventByWorld[worldId] ?? null : null))

  const data = useLiveQuery(
    async () => {
      if (!worldId || !readingMode || !eventId) return null
      const [events, chapters] = await Promise.all([
        db.events.where('worldId').equals(worldId).toArray(),
        db.chapters.where('worldId').equals(worldId).toArray(),
      ])
      return { events, chapters }
    },
    [worldId, readingMode, eventId],
    null,
  )

  return useMemo(() => {
    if (!data) return null
    return readingProgress(eventId, data.events, new Map(data.chapters.map((c) => [c.id, c.number])))
  }, [data, eventId])
}
