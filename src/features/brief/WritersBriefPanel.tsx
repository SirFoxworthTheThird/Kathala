import { X, BookOpen, Users, Network, Package, Scroll, MapPin, Heart, Skull, ChevronRight, ChevronLeft, BookMarked, Shield, Eye, EyeOff, KeyRound, Drama, ListChecks } from 'lucide-react'
import { knowledgeInRoom, roomAt } from '@/lib/knowledgeInRoom'
import { useNavigate, useParams } from 'react-router-dom'
import { useEffect, useMemo, useRef } from 'react'
import { useAppStore } from '@/store'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/EmptyState'
import { MODAL_BACKDROP } from '@/components/ui/dialog'
import { buildCombinedSequence, groupChapterRuns } from '@/lib/combinedTimeline'
import type { Chapter, Timeline, WorldEvent } from '@/types'
import { useOverlayFocus } from '@/lib/useOverlayFocus'
import { useChapter, useEvent, useEvents, useWorldEvents, useWorldChapters, useTimelines } from '@/db/hooks/useTimeline'
import { eventsInReadingOrder } from '@/lib/readingOrder'
import { neighbouringMoments } from '@/lib/momentStep'
import { computeInWorldDays } from '@/lib/inWorldTime'
import { formatInWorldDate, ageInYears } from '@/lib/calendar'
import { useWorld } from '@/db/hooks/useWorlds'
import { useBestSnapshots } from '@/db/hooks/useSnapshots'
import { useCharacters } from '@/db/hooks/useCharacters'
import { useRelationships } from '@/db/hooks/useRelationships'
import { useBestRelationshipSnapshots } from '@/db/hooks/useRelationshipSnapshots'
import { useItems } from '@/db/hooks/useItems'
import { useAllLocationMarkers } from '@/db/hooks/useLocationMarkers'
import { useLorePages } from '@/db/hooks/useLore'
import { useFactions, useFactionMemberships } from '@/db/hooks/useFactions'
import { useKnowledgeFacts, useKnowledgeReveals } from '@/db/hooks/useKnowledge'
import { computeSceneKnowledgeGaps } from '@/lib/knowledgeGaps'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/database'
import { livingCast, sceneFactions } from '@/lib/sceneFactions'
import { cn } from '@/lib/utils'
import { charColor } from '@/lib/characterColor'
import { useCharacterGoals } from '@/db/hooks/useCharacterGoals'
import { eventPositions, activeGoalsAt, goalTypeConfig } from '@/lib/characterGoals'
import { InheritedBadge } from '@/components/InheritedBadge'
import { useCustomFieldDefs, useFieldsAt } from '@/db/hooks/useCustomFields'
import { showValue } from '@/lib/customFields'

function Section({ title, icon: Icon, count, children }: {
  title: string
  icon: React.ElementType
  count?: number
  children: React.ReactNode
}) {
  return (
    <div className="mb-4">
      <div className="flex items-center gap-2 mb-2">
        <Icon className="h-3.5 w-3.5 text-[hsl(var(--muted-foreground))]" />
        <span className="text-xs font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">{title}</span>
        {count !== undefined && (
          <span className="ml-auto text-xs text-[hsl(var(--muted-foreground))]">{count}</span>
        )}
      </div>
      {children}
    </div>
  )
}

/**
 * What the brief offers when no scene is selected (**WB-1**).
 *
 * It used to spend a full-height panel on one sentence — *"Select an event from
 * the timeline bar to see the brief"* — which named a control without being one.
 * Picking a scene is something that can be done from here: the cursor is a
 * single store value, and the same list the timeline bar draws fits in the
 * space the sentence was wasting. So the panel offers the act (**X-4** rule 1),
 * and falls back to routing at the Timeline (rule 2) only when there is no
 * scene to pick.
 *
 * Reading order — timeline, then chapter number, then position — is the bottom
 * bar's own, so a scene sits where the writer last saw it.
 */
