import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, inBook } from '@/db/database'
import { journalCreate, journalUpdate, journalDelete, journalGroup } from './useOperations'
import type { CharacterSnapshot, KnowledgeFact } from '@/types'
import { generateId } from '@/lib/id'
import { computeSortKey } from '@/lib/sortKey'
import { useGate } from './ReadingGateContext'
import { resolveRecords } from '@/lib/characterIdentity'
import { useKnowledgeFacts } from './useKnowledge'
import { type Story } from '@/lib/stateEngine'
import { sparseWorld, toSay, wholeRecords, type Facet, type PersonRecord, type PersonSaid } from '@/lib/personState'
import { personAtScene, stateAt } from '@/lib/stateAt'
export type { PersonSaid } from '@/lib/personState'
import { isOpening, openingOf, useOpening, withOpening } from './useOpening'
import { loadStory, useStory, STORY_TABLES } from './useStory'
import { keepHolding, useHoldings, useRecordsWithCustody, withHoldings } from './useCustody'

export function useSnapshot(characterId: string | null, eventId: string | null) {
  return useLiveQuery(
    () =>
      characterId && eventId
        ? db.characterSnapshots
            .where('[characterId+eventId]')
            .equals([characterId, eventId])
            .first()
        : undefined,
    [characterId, eventId]
  )
}

/**
 * A character's records. For a reader, their whole person's (\`gate.selves\`,
 * Part 2b): Jekyll's page reads Hyde's records too, each still saying whose it
 * is, so the History tab can show them under *As Edward Hyde*.
 */
export function useCharacterSnapshots(characterId: string | null) {
  const gate = useGate()
  const selves = characterId ? gate.selves(characterId) : []
  const key = selves.join(',')
  const worldId = useAppStore((s) => s.activeWorldId)
  const all = useLiveQuery(
    async () =>
      selves.length > 0
        ? inBook(await db.characterSnapshots.where('characterId').anyOf(selves).toArray(), worldId)
        : [],
    [key, worldId],
    []
  )
  // A character's snapshot list is their whole future — where they end up, what
  // they carry, whether they are still alive. Cut it at the cursor: resolving
  // the *current* state only ever looks backwards, so nothing else loses out.
  const reached = useMemo(() => all.filter((s) => gate.hasReached(s.eventId)), [all, gate])
  // A later book of a series: each record read whole after the opening, what the book before ended them on (issue #698).
  const opening = useOpening(worldId).people
  const theirs = useMemo(() => { const them = new Set(key.split(',')); return opening.filter((r) => them.has(r.characterId)) }, [opening, key])
  // Each record whole at its scene (Part B2), holding what custody says there, not its copy of the record before (Part B1).
  return useRecordsWithCustody(useWhole(reached, theirs))
}

/**
 * Records read whole at their own scenes (Part B2): a record says only what
 * its scene said, and the rest is read from the person's records before it.
 * `records` has to hold each person's records up to the ones wanted — every
 * one before them, for the rest to be read from.
 */
function useWhole(records: PersonRecord[], opening: readonly PersonRecord[] = NO_RECORDS, keepOpening = false): CharacterSnapshot[] {
  const story = useStory(records[0]?.worldId ?? opening[0]?.worldId ?? null)
  return useMemo(() => {
    if (opening.length === 0) return wholeRecords(records, story)
    // With a book's opening (issue #698): its records read whole after it, and it kept only where state is resolved.
    const whole = wholeRecords(withOpening(records, opening as PersonRecord[]), story)
    return keepOpening ? whole : whole.filter((r) => !isOpening(r))
  }, [records, opening, keepOpening, story])
}

const NO_ROWS = { here: [] as string[], all: [] as PersonRecord[] }

/**
 * The records at `eventIds`, whole (`useWhole`): with every record of the
 * people they are about, which the rest of each is read from. As stored
 * otherwise — no custody, no reader's joining of people — for a screen that
 * says what it adds.
 */
