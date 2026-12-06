import { useState, useMemo, useRef, useEffect } from 'react'
import { ChapterGoal } from '@/features/manuscript'
import { useNavigate } from 'react-router-dom'
import { Users, Network, StickyNote, ChevronDown, ChevronRight, Scroll, BookLock, X, Sparkles, Package } from 'lucide-react'
import { useEvents, updateChapter, useWorldEvents, useWorldChapters } from '@/db/hooks/useTimeline'
import { computeSortKeySync } from '@/lib/sortKey'
import { relationshipsAtEnd } from '@/lib/relationshipsAtEnd'
import { applyReportedDeaths, selectBestCharacterSnapshots, useChapterEventSnapshots, useWorldSnapshots } from '@/db/hooks/useSnapshots'
import { useWorldCustody } from '@/db/hooks/useCustody'
import { useItems } from '@/db/hooks/useItems'
import { holdingsAt, withHoldings } from '@/lib/custody'
import { useStory } from '@/db/hooks/useStory'
import { useKnowledgeFacts } from '@/db/hooks/useKnowledge'
import { useAllLocationMarkers } from '@/db/hooks/useLocationMarkers'
import { useBestRelationshipSnapshots } from '@/db/hooks/useRelationshipSnapshots'
import { useCharacters } from '@/db/hooks/useCharacters'
import { useRelationships } from '@/db/hooks/useRelationships'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { chapterWithheld } from '@/lib/chapterReached'
import { Button } from '@/components/ui/button'
import { RecordStateInline } from './RecordStateInline'
import { SnapshotCard } from './SnapshotCard'
import { SceneDetails } from './SceneDetails'
import { bringIntoPanelView } from './panelScroll'
import { EmptyState } from '@/components/EmptyState'
import type { Chapter, Character, CharacterSnapshot, Item, WorldEvent } from '@/types'
import { useAppStore } from '@/store'
import { ChapterTasks } from '@/features/revisions'
import { cn } from '@/lib/utils'
import { castWithoutState, charactersNotInChapter, hasAnyCharacterState } from '@/lib/chapterCast'

const NO_STATES: CharacterSnapshot[] = []

/**
 * One scene's cast and the state each of them is in (CD-1).
 *
 * This used to list only the snapshots that happened to exist, which meant a
 * scene with five named characters and no snapshots yet showed nothing at all —
 * and the panel's dominant content became the world's other thirty-six
 * characters, each marked *no snapshot*. The writer's question is "who is here
 * and what state are they in"; the answer starts from the scene's own cast, and
 * a cast member with nothing recorded is a gap worth showing rather than a
 * reason to leave them out.
 */
