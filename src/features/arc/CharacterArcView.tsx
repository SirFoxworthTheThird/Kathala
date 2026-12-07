import { useState, useRef, useCallback, useEffect, useLayoutEffect, type KeyboardEvent as ReactKeyboardEvent, type FocusEvent as ReactFocusEvent } from 'react'
import { toPng } from 'html-to-image'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { Heart, Skull, MapPin, Minus, Search, Download, Shield, FileEdit, Eye, History, Spline, Target } from 'lucide-react'
import { useTimelines, useWorldChapters, useWorldEvents } from '@/db/hooks/useTimeline'
import { useCharacters } from '@/db/hooks/useCharacters'
import { useWorldSnapshots, resolveCharacterSnapshot } from '@/db/hooks/useSnapshots'
import { useAllLocationMarkers } from '@/db/hooks/useLocationMarkers'
import { arcColumnWidth } from '@/lib/arcColumnWidth'
import { useFactions, useFactionMemberships } from '@/db/hooks/useFactions'
import { usePlotThreads } from '@/db/hooks/usePlotThreads'
import { nextCell, clampCell, type Cell } from './gridNavigation'
import { useCharacterGoals } from '@/db/hooks/useCharacterGoals'
import { useStory } from '@/db/hooks/useStory'
import { eventPositions, activeGoalsAt, summariseGoals, goalTypeConfig } from '@/lib/characterGoals'
import { useAppStore } from '@/store'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/components/EmptyState'
import { ScreenMiniPreview } from '@/components/ScreenMiniPreview'
import { BookOpen } from 'lucide-react'
import type { EventStatus, WorldEvent } from '@/types'
import { EVENT_STATUSES, eventStatusConfig } from '@/lib/eventStatus'
import { charColor } from '@/lib/characterColor'
import { arcRoster, countAppearances, countRecorded, type ArcOrder } from '@/lib/arcRoster'
import { useRevealAll } from '@/components/useRevealAll'
import { useCustomFieldDefs, useFieldValueRows } from '@/db/hooks/useCustomFields'
import { useOpening, withOpening } from '@/db/hooks/useOpening'
import { arcVisitedKey } from '@/features/worlds'
import { fieldsAt } from '@/lib/stateAt'
import { showValue } from '@/lib/customFields'
import StoryTimeView from './StoryTimeView'
import { TimeSwitch, arcTimeOf } from './TimeSwitch'

/** Cells are the tab stop, so focus has to be visible on them. */
const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--ring))]'

// ── Inventory sparkline (pure SVG, no library) ────────────────────────────────