export function useWholeAt(eventIds: readonly string[]): CharacterSnapshot[] {
  const key = eventIds.join(',')
  const rows = useLiveQuery(async () => {
    if (eventIds.length === 0) return NO_ROWS
    const here = await db.characterSnapshots.where('eventId').anyOf([...eventIds]).toArray()
    if (here.length === 0) return NO_ROWS
    // Each person's records in the book these scenes are in, not the series' other books, after the book's opening.
    const people = new Set(here.map((s) => s.characterId))
    const opening = (await openingOf(here[0].worldId, ['people'])).people.filter((r) => people.has(r.characterId))
    const all = withOpening(inBook(await db.characterSnapshots.where('characterId').anyOf([...people]).toArray(), here[0].worldId), opening)
    return { here: here.map((s) => s.id), all }
  }, [key], NO_ROWS)
  const whole = useWhole(rows.all)
  return useMemo(() => {
    const wanted = new Set(rows.here)
    return whole.filter((s) => wanted.has(s.id))
  }, [whole, rows.here])
}

const NO_RECORDS: PersonRecord[] = []

/**
 * A person's records as stored: each says only what its scene said (Part B2).
 * For what a record is to the scenes after it — what removing it would change
 * (`withdrawalOutcome`) — where a record read whole would hide that.
 */
export function usePersonRecords(characterId: string | null): PersonRecord[] {
  const worldId = useAppStore((s) => s.activeWorldId)
  return useLiveQuery(
    async () => (characterId ? inBook(await db.characterSnapshots.where('characterId').equals(characterId).toArray(), worldId) : NO_RECORDS),
    [characterId, worldId],
    NO_RECORDS,
  )
}

/*
  For a reader, the records at a scene as the people they are shown as: Hyde's
  says Jekyll, and where both were recorded the head's own is the one kept
  (\`resolveRecords\`, Part 2b). A writer's gate leaves them as they are.
*/
function useAsShown(records: CharacterSnapshot[]): Array<CharacterSnapshot & { alsoRecordedAs?: string[] }> {
  const gate = useGate()
  // Holding what custody says at each record's scene (Part B1), before a reader's view joins people up.
  const held = useRecordsWithCustody(records)
  return useMemo(() => (gate.active ? resolveRecords(held, gate.identityOf, (s) => s.eventId) : held), [gate, held])
}

export function useEventSnapshots(eventId: string | null) {
  return useAsShown(useWholeAt(eventId ? [eventId] : []))
}

/** @deprecated use useEventSnapshots */
export const useChapterSnapshots = useEventSnapshots

/** Returns all snapshots for a list of event ids (all events in a chapter). */
export function useChapterEventSnapshots(eventIds: string[]) {
  return useAsShown(useWholeAt(eventIds))
}

export function useWorldSnapshots(worldId: string | null) {
  return useWorldStates(worldId, false)
}

/**
 * A book's records, each whole at its scene. With `keepOpening`, a later book's
 * opening too (issue #698): the state each shared character ended the book
 * before in, for a resolver to start from; without, the book's own records
 * only, as screens that list records by scene want them.
 */
function useWorldStates(worldId: string | null, keepOpening: boolean) {
  const gate = useGate()
  const opening = useOpening(worldId).people
  const all = useLiveQuery(
    () =>
      worldId
        ? db.characterSnapshots.where('worldId').equals(worldId).toArray()
        : [],
    [worldId],
    []
  )
  const reached = useMemo(() => all.filter((s) => gate.hasReached(s.eventId)), [all, gate])
  return useAsShown(useWhole(reached, opening, keepOpening))
}

/** Pure selection logic — exported for testing. A person's state stays in their era (`stateEngine`).
 *  @param timelineEventIds When provided, only snapshots whose eventId is in this set
 *  are considered: the map's playback scope, narrower than an era. */
export function selectBestCharacterSnapshots(
  all: PersonRecord[],
  activeEventId: string | null,
  story: Story,
  timelineEventIds?: Set<string>
): CharacterSnapshot[] {
  const candidates = timelineEventIds ? all.filter((s) => timelineEventIds.has(s.eventId)) : all
  // No records gives back the same empty array, so a memo downstream keeps its reference.
  if (candidates.length === 0) return candidates as CharacterSnapshot[]
  // Each part of the state from the last record that says it (Part B2).
  return stateAt({ people: candidates }, activeEventId, story).people
}