function EventSnapshotSection({
  event,
  snapshots,
  carried,
  characters,
  itemById,
  worldId,
  current,
  follow,
  onRecordState,
}: {
  event: WorldEvent
  snapshots: ReturnType<typeof useChapterEventSnapshots>
  /** Everybody's last known state at this scene, read once for the chapter. */
  carried: CharacterSnapshot[]
  characters: Character[]
  itemById: ReadonlyMap<string, Item>
  worldId: string
  /** The scene the time cursor is at — the one being written, on the Page. */
  current: boolean
  /** Bring this section into view on becoming current — unless the panel's This scene block is what follows the scene. */
  follow: boolean
  /** Absent while reading: this is a readout then, not a way in. */
  onRecordState?: (characterId: string, eventId: string) => void
}) {
  const [open, setOpen] = useState(true)
  const sectionRef = useRef<HTMLDivElement>(null)
  /*
    The panel follows the scene, not only the chapter. It is built per chapter,
    so moving the caret from one scene to the next on the Page moved the time
    cursor and changed nothing here: the writer's scene was wherever it
    happened to be in the list, possibly scrolled out of sight. So the scene
    you are in is marked, opened if it was folded, and brought into view — in
    the panel's own column, and only when it is out of view, so arriving at a
    chapter does not scroll its title away.
  */
  useEffect(() => {
    if (!current) return
    setOpen(true)
    if (follow) bringIntoPanelView(sectionRef.current)
  }, [current])  // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * Which character's quick form is open, if any — one at a time, and the same
   * state for both halves of the panel: a gap row recording a state, and a
   * recorded card correcting one.
   */
  const [recording, setRecording] = useState<string | null>(null)
  const eventSnapshots = snapshots.filter((s) => s.eventId === event.id)
  const uncast = castWithoutState(event, snapshots, characters)
  /*
    A cast member with nothing recorded *here* is often somewhere already: an
    earlier record carries forward, and the header that put them in the room
    found them there and wrote nothing. "No state recorded" read as a gap the
    header had left (writer run 9); where an earlier record places them, the
    row says so.
  */
  const markers = useAllLocationMarkers(worldId)
  const carriedState = (characterId: string) => carried.find((s) => s.characterId === characterId && s.eventId !== event.id)
  const carriedPlace = (characterId: string) => {
    const at = carriedState(characterId)?.currentLocationMarkerId
    return at ? markers.find((m) => m.id === at)?.name ?? null : null
  }
  const carriedItems = (characterId: string) =>
    (carriedState(characterId)?.inventoryItemIds ?? [])
      .map((id) => itemById.get(id))
      .filter((item): item is Item => !!item)

  const total = eventSnapshots.length + uncast.length
  // A scene nobody is in is left out — unless it is the one being written, which should not vanish from under the writer.
  if (total === 0 && !current) return null

  return (
    <div
      ref={sectionRef}
      aria-current={current ? 'true' : undefined}
      data-scene-section={event.id}
      className={cn('rounded-lg border overflow-hidden', current ? 'border-[hsl(var(--ring))]' : 'border-[hsl(var(--border))]')}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium hover:bg-[hsl(var(--muted)/0.5)] transition-colors"
      >
        {open
          ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[hsl(var(--muted-foreground))]" />
          : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[hsl(var(--muted-foreground))]" />
        }
        <span className="truncate flex-1">{event.title}</span>
        {current && (
          <span className="shrink-0 rounded-full bg-[hsl(var(--accent))] px-1.5 py-px text-[10px] font-medium text-[hsl(var(--foreground))]">
            now
          </span>
        )}
        <span className="shrink-0 text-[hsl(var(--muted-foreground))]">{total}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-[hsl(var(--border))] p-2">
          {total === 0 && (
            <p className="px-1 py-1 text-xs text-[hsl(var(--muted-foreground))]">
              No one in this scene yet{onRecordState ? ' — @@ a name while writing, or add to its cast.' : '.'}
            </p>
          )}
          {eventSnapshots.map((s) => {
            /*
              The same form the row below uses to *record* a state, reused to
              correct one. It prefills from this scene's own record — including
              the status note, which `draftFromSnapshot` keeps when the record
              is at this scene rather than carried forward — and saving updates
              that row in place.
            */
            if (onRecordState && recording === s.characterId) {
              const who = characters.find((c) => c.id === s.characterId)
              return (
                <RecordStateInline
                  key={s.id}
                  worldId={worldId}
                  characterId={s.characterId}
                  characterName={who?.name ?? '?'}
                  eventId={event.id}
                  onDone={() => setRecording(null)}
                  onOpenFullEditor={() => { setRecording(null); onRecordState(s.characterId, event.id) }}
                />
              )
            }
            return (
              <SnapshotCard
                key={s.id}
                snapshot={s}
                sceneTitle={event.title}
                onEdit={onRecordState ? () => setRecording(s.characterId) : undefined}
              />
            )
          })}
          {uncast.map((c) => {
            /*
              F15's other half: the row told you a state was missing and gave
              you no way to record it — filling the gap it names cost six to
              eight clicks across three screens.

              It routed to the character's own page next, which made it one
              click and a change of screen. Both writer runs still priced the
              whole act at six to eight interactions, so the row now *takes* the
              answer: the three questions somebody walking down a cast is
              answering, in place, with the full editor still one click away.
            */
            if (onRecordState && recording === c.id) {
              return (
                <RecordStateInline
                  key={c.id}
                  worldId={worldId}
                  characterId={c.id}
                  characterName={c.name}
                  eventId={event.id}
                  onDone={() => setRecording(null)}
                  onOpenFullEditor={() => { setRecording(null); onRecordState(c.id, event.id) }}
                />
              )
            }
            const Row = onRecordState ? 'button' : 'div'
            return (
            <Row
              key={c.id}
              data-cast-without-state={c.id}
              onClick={onRecordState ? () => setRecording(c.id) : undefined}
              title={onRecordState ? `Record ${c.name}'s state in “${event.title || 'Untitled scene'}”` : undefined}
              /*
                F15: the caption was `shrink-0` and the name was not, so in a
                296px column the italic note took what it wanted and the name —
                the part you are scanning for — was crushed to "Corvin …",
                measured at a 57px box holding 72px of text.

                The name is the rigid one now and the note is what moves: when
                the two do not fit side by side the note wraps to a second line,
                which is the right way round — a note on its own line is still
                legible, a truncated name is not. `max-w-full truncate` keeps an
                extreme name inside the row rather than breaking the layout.
              */
              className={cn(
                'flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-dashed border-[hsl(var(--border))] px-3 py-2 text-left text-xs',
                onRecordState && 'transition-colors hover:border-[hsl(var(--ring))] hover:bg-[hsl(var(--accent))]',
              )}
            >
              <span className="max-w-full shrink-0 truncate font-medium">{c.name}</span>
              <span className="min-w-0 break-words italic text-[hsl(var(--muted-foreground))]">
                {(() => {
                  const place = carriedPlace(c.id)
                  if (place) return onRecordState ? `at ${place}, from an earlier scene — record a change` : `at ${place}, from an earlier scene`
                  return onRecordState ? 'no state recorded — record it' : 'no state recorded'
                })()}
              </span>
              {(() => {
                const held = carriedItems(c.id)
                if (held.length === 0) return null
                return (
                  <span className="flex w-full items-center gap-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
                    <Package className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 truncate">{held.map((item) => item.name).join(', ')}</span>
                  </span>
                )
              })()}
            </Row>
          )})}
        </div>
      )}
    </div>
  )
}