function InventorySparkline({ counts }: { counts: number[] }) {
  if (counts.length < 2) return null
  const max = Math.max(...counts, 1)
  const W = 48, H = 16, pad = 1
  const points = counts.map((v, i) => {
    const x = pad + (i / (counts.length - 1)) * (W - pad * 2)
    const y = H - pad - ((v / max) * (H - pad * 2))
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')

  return (
    <svg width={W} height={H} className="block opacity-60" aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

/** The Arc screen: its grid in telling order, or story time (issue #703, D-3). */
export default function CharacterArcView() {
  const { worldId } = useParams<{ worldId: string }>()
  const [params] = useSearchParams()
  useEffect(() => {
    if (!worldId) return
    try { localStorage.setItem(arcVisitedKey(worldId), '1') } catch { /* private mode */ }
  }, [worldId])
  return arcTimeOf(params.get('time')) === 'story' ? <StoryTimeView /> : <TellingOrderArc />
}

type ArcViewType = 'characters' | 'factions' | 'threads' | 'fields'

function TellingOrderArc() {
  const { worldId } = useParams<{ worldId: string }>()
  const { requestClear, revealAllDialog } = useRevealAll(worldId ?? null)
  const navigate = useNavigate()
  const { activeEventId, setActiveEventId } = useAppStore()
  const gate = useGate()
  const [viewMode, setViewMode]             = useState<'chapter' | 'event'>('chapter')
  // The lane kind is in the address, so it carries over to story time and back (D-3).
  const [params, setParams] = useSearchParams()
  const laneParam = params.get('lanes')
  const viewType: ArcViewType = laneParam === 'factions' || laneParam === 'threads' || laneParam === 'fields' ? laneParam : 'characters'
  const setViewType = (t: ArcViewType) => setParams((p) => { p.set('lanes', t); return p }, { replace: true })
  const [filterText, setFilterText]         = useState('')
  const [rowOrder, setRowOrder]             = useState<ArcOrder>('appearances')
  const [hideUnrecorded, setHideUnrecorded] = useState(false)
  const [expandedKey, setExpandedKey]       = useState<string | null>(null) // `${charId}:${colId}`
  const [selectedTimelineId, setSelectedTimelineId] = useState<string | null>(null) // null = all
  const [showFactionOverlay, setShowFactionOverlay] = useState(false)
  const [showStatusOverlay, setShowStatusOverlay]   = useState(false)
  const [showPovOverlay, setShowPovOverlay]         = useState(false)
  const [showGoalsOverlay, setShowGoalsOverlay]     = useState(false)
  const tableRef = useRef<HTMLDivElement | null>(null)

  /*
    The scroller's width, watched rather than measured once: the nav rail pins
    and unpins, the window resizes, and a width computed at mount would be wrong
    for the rest of the session.

    Through a callback ref rather than an effect on `tableRef`, because this
    component returns early while its live queries resolve — so on the render
    that runs the effect there is no table yet, and an effect with an empty
    dependency list would never look again. That is not hypothetical: the first
    version did exactly that and left the grid on its old fixed width, which the
    test caught by reproducing the finding's own numbers.
  */
  const [tableEl, setTableEl] = useState<HTMLDivElement | null>(null)
  const [tableWidth, setTableWidth] = useState(0)
  const attachTable = useCallback((el: HTMLDivElement | null) => {
    tableRef.current = el
    setTableEl(el)
  }, [])
  useLayoutEffect(() => {
    if (!tableEl) return
    const measure = () => setTableWidth(tableEl.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(tableEl)
    return () => ro.disconnect()
  }, [tableEl])
  // The grid's one tab stop. Clamped at render rather than in an effect, so
  // switching from the per-event view to the per-chapter one — an order of
  // magnitude fewer columns — cannot leave the grid with no tab stop at all.
  const [focusedCell, setFocusedCell] = useState<Cell>({ row: 0, col: 0 })
  /**
   * The cell components are defined inside this one, so React sees a new
   * component type on every render and remounts every cell — which throws away
   * whichever DOM node had focus. Rather than fight that, focus is re-asserted
   * after each render for as long as it belongs in the grid: the keypress moves
   * the cell, and this puts the caret on the node that actually survived.
   */
  const gridFocusedRef = useRef(false)
  const focusRef = useRef<Cell>({ row: 0, col: 0 })
  useEffect(() => {
    if (!gridFocusedRef.current) return
    const { row, col } = focusRef.current
    const el = tableRef.current?.querySelector<HTMLElement>(`[data-grid-cell="${row}-${col}"]`)
    if (!el || el === document.activeElement) return
    el.focus()
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })

  const timelines      = useTimelines(worldId ?? null)
  const chapters       = useWorldChapters(worldId ?? null)
  const allEvents      = useWorldEvents(worldId ?? null)
  const characters     = useCharacters(worldId ?? null)
  const snapshots      = useWorldSnapshots(worldId ?? null)
  const markers        = useAllLocationMarkers(worldId ?? null)
  const allFactions    = useFactions(worldId ?? null)
  const plotThreads    = usePlotThreads(worldId ?? null)
  const characterGoals = useCharacterGoals(worldId ?? null)
  const allMemberships = useFactionMemberships(worldId ?? null)
  const story          = useStory(worldId ?? null)
  // Custom fields over time (issue #699): a row for each, per person who has a value in this book.
  const fieldDefs      = useCustomFieldDefs(worldId ?? null, 'character')
  const fieldRowsHere  = withOpening(useFieldValueRows(worldId ?? null), useOpening(worldId ?? null).fields)

  // Sort chapters by timeline order then chapter number
  const timelineOrder  = new Map(timelines.map((tl, i) => [tl.id, i]))
  const allSortedChapters = [...chapters].sort((a, b) => {
    const tlDiff = (timelineOrder.get(a.timelineId) ?? 0) - (timelineOrder.get(b.timelineId) ?? 0)
    return tlDiff !== 0 ? tlDiff : a.number - b.number
  })

  const goalPositions = eventPositions(allEvents, chapters)
  const chapterById = new Map(chapters.map((c) => [c.id, c]))
  const markerById  = new Map(markers.map((m) => [m.id, m]))

  // Derive active chapter from active event
  const activeEvent     = allEvents.find((e) => e.id === activeEventId) ?? null
  const activeChapterId = activeEvent?.chapterId ?? null

  // All events sorted by (timeline order → chapter number → sortOrder)
  const allSortedEvents = [...allEvents].sort((a, b) => {
    const chA = chapterById.get(a.chapterId)
    const chB = chapterById.get(b.chapterId)
    const tlDiff = (timelineOrder.get(chA?.timelineId ?? '') ?? 0) - (timelineOrder.get(chB?.timelineId ?? '') ?? 0)
    if (tlDiff !== 0) return tlDiff
    const chDiff = (chA?.number ?? 0) - (chB?.number ?? 0)
    return chDiff !== 0 ? chDiff : a.sortOrder - b.sortOrder
  })

  // Apply timeline filter to columns (chapters / events shown)
  const sortedChapters = selectedTimelineId
    ? allSortedChapters.filter((ch) => ch.timelineId === selectedTimelineId)
    : allSortedChapters
  const sortedEvents = selectedTimelineId
    ? allSortedEvents.filter((ev) => chapterById.get(ev.chapterId)?.timelineId === selectedTimelineId)
    : allSortedEvents

  // Map chapter → last / first event ID (from ALL events, for click-to-activate)
  const lastEventByChapter  = new Map<string, string>()
  const firstEventByChapter = new Map<string, string>()
  for (const ev of allEvents) {
    const curLast  = lastEventByChapter.get(ev.chapterId)
    const curFirst = firstEventByChapter.get(ev.chapterId)
    const curLastEv  = curLast  ? allEvents.find((e) => e.id === curLast)  : undefined
    const curFirstEv = curFirst ? allEvents.find((e) => e.id === curFirst) : undefined
    if (!curLastEv  || ev.sortOrder > curLastEv.sortOrder)  lastEventByChapter.set(ev.chapterId, ev.id)
    if (!curFirstEv || ev.sortOrder < curFirstEv.sortOrder) firstEventByChapter.set(ev.chapterId, ev.id)
  }

  // ── Snapshot inheritance ────────────────────────────────────────────────────
  // Position map: eventId → index in allSortedEvents (cross-timeline ordering).
  // We use allSortedEvents (not the filtered view) so inheritance is correct even
  // when a snapshot lives on a timeline that's currently hidden.
  const eventPosition = new Map(allSortedEvents.map((ev, i) => [ev.id, i]))
  // eventId → chapterId, so a cell can tell whether its resolved snapshot was
  // authored within this column or carried forward from an earlier chapter.
  const chapterByEvent = new Map(allSortedEvents.map((ev) => [ev.id, ev.chapterId]))

  // Per-character records — built once, reused per cell.
  const snapsByChar = new Map<string, typeof snapshots>()
  for (const snap of snapshots) {
    const own = snapsByChar.get(snap.characterId)
    if (own) own.push(snap)
    else snapsByChar.set(snap.characterId, [snap])
  }

  /*
    A cell's state: the last known one at its scene, by the state engine — in
    book order, within the scene's era. Not by the grid's own column order,
    which groups timelines one after another: read that way, a 311 AL captain
    stood "carried" in every column of the 1 BL timeline that followed hers
    (writer run 10).
  */
  function getBestSnap(charId: string, eventId: string) {
    const own = snapsByChar.get(charId)
    return own ? resolveCharacterSnapshot(own, eventId, story) : undefined
  }

  // Faction lookup: active membership at a given event position
  const factionById = new Map(allFactions.map((f) => [f.id, f]))
  function getFactionAt(charId: string, targetPos: number): { name: string; color: string } | null {
    if (!showFactionOverlay) return null
    const charMemberships = allMemberships.filter((m) => m.characterId === charId)
    for (const m of charMemberships) {
      const start = m.startEventId ? (eventPosition.get(m.startEventId) ?? 0) : 0
      const end   = m.endEventId   ? (eventPosition.get(m.endEventId) ?? Infinity) : Infinity
      if (start <= targetPos && targetPos < end) {
        const faction = factionById.get(m.factionId)
        if (faction) return { name: faction.name, color: faction.color }
      }
    }
    return null
  }

  // Status overlay — pre-computed O(n) Maps so column-header lookups are O(1).
  // Rebuilt only when allEvents or showStatusOverlay changes (derived on each render;
  // React will skip re-renders when neither changes thanks to referential stability of hooks).
  const eventStatusColorMap = new Map<string, string>()
  const chapterMinStatusMap = new Map<string, EventStatus>()
  if (showStatusOverlay) {
    for (const ev of allEvents) {
      const s = (ev.status ?? 'draft') as EventStatus
      eventStatusColorMap.set(ev.id, eventStatusConfig(s).color)

      const evIdx = EVENT_STATUSES.indexOf(s)
      const existing = chapterMinStatusMap.get(ev.chapterId)
      const existingIdx = existing !== undefined ? EVENT_STATUSES.indexOf(existing) : EVENT_STATUSES.length
      if (evIdx < existingIdx) chapterMinStatusMap.set(ev.chapterId, s)
    }
  }

  function getEventStatusColor(eventId: string): string | null {
    return eventStatusColorMap.get(eventId) ?? null
  }

  function getChapterStatusColor(chapterId: string): string | null {
    const s = chapterMinStatusMap.get(chapterId)
    return s !== undefined ? eventStatusConfig(s).color : null
  }

  // POV overlay — pre-computed Maps.
  // Event mode: each event → POV character's color (or absent).
  // Chapter mode: each chapter → dominant (most-frequent) POV character's color.
  const eventPovColorMap    = new Map<string, string>()
  const chapterDomPovMap    = new Map<string, string>()
  const povCharSet          = new Set<string>() // charIds with ≥1 POV event (for legend)
  if (showPovOverlay) {
    const charColorLookup = new Map(characters.map((c) => [c.id, charColor(c)]))
    for (const ev of allEvents) {
      if (!ev.povCharacterId) continue
      const color = charColorLookup.get(ev.povCharacterId)
      if (!color) continue
      eventPovColorMap.set(ev.id, color)
      povCharSet.add(ev.povCharacterId)
    }
    // Dominant POV per chapter: count events by POV char, pick highest
    const chapterPovCounts = new Map<string, Map<string, number>>()
    for (const ev of allEvents) {
      if (!ev.povCharacterId) continue
      if (!chapterPovCounts.has(ev.chapterId)) chapterPovCounts.set(ev.chapterId, new Map())
      const counts = chapterPovCounts.get(ev.chapterId)!
      counts.set(ev.povCharacterId, (counts.get(ev.povCharacterId) ?? 0) + 1)
    }
    for (const [chapterId, counts] of chapterPovCounts) {
      let domCharId = '', domCount = 0
      for (const [charId, count] of counts) {
        if (count > domCount) { domCharId = charId; domCount = count }
      }
      if (domCharId) {
        const color = charColorLookup.get(domCharId)
        if (color) chapterDomPovMap.set(chapterId, color)
      }
    }
  }

  // Last event position per chapter — used for faction membership check in chapter mode
  const lastEventPosByChapter = new Map<string, number>()
  for (const ev of allSortedEvents) {
    const pos = eventPosition.get(ev.id)
    if (pos === undefined) continue
    const existing = lastEventPosByChapter.get(ev.chapterId)
    if (existing === undefined || pos > existing) lastEventPosByChapter.set(ev.chapterId, pos)
  }

  // ── Plot-thread lanes ──────────────────────────────────────────────────────
  // A thread "beats" on an event tagged with it; a chapter carries the thread
  // when any of its events do.
  const threadEventsByChapter = new Map<string, Map<string, WorldEvent[]>>()
  for (const ev of allSortedEvents) {
    for (const threadId of ev.threadIds ?? []) {
      let byChapter = threadEventsByChapter.get(threadId)
      if (!byChapter) { byChapter = new Map(); threadEventsByChapter.set(threadId, byChapter) }
      const arr = byChapter.get(ev.chapterId)
      if (arr) arr.push(ev)
      else byChapter.set(ev.chapterId, [ev])
    }
  }

  function threadBeatsInChapter(threadId: string, chapterId: string): WorldEvent[] {
    return threadEventsByChapter.get(threadId)?.get(chapterId) ?? []
  }
  function eventCarriesThread(threadId: string, ev: WorldEvent): boolean {
    return (ev.threadIds ?? []).includes(threadId)
  }

  function getActiveMembersAtPos(factionId: string, targetPos: number): string[] {
    return allMemberships
      .filter((m) => m.factionId === factionId)
      .filter((m) => {
        const start = m.startEventId ? (eventPosition.get(m.startEventId) ?? 0) : 0
        const end   = m.endEventId   ? (eventPosition.get(m.endEventId) ?? Infinity) : Infinity
        return start <= targetPos && targetPos < end
      })
      .map((m) => characters.find((c) => c.id === m.characterId)?.name)
      .filter((n): n is string => !!n)
  }

  // Inventory count sparkline — uses inheritance across ALL events for the full shape
  const sparklineData = new Map<string, number[]>()
  for (const char of characters) {
    sparklineData.set(char.id, allSortedEvents.map((ev) => {
      return getBestSnap(char.id, ev.id)?.inventoryItemIds.length ?? 0
    }))
  }

  // Which characters get a row, and in what order (ARC-1, ARC-3). Appearances
  // are counted across every event in the world rather than the current
  // timeline's, so switching timelines does not reorder the cast under you.
  const q = filterText.trim().toLowerCase()
  const appearanceCounts = countAppearances(allEvents)
  const recordedCounts = countRecorded(snapshots)
  const roster = arcRoster({
    characters,
    appearances: appearanceCounts,
    recorded: recordedCounts,
    query: filterText,
    order: rowOrder,
    hideUnrecorded,
  })
  const displayedChars = roster.rows
  // What the control would put away, in either state: once it is on, the roster
  // has already removed them and reports the count itself.
  const unrecordedCount = hideUnrecorded
    ? roster.hidden
    : roster.rows.filter((c) => (recordedCounts.get(c.id) ?? 0) === 0).length

  const multiTimeline = timelines.length > 1

  /*
    A field over time as a row (issue #699, part 3): one per field and person
    who has a value for it in the book, the people in the roster's order. Each
    cell is the value at its column's scene — a chapter's last — by the same
    resolver the character's page reads, bold where the column says it.
  */
  const overTimeDefs = fieldDefs.filter((d) => d.overTime)
  const fieldKindOf = new Map(overTimeDefs.map((d) => [d.id, d.kind]))
  const valued = new Set(fieldRowsHere.filter((r) => fieldKindOf.has(r.defId)).map((r) => `${r.defId}|${r.entityId}`))
  const fieldGridRows = overTimeDefs.flatMap((def) => displayedChars.filter((c) => valued.has(`${def.id}|${c.id}`)).map((char) => ({ def, char })))
  const fieldsAtScene = new Map<string, Map<string, (typeof fieldRowsHere)[number]>>()
  const fieldsAtCol = (sceneId: string | undefined) => {
    if (!sceneId) return undefined
    let at = fieldsAtScene.get(sceneId)
    if (!at) {
      at = new Map(fieldsAt({ rows: fieldRowsHere, kindOf: fieldKindOf, keptInEra: new Set() }, sceneId, story).map((v) => [`${v.defId}|${v.entityId}`, v]))
      fieldsAtScene.set(sceneId, at)
    }
    return at
  }
  const nameOfLink = (kind: string, id: string) =>
    kind === 'character' ? characters.find((c) => c.id === id)?.name ?? (gate.active && !gate.isRevealed(id) ? 'not met yet' : undefined)
    : kind === 'place' ? markers.find((m) => m.id === id)?.name
    : kind === 'faction' ? allFactions.find((f) => f.id === id)?.name
    : undefined

  // Export to PNG
  const handleExport = useCallback(async () => {
    const el = tableRef.current
    if (!el) return
    const target = el.querySelector('table') ?? el
    const prevOverflow = el.style.overflow
    el.style.overflow = 'visible'
    try {
      const bg = getComputedStyle(document.body).backgroundColor || undefined
      const dataUrl = await toPng(target, {
        pixelRatio: 2,
        width: target.scrollWidth,
        height: target.scrollHeight,
        backgroundColor: bg,
      })
      const link = document.createElement('a')
      link.download = 'character-arc.png'
      link.href = dataUrl
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } catch (err) {
      console.error('PNG export failed:', err)
      alert(`Export failed: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      el.style.overflow = prevOverflow
    }
  }, [])

  if (characters.length === 0 || sortedChapters.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        preview={<ScreenMiniPreview kind="arc" />}
        title="Nothing to visualize"
        description="The Arc view shows character states across every chapter. Add characters and scenes first."
        action={
          <button
            onClick={() => navigate('manuscript')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-1.5 text-sm font-medium hover:bg-[hsl(var(--accent))] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]"
          >
            Go to Manuscript
          </button>
        }
        className="h-full"
      />
    )
  }
  // A custom field said over time is an arc too (issue #699): a book with only those has a grid to show.
  if (snapshots.length === 0 && fieldRowsHere.length === 0) {
    return (
      <EmptyState icon={BookOpen} preview={<ScreenMiniPreview kind="arc" />} title="No snapshots yet" description="Select a scene and save character state to start tracking the arc. Story time needs only scenes." action={<TimeSwitch />} className="h-full" />
    )
  }

  /*
    F14: this was a constant, applied as both `minWidth` and `maxWidth`, so
    columns never took space that was going spare — measured on a three-chapter
    world at 1440px as a 512px table with every location string clipped and
    928px of empty screen beside it. The constant is right for the 117-chapter
    case, which has to scroll; it was applied unconditionally, which was the
    finding. It is a floor now. See `arcColumnWidth`.
  */
  const columnCount = viewMode === 'chapter' ? sortedChapters.length : sortedEvents.length
  const colWidth = arcColumnWidth({
    containerWidth: tableWidth,
    // The sticky name column, which is not shared out: 132px, 180px at `sm`.
    rowHeaderWidth: tableWidth >= 640 ? 180 : 132,
    columnCount,
    base: viewMode === 'event' ? 100 : 110,
  })

  // Build timeline header spans: [{timeline, colSpan}] for the header row
  const timelineSpans = (() => {
    const cols = viewMode === 'chapter' ? sortedChapters : sortedEvents
    const spans: Array<{ id: string; name: string; colSpan: number }> = []
    for (const col of cols) {
      const tlId   = viewMode === 'chapter'
        ? (col as typeof sortedChapters[0]).timelineId
        : (chapterById.get((col as typeof sortedEvents[0]).chapterId)?.timelineId ?? '')
      const tlName = timelines.find((t) => t.id === tlId)?.name ?? tlId
      if (spans.length && spans[spans.length - 1].id === tlId) {
        spans[spans.length - 1].colSpan++
      } else {
        spans.push({ id: tlId, name: tlName, colSpan: 1 })
      }
    }
    return spans
  })()

  function toggleExpand(charId: string, colId: string) {
    const key = `${charId}:${colId}`
    setExpandedKey((prev) => (prev === key ? null : key))
  }

  // ── Keyboard navigation ───────────────────────────────────────────────────
  // Row 0 is the interactive column-header row, column 0 the row-header column,
  // so the arrow keys reach everything the mouse can. One tab stop for the whole
  // grid: 628 of them would be worse than none.
  const columnIds = viewMode === 'chapter' ? sortedChapters.map((c) => c.id) : sortedEvents.map((e) => e.id)
  const bodyRowCount =
    viewType === 'characters' ? displayedChars.length
    : viewType === 'factions' ? allFactions.length
    : viewType === 'fields' ? fieldGridRows.length
    : plotThreads.length
  const gridSize = { rows: bodyRowCount + 1, cols: columnIds.length + 1 }

  const focus = clampCell(focusedCell, gridSize)
  focusRef.current = focus

  function moveFocus(target: Cell) {
    gridFocusedRef.current = true
    setFocusedCell(target)
  }

  /** Spread onto any cell to put it in the grid's roving tab order. */
  /*
    F14, second half: the grid is the one surface laid out exactly like the
    bookkeeping — a character against the scenes of the book — and recording a
    single state cost six to eight clicks across three screens.

    It stays a readout rather than becoming an editor, deliberately. In chapter
    mode a column is a *chapter* while every snapshot keys on a *scene*, so
    typing into a cell would have no well-defined target and the app would have
    to guess which scene it meant — the shape of the two worst faults this
    review found. Navigation may guess; writing may not. So activating a cell
    takes you to the panel that already knows how to write all six fields, with
    the cursor on the scene and the right character open, and the writer sees
    which scene they landed on before anything is recorded.
  */
  function recordStateAt(charId: string, colId: string) {
    const eventId = viewMode === 'event' ? colId : firstEventByChapter.get(colId)
    if (eventId) setActiveEventId(eventId)
    navigate(`/worlds/${worldId}/characters/${charId}?tab=state`)
  }

  function cellProps(row: number, col: number, onActivate?: () => void) {
    const isFocused = focus.row === row && focus.col === col
    return {
      /*
        The first column says whose row it is, so arrowing down a column reads
        "Mina Harker" with each cell, not "No state recorded" alone; the top
        corner heads that column (UX-3-20).
      */
      role: (col === 0 ? (row === 0 ? 'columnheader' : 'rowheader') : 'gridcell') as 'gridcell' | 'rowheader' | 'columnheader',
      tabIndex: isFocused ? 0 : -1,
      'data-grid-cell': `${row}-${col}`,
      onFocus: () => {
        gridFocusedRef.current = true
        // Bail out when nothing changed: a re-render here would remount the cell
        // and take the focus straight back off it.
        setFocusedCell((prev) => (prev.row === row && prev.col === col ? prev : { row, col }))
      },
      onBlur: (e: ReactFocusEvent) => {
        // Focus leaving the grid entirely — stop re-asserting it.
        if (!e.relatedTarget || !tableRef.current?.contains(e.relatedTarget as Node)) {
          gridFocusedRef.current = false
        }
      },
      onKeyDown: (e: ReactKeyboardEvent) => {
        const target = nextCell({ row, col }, e.key, gridSize, e.ctrlKey || e.metaKey)
        if (target) {
          e.preventDefault()
          moveFocus(target)
          return
        }
        // Enter and Space do what a click does. Anything else — Tab out, typing
        // to reach the filter — is left for the browser.
        if (onActivate && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onActivate()
        }
      },
    }
  }

  /*
    Render helpers, not components — and lowercase to say so.

    They were declared inside `CharacterArcView`, so every render gave each a
    new function identity and React remounted the whole cell rather than
    updating it. Focus fires before click, focusing a cell sets state, and the
    re-render that followed pulled the node out from under the click: **the
    first click on any cell in the grid did nothing, and the second worked.**
    That had been true of the notes-expand click all along; it only came to
    light when a cell was given somewhere to go. The `onFocus` handler in
    `cellProps` already carries a workaround for the same remount.

    None of the three uses a hook, so calling them inline puts their `<td>`
    straight into the parent's tree, where there is no component identity to
    change. Each carries its own `key` for the same reason.
  */
  function snapCell({ snap, isActive, charId, colId, faction, isInherited, row, col }: {
    snap: typeof snapshots[0] | undefined
    isActive: boolean
    charId: string
    colId: string
    faction: { name: string; color: string } | null
    isInherited: boolean
    row: number
    col: number
  }) {
    const key = `${charId}:${colId}`
    const isExpanded = expandedKey === key
    // Draw the faction stripe inside the cell's own left edge (inset from top/bottom borders)
    // rather than on border-top, which sat on the shared row seam and looked like the row above.
    const factionBar = faction ? (
      <span
        aria-hidden="true"
        data-faction-indicator={faction.name}
        className="pointer-events-none absolute inset-y-0.5 left-0 w-[3px] rounded-r"
        style={{ backgroundColor: faction.color }}
      />
    ) : null

    if (!snap) {
      return (
        <td
          key={colId}
          {...cellProps(row, col, gate.active ? undefined : () => recordStateAt(charId, colId))}
          aria-label={gate.active ? 'No state recorded' : 'No state recorded — record it'}
          onClick={gate.active ? undefined : () => recordStateAt(charId, colId)}
          style={{ minWidth: colWidth, maxWidth: colWidth }}
          className={cn(
            'relative border-b border-r border-[hsl(var(--border))] px-2 py-1.5 text-center',
            FOCUS_RING,
            isActive && 'bg-[hsl(var(--accent)/0.15)]',
            !gate.active && 'cursor-pointer hover:bg-[hsl(var(--accent)/0.08)]'
          )}
        >
          {factionBar}
          <Minus className="mx-auto h-3 w-3 text-[hsl(var(--border))]" />
        </td>
      )
    }

    const location = snap.currentLocationMarkerId ? markerById.get(snap.currentLocationMarkerId) : null
    const hasNotes = !!snap.statusNotes
    // Said in this column, of someone alive: the cell drawn in the full ink.
    const stated = !isInherited && snap.isAlive

    return (
      <td
        key={colId}
        {...cellProps(row, col, hasNotes
          ? () => toggleExpand(charId, colId)
          : (gate.active ? undefined : () => recordStateAt(charId, colId)))}
        aria-expanded={hasNotes ? isExpanded : undefined}
        style={{ minWidth: colWidth, maxWidth: colWidth }}
        className={cn(
          'relative border-b border-r border-[hsl(var(--border))] px-2.5 py-1.5',
          FOCUS_RING,
          isActive && 'bg-[hsl(var(--accent)/0.15)]',
          (hasNotes || !gate.active) && 'cursor-pointer hover:bg-[hsl(var(--accent)/0.08)]'
        )}
        /* Notes keep expanding in place; a cell without them takes you to it. */
        onClick={() => {
          if (hasNotes) { toggleExpand(charId, colId); return }
          if (!gate.active) recordStateAt(charId, colId)
        }}
        title={hasNotes && !isExpanded ? snap.statusNotes : undefined}
      >
        {factionBar}
        {/*
          ARC-2: a carried-forward cell was marked only by a small glyph in the
          corner while its text read at full strength, so eleven inherited
          chapters looked like eleven decisions. The content recedes now, which
          is what makes the authored cells the ones you see first. Applied to
          the content rather than the cell so the faction stripe, the active
          highlight and the focus ring all keep their full contrast.

          UX-6-17: it receded by opacity, to 2.0:1 on Paper, and a dead cell,
          faded again, to 1.4:1, for notes a person still reads. So the authored
          cell of a living character is drawn up instead, in the full ink, and a
          carried or dead one keeps the muted ink, which reads at AA.
        */}
        <div className={stated ? 'text-[hsl(var(--foreground))]' : 'text-[hsl(var(--muted-foreground))]'}>
        <div className="flex items-center gap-1">
          {snap.isAlive
            ? <Heart className="h-2.5 w-2.5 shrink-0 text-green-400" />
            : <Skull className="h-2.5 w-2.5 shrink-0 text-red-400" />
          }
          <span className={cn(
            'truncate',
            !snap.isAlive && 'line-through'
          )}>
            {snap.isAlive ? 'Alive' : 'Dead'}
          </span>
          {/*
            Part 2b: where both of a pair were recorded at this scene, the row
            shows the head's state and says there is another, rather than
            choosing silently between two statements about one person.
          */}
          {!isInherited && snap.alsoRecordedAs?.length ? (() => {
            const names = snap.alsoRecordedAs.map((id) => characters.find((c) => c.id === charId)?.alsoAs?.find((a) => a.id === id)?.name ?? 'another name')
            return (
              <span className="ml-auto shrink-0 rounded bg-[hsl(var(--muted))] px-1 text-[9px]" title={`Also recorded here as ${names.join(', ')}`}>
                +{names.length}
                <span className="sr-only">{` Also recorded here as ${names.join(', ')}`}</span>
              </span>
            )
          })() : null}
          {isInherited && (
            <span className="ml-auto shrink-0" title="Carried forward — no change recorded in this column">
              <History className="h-2.5 w-2.5 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
              {/* The glyph and the dimming are both visual; a screen reader gets
                  the same distinction from here. */}
              <span className="sr-only">Carried forward</span>
            </span>
          )}
        </div>
        {location && (
          <div className="mt-0.5 flex items-center gap-1">
            <MapPin className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate text-[10px]">{location.name}</span>
          </div>
        )}
        {snap.statusNotes && (
          <p className={cn(
            'mt-0.5 text-[10px] italic',
            isExpanded ? 'whitespace-pre-wrap break-words' : 'truncate'
          )}>
            {snap.statusNotes}
          </p>
        )}
        </div>
      </td>
    )
  }

  function threadCell({ threadId, color, colId, beats, isActive, row, col }: {
    threadId: string
    color: string
    colId: string
    /** Events on this thread in this column (a chapter's beats, or the one event). */
    beats: WorldEvent[]
    isActive: boolean
    row: number
    col: number
  }) {
    void threadId
    if (beats.length === 0) {
      return (
        <td
          key={colId}
          {...cellProps(row, col)}
          aria-label="Not on this thread"
          style={{ minWidth: colWidth, maxWidth: colWidth }}
          className={cn('border-b border-r border-[hsl(var(--border))] px-2 py-1.5 text-center', FOCUS_RING, isActive && 'bg-[hsl(var(--accent)/0.15)]')}
        >
          <Minus className="mx-auto h-3 w-3 text-[hsl(var(--border))]" />
        </td>
      )
    }
    return (
      <td
        key={colId}
        {...cellProps(row, col)}
        style={{ minWidth: colWidth, maxWidth: colWidth }}
        className={cn('border-b border-r border-[hsl(var(--border))] px-2 py-1.5', FOCUS_RING, isActive && 'bg-[hsl(var(--accent)/0.15)]')}
        title={beats.map((b) => b.title || 'untitled').join(', ')}
      >
        <div className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
          <p className="truncate text-[10px] text-[hsl(var(--foreground))]">
            {beats.length === 1 ? (beats[0].title || 'untitled') : `${beats.length} beats`}
          </p>
        </div>
      </td>
    )
  }

  function factionSnapCell({ factionId, colId, targetPos, isActive, row, col }: {
    factionId: string
    colId: string
    targetPos: number
    isActive: boolean
    row: number
    col: number
  }) {
    const members = getActiveMembersAtPos(factionId, targetPos)
    if (members.length === 0) {
      return (
        <td
          key={colId}
          {...cellProps(row, col)}
          aria-label="No members"
          style={{ minWidth: colWidth, maxWidth: colWidth }}
          className={cn('border-b border-r border-[hsl(var(--border))] px-2 py-1.5 text-center', FOCUS_RING, isActive && 'bg-[hsl(var(--accent)/0.15)]')}
        >
          <Minus className="mx-auto h-3 w-3 text-[hsl(var(--border))]" />
        </td>
      )
    }
    return (
      <td
        key={colId}
        {...cellProps(row, col)}
        style={{ minWidth: colWidth, maxWidth: colWidth }}
        className={cn('border-b border-r border-[hsl(var(--border))] px-2 py-1.5', FOCUS_RING, isActive && 'bg-[hsl(var(--accent)/0.15)]')}
      >
        <p className="truncate text-[10px] text-[hsl(var(--foreground))]">{members.join(', ')}</p>
        <p className="text-[9px] text-[hsl(var(--muted-foreground))]">{members.length} member{members.length !== 1 ? 's' : ''}</p>
      </td>
    )
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-2.5">
        {/* The page's heading, as every other screen has one (UX-3-20). */}
        <h1 className="text-sm font-semibold">Character Arc</h1>
        <TimeSwitch />
        <span className="text-xs text-[hsl(var(--muted-foreground))]">
          {viewType === 'factions'
            ? `${allFactions.length} faction${allFactions.length !== 1 ? 's' : ''} · `
            : viewType === 'threads'
            ? `${plotThreads.length} thread${plotThreads.length !== 1 ? 's' : ''} · `
            : viewType === 'fields'
            ? `${fieldGridRows.length} row${fieldGridRows.length !== 1 ? 's' : ''} · `
            : `${displayedChars.length}${q ? `/${characters.length}` : ''} chars · `}
          {viewMode === 'chapter' ? `${sortedChapters.length} ch` : `${sortedEvents.length} ev`}
        </span>

        {/* Row type toggle */}
        <div className="ml-1 flex rounded-md border border-[hsl(var(--border))] overflow-hidden text-xs">
          <button
            className={cn(
              'px-2.5 py-1 transition-colors',
              viewType === 'characters'
                ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
            )}
            onClick={() => setViewType('characters')}
          >
            Characters
          </button>
          {allFactions.length > 0 && (
            <button
              className={cn(
                'px-2.5 py-1 border-l border-[hsl(var(--border))] transition-colors',
                viewType === 'factions'
                  ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                  : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
              )}
              onClick={() => setViewType('factions')}
            >
              Factions
            </button>
          )}
          {plotThreads.length > 0 && (
            <button
              className={cn(
                'px-2.5 py-1 border-l border-[hsl(var(--border))] transition-colors',
                viewType === 'threads'
                  ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                  : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
              )}
              onClick={() => setViewType('threads')}
            >
              Threads
            </button>
          )}
          {fieldGridRows.length > 0 && (
            <button
              className={cn(
                'px-2.5 py-1 border-l border-[hsl(var(--border))] transition-colors',
                viewType === 'fields'
                  ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                  : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
              )}
              onClick={() => setViewType('fields')}
            >
              Fields
            </button>
          )}
        </div>

        {/* Column granularity toggle */}
        <div className="ml-1 flex rounded-md border border-[hsl(var(--border))] overflow-hidden text-xs">
          <button
            className={cn(
              'px-2.5 py-1 transition-colors',
              viewMode === 'chapter'
                ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
            )}
            onClick={() => setViewMode('chapter')}
          >
            Chapters
          </button>
          <button
            className={cn(
              'px-2.5 py-1 border-l border-[hsl(var(--border))] transition-colors',
              viewMode === 'event'
                ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
            )}
            onClick={() => setViewMode('event')}
          >
            Scenes
          </button>
        </div>

        {/* Timeline filter pills — only shown when world has multiple timelines */}
        {multiTimeline && (
          <div className="ml-1 flex items-center gap-1">
            <button
              className={cn(
                'rounded px-2 py-0.5 text-xs transition-colors border',
                selectedTimelineId === null
                  ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                  : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
              )}
              onClick={() => setSelectedTimelineId(null)}
            >
              All
            </button>
            {timelines.map((tl) => (
              <button
                key={tl.id}
                className={cn(
                  'rounded px-2 py-0.5 text-xs transition-colors border',
                  selectedTimelineId === tl.id
                    ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                    : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
                )}
                onClick={() => setSelectedTimelineId(tl.id)}
              >
                {tl.name}
              </button>
            ))}
          </div>
        )}

        {/* Character filter */}
        <div className="relative ml-1 flex items-center">
          <Search className="pointer-events-none absolute left-2 h-3 w-3 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            // What the rows are: it said "characters" over threads (UX-2-25).
            placeholder={viewType === 'threads' ? 'Filter threads…' : viewType === 'factions' ? 'Filter factions…' : viewType === 'fields' ? 'Filter fields…' : 'Filter characters…'}
            className="h-7 rounded-md border border-[hsl(var(--input))] bg-[hsl(var(--background))] pl-6 pr-2 text-xs text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--ring))]"
          />
        </div>

        {/*
          ARC-3: the rows were alphabetical and nothing else, so Barrow-wight
          and Bill the Pony sorted above Frodo and the top of a screen-tall grid
          was reliably its least interesting part. Most-seen first is the
          default; A–Z stays, because it is the right order for finding someone
          you already have in mind.
        */}
        {viewType === 'characters' && (
          <div className="ml-1 flex overflow-hidden rounded-md border border-[hsl(var(--border))] text-xs">
            {(['appearances', 'name'] as const).map((o) => (
              <button
                key={o}
                onClick={() => setRowOrder(o)}
                aria-pressed={rowOrder === o}
                title={o === 'appearances'
                  ? 'Order rows by how many scenes each character appears in'
                  : 'Order rows alphabetically'}
                className={cn(
                  'px-2.5 py-1 transition-colors',
                  o === 'name' && 'border-l border-[hsl(var(--border))]',
                  rowOrder === o
                    ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                    : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]',
                )}
              >
                {o === 'appearances' ? 'Most seen' : 'A–Z'}
              </button>
            ))}
          </div>
        )}

        {/*
          ARC-1: a dozen of forty-five rows were entirely blank, so the grid was
          mostly emptiness at exactly the scale it is meant for. The control
          names how many rows it would put away, which is also what says
          whether it is worth pressing.
        */}
        {viewType === 'characters' && (hideUnrecorded || unrecordedCount > 0) && (
          <button
            onClick={() => setHideUnrecorded((v) => !v)}
            aria-pressed={hideUnrecorded}
            className={cn(
              'ml-1 rounded-md border px-2.5 py-1 text-xs transition-colors',
              hideUnrecorded
                ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)] hover:text-[hsl(var(--foreground))]',
            )}
          >
            {hideUnrecorded
              ? `Showing recorded only (${roster.hidden} hidden)`
              : `Hide ${unrecordedCount} with no recorded state`}
          </button>
        )}

        {revealAllDialog}
        {/*
          Wraps, as the row it sits in does (UX-6-16): five buttons that could
          not break put the last, PNG, past a 320 or 360 screen inside a row
          that hides what overflows.
        */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {/*
            The filter box's, and only while it holds something (UX-3-17, D-11).
            It was shown whenever a moment was chosen and cleared the time
            cursor — every screen's moment — and never the box; the cursor is
            the top bar's to clear.
          */}
          {filterText && (
            <button
              className="whitespace-nowrap text-xs text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] underline"
              onClick={() => setFilterText('')}
            >
              Clear filter
            </button>
          )}
          {allFactions.length > 0 && viewType === 'characters' && (
            <button
              onClick={() => setShowFactionOverlay((v) => !v)}
              className={cn(
                'flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors',
                showFactionOverlay
                  ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                  : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
              )}
              title="Toggle faction overlay"
            >
              <Shield className="h-3 w-3" />
              Factions
            </button>
          )}
          <button
            onClick={() => setShowStatusOverlay((v) => !v)}
            className={cn(
              'flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors',
              showStatusOverlay
                ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
            )}
            title="Toggle scene status overlay"
          >
            <FileEdit className="h-3 w-3" />
            Status
          </button>
          <button
            onClick={() => setShowPovOverlay((v) => !v)}
            className={cn(
              'flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors',
              showPovOverlay
                ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
            )}
            title="Toggle POV overlay"
          >
            <Eye className="h-3 w-3" />
            POV
          </button>
          {characterGoals.length > 0 && viewType === 'characters' && (
            <button
              onClick={() => setShowGoalsOverlay((v) => !v)}
              className={cn(
                'flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors',
                showGoalsOverlay
                  ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                  : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
              )}
              title="Show each character's goals at the current cursor"
            >
              <Target className="h-3 w-3" />
              Goals
            </button>
          )}
          <button
            onClick={handleExport}
            className="flex items-center gap-1 rounded-md border border-[hsl(var(--border))] px-2 py-1 text-xs text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent)/0.4)] transition-colors"
            title="Export arc as PNG"
          >
            <Download className="h-3 w-3" />
            PNG
          </button>
        </div>
      </div>

      {/* Scrollable table — sticky name column; horizontal scroll when content overflows */}
      <div ref={attachTable} className="flex-1 overflow-auto relative">
        <table
          role="grid"
          aria-label="Character arc grid"
          aria-rowcount={gridSize.rows}
          aria-colcount={gridSize.cols}
          className="border-collapse text-xs"
          style={{ tableLayout: 'fixed' }}
        >
          <thead className="sticky top-0 z-10 bg-[hsl(var(--card))]">
            {/* Timeline header row — only rendered when multiple timelines exist */}
            {multiTimeline && (
              <tr>
                <th className="sticky left-0 z-20 min-w-[132px] max-w-[132px] sm:min-w-[180px] sm:max-w-[180px] border-b border-r border-[hsl(var(--border))] bg-[hsl(var(--card))]" />
                {timelineSpans.map((span) => (
                  <th
                    key={span.id}
                    colSpan={span.colSpan}
                    className="border-b border-r border-[hsl(var(--border))] bg-[hsl(var(--accent)/0.12)] px-2 py-1 text-center text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]"
                  >
                    {span.name}
                  </th>
                ))}
              </tr>
            )}
            <tr>
              <th
                {...cellProps(0, 0)}
                className="sticky left-0 z-20 min-w-[132px] max-w-[132px] sm:min-w-[180px] sm:max-w-[180px] border-b border-r border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-2 text-left font-semibold text-[hsl(var(--muted-foreground))] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--ring))]"
              >
                {viewType === 'factions' ? 'Faction' : viewType === 'threads' ? 'Thread' : viewType === 'fields' ? 'Field' : 'Character'}
              </th>

              {viewMode === 'chapter' && sortedChapters.map((ch, colIdx) => {
                const isActive = ch.id === activeChapterId
                const statusColor = getChapterStatusColor(ch.id)
                const povColor = chapterDomPovMap.get(ch.id) ?? null
                /*
                  Undefined while reading. A column header's only effect is
                  moving the time cursor, and for a reader that is their place
                  in the book, not a viewfinder — so the header is a label. Left
                  activatable-but-ignored it would be the inert control HB-2d
                  was filed for; `cellProps` already accepts no activator.
                */
                const activate = gate.active ? undefined : () => {
                  // Through the guard like every other clear, though a reader
                  // cannot reach this one: while writing it clears silently, so
                  // the behaviour is unchanged, and the rule in
                  // `readingGateGuards.test.ts` stays a rule without exceptions.
                  if (isActive) { requestClear(); return }
                  const firstEv = firstEventByChapter.get(ch.id)
                  if (firstEv) setActiveEventId(firstEv)
                }
                return (
                  <th
                    key={ch.id}
                    {...cellProps(0, colIdx + 1, activate)}
                    role="columnheader"
                    aria-label={`Chapter ${ch.number}, ${ch.title}`}
                    style={{
                      minWidth: colWidth, maxWidth: colWidth,
                      ...(statusColor ? { borderBottom: `3px solid ${statusColor}` } : {}),
                      ...(povColor ? { borderTop: `3px solid ${povColor}` } : {}),
                    }}
                    className={cn(
                      'border-r border-[hsl(var(--border))] px-2 py-2 text-center font-medium transition-colors',
                      !gate.active && 'cursor-pointer',
                      'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--ring))]',
                      !statusColor && 'border-b',
                      isActive
                        ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                        : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
                    )}
                    onClick={activate}
                    title={`Ch. ${ch.number} — ${ch.title}`}
                  >
                    <div className="truncate font-semibold">Ch. {ch.number}</div>
                    {/* Its own ink, not faded: 3.3:1 on Paper at 0.75 (UX-6-17). */}
                    <div className="truncate text-[10px]">{ch.title}</div>
                  </th>
                )
              })}

              {viewMode === 'event' && sortedEvents.map((ev, colIdx) => {
                const ch = chapterById.get(ev.chapterId)
                const isActive = ev.id === activeEventId
                const statusColor = getEventStatusColor(ev.id)
                const povColor = eventPovColorMap.get(ev.id) ?? null
                return (
                  <th
                    key={ev.id}
                    {...cellProps(0, colIdx + 1, gate.active ? undefined : () => setActiveEventId(isActive ? null : ev.id))}
                    role="columnheader"
                    aria-label={`Chapter ${ch?.number ?? '?'}, ${ev.title || 'untitled scene'}`}
                    style={{
                      minWidth: colWidth, maxWidth: colWidth,
                      ...(statusColor ? { borderBottom: `3px solid ${statusColor}` } : {}),
                      ...(povColor ? { borderTop: `3px solid ${povColor}` } : {}),
                    }}
                    className={cn(
                      'border-r border-[hsl(var(--border))] px-2 py-2 text-center font-medium transition-colors',
                      !gate.active && 'cursor-pointer',
                      'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--ring))]',
                      !statusColor && 'border-b',
                      isActive
                        ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                        : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
                    )}
                    onClick={gate.active ? undefined : () => setActiveEventId(isActive ? null : ev.id)}
                    title={`Ch. ${ch?.number ?? '?'} — ${ev.title} [${eventStatusConfig(ev.status).label}]`}
                  >
                    <div className="truncate text-[10px]">Ch. {ch?.number ?? '?'}</div>
                    <div className="truncate font-semibold">{ev.title || <span className="italic">untitled</span>}</div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {viewType === 'characters' && displayedChars.map((char, rowIdx) => {
              const color     = charColor(char)
              const sparkline = sparklineData.get(char.id) ?? []
              const charGoals = activeGoalsAt(characterGoals, char.id, activeEventId, goalPositions)
              const goalSummary = summariseGoals(charGoals)

              return (
                <tr
                  key={char.id}
                  role="row"
                  className={cn(
                    rowIdx % 2 === 0 ? 'bg-[hsl(var(--background))]' : 'bg-[hsl(var(--card))]'
                  )}
                >
                  {/* Name cell — left colour border + sparkline */}
                  <td
                    {...cellProps(rowIdx + 1, 0)}
                    className={cn("sticky left-0 z-10 min-w-[132px] max-w-[132px] sm:min-w-[180px] sm:max-w-[180px] border-b border-r border-[hsl(var(--border))] bg-inherit px-3 py-2", FOCUS_RING)}
                    style={{ borderLeft: `3px solid ${color}` }}
                  >
                    <span className="block truncate font-medium" title={goalSummary || undefined}>{char.name}</span>
                    {showGoalsOverlay && charGoals.length > 0 && (
                      <div className="mt-0.5 flex flex-col gap-px">
                        {charGoals.map((g) => (
                          <div key={g.id} className="flex items-start gap-1 text-[9px] leading-tight">
                            <span className="shrink-0 font-semibold uppercase" style={{ color: goalTypeConfig(g.type).color }}>
                              {goalTypeConfig(g.type).label}
                            </span>
                            <span className="truncate text-[hsl(var(--muted-foreground))]">{g.text}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="mt-1 text-[hsl(var(--muted-foreground))]">
                      <InventorySparkline counts={sparkline} />
                    </div>
                  </td>

                  {viewMode === 'chapter' && sortedChapters.map((ch, colIdx) => {
                    const lastEvId = lastEventByChapter.get(ch.id)
                    const targetPos = lastEvId !== undefined ? (eventPosition.get(lastEvId) ?? -1) : -1
                    const snap = lastEvId !== undefined ? getBestSnap(char.id, lastEvId) : undefined
                    const faction = targetPos >= 0 ? getFactionAt(char.id, targetPos) : null
                    const isInh = !!snap && chapterByEvent.get(snap.eventId) !== ch.id
                    return snapCell({ colId: ch.id, charId: char.id, snap, isActive: ch.id === activeChapterId, faction, isInherited: isInh, row: rowIdx + 1, col: colIdx + 1 })
                  })}

                  {viewMode === 'event' && sortedEvents.map((ev, colIdx) => {
                    const targetPos = eventPosition.get(ev.id) ?? -1
                    const snap = getBestSnap(char.id, ev.id)
                    const faction = targetPos >= 0 ? getFactionAt(char.id, targetPos) : null
                    const isInh = !!snap && snap.eventId !== ev.id
                    return snapCell({ colId: ev.id, charId: char.id, snap, isActive: ev.id === activeEventId, faction, isInherited: isInh, row: rowIdx + 1, col: colIdx + 1 })
                  })}
                </tr>
              )
            })}
            {viewType === 'characters' && displayedChars.length === 0 && (
              <tr>
                <td colSpan={99} className="py-8 text-center text-xs text-[hsl(var(--muted-foreground))] italic">
                  No characters match "{filterText}"
                </td>
              </tr>
            )}

            {viewType === 'factions' && allFactions.map((faction, rowIdx) => (
              <tr key={faction.id} role="row" className={cn(rowIdx % 2 === 0 ? 'bg-[hsl(var(--background))]' : 'bg-[hsl(var(--card))]')}>
                <td
                  {...cellProps(rowIdx + 1, 0)}
                  className={cn("sticky left-0 z-10 min-w-[132px] max-w-[132px] sm:min-w-[180px] sm:max-w-[180px] border-b border-r border-[hsl(var(--border))] bg-inherit px-3 py-2", FOCUS_RING)}
                  style={{ borderLeft: `3px solid ${faction.color}` }}
                >
                  <div className="flex items-center gap-2">
                    <Shield className="h-3 w-3 shrink-0 text-[hsl(var(--muted-foreground))]" />
                    <span className="truncate text-xs font-medium">{faction.name}</span>
                  </div>
                </td>

                {viewMode === 'chapter' && sortedChapters.map((ch, colIdx) => {
                  const pos = lastEventPosByChapter.get(ch.id) ?? -1
                  return factionSnapCell({ factionId: faction.id, colId: ch.id, targetPos: pos, isActive: ch.id === activeChapterId, row: rowIdx + 1, col: colIdx + 1 })
                })}

                {viewMode === 'event' && sortedEvents.map((ev, colIdx) => {
                  const pos = eventPosition.get(ev.id) ?? -1
                  return factionSnapCell({ factionId: faction.id, colId: ev.id, targetPos: pos, isActive: ev.id === activeEventId, row: rowIdx + 1, col: colIdx + 1 })
                })}
              </tr>
            ))}

            {viewType === 'threads' && plotThreads.map((thread, rowIdx) => (
              <tr key={thread.id} role="row" className={cn(rowIdx % 2 === 0 ? 'bg-[hsl(var(--background))]' : 'bg-[hsl(var(--card))]')}>
                <td
                  {...cellProps(rowIdx + 1, 0)}
                  className={cn("sticky left-0 z-10 min-w-[132px] max-w-[132px] sm:min-w-[180px] sm:max-w-[180px] border-b border-r border-[hsl(var(--border))] bg-inherit px-3 py-2", FOCUS_RING)}
                  style={{ borderLeft: `3px solid ${thread.color}` }}
                >
                  <div className="flex items-center gap-2">
                    <Spline className="h-3 w-3 shrink-0 text-[hsl(var(--muted-foreground))]" />
                    <span className="truncate text-xs font-medium">{thread.name}</span>
                  </div>
                </td>

                {viewMode === 'chapter' && sortedChapters.map((ch, colIdx) => threadCell({
                  threadId: thread.id,
                  color: thread.color,
                  colId: ch.id,
                  beats: threadBeatsInChapter(thread.id, ch.id),
                  isActive: ch.id === activeChapterId,
                  row: rowIdx + 1,
                  col: colIdx + 1,
                }))}

                {viewMode === 'event' && sortedEvents.map((ev, colIdx) => threadCell({
                  threadId: thread.id,
                  color: thread.color,
                  colId: ev.id,
                  beats: eventCarriesThread(thread.id, ev) ? [ev] : [],
                  isActive: ev.id === activeEventId,
                  row: rowIdx + 1,
                  col: colIdx + 1,
                }))}
              </tr>
            ))}

            {viewType === 'fields' && fieldGridRows.map(({ def, char }, rowIdx) => {
              const cols = viewMode === 'chapter'
                ? sortedChapters.map((ch) => ({ id: ch.id, scene: lastEventByChapter.get(ch.id), active: ch.id === activeChapterId, saidHere: (eventId: string) => chapterByEvent.get(eventId) === ch.id }))
                : sortedEvents.map((ev) => ({ id: ev.id, scene: ev.id, active: ev.id === activeEventId, saidHere: (eventId: string) => eventId === ev.id }))
              return (
                <tr key={`${def.id}|${char.id}`} role="row" className={cn(rowIdx % 2 === 0 ? 'bg-[hsl(var(--background))]' : 'bg-[hsl(var(--card))]')}>
                  <td
                    {...cellProps(rowIdx + 1, 0)}
                    className={cn("sticky left-0 z-10 min-w-[132px] max-w-[132px] sm:min-w-[180px] sm:max-w-[180px] border-b border-r border-[hsl(var(--border))] bg-inherit px-3 py-2", FOCUS_RING)}
                    style={{ borderLeft: `3px solid ${charColor(char)}` }}
                  >
                    <span className="block truncate font-medium">{char.name}</span>
                    <span className="block truncate text-[10px] text-[hsl(var(--muted-foreground))]">{def.name}</span>
                  </td>
                  {cols.map((col, colIdx) => {
                    const row = fieldsAtCol(col.scene)?.get(`${def.id}|${char.id}`)
                    const text = row ? showValue(def, row.value, { nameOf: nameOfLink }) : null
                    const said = !!row && col.saidHere(row.eventId)
                    return (
                      <td
                        key={col.id}
                        {...cellProps(rowIdx + 1, colIdx + 1)}
                        data-field-cell={`${def.name}|${char.name}|${colIdx}`}
                        className={cn(
                          'border-b border-r border-[hsl(var(--border))] px-2 py-1.5 align-top text-[11px]',
                          col.active && 'bg-[hsl(var(--accent)/0.35)]',
                          said ? 'font-semibold text-[hsl(var(--foreground))]' : 'text-[hsl(var(--muted-foreground))]',
                          FOCUS_RING,
                        )}
                        title={row ? (said ? `${def.name}, said here` : `${def.name}, carried`) : undefined}
                      >
                        {text ?? (row ? '—' : '')}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 border-t border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-1.5 text-[10px] text-[hsl(var(--muted-foreground))]">
        <div className="flex items-center gap-1"><Heart className="h-2.5 w-2.5 text-green-400" /> Alive</div>
        <div className="flex items-center gap-1"><Skull className="h-2.5 w-2.5 text-red-400" /> Dead</div>
        <div className="flex items-center gap-1" title="No state recorded — character not yet introduced or state not set for this chapter/scene">
          <Minus className="h-2.5 w-2.5 text-[hsl(var(--border))]" /> No state recorded
        </div>
        {showFactionOverlay && allFactions.map((f) => (
          <div key={f.id} className="flex items-center gap-1">
            <span className="inline-block h-2 w-4 rounded-sm" style={{ background: f.color }} />
            {f.name}
          </div>
        ))}
        {showStatusOverlay && EVENT_STATUSES.map((s) => (
          <div key={s} className="flex items-center gap-1">
            <span className="inline-block h-2 w-4 rounded-sm" style={{ background: eventStatusConfig(s).color }} />
            {eventStatusConfig(s).label}
          </div>
        ))}
        {showPovOverlay && characters.filter((c) => povCharSet.has(c.id)).map((c) => (
          <div key={c.id} className="flex items-center gap-1">
            <Eye className="h-2.5 w-2.5" style={{ color: charColor(c) }} />
            {c.name}
          </div>
        ))}
        {/*
          Says only what the grid actually does *here*. While reading, a column
          header is a label and a cell goes nowhere — promising either would be
          the inert control HB-2d was filed for, described in words.
        */}
        <div className="ml-auto">
          {gate.active
            ? 'Click a notes cell to expand'
            : 'Click a column to set cursor · Click a notes cell to expand · Click any other cell to record state there'}
        </div>
      </div>
    </div>
  )
}