/** Pure single-character resolution — exported for testing. Each part of the state from the last record that says it (Part B2). */
export function resolveCharacterSnapshot(
  all: PersonRecord[],
  activeEventId: string | null,
  story: Story,
): CharacterSnapshot | undefined {
  return personAtScene(all, activeEventId, story)
}

/** Reports change current knowledge without inventing physical presence.
 * A direct state at or after a report takes precedence; rewinding before the
 * report restores the previous known state. Unknown whereabouts do not imply
 * death or loss of possessions. A knowledge fact tagged
 * `offstage-inventory-removed:<characterId>:<itemId>` establishes that a
 * previously recorded item is no longer held, without a presence snapshot.
 * This does not assign a new carrier/place or change the original record. */
export function applyReportedStates(
  snapshots: CharacterSnapshot[], facts: KnowledgeFact[], activeEventId: string | null,
  story: Story,
  records?: readonly PersonRecord[],
  custodyAt?: (itemId: string) => string | null,
): CharacterSnapshot[] {
  if (!activeEventId || facts.length === 0) return snapshots
  const activeKey = story.position(activeEventId)
  if (activeKey === -1) return snapshots
  const deaths = new Map<string, { fact: KnowledgeFact; key: number }>()
  const unknownLocations = new Map<string, { fact: KnowledgeFact; key: number }>()
  const relinquished = new Map<string, Map<string, { fact: KnowledgeFact; key: number }>>()
  for (const fact of facts) {
    if (!fact.readerLearnsAtEventId) continue
    const key = story.position(fact.readerLearnsAtEventId)
    if (key === -1 || key > activeKey || !story.sameEra(story.timelineOf(fact.readerLearnsAtEventId), story.timelineOf(activeEventId))) continue
    for (const tag of fact.tags) {
      if (tag.startsWith('offstage-inventory-removed:')) {
        const [characterId, itemId, extra] = tag.slice('offstage-inventory-removed:'.length).split(':')
        if (characterId && itemId && !extra) {
          const items = relinquished.get(characterId) ?? new Map<string, { fact: KnowledgeFact; key: number }>()
          if (key > (items.get(itemId)?.key ?? -Infinity)) items.set(itemId, { fact, key })
          relinquished.set(characterId, items)
        }
        continue
      }
      const prefix = tag.startsWith('offstage-death:') ? 'offstage-death:' : tag.startsWith('offstage-location-unknown:') ? 'offstage-location-unknown:' : null
      if (!prefix) continue
      const reports = prefix === 'offstage-death:' ? deaths : unknownLocations
      const characterId = tag.slice(prefix.length)
      if (key > (reports.get(characterId)?.key ?? -Infinity)) reports.set(characterId, { fact, key })
    }
  }
  if (deaths.size === 0 && unknownLocations.size === 0 && relinquished.size === 0) return snapshots
  return snapshots.map(snapshot => {
    const report = deaths.get(snapshot.characterId)
    const snapshotKey = story.position(snapshot.eventId)
    const lastSaid = (field: keyof PersonRecord) => records ? Math.max(-1, ...records.filter(r => r.characterId === snapshot.characterId && r[field] !== undefined && story.position(r.eventId) <= activeKey && story.sameEra(story.timelineOf(r.eventId),story.timelineOf(activeEventId))).map(r => story.position(r.eventId))) : snapshotKey
    const aliveKey=lastSaid('isAlive'), placeKey=lastSaid('currentLocationMarkerId')
    if (report && report.key > aliveKey && snapshot.isAlive) return { ...snapshot, isAlive: false, currentLocationMarkerId: null, currentMapLayerId: null, inventoryItemIds: [], statusNotes: report.fact.description }
    const whereabouts = unknownLocations.get(snapshot.characterId)
    let result = whereabouts && whereabouts.key > placeKey && snapshot.isAlive ? { ...snapshot, currentLocationMarkerId: null, currentMapLayerId: null, statusNotes: whereabouts.fact.description } : snapshot
    // A source can establish a handoff without bringing the former holder
    // into this scene. Remove only the reported objects; do not manufacture
    // a direct snapshot, a new location, or a replacement action/status.
    const removed = relinquished.get(snapshot.characterId)
    const reports = [...(removed ?? [])].flatMap(([itemId, removal]) => {
      const custodyScene=custodyAt?.(itemId)
      const heldKey=custodyScene ? story.position(custodyScene) : lastSaid('inventoryItemIds')
      // Custody may already have applied the handoff at this report's scene.
      // Keep its explanation until another direct record/custody statement,
      // even though there is no longer an item in this person's inventory.
      return (removal.key > heldKey || (removal.key === heldKey && removal.key > snapshotKey)) ? [{ itemId, ...removal }] : []
    })
    if (reports.length) {
      const ids = new Set(reports.map(row => row.itemId))
      result = { ...result, inventoryItemIds: result.inventoryItemIds.filter(id => !ids.has(id)), inventoryNotes: [result.inventoryNotes, ...new Set(reports.map(row => row.fact.description))].filter(Boolean).join('\n\n') }
    }
    return result
  })
}

