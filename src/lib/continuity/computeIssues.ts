import type { IssueKind } from './issueKinds'
import { pixelDist } from '@/lib/mapScale'
import { assessTravel, ROUTE_SPEED_MULTIPLIERS } from '@/lib/travelTime'
import { computeInWorldDays, provisionallyDatedEvents } from '@/lib/inWorldTime'
import { storyOf } from '@/lib/stateEngine'
import { placesOnOneDay, timeScenes } from '@/lib/storyTime'
import { ageInYears, daysPerYear, formatInWorldDate } from '@/lib/calendar'
import { statedGap, contradicts } from '@/lib/statedGaps'
import { plural } from '@/lib/plural'
import { GONE_STATUSES, REBUILT_STATUS } from '@/lib/locationStatus'
import { TERMINAL_CONDITIONS, RESTORED_CONDITION } from '@/lib/itemCondition'
import { computeKnowledgeAnachronisms } from '@/lib/knowledgeAnachronisms'
import { computeDeadKnowerIssues } from '@/lib/knowledgeRevealContinuity'
import { computeProseMentionIssues, computeKnowledgeLeaks } from '@/lib/proseContinuity'
import { uncheckedFacts } from '@/lib/spoilerWords'
import { proseCraftIssues } from './proseCraft'
import type { ProseReport } from '@/lib/proseChecks'
import { placeQuote, prepareScenes } from '@/lib/auditReply'
import { computeItemHandoffIssues } from '@/lib/itemHandoff'
import { computeThreadIssues } from '@/lib/threadContinuity'
import type {
  Chapter, Character, CharacterMovement, CharacterSnapshot, CrossTimelineArtifact,
  Faction, FactionMembership, FactionRelationship, Item, ItemPlacement, ItemSnapshot,
  KnowledgeFact, KnowledgeReveal, LocationMarker, LocationSnapshot, MapLayer, PlotThread,
  MapRegion, MapRegionSnapshot, MapRoute, Relationship, RelationshipSnapshot,
  SceneText, Timeline, TravelMode, World, WorldEvent, AuditFinding,
} from '@/types'
import { bookPosition } from '@/lib/bookOrder'

// ── Geometry helpers ──────────────────────────────────────────────────────────

/** Point-in-polygon test using ray casting */
function pointInPolygon(px: number, py: number, polygon: Array<{ x: number; y: number }>): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x, yi = polygon[i].y
    const xj = polygon[j].x, yj = polygon[j].y
    if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)) {
      inside = !inside
    }
  }
  return inside
}

/** Check if line segment (ax,ay)→(bx,by) intersects segment (cx,cy)→(dx,dy) */
function segmentsIntersect(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number
): boolean {
  const d1x = bx - ax, d1y = by - ay
  const d2x = dx - cx, d2y = dy - cy
  const cross = d1x * d2y - d1y * d2x
  if (Math.abs(cross) < 1e-10) return false // parallel
  const t = ((cx - ax) * d2y - (cy - ay) * d2x) / cross
  const u = ((cx - ax) * d1y - (cy - ay) * d1x) / cross
  return t >= 0 && t <= 1 && u >= 0 && u <= 1
}

/** Check if segment AB crosses or touches polygon (path traversal test) */
function pathCrossesPolygon(
  ax: number, ay: number, bx: number, by: number,
  polygon: Array<{ x: number; y: number }>
): boolean {
  if (polygon.length < 3) return false
  if (pointInPolygon(ax, ay, polygon) || pointInPolygon(bx, by, polygon)) return true
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    if (segmentsIntersect(ax, ay, bx, by, polygon[i].x, polygon[i].y, polygon[j].x, polygon[j].y)) return true
  }
  return false
}

// ── types ─────────────────────────────────────────────────────────────────────

/**
 * `note` is a craft observation, not a contradiction (**N4**).
 *
 * On the shipped Monte Cristo the checker reported 50 warnings, of which 35
 * were of this shape: twelve "long run of one POV", nineteen dangling or dormant
 * subplots, thirteen characters leaving a faction with nobody replacing them —
 * every one of which is Dumas writing a novel rather than making a mistake.
 * Filed with the same triangle as "this object is in two places at once", they
 * train the writer to skim, and the one that mattered was row 1 of 50.
 *
 * A note says "fine if it is deliberate" and is ranked below both an error and a
 * warning. It is still reported, because on somebody else's book it may be the
 * thing they wanted to know.
 */
export type IssueSeverity = 'error' | 'warning' | 'note'

export interface Issue {
  id: string
  severity: IssueSeverity
  category: 'character' | 'item' | 'relationship' | 'faction' | 'pov' | 'prose' | 'thread' | 'world'
  /** What sort of fault this is, within its category — see `issueKinds.ts`. */
  kind: IssueKind
  message: string
  detail?: string
  navigatePath?: string
  eventId?: string
  /** The words the finding rests on, each where it is in the book: an AI audit's quotes (`auditReply.ts`). */
  quotes?: Array<{ text: string; chapter: number | null; navigatePath: string; eventId: string }>
  /**
   * An optional one-click fix, applied by the checker without leaving it.
   *
   * This was shaped for a single check — `{ label, eventId, setTravelDays }` —
   * so the panel could offer a fix for exactly one of twenty-eight kinds. The
   * Highbarrow review's strongest finding was that the snapshot warnings send
   * you to the chapter and no further, so the shape is a union now and the
   * checker dispatches on `kind`.
   */
  fix?:
    | { kind: 'travelDays'; label: string; eventId: string; setTravelDays: number }
    | { kind: 'flashback'; label: string; eventId: string }
    | { kind: 'initialSnapshot'; label: string; eventId: string; characterId: string }
    | { kind: 'clearPov'; label: string; eventId: string }
    | { kind: 'addMention'; label: string; eventId: string; characterIds: string[] }
    | { kind: 'moveHere'; label: string; eventId: string; characterId: string; markerId: string }
    /*
      Says where a subplot lands. Not a dismissal: the scene is named in the
      label, so the writer sees the assertion before agreeing to it — which is
      what the cast fix failed to do when it silently wrote four people into a
      room they were not in.
    */
    | { kind: 'resolveThread'; label: string; threadId: string; eventId: string }
    /** Says a departure from a faction is final — see `FactionMembership`. */
    | { kind: 'leavesForGood'; label: string; membershipId: string }
    /** Takes back one recorded state — see `wrong-era-state`. Undo puts it back. */
    | { kind: 'removeSnapshot'; label: string; snapshotId: string }
}

/** Everything the checks read — the ContinuityChecker gathers these via hooks
 *  and passes them through unchanged. Plain data in, issues out. */
export interface ContinuityInput {
  worldId: string | undefined
  world: World | undefined
  chapters: Chapter[]
  /** Each timeline's start (`dayOffset`) and so its era: see `inWorldDay` and `carriesTo`. Its name says which era. */
  timelines: Array<Pick<Timeline, 'id' | 'dayOffset'> & Partial<Pick<Timeline, 'name'>>>
  allEvents: WorldEvent[]
  characters: Character[]
  rels: Relationship[]
  items: Item[]
  snapshots: CharacterSnapshot[]
  knowledgeFacts: KnowledgeFact[]
  knowledgeReveals: KnowledgeReveal[]
  sceneTexts: SceneText[]
  allRelSnaps: RelationshipSnapshot[]
  allItemPlacements: ItemPlacement[]
  allLocationSnapshots: LocationSnapshot[]
  allMarkers: LocationMarker[]
  allLayers: MapLayer[]
  travelModes: TravelMode[]
  allMovements: CharacterMovement[]
  artifacts: CrossTimelineArtifact[]
  allMapRoutes: MapRoute[]
  allMapRegions: MapRegion[]
  allRegionSnapshots: MapRegionSnapshot[]
  allFactions: Faction[]
  allMemberships: FactionMembership[]
  allFactionRels: FactionRelationship[]
  allItemSnapshots: ItemSnapshot[]
  plotThreads: PlotThread[]
  /**
   * A later book of a series (issue #698): how each person ended the book
   * before, and its name. Each person's life is read on from there, so one
   * dead at the end of book one and alive in book two with no revival is said.
   */
  opening?: { book: string; people: ReadonlyArray<Pick<CharacterSnapshot, 'characterId' | 'eventId'> & { isAlive?: boolean }> }
  /** What the last AI audit kept (`useAuditFindings`); each is shown only while every quote is still in the book. */
  auditFindings?: AuditFinding[]
  /** The prose pass's findings over the book (`checkBook`), once they have been run; and those dismissed. */
  proseReport?: ProseReport | null
  proseDismissed?: readonly string[]
}

/**
 * Runs every continuity check over a world's data and returns the found
 * issues. Extracted verbatim from the ContinuityChecker component so the
 * checks are pure and unit-testable; the component owns only data-fetching,
 * suppression state, and rendering.
 */
/** Every issue in a world, by every rule. A run is carried by `performance` as `kathala:checker`, as Part C measures it (next-plan.md). */
export function computeContinuityIssues(input: ContinuityInput): Issue[] {
  const started = performance.now()
  const issues = computeIssuesNow(input)
  performance.measure('kathala:checker', { start: started, end: performance.now() })
  return issues
}