/**
 * The chapter you are in, beside the book.
 *
 * This was a page of its own — the chapter screen — with the chapter's scenes
 * down the middle and these panels beside them, while the whole book was a
 * second page listing the same chapters and scenes another way. The scenes are
 * the book's now: the open chapter's row expands in the list, holding the same
 * cards. What is about the chapter rather than any one scene — its title and
 * synopsis, who is in it and in what state, the relationships at its end, the
 * writer's notes — is this panel, which sits beside the list on a wide screen
 * and under the chapter's row on a narrow one.
 *
 * Keyed on the chapter by its parent, so the fields below start from the
 * chapter they are showing rather than the one before.
 */
export function ChapterPanel({ chapter, onClose, words, closeAs, sceneDetails = false }: {
  chapter: Chapter
  /** Back to the whole book, with no chapter open — or whatever `closeAs` says. */
  onClose: () => void
  /** What the close button does, where it is not closing the chapter: in a sheet over the page, it closes the sheet. */
  closeAs?: { label: string; title: string }
  /**
   * Lead with the details of the scene being written — on the Page, where the
   * scene's card is not on screen to hold them. See `SceneDetails`.
   */
  sceneDetails?: boolean
  /** The chapter's prose so far, for its word goal. */
  words: number
}) {
  const worldId = chapter.worldId
  const chapterId = chapter.id
  const navigate = useNavigate()
  const events = useEvents(chapterId)
  const characters = useCharacters(worldId)
  const relationships = useRelationships(worldId)
  const gate = useGate()
  const openChapterAudit = useAppStore((s) => s.openChapterAudit)
  const setActiveEventId = useAppStore((st) => st.setActiveEventId)
  const activeEventId = useAppStore((st) => st.activeEventId)

  const [notes, setNotes] = useState(chapter.notes ?? '')
  const [synopsis, setSynopsis] = useState(chapter.synopsis ?? '')
  const [title, setTitle] = useState(chapter.title)
  const [showAbsent, setShowAbsent] = useState(false)

  const sortedEvents = [...events].sort((a, b) => a.sortOrder - b.sortOrder)
  const eventIds = sortedEvents.map((e) => e.id)
  const lastEventId = eventIds.length > 0 ? eventIds[eventIds.length - 1] : null

  const chapterSnapshots = useChapterEventSnapshots(eventIds)
  /*
    `useChapterEventSnapshots` is ungated — its neighbour `useWorldSnapshots` in
    the same file filters through the gate and this one does not — so even on a
    chapter the reader has reached, state recorded at a *later scene within it*
    would be on screen. The withheld guard below cannot catch that: the chapter
    is legitimately open.
  */
  const allSnapshots = useMemo(
    () => (gate.active ? chapterSnapshots.filter((s) => gate.hasReached(s.eventId)) : chapterSnapshots),
    [chapterSnapshots, gate],
  )
  /*
    Each scene's cast as last known by then, for the rows that say where
    somebody is carried from: read once for the chapter. Each row used to ask
    for it itself (`useBestSnapshots`), and so read the whole world, whole and
    holding what custody says, once per scene — on Little Women's last chapter,
    1.7 s of a paste onto the Page (Part C). Only where they are is read here,
    which custody does not touch; a death the reader has learned of offstage
    still takes them out of the room.
  */
  const worldStates = useWorldSnapshots(worldId)
  const worldCustody = useWorldCustody(worldId)
  const worldItems = useItems(worldId)
  const itemById = useMemo(() => new Map(worldItems.map((i) => [i.id, i])), [worldItems])
  const collectiveItems = useMemo(() => new Set(worldItems.filter((i) => i.isCollective).map((i) => i.id)), [worldItems])
  const story = useStory(worldId)
  const facts = useKnowledgeFacts(worldId)
  const carriedByScene = useMemo(
    () => new Map(sortedEvents.map((ev) => [
      ev.id,
      withHoldings(
        applyReportedDeaths(selectBestCharacterSnapshots(worldStates, ev.id, story), facts, ev.id, story),
        holdingsAt(worldCustody, ev.id, story, collectiveItems),
      ),
    ])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventIds.join(','), worldStates, story, facts, worldCustody, collectiveItems],
  )
  /*
    Each relationship as it stands at the chapter's end: the last state recorded
    at or before its last scene, as the Brief and the graph read it. It read
    only states recorded *at* that scene, so a chapter whose relationships all
    changed earlier in it, or in an earlier one, said none were recorded
    (writer run 6, F3). A reader sees only states from scenes they have reached.
  */
  const bestAtEnd = useBestRelationshipSnapshots(worldId, lastEventId)
  const relSnapshots = useMemo(
    () => (lastEventId === null ? [] : gate.active ? bestAtEnd.filter((s) => gate.hasReached(s.eventId)) : bestAtEnd),
    [bestAtEnd, lastEventId, gate],
  )
  // And every relationship begun by then, recorded or not: see `relationshipsAtEnd`.
  const worldEvents = useWorldEvents(worldId)
  const worldChapters = useWorldChapters(worldId)
  const relRows = useMemo(() => {
    const eventById = new Map(worldEvents.map((e) => [e.id, e]))
    const chapterNumber = new Map(worldChapters.map((c) => [c.id, c.number]))
    const order = (eventId: string) => {
      const key = computeSortKeySync(eventId, eventById, chapterNumber)
      return key < 0 ? null : key
    }
    const begun = gate.active ? relationships.filter((r) => r.startEventId === null || gate.hasReached(r.startEventId)) : relationships
    return relationshipsAtEnd({ relationships: begun, states: relSnapshots, at: lastEventId ? order(lastEventId) : null, order })
  }, [worldEvents, worldChapters, relationships, relSnapshots, lastEventId, gate])

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const synopsisTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const titleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  /*
    Each field follows the chapter, except while what was typed in it is still
    waiting to be saved. They were set once, when the panel opened: a chapter
    retitled on the Page kept its old title here, and the next keystroke in the
    field saved the old title back over the new one (writer run 6, F2).
  */
  useEffect(() => { if (!titleTimer.current) setTitle(chapter.title) }, [chapter.title])
  useEffect(() => { if (!synopsisTimer.current) setSynopsis(chapter.synopsis ?? '') }, [chapter.synopsis])
  useEffect(() => { if (!saveTimer.current) setNotes(chapter.notes ?? '') }, [chapter.notes])

  function handleNotesChange(value: string) {
    setNotes(value)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      // One writing burst is one undo step, not one per typing pause.
      updateChapter(chapterId, { notes: value }, { coalesce: true })
    }, 600)
  }

  /*
    N5: the synopsis was write-once. The Add Chapter dialog offered the field and
    nothing anywhere edited it afterwards. It prints in the Manuscript in draft
    mode, in the Writer's Brief and on the chapter's row, it feeds the chapter-AI
    prompt, and it is searchable once the reader has reached the chapter —
    saved like the notes, debounced and coalesced, so a sentence typed in one go
    is one undo step.
  */
  function handleSynopsisChange(value: string) {
    setSynopsis(value)
    if (synopsisTimer.current) clearTimeout(synopsisTimer.current)
    synopsisTimer.current = setTimeout(() => {
      synopsisTimer.current = null
      updateChapter(chapterId, { synopsis: value }, { coalesce: true })
    }, 600)
  }

  /*
    Typed in place, like the synopsis beside it, rather than only through the
    row's ⋯ → Rename chapter — at 117 chapters, finding the row was the cost.
  */
  function handleTitleChange(value: string) {
    setTitle(value)
    if (titleTimer.current) clearTimeout(titleTimer.current)
    titleTimer.current = setTimeout(() => {
      titleTimer.current = null
      // Blank is not a rename: clearing the field to retype should not leave a
      // nameless chapter behind in the moment between.
      if (value.trim()) updateChapter(chapterId, { title: value.trim() }, { coalesce: true })
    }, 600)
  }

  const close = (
    <Button variant="ghost" size="icon" className="pw-tap h-7 w-7 shrink-0" aria-label={closeAs?.label ?? 'Close the chapter'}
      title={closeAs?.title ?? 'Back to the whole book'} onClick={onClose}>
      <X className="h-4 w-4" />
    </Button>
  )

  /*
    A chapter the reader has not reached shows nothing of itself.

    The chapter screen, when it was one, took the gate for two things — hiding
    *Add Scene*, and declining to move the cursor — and so a later chapter
    showed its scenes, its synopsis and its Character States in full. Measured
    on a downloaded *Philosopher's Stone* at chapter 4, that put Quirrell and
    Voldemort two taps from a reader's ordinary position. Withholding the whole
    panel rather than field by field is deliberate: a rule applied per field
    leaves the next field added here unguarded by default. The row in the list
    is already locked; this says why, rather than showing a blank.
  */
  if (chapterWithheld(gate, chapter.number)) {
    return (
      <section aria-label={`Chapter ${chapter.number}`} className="flex flex-col">
        <div className="flex items-center gap-2 border-b border-[hsl(var(--border))] px-4 py-2">
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold">Chapter {chapter.number}</h2>
          {close}
        </div>
        <div className="flex flex-col items-center gap-3 p-6 text-center">
          <BookLock className="h-8 w-8 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
          <p className="text-sm font-medium text-[hsl(var(--foreground))]">
            You have not reached this chapter yet
          </p>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            You are reading at chapter {gate.chapterNumber}. This will fill in when you get
            here — nothing from it is shown before then.
          </p>
        </div>
      </section>
    )
  }

  // The rest of the world's characters are not in this chapter, which is
  // ordinary rather than a finding — so the roll-call of them is folded away by
  // default (CD-1) instead of being the panel's dominant content.
  const currentScene = sortedEvents.find((e) => e.id === activeEventId) ?? (sceneDetails ? sortedEvents[0] : undefined)
  const missingSnapshots = charactersNotInChapter(characters, sortedEvents, allSnapshots)
  const anyState = hasAnyCharacterState(sortedEvents, allSnapshots, characters)

  return (
    <section aria-label={`Chapter ${chapter.number}`} className="flex flex-col">
      <div className="flex items-start gap-2 border-b border-[hsl(var(--border))] px-4 py-2">
        <div className="min-w-0 flex-1">
          {gate.active ? (
            <h2 className="text-base font-semibold">Ch. {chapter.number} — {chapter.title}</h2>
          ) : (
            <h2 className="flex items-baseline gap-1 text-base font-semibold">
              <span className="shrink-0">Ch. {chapter.number} —</span>
              <input
                className="min-w-0 flex-1 truncate rounded bg-transparent text-base font-semibold outline-none placeholder:font-normal placeholder:text-[hsl(var(--muted-foreground))] focus:bg-[hsl(var(--muted))]"
                aria-label="Chapter title"
                placeholder="Untitled chapter"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
              />
            </h2>
          )}
          {gate.active ? (
            // A reader's chapter summary is the author's writing, shown and not typed in.
            chapter.synopsis ? (
              <p className="text-xs text-[hsl(var(--muted-foreground))] line-clamp-2" title={chapter.synopsis}>{chapter.synopsis}</p>
            ) : null
          ) : (
            <input
              className="w-full truncate bg-transparent text-xs text-[hsl(var(--muted-foreground))] outline-none placeholder:text-[hsl(var(--muted-foreground))] focus:text-[hsl(var(--foreground))]"
              aria-label="Chapter synopsis"
              placeholder="One line on what happens in this chapter…"
              value={synopsis}
              onChange={(e) => handleSynopsisChange(e.target.value)}
            />
          )}
          {/* The author's target for the chapter — the Manuscript's, here where the chapter is. */}
          {!gate.active && <ChapterGoal chapterId={chapterId} words={words} goal={chapter.wordGoal ?? null} />}
        </div>
        {close}
      </div>

      {sceneDetails && currentScene && <SceneDetails key={currentScene.id} event={currentScene} />}

      {/* Character snapshots — per-event breakdown */}
      <div className="flex flex-col border-b border-[hsl(var(--border))]">
        <div className="flex items-center gap-2 border-b border-[hsl(var(--border))] px-4 py-2">
          <Users className="h-4 w-4 text-[hsl(var(--muted-foreground))]" />
          <span className="text-sm font-medium">Character States</span>
        </div>
        <div className="flex flex-col gap-2 p-3">
          {events.length === 0 && (
            <EmptyState icon={Scroll} title="No scenes yet" className="py-4" />
          )}

          {/* EV-2: with events but nobody in them the column used to be a
              blank column with no explanation at all. */}
          {events.length > 0 && !anyState && (
            <EmptyState
              icon={Users}
              title="No one in this chapter yet"
              description="Add characters to a scene's cast, or record their state on the map, and they will appear here."
              className="py-4"
            />
          )}

          {sortedEvents.map((ev) => (
            <EventSnapshotSection
              key={ev.id}
              event={ev}
              snapshots={allSnapshots}
              carried={carriedByScene.get(ev.id) ?? NO_STATES}
              characters={characters}
              itemById={itemById}
              worldId={worldId}
              current={ev.id === activeEventId}
              follow={!(sceneDetails && currentScene)}
              onRecordState={gate.active ? undefined : (characterId, eventId) => {
                // The cursor first, so the panel opens on the scene the gap
                // is in rather than wherever the writer happened to be.
                setActiveEventId(eventId)
                navigate(`/worlds/${worldId}/characters/${characterId}?tab=state`)
              }}
            />
          ))}

          {/* Everyone else in the world, folded away (CD-1) */}
          {missingSnapshots.length > 0 && (
            <div className="mt-1">
              <button
                onClick={() => setShowAbsent((v) => !v)}
                aria-expanded={showAbsent}
                className="flex w-full items-center gap-1.5 rounded px-1 py-1 text-left text-xs text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
              >
                {showAbsent
                  ? <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  : <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                }
                {missingSnapshots.length} other character{missingSnapshots.length !== 1 ? 's' : ''} not in this chapter
              </button>
              {showAbsent && missingSnapshots.map((c) => (
                <div key={c.id} className="mb-1 flex items-center gap-2 rounded border border-dashed border-[hsl(var(--border))] px-3 py-2 text-xs text-[hsl(var(--muted-foreground))]">
                  {c.name}
                  <span className="ml-auto italic">no snapshot</span>
                </div>
              ))}
            </div>
          )}

          {/*
            Relationship snapshots (end of chapter state).

            A section with nothing in it is a finding for a writer — nobody
            has recorded a state here yet — and a dead end for a reader, who
            cannot record one. Two blind reader runs met this and the empty
            Writer's Notes beside it as "two empty sections addressed to
            somebody who is not here". Same rule as the map sidebar's Routes
            and Regions.
          */}
          {relationships.length > 0 && (!gate.active || relRows.length > 0) && (
            <div className="mt-1 border-t border-[hsl(var(--border))] pt-3">
              <div className="flex items-center gap-2 mb-2">
                <Network className="h-3.5 w-3.5 text-[hsl(var(--muted-foreground))]" />
                <span className="text-xs font-medium text-[hsl(var(--muted-foreground))]">Relationship States</span>
                <span className="ml-auto text-[10px] text-[hsl(var(--muted-foreground))]">end of chapter</span>
              </div>
              {relRows.length === 0 ? (
                <p className="text-xs text-[hsl(var(--muted-foreground))]">No relationships by the end of this chapter.</p>
              ) : (
                relRows.map(({ relationship: rel, state }) => {
                  const charA = characters.find((c) => c.id === rel.characterAId)
                  const charB = characters.find((c) => c.id === rel.characterBId)
                  if (!charA || !charB) return null
                  const now = state ?? rel
                  return (
                    <div key={rel.id} className="mb-2 rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-2 text-xs">
                      <div className="flex items-center justify-between gap-1 font-medium">
                        <span>{charA.name}</span>
                        <span className="text-[hsl(var(--muted-foreground))]">↔</span>
                        <span>{charB.name}</span>
                        {state && !state.isActive && (
                          <span className="ml-1 rounded bg-[hsl(var(--muted))] px-1 py-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">inactive</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[hsl(var(--muted-foreground))]">{now.label} · {now.sentiment} · {now.strength}</p>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Writer's Notes — see the note on Relationship States above. */}
      {(!gate.active || notes.trim()) && (
      <div className="flex flex-col">
        <div className="flex items-center gap-2 border-b border-[hsl(var(--border))] px-4 py-2">
          <StickyNote className="h-4 w-4 text-[hsl(var(--muted-foreground))]" />
          <span className="text-sm font-medium">Writer's Notes</span>
        </div>
        <div className="flex flex-col p-3">
          {/*
            The notes are the author's, on a chapter the reader has reached —
            so they are shown and not editable. This box took a reader's
            typing and wrote it to the database while `readingMode` was on,
            which is the same defect **RM-1** closed on the map.
          */}
          {gate.active ? (
            notes.trim() ? (
              <p className="whitespace-pre-wrap rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] p-2.5 text-sm leading-relaxed text-[hsl(var(--foreground))] lg:text-xs">
                {notes}
              </p>
            ) : (
              <p className="text-xs italic text-[hsl(var(--muted-foreground))]">
                No notes on this chapter.
              </p>
            )
          ) : (
            <>
              <textarea
                className="min-h-[10rem] resize-y rounded border border-[hsl(var(--input))] bg-[hsl(var(--background))] p-2.5 text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] outline-none transition-colors focus:border-[hsl(var(--ring))] leading-relaxed lg:text-xs"
                aria-label="Writer's notes for this chapter"
                placeholder="Freeform notes for this chapter — reminders, things to fix, ideas, open questions…"
                value={notes}
                onChange={(e) => handleNotesChange(e.target.value)}
              />
              <p className="mt-1.5 text-[10px] text-[hsl(var(--muted-foreground))]">Auto-saved</p>
            </>
          )}
        </div>
      </div>
      )}

      {/* The revision tasks on this chapter and its scenes (editorial-plan.md, R5). */}
      {!gate.active && <ChapterTasks worldId={worldId} chapterId={chapterId} />}

      {/*
        The chapter, read by an AI assistant against the book so far (Part F3):
        offered at its end, where a chapter written is a chapter to check.
      */}
      {!gate.active && (
        <div className="border-t border-[hsl(var(--border))] px-4 py-3">
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openChapterAudit(chapterId)}>
            <Sparkles className="h-3.5 w-3.5" /> Audit this chapter with AI
          </Button>
          <p className="mt-1.5 text-[10px] text-[hsl(var(--muted-foreground))]">
            For contradictions in numbers and time, and facts given away early, against every chapter before it.
          </p>
        </div>
      )}
    </section>
  )
}