/** Compatibility helper for consumers specifically resolving death reports. */
export function applyReportedDeaths(
  snapshots: CharacterSnapshot[], facts: KnowledgeFact[], activeEventId: string | null,
  story: Story,
): CharacterSnapshot[] {
  return applyReportedStates(snapshots, facts.filter(fact => fact.tags.some(tag => tag.startsWith('offstage-death:'))), activeEventId, story)
}

/** Returns the best (last-known) snapshot per character for the active event.
 *  When an event is active: for each character, finds the most recent snapshot
 *  at or before that event (by sortKey ordering).
 *  When no event is active: returns the most recently updated snapshot per character.
 *  Memoized for reference stability.
 *  @param timelineEventIds Optional scope — see selectBestCharacterSnapshots. Caller must
 *  memoize this Set to avoid triggering re-renders on every call. */
export function useBestSnapshots(
  worldId: string | null,
  activeEventId: string | null,
  timelineEventIds?: Set<string>
): CharacterSnapshot[] {
  // With the opening, so a character this book has not recorded yet is where the book before left them (issue #698).
  const all = useWorldStates(worldId, true)
  const story = useStory(worldId)
  const facts = useKnowledgeFacts(worldId)
  const resolved = useMemo(() => selectBestCharacterSnapshots(all, activeEventId, story, timelineEventIds), [all, activeEventId, story, timelineEventIds])
  return useHeld(resolved, worldId, activeEventId, story, facts)
}

const NO_STATES: CharacterSnapshot[] = []

/**
 * Resolved states holding what custody says (Part B1) — at the cursor; with
 * no moment chosen, at each state's own scene, which is where it was read
 * (`peopleAt`) — and with reported deaths applied.
 */
function useHeld(resolved: CharacterSnapshot[], worldId: string | null, activeEventId: string | null, story: Story, facts: KnowledgeFact[]): CharacterSnapshot[] {
  const holdings = useHoldings(worldId, activeEventId)
  const gate = useGate()
  const raw = useLiveQuery(() => worldId ? db.characterSnapshots.where('worldId').equals(worldId).toArray() : NO_RECORDS, [worldId], NO_RECORDS)
  const shown = useMemo(() => gate.active ? raw.map(r=>({...r, characterId:gate.identityOf(r.characterId)})) : raw, [raw, gate])
  const shownHoldings = useMemo(() => {
    if(!holdings || !gate.active)return holdings
    const heldBy=new Map<string,string[]>()
    for(const [id,items] of holdings.heldBy){
      const shownId=gate.identityOf(id)
      heldBy.set(shownId,[...new Set([...(heldBy.get(shownId)??[]),...items])])
    }
    return {...holdings,heldBy}
  },[holdings,gate])
  const atOwnScene = useRecordsWithCustody(activeEventId ? NO_STATES : resolved)
  return useMemo(
    () => applyReportedStates(activeEventId ? withHoldings(resolved, shownHoldings) : atOwnScene, facts, activeEventId, story, shown, itemId=>holdings?.ofItem.get(itemId)?.at ?? null),
    [resolved, holdings, shownHoldings, atOwnScene, facts, activeEventId, story, shown],
  )
}

/** Returns the last-known snapshot for a single character at or before the active event.
 *  Uses only that character's snapshots (cheaper than loading all world snapshots). */