function ScenePicker({ events, chapters, timelines, onPick, onOpenTimeline }: {
  events: WorldEvent[]
  chapters: Chapter[]
  timelines: Timeline[]
  onPick: (eventId: string) => void
  onOpenTimeline: () => void
}) {
  const runs = useMemo(
    () => groupChapterRuns(buildCombinedSequence(events, chapters, timelines, 'chapter')),
    [events, chapters, timelines],
  )

  if (runs.length === 0) {
    return (
      <EmptyState
        icon={Scroll}
        title="No scenes yet"
        description="The brief gathers everything true at one moment — who is in the room, what they carry, what they know. It needs a scene to stand in."
        action={<Button size="sm" onClick={onOpenTimeline}>Open Manuscript</Button>}
      />
    )
  }

  return (
    <div className="py-1">
      <p className="mb-3 text-xs text-[hsl(var(--muted-foreground))]">
        Pick the scene to brief. The timeline bar moves the same cursor.
      </p>
      <div className="space-y-3">
        {runs.map((run) => (
          <div key={run.key}>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
              {run.chapter ? `Chapter ${run.chapter.number}${run.chapter.title ? ` · ${run.chapter.title}` : ''}` : 'Unfiled'}
            </p>
            <ul className="space-y-1">
              {run.events.map((ev) => (
                <li key={ev.id}>
                  <button
                    onClick={() => onPick(ev.id)}
                    className="flex w-full items-start gap-2 rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1.5 text-left text-xs text-[hsl(var(--foreground))] transition-colors hover:border-[hsl(var(--ring)/0.4)]"
                  >
                    <ChevronRight className="mt-0.5 h-3 w-3 shrink-0 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
                    <span className="min-w-0 flex-1">{ev.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

export function WritersBriefPanel() {
  const { worldId } = useParams<{ worldId: string }>()
  const navigate = useNavigate()
  const { briefOpen, setBriefOpen, activeEventId, setActiveEventId } = useAppStore()
  const panelRef = useRef<HTMLDivElement>(null)

  // Modal in fact as well as in name (UX-6-12): it said aria-modal while focus stayed on the button behind it.
  useOverlayFocus(panelRef, briefOpen)

  useEffect(() => {
    if (!briefOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setBriefOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [briefOpen, setBriefOpen])

  const world      = useWorld(worldId ?? null)
  const calendar   = world?.calendar ?? null
  const activeEvent = useEvent(activeEventId)
  const chapter    = useChapter(activeEvent?.chapterId ?? null)
  const worldEvents = useWorldEvents(worldId ?? null)
  const worldChapters = useWorldChapters(worldId ?? null)
  const worldTimelines = useTimelines(worldId ?? null)
  const characterGoals = useCharacterGoals(worldId ?? null)
  const goalPositions = eventPositions(worldEvents, worldChapters)
  const activeDay = activeEventId ? computeInWorldDays(worldEvents, worldChapters, worldTimelines, { pinsSetClock: world?.pinsSetClock }).get(activeEventId) : undefined
  /*
    WRUN-12: the brief is a reference panel *about a moment*, and had no way to
    change that moment — its scene rows were inert and its whole-world picker
    showed only while there was no cursor. Crossing a chapter boundary meant
    closing the panel, stepping, and opening it again.
  */
  const orderedWorldEvents = useMemo(
    () => eventsInReadingOrder(worldEvents, worldChapters),
    [worldEvents, worldChapters],
  )
  const { prev: prevMoment, next: nextMoment } = neighbouringMoments(orderedWorldEvents, activeEventId)

  const events     = useEvents(activeEvent?.chapterId ?? null)
  const snapshots  = useBestSnapshots(worldId ?? null, activeEventId)
  const characters = useCharacters(worldId ?? null)
  const rels       = useRelationships(worldId ?? null)
  const relSnaps   = useBestRelationshipSnapshots(worldId ?? null, activeEventId)
  const items      = useItems(worldId ?? null)
  const markers    = useAllLocationMarkers(worldId ?? null)
  const allLorePages = useLorePages(worldId ?? null)
  const allFactions = useFactions(worldId ?? null)
  const allMemberships = useFactionMemberships(worldId ?? null)
  const knowledgeFacts = useKnowledgeFacts(worldId ?? null)
  const knowledgeReveals = useKnowledgeReveals(worldId ?? null)
  const itemPlacements = useLiveQuery(
    () => activeEventId ? db.itemPlacements.where('eventId').equals(activeEventId).toArray() : [],
    [activeEventId],
    []
  )

  // Custom fields over time (issue #699): what holds at this scene for who and what is in it.
  const fieldDefs = useCustomFieldDefs(worldId ?? null)
  const fieldsNow = useFieldsAt(worldId ?? null, activeEventId)

  if (!briefOpen) return null

  const charById  = new Map(characters.map((c) => [c.id, c]))
  const itemById  = new Map(items.map((i) => [i.id, i]))
  const markerById = new Map(markers.map((m) => [m.id, m]))
  const factionById = new Map(allFactions.map((f) => [f.id, f]))
  // Map characterId → their factions (all memberships, no time-gating in brief)
  const charFactions = new Map<string, typeof allFactions>()
  for (const m of allMemberships) {
    const f = factionById.get(m.factionId)
    if (!f) continue
    const list = charFactions.get(m.characterId) ?? []
    if (!list.find((x) => x.id === f.id)) list.push(f)
    charFactions.set(m.characterId, list)
  }

  /*
    Custom fields over time at this scene (issue #699, part 3): for the people
    and items in it and the place it is set, what holds here, and anything
    the scene itself says of anyone, which is marked as changing here.
  */
  const inScene = new Set([...(activeEvent?.involvedCharacterIds ?? []), ...(activeEvent?.involvedItemIds ?? []), ...(activeEvent?.locationMarkerId ? [activeEvent.locationMarkerId] : [])])
  const fieldOf = new Map(fieldDefs.filter((d) => d.overTime).map((d) => [d.id, d]))
  const nameOfEntity = (id: string) => charById.get(id)?.name ?? itemById.get(id)?.name ?? markerById.get(id)?.name
  const linkName = (kind: string, id: string) => (kind === 'faction' ? factionById.get(id)?.name : nameOfEntity(id))
  const fieldLines = [...fieldsNow.values()]
    .filter((v) => fieldOf.has(v.defId) && (inScene.has(v.entityId) || v.eventId === activeEventId))
    .map((v) => ({ v, def: fieldOf.get(v.defId)!, who: nameOfEntity(v.entityId), text: showValue(fieldOf.get(v.defId)!, v.value, { nameOf: linkName, calendar: world?.calendar }) }))
    .filter((l): l is typeof l & { who: string; text: string } => !!l.who && !!l.text)
    .sort((a, b) => a.who.localeCompare(b.who) || a.def.order - b.def.order)

  // Characters present this chapter (have a snapshot)
  const presentChars = snapshots
    .map((s) => ({ snap: s, char: charById.get(s.characterId) }))
    .filter((x): x is { snap: typeof snapshots[0]; char: NonNullable<ReturnType<typeof charById.get>> } => !!x.char)
    .sort((a, b) => a.char.name.localeCompare(b.char.name))

  // Relationships with a snapshot this chapter
  const relSnapsWithNames = relSnaps
    .map((rs) => {
      const rel = rels.find((r) => r.id === rs.relationshipId)
      if (!rel) return null
      const charA = charById.get(rel.characterAId)
      const charB = charById.get(rel.characterBId)
      if (!charA || !charB) return null
      return { rs, rel, charA, charB }
    })
    .filter(Boolean) as NonNullable<{ rs: typeof relSnaps[0]; rel: typeof rels[0]; charA: NonNullable<ReturnType<typeof charById.get>>; charB: NonNullable<ReturnType<typeof charById.get>> }>[]

  // Items in play this chapter
  const placedItems = itemPlacements
    .map((p) => ({ placement: p, item: itemById.get(p.itemId), location: markerById.get(p.locationMarkerId) }))
    .filter((x) => !!x.item)

  // Lore: pages linked to present characters OR revealed at this event
  const presentCharIds = new Set(snapshots.map((s) => s.characterId))
  const relevantLore = allLorePages.filter((p) => {
    const linkedToPresent = (p.linkedEntityIds ?? []).some((id) => presentCharIds.has(id))
    const revealedNow = p.visibleFromEventId === activeEventId
    return linkedToPresent || revealedNow
  })

  const sentimentColor: Record<string, string> = {
    positive: 'text-green-400',
    neutral:  'text-[hsl(var(--muted-foreground))]',
    negative: 'text-red-400',
    complex:  'text-yellow-400',
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className={cn('fixed inset-0 z-[3000]', MODAL_BACKDROP)}
        onClick={() => setBriefOpen(false)}
      />

      {/* Panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Writer's Brief"
        className="fixed right-0 top-0 z-[3001] flex h-[100dvh] w-80 max-w-[92vw] flex-col border-l border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center gap-2 border-b border-[hsl(var(--border))] px-4 py-3">
          <BookOpen className="h-4 w-4 text-[hsl(var(--accent-foreground))]" />
          <span className="text-sm font-semibold">Writer's Brief</span>
          {/*
            The panel walks the book on its own, so reading a run of scenes is
            one open and a step each, rather than close/step/reopen at every
            chapter boundary. Named "moment" to match the top bar's controls,
            which do the same thing to the same cursor.
          */}
          <div className="ml-auto flex items-center gap-0.5">
            <button
              aria-label="Previous moment"
              title="Previous moment"
              disabled={!prevMoment}
              onClick={() => prevMoment && setActiveEventId(prevMoment.id)}
              className="pw-tap flex h-7 w-7 items-center justify-center rounded text-[hsl(var(--muted-foreground))] transition-colors enabled:hover:text-[hsl(var(--foreground))] disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              aria-label="Next moment"
              title="Next moment"
              disabled={!nextMoment}
              onClick={() => nextMoment && setActiveEventId(nextMoment.id)}
              className="pw-tap flex h-7 w-7 items-center justify-center rounded text-[hsl(var(--muted-foreground))] transition-colors enabled:hover:text-[hsl(var(--foreground))] disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              aria-label="Close Writer's Brief"
              className="pw-tap flex h-7 w-7 items-center justify-center rounded text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
              onClick={() => setBriefOpen(false)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto px-4 py-3">
          {!activeEventId ? (
            <ScenePicker
              events={worldEvents}
              chapters={worldChapters}
              timelines={worldTimelines}
              onPick={setActiveEventId}
              onOpenTimeline={() => { navigate(`/worlds/${worldId}/manuscript`); setBriefOpen(false) }}
            />
          ) : !chapter ? (
            <p className="py-8 text-center text-sm text-[hsl(var(--muted-foreground))]">Loading…</p>
          ) : (
            <>
              {/* Chapter + active event header */}
              <div className="mb-4 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-2.5">
                <p className="text-xs font-semibold text-[hsl(var(--muted-foreground))]">Chapter {chapter.number}</p>
                <p className="text-sm font-bold text-[hsl(var(--foreground))]">{chapter.title}</p>
                {chapter.synopsis && (
                  <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">{chapter.synopsis}</p>
                )}
                {activeEvent?.title && (
                  <div className="mt-2 border-t border-[hsl(var(--border))] pt-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">Active scene</p>
                    <p className="text-xs font-medium text-[hsl(var(--foreground))]">{activeEvent.title}</p>
                    {activeDay !== undefined && !activeEvent.isFlashback && (calendar || activeDay > 0) && (
                      <p className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">
                        {calendar ? formatInWorldDate(calendar, activeDay) : `In-world day ${activeDay}`}
                      </p>
                    )}
                    {/*
                      W19-4: the brief listed where every character was and
                      never said where the *scene* was. Every one of the 149
                      events in one shipped book carries a `locationMarkerId`,
                      and the only place it surfaced was as somebody's snapshot
                      location — so a setting the writer had recorded could not
                      be read back on the screen whose whole job is the moment.
                    */}
                    {activeEvent.locationMarkerId && markerById.get(activeEvent.locationMarkerId) && (
                      <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                        <MapPin className="h-2.5 w-2.5 shrink-0 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
                        <span className="text-[hsl(var(--muted-foreground))]">Setting:</span>
                        <span className="font-medium text-[hsl(var(--foreground))]">
                          {markerById.get(activeEvent.locationMarkerId)!.name}
                        </span>
                      </div>
                    )}
                    {activeEvent.description && (
                      <p className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))] leading-relaxed">{activeEvent.description}</p>
                    )}
                    {activeEvent.povCharacterId && (() => {
                      const povChar = characters.find((c) => c.id === activeEvent.povCharacterId)
                      if (!povChar) return null
                      return (
                        <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                          <Eye className="h-2.5 w-2.5 shrink-0 text-[hsl(var(--muted-foreground))]" />
                          <span className="text-[hsl(var(--muted-foreground))]">POV:</span>
                          <span className="inline-block h-2 w-2 rounded-full shrink-0" style={{ background: charColor(povChar) }} />
                          <span className="font-medium text-[hsl(var(--foreground))]">{povChar.name}</span>
                        </div>
                      )
                    })()}
                  </div>
                )}
              </div>

              {/* Events */}
              <Section title="Scenes" icon={Scroll} count={events.length}>
                {events.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">No scenes in this chapter yet.</p>
                ) : (
                  <ul className="space-y-1">
                    {[...events].sort((a, b) => a.sortOrder - b.sortOrder).map((ev) => {
                      const isActive = ev.id === activeEventId
                      return (
                        <li key={ev.id}>
                          {/*
                            WRUN-12: these were inert `<li>`s that looked like
                            controls — listed, chevroned, and highlighting the
                            active one — while doing nothing at all. They move
                            the cursor now, which is what the chevron was
                            promising and what the panel exists to follow.
                          */}
                          <button
                            type="button"
                            aria-current={isActive ? 'true' : undefined}
                            onClick={() => setActiveEventId(ev.id)}
                            className={cn(
                              'flex w-full items-start gap-2 rounded px-1.5 py-1 text-left text-xs transition-colors',
                              isActive
                                ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))] font-medium'
                                : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))]'
                            )}
                          >
                            <ChevronRight className={cn('mt-0.5 h-3 w-3 shrink-0', isActive ? 'text-[hsl(var(--foreground))]' : 'text-[hsl(var(--muted-foreground))]')} />
                            <span>{ev.title || 'Untitled scene'}</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Section>

              {/* Characters present */}
              <Section title="Characters" icon={Users} count={presentChars.length}>
                {presentChars.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {characters.length === 0
                      ? 'No characters created yet.'
                      : 'No character states recorded for this scene.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {presentChars.map(({ snap, char }) => {
                      const location = snap.currentLocationMarkerId ? markerById.get(snap.currentLocationMarkerId) : null
                      const inventoryItems = snap.inventoryItemIds
                        .map((id) => itemById.get(id))
                        .filter(Boolean)
                      return (
                        <div key={char.id} className="rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-2 text-xs">
                          <div className="flex items-center gap-1.5 font-medium">
                            {snap.isAlive
                              ? <Heart className="h-3 w-3 text-green-400" />
                              : <Skull className="h-3 w-3 text-red-400" />
                            }
                            <span className={cn(!snap.isAlive && 'line-through text-[hsl(var(--muted-foreground))]')}>{char.name}</span>
                            {(() => {
                              if (!calendar || !char.birthDate || activeDay === undefined) return null
                              const age = ageInYears(calendar, char.birthDate, activeDay)
                              if (age === null) return null
                              return <span className="text-[10px] font-normal text-[hsl(var(--muted-foreground))]">· age {age}</span>
                            })()}
                            {snap.eventId !== activeEventId && <InheritedBadge className="ml-auto" />}
                          </div>
                          {location && (
                            <div className="mt-1 flex items-center gap-1 text-[hsl(var(--muted-foreground))]">
                              <MapPin className="h-2.5 w-2.5" />
                              <span>{location.name}</span>
                            </div>
                          )}
                          {snap.statusNotes && (
                            <p className="mt-1 text-[hsl(var(--muted-foreground))] italic leading-relaxed">{snap.statusNotes}</p>
                          )}
                          {inventoryItems.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {inventoryItems.map((item) => (
                                <span key={item!.id} className="rounded bg-[hsl(var(--accent)/0.4)] px-1.5 py-0.5 text-[10px]">{item!.name}</span>
                              ))}
                            </div>
                          )}
                          {(() => {
                            const goals = activeGoalsAt(characterGoals, char.id, activeEventId, goalPositions)
                            if (goals.length === 0) return null
                            return (
                              <div className="mt-1 flex flex-col gap-0.5">
                                {goals.map((g) => {
                                  const cfg = goalTypeConfig(g.type)
                                  return (
                                    <div key={g.id} className="flex items-start gap-1.5 text-[10px] leading-relaxed">
                                      <span className="shrink-0 font-semibold uppercase tracking-wide" style={{ color: cfg.color }}>
                                        {cfg.label}
                                      </span>
                                      <span className="text-[hsl(var(--muted-foreground))]">{g.text}</span>
                                    </div>
                                  )
                                })}
                              </div>
                            )
                          })()}
                          {(() => {
                            const facs = charFactions.get(char.id) ?? []
                            if (facs.length === 0) return null
                            return (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {/* The faction's colour is the dot and the wash; the name is in the ink.
                                    In the faction's own colour it was 2.1:1 on Paper (UX-6-3), as W19-10 found for a timeline's. */}
                                {facs.map((f) => (
                                  <span key={f.id} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px]" style={{ background: f.color + '30', color: 'hsl(var(--foreground))' }}>
                                    <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: f.color }} />
                                    {f.name}
                                  </span>
                                ))}
                              </div>
                            )
                          })()}
                        </div>
                      )
                    })}
                  </div>
                )}
              </Section>

              {/* Factions in scene */}
              {(() => {
                const cast = livingCast(activeEvent, new Set(presentChars.filter((x) => !x.snap.isAlive).map((x) => x.char.id)))
                const sides = sceneFactions(cast, allFactions, allMemberships)
                if (sides.length === 0) return null
                const membersOf = (memberIds: string[]) => memberIds.map((id) => charById.get(id)?.name).filter(Boolean)

                /*
                  WB-3: this section groups the cast into sides, and when there
                  is only one side and everybody in the scene is on it, there is
                  no grouping left to do. Measured on the shipped Philosopher's
                  Stone at Ch.1 — three characters, each already badged *The
                  Dursley Household* in the list above, and then the section
                  named the household a fourth time and listed the same three.

                  It earns its place the moment a second faction appears, or the
                  moment one faction covers only some of the people present —
                  which is exactly when knowing who is in it tells you something
                  the badges alone do not.
                */
                const coversEveryone = sides.length === 1 && sides[0].memberIds.length === cast.size
                if (coversEveryone) return null

                return (
                  <Section title="Factions in scene" icon={Shield} count={sides.length}>
                    <div className="space-y-1.5">
                      {sides.map(({ faction: f, memberIds }) => {
                        const members = membersOf(memberIds)
                        return (
                          <div key={f.id} className="flex items-center gap-2 rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-2">
                            <span className="h-3 w-3 rounded-full shrink-0" style={{ background: f.color }} />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-[hsl(var(--foreground))] truncate">{f.name}</p>
                              <p className="text-[10px] text-[hsl(var(--muted-foreground))] truncate">{members.join(', ')}</p>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </Section>
                )
              })()}

              {/* Knowledge in the room — who knows what, as of this moment */}
              {(() => {
                const chapterNumber = new Map(worldChapters.map((c) => [c.id, c.number]))
                const ordered = [...worldEvents].sort((a, b) => {
                  const byChapter = (chapterNumber.get(a.chapterId) ?? 0) - (chapterNumber.get(b.chapterId) ?? 0)
                  return byChapter !== 0 ? byChapter : a.sortOrder - b.sortOrder
                })
                const pos = new Map(ordered.map((e, i) => [e.id, i]))
                const cursorPos = activeEventId ? pos.get(activeEventId) ?? null : null
                const knownAt = (eventId: string) => {
                  if (cursorPos === null) return true
                  const p = pos.get(eventId)
                  return p !== undefined && p <= cursorPos
                }
                // The scene's own living people, not everyone recorded by now: see `knowledgeInRoom`.
                if (!activeEvent) return null
                const dead = new Set(presentChars.filter((x) => !x.snap.isAlive).map((x) => x.char.id))
                const rows = knowledgeInRoom({
                  facts: knowledgeFacts,
                  reveals: knowledgeReveals,
                  room: roomAt(activeEvent, (id) => dead.has(id)),
                  knownAt,
                  nameOf: (id) => charById.get(id)?.name,
                })
                if (rows.length === 0) return null
                return (
                  <Section title="Knowledge in the room" icon={KeyRound} count={rows.length}>
                    <div className="space-y-1.5">
                      {rows.map(({ fact, knowers }) => (
                        <div key={fact.id} className="rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1.5 text-xs">
                          <p className="font-medium text-[hsl(var(--foreground))]">{fact.title}</p>
                          <p className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">
                            known by {knowers.join(', ')}
                          </p>
                        </div>
                      ))}
                    </div>
                  </Section>
                )
              })()}

              {/* Knowledge gaps — dramatic irony (reader ahead) and withheld info (character ahead) */}
              {(() => {
                const present = new Set<string>()
                if (activeEvent) {
                  for (const id of activeEvent.involvedCharacterIds) present.add(id)
                  if (activeEvent.povCharacterId) present.add(activeEvent.povCharacterId)
                }
                const gaps = computeSceneKnowledgeGaps({
                  facts: knowledgeFacts,
                  reveals: knowledgeReveals,
                  events: worldEvents,
                  chapters: worldChapters,
                  presentCharacterIds: [...present],
                  activeEventId,
                })
                if (gaps.length === 0) return null
                /*
                  W19-6: this was `?? '—'`, so a POV or cast id left pointing at
                  a deleted character rendered as *"The reader knows — —
                  doesn't."* — an em-dash dropped into a sentence that already
                  had one. An id that names nobody names nobody: it leaves the
                  list, and a gap with nobody left on either side leaves with it.
                */
                const namesOf = (ids: string[]) =>
                  ids.map((id) => charById.get(id)?.name).filter((n): n is string => !!n)
                return (
                  <Section title="Knowledge gaps" icon={Drama} count={gaps.length}>
                    <div className="space-y-1.5">
                      {gaps.map((g) => {
                        const known = namesOf(g.knownBy)
                        const unknown = namesOf(g.unknownBy)
                        if (g.kind === 'irony' ? unknown.length === 0 : known.length === 0) return null
                        return (
                          <div key={g.fact.id} className="rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1.5 text-xs">
                            <div className="flex items-center gap-1.5">
                              {g.kind === 'irony'
                                ? <Eye className="h-3 w-3 shrink-0 text-amber-400" aria-hidden="true" />
                                : <EyeOff className="h-3 w-3 shrink-0 text-indigo-400" aria-hidden="true" />}
                              <span className="font-medium text-[hsl(var(--foreground))]">{g.fact.title}</span>
                              <span className="ml-auto text-[9px] uppercase tracking-wide text-[hsl(var(--muted-foreground))]">
                                {g.kind === 'irony' ? 'irony' : 'withheld'}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">
                              {g.kind === 'irony'
                                ? <>The reader knows — {unknown.join(', ')} {unknown.length === 1 ? "doesn't" : "don't"}.</>
                                : <>{known.join(', ')} know{known.length === 1 ? 's' : ''} — the reader doesn't yet.</>}
                            </p>
                          </div>
                        )
                      })}
                    </div>
                  </Section>
                )
              })()}

              {/* Relationships */}
              {relSnapsWithNames.length > 0 && (
                <Section title="Relationships" icon={Network} count={relSnapsWithNames.length}>
                  <div className="space-y-1.5">
                    {relSnapsWithNames.map(({ rs, charA, charB }) => (
                      <div key={rs.id} className="rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1.5 text-xs">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-medium">{charA.name} ↔ {charB.name}</span>
                          {!rs.isActive && (
                            <span className="text-[10px] text-red-400">ended</span>
                          )}
                        </div>
                        <p className={cn('text-[11px]', sentimentColor[rs.sentiment])}>
                          {rs.label} · {rs.sentiment} · {rs.strength}
                        </p>
                        {rs.description && (
                          <p className="mt-0.5 text-[hsl(var(--muted-foreground))] leading-relaxed">{rs.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {/* Items in play */}
              {placedItems.length > 0 && (
                <Section title="Items in play" icon={Package} count={placedItems.length}>
                  <div className="space-y-1">
                    {placedItems.map(({ placement, item, location }) => (
                      <div key={placement.id} className="flex items-center gap-2 text-xs">
                        <Package className="h-3 w-3 shrink-0 text-amber-400" />
                        <span className="font-medium">{item!.name}</span>
                        {location && <span className="text-[hsl(var(--muted-foreground))]">@ {location.name}</span>}
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {/* Custom fields over time */}
              {fieldLines.length > 0 && (
                <Section title="Fields at this scene" icon={ListChecks} count={fieldLines.length}>
                  <div className="space-y-1">
                    {fieldLines.map(({ v, def, who, text }) => (
                      <div key={v.id} className="flex items-baseline gap-1.5 text-xs">
                        <span className="font-medium">{who}</span>
                        <span className="text-[hsl(var(--muted-foreground))]">{def.name}:</span>
                        <span>{text}</span>
                        {v.eventId === activeEventId && (
                          <span className="ml-auto shrink-0 rounded bg-indigo-500/20 px-1 py-0.5 text-[9px] font-semibold text-indigo-400">CHANGES HERE</span>
                        )}
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {/* Relevant lore */}
              {relevantLore.length > 0 && (
                <Section title="Lore" icon={BookMarked} count={relevantLore.length}>
                  <div className="space-y-1.5">
                    {relevantLore.map((page) => {
                      const preview = page.body.slice(0, 80).replace(/[#*`_>-]/g, '').trim()
                      const isNew = page.visibleFromEventId === activeEventId
                      return (
                        <button
                          key={page.id}
                          onClick={() => { navigate(`/worlds/${worldId}/lore/${page.id}`); setBriefOpen(false) }}
                          className="group w-full rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-2 text-left hover:border-[hsl(var(--ring)/0.4)] transition-colors"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="flex-1 truncate text-xs font-medium text-[hsl(var(--foreground))]">{page.title}</span>
                            {isNew && (
                              <span className="shrink-0 rounded bg-indigo-500/20 px-1 py-0.5 text-[9px] font-semibold text-indigo-400">NEW</span>
                            )}
                          </div>
                          {preview && (
                            <p className="mt-0.5 line-clamp-1 text-[10px] text-[hsl(var(--muted-foreground))]">{preview}</p>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </Section>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}