function computeIssuesNow(input: ContinuityInput): Issue[] {
  const {
    worldId, world, chapters, timelines, allEvents, characters, rels, items, snapshots,
    knowledgeFacts, knowledgeReveals, sceneTexts, allRelSnaps, allItemPlacements,
    allLocationSnapshots, allMarkers, allLayers, travelModes, allMovements,
    artifacts, allMapRoutes, allMapRegions, allRegionSnapshots, allFactions,
    allMemberships, allFactionRels, allItemSnapshots, plotThreads, auditFindings = [], proseReport = null, proseDismissed = [],
  } = input

    const out: Issue[] = []

    const chapById  = new Map(chapters.map((c) => [c.id, c]))
    const charById  = new Map(characters.map((c) => [c.id, c]))
    const itemById  = new Map(items.map((i) => [i.id, i]))
    const eventById = new Map(allEvents.map((e) => [e.id, e]))
    // Absolute in-world day per event, so travel checks can use the elapsed
    // time between two points (which spans every event in between, and honors
    // explicit inWorldTime pins) rather than a single event's travelDays.
    /*
      With each timeline's start. Without it every timeline's clock began at day
      0 of the world's calendar, and the birth-date rule read a scene pinned to
      2 Rust 742 AL as 1 Firstwatch 1 BL: 43 false "before they were born" in
      writer run 10, while the Brief, which passed them, had the ages right.
    */
    const inWorldDay = computeInWorldDays(allEvents, chapters, timelines, { pinsSetClock: world?.pinsSetClock })
    const story = storyOf(allEvents, chapters, timelines, { pinsSetClock: world?.pinsSetClock })
    const undated = provisionallyDatedEvents(allEvents, chapters)
    const timelineOffsetById = new Map(timelines.map((t) => [t.id, t.dayOffset]))

    // Global event order comes from the shared book-position helper.
    const chapNumById = new Map(chapters.map((c) => [c.id, c.number]))
    function eventOrder(eventId: string): number {
      const ev = eventById.get(eventId)
      if (!ev) return -1
      return bookPosition(chapNumById.get(ev.chapterId) ?? 0, ev.sortOrder)
    }

    /*
      A person's state stays in their era (`stateEngine`): a record at scene
      `eventId` says nothing about them at a scene of another era. The checks
      below ask by position, so the position is turned back into its scene. A
      position no scene has (a membership's end, plus one) is answered as
      before eras.
    */
    const sceneAtOrder = new Map(allEvents.map((e) => [eventOrder(e.id), e.id]))
    function carriesTo(eventId: string, order: number): boolean {
      const at = sceneAtOrder.get(order)
      return at === undefined || story.sameEra(story.timelineOf(eventId), story.timelineOf(at))
    }

    // ── Shared lookup maps ──────────────────────────────────────────────────

    const markerById = new Map(allMarkers.map((m) => [m.id, m]))
    const layerById  = new Map(allLayers.map((l) => [l.id, l]))

    // Best region snapshot per region at a given event order
    const regionSnapHistory = new Map<string, Array<{ order: number; status: string }>>()
    for (const rs of allRegionSnapshots ?? []) {
      if (!regionSnapHistory.has(rs.regionId)) regionSnapHistory.set(rs.regionId, [])
      regionSnapHistory.get(rs.regionId)!.push({ order: eventOrder(rs.eventId), status: rs.status })
    }
    for (const hist of regionSnapHistory.values()) hist.sort((a, b) => a.order - b.order)

    function bestRegionStatus(regionId: string, atOrder: number): string | null {
      const hist = regionSnapHistory.get(regionId)
      if (!hist || hist.length === 0) return null
      let best: string | null = null
      for (const entry of hist) {
        if (entry.order <= atOrder) best = entry.status
        else break
      }
      return best
    }

    const regionsByLayer = new Map<string, MapRegion[]>()
    for (const region of allMapRegions ?? []) {
      if (!regionsByLayer.has(region.mapLayerId)) regionsByLayer.set(region.mapLayerId, [])
      regionsByLayer.get(region.mapLayerId)!.push(region)
    }

    const staleThreshold = world?.continuityStaleThreshold ?? 5

    // ── Character checks ────────────────────────────────────────────────────

    // Group snapshots by character
    const snapsByChar = new Map<string, CharacterSnapshot[]>()
    for (const snap of snapshots) {
      if (!snapsByChar.has(snap.characterId)) snapsByChar.set(snap.characterId, [])
      snapsByChar.get(snap.characterId)!.push(snap)
    }

    // Sorted alive-history per character (for dead-in-cast / before-intro checks)
    const snapsByCharSorted = new Map<string, Array<{ order: number; isAlive: boolean; eventId: string }>>()
    for (const snap of snapshots) {
      if (!snapsByCharSorted.has(snap.characterId)) snapsByCharSorted.set(snap.characterId, [])
      snapsByCharSorted.get(snap.characterId)!.push({ order: eventOrder(snap.eventId), isAlive: snap.isAlive, eventId: snap.eventId })
    }
    for (const arr of snapsByCharSorted.values()) arr.sort((a, b) => a.order - b.order)

    /**
     * Was this character already dead when the scene at `order` began?
     *
     * Strictly earlier, and that is the whole rule: both callers ask "is a dead
     * character in this scene's cast", and the snapshot *at* the scene is the
     * writer recording what happens in it. Including it made the record that
     * says "she dies here" mean "she was dead walking in", so every death scene
     * reported itself as a continuity error — with nothing the writer could do
     * about it, since the offered remedy is to mark the scene a flashback.
     *
     * Measured over the 21 shipped library worlds: 69 of the 96 dead-in-scene
     * warnings were the death scene itself, including *Count Dracula in
     * "Dracula Destroyed"*.
     */
    function isDeadAtOrder(charId: string, order: number): boolean {
      const hist = snapsByCharSorted.get(charId)
      if (!hist) return false
      let lastAlive: boolean | null = null
      for (const entry of hist) {
        if (entry.order >= order) break
        if (carriesTo(entry.eventId, order)) lastAlive = entry.isAlive
      }
      return lastAlive === false
    }

    /**
     * Where this character was last recorded at or before `order`.
     *
     * The delta model, read the way every screen reads it: the most recent
     * snapshot wins. `null` means nothing is recorded — either no snapshot yet,
     * or one that leaves the location blank — and a check that cannot tell
     * where somebody is has nothing to say about it.
     */
    function bestLocationAtOrder(charId: string, order: number): string | null {
      const snaps = snapsByChar.get(charId)
      if (!snaps) return null
      let best: { order: number; markerId: string | null } | null = null
      for (const sn of snaps) {
        const o = eventOrder(sn.eventId)
        if (o > order || !carriesTo(sn.eventId, order)) continue
        if (!best || o >= best.order) best = { order: o, markerId: sn.currentLocationMarkerId }
      }
      return best?.markerId ?? null
    }

    /*
      ── A scene set here, with somebody recorded there ──────────────────────

      The scene carries a place of its own and every character carries theirs,
      and until now nothing compared the two — so a scene set in The Ledger Room
      with a cast member recorded at The Flats drew no comment at all. That is
      the app's headline question ("where was she when he found the letter?")
      going unasked about its own data.

      **It asks about an *inferred* location, never an asserted one.** That is
      the distinction the first version missed, and it cost 32 warnings on the
      shipped *Neuromancer* (W23-1). Every one of that book's 118 (character ×
      scene) pairs carries its own snapshot with an explicit location, because
      the book is about people who are present without being in the room: Case
      rides Molly's simstim from a tug at Marcus Garvey Dock, Wintermute is an
      AI whose body is a mainframe in Berne, Dixie Flatline is a ROM construct,
      Linda Lee is dead and on Neuromancer's beach. A snapshot *at this scene*
      is the writer stating where somebody is; reporting it is telling them they
      are wrong about their own book — and the batch fix then rewrote all 32.

      A location carried forward from an earlier scene is a different thing: the
      app inferred it, nobody asserted it, and a disagreement with the scene's
      own place is an omission worth naming. That is the case this was built for
      (W19-4) and it still fires. It also makes the fix **additive** — it writes
      a record where there was none, rather than overwriting an authored one.

      Three more things keep it from crying wolf:

      - **A movement at this scene is an answer, not a contradiction.** People
        walk into rooms; that is what `CharacterMovement` records, and one
        naming this scene's place means they arrived.
      - **Silence is not disagreement.** No location recorded means no finding.
      - **Flashbacks are out.** Their place in the linear order is not where
        they sit in the story, so a look-back reads the wrong state for them.
    */
    /** Did the writer record this character's state at this very scene? */
    function hasOwnSnapshot(charId: string, eventId: string): boolean {
      return (snapsByChar.get(charId) ?? []).some((sn) => sn.eventId === eventId)
    }

    for (const ev of allEvents) {
      if (!ev.locationMarkerId || ev.isFlashback) continue
      const sceneMarker = markerById.get(ev.locationMarkerId)
      if (!sceneMarker) continue
      const evOrder = eventOrder(ev.id)
      const ch = chapById.get(ev.chapterId)

      for (const charId of ev.involvedCharacterIds) {
        const char = charById.get(charId)
        if (!char) continue
        // An assertion at this scene is the writer's word on it, not a gap.
        if (hasOwnSnapshot(charId, ev.id)) continue
        const whereRecorded = bestLocationAtOrder(charId, evOrder)
        if (!whereRecorded || whereRecorded === ev.locationMarkerId) continue

        const arrived = (allMovements ?? []).some(
          (m) => m.characterId === charId && m.eventId === ev.id && m.waypoints.includes(ev.locationMarkerId!))
        if (arrived) continue

        const at = markerById.get(whereRecorded)
        out.push({
          id: `scene-cast-elsewhere-${charId}-${ev.id}`,
          kind: 'scene-cast-elsewhere',
          severity: 'warning',
          category: 'character',
          message: `${char.name} is in "${ev.title || 'untitled'}" but recorded at "${at?.name ?? 'somewhere else'}"`,
          detail: `Ch. ${ch?.number ?? '?'} — the scene's setting is "${sceneMarker.name}", and nothing records where they are in it. Move them there, record the journey, or record where they really are.`,
          navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
          eventId: ev.id,
          /*
            No fix offered for someone already dead at this point. The warning
            still stands — they *are* recorded elsewhere — but "Move to X" for a
            corpse is an offer to walk it across town, and `dead-in-event` is
            already reporting the real fault beside this one.
          */
          fix: isDeadAtOrder(charId, evOrder)
            ? undefined
            : { kind: 'moveHere', label: `Move to ${sceneMarker.name}`, eventId: ev.id, characterId: charId, markerId: ev.locationMarkerId },
        })
      }
    }

    /*
      ── Back on a day somewhere else (issue #703, D-1) ──────────────────────

      The telling leaves someone's day for another of their days and comes
      back to it with them somewhere other than where it left them — the
      braided case, where two strands of the book each say where a person was
      on the same day. Moving through a day is travel, which `travel-dist`
      asks about, so it is not reported here: across the Library 764 person-
      days are that and 20 are this. Where someone is at a scene is their
      state there, as `scene-cast-elsewhere` reads it; an undated scene, or a
      flashback with no date of its own, takes no part (`placesOnOneDay`).
    */
    {
      const timed = timeScenes(allEvents, chapters, timelines, { pinsSetClock: world?.pinsSetClock })
      const timedById = new Map(timed.map((t) => [t.id, t]))
      const appearances = new Map<string, string[]>()
      for (const ev of allEvents) {
        for (const charId of ev.involvedCharacterIds) {
          const list = appearances.get(charId)
          if (list) list.push(ev.id)
          else appearances.set(charId, [ev.id])
        }
      }
      const days = placesOnOneDay(timed, appearances, (charId, eventId) => bestLocationAtOrder(charId, eventOrder(eventId)))
      for (const d of days) {
        const char = charById.get(d.personId)
        if (!char) continue
        for (const sceneId of d.backSceneIds) {
          const ev = eventById.get(sceneId)
          if (!ev) continue
          // Where the telling left them on this day: their last scene on it before this one.
          const before = d.sceneIds.slice(0, d.sceneIds.indexOf(sceneId))
          const leftAt = before.length ? eventById.get(before[before.length - 1]) : undefined
          const here = markerById.get(bestLocationAtOrder(d.personId, eventOrder(sceneId)) ?? '')
          const there = leftAt ? markerById.get(bestLocationAtOrder(d.personId, eventOrder(leftAt.id)) ?? '') : undefined
          const ch = chapById.get(ev.chapterId)
          const leftCh = leftAt ? chapById.get(leftAt.chapterId) : undefined
          const when = world?.calendar ? formatInWorldDate(world.calendar, d.day) : `day ${timedById.get(sceneId)?.wholeDay ?? d.day}`
          out.push({
            id: `same-day-elsewhere-${d.personId}-${sceneId}`,
            kind: 'same-day-elsewhere',
            severity: 'warning',
            category: 'character',
            message: `${char.name} is at "${here?.name ?? 'one place'}" in "${ev.title || 'untitled'}" and at "${there?.name ?? 'another'}" in "${leftAt?.title || 'untitled'}", on the same day`,
            detail: `Ch. ${ch?.number ?? '?'} comes back to ${when} after Ch. ${leftCh?.number ?? '?'} left them there somewhere else, and they are in scenes on other days in between. Check the dates, where they are, or that they travel between.`,
            navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
            eventId: ev.id,
          })
        }
      }
    }

    /*
      ── In a scene before they were born ────────────────────────────────────

      `birthDate` and the world calendar have been feeding the Writer's Brief's
      age readout for a while and no check ever read them. `ageInYears` returns
      null for a day before the birth date, which is exactly the finding.

      Both halves have to be set for this to say anything, so it is silent in
      every world that does not date its characters. A flashback only counts
      when it carries an explicit `inWorldTime` — otherwise its day is borrowed
      from the scene beside it, and a borrowed date is not evidence.
    */
    const calendar = world?.calendar
    if (calendar) {
      for (const ev of allEvents) {
        if (ev.isFlashback && ev.inWorldTime == null) continue
        const day = inWorldDay.get(ev.id)
        if (day == null) continue
        const ch = chapById.get(ev.chapterId)
        // Somebody on the phone has to be born too.
        for (const charId of [...ev.involvedCharacterIds, ...(ev.remoteCharacterIds ?? [])]) {
          const char = charById.get(charId)
          if (!char?.birthDate) continue
          if (ageInYears(calendar, char.birthDate, day) !== null) continue
          out.push({
            id: `age-unborn-${charId}-${ev.id}`,
            kind: 'age-unborn',
            severity: 'warning',
            category: 'character',
            message: `${char.name} is in "${ev.title || 'untitled'}" before they were born`,
            detail: `Ch. ${ch?.number ?? '?'} — ${formatInWorldDate(calendar, day)} is earlier than their birth date. Check the date, the birth date, or mark the scene a flashback.`,
            navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
            eventId: ev.id,
          })
        }
      }
    }

    // Event IDs where each character has a snapshot (for stale-snapshot check)
    const snapEventIdsByChar = new Map<string, Set<string>>()
    for (const snap of snapshots) {
      if (!snapEventIdsByChar.has(snap.characterId)) snapEventIdsByChar.set(snap.characterId, new Set())
      snapEventIdsByChar.get(snap.characterId)!.add(snap.eventId)
    }

    for (const [charId, charSnaps] of snapsByChar) {
      const char = charById.get(charId)
      if (!char) continue

      /*
        Alive again after dying — reported once, where it happens.

        This was the only check in the file that read the *earliest* state
        rather than the last one before the moment, and it flagged **every**
        alive snapshot after that death. Measured on an eight-chapter book:
        Gandalf dying in Ch.2 and returning in Ch.4 produced **five errors** —
        Ch.4, 5, 6, 7, 8 — and recording the return is what created them. The
        check could not be satisfied. Everything else here reads last-before,
        the way `isDeadAtOrder` and `bestLocationAtOrder` do, and so does this
        now: the return is the news, and after it the new state is just state.

        It is a **warning**, not an error. An error should be something that
        cannot be true — an item in two places at once. A resurrection is a
        genre.

        And it is silent when the snapshot carries `revived`, because then the
        writer has said what happened. That is the point of the flag: a
        suppression is keyed on a derived issue id, so moving the scene orphans
        it and the warning returns, and it says nothing to any other screen.
      */
      const byEra = new Map<string | null, Array<{ sn: (typeof charSnaps)[number]; order: number; day: number | null }>>()
      for (const sn of charSnaps) {
        const era = story.eraOf(sn.eventId)
        const ev = eventById.get(sn.eventId)
        const hasRealDay = !!ev && (!undated.has(sn.eventId) || timelineOffsetById.get(ev.timelineId) != null)
        const day = hasRealDay ? (inWorldDay.get(sn.eventId) ?? null) : null
        const entry = { sn, order: eventOrder(sn.eventId), day }
        const list = byEra.get(era)
        if (list) list.push(entry); else byEra.set(era, [entry])
      }

      // Dead when the book before ended (issue #698): this book's life is read on from there.
      const endedDead = input.opening?.people.find((p) => p.characterId === charId && p.isAlive === false)
      for (const eraHistory of byEra.values()) {
        const allDated = eraHistory.every((h) => h.day !== null)
        eraHistory.sort((a, b) =>
          allDated && a.day !== b.day
            ? (a.day as number) - (b.day as number)
            : a.order - b.order,
        )
        let wasDead: { order: number; eventId: string; day: number | null } | null = endedDead
          ? { order: -Infinity, eventId: endedDead.eventId, day: null }
          : null
        for (const { sn, order, day } of eraHistory) {
          if (!sn.isAlive) { wasDead = { order, eventId: sn.eventId, day }; continue }
          if (!wasDead) continue
          if (sn.revived) { wasDead = null; continue }

          const ev = eventById.get(sn.eventId)
          if (ev?.isFlashback) continue
          if (wasDead.day !== null && day !== null && day < wasDead.day) continue

          const ch = ev ? chapById.get(ev.chapterId) : undefined
          const before = wasDead.order === -Infinity ? input.opening?.book : undefined
          const deathEv = before ? undefined : eventById.get(wasDead.eventId)
          const deathCh = chapById.get(deathEv?.chapterId ?? '')
          const sameChapter = !before && !!ch && !!deathCh && ch.id === deathCh.id
          const where = before ? `at the end of ${before}` : `in Ch. ${deathCh?.number ?? '?'}`
          out.push({
            id: `dead-then-alive-${charId}-${sn.eventId}`,
            kind: 'dead-then-alive',
            severity: 'warning',
            category: 'character',
            message: sameChapter
              ? `${char.name} is alive again in Ch. ${ch.number} (“${ev?.title || 'Untitled'}”) after dying in “${deathEv?.title || 'Untitled'}”`
              : `${char.name} is alive again in Ch. ${ch?.number ?? '?'} after dying ${where}`,
            detail: before
              ? `${before}, the book before this one in the series, ends with ${char.name} dead. Tick "They came back in this scene" if they were revived, or correct one of the two records.`
              : sameChapter && deathEv?.title
                ? `Death recorded in Ch. ${deathCh.number} — ${deathEv.title}. Tick "They came back in this scene" if they were revived, or correct one of the two records.`
                : `Death recorded in Ch. ${deathCh?.number ?? '?'} — ${deathCh?.title ?? ''}. Tick "They came back in this scene" if they were revived, or correct one of the two records.`,
            navigatePath: `/worlds/${worldId}/manuscript/${ev?.chapterId ?? sn.eventId}`,
            eventId: sn.eventId,
          })
          // The return is the news. After it, being alive is simply being alive.
          wasDead = null
        }
      }

      // Snapshot referencing a deleted event
      for (const snap of charSnaps) {
        if (!eventById.has(snap.eventId)) {
          out.push({
            id: `orphan-snap-${snap.id}`,
            kind: 'orphan-snap',
            severity: 'warning',
            category: 'character',
            message: `${char.name} has a snapshot for a deleted scene`,
            detail: `Snapshot ID ${snap.id} — scene no longer exists`,
          })
        }
      }
    }

    /*
      ── A state in an era they are never in ─────────────────────────────────

      Before eras, handing an item over or putting it down took it from its
      last holder anywhere in the book, by writing them a state at this scene
      — so in a book braided from eras, people acquired states centuries from
      their own. Writer run 10 found them on the map in 742 AL and deleted them
      by hand, one History tab at a time. Writes no longer make them; this
      finds the ones already made.

      Only for somebody who is in a scene somewhere — in the cast, the POV, on
      the phone or mentioned — and in none of the state's era. Anyone the era
      names at all might be recorded there on purpose, offstage. In a book of
      one era, anybody named anywhere is named in it, so nothing is listed.
    */
    {
      const erasOf = new Map<string, Set<string | null>>()
      for (const ev of allEvents) {
        const named = [...ev.involvedCharacterIds, ...(ev.remoteCharacterIds ?? []), ...(ev.mentionedCharacterIds ?? []), ...(ev.povCharacterId ? [ev.povCharacterId] : [])]
        for (const id of named) {
          const set = erasOf.get(id) ?? new Set()
          set.add(story.eraOf(ev.id))
          erasOf.set(id, set)
        }
      }
      const timelineName = new Map(timelines.map((t) => [t.id, t.name ?? 'another timeline']))
      for (const snap of snapshots) {
        const ev = eventById.get(snap.eventId)
        const char = charById.get(snap.characterId)
        const theirs = erasOf.get(snap.characterId)
        if (!ev || !char || !theirs || theirs.has(story.eraOf(ev.id))) continue
        const ch = chapById.get(ev.chapterId)
        const era = timelineName.get(ev.timelineId) ?? 'another timeline'
        out.push({
          id: `wrong-era-state-${snap.id}`,
          kind: 'wrong-era-state',
          severity: 'warning',
          category: 'character',
          message: `${char.name} has a state in ${era}, an era they are in no scene of`,
          detail: `Ch. ${ch?.number ?? '?'} — "${ev.title || 'untitled'}". Remove the state, or put ${char.name} in a scene of that era if they belong there.`,
          navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
          eventId: ev.id,
          fix: { kind: 'removeSnapshot', label: 'Remove this state', snapshotId: snap.id },
        })
      }
    }

    // ── Dead character in non-flashback event cast ──────────────────────────────
    for (const ev of allEvents) {
      if (ev.isFlashback) continue
      const evOrder = eventOrder(ev.id)
      const ch = chapById.get(ev.chapterId)
      const checkedDead = new Set<string>()
      // On the phone is in the scene as much as on stage: a dead voice is the same contradiction.
      const castIds = [
        ...ev.involvedCharacterIds,
        ...(ev.remoteCharacterIds ?? []),
        ...(ev.povCharacterId ? [ev.povCharacterId] : []),
      ]
      for (const charId of castIds) {
        if (checkedDead.has(charId)) continue
        checkedDead.add(charId)
        if (!isDeadAtOrder(charId, evOrder)) continue
        const char = charById.get(charId)
        const isPov = ev.povCharacterId === charId
        out.push({
          id: `dead-in-event-${charId}-${ev.id}`,
          kind: 'dead-in-event',
          severity: 'warning',
          category: 'character',
          message: `Dead character ${char?.name ?? '?'} in "${ev.title || 'untitled'}"`,
          detail: `${char?.name ?? '?'} is dead at this point${isPov ? ' and is the POV' : ''} — Ch. ${ch?.number ?? '?'}. Mark as Flashback if intentional.`,
          navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
          eventId: ev.id,
        })
      }
    }

    // ── Character referenced before first snapshot ───────────────────────────
    // For each character, find their first event appearance and first snapshot order.
    // If first appearance precedes first snapshot (or no snapshot at all), raise one warning.
    const charFirstAppearance = new Map<string, { evOrder: number; ev: (typeof allEvents)[0] }>()
    const sortedEventsAsc = [...allEvents].sort((a, b) => eventOrder(a.id) - eventOrder(b.id))
    for (const ev of sortedEventsAsc) {
      if (ev.isFlashback) continue
      const castIds = [
        ...ev.involvedCharacterIds,
        ...(ev.povCharacterId ? [ev.povCharacterId] : []),
      ]
      for (const charId of castIds) {
        if (!charFirstAppearance.has(charId)) {
          charFirstAppearance.set(charId, { evOrder: eventOrder(ev.id), ev })
        }
      }
    }
    for (const [charId, { evOrder, ev }] of charFirstAppearance) {
      if (!charById.has(charId)) continue
      const charHist = snapsByCharSorted.get(charId)
      const firstSnapOrder = charHist && charHist.length > 0 ? charHist[0].order : undefined
      if (firstSnapOrder !== undefined && firstSnapOrder <= evOrder) continue
      const char = charById.get(charId)
      const ch = chapById.get(ev.chapterId)
      out.push({
        id: `char-before-intro-${charId}`,
        kind: 'char-before-intro',
        severity: 'warning',
        category: 'character',
        message: `${char?.name ?? '?'} appears before any snapshot record`,
        detail: firstSnapOrder === undefined
          ? `First appears in "${ev.title || 'untitled'}" (Ch. ${ch?.number ?? '?'}) but has no snapshots at all`
          : `First appears in "${ev.title || 'untitled'}" (Ch. ${ch?.number ?? '?'}) but first snapshot is later in the timeline`,
        navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
        eventId: ev.id,
        /*
          The warning knew the character and the scene all along and still made
          the writer leave the panel, move the time cursor, open the character,
          find Current State and save — once per character, for an ensemble
          scene. There is nothing to ask them: an initial record is alive,
          nowhere in particular, carrying nothing, which is what "they exist
          from here" means. Anything more specific is an edit made afterwards,
          on a record that now exists.
        */
        fix: { kind: 'initialSnapshot', label: 'Record initial state here', eventId: ev.id, characterId: charId },
      })
    }

    // ── Stale snapshot warning ────────────────────────────────────────────────
    // Warn when a character is involved in staleThreshold+ consecutive events without a snapshot update.
    const involvedEventsByChar = new Map<string, Array<(typeof allEvents)[0]>>()
    for (const ev of sortedEventsAsc) {
      for (const charId of ev.involvedCharacterIds) {
        if (!involvedEventsByChar.has(charId)) involvedEventsByChar.set(charId, [])
        involvedEventsByChar.get(charId)!.push(ev)
      }
    }
    /*
      A scene set where the character's last state already puts them confirms
      that state. The header records its cast at its place, and writes nothing
      for somebody already there — a record saying what the last one said is
      not a statement — so a character who stays in one house for six scenes,
      each headed with it, had no record in any of them and was reported
      stale for it: the only warning in writer run 5's book, and a false one
      (W5-5).
    */
    const statesByChar = new Map<string, Array<{ order: number; at: string | null; eventId: string }>>()
    for (const snap of snapshots) {
      if (!statesByChar.has(snap.characterId)) statesByChar.set(snap.characterId, [])
      statesByChar.get(snap.characterId)!.push({ order: eventOrder(snap.eventId), at: snap.currentLocationMarkerId, eventId: snap.eventId })
    }
    for (const list of statesByChar.values()) list.sort((a, b) => a.order - b.order)
    const placeAt = (charId: string, order: number): string | null => {
      let at: string | null = null
      for (const s of statesByChar.get(charId) ?? []) {
        if (s.order > order) break
        if (carriesTo(s.eventId, order)) at = s.at
      }
      return at
    }
    for (const [charId, charEvents] of involvedEventsByChar) {
      const char = charById.get(charId)
      if (!char) continue
      const snapEventSet = snapEventIdsByChar.get(charId) ?? new Set<string>()
      let streakStart: (typeof allEvents)[0] | null = null
      let streakCount = 0
      for (const ev of charEvents) {
        const confirmed = !!ev.locationMarkerId && placeAt(charId, eventOrder(ev.id)) === ev.locationMarkerId
        if (snapEventSet.has(ev.id) || confirmed) {
          streakStart = null
          streakCount = 0
        } else {
          streakCount++
          if (!streakStart) streakStart = ev
          if (streakCount === staleThreshold) {
            const startCh = chapById.get(streakStart.chapterId)
            const endCh = chapById.get(ev.chapterId)
            out.push({
              id: `stale-snapshot-${charId}-${streakStart.id}`,
              kind: 'stale-snapshot',
              severity: 'warning',
              category: 'character',
              message: `${char.name}'s state may be stale (${streakCount}+ scenes without update)`,
              detail: `Involved from Ch. ${startCh?.number ?? '?'} to Ch. ${endCh?.number ?? '?'} with no snapshot update`,
              navigatePath: `/worlds/${worldId}/manuscript/${streakStart.chapterId}`,
              eventId: streakStart.id,
            })
          }
        }
      }
    }

    // ── Location destroyed check ─────────────────────────────────────────────

    // Group location snapshots by locationMarkerId
    const locSnapsByMarker = new Map<string, { order: number; status: string }[]>()
    for (const ls of allLocationSnapshots ?? []) {
      if (!locSnapsByMarker.has(ls.locationMarkerId)) locSnapsByMarker.set(ls.locationMarkerId, [])
      locSnapsByMarker.get(ls.locationMarkerId)!.push({ order: eventOrder(ls.eventId), status: ls.status })
    }
    // Sorted, because `loc-resurrected` reads this as a history and not as a
    // set. The destroyed-location check below only asks whether *any* earlier
    // snapshot was destroyed, so the order was never load-bearing until now.
    for (const hist of locSnapsByMarker.values()) hist.sort((a, b) => a.order - b.order)

    /*
      Where a state's place was said. A state at a scene its character is not
      in — the one a hand-off leaves the giver, an item taken out of their
      hands — carries their place on from their last, and says nothing new
      about it: Vane, last at the inn before it burned, was "at a destroyed
      location" in a chapter he was nowhere near, because Agnes took the lancet
      from him there (writer run 7, W7-5). Such a state is judged by when its
      place was last said, by a state of theirs at a scene they were in or one
      that moved them.
    */
    const placeSaidAt = new Map<string, number>()
    {
      const byCharacter = new Map<string, CharacterSnapshot[]>()
      for (const s of snapshots) byCharacter.set(s.characterId, [...(byCharacter.get(s.characterId) ?? []), s])
      for (const own of byCharacter.values()) {
        own.sort((a, b) => eventOrder(a.eventId) - eventOrder(b.eventId))
        let prev: CharacterSnapshot | null = null
        for (const s of own) {
          const ev = eventById.get(s.eventId)
          const there = !!ev && ((ev.involvedCharacterIds ?? []).includes(s.characterId) || ev.povCharacterId === s.characterId)
          const carried = !there && prev !== null && prev.currentLocationMarkerId === s.currentLocationMarkerId
          placeSaidAt.set(s.id, carried ? placeSaidAt.get(prev!.id)! : eventOrder(s.eventId))
          prev = s
        }
      }
    }

    for (const snap of snapshots) {
      if (!snap.currentLocationMarkerId) continue
      const snapOrder = placeSaidAt.get(snap.id) ?? eventOrder(snap.eventId)
      const locHistory = locSnapsByMarker.get(snap.currentLocationMarkerId)
      if (!locHistory) continue

      // Any destroyed/ruined snapshot before this event. Not *at* it: the
      // scene a place falls in is one its people are standing in when it does,
      // as the scene someone dies in is one they walk into alive.
      const wasDestroyed = locHistory.some(
        (ls) => ls.order < snapOrder && (ls.status === 'destroyed' || ls.status === 'ruined')
      )
      if (!wasDestroyed) continue

      const char = charById.get(snap.characterId)
      const ev = eventById.get(snap.eventId)
      const ch = ev ? chapById.get(ev.chapterId) : undefined
      const marker = allMarkers.find((m) => m.id === snap.currentLocationMarkerId)
      out.push({
        id: `loc-destroyed-${snap.characterId}-${snap.eventId}`,
        kind: 'loc-destroyed',
        severity: 'warning',
        category: 'character',
        message: `${char?.name ?? '?'} is at a destroyed location in Ch. ${ch?.number ?? '?'}`,
        detail: `"${marker?.name ?? snap.currentLocationMarkerId}" was destroyed before this scene`,
        navigatePath: `/worlds/${worldId}/manuscript/${ev?.chapterId ?? snap.eventId}`,
        eventId: snap.eventId,
      })
    }

    // ── Character inside destroyed/occupied region ───────────────────────────

    for (const snap of snapshots) {
      if (!snap.currentLocationMarkerId || !snap.currentMapLayerId) continue
      const marker = markerById.get(snap.currentLocationMarkerId)
      if (!marker) continue

      const snapOrder = eventOrder(snap.eventId)
      const char = charById.get(snap.characterId)
      const ev = eventById.get(snap.eventId)
      const ch = ev ? chapById.get(ev.chapterId) : undefined

      const layerRegions = regionsByLayer.get(snap.currentMapLayerId) ?? []
      for (const region of layerRegions) {
        if (region.vertices.length < 3) continue
        const status = bestRegionStatus(region.id, snapOrder)
        if (status !== 'destroyed' && status !== 'occupied') continue
        if (!pointInPolygon(marker.x, marker.y, region.vertices)) continue

        out.push({
          id: `char-in-region-${snap.characterId}-${snap.eventId}-${region.id}`,
          kind: 'char-in-region',
          severity: 'warning',
          category: 'character',
          message: `${char?.name ?? '?'} is inside a ${status} region in Ch. ${ch?.number ?? '?'}`,
          detail: `"${marker.name}" is inside "${region.name}" which is ${status} at this scene`,
          navigatePath: ev ? `/worlds/${worldId}/manuscript/${ev.chapterId}` : undefined,
          eventId: snap.eventId,
        })
      }
    }

    // ── Item checks ─────────────────────────────────────────────────────────

    // Group item placements by eventId
    const placementsByEvent = new Map<string, ItemPlacement[]>()
    for (const p of (allItemPlacements ?? [])) {
      if (!placementsByEvent.has(p.eventId)) placementsByEvent.set(p.eventId, [])
      placementsByEvent.get(p.eventId)!.push(p)
    }

    /*
      One object in two places at one scene.

      A blind run tried four times to make this fire through the UI and could
      not, and filed it as possibly dead code. It is not, but the reason it is
      hard to reach by hand is worth writing down: every write path deliberately
      prevents the contradiction rather than recording it. The Current State
      hand-off and the map panel's take the item off the previous holder, and
      `placeItemAtLocation` does the same when an item is put down. So what
      reaches this rule is a world that arrived already contradicting itself —
      an import, a merge, or a chapter generated by AI — which is exactly the
      case a writer cannot check by eye.

      It compares the records literally present at one scene. A holder recorded
      chapters earlier, with nothing since, is not compared: state resolves by
      last known, and this does not resolve. That was invisible while a write
      path had the same blind spot; it no longer does, so what remains is a
      limit on what this rule sees, not a way to produce what it misses.
    */
    const snapsByEvent = new Map<string, CharacterSnapshot[]>()
    for (const snap of snapshots) {
      if (!snapsByEvent.has(snap.eventId)) snapsByEvent.set(snap.eventId, [])
      snapsByEvent.get(snap.eventId)!.push(snap)
    }

    for (const [evId, evSnaps] of snapsByEvent) {
      const ev = eventById.get(evId)
      const ch = ev ? chapById.get(ev.chapterId) : undefined
      if (!ch) continue

      /*
        Two ways one object can be in two places, and only two.

        **Two people holding it.** A contradiction on its face, unless the item
        is a kind of thing rather than an object — several people each carrying
        a cloak is what a cloak is, which `isCollective` says.

        **A placement that disagrees with its holder.** An item is *at* a place
        and *in* a hand, and those are the same fact stated twice: the cudgel is
        at the mountain, in Sun Wukong's grip. Recording both is redundant, not
        false, so only a disagreement counts — the item placed at one marker
        while whoever is holding it stands at another.

        That distinction is the whole of this check's history. It used to treat
        any second record as duplication, and across the forty-six shipped books
        that produced **552 errors, every one of them of the shape "Held by:
        <someone>, a location"** — 156 in *The Two Towers* alone. Not one was
        two people holding the same thing. The rule was calling the Library's
        ordinary way of putting an item on the map a contradiction, at the
        highest severity it has.
      */
      const holdersByItem = new Map<string, CharacterSnapshot[]>()
      for (const snap of evSnaps) {
        for (const itemId of snap.inventoryItemIds) {
          if (!holdersByItem.has(itemId)) holdersByItem.set(itemId, [])
          holdersByItem.get(itemId)!.push(snap)
        }
      }

      const placedAt = new Map<string, string>()
      for (const p of placementsByEvent.get(evId) ?? []) placedAt.set(p.itemId, p.locationMarkerId)

      const scene = ev?.title ? `"${ev.title}"` : `a scene in Ch. ${ch.number}`
      for (const [itemId, holders] of holdersByItem) {
        if (itemById.get(itemId)?.isCollective) continue
        const item = itemById.get(itemId)
        const name = item?.name ?? itemId

        if (holders.length > 1) {
          out.push({
            id: `dup-item-${itemId}-${evId}`,
            kind: 'dup-item',
            severity: 'error',
            category: 'item',
            message: `"${name}" is held by ${holders.length} people at once in ${scene}`,
            detail: `Ch. ${ch.number} — ${holders.map((h) => charById.get(h.characterId)?.name ?? 'unknown').join(', ')} each carry it. Take it out of all but one inventory, or mark the item as a kind of thing rather than one object.`,
            navigatePath: `/worlds/${worldId}/manuscript/${ch.id}`,
            eventId: evId,
          })
          continue
        }

        const marker = placedAt.get(itemId)
        const holder = holders[0]
        if (!marker || !holder.currentLocationMarkerId) continue
        if (marker === holder.currentLocationMarkerId) continue
        /*
          Two markers on different layers are not comparable here. A room is a
          marker on a sub-map of the house it is in, so "placed in the Breakfast
          Room, carried at Gateshead" is a containment this check cannot see and
          would report as a contradiction — at the highest severity, on a record
          that is right. Same layer, two markers, is the case it can judge.
        */
        if (markerById.get(marker)?.mapLayerId !== markerById.get(holder.currentLocationMarkerId)?.mapLayerId) continue
        out.push({
          id: `dup-item-${itemId}-${evId}`,
          kind: 'dup-item',
          severity: 'error',
          category: 'item',
          message: `"${name}" is in two places at once in ${scene}`,
          detail: `Ch. ${ch.number} — placed at ${markerById.get(marker)?.name ?? 'a location'}, but ${charById.get(holder.characterId)?.name ?? 'its holder'} is carrying it at ${markerById.get(holder.currentLocationMarkerId)?.name ?? 'another location'}. Move the placement, or take it out of the inventory.`,
          navigatePath: `/worlds/${worldId}/manuscript/${ch.id}`,
          eventId: evId,
        })
      }
    }

    // ── Item used before acquired check ─────────────────────────────────────
    /*
      Before anybody holds it, by the order of its era — or, from another era,
      by the world's time. Writer run 10's Muster Roll is on show in 311 AL in
      Ch. 2 and first held in 1 BL in Ch. 4: later in the book, three
      centuries earlier in the world, and not used before it was acquired.
    */
    const heldAt = new Map<string, string[]>()
    for (const snap of snapshots) {
      for (const itemId of snap.inventoryItemIds) heldAt.set(itemId, [...(heldAt.get(itemId) ?? []), snap.eventId])
    }
    function acquiredBy(itemId: string, eventId: string): boolean {
      const here = eventOrder(eventId)
      const day = story.dayOf(eventId)
      return (heldAt.get(itemId) ?? []).some((at) => {
        if (story.sameEra(story.timelineOf(at), story.timelineOf(eventId))) return eventOrder(at) <= here
        const then = story.dayOf(at)
        return then !== null && day !== null && then <= day
      })
    }

    for (const ev of allEvents) {
      if (!ev.involvedItemIds || ev.involvedItemIds.length === 0) continue
      const ch = chapById.get(ev.chapterId)
      if (!ch) continue

      for (const itemId of ev.involvedItemIds) {
        if (heldAt.has(itemId) && !acquiredBy(itemId, ev.id)) {
          const item = itemById.get(itemId)
          out.push({
            id: `item-before-acquired-${itemId}-${ev.id}`,
            kind: 'item-before-acquired',
            severity: 'warning',
            category: 'item',
            message: `"${item?.name ?? itemId}" used before acquired in Ch. ${ch.number}`,
            detail: `Appears in scene "${ev.title}" but isn't in any inventory until later`,
            navigatePath: `/worlds/${worldId}/manuscript/${ch.id}`,
            eventId: ev.id,
          })
        }
      }
    }

    // ── Item used after destroyed ─────────────────────────────────────────────
    // An item's condition is tracked via ItemSnapshot. If the last condition at or before
    // a reference point is 'destroyed', flag it. A later non-destroyed snapshot acts as restoration.
    const itemSnapHistory = new Map<string, Array<{ order: number; condition: string }>>()
    for (const is of allItemSnapshots ?? []) {
      if (!itemSnapHistory.has(is.itemId)) itemSnapHistory.set(is.itemId, [])
      itemSnapHistory.get(is.itemId)!.push({ order: eventOrder(is.eventId), condition: is.condition })
    }
    for (const hist of itemSnapHistory.values()) hist.sort((a, b) => a.order - b.order)

    // Destroyed *before* `order`: the scene it is destroyed in is one it is
    // in, and one its holder has it in until it goes.
    // in, and one its holder has it in until it goes. The chapter it was
    // destroyed in, or null.
    function itemDestroyedBefore(itemId: string, order: number): number | null {
      const hist = itemSnapHistory.get(itemId)
      if (!hist) return null
      let goneAt: number | null = null
      for (const entry of hist) {
        if (entry.order > order) break
        if (!TERMINAL_CONDITIONS.includes(entry.condition)) goneAt = null
        else if (goneAt == null) goneAt = entry.order
      }
      if (goneAt == null || goneAt >= order) return null
      const goneEv = allEvents.find((e) => eventOrder(e.id) === goneAt)
      return (goneEv ? chapById.get(goneEv.chapterId)?.number : undefined) ?? -1
    }

    for (const ev of allEvents) {
      if (!ev.involvedItemIds?.length) continue
      const evOrder = eventOrder(ev.id)
      const ch = chapById.get(ev.chapterId)
      for (const itemId of ev.involvedItemIds) {
        const goneIn = itemDestroyedBefore(itemId, evOrder)
        if (goneIn == null) continue
        const item = itemById.get(itemId)
        out.push({
          id: `item-after-destroyed-ev-${itemId}-${ev.id}`,
          kind: 'item-after-destroyed-ev',
          severity: 'warning',
          category: 'item',
          message: `"${item?.name ?? itemId}" used after being destroyed`,
          detail: `Destroyed in Ch. ${goneIn < 0 ? '?' : goneIn}, and in "${ev.title || 'untitled'}" (Ch. ${ch?.number ?? '?'}). Take it off this scene — or, if it was mended, set its condition to "repaired" at the scene it is mended in.`,
          navigatePath: `/worlds/${worldId}/manuscript/${ch?.id ?? ev.chapterId}`,
          eventId: ev.id,
        })
      }
    }

    /*
      Once per item and holder, at the first record still carrying it: one
      mistake in the records was fourteen rows, one per later scene, several
      naming the same chapter (writer run 11). The later ones are counted in
      the row rather than listed.
    */
    const carriedAfter = new Map<string, { snap: (typeof snapshots)[number]; order: number; goneIn: number; later: number }>()
    for (const snap of snapshots) {
      if (!snap.inventoryItemIds?.length) continue
      const snapOrder = eventOrder(snap.eventId)
      for (const itemId of snap.inventoryItemIds) {
        const goneIn = itemDestroyedBefore(itemId, snapOrder)
        if (goneIn == null) continue
        const key = `${itemId}\u0000${snap.characterId}`
        const first = carriedAfter.get(key)
        if (!first) carriedAfter.set(key, { snap, order: snapOrder, goneIn, later: 0 })
        else if (snapOrder < first.order) carriedAfter.set(key, { snap, order: snapOrder, goneIn, later: first.later + 1 })
        else first.later++
      }
    }
    for (const [key, { snap, goneIn, later }] of carriedAfter) {
      const itemId = key.split('\u0000')[0]
      const ev = eventById.get(snap.eventId)
      const ch = ev ? chapById.get(ev.chapterId) : undefined
      const item = itemById.get(itemId)
      const char = charById.get(snap.characterId)
      const more = later === 0 ? '' : ` and in ${later} later ${later === 1 ? 'scene' : 'scenes'}`
      out.push({
        id: `item-after-destroyed-inv-${itemId}-${snap.eventId}-${snap.characterId}`,
        kind: 'item-after-destroyed-inv',
        severity: 'warning',
        category: 'item',
        message: `Destroyed item "${item?.name ?? itemId}" in ${char?.name ?? '?'}'s inventory`,
        detail: `Destroyed in Ch. ${goneIn < 0 ? '?' : goneIn}, and still carried by ${char?.name ?? '?'} in Ch. ${ch?.number ?? '?'}${more}. Take it out of their inventory there — or, if it was mended, set its condition to "repaired" at the scene it is mended in.`,
        navigatePath: ev ? `/worlds/${worldId}/manuscript/${ev.chapterId}` : undefined,
        eventId: snap.eventId,
      })
    }

    /*
      An item whole again after being destroyed.

      The counterpart of a character coming back and a place standing again, and
      the reason all three now agree. Until the vocabulary gained `repaired`,
      this had no way to be *stated*: `itemDestroyedBefore` reads the last
      condition, so any later non-destroyed snapshot silently cancelled the
      destruction and nothing was ever said about the flip.

      Silent when the writer names it, one line when they do not — because a
      bare `intact` after `destroyed` is still an unexplained return.

      **`damaged → intact` and `lost → found` stay silent**, and that is the
      distinction worth keeping: repair is ordinary, and `lost`/`found` shipped
      as a designed pair. Only a *terminal* condition returning is news.
    */
    for (const [itemId, hist] of itemSnapHistory) {
      const item = itemById.get(itemId)
      if (!item) continue
      let goneAt: number | null = null
      for (const entry of hist) {
        if (TERMINAL_CONDITIONS.includes(entry.condition)) { if (goneAt == null) goneAt = entry.order; continue }
        if (goneAt == null || entry.condition === 'unknown') continue
        if (entry.condition === RESTORED_CONDITION) { goneAt = null; continue }

        const backEv = allEvents.find((e) => eventOrder(e.id) === entry.order)
        const goneEv = allEvents.find((e) => eventOrder(e.id) === goneAt)
        const backCh = backEv ? chapById.get(backEv.chapterId) : undefined
        const goneCh = goneEv ? chapById.get(goneEv.chapterId) : undefined
        out.push({
          id: `item-restored-${itemId}-${backEv?.id ?? entry.order}`,
          kind: 'item-restored',
          severity: 'warning',
          category: 'item',
          message: `"${item.name}" is "${entry.condition}" again after being destroyed`,
          detail: `Destroyed in Ch. ${goneCh?.number ?? '?'}, ${entry.condition} again in Ch. ${backCh?.number ?? '?'}. Set the condition to "repaired" if it was mended, or correct one of the two.`,
          navigatePath: backEv ? `/worlds/${worldId}/manuscript/${backEv.chapterId}` : undefined,
          eventId: backEv?.id,
        })
        break // one return is the finding; breaking it again is a history.
      }
    }

    // ── Item hand-off "teleport" check ───────────────────────────────────────
    // An item that passes directly between two characters who were never in the
    // same place around the hand-off has no way to physically change hands.
    for (const h of computeItemHandoffIssues({ events: allEvents, chapters, snapshots, placements: allItemPlacements ?? [], story })) {
      const item = itemById.get(h.itemId)
      // Two people holding their own cloak is not one cloak crossing the map.
      if (item?.isCollective) continue
      const from = charById.get(h.fromCharacterId)
      const to   = charById.get(h.toCharacterId)
      const fromMarker = markerById.get(h.fromMarkerId)
      const toMarker   = markerById.get(h.toMarkerId)
      const ev = eventById.get(h.handoffEventId)
      const ch = ev ? chapById.get(ev.chapterId) : undefined
      out.push({
        id: `item-handoff-${h.itemId}-${h.fromCharacterId}-${h.toCharacterId}-${h.handoffEventId}`,
        kind: 'item-handoff',
        severity: 'warning',
        category: 'item',
        message: `"${item?.name ?? h.itemId}" changes hands between characters in different places`,
        detail: `${from?.name ?? '?'} last held it at "${fromMarker?.name ?? h.fromMarkerId}", but ${to?.name ?? '?'} has it at "${toMarker?.name ?? h.toMarkerId}" in Ch. ${ch?.number ?? '?'} — they never share a location. Add a scene where they meet, route it through a location, or suppress if intentional.`,
        navigatePath: ev ? `/worlds/${worldId}/manuscript/${ev.chapterId}` : undefined,
        eventId: h.handoffEventId,
      })
    }

    // ── Relationship checks ──────────────────────────────────────────────────

    for (const rel of rels) {
      if (!rel.startEventId) continue
      const startOrder = eventOrder(rel.startEventId)
      const startChapNum = chapNumById.get(eventById.get(rel.startEventId)?.chapterId ?? '') ?? 0

      /*
        A relationship marked over, and then live again.

        `rel-before-start` has always caught the other end of this. The flag
        that says a relationship has ended — `RelationshipSnapshot.isActive` —
        was read by no check at all, so a friendship recorded as over in Ch.4
        could go on having states recorded in Ch.9 in silence.

        Only the *last* ending matters. Relationships in fiction break and mend,
        and a writer who records the mend has said what happened; what this is
        for is the ending nobody came back to.
      */
      const relSnapsSorted = (allRelSnaps ?? [])
        .filter((rs) => rs.relationshipId === rel.id)
        .map((rs) => ({ rs, order: eventOrder(rs.eventId) }))
        .sort((a, b) => a.order - b.order)

      let endedAt: { rs: (typeof relSnapsSorted)[number]['rs']; order: number } | null = null
      for (const entry of relSnapsSorted) {
        if (entry.rs.isActive === false) endedAt = { rs: entry.rs, order: entry.order }
      }
      if (endedAt) {
        const endEv = eventById.get(endedAt.rs.eventId)
        const endCh = endEv ? chapById.get(endEv.chapterId) : undefined
        for (const entry of relSnapsSorted) {
          if (entry.order <= endedAt.order || entry.rs.isActive !== true) continue
          const laterEv = eventById.get(entry.rs.eventId)
          const laterCh = laterEv ? chapById.get(laterEv.chapterId) : undefined
          const a = charById.get(rel.characterAId)
          const b = charById.get(rel.characterBId)
          out.push({
            id: `rel-after-end-${entry.rs.id}`,
            kind: 'rel-after-end',
            severity: 'warning',
            category: 'relationship',
            message: `${a?.name ?? '?'} and ${b?.name ?? '?'} have a state after their relationship ended`,
            detail: `Ended in Ch. ${endCh?.number ?? '?'} ("${endEv?.title || 'untitled'}"), active again in Ch. ${laterCh?.number ?? '?'}. Record the mend, or clear the later state.`,
            navigatePath: laterEv ? `/worlds/${worldId}/manuscript/${laterEv.chapterId}` : undefined,
            eventId: entry.rs.eventId,
          })
        }
      }

      // Any snapshot for an event BEFORE the relationship started
      const earlySnaps = (allRelSnaps ?? []).filter((rs) => {
        if (rs.relationshipId !== rel.id) return false
        return eventOrder(rs.eventId) < startOrder
      })

      for (const rs of earlySnaps) {
        const rsEv = eventById.get(rs.eventId)
        const rsCh = rsEv ? chapById.get(rsEv.chapterId) : undefined
        const charA = charById.get(rel.characterAId)
        const charB = charById.get(rel.characterBId)
        out.push({
          id: `rel-before-start-${rs.id}`,
          kind: 'rel-before-start',
          severity: 'warning',
          category: 'relationship',
          message: `Relationship snapshot exists before it started`,
          detail: `${charA?.name ?? '?'} ↔ ${charB?.name ?? '?'} — snapshot in Ch. ${rsCh?.number ?? '?'} but relationship starts in Ch. ${startChapNum}`,
          navigatePath: `/worlds/${worldId}/manuscript/${rsEv?.chapterId ?? rs.eventId}`,
          eventId: rs.eventId,
        })
      }
    }

    // ── Dead character in relationship snapshot ──────────────────────────────

    // Map: characterId → eventId → isAlive

    for (const rs of allRelSnaps ?? []) {
      const rel = rels.find((r) => r.id === rs.relationshipId)
      if (!rel) continue
      /*
        Ending a relationship is not something the dead do, but it is something
        a writer records of them: Agnes and Hannah are over because Hannah is
        dead. An ended state names nobody acting, and was flagged as one that
        did (writer run 7, W7-6).
      */
      if (rs.isActive === false) continue

      /*
        Resolved by last known, not by an exact key.

        This asked `charAliveAtEvent.get(id).get(rs.eventId)` — a map keyed by
        the *event a snapshot was written at* — so it only ever saw a death
        recorded in the very scene the relationship snapshot sits in. Someone
        killed in chapter 3 with a relationship snapshot in chapter 9 was
        invisible to it, which is the common shape and the one worth catching.
        Thirteen findings across the forty-six shipped books came from the
        coincidences.

        `isDeadAtOrder` is how every other check in this file asks the question,
        and it is what the snapshot model means: state at a point is the most
        recent record at or before it.
      */
      const rsOrder = eventOrder(rs.eventId)
      const charAAlive = isDeadAtOrder(rel.characterAId, rsOrder) ? false : undefined
      const charBAlive = isDeadAtOrder(rel.characterBId, rsOrder) ? false : undefined

      if (charAAlive === false || charBAlive === false) {
        const deadCharId = charAAlive === false ? rel.characterAId : rel.characterBId
        const deadChar = charById.get(deadCharId)
        const charA = charById.get(rel.characterAId)
        const charB = charById.get(rel.characterBId)
        const rsEv = eventById.get(rs.eventId)
        const rsCh = rsEv ? chapById.get(rsEv.chapterId) : undefined
        out.push({
          id: `dead-char-in-rel-snap-${rs.id}`,
          kind: 'dead-char-in-rel-snap',
          severity: 'warning',
          category: 'relationship',
          message: `Relationship snapshot references deceased ${deadChar?.name ?? '?'}`,
          detail: `${charA?.name ?? '?'} ↔ ${charB?.name ?? '?'} in Ch. ${rsCh?.number ?? '?'}`,
          navigatePath: `/worlds/${worldId}/manuscript/${rsEv?.chapterId ?? rs.eventId}`,
          eventId: rs.eventId,
        })
      }
    }

    // ── Travel distance checks (with route speed multipliers) ───────────────

    const travelModeById = new Map(travelModes.map((t) => [t.id, t]))
    const movementKey = (charId: string, eventId: string) => `${charId}:${eventId}`
    const movementByKey = new Map(allMovements.map((m) => [movementKey(m.characterId, m.eventId), m]))

    // Group routes by mapLayerId for fast lookup
    const routesByLayer = new Map<string, MapRoute[]>()
    for (const route of allMapRoutes ?? []) {
      if (!routesByLayer.has(route.mapLayerId)) routesByLayer.set(route.mapLayerId, [])
      routesByLayer.get(route.mapLayerId)!.push(route)
    }

    for (const [charId, charSnaps] of snapsByChar) {
      const char = charById.get(charId)
      if (!char) continue

      const snapsWithLocation = charSnaps
        .filter((s) => s.currentLocationMarkerId && s.currentMapLayerId)
        .sort((a, b) => eventOrder(a.eventId) - eventOrder(b.eventId))

      for (let i = 1; i < snapsWithLocation.length; i++) {
        const prev = snapsWithLocation[i - 1]
        const curr = snapsWithLocation[i]

        if (prev.currentLocationMarkerId === curr.currentLocationMarkerId &&
            prev.currentMapLayerId === curr.currentMapLayerId) continue

        const fromMarker = prev.currentLocationMarkerId ? markerById.get(prev.currentLocationMarkerId) : undefined
        const toMarker   = curr.currentLocationMarkerId ? markerById.get(curr.currentLocationMarkerId) : undefined
        if (!fromMarker || !toMarker || fromMarker.mapLayerId !== toMarker.mapLayerId) continue
        /*
          **A place that is not on a map has no coordinates to measure.**

          The comparison above is not enough on its own: two unmapped places
          both have `mapLayerId === null`, so `null !== null` is false and the
          pair would sail through to be measured by `x` and `y` that mean
          nothing. The distance and the region path below are the only checks
          that read those, and both belong to a drawn map.
        */
        if (!fromMarker.mapLayerId) continue

        const currEvent = eventById.get(curr.eventId)
        const currOrder = eventOrder(curr.eventId)

        // ── Region traversal: warn if path crosses a destroyed/abandoned region ──
        const layerRegions = regionsByLayer.get(fromMarker.mapLayerId) ?? []
        for (const region of layerRegions) {
          const status = bestRegionStatus(region.id, currOrder)
          if (status !== 'destroyed' && status !== 'abandoned') continue
          if (!pathCrossesPolygon(fromMarker.x, fromMarker.y, toMarker.x, toMarker.y, region.vertices)) continue

          out.push({
            id: `region-traversal-${charId}-${curr.eventId}-${region.id}`,
            kind: 'region-traversal',
            severity: 'warning',
            category: 'character',
            message: `${char.name} travels through a ${status} region`,
            detail: `"${region.name}" is ${status} when ${char.name} moves from ${fromMarker.name} → ${toMarker.name}${currEvent ? ` (Ch. ${chapById.get(currEvent.chapterId)?.number ?? '?'})` : ''}`,
            navigatePath: currEvent ? `/worlds/${worldId}/manuscript/${currEvent.chapterId}` : undefined,
            eventId: curr.eventId,
          })
        }

        // ── Travel time check ─────────────────────────────────────────────────
        // Days available = elapsed in-world time between the two snapshots. This
        // spans every event in between (not just this one's travelDays) and
        // respects explicit inWorldTime. <= 0 means no tracked time (or a
        // flashback jump), so there's nothing to check.
        const daysAvailable = (inWorldDay.get(curr.eventId) ?? 0) - (inWorldDay.get(prev.eventId) ?? 0)
        if (!currEvent || daysAvailable <= 0) continue

        const mov = movementByKey.get(movementKey(charId, curr.eventId))
        const travelModeId = mov?.travelModeId ?? curr.travelModeId
        const travelMode = travelModeId ? travelModeById.get(travelModeId) : undefined
        if (!travelMode) continue

        const layer = layerById.get(fromMarker.mapLayerId)
        if (!layer?.scalePixelsPerUnit || !layer.scaleUnit) continue

        // Find a route connecting the two markers (on the same layer)
        const layerRoutes = routesByLayer.get(fromMarker.mapLayerId) ?? []
        const connectingRoute = layerRoutes.find((r) => {
          const wps = r.waypoints
          return wps.some((wp) => wp === prev.currentLocationMarkerId) &&
                 wps.some((wp) => wp === curr.currentLocationMarkerId)
        })

        const routeMultiplier = connectingRoute ? ROUTE_SPEED_MULTIPLIERS[connectingRoute.routeType] : 1.0
        const assessment = assessTravel({
          pixelDistance: pixelDist(fromMarker.x, fromMarker.y, toMarker.x, toMarker.y),
          scalePixelsPerUnit: layer.scalePixelsPerUnit,
          baseSpeedPerDay: travelMode.speedPerDay,
          routeType: connectingRoute?.routeType ?? null,
          daysAvailable,
        })

        if (!assessment.feasible && Number.isFinite(assessment.shortfallDays)) {
          const currCh = chapById.get(currEvent.chapterId)
          const dist = assessment.distanceUnits < 10 ? assessment.distanceUnits.toFixed(1) : Math.round(assessment.distanceUnits).toString()
          const routeNote = connectingRoute
            ? ` via ${connectingRoute.routeType.replace('_', ' ')} (×${routeMultiplier} speed)`
            : ''
          // Adding the shortfall to this event's own travelDays lengthens the
          // elapsed time before it, making the journey possible.
          const newTravelDays = (currEvent.travelDays ?? 0) + assessment.shortfallDays
          out.push({
            id: `travel-dist-${charId}-${curr.eventId}`,
            kind: 'travel-dist',
            severity: 'warning',
            category: 'character',
            message: `${char.name} can't reach ${toMarker.name} in time`,
            detail: `${fromMarker.name} → ${toMarker.name} is ~${dist} ${layer.scaleUnit} · ${travelMode.name} at ${assessment.effectiveSpeed.toFixed(1)} ${layer.scaleUnit}/day${routeNote} — needs ${assessment.daysNeeded.toFixed(1)} days but only ${daysAvailable} in-world day${daysAvailable === 1 ? '' : 's'} available (Ch. ${currCh?.number ?? '?'})`,
            navigatePath: `/worlds/${worldId}/manuscript/${currEvent.chapterId}`,
            eventId: curr.eventId,
            fix: { kind: 'travelDays', label: `Allow ${assessment.shortfallDays} more day${assessment.shortfallDays === 1 ? '' : 's'}`, eventId: curr.eventId, setTravelDays: newTravelDays },
          })
        }
      }
    }

    /*
      ── An item before the era it comes from ────────────────────────────────

      An item's eras are wherever it has records, in in-world time: a key
      made in 1 BL, carried in 311 AL and found again in 742 AL is one chain,
      not three pairs. Its Cross-Timeline Appearances say where it comes from
      (each origin). What cannot be is the item in an era earlier, in the
      world's time, than the first it comes from.

      This used to check each declared origin-and-encounter pair on its own,
      so an item recorded as two hops — Mercy to Compact, Compact to Quiet,
      exactly its history — was reported as outside its declared timelines in
      every era each pair did not name (writer run 10: five warnings, all
      false). Undated timelines have no place in the world's time and are not
      judged.
    */
    {
      const originsOf = new Map<string, string[]>()
      for (const a of artifacts) originsOf.set(a.itemId, [...(originsOf.get(a.itemId) ?? []), a.originTimelineId])
      const timelineName = new Map(timelines.map((t) => [t.id, t.name ?? 'its first timeline']))
      for (const [itemId, origins] of originsOf) {
        const item = itemById.get(itemId)
        if (!item) continue
        const starts = origins.flatMap((t) => {
          const span = story.spans.get(t)
          return span && !span.undated ? [{ t, first: span.first }] : []
        })
        if (starts.length === 0) continue
        const origin = starts.reduce((a, b) => (b.first < a.first ? b : a))
        const holds: Array<{ id: string; eventId: string; who: string }> = [
          ...snapshots.filter((s) => s.inventoryItemIds.includes(itemId))
            .map((s) => ({ id: s.id, eventId: s.eventId, who: `${charById.get(s.characterId)?.name ?? 'Somebody'} holds it` })),
          ...(allItemPlacements ?? []).filter((p) => p.itemId === itemId)
            .map((p) => ({ id: p.id, eventId: p.eventId, who: `It is at ${markerById.get(p.locationMarkerId)?.name ?? 'a place'}` })),
          ...(allItemSnapshots ?? []).filter((s) => s.itemId === itemId)
            .map((s) => ({ id: s.id, eventId: s.eventId, who: `Its condition is recorded` })),
        ]
        for (const h of holds) {
          const ev = eventById.get(h.eventId)
          const day = story.dayOf(h.eventId)
          const span = ev ? story.spans.get(ev.timelineId) : undefined
          if (!ev || day === null || !span || span.undated || day >= origin.first) continue
          // A scene of the origin's own era — a flashback, a parallel line — is not before it.
          if (origins.some((t) => story.sameEra(t, ev.timelineId))) continue
          const ch = chapById.get(ev.chapterId)
          out.push({
            id: `item-before-origin-${itemId}-${h.id}`,
            kind: 'item-before-origin',
            severity: 'warning',
            category: 'item',
            message: `"${item.name}" appears before the era it comes from`,
            detail: `${h.who} in Ch. ${ch?.number ?? '?'} (${timelineName.get(ev.timelineId) ?? 'another timeline'}), earlier in the world's time than ${timelineName.get(origin.t)}, where it comes from. Check the scene, or the item's Cross-Timeline Appearances.`,
            navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
            eventId: ev.id,
          })
        }
      }
    }

    // ── Faction membership gap check ────────────────────────────────────────
    const factionById = new Map(allFactions.map((f) => [f.id, f]))

    /*
      ── Joining a faction before the story has met you ──────────────────────

      The same question `rel-before-start` asks of relationships, asked of
      memberships, which carry the same `startEventId` and had no check at all.
      A membership beginning at a scene earlier than the character's own first
      appearance is a record about somebody the book has not introduced —
      usually a start event picked from the wrong end of the timeline.

      Measured across the forty-six shipped books: 66, spread thinly rather
      than piled into one — *The Name of the Wind* 12, *Jane Eyre* 8,
      *Carmilla* 6. That is the rate of a real fault.

      First appearance is the earlier of the cast and the snapshots: a
      character can be given a starting state before they walk on, and that is
      not what this is about.
    */
    for (const m of allMemberships ?? []) {
      if (!m.startEventId || !eventById.has(m.startEventId)) continue
      const char = charById.get(m.characterId)
      if (!char) continue
      const castOrder = charFirstAppearance.get(m.characterId)?.evOrder
      const snapOrder = snapsByCharSorted.get(m.characterId)?.[0]?.order
      const firstOrder = Math.min(castOrder ?? Infinity, snapOrder ?? Infinity)
      if (!Number.isFinite(firstOrder)) continue
      const startOrder = eventOrder(m.startEventId)
      if (startOrder >= firstOrder) continue

      const startEv = eventById.get(m.startEventId)
      const startCh = startEv ? chapById.get(startEv.chapterId) : undefined
      const firstEv = (castOrder ?? Infinity) <= (snapOrder ?? Infinity)
        ? charFirstAppearance.get(m.characterId)?.ev
        : eventById.get(snapsByCharSorted.get(m.characterId)![0].eventId)
      const firstCh = firstEv ? chapById.get(firstEv.chapterId) : undefined
      out.push({
        id: `faction-before-intro-${m.id}`,
        kind: 'faction-before-intro',
        severity: 'warning',
        category: 'faction',
        message: `${char.name} joins "${factionById.get(m.factionId)?.name ?? '?'}" before they appear`,
        detail: `Membership starts at "${startEv?.title || 'a scene'}" (Ch. ${startCh?.number ?? '?'}), but ${char.name} is not in the story until Ch. ${firstCh?.number ?? '?'}. Move the start, or bring them on earlier.`,
        navigatePath: startEv ? `/worlds/${worldId}/manuscript/${startEv.chapterId}` : undefined,
        eventId: m.startEventId,
      })
    }

    const membershipsByChar = new Map<string, typeof allMemberships>()
    for (const m of allMemberships) {
      if (!membershipsByChar.has(m.characterId)) membershipsByChar.set(m.characterId, [])
      membershipsByChar.get(m.characterId)!.push(m)
    }

    for (const [charId, memberships] of membershipsByChar) {
      const char = charById.get(charId)
      if (!char) continue
      for (const m of memberships) {
        if (!m.endEventId) continue
        const endOrder = eventOrder(m.endEventId)
        const endEvent = eventById.get(m.endEventId)
        const faction  = factionById.get(m.factionId)
        const hasOtherActive = memberships.some((other) => {
          if (other.id === m.id) return false
          const otherStart = other.startEventId ? eventOrder(other.startEventId) : 0
          const otherEnd   = other.endEventId   ? eventOrder(other.endEventId)   : Infinity
          return otherStart <= endOrder + 1 && otherEnd > endOrder
        })
        /*
          The dead join nothing, so "no replacement faction" is not a finding
          about them — it is what death means. Half the Villefort household
          appeared here for leaving the family in the scene that destroys it.

          `endOrder + 1` rather than `endOrder`: `isDeadAtOrder` stops at the
          first entry *at or after* the order it is given, so a death recorded
          in the very scene the membership ends would not count as dead there.
        */
        if (isDeadAtOrder(charId, endOrder + 1)) continue
        // And a departure the writer has said is final is answered, not hidden.
        if (m.leavesForGood) continue
        if (!hasOtherActive) {
          const endCh = endEvent ? chapById.get(endEvent.chapterId) : undefined
          out.push({
            id: `faction-gap-${charId}-${m.id}`,
            kind: 'faction-gap',
            severity: 'note',
            category: 'faction',
            message: `${char.name} leaves "${faction?.name ?? '?'}" with no replacement faction`,
            detail: `Membership ends at "${endEvent?.title ?? '?'}" (Ch. ${endCh?.number ?? '?'}) — no other faction active from this point. Say they leave for good, or give them the allegiance that follows.`,
            navigatePath: endEvent ? `/worlds/${worldId}/manuscript/${endEvent.chapterId}` : undefined,
            eventId: m.endEventId,
            fix: {
              kind: 'leavesForGood',
              label: `${char.name} leaves for good`,
              membershipId: m.id,
            },
          })
        }
      }
    }

    // ── Hostile faction location check ──────────────────────────────────────
    // `areHostile` and `membershipsByChar` are defined here and read again by
    // the two-allegiances check further down, which is why that one follows.
    // Warn when a character is at a location controlled by a faction that is
    // hostile to one of the character's own active factions.

    const hostileRels = allFactionRels.filter((r) => r.stance === 'hostile')

    function areHostile(fA: string, fB: string): boolean {
      return hostileRels.some(
        (r) => (r.factionAId === fA && r.factionBId === fB) ||
               (r.factionAId === fB && r.factionBId === fA)
      )
    }

    for (const snap of snapshots) {
      if (!snap.currentLocationMarkerId) continue
      const marker = markerById.get(snap.currentLocationMarkerId)
      if (!marker?.factionId) continue

      const snapOrder = eventOrder(snap.eventId)
      const charMemberships = membershipsByChar.get(snap.characterId) ?? []
      const activeCharFactionIds = charMemberships
        .filter((m) => {
          const start = m.startEventId ? eventOrder(m.startEventId) : 0
          const end   = m.endEventId   ? eventOrder(m.endEventId)   : Infinity
          return start <= snapOrder && snapOrder < end
        })
        .map((m) => m.factionId)

      for (const charFactionId of activeCharFactionIds) {
        if (!areHostile(charFactionId, marker.factionId)) continue

        const char       = charById.get(snap.characterId)
        const ev         = eventById.get(snap.eventId)
        const ch         = ev ? chapById.get(ev.chapterId) : undefined
        const charFaction = factionById.get(charFactionId)
        const locFaction  = factionById.get(marker.factionId)
        out.push({
          id: `hostile-loc-${snap.characterId}-${snap.eventId}-${charFactionId}`,
          kind: 'hostile-loc',
          severity: 'warning',
          category: 'faction',
          message: `${char?.name ?? '?'} is at hostile territory in Ch. ${ch?.number ?? '?'}`,
          detail: `"${marker.name}" is controlled by "${locFaction?.name ?? '?'}" — hostile to "${charFaction?.name ?? '?'}"`,
          navigatePath: ev ? `/worlds/${worldId}/manuscript/${ev.chapterId}` : undefined,
          eventId: snap.eventId,
        })
      }
    }

    // ── POV checks ──────────────────────────────────────────────────────────────

    /*
      Check 0: the POV points at no character at all.

      W19-6: this was reported as *"POV \"?\" is not in the cast"* by the check
      below, which is the wrong fault twice over — the id names nobody, so there
      is no cast to be missing from, and the remedy it offered ("add them to
      Characters") cannot be carried out, because "them" does not exist. On one
      shipped book that was **128 of 161 warnings**, one unactionable row
      repeated, burying the 33 real ones.

      It goes first so the two checks after it can skip these events rather than
      each describe the same broken id in its own wrong words. The fix is the
      one thing that is actually true: the POV is not a character, so clear it.
    */
    const povIsUnknown = (ev: (typeof allEvents)[number]) =>
      !!ev.povCharacterId && !charById.has(ev.povCharacterId)

    for (const ev of allEvents) {
      if (!povIsUnknown(ev)) continue
      const ch = chapById.get(ev.chapterId)
      out.push({
        id: `pov-unknown-${ev.id}`,
        kind: 'pov-unknown',
        severity: 'warning',
        category: 'pov',
        message: `The POV of "${ev.title || 'untitled'}" names no character`,
        detail: `Ch. ${ch?.number ?? '?'} — the character it pointed at is gone. Clear the POV, or set it to someone who exists.`,
        navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
        eventId: ev.id,
        fix: { kind: 'clearPov', label: 'Clear the POV', eventId: ev.id },
      })
    }

    /*
      ── Check 3: the POV is not in the scene's cast ─────────────────────────

      **An observation, not a warning.** It reads as a mistake and is often a
      novel: on the shipped *Moby-Dick* it fires 47 times, every one of them
      Ishmael — who narrates the whole book and is not on stage for *The Pipe*
      or *Queen Mab*, where Ahab and Stubb are. A first-person narrator
      reporting a scene he did not witness is a form, not a fault.

      What it is worth saying is the other case: a POV left behind by an edit,
      pointing at somebody the scene has nothing to do with. The row cannot tell
      those apart, so it says both plainly and ranks itself below the faults
      that are certain.
    */
    for (const ev of allEvents) {
      if (!ev.povCharacterId || povIsUnknown(ev)) continue
      if (!ev.involvedCharacterIds.includes(ev.povCharacterId)) {
        const char = charById.get(ev.povCharacterId)
        const ch = chapById.get(ev.chapterId)
        out.push({
          id: `pov-not-involved-${ev.id}`,
          kind: 'pov-not-involved',
          severity: 'note',
          category: 'pov',
          message: `POV "${char?.name ?? '?'}" is not in the cast of "${ev.title || 'untitled'}"`,
          detail: `Ch. ${ch?.number ?? '?'} — right for a narrator reporting a scene from outside it. If the POV is a leftover, clear it; if they are in the room, add them to the cast.`,
          navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
          eventId: ev.id,
        })
      }
    }

    // Check 2: POV character dead at that event (non-flashback only)
    for (const ev of allEvents) {
      if (!ev.povCharacterId || ev.isFlashback || povIsUnknown(ev)) continue
      const evOrder = eventOrder(ev.id)
      if (!isDeadAtOrder(ev.povCharacterId, evOrder)) continue
      const char = charById.get(ev.povCharacterId)
      const ch = chapById.get(ev.chapterId)
      out.push({
        id: `dead-pov-${ev.povCharacterId}-${ev.id}`,
        kind: 'dead-pov',
        severity: 'warning',
        category: 'pov',
        message: `POV "${char?.name ?? '?'}" is dead at "${ev.title || 'untitled'}"`,
        detail: `Ch. ${ch?.number ?? '?'} — mark the scene as a flashback if intentional`,
        navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
        eventId: ev.id,
      })
    }

    /*
      ── No check on how long one point of view runs ─────────────────────────

      There was one, twice. The first fired on every single-POV novel — *Alice*,
      *The Secret Garden*, *Neuromancer* — so it was retuned (W23-9) to compare
      each run against the book's own median and require at least five scenes.

      Measured across the forty-six shipped books, the tuned version still fired
      **59 times, and every one was deliberate**. That is the argument against
      the whole idea rather than against a threshold: a novel told from one head
      is a form, and the median the rule compares against is dragged down by the
      very structure it is trying to measure. The note's own wording ended
      "Fine if it is deliberate" — a check that cannot be satisfied by a correct
      book teaches a writer to ignore the panel it lives in.

      `pov-missing` next door is the version of this question worth asking: it
      learns the book's habit and speaks only when one scene departs from it.
    */

    // ── Anachronistic knowledge: knowing a fact before it becomes true ────────
    for (const a of computeKnowledgeAnachronisms({ facts: knowledgeFacts, reveals: knowledgeReveals, events: allEvents, chapters })) {
      const knownCh  = chapById.get(eventById.get(a.knownAtEventId)?.chapterId ?? '')
      const originCh = chapById.get(eventById.get(a.originEventId)?.chapterId ?? '')
      /*
        W23-12: the detail line read `${who.toLowerCase()}` so that *"The
        reader"* would read as *"the reader"* mid-sentence — and lowercased
        every character's name with it. On *The Secret Garden*: *"…but **mary
        lennox** knows it in Ch. 7."* A writer's proper nouns are theirs, and
        the app does not get to re-case them. Two forms instead of one
        transform: the reader has a sentence-start form and a mid-sentence one,
        and a name is a name in both.
      */
      const named = a.characterId ? (charById.get(a.characterId)?.name ?? 'A character') : null
      const who = named ?? 'The reader'
      const whoMidSentence = named ?? 'the reader'
      out.push({
        id: `knowledge-anachronism-${a.fact.id}-${a.characterId ?? 'reader'}-${a.knownAtEventId}`,
        kind: 'knowledge-anachronism',
        severity: 'warning',
        category: 'character',
        message: `${who} knows "${a.fact.title}" before it happens`,
        detail: `"${a.fact.title}" isn't true until Ch. ${originCh?.number ?? '?'}, but ${whoMidSentence} knows it in Ch. ${knownCh?.number ?? '?'}.`,
        navigatePath: `/worlds/${worldId}/manuscript/${eventById.get(a.knownAtEventId)?.chapterId ?? ''}`,
        eventId: a.knownAtEventId,
      })
    }

    // ── Dead character learns a fact after dying ─────────────────────────────
    for (const d of computeDeadKnowerIssues({ facts: knowledgeFacts, reveals: knowledgeReveals, snapshots, events: allEvents, chapters })) {
      const char = charById.get(d.characterId)
      const ev = eventById.get(d.revealEventId)
      const ch = ev ? chapById.get(ev.chapterId) : undefined
      out.push({
        id: `dead-knower-${d.fact.id}-${d.characterId}-${d.revealEventId}`,
        kind: 'dead-knower',
        severity: 'warning',
        category: 'character',
        message: `${char?.name ?? '?'} learns "${d.fact.title}" after dying`,
        detail: `A reveal places this knowledge with ${char?.name ?? '?'} in Ch. ${ch?.number ?? '?'}, but they're already dead by then. Move the reveal earlier, or mark the scene a flashback if intentional.`,
        navigatePath: ev ? `/worlds/${worldId}/manuscript/${ev.chapterId}` : undefined,
        eventId: d.revealEventId,
      })
    }

    /*
      ── Learning something while recorded somewhere else ────────────────────

      **Not "learns it in a scene they are not in".** That fires 130 times
      across the shipped books and is usually right: news travels. *Dracula* is
      told in letters and trips the naive version 22 times, legitimately.

      The contradiction is narrower. The reveal names a scene with a place; the
      character is not in that scene; and their own last snapshot puts them at a
      different place. Then the record says they were elsewhere when they found
      out, which is a fact about the world rather than a guess about how news
      moves. 74 across the shelf, concentrated where you would expect a world
      built quickly — *Dracula* 19, *Harry Potter* 16.

      A reveal with no place, or to a character with no recorded position, says
      nothing and is left alone.
    */
    for (const rev of knowledgeReveals) {
      const ev = eventById.get(rev.eventId)
      if (!ev?.locationMarkerId) continue
      if (ev.involvedCharacterIds.includes(rev.characterId)) continue
      // Told it on the phone: they learn it where they are, which is the point of the call.
      if ((ev.remoteCharacterIds ?? []).includes(rev.characterId)) continue
      if (ev.povCharacterId === rev.characterId) continue
      const at = bestLocationAtOrder(rev.characterId, eventOrder(ev.id))
      if (!at || at === ev.locationMarkerId) continue

      const char = charById.get(rev.characterId)
      const fact = knowledgeFacts.find((f) => f.id === rev.factId)
      if (!char || !fact) continue
      const ch = chapById.get(ev.chapterId)
      out.push({
        id: `reveal-elsewhere-${rev.id}`,
        kind: 'reveal-elsewhere',
        severity: 'warning',
        category: 'character',
        message: `${char.name} learns "${fact.title}" while recorded somewhere else`,
        detail: `The reveal is at "${ev.title || 'a scene'}" in ${markerById.get(ev.locationMarkerId)?.name ?? 'one place'} (Ch. ${ch?.number ?? '?'}), but ${char.name} is at ${markerById.get(at)?.name ?? 'another'}. Move the reveal to where they are, or to the scene where word reaches them.`,
        navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
        eventId: rev.eventId,
      })
    }

    // ── Prose ↔ metadata drift (scene text vs. the event's cast) ─────────────
    const sceneTextByEvent = new Map(sceneTexts.map((s) => [s.eventId, s.text]))

    for (const p of computeProseMentionIssues({ events: allEvents, characters, sceneTextByEvent, others: [...allMarkers.map((m) => m.name), ...items.map((i) => i.name)] })) {
      const ev = eventById.get(p.eventId)
      const ch = ev ? chapById.get(ev.chapterId) : undefined
      const names = p.characters.map((c) => `${c.characterName} (${c.count}×)`)
      const shown = names.slice(0, 4).join(', ') + (names.length > 4 ? `, and ${names.length - 4} more` : '')
      out.push({
        id: `prose-untagged-${p.eventId}`,
        kind: 'prose-untagged',
        severity: 'note',
        category: 'prose',
        message: p.characters.length === 1
          ? `${p.characters[0].characterName} is named in the prose but not in the cast of "${ev?.title || 'untitled'}"`
          : `${p.characters.length} names in the prose of "${ev?.title || 'untitled'}" are not in its cast`,
        detail: `Ch. ${ch?.number ?? '?'} — ${shown}. Recording a name as mentioned says only that: it is in the prose. If they are actually in the room, add them to the cast on the scene card instead.`,
        navigatePath: ev ? `/worlds/${worldId}/manuscript/${ev.chapterId}` : undefined,
        eventId: p.eventId,
        /*
          W19-7: the warning already knew the character and the scene, and still
          sent the writer to the chapter with every scene collapsed — four
          clicks to do what the scene editor's own chip does in one.

          The fix now carries the whole scene rather than one name, because the
          row does: `addMention` takes the list.
        */
        fix: ev
          ? { kind: 'addMention', label: p.characters.length === 1 ? 'Record as mentioned' : `Record all ${p.characters.length} as mentioned`, eventId: p.eventId, characterIds: p.characters.map((c) => c.characterId) }
          : undefined,
      })
    }

    /*
      ── Marked done, with nothing written ───────────────────────────────────

      The status field and the manuscript disagreeing about whether a scene
      exists. `revised` and `final` are claims about a draft; a scene carrying
      one with no text is a claim about nothing.

      **Only in a world that has prose at all**, because a world that is purely
      structure — a reference built from a published book, which is most of the
      shipped Library — marks its scenes final and has no drafts by design. The
      guard is what keeps this from firing 793 times on the shelf.

      **This one is reasoned rather than measured.** Restricted as above it
      fires zero times across the forty-six books, since none of them is
      half-written. The corpus cannot show it is useful, only that it is quiet
      where it should be quiet; the case it is for is a writer's own draft.
    */
    if (sceneTexts.some((t) => t.text.trim())) {
      for (const ev of allEvents) {
        if (ev.status !== 'final' && ev.status !== 'revised') continue
        if (sceneTextByEvent.get(ev.id)?.trim()) continue
        const ch = chapById.get(ev.chapterId)
        out.push({
          id: `scene-undrafted-${ev.id}`,
          kind: 'scene-undrafted',
          severity: 'note',
          category: 'prose',
          message: `"${ev.title || 'untitled'}" is marked ${ev.status} and has no draft`,
          detail: `Ch. ${ch?.number ?? '?'} — the status says the writing is done and there is no text in the scene. Write it, or set the status back.`,
          navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
          eventId: ev.id,
        })
      }
    }

    // ── Reader knowledge leaks (fact referenced in prose before its reveal) ──
    /*
      A fact belongs to the era of its reveal scene. In a book braided from
      eras, an earlier chapter from another era that names it is the leak run
      10's judges found: chapter 11, set three centuries on, saying what
      chapter 19 was to reveal. Said as that, not as a stray match.
    */
    const leakTimelineName = new Map(timelines.map((t) => [t.id, t.name ?? 'another timeline']))
    for (const leak of computeKnowledgeLeaks({ facts: knowledgeFacts, events: allEvents, chapters, sceneTextByEvent })) {
      const leakEv = eventById.get(leak.leakEventId)
      const leakCh = leakEv ? chapById.get(leakEv.chapterId) : undefined
      const revealCh = chapById.get(eventById.get(leak.revealEventId)?.chapterId ?? '')
      const leakTl = story.timelineOf(leak.leakEventId)
      const revealTl = story.timelineOf(leak.revealEventId)
      // Spans that do not overlap: one era lies wholly after the other.
      const later = !story.sameEra(leakTl, revealTl)
        ? story.spans.get(leakTl!)!.first > story.spans.get(revealTl!)!.last
        : null
      const where = (tl: string | null) => (later === null || !tl ? '' : `, ${leakTimelineName.get(tl) ?? 'another timeline'}`)
      out.push({
        id: `prose-leak-${leak.fact.id}-${leak.leakEventId}`,
        kind: 'prose-leak',
        severity: 'warning',
        category: 'prose',
        message: later === null
          ? `Possible early reveal: "${leak.fact.title}"`
          : `${later ? 'A later' : 'An earlier'} era gives it away: "${leak.fact.title}"`,
        detail: `The reader is set to learn this in Ch. ${revealCh?.number ?? '?'}${where(revealTl)}, but "${leakEv?.title || 'untitled'}" (Ch. ${leakCh?.number ?? '?'}${where(leakTl)}) already references it (matched "${leak.matchedTerm}").`,
        navigatePath: leakEv ? `/worlds/${worldId}/manuscript/${leakEv.chapterId}` : undefined,
        eventId: leak.leakEventId,
      })
    }

    /*
      The facts the check above cannot look for: a reveal scene for the reader,
      and nothing to match but a title, which prose seldom repeats. Said, so a
      clean check is not read as a book that gives nothing away (run 10: every
      fact was like this, and a reveal given away eight chapters early went
      unreported). One note for all of them, on the Knowledge screen.
    */
    const blind = uncheckedFacts(knowledgeFacts)
    if (blind.length > 0) {
      const named = blind.slice(0, 5).map((f) => `"${f.title}"`).join(', ')
      out.push({
        id: 'knowledge-unchecked',
        kind: 'knowledge-unchecked',
        severity: 'note',
        category: 'prose',
        message: blind.length === 1
          ? '1 fact can’t be checked for early reveals'
          : `${blind.length} facts can’t be checked for early reveals`,
        detail: `${named}${blind.length > 5 ? `, and ${blind.length - 5} more` : ''}: the reader learns ${blind.length === 1 ? 'it' : 'each'} at a set scene, and nothing says which words would give ${blind.length === 1 ? 'it' : 'them'} away. Give ${blind.length === 1 ? 'it' : 'each'} its spoiler words on the Knowledge screen.`,
        navigatePath: `/worlds/${worldId}/knowledge`,
      })
    }

    /*
      What an AI audit found (`auditReply.ts`), each quote looked for in the
      prose as it is now, not as it was when the reply was pasted: a finding
      whose words have since been rewritten has been answered, and goes. Placed
      afresh too, so a quote follows its words if a scene is split or moved.
    */
    if (auditFindings.length > 0) {
      const scenes = prepareScenes(sceneTexts.map((t) => ({ eventId: t.eventId, text: t.text })))
      for (const f of auditFindings) {
        const quotes = f.quotes.map((q) => {
          const eventId = placeQuote(q.text, scenes)
          const ev = eventId ? eventById.get(eventId) : undefined
          return ev && eventId
            ? { text: q.text, chapter: chapById.get(ev.chapterId)?.number ?? null, navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`, eventId }
            : null
        })
        if (quotes.some((q) => q === null)) continue
        const placed = quotes as NonNullable<(typeof quotes)[number]>[]
        out.push({
          id: `audit-${f.id}`,
          kind: 'audit-finding',
          severity: f.severity === 'trivial' ? 'note' : 'warning',
          category: 'prose',
          // An early reveal says so, unless its title already does; a contradiction (or a finding from before kinds) is the title alone.
          message: f.kind === 'early reveal' && !/^early reveal/i.test(f.title) ? `Early reveal: ${f.title}` : f.title,
          detail: `${f.severity === 'serious' ? 'Serious. ' : f.severity === 'trivial' ? 'Trivial. ' : ''}${f.why}`,
          navigatePath: placed[0].navigatePath,
          eventId: placed[0].eventId,
          quotes: placed,
        })
      }
    }

    // What the prose pass finds, a chapter at a time (editorial-plan.md, R6).
    if (proseReport) out.push(...proseCraftIssues(proseReport, chapters, allEvents, worldId, new Set(proseDismissed)))

    // ── World checks: places and the clock ──────────────────────────────────

    /*
      A place destroyed, and then standing again.

      The character version of this — `dead-then-alive` — has been here from the
      start; the place version never existed, though `LocationSnapshot.status`
      records exactly the same shape of history. A town razed in Ch.7 could be
      "active" again in Ch.12 with nothing said.

      Towns *are* rebuilt, so this is a warning rather than an error, and it
      reports the first return only: a place that comes back and is razed again
      is a place with a history, not a place with a bug.

      Deliberately unlike the item check beside it, which treats a later
      non-destroyed condition as restoration and says nothing. A mended sword is
      ordinary. A city un-burning is worth one line.
    */
    for (const [markerId, hist] of locSnapsByMarker) {
      const marker = markerById.get(markerId)
      if (!marker) continue
      let goneAt: number | null = null
      for (const entry of hist) {
        if (GONE_STATUSES.includes(entry.status)) { if (goneAt == null) goneAt = entry.order; continue }
        if (goneAt == null || entry.status === 'unknown') continue
        // "Rebuilt" is the writer saying so, which is the whole point of the
        // status existing — the same deal as `repaired` and `revived`.
        if (entry.status === REBUILT_STATUS) { goneAt = null; continue }
        const backEv = allEvents.find((e) => eventOrder(e.id) === entry.order)
        const goneEv = allEvents.find((e) => eventOrder(e.id) === goneAt)
        const backCh = backEv ? chapById.get(backEv.chapterId) : undefined
        const goneCh = goneEv ? chapById.get(goneEv.chapterId) : undefined
        out.push({
          id: `loc-resurrected-${markerId}-${backEv?.id ?? entry.order}`,
          kind: 'loc-resurrected',
          severity: 'warning',
          category: 'world',
          message: `"${marker.name}" is "${entry.status}" again after being destroyed`,
          detail: `Destroyed in Ch. ${goneCh?.number ?? '?'}, ${entry.status} again in Ch. ${backCh?.number ?? '?'}. Record the rebuilding, or correct one of the two.`,
          navigatePath: backEv ? `/worlds/${worldId}/manuscript/${backEv.chapterId}` : undefined,
          eventId: backEv?.id,
        })
        break // one return is the finding; a second razing is a history.
      }
    }

    /*
      The story going backwards.

      `computeInWorldDays` takes an explicit `inWorldTime` as gospel, and a pin
      on a scene that is not a flashback carries the clock with it. So a scene
      can be pinned to a day earlier than the scene before it and the calendar
      will draw it, the Brief will state it, and nothing will mention that the
      book has just travelled back in time.

      Flashbacks are the legitimate form of this and are the reason the pin
      exists, so they are excluded — and only *pinned* scenes are compared,
      because a derived day can only ever move forward and comparing those would
      be checking the arithmetic rather than the writing.
    */
    /*
      And a scene whose opening says how long it has been — "A fortnight
      later" — dated sooner than that after the scene before it
      (`statedGaps.ts`). Only where both are dated by the writer: a derived
      day is the clock standing still for want of a date, not a claim. Run
      over the 47 library books and the writer-run books, it found two, both
      real (docs/records/run-10-part-4-measurement.md).
    */
    const gapCalendar = world?.calendar
      ? { daysPerYear: daysPerYear(world.calendar), monthsPerYear: world.calendar.months.filter((m) => !m.intercalary).length }
      : undefined
    const byTimelineOrdered = new Map<string, typeof allEvents>()
    for (const ev of allEvents) {
      const list = byTimelineOrdered.get(ev.timelineId)
      if (list) list.push(ev); else byTimelineOrdered.set(ev.timelineId, [ev])
    }
    const fmtDay = (d: number) => (world?.calendar ? formatInWorldDate(world.calendar, d) : `day ${d}`)
    for (const list of byTimelineOrdered.values()) {
      const ordered = [...list].sort((a, b) => eventOrder(a.id) - eventOrder(b.id))
      let prev: { ev: (typeof ordered)[number]; day: number } | null = null
      for (const ev of ordered) {
        if (ev.isFlashback) continue
        const day = inWorldDay.get(ev.id)
        if (day == null) continue
        if (prev && ev.inWorldTime != null && day < prev.day) {
          const ch = chapById.get(ev.chapterId)
          const prevCh = chapById.get(prev.ev.chapterId)
          out.push({
            id: `time-backwards-${ev.id}`,
            kind: 'time-backwards',
            severity: 'warning',
            category: 'world',
            message: `"${ev.title || 'untitled'}" happens before the scene in front of it`,
            /*
              Both scenes by name, each with its chapter: it said "Ch. 3 is set
              on day 4, and Ch. 3 ("…") on day 6", where both were scenes of
              chapter 3 (writer run 2026-11-09, W-E; round-trip-plan.md, T6).
            */
            detail: `"${ev.title || 'untitled'}" (Ch. ${ch?.number ?? '?'}) is set on ${fmtDay(day)}, and the scene before it, "${prev.ev.title || 'untitled'}" (Ch. ${prevCh?.number ?? '?'}), on ${fmtDay(prev.day)}. Mark it a flashback, or correct the in-world time.`,
            navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
            eventId: ev.id,
            // What the detail says to do, done from here: the checker sent the writer away to do it (the HB-1a pattern).
            fix: { kind: 'flashback', label: 'Mark as a flashback', eventId: ev.id },
          })
        }
        const stated = prev && !undated.has(ev.id) && !undated.has(prev.ev.id)
          ? statedGap(sceneTextByEvent.get(ev.id) ?? '', gapCalendar)
          : null
        if (prev && stated && contradicts(stated, day - prev.day)) {
          const ch = chapById.get(ev.chapterId)
          const prevCh = chapById.get(prev.ev.chapterId)
          const days = Math.round(day - prev.day)
          out.push({
            id: `gap-stated-${ev.id}`,
            kind: 'gap-stated',
            severity: 'warning',
            category: 'world',
            message: `"${stated.quote}", but the dates say ${days <= 0 ? 'the same day' : plural(days, 'day')}`,
            detail: `"${ev.title || 'untitled'}" (Ch. ${ch?.number ?? '?'}) opens "${stated.quote}", and is dated ${days <= 0 ? 'the same day as' : `${plural(days, 'day')} after`} "${prev.ev.title || 'untitled'}" (Ch. ${prevCh?.number ?? '?'}). Correct the dates, or the words.`,
            navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
            eventId: ev.id,
          })
        }
        prev = { ev, day }
      }
    }

    /*
      ── Two hostile allegiances at once ─────────────────────────────────────

      `hostile-loc` already reads the faction-stance graph to ask whether a
      character is standing in enemy territory. It never asked the simpler
      question beside it: whether the character belongs to **both** sides at the
      same moment. Memberships carry a start and an end, so "at the same moment"
      is an interval overlap and not a guess.

      Reported once per pair rather than once per scene — it is one fact about
      two records, and the scene it happens to be noticed at is arbitrary. A
      double agent is a real thing, which is why it is a warning.
    */
    {
      const overlapKey = new Set<string>()
      for (const [charId, memberships] of membershipsByChar) {
        const spans = memberships.map((m) => ({
          factionId: m.factionId,
          start: m.startEventId ? eventOrder(m.startEventId) : 0,
          end: m.endEventId ? eventOrder(m.endEventId) : Infinity,
          startEventId: m.startEventId,
        }))
        for (let i = 0; i < spans.length; i++) {
          for (let j = i + 1; j < spans.length; j++) {
            const a = spans[i], b = spans[j]
            if (a.factionId === b.factionId) continue
            if (a.start >= b.end || b.start >= a.end) continue
            if (!areHostile(a.factionId, b.factionId)) continue
            const pair = [a.factionId, b.factionId].sort().join('|')
            const key = `${charId}|${pair}`
            if (overlapKey.has(key)) continue
            overlapKey.add(key)

            const char = charById.get(charId)
            const later = a.start >= b.start ? a : b
            const ev = later.startEventId ? eventById.get(later.startEventId) : undefined
            const ch = ev ? chapById.get(ev.chapterId) : undefined
            out.push({
              id: `faction-conflict-${charId}-${pair}`,
              kind: 'faction-conflict',
              severity: 'warning',
              category: 'faction',
              message: `${char?.name ?? '?'} belongs to "${factionById.get(a.factionId)?.name ?? '?'}" and "${factionById.get(b.factionId)?.name ?? '?'}" at once, and they are hostile`,
              detail: ch
                ? `Both memberships are open across Ch. ${ch.number}. End one, or say so if they are playing both sides.`
                : 'Both memberships are open at the same time. End one, or say so if they are playing both sides.',
              navigatePath: ev ? `/worlds/${worldId}/manuscript/${ev.chapterId}` : undefined,
              eventId: ev?.id,
            })
          }
        }
      }
    }

    /*
      ── A fact the reader never learns ──────────────────────────────────────

      `thread-dangling` for knowledge. A `KnowledgeFact` with no explicit reader
      reveal is meant to reach the reader through POV — the writer's own comment
      on `readerLearnsAtEventId` says so: *"null = derive it from POV (the
      reader learns it when a POV character who knows it holds the POV)"*. When
      neither happens, the fact is planted and never fires: it shapes nothing a
      reader can feel, and the knowledge screen shows it as though it did.

      Withholding on purpose is ordinary in a mystery, so this is a warning, and
      it stays silent in a world with no POV recorded anywhere — there, POV
      derivation cannot resolve for *any* fact and the finding would be about
      the field being unused rather than about this fact.
    */
    if (knowledgeFacts.length > 0 && allEvents.some((e) => e.povCharacterId)) {
      const knowersByFact = new Map<string, Set<string>>()
      for (const r of knowledgeReveals) {
        if (!knowersByFact.has(r.factId)) knowersByFact.set(r.factId, new Set())
        knowersByFact.get(r.factId)!.add(r.characterId)
      }
      for (const fact of knowledgeFacts) {
        if (fact.readerLearnsAtEventId) continue
        const knowers = knowersByFact.get(fact.id)
        // A POV scene held by somebody who knows it, at or after they learn it.
        const reaches = !!knowers && allEvents.some((ev) => {
          if (!ev.povCharacterId || !knowers.has(ev.povCharacterId)) return false
          const learn = knowledgeReveals.find((r) => r.factId === fact.id && r.characterId === ev.povCharacterId)
          return !!learn && eventOrder(learn.eventId) <= eventOrder(ev.id)
        })
        if (reaches) continue
        out.push({
          id: `knowledge-unrevealed-${fact.id}`,
          kind: 'knowledge-unrevealed',
          severity: 'warning',
          category: 'prose',
          message: `The reader never learns "${fact.title}"`,
          detail: knowers?.size
            ? `${knowers.size} character${knowers.size === 1 ? '' : 's'} know it, but no POV scene carries it and no reader reveal is set. Set one, or leave it withheld on purpose.`
            : 'Nobody learns it and no reader reveal is set, so it never reaches the page.',
          navigatePath: `/worlds/${worldId}/knowledge`,
        })
      }
    }

    /*
      ── A chapter with no scenes ────────────────────────────────────────────

      The structural counterpart of `thread-unstarted`, which has always said
      this about subplots. An empty chapter is a heading with nothing under it:
      the manuscript skips it, the pacing curve has no point for it, and the
      time cursor steps straight past.
    */
    {
      const eventCountByChapter = new Map<string, number>()
      for (const ev of allEvents) eventCountByChapter.set(ev.chapterId, (eventCountByChapter.get(ev.chapterId) ?? 0) + 1)
      for (const ch of chapters) {
        if (eventCountByChapter.get(ch.id)) continue
        out.push({
          id: `chapter-empty-${ch.id}`,
          kind: 'chapter-empty',
          severity: 'warning',
          category: 'world',
          message: `Ch. ${ch.number} "${ch.title || 'untitled'}" has no scenes`,
          detail: 'Nothing in it reaches the manuscript, the pacing curve or the time cursor. Add a scene, or delete the chapter.',
          navigatePath: `/worlds/${worldId}/manuscript/${ch.id}`,
        })
      }
    }

    /*
      ── An item carried by somebody who is dead ─────────────────────────────

      `item-after-destroyed-inv` asks whether the *item* is gone; this asks
      whether the *holder* is. Reads the same `isDeadAtOrder` as the cast
      checks, so the scene where a death is recorded is not itself a finding —
      dying with your sword in your hand is not a continuity error.
    */
    for (const snap of snapshots) {
      if (!snap.inventoryItemIds?.length) continue
      const order = eventOrder(snap.eventId)
      if (!isDeadAtOrder(snap.characterId, order)) continue
      const char = charById.get(snap.characterId)
      const ev = eventById.get(snap.eventId)
      const ch = ev ? chapById.get(ev.chapterId) : undefined
      for (const itemId of snap.inventoryItemIds) {
        const item = itemById.get(itemId)
        out.push({
          id: `item-dead-holder-${itemId}-${snap.eventId}-${snap.characterId}`,
          kind: 'item-dead-holder',
          severity: 'warning',
          category: 'item',
          message: `"${item?.name ?? itemId}" is carried by ${char?.name ?? '?'}, who is dead`,
          detail: `Ch. ${ch?.number ?? '?'}${ev?.title ? ` · ${ev.title}` : ''} — move it to whoever takes it, or to the place it was left.`,
          navigatePath: ev ? `/worlds/${worldId}/manuscript/${ev.chapterId}` : undefined,
          eventId: snap.eventId,
        })
      }
    }

    /*
      ── A scene with no point of view, in a book that has one ───────────────

      **The gate is the whole design.** Most writers never touch the POV field,
      and a check that simply flagged every empty one would put a row on every
      scene of every world that does not use it — the shape of fault that made
      the checker look broken on a flagship example (W19-6). So it asks what
      this book's own habit is, and only speaks when a scene departs from it.

      "Has a habit" is deliberately strict: enough scenes to be a pattern rather
      than a coincidence, and few enough gaps that the gaps read as omissions.
      Below that the field is simply unused, which is not a fault.
    */
    {
      const MIN_POV_SCENES = 5
      const MAX_GAP_SHARE = 0.2
      const scenes = allEvents.filter((e) => !e.isFlashback)
      const withPov = scenes.filter((e) => e.povCharacterId && charById.has(e.povCharacterId))
      const without = scenes.filter((e) => !e.povCharacterId)
      const hasHabit =
        withPov.length >= MIN_POV_SCENES &&
        scenes.length > 0 &&
        without.length / scenes.length <= MAX_GAP_SHARE
      if (hasHabit) {
        for (const ev of without) {
          const ch = chapById.get(ev.chapterId)
          out.push({
            id: `pov-missing-${ev.id}`,
            kind: 'pov-missing',
            severity: 'warning',
            category: 'pov',
            message: `"${ev.title || 'untitled'}" has no point of view`,
            detail: `Ch. ${ch?.number ?? '?'} — ${withPov.length} of this book's ${scenes.length} scenes name one. Set it, or leave it if the scene is deliberately unanchored.`,
            navigatePath: `/worlds/${worldId}/manuscript/${ev.chapterId}`,
            eventId: ev.id,
          })
        }
      }
    }

    // ── Plot-thread cadence: dangling / dormant / unstarted subplots ─────────
    const chaptersByNumber = [...chapters].sort((a, b) => a.number - b.number)
    for (const ti of computeThreadIssues({ threads: plotThreads, events: allEvents, chapters })) {
      // Send the writer to the chapter where the thread was last (or first) seen.
      const targetChapter = ti.chapterNumber !== null
        ? chaptersByNumber.find((c) => c.number === ti.chapterNumber)
        : undefined
      const firstEvent = targetChapter
        ? allEvents.filter((e) => e.chapterId === targetChapter.id).sort((a, b) => a.sortOrder - b.sortOrder)[0]
        : undefined
      /*
        A dangling subplot can be answered by saying where it resolves, and the
        beat it last advanced in is the answer nearly every time — so the offer
        names that scene rather than asking for one. Measured on the shipped
        Monte Cristo, this was 10 of the checker's 50 findings and not one of
        them could be acted on at all.
      */
      const lastEvent = ti.lastEventId ? eventById.get(ti.lastEventId) : undefined
      const lastChapter = lastEvent ? chapById.get(lastEvent.chapterId) : undefined
      out.push({
        id: `thread-${ti.kind}-${ti.threadId}`,
        kind: `thread-${ti.kind}` as IssueKind,
        severity: 'note',
        category: 'thread',
        message: ti.message,
        detail: ti.detail,
        navigatePath: targetChapter ? `/worlds/${worldId}/manuscript/${targetChapter.id}` : undefined,
        eventId: firstEvent?.id,
        fix: lastEvent
          ? {
              kind: 'resolveThread',
              label: `Resolves at Ch. ${lastChapter?.number ?? '?'} — "${lastEvent.title || 'untitled'}"`,
              threadId: ti.threadId,
              eventId: lastEvent.id,
            }
          : undefined,
      })
    }

    return out
}