export function useResolvedCharacterSnapshot(
  characterId: string | null,
  worldId: string | null,
  activeEventId: string | null
): CharacterSnapshot | undefined {
  const all = useCharacterSnapshots(characterId)
  const opening = useOpening(worldId).people
  const story = useStory(worldId)
  const facts = useKnowledgeFacts(worldId)
  // Their own records only: for a reader, `useCharacterSnapshots` also brings anyone revealed to be them. After the book's opening (issue #698).
  const resolved = useMemo(
    () => (!characterId ? NO_STATES : [resolveCharacterSnapshot(withOpening(all.filter((s) => s.characterId === characterId), opening.filter((r) => r.characterId === characterId)), activeEventId, story)].filter((snapshot): snapshot is CharacterSnapshot => !!snapshot)),
    [characterId, activeEventId, all, opening, story],
  )
  return useHeld(resolved, worldId, activeEventId, story, facts)[0]
}

/** The record at this very scene, as stored: only what the scene says (Part B2). */
export async function fetchSnapshot(characterId: string, eventId: string): Promise<PersonRecord | undefined> {
  return db.characterSnapshots
    .where('[characterId+eventId]')
    .equals([characterId, eventId])
    .first()
}

/**
 * A person's whole state before scene `eventId`, not counting a record at it:
 * what a write here repeats, or starts from. Each part from the last record
 * that says it (Part B2), in the scene's era (`stateBefore`).
 */
async function personBefore(records: PersonRecord[], eventId: string, worldId: string): Promise<CharacterSnapshot | undefined> {
  return personAtScene(records.filter((r) => r.eventId !== eventId), eventId, await loadStory(worldId))
}

/**
 * How to treat a write that says exactly what the last record already said.
 *
 * `confirmUnchanged` is what a writer pressing **Record state** means. The
 * dedupe below is right for the writes nobody asked for — an item cascade, a
 * bulk field set, an AI import — where a duplicate row is noise. It is wrong
 * for the one interaction the quick form exists for.
 *
 * A writer walked down a chapter's cast, saw *no state recorded*, opened the
 * form, found it prefilled with the room the character was already in, and
 * pressed the button. Nothing happened: no row, no toast, no error, and the
 * panel went on inviting them to record it. It fired on nine of sixty-two cast
 * rows — every scene set in the same room as the one before it — and three
 * chapters of recording appeared to work and did not land. The guide promises
 * this exact case by name: *"makes confirming that somebody hasn't moved a
 * single click."*
 *
 * The confirmation is not redundant, either. A resolved state is *last known*;
 * a record at this scene is an assertion **about this scene**, which is what
 * the writer was asked for and what `stale-snapshot` counts.
 */
export interface UpsertSnapshotOptions {
  /** Write a record even when it matches the last known state. */
  confirmUnchanged?: boolean
  /**
   * The facets the act is about, said even where they repeat the state before
   * (Part B2): the header placing its cast, where they may already have been,
   * is saying so of this scene, and keeps them there however an earlier scene
   * is later changed. Every other facet is said only where it changes.
   */
  says?: readonly Facet[]
}

/** What a write gives: a person's state at a scene. The inventory may ride along, and is not stored — it is custody's (Part B1). */
export type SnapshotWrite = Omit<CharacterSnapshot, 'id' | 'sortKey' | 'createdAt' | 'updatedAt' | 'inventoryItemIds'> & { inventoryItemIds?: string[] }

/**
 * Say what scene `eventId` says of `characterId` — the one write of a person's
 * state (Part B3). The scene is its own argument, never a field of what is
 * said, so a resolved state from an earlier scene cannot carry its scene into
 * the write (CLAUDE.md, "a resolved snapshot is not a record at this scene").
 *
 * Only what changes is stored (`toSay`): a facet equal to the state before the
 * scene says nothing, unless the scene says it already or the act is about it
 * (`says`). The inventory is custody's (Part B1), and is not said here.
 */
export async function sayPerson(
  worldId: string,
  characterId: string,
  eventId: string,
  said: PersonSaid,
  options: UpsertSnapshotOptions = {},
): Promise<PersonRecord> {
  /*
    One transaction, so the look for a state here and the write that follows
    are one step. Apart, two writes for the same person at the same scene —
    making a place from the header note while the line itself was applied —
    each found none and each added one: writer run 5 found two states for one
    character at one scene (W5-4). `rw?` joins a caller's transaction where it
    covers these tables, as `handItemTo`'s does, and opens its own otherwise.
  */
  // An async scope, so Dexie follows the native awaits inside (\`inOneWrite\`'s note): the opening's are several calls deep.
  return db.transaction('rw?', [db.characterSnapshots, ...STORY_TABLES, db.operations, db.tombstones], async () => sayPersonNow(worldId, characterId, eventId, said, options))
}

/**
 * `sayPerson`, given a whole state at a scene — for a writer that holds one,
 * as tests and bulk writers do. What repeats the state before is not stored.
 */
export async function upsertSnapshot(
  data: SnapshotWrite,
  options: UpsertSnapshotOptions = {},
): Promise<PersonRecord> {
  const { worldId, characterId, eventId, isAlive, revived, currentLocationMarkerId, currentMapLayerId, travelModeId, statusNotes, inventoryNotes } = data
  return sayPerson(worldId, characterId, eventId, { isAlive, revived, currentLocationMarkerId, currentMapLayerId, travelModeId, statusNotes, inventoryNotes }, options)
}

async function sayPersonNow(
  worldId: string,
  characterId: string,
  eventId: string,
  data: PersonSaid,
  options: UpsertSnapshotOptions,
): Promise<PersonRecord> {
  const now = Date.now()
  const sortKey = await computeSortKey(eventId)
  // This book's records, after its opening: a later book of a series starts where the one before it ended (issue #698).
  const opening = (await openingOf(worldId, ['people'])).people.filter((r) => r.characterId === characterId)
  const own = withOpening(inBook(await db.characterSnapshots.where('characterId').equals(characterId).toArray(), worldId), opening)
  const here = own.find((r) => r.eventId === eventId)
  const before = await personBefore(own, eventId, worldId)
  /*
    A record says only what its scene says (Part B2): what the act is about,
    what the scene already said, and what changes here. A caller's copy of
    the state before is that state already, and is not stored again: a copy
    is what stopped a correction at the next record.
  */
  const said = toSay(data, before, here, options.says)
  // `revived` marks this scene, and is the scene's own word whenever it is given.
  const revived = data.revived !== undefined ? { revived: data.revived } : {}

  // If a record already exists for this exact event, update it in-place
  if (here) {
    await journalUpdate('characterSnapshot', db.characterSnapshots, here.id, { ...said, ...revived, sortKey, updatedAt: now })
    return (await db.characterSnapshots.get(here.id))!
  }

  // Nothing new here, and nobody asked for it: no record. A first record is made whatever it says — they are recorded, from here.
  if (before && Object.keys(said).length === 0 && !data.revived && !options.confirmUnchanged) return before

  const record: PersonRecord = {
    worldId,
    characterId,
    eventId,
    ...said,
    ...(data.revived ? { revived: true } : {}),
    id: generateId(),
    sortKey,
    createdAt: now,
    updatedAt: now,
  }
  return journalCreate('characterSnapshot', db.characterSnapshots, record)
}

/**
 * Record the fates a scene's header gives (`planHeader`): who dies there and
 * who comes back, as one undo step.
 *
 * Only `isAlive` and `revived` change. A state already recorded at this scene
 * keeps everything else it says. Otherwise a new one says whether they live —
 * and clears the notes on them, as a fate always has — and nothing else: where
 * they were and the rest are read from the records before it (Part B2). The
 * scene is given as this one, never spread from the last state, which is an
 * earlier scene's record (see CLAUDE.md, "a resolved snapshot is not a record
 * at this scene").
 */
export async function recordFates(
  worldId: string,
  eventId: string,
  fates: ReadonlyArray<{ characterId: string; isAlive: boolean; revived: boolean }>,
): Promise<void> {
  if (fates.length === 0) return
  await journalGroup(async () => {
    for (const { characterId, isAlive, revived } of fates) {
      const here = await db.characterSnapshots.where('[characterId+eventId]').equals([characterId, eventId]).first()
      // A state here keeps the rest of what it says; a new one clears the notes, as a fate always has.
      await sayPerson(worldId, characterId, eventId, here ? { isAlive, revived } : { isAlive, revived, statusNotes: '' }, { confirmUnchanged: true, says: ['alive'] })
    }
  }, { label: fates.length === 1 ? (fates[0].isAlive ? 'Alive at this scene' : 'Died at this scene') : 'Fates at this scene' })
}

/**
 * The header names where a scene happens and who is in it; this makes the
 * records say so — each person in the cast at the scene's place, at this scene.
 *
 * It is "Place all N at …" on the map, made by writing the header rather than
 * by a second visit. A third writer run recorded 95 states that way, one scene
 * at a time, after writing every one of those scenes with a header that
 * already said it.
 *
 * - A state already recorded **at this scene** is the writer's word and is
 *   left as it is — somebody in the cast but elsewhere stays elsewhere — with
 *   two exceptions, states that never said where they are here:
 *   - one at the scene's old place (`previousPlaceId`) follows the scene when
 *     its place changes, since it was only ever saying "here";
 *   - at a scene that had no place until now, one whose place is only carried
 *     from the state before it — written at this scene for something else, an
 *     item handed over or a death — is put at the scene's place: with no place
 *     to be away from, it was never saying "elsewhere". A hand-off typed with a
 *     place not yet made left its holder at the place they came from, and the
 *     checker took that for the writer's word.
 * - Somebody whose last state says they are dead is left out, as on the map.
 * - Somebody already there needs no state, and gets none.
 *
 * A new state carries the rest of the last one (`quickStateWrite`), with the
 * scene given as this one. One undo step.
 */
export async function placeCastAtScene(
  worldId: string,
  eventId: string,
  cast: readonly string[],
  placeId: string | null,
  previousPlaceId: string | null,
): Promise<void> {
  if (!placeId || cast.length === 0) return
  const story = await loadStory(worldId)
  const marker = await db.locationMarkers.get(placeId)
  if (!marker) return
  await journalGroup(async () => {
    for (const characterId of cast) {
      const own = inBook(await db.characterSnapshots.where('characterId').equals(characterId).toArray(), worldId)
      const here = own.find((s) => s.eventId === eventId)
      if (here) {
        const before = resolveCharacterSnapshot(own.filter((s) => s.id !== here.id), eventId, story)
        // Carried: it says no place here (Part B2), or says the one it had already.
        const carried = here.currentLocationMarkerId === undefined || here.currentLocationMarkerId === (before?.currentLocationMarkerId ?? null)
        // Never given a place anywhere yet (e.g. Wizard Step 3's empty opening record):
        // saying "nowhere" is not saying "not here", even if the scene already had its place.
        const nowhereYet = (here.currentLocationMarkerId ?? null) === null && (before?.currentLocationMarkerId ?? null) === null
        const atOldPlace = !!previousPlaceId && previousPlaceId !== placeId && here.currentLocationMarkerId === previousPlaceId
        if (((carried && !previousPlaceId) || nowhereYet || atOldPlace) && here.currentLocationMarkerId !== placeId) {
          await sayPerson(worldId, characterId, eventId, { currentLocationMarkerId: placeId, currentMapLayerId: marker.mapLayerId ?? null }, { says: ['place'] })
        }
        continue
      }
      const prev = resolveCharacterSnapshot(own, eventId, story)
      if (prev && !prev.isAlive) continue
      /*
        Somebody already there is recorded here too. "Already there" was
        carried from an earlier scene, so the header's word about this one
        hung on that scene: writer run 11 gave an earlier scene a header
        putting Anna in the Vault, and this scene, whose own header said the
        Quay, followed her there (W-2). The header said so, and that is a
        statement about this scene.
      */
      await sayPerson(worldId, characterId, eventId, {
        isAlive: true, currentLocationMarkerId: placeId, currentMapLayerId: marker.mapLayerId ?? null, statusNotes: '',
      }, { confirmUnchanged: true, says: ['place'] })
    }
  }, { label: 'Where the cast is' })
}

/**
 * The records at `sceneIds` made sparse (`sparseWorld`, Part B2), for a bulk
 * write that put whole-state records in place of acts — the chapter AI
 * import, the sequel's opening states. Called after custody is derived from
 * them (`rederiveCustodyAt`), since it takes their inventories out. Records
 * at other scenes are left as they were said.
 *
 * Not journalled: like `rederiveCustodyAt`, it is part of a write past the
 * journal, whose caller resets it (`markJournalDiscontinuity`).
 */
export async function sparseAt(worldId: string, sceneIds: readonly string[]): Promise<void> {
  if (sceneIds.length === 0) return
  await db.transaction('rw', [db.characterSnapshots, db.knowledgeFacts, ...STORY_TABLES], async () => {
    const records = await db.characterSnapshots.where('worldId').equals(worldId).toArray()
    const events = await db.events.where('worldId').equals(worldId).toArray()
    const story = await loadStory(worldId)
    const scenes = new Set(sceneIds)
    const facts = await db.knowledgeFacts.where('worldId').equals(worldId).toArray()
    await db.characterSnapshots.bulkPut(sparseWorld(records, events, story, facts).filter((r) => scenes.has(r.eventId)))
  })
}

export async function deleteSnapshot(id: string) {
  await journalDelete('characterSnapshot', db.characterSnapshots, id, async () => {
    await db.characterSnapshots.delete(id)
  })
}

/**
 * Record a character at a scene's setting, keeping everything else they had.
 *
 * This is the continuity checker's "Move to <place>" fix, and it used to look
 * for the state to carry forward with `sn.eventId === eventId` — a snapshot at
 * the very scene being fixed. But that fix is only ever offered when no such
 * snapshot exists (an assertion there is the writer's word, not a gap), so the
 * lookup found nothing every time and every fallback fired: the character was
 * written alive, empty-handed, with no notes and no travel mode. Applied over
 * an ensemble from "Fix all", it emptied eight characters' hands at once and
 * revived anyone who had died, and the checker then reported the resurrection
 * it had just performed. Undo recovered it, but the label said only "Added
 * character state" — and the point of a fix-it button is that you stop looking.
 *
 * Now it says where they are and nothing else (Part B3): what they hold, their
 * notes and whether they live are read from the records before, so there is
 * nothing for it to carry and nothing for it to empty.
 */
export async function moveCharacterToScene(
  args: { worldId: string; characterId: string; eventId: string; markerId: string },
): Promise<void> {
  const marker = await db.locationMarkers.get(args.markerId)
  if (!marker) return
  // Where they are, and nothing else: the rest is read from the records before (Part B2), and cannot be emptied here.
  await sayPerson(args.worldId, args.characterId, args.eventId, { currentLocationMarkerId: marker.id, currentMapLayerId: marker.mapLayerId })
}

/**
 * Keep `itemId` in the holder's hands through the later records that lacked
 * it — chosen by `itemCarryPlan`, and only when the writer asks. Custody (Part
 * B1): at those scenes they let go of it only because a record from before
 * custody stopped listing it, and that is taken back. One `journalGroup`, so
 * one undo puts every scene back.
 */
export async function carryItemForward(targets: CharacterSnapshot[], itemId: string): Promise<void> {
  if (targets.length === 0) return
  await journalGroup(async () => {
    for (const s of targets) await keepHolding(itemId, s.eventId, s.characterId)
  })
}

/**
 * Seam for e2e specs: every person's record read whole at its own scene
 * (`wholeRecords`, Part B2), as the screens read them — a stored record says
 * only what its scene said. Same flag as `__pwdb` in `database.ts`: present in
 * dev and in a build made with `VITE_E2E=1`, absent from a released bundle.
 */
export interface E2EPersonSeam {
  records: () => Promise<CharacterSnapshot[]>
}

if (import.meta.env.DEV || import.meta.env.VITE_E2E) {
  ;(window as unknown as { __pwperson?: E2EPersonSeam }).__pwperson = {
    async records() {
      const all = await db.characterSnapshots.toArray()
      const worlds = [...new Set(all.map((r) => r.worldId))]
      const out: CharacterSnapshot[] = []
      for (const w of worlds) out.push(...wholeRecords(all.filter((r) => r.worldId === w), await loadStory(w)))
      return out
    },
  }
}
