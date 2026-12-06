import { proseAliases } from '@/lib/characterNames'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Library, Maximize2, MessageSquarePlus, MessagesSquare } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Compartment, Prec, RangeSetBuilder, Transaction, type ChangeDesc, type EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state'
import { EditorView, Decoration, ViewPlugin, WidgetType, keymap, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { history, historyKeymap, defaultKeymap, undoDepth, redoDepth } from '@codemirror/commands'
import { search, searchKeymap } from '@codemirror/search'
import { db, bibleOf } from '@/db/database'
import { setSceneText } from '@/db/hooks/useManuscript'
import { createEventAt, moveChapterToTimeline, updateChapter, updateEvent, useAllWorldEvents, useTimelines, useWorldChapters } from '@/db/hooks/useTimeline'
import { useWorld } from '@/db/hooks/useWorlds'
import { ALL_TIMELINES } from '@/lib/readersBook'
import { inBookChapterOrder } from '@/lib/timelineOrder'
import { inOneWrite, joinChapterToPrevious, joinWithNext, splitScene, startChapter } from '@/db/hooks/useSceneStructure'
import { useRedoAction, useUndoAction } from '@/features/history'
import { createHeaderCharacter, recordIdentityChanges, useCharacters } from '@/db/hooks/useCharacters'
import { useAllLocationMarkers } from '@/db/hooks/useLocationMarkers'
import { useItems } from '@/db/hooks/useItems'
import { useMapLayers } from '@/db/hooks/useMapLayers'
import { recordMention, createHeaderPlace } from '@/db/hooks/useMentions'
import { PendingNamesPrompt } from './NewCharacterNames'
import { usePendingNames } from '@/lib/pendingNames'
import { HeaderCheatSheet } from './HeaderCheatSheet'
import { stashUnsaved, readUnsaved } from '@/db/hooks/unsavedRescue'
import { oweHeadings, owedHeadings, paidHeadings } from '@/lib/owedHeadings'
import { useWorldCustody } from '@/db/hooks/useCustody'
import { keptLines, keptLine, keepLine, forgetLine, keptLineWarning, keptByPaste, withKeptByPaste, toMake, createAllLabel, placeChoices, type KeptLine } from '@/lib/keptHeaderLines'
import { placeLabel } from '@/lib/placeNames'
import { mentionKey, mentionSuggestions, type MentionCandidate, type MentionSuggestion } from '@/lib/mentionPicker'
import { formatWhen } from '@/lib/sceneTime'
import { planHeaderFromStore } from '@/db/hooks/headerPlan'
import { factPlanWrites, knownBeforeNote, formatSceneHeader, formatSceneHeaderLine, headerFacts, headerItems, headerRelations, planIsClean, recordsPerScene, sceneFacts, sceneFates, sceneItems, scenePlaceStatus, sceneRelations, sceneNames, headerNames, recordBeforeIn, parseSceneHeader } from '@/lib/sceneHeader'
import { useStory } from '@/db/hooks/useStory'
import { wholeRecords } from '@/lib/personState'
import { recordRelationshipChanges } from '@/db/hooks/useRelationships'
import { recordPlaceStatus } from '@/db/hooks/useLocationSnapshots'
import { createHeaderFact, recordFactChanges } from '@/db/hooks/useKnowledge'
import { createHeaderItem } from '@/db/hooks/useItems'
import { recordItemChanges } from '@/db/hooks/useItemPlacements'
import { placeCastAtScene, recordFates } from '@/db/hooks/useSnapshots'
import { Button } from '@/components/ui/button'
import { SceneResearchPanel } from '@/features/research'
import { cn } from '@/lib/utils'
import { FocusMode } from './FocusMode'
import { MentionMenu } from './MentionMenu'
import { HEADING_PREFIX, draftBook, sceneRegion, type DraftChapter } from '@/lib/draftDocument'
import {
  draftState, draftSegments, enterOnHeading, headingsField, refused, joined, lineTyped, settled, stillTyping, typedBeforeHeader, typedHeading, joinedProse, insertedHeadingLines,
  lineToHeading, clearLine, joinSpec, stepScene, openSceneLine, abandonedLine, focusScene, sceneBeside, mentionAt, placeInBook,
  toProse, headingScrollPos, regionOf, headerLineOf, firstLineOf, pastedHeaderScene, pastedAtEnd, headerOf, openBlockOf, headerScenes, showHeader, hideHeader, headerSyncSpec, joinedHeaderSpec,
  type Refusal, type Join, type Typed,
} from '@/lib/draftEditor'
import {
  storedValues, shownValues, planSync, bookToShow, pendingWrites, afterWrite, sameText, sameShape, type Held, type Write,
} from '@/lib/draftSync'
import { splitProse } from '@/lib/sceneStructure'
import { generateId } from '@/lib/id'
import { mentionInsert, punctuate } from '@/lib/mentionInsert'
import { accountedFor, suggestCast, withCast } from '@/lib/headerSuggest'
import { LEAK_THEME, leakMarks, redrawLeaks, type LeakInfo } from './leakMarks'
import { NAME_THEME, nameMarks, redrawNames, type NameInfo } from './nameMarks'
import { useNameSource, setSpellingAccepted } from '@/db/hooks/useNameSpelling'
import { nameWords, namesToCheck, wordUse, worldNames } from '@/lib/nameSpelling'
import { loadBaseline } from '@/lib/proseChecks/baseline'
import { positionLookup } from '@/lib/bookOrder'
import { NOTE_THEME, noteMarks, redrawNotes, type NoteMarkInfo } from './noteMarks'
import { EDIT_THEME, editMarks, redrawEdits, type EditMarkInfo } from './editMarks'
import { KEPT_THEME, keptHeaderMarks, redrawKept } from './keptHeaderMarks'
import { LONE_THEME, lineEndMarks, typedAfterOneEnter } from './lineEndMarks'
import { useEditSuggestions } from '@/db/hooks/useEditImport'
import { ChangesDialog } from '@/features/edits'
import { NotesPanel, ADD_NOTE_KEYS } from '@/features/notes'
import { useProseNotes } from '@/db/hooks/useProseNotes'
import { useWorldSceneTexts } from '@/db/hooks/useManuscript'
import { anchorFrom, placeNote, placeNotes, type NoteAnchor } from '@/lib/noteAnchor'
import { openCount, type NoteRow } from '@/lib/noteList'
import { useMediaQuery, WIDE } from '@/lib/useMediaQuery'
import { useAppStore } from '@/store'
import { useSaveNow } from '@/lib/saveNow'
import { SprintControl } from '@/features/sprints'
import { ADD_KEY, DISMISS_KEY, SUGGESTION_THEME, dismissSuggestion, dismissedIn, setSuggestion, suggestionField, type ProseSuggestion } from './proseSuggestion'
import { SceneWrapUpCard } from './SceneWrapUpCard'
import { dismissWrapUp, needsSceneWrapUp, readDismissedWrapUps } from '@/lib/sceneWrapUp'

/*
  The Timeline's Page view: the whole of one timeline as a single document —
  `# Chapter`, `## Scene`, prose — written in one CodeMirror editor.

  The editor is a view of the records, not a copy of them. Prose is still one
  SceneText per scene and titles are still the chapters' and scenes' own; the
  page composes them into a document, and writes each scene's prose and each
  renamed title back to its own record. What the editor may do to the
  structure, and how it keeps each heading's record, is `src/lib/draftEditor.ts`;
  how it and the store stay in step is `src/lib/draftSync.ts`.

  A split or a join made on the page is the same act as on a scene card
  (`splitScene`, `joinWithNext`), one step of undo. The page shows its result
  at once — the typed line becomes the new scene's heading, under the id the
  record is then written with — so the writer goes on typing while the records
  are written, and nothing is rebuilt. Until the store shows the act, the page
  does not read the store, which half-way through would say the new scene has
  no prose.

  The editor's own undo history starts again at each one, because stepping
  back through it would undo the text of a heading whose record has been
  written. So Ctrl+Z takes back typing since the split or join, and then the
  split or join itself, from the journal.
*/

/** Same as a scene's own draft box, so the two save on the same beat. */
const AUTOSAVE_MS = 1000

const IS_MAC = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)
const MOD = IS_MAC ? '⌘' : 'Ctrl+'
const ALT = IS_MAC ? '⌥' : 'Alt+'
const SHIFT = IS_MAC ? '⇧' : 'Shift+'

/** Said when Tab is pressed on the page: see `keepTab`. */
const TAB_STAYS = 'Tab stays in the page: a new paragraph starts after a blank line. To leave the page from the keyboard, press Escape, then Tab.'

const REFUSALS: Record<Refusal, string> = {
  'heading': 'A heading changes whole: delete its # marks to join it to the one before, its title kept as a line, or its entire line to join it without.',
  'first-chapter': 'This is the first chapter, so there is no chapter before it to join.',
  'first-scene': 'This is the first scene of its chapter, so there is no scene before it to join.',
  'two-headings': 'Join one at a time.',
  'title-break': 'A title is one line. Enter at the end of a title goes to its prose.',
  'chapter-text': 'Under a chapter heading only a heading can go: ## and a title starts its first scene, # and a title a new chapter.',
  'before-first': 'The book starts at its first chapter heading.',
  'above-header': 'The line under a scene’s title says where it is and who is there, and stays first: write the scene below it.',
  'no-scene-before': 'The chapter before has no scene to keep this title in. Delete the heading’s entire line to join it without its title.',
}

/** Heading lines, sized; their `#` marks drawn quieter than the title. Visible part only. */
const headingStyles = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = this.build(view) }
  update(u: ViewUpdate) {
    const headers = u.transactions.some((tr) => tr.effects.some((e) => e.is(showHeader) || e.is(hideHeader)))
    if (u.docChanged || u.viewportChanged || headers) this.decorations = this.build(u.view)
  }
  build(view: EditorView) {
    const b = new RangeSetBuilder<Decoration>()
    const headings = view.state.field(headingsField)
    for (const { from, to } of view.visibleRanges) {
      headings.forEach((h, i) => {
        if (h.pos < from || h.pos > to) return
        b.add(h.pos, h.pos, Decoration.line({ class: h.kind === 'chapter' ? 'cm-draft-chapter' : 'cm-draft-scene' }))
        b.add(h.pos, h.pos + HEADING_PREFIX[h.kind].length, Decoration.mark({ class: 'cm-draft-marks' }))
        // The header, every line of a block, tinted as in a card's draft: which part is the book is not a guess.
        const header = headerLineOf(view.state, i)
        if (header) {
          // First and last lines marked, so a block is one tinted band rather than a stripe per line.
          const last = view.state.doc.lineAt(header.to).from
          for (let at = header.from; at <= header.to;) {
            const line = view.state.doc.lineAt(at)
            const edge = `${line.from === header.from ? ' cm-draft-header-start' : ''}${line.from === last ? ' cm-draft-header-end' : ''}`
            b.add(line.from, line.from, Decoration.line({ class: `cm-draft-header${edge}` }))
            at = line.to + 1
          }
        }
      })
    }
    return b.finish()
  }
}, { decorations: (v) => v.decorations })

/** What a chapter heading's timeline chip shows and changes, on *All timelines*. */
interface ChipInfo {
  timelines: readonly { id: string; name: string; color: string }[]
  chapters: ReadonlyMap<string, { timelineId: string; title: string }>
  onChange: (chapterId: string, timelineId: string) => void
}

/**
 * The timeline a chapter belongs to, after its heading, as a small menu: on
 * *All timelines* every timeline's chapters are on one page, and which story a
 * chapter is part of is not something the writer should have to remember.
 * Changing it gives the chapter, and its scenes, to the timeline picked.
 */
class TimelineChip extends WidgetType {
  readonly chapterId: string
  readonly info: ChipInfo
  constructor(chapterId: string, info: ChipInfo) {
    super()
    this.chapterId = chapterId
    this.info = info
  }
  private get key() {
    const c = this.info.chapters.get(this.chapterId)
    return `${this.chapterId}|${c?.timelineId}|${c?.title}|${this.info.timelines.map((t) => `${t.id}:${t.name}:${t.color}`).join(',')}`
  }
  eq(other: TimelineChip) { return other.key === this.key }
  toDOM() {
    const c = this.info.chapters.get(this.chapterId)
    const wrap = document.createElement('span')
    wrap.className = 'cm-draft-timeline'
    wrap.contentEditable = 'false'
    const dot = document.createElement('span')
    dot.className = 'cm-draft-timeline-dot'
    dot.style.backgroundColor = this.info.timelines.find((t) => t.id === c?.timelineId)?.color ?? 'transparent'
    dot.setAttribute('aria-hidden', 'true')
    const select = document.createElement('select')
    select.setAttribute('aria-label', `Timeline of “${c?.title ?? ''}”`)
    for (const t of this.info.timelines) {
      const option = document.createElement('option')
      option.value = t.id
      option.textContent = t.name
      option.selected = t.id === c?.timelineId
      select.append(option)
    }
    select.addEventListener('change', () => this.info.onChange(this.chapterId, select.value))
    wrap.append(dot, select)
    return wrap
  }
  // The menu's own clicks and keys: the editor does not take them for the text.
  ignoreEvent() { return true }
}

function timelineChips(info: ChipInfo) {
  const build = (view: EditorView) => Decoration.set(view.state.field(headingsField)
    .filter((h) => h.kind === 'chapter' && info.chapters.has(h.id))
    .map((h) => Decoration.widget({ widget: new TimelineChip(h.id, info), side: 1 }).range(view.state.doc.lineAt(h.pos).to)), true)
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet
    constructor(view: EditorView) { this.decorations = build(view) }
    update(u: ViewUpdate) { if (u.docChanged) this.decorations = build(u.view) }
  }, { decorations: (v) => v.decorations })
}

/**
 * Text typed over a selection that began on a heading's `#` came out muted and
 * light until a reload (writer run 6, F6): Chromium gives the typed text the
 * look of what it replaced, as an inline style on the line, and the editor keeps
 * a line whose text is right. Nothing in the page sets a style on a line or
 * inside one, so any there is the browser's, and goes.
 */
function dropCarriedStyles(view: EditorView) {
  for (const el of view.contentDOM.querySelectorAll<HTMLElement>('.cm-line[style], .cm-line [style]')) el.removeAttribute('style')
}

/** Whether the page has said what one Enter is, on this device (T12.1). */
const ONE_ENTER_KEY = 'kathala-one-enter-said'
function saidOneEnter(): boolean {
  try { return localStorage.getItem(ONE_ENTER_KEY) === '1' } catch { return false }
}
function sayOneEnter() {
  try { localStorage.setItem(ONE_ENTER_KEY, '1') } catch { /* said once this visit, then */ }
}

const theme = EditorView.theme({
  '&': { height: '100%', color: 'hsl(var(--foreground))', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-prose)', fontSize: '1.125rem', lineHeight: '1.8', overflow: 'auto' },
  '.cm-content': { maxWidth: '42rem', margin: '0 auto', padding: '1.5rem 1.5rem 40vh', caretColor: 'hsl(var(--foreground))' },
  '.cm-draft-chapter': { fontSize: '1.45em', fontWeight: '600', paddingTop: '1.2em' },
  '.cm-draft-scene': { fontSize: '1.15em', fontWeight: '600', paddingTop: '0.6em' },
  '.cm-draft-marks': { color: 'hsl(var(--muted-foreground))', fontWeight: '400' },
  '.cm-draft-timeline': {
    display: 'inline-flex', alignItems: 'center', gap: '0.3em', marginLeft: '0.6em', verticalAlign: 'middle',
    fontFamily: 'var(--font-body)', fontSize: '0.55em', fontWeight: '400',
  },
  '.cm-draft-timeline-dot': { width: '0.6em', height: '0.6em', borderRadius: '9999px', flexShrink: '0' },
  '.cm-draft-timeline select': {
    color: 'hsl(var(--muted-foreground))', backgroundColor: 'transparent', border: '1px solid hsl(var(--border))',
    borderRadius: '9999px', padding: '0.1em 0.5em', cursor: 'pointer',
  },
  '.cm-draft-header': { backgroundColor: 'hsl(var(--primary) / 0.14)', fontFamily: 'var(--font-body)', fontSize: '0.85em' },
  '.cm-draft-header-start': { borderTopLeftRadius: '4px', borderTopRightRadius: '4px' },
  '.cm-draft-header-end': { borderBottomLeftRadius: '4px', borderBottomRightRadius: '4px' },
  '.cm-panels': { backgroundColor: 'hsl(var(--card))', color: 'hsl(var(--foreground))' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid hsl(var(--border))' },
  '.cm-panel.cm-search': { fontFamily: 'var(--font-body)', fontSize: '0.875rem' },
  '.cm-panel.cm-search input, .cm-panel.cm-search button': {
    color: 'hsl(var(--foreground))', backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: '4px',
  },
  '.cm-searchMatch': { backgroundColor: 'hsl(var(--accent))' },
  '.cm-searchMatch.cm-searchMatch-selected': { outline: '2px solid hsl(var(--ring))' },
  ...SUGGESTION_THEME,
  ...LEAK_THEME,
  ...NAME_THEME,
  ...NOTE_THEME,
  ...EDIT_THEME,
  ...KEPT_THEME,
  ...LONE_THEME,
})

export interface PageTarget { id: string; nonce: number; focus?: boolean }

/** Where the writer is in the book: the chapter the caret is in, and the scene, if it is in one. */
export interface PagePlace { chapterId: string; sceneId: string | null }

/** A selection that only moved, to the very start of the book, from somewhere else: the browser's doing on focus, not the writer's. */
function arrivedAtStart(u: ViewUpdate, was: EditorSelection): boolean {
  return u.selectionSet && !u.docChanged && u.state.selection.main.empty && u.state.selection.main.head === 0 && !was.eq(u.state.selection)
}

export default function DraftBook({ worldId, timelineId, target, open = null, onPlace, focusSlot = null, notesSlot = null, note = null, notesFrom = null }: {
  worldId: string
  /** A note to open the Notes panel at, arriving from elsewhere — a revision task made from it. */
  note?: { id: string; nonce: number } | null
  /** An edited file just brought in: the Notes panel open at the threads it answered or resolved (round-trip-plan-3.md, T9.5). */
  notesFrom?: { importId: string; name: string; nonce: number } | null
  timelineId: string
  target: PageTarget | null
  /** The chapter open around the page, if one is. */
  open?: string | null
  /** The writer's caret has gone into a chapter other than `open`, or into another scene: the page around it follows. */
  onPlace?: (place: PagePlace) => void
  /**
   * Where the Focus button goes, if not in the page's own row: on a phone, the
   * header's, so the page does not spend a row of its height on one button.
   */
  focusSlot?: HTMLElement | null
  /** Where the Notes button goes on a phone: under the header's *Book tools*, there being no room in its row. */
  notesSlot?: HTMLElement | null
}) {
  const onPlaceRef = useRef(onPlace)
  onPlaceRef.current = onPlace
  const openRef = useRef(open)
  openRef.current = open
  /** The scene the caret last went into, so going into another is reported once. */
  const enteredScene = useRef<string | null>(null)
  /*
    Its own queries rather than the Timeline's, which default to an empty list
    while they load: these are `undefined` until they answer, and `draftBook`
    waits for all three.
  */
  /*
    On *All timelines* (`whole`), every timeline's chapters, in the book's
    order: one page for a braided book, which run 10's writer reached by
    switching tabs every chapter, 21 times.
  */
  const whole = timelineId === ALL_TIMELINES
  const chapters = useLiveQuery(
    () => (whole ? db.chapters.where('worldId').equals(worldId) : db.chapters.where('timelineId').equals(timelineId)).toArray(),
    [whole, worldId, timelineId],
  )
  const events = useLiveQuery(
    () => (whole ? db.events.where('worldId').equals(worldId) : db.events.where('timelineId').equals(timelineId)).toArray(),
    [whole, worldId, timelineId],
  )
  const timelines = useTimelines(worldId)
  const texts = useLiveQuery(() => db.sceneTexts.where('worldId').equals(worldId).toArray(), [worldId])
  const characters = useCharacters(worldId)
  const markers = useAllLocationMarkers(worldId)
  const mapLayers = useMapLayers(worldId)
  /** A place as the header writes it: with its map's name where another place shares its name (`placeLabel`). */
  const labelOf = useCallback((id: string | null) => {
    const m = id ? markers.find((x) => x.id === id) : undefined
    return m ? placeLabel(m, markers, mapLayers) : null
  }, [markers, mapLayers])
  const items = useItems(worldId)
  // For what a header draws beyond place and cast: who dies or comes back at a scene, and what changes hands there.
  const snapshots = useLiveQuery(() => db.characterSnapshots.where('worldId').equals(worldId).toArray(), [worldId])
  const placements = useLiveQuery(() => db.itemPlacements.where('worldId').equals(worldId).toArray(), [worldId])
  // What changes hands at each scene is what custody says there (Part B1).
  const custody = useWorldCustody(worldId)
  const itemStates = useLiveQuery(() => db.itemSnapshots.where('worldId').equals(worldId).toArray(), [worldId])
  const placeStates = useLiveQuery(() => db.locationSnapshots.where('worldId').equals(worldId).toArray(), [worldId])
  const facts = useLiveQuery(() => db.knowledgeFacts.where('worldId').equals(worldId).toArray(), [worldId])
  const reveals = useLiveQuery(() => db.knowledgeReveals.where('worldId').equals(worldId).toArray(), [worldId])
  const relationships = useLiveQuery(() => db.relationships.where('worldId').equals(bibleOf(worldId)).toArray(), [worldId])
  const relationStates = useLiveQuery(() => db.relationshipSnapshots.where('worldId').equals(worldId).toArray(), [worldId])
  // For the `When:` line: dates on the book's own calendar, and pins counted from the timeline's start.
  const calendar = useWorld(worldId)?.calendar ?? null
  // Each scene's own timeline's start: on *All timelines* they are not all the same.
  const offsetOf = useCallback((id: string) => timelines.find((t) => t.id === id)?.dayOffset ?? 0, [timelines])
  /*
    Each scene's header line, drawn from its records as a scene card draws it:
    never stored, so a change made anywhere — the cast panel, the setting, `@@`
    — reaches the page, and the page's line is only ever a view of the records.
  */
  /** Header lines kept as typed on an earlier visit, for naming something unknown: see `keptHeaderLines`. */
  const [remembered, setRemembered] = useState<Record<string, KeptLine>>(() => keptLines())
  // A change here is measured against the state before it in this scene's era (`recordBeforeIn`).
  const story = useStory(worldId)
  const before = useMemo(() => recordBeforeIn(story), [story])
  // Each record whole at its scene (Part B2): a fate is drawn where being alive changes, not where it is said again.
  const states = useMemo(() => (snapshots ? wholeRecords(snapshots, story) : undefined), [snapshots, story])
  const rendered = useMemo(() => {
    const ofScene = recordsPerScene(states ?? [])
    return new Map((events ?? []).map((e) => {
    const nameOf = (id: string) => characters.find((c) => c.id === id)?.name
    const fates = sceneFates(e.id, e.involvedCharacterIds, ofScene(e.id), e.mentionedCharacterIds, before)
    const names = (ids: string[]) => ids.map(nameOf).filter((n): n is string => !!n)
    const drawnItems = sceneItems(e.id, e.involvedItemIds ?? [], ofScene(e.id), placements ?? [], itemStates ?? [], before, custody)
    const placeStatus = scenePlaceStatus(e.id, e.locationMarkerId, placeStates ?? [], before)
    return [e.id, remembered[e.id]?.line ?? formatSceneHeader({
      place: labelOf(e.locationMarkerId),
      ...(placeStatus ? { placeStatus } : {}),
      // Those on the phone are on the line too, marked `:phone`.
      characters: names([...e.involvedCharacterIds, ...(e.remoteCharacterIds ?? []), ...fates.elsewhere]),
      remote: names(e.remoteCharacterIds ?? []),
      // Who dies away from the scene, which tells of it: on the line too, marked `:dead elsewhere`.
      elsewhere: names(fates.elsewhere),
      dead: names(fates.dead),
      alive: names(fates.alive),
      ...headerNames(sceneNames(e.id, characters), e.involvedCharacterIds, nameOf),
      items: headerItems(drawnItems, {
        item: (id) => items.find((i) => i.id === id)?.name,
        character: nameOf,
        place: (id) => labelOf(id) ?? undefined,
      }),
      facts: headerFacts(sceneFacts(e.id, reveals ?? [], facts ?? []), {
        fact: (id) => facts?.find((f) => f.id === id)?.title,
        character: nameOf,
      }),
      relations: headerRelations(sceneRelations(e.id, relationships ?? [], relationStates ?? []), relationships ?? [], nameOf),
      when: formatWhen({ travelDays: e.travelDays ?? null, inWorldTime: e.inWorldTime ?? null, calendar, offset: offsetOf(e.timelineId) }),
    })]
  }))
  }, [events, characters, labelOf, remembered, states, placements, custody, itemStates, placeStates, items, facts, reveals, relationships, relationStates, calendar, offsetOf, before])
  const renderedRef = useRef(rendered)
  renderedRef.current = rendered
  const book = useMemo(
    () => draftBook(chapters, events, texts, (e) => rendered.get(e.id) ?? '', whole ? (cs) => inBookChapterOrder(cs, timelines) : undefined),
    [chapters, events, texts, rendered, whole, timelines],
  )

  const bookRef = useRef(book)
  bookRef.current = book

  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const baseRef = useRef<Map<string, Held>>(new Map())
  const inFlight = useRef(new Set<string>())
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const undoHistory = useRef(new Compartment())
  /** The chapter headings' timeline chips: there on *All timelines* only. */
  const chipSlot = useRef(new Compartment())
  /**
   * A split or join being written. While `acting`, nothing is saved; until
   * `done` says the store shows it, the store is not read.
   */
  const busy = useRef<{
    acting: boolean
    /** Whether the act was written, once it has been. */
    acted: Promise<boolean>
    done: (book: DraftChapter[]) => boolean
    finish: () => void
  } | null>(null)
  /** Whether Ctrl+Z (or Ctrl+Shift+Z), once the editor has nothing to take back, goes to the journal for a split or join. */
  const structural = useRef<'undo' | 'redo' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const undo = useUndoAction(worldId)
  const redo = useRedoAction(worldId)
  const undoRef = useRef(undo)
  undoRef.current = undo
  const redoRef = useRef(redo)
  redoRef.current = redo

  /*
    Focus mode, as a scene card opens it: on the scene the caret is in, or a
    chapter's first from its heading. It writes the scene's prose itself, and
    the page takes what it wrote from the store like any other change made
    elsewhere.
  */
  const [caretScene, setCaretScene] = useState<string | null>(null)
  const caretSceneRef = useRef<string | null>(null)
  const [focus, setFocus] = useState<{ id: string; text: string } | null>(null)

  /*
    Who the prose has speaking in the caret's scene and its header does not
    name (Part D1, \`suggestCast\`): offered beneath the header, and written only
    when taken — then as if typed on the line, and applied as a line left is.
  */
  const [dismissed, setDismissed] = useState(() => dismissedIn(worldId))
  const suggestionRef = useRef<ProseSuggestion | null>(null)
  const addSuggestedRef = useRef<() => boolean>(() => false)
  const dismissSuggestedRef = useRef<() => boolean>(() => false)
  const suggestions = useRef(suggestionField({ add: () => addSuggestedRef.current(), dismiss: () => dismissSuggestedRef.current() }))
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  /*
    Ignorable scene wrap-up card: shown above the Page when the writer leaves a
    freshly drafted scene (>= 25 words) that still has no cast, setting, timing,
    or header block, without stealing focus from the editor.
  */
  const [dismissedWrapUps, setDismissedWrapUps] = useState(() => readDismissedWrapUps(worldId))
  const [wrapUpSceneId, setWrapUpSceneId] = useState<string | null>(null)
  const prevCaretSceneRef = useRef<string | null>(null)
  useEffect(() => {
    setDismissedWrapUps(readDismissedWrapUps(worldId))
    setWrapUpSceneId(null)
    prevCaretSceneRef.current = null
  }, [worldId])
  const wrapUpEvent = useMemo(
    () => (wrapUpSceneId ? events?.find((e) => e.id === wrapUpSceneId) ?? null : null),
    [wrapUpSceneId, events],
  )
  const wrapUpMarkers = useMemo(
    () => markers.map((m) => ({ id: m.id, name: labelOf(m.id) ?? m.name })),
    [markers, labelOf],
  )
  useEffect(() => {
    const prev = prevCaretSceneRef.current
    prevCaretSceneRef.current = caretScene
    if (!prev || prev === caretScene) return
    const view = viewRef.current
    const prevEvent = events?.find((e) => e.id === prev)
    if (!view || !prevEvent) return
    const headings = view.state.field(headingsField)
    const i = headings.findIndex((h) => h.kind === 'scene' && h.id === prev)
    if (i < 0) return
    const region = regionOf(view.state, i)
    if (needsSceneWrapUp({
      event: prevEvent,
      prose: region.text,
      hasHeader: region.header !== null,
      hasCastOrPlaces: characters.length > 0 || markers.length > 0,
      dismissedIds: dismissedWrapUps,
    })) {
      setWrapUpSceneId(prev)
    }
  }, [caretScene, events, characters.length, markers.length, dismissedWrapUps])
  useEffect(() => {
    if (!wrapUpSceneId) return
    if (wrapUpSceneId === caretScene || !wrapUpEvent) {
      setWrapUpSceneId(null)
      return
    }
    const view = viewRef.current
    const headings = view?.state.field(headingsField) ?? []
    const i = headings.findIndex((h) => h.kind === 'scene' && h.id === wrapUpSceneId)
    const hasHeader = view && i >= 0 ? regionOf(view.state, i).header !== null : false
    if (
      hasHeader
      || wrapUpEvent.involvedCharacterIds.length > 0
      || (wrapUpEvent.remoteCharacterIds?.length ?? 0) > 0
      || wrapUpEvent.locationMarkerId != null
      || wrapUpEvent.travelDays != null
      || wrapUpEvent.inWorldTime != null
      || dismissedWrapUps.has(wrapUpSceneId)
    ) {
      setWrapUpSceneId(null)
    }
  }, [wrapUpSceneId, caretScene, wrapUpEvent, dismissedWrapUps])

  /*
    A fact's spoiler words typed before the scene where the reader is set to
    learn it, underlined as they are typed (Part E1). Against the whole book,
    every timeline: the reveal may be in another era's chapter.
  */
  const bookEvents = useAllWorldEvents(worldId)
  const bookChapters = useWorldChapters(worldId)
  const leakInfo = useRef<LeakInfo>({ facts: [], order: () => -1, describe: () => '' })
  const leaks = useRef(leakMarks(leakInfo))

  /*
    A misspelt name (issue #705): a word one or two letters from a name the
    world has, marked, with the name offered. Measured against the shipped
    word list — a word in it is an ordinary word — and the book's own use of
    each word, from the stored prose: a word used three times is meant.
  */
  const nameSource = useNameSource(worldId)
  const spellingAccepted = useWorld(worldId)?.spellingAccepted
  const [commonWords, setCommonWords] = useState<Readonly<Record<string, number>> | null>(null)
  useEffect(() => { let live = true; void loadBaseline().then((b) => { if (live) setCommonWords(b.words) }); return () => { live = false } }, [])
  const nameInfo = useRef<NameInfo>({ check: [], known: new Set(), isCommon: () => true, used: () => 0, keep: () => {} })
  const names = useRef(nameMarks(nameInfo))

  /*
    Notes on the prose (editorial-plan.md, R1): each open note's words marked
    on the page, and every note listed in the panel beside it. A note is placed
    against the book as stored, every timeline, to say where its words have
    gone; the marks place it again as the page is typed in.
  */
  const notes = useProseNotes(worldId)
  const worldTexts = useWorldSceneTexts(worldId)
  const notePlaces = useMemo(() => placeNotes(notes, worldTexts.map((t) => ({ eventId: t.eventId, text: t.text }))), [notes, worldTexts])
  const [notesOpen, setNotesOpen] = useState(false)
  // The caret's scene's research (#700), in the column the Notes panel takes: one of the two at a time.
  const [researchOpen, setResearchOpen] = useState(false)
  const [noteDraft, setNoteDraft] = useState<{ anchor: NoteAnchor; sceneTitle: string } | null>(null)
  const [focusedNote, setFocusedNote] = useState<string | null>(null)
  // Arriving for a note: the panel open at it. The page goes to its scene as any arrival does (`target`).
  useEffect(() => {
    if (!note) return
    setNotesOpen(true)
    setFocusedNote(note.id)
  }, [note])
  useEffect(() => {
    if (!notesFrom) return
    setNotesOpen(true)
    setFocusedNote(null)
  }, [notesFrom])
  /** Whether there are words chosen on the page, for the Add note button. */
  const [hasSelection, setHasSelection] = useState(false)
  const noteInfo = useRef<NoteMarkInfo>({ notes: [], foundIn: new Map(), open: () => {} })
  const notesExt = useRef(noteMarks(noteInfo))
  const addNoteRef = useRef<() => boolean>(() => false)
  const notesWide = useMediaQuery(WIDE)
  /** On tablets (>= 768px) the binder is a sheet, so Notes/Research can sit beside the editor without clipping prose. */
  const notesBeside = useMediaQuery('(min-width: 768px)')
  /*
    Beside the Page, Notes or Research takes the binder's column while it is
    open (UX-2-19): binder, list, page and panel at 1280 left the prose 364px.
    The binder's button brings the binder back by closing them, so the store's
    word is followed both ways.
  */
  const setPageAside = useAppStore((st) => st.setPageAside)
  const aside = (notesOpen || researchOpen) && notesWide
  // The page's own word — a panel closed, or the window narrowed — is not the binder asking for its column.
  const ownAside = useRef(false)
  useEffect(() => { ownAside.current = true; setPageAside(aside); ownAside.current = false }, [aside, setPageAside])
  useEffect(() => () => setPageAside(false), [setPageAside])
  useEffect(() => useAppStore.subscribe((st, prev) => {
    if (prev.pageAside && !st.pageAside && !ownAside.current) { setNotesOpen(false); setResearchOpen(false); setNoteDraft(null) }
  }), [])

  /* An editor's changes (R4), marked where they would go; one clicked opens them to be decided. */
  const editorChanges = useEditSuggestions(worldId)
  const [changeOpen, setChangeOpen] = useState<string | null>(null)
  const editInfo = useRef<EditMarkInfo>({ suggestions: [], open: () => {} })
  const editsExt = useRef(editMarks(editInfo))
  useEffect(() => {
    editInfo.current = { suggestions: editorChanges, open: setChangeOpen }
    viewRef.current?.dispatch({ effects: redrawEdits.of(null) })
  }, [editorChanges])
  const showSuggestionRef = useRef<() => void>(() => {})
  /** Soon, not at every keystroke: the prose is read again each time. */
  const scheduleSuggestion = useRef(() => {
    if (suggestTimer.current) clearTimeout(suggestTimer.current)
    suggestTimer.current = setTimeout(() => showSuggestionRef.current(), 300)
  })

  /*
    "@" names a character, an item or a place, as in a scene card's draft: the
    same rows, the same keys, the same records written (`recordMention`). The
    name is put in the prose and the record against the scene it is typed in.
  */
  const candidates = useMemo<MentionCandidate[]>(() => [
    ...characters.map((c) => ({ id: c.id, kind: 'character' as const, name: c.name, aliases: proseAliases(c) })),
    ...items.map((i) => ({ id: i.id, kind: 'item' as const, name: i.name })),
    ...markers.map((m) => ({ id: m.id, kind: 'location' as const, name: m.name })),
  ], [characters, items, markers])
  // Read from the editor's keys and updates, which are made once.
  const candidatesRef = useRef(candidates)
  candidatesRef.current = candidates
  // Never on stage (issue #702, D-5): `@@` says who is here, so it does not offer them; `@` still names them.
  const offStage = useMemo(() => new Set(characters.filter((c) => c.offStage).map((c) => c.id)), [characters])
  const offStageRef = useRef(offStage)
  offStageRef.current = offStage
  const placesRef = useRef({ markers, mapLayers })
  placesRef.current = { markers, mapLayers }
  const itemsRef = useRef(items)
  itemsRef.current = items
  const castRef = useRef(characters)
  /** Where the space after a name just picked is, while the writer has not moved on from it. */
  const autoSpaceRef = useRef<number | null>(null)
  /** The selection the page had when focus arrived other than by a pointer: see `arrivedAtStart`. */
  const arrivedRef = useRef<EditorSelection | null>(null)
  castRef.current = characters
  /** Scenes whose header line names somebody this world has not got: kept as typed, so the spelling can be fixed. */
  const keptHeaders = useRef(new Set<string>(Object.keys(remembered)))
  /**
   * Scenes whose header line has just been applied, with each one's line as the
   * records drew it then: until the records change, the page's line is newer
   * than theirs, and bringing it into step would take back what was typed.
   */
  const settling = useRef(new Map<string, { was: string; at: number }>())
  const applying = useRef(new Map<string, Promise<void>>())
  /**
   * The header block the caret is in, and the line it is on. A block's last
   * line is still the block, so going down off a line of it lands in it, and
   * the page waits; once the caret is out — however it left — the page catches
   * up with the records.
   */
  const caretIn = useRef<{ line: number; header: string | null }>({ line: -1, header: null })
  const [headerWarning, setHeaderWarning] = useState<{ sceneId: string; unknown: KeptLine['unknown'] } | null>(null)
  /** Whoever the picker has made, each asked for the other names they go by: see `NewCharacterNames`. */
  const [newCharacters, setNewCharacters] = usePendingNames(`world:${worldId}`)
  /** The place the warning is about, when it is about one: what its *Create* button makes, and for which scene. */
  const [headerPlace, setHeaderPlace] = useState<{ sceneId: string; name: string; names: string[] } | null>(null)
  /*
    The scenes whose header waits on a name the world has not got, all of
    them (round-trip-plan.md, T4). The note speaks for one at a time; these
    are marked on the page, and offered in turn as each is settled, and all at
    once by *Create all*. Before, a paste's other waiting scenes were found
    again only on the next visit (writer run 2026-11-09, W-A).
  */
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set())
  const waitingRef = useRef<ReadonlySet<string>>(waiting)
  const headerWarningRef = useRef(headerWarning)
  headerWarningRef.current = headerWarning
  const keptExt = useRef(keptHeaderMarks(waitingRef))
  /*
    A single Enter in prose, marked where it will be joined, and said once
    (round-trip-plan-3.md, T12.1, D-11): the first time the writer types on
    after one, the page says what it is and what to press. Once per device,
    remembered where the browser lets it be; else once per visit.
  */
  const lineEndExt = useRef(lineEndMarks())
  const [oneEnter, setOneEnter] = useState(false)
  const oneEnterSaid = useRef(saidOneEnter())
  useEffect(() => {
    waitingRef.current = waiting
    viewRef.current?.dispatch({ effects: redrawKept.of(null) })
  }, [waiting])
  /*
    What Create all will make, planned again for each waiting header against
    the records as they are: its button names the people before the click
    (round-trip-plan-4.md, T21.1, D-15).
  */
  const [createAll, setCreateAll] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void (async () => {
      const unknowns: Array<KeptLine['unknown']> = []
      for (const id of waiting) {
        const kept = keptLine(id)
        const event = kept ? await db.events.get(id) : undefined
        if (kept && event) unknowns.push((await planHeaderFromStore(worldId, id, kept.line, event)).unknown)
      }
      if (live) setCreateAll(createAllLabel(toMake(unknowns)))
    })()
    return () => { live = false }
  }, [waiting, worldId])
  type PageMention = NonNullable<ReturnType<typeof mentionAt>>
  const [mention, setMention] = useState<PageMention | null>(null)
  const mentionRef = useRef<PageMention | null>(null)
  const [highlight, setHighlight] = useState(0)
  const highlightRef = useRef(0)

  /**
   * Whether something typed has not been written yet. The page said nothing
   * about it — the word count was the only thing that moved — so a writer had no
   * way to know the last second of typing was still only on screen.
   */
  const [unsaved, setUnsaved] = useState(false)

  /** Every write started and not yet landed, as one promise. */
  const landing = useRef<Promise<unknown>>(Promise.resolve())

  /**
   * What the page owes the store and has set going, by id — a save's writes,
   * and what a split or join being written owed before it (`restructure`):
   * kept where a closing page can still write it (`stashOwed`) until it lands.
   * The base moves when a write starts, so a page closing then no longer counts
   * it as owed, and a write a closing page has set going does not always
   * finish: the close-anywhere soak lost typing on 3 of 200 reloads, each
   * within 50 ms of the save's timer.
   */
  const unlanded = useRef(new Map<string, Write>())
  /** Ids a split or join being written will settle: what the page shows of them is not owed until it has (`restructure`). */
  const acting = useRef(new Set<string>())

  /** Keep what is owed — every write set going and not landed, and `pending` — where a closing page can still write it. */
  function stashOwed(pending: readonly Write[] = []) {
    const all = new Map(unlanded.current)
    for (const w of pending) {
      const was = all.get(w.id)
      all.set(w.id, { ...w, title: w.title ?? was?.title, text: w.text ?? was?.text })
    }
    const owed = [...all.values()]
    // Nothing owed here, and what is kept is another world's: that is that page's to forget.
    if (owed.length === 0 && readUnsaved()?.worldId !== worldId) return
    stashUnsaved({
      worldId,
      scenes: Object.fromEntries(owed.flatMap((w) => (w.kind === 'scene' && w.text !== undefined ? [[w.id, w.text]] : []))),
      sceneTitles: Object.fromEntries(owed.flatMap((w) => (w.kind === 'scene' && w.title !== undefined ? [[w.id, w.title]] : []))),
      chapterTitles: Object.fromEntries(owed.flatMap((w) => (w.kind === 'chapter' && w.title !== undefined ? [[w.id, w.title]] : []))),
    })
  }

  const stashOwedRef = useRef(stashOwed)
  stashOwedRef.current = stashOwed

  /** Write every heading whose `shown` value differs from what the page knows the records to say. */
  async function write(shown: Map<string, Held>) {
    const writes = pendingWrites(baseRef.current, shown)
    // The base moves before the writes start, and the ids stay in flight until
    // each lands: see `planSync` for what reading the store in between would do.
    const before = new Map(baseRef.current)
    const going = new Map<string, Write>()
    for (const w of writes) {
      inFlight.current.add(w.id)
      baseRef.current = afterWrite(baseRef.current, w)
      const was = unlanded.current.get(w.id)
      const owed: Write = { ...w, title: w.title ?? was?.title, text: w.text ?? was?.text }
      unlanded.current.set(w.id, owed)
      going.set(w.id, owed)
    }
    // Before the first write is awaited: this may be the page closing.
    if (writes.length) stashOwed()
    const landed = Promise.all(writes.map(async (w) => {
      try {
        if (w.kind === 'chapter') await updateChapter(w.id, { title: w.title ?? '' })
        else {
          if (w.title !== undefined) await updateEvent(w.id, { title: w.title })
          if (w.text !== undefined) await setSceneText(worldId, w.id, w.text)
        }
      } catch (err) {
        // Not written, so not known to the store: back to owing it, and the next save tries again.
        const was = before.get(w.id)
        if (was) baseRef.current = new Map(baseRef.current).set(w.id, was)
        console.error('Page view: a write failed', err)
      } finally {
        inFlight.current.delete(w.id)
        // Landed, unless a later write of it has been set going since: that one is still owed.
        if (unlanded.current.get(w.id) === going.get(w.id)) unlanded.current.delete(w.id)
      }
    }))
    landing.current = Promise.all([landing.current, landed])
    await landed
  }

  /** What a save asked for while a split or join was being written, for when it has been. */
  const owedAfterAct = useRef<Map<string, Held> | null>(null)

  async function save() {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    const view = viewRef.current
    if (!view) return
    // Read now: this may be the page closing, and the editor is gone once it has.
    const shown = shownValues(draftSegments(view.state))
    if (busy.current?.acting) { owedAfterAct.current = shown; return }
    await write(shown)
    // Saved, unless more was typed while it was being written: that has its own timer.
    if (!saveTimer.current) {
      setUnsaved(false)
      // Written after all, so nothing is owed for the next start to write — but what is still being written.
      stashOwed()
    }
  }
  const saveRef = useRef(save)
  saveRef.current = save
  // A sprint ending, pausing or stopping: what is typed and not saved, saved now, and what is being written, landed (issue #706, D-5).
  useSaveNow(() => (saveTimer.current ? saveRef.current() : landing.current))

  /** Something on the page is not in the store yet: saved after a pause, or when the page is left. */
  function oweSave() {
    setUnsaved(true)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => { void saveRef.current() }, AUTOSAVE_MS)
  }

  /** Start the editor's own history again: see the note at the top. */
  function forgetHistory(view: EditorView) {
    view.dispatch({ effects: undoHistory.current.reconfigure([]) })
    view.dispatch({ effects: undoHistory.current.reconfigure(history()) })
  }

  /**
   * Write a split or a join the page already shows. `owed` is every heading as
   * it is to be saved first — the ones the act touches as they were just
   * before it, so undo puts back what the writer had. `settle` is what the act
   * leaves each of them holding (`null`: gone). `before` is what the page owed
   * of them before the act — kept for a closing page until the act is
   * written — and `heading` the line it makes (`owedHeadings`).
   */
  async function restructure(opts: {
    owed: Map<string, Held>
    settle: Map<string, Held | null>
    act: () => Promise<boolean>
    before?: readonly Write[]
    heading?: string
  }) {
    const view = viewRef.current
    if (!view || busy.current) return
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    // The store shows the act once it holds what the act leaves, in the shape the page has.
    const done = (book: DraftChapter[]) => {
      const stored = storedValues(book)
      for (const [id, held] of opts.settle) {
        const now = stored.get(id)
        if (held ? !now || !sameText(now.text, held.text) : now) return false
      }
      return sameShape(stored, shownValues(draftSegments(view.state)))
    }
    let settle: (acted: boolean) => void = () => {}
    const mine = { acting: true, acted: new Promise<boolean>((resolve) => { settle = resolve }), done, finish: () => {} }
    busy.current = mine
    /*
      Until the act is written, what a closing page keeps of the headings it
      settles is what the page owed of them before it: the page already shows
      the act, which the store does not have yet — kept, a join's prose came
      back in both scenes, and a split's tail with no scene to hold it.
    */
    for (const id of opts.settle.keys()) acting.current.add(id)
    const kept = new Map<string, Write>()
    for (const w of opts.before ?? []) {
      const was = unlanded.current.get(w.id)
      const k: Write = { ...w, title: w.title ?? was?.title, text: w.text ?? was?.text }
      unlanded.current.set(w.id, k)
      kept.set(w.id, k)
    }
    if (kept.size) stashOwed()
    // The act is the last thing the writer did from the moment they did it: a
    // Ctrl+Z pressed while it is still being written waits for it, then takes it back.
    structural.current = 'undo'
    let acted = false
    try {
      await write(opts.owed)
      acted = await opts.act()
    } catch (err) {
      console.error('Page view: a split or join failed', err)
    }
    settle(acted)
    const base = new Map(baseRef.current)
    if (acted) {
      for (const [id, held] of opts.settle) { if (held) base.set(id, held); else base.delete(id) }
    } else {
      // Not written: the page is showing something the store does not hold, and the store's is kept.
      const shown = shownValues(draftSegments(view.state))
      for (const id of opts.settle.keys()) { const here = shown.get(id); if (here) base.set(id, here); else base.delete(id) }
    }
    baseRef.current = base
    // Written, or not to be: either way nothing of it is owed now but what the page shows.
    for (const [id, k] of kept) if (unlanded.current.get(id) === k) unlanded.current.delete(id)
    for (const id of opts.settle.keys()) acting.current.delete(id)
    if (opts.heading) paidHeadings(worldId, [opts.heading])
    stashOwed()
    mine.acting = false
    if (!acted && structural.current === 'undo') structural.current = null
    // Anything typed while the act was written is owed now — from the page, or
    // from the save that asked while the page was closing.
    const later = owedAfterAct.current
    owedAfterAct.current = null
    const open = viewRef.current
    if (open) void saveRef.current()
    else if (later) void write(later)
    mine.finish = () => {
      if (busy.current !== mine) return
      busy.current = null
      syncRef.current()
      revisitLeft()
    }
    // The store has shown the act by the time it returns in every split and join
    // the page spec made when this was written (14 of 14, measured); this waits
    // in case it has not, and stops waiting in the end.
    const current = bookRef.current
    if (!acted || (current && done(current))) { mine.finish(); return }
    setTimeout(mine.finish, 3000)
  }

  /**
    Lines the writer left while a split or join was still being written. Leaving
    a line is when a heading typed on it is made, or a mark that never became
    one is taken away; while the page is busy neither can happen, and nothing
    came back for them — a `#` left under a new chapter's heading stayed there,
    and a `## Title` typed under it stayed a line of text. So they are kept,
    mapped through what is typed meanwhile, and looked at once the page is free.
  */
  const leftWhileBusy = useRef<number[]>([])
  /** What the headings of a paste have made so far, said once they all have: see the paste in the update listener. */
  const pasteMade = useRef<{ scenes: number; chapters: number; atEnd: boolean } | null>(null)
  function revisitLeft() {
    const view = viewRef.current
    if (!view || busy.current) return
    if (leftWhileBusy.current.length === 0) {
      if (pasteMade.current) void applyPastedHeaders()
      sayPasteMade()
      return
    }
    const caretLine = view.state.doc.lineAt(view.state.selection.main.head).from
    // From the bottom up, so taking a line away leaves the positions above it where they were.
    const lines = [...new Set(leftWhileBusy.current.filter((at) => at <= view.state.doc.length).map((at) => view.state.doc.lineAt(at).from))]
      .sort((a, b) => b - a)
    leftWhileBusy.current = []
    /*
      A scene's header line left while the act was written — the line under a
      title just typed, written before the scene was — is applied as leaving it
      would have, once nothing is being written. It stayed a line of prose,
      never applied (the writer's S-1, round-trip-plan-4.md T21.3, S9: typed
      at once it was kept as prose four times in four; 2.5 seconds later, applied).
    */
    const headers: number[] = []
    for (let k = 0; k < lines.length; k++) {
      if (lines[k] === caretLine) continue
      const typed = typedHeading(view.state, lines[k])
      if (!typed) { headers.push(lines[k]); continue }
      if (typed.kind === 'stray') { make(typed, lines[k], false); continue }
      // A heading is an act of its own, and the page is busy again until it is written: the rest wait for that.
      leftWhileBusy.current = [...headers, ...lines.slice(k + 1)]
      if (pasteMade.current) pasteMade.current[typed.kind === 'chapter' ? 'chapters' : 'scenes']++
      make(typed, lines[k], false, { pasted: !!pasteMade.current, atEnd: pasteMade.current?.atEnd })
      return
    }
    for (const id of new Set(headers.map((at) => (firstLineOf(view.state, at) ?? headerOf(view.state, at))?.id))) if (id) void applyHeader(id)
    if (pasteMade.current) void applyPastedHeaders()
    sayPasteMade()
  }

  /*
    A pasted scene's header — the `[ … ]` line, or the block, under its `## ` —
    is read once every heading of the paste is made, as leaving it would read
    it: one at a time, since each is its own write. Before writer run 9 it
    stayed a line of prose under a header carried from the scene the paste
    landed in, and all 27 of that book's scenes had to be put right by hand.
  */
  const pastedScenes = useRef<string[]>([])
  async function applyPastedHeaders() {
    /*
      In the order of the page, not the order they were made, which is from the
      bottom up. Each header is planned against what is recorded when it is
      read: read bottom-up, a later scene's hand-off was undone by an earlier
      one's, and the item ended in two hands (writer run 11).
    */
    const order = new Map((viewRef.current?.state.field(headingsField) ?? []).map((h, i) => [h.id, i]))
    const ids = [...pastedScenes.current].sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity))
    pastedScenes.current = []
    const waiting: string[] = []
    for (const id of ids) {
      const view = viewRef.current
      if (!view) return
      const headings = view.state.field(headingsField)
      const i = headings.findIndex((h) => h.id === id)
      if (i < 0 || !sceneRegion(view.state.doc, headings, i, new Set([id])).header) continue
      await applyHeader(id)
      if (keptHeaders.current.has(id)) waiting.push((await db.events.get(id))?.title || 'Untitled scene')
    }
    // Beside what the paste made, as the note under it is: see `keptByPaste`.
    const more = keptByPaste(waiting)
    if (more) setNotice((n) => (n ? `${n} ${more}` : more))
  }

  /*
    Each heading a paste made is a step of its own for Undo, as it would be
    typed, so a paste of ten scenes takes ten Undos to take back. Said, once
    the last is made, rather than found out.
  */
  function sayPasteMade() {
    const made = pasteMade.current
    if (!made) return
    pasteMade.current = null
    const parts = [
      ...(made.scenes ? [`${made.scenes} ${made.scenes === 1 ? 'scene' : 'scenes'}`] : []),
      ...(made.chapters ? [`${made.chapters} ${made.chapters === 1 ? 'chapter' : 'chapters'}`] : []),
    ]
    if (parts.length === 0) return
    const many = made.scenes + made.chapters > 1
    setNotice(`The pasted headings made ${parts.join(' and ')}.${many ? ' Undo takes them back one at a time.' : ''}`)
  }

  /** Put the caret where the writer goes on under heading `id`. */
  function caretUnder(view: EditorView, id: string) {
    const headings = view.state.field(headingsField)
    const i = headings.findIndex((h) => h.id === id)
    if (i < 0) return
    view.dispatch({ ...toProse(view.state, i), scrollIntoView: true, userEvent: 'select' })
  }

  /*
    A pasted scene's header block is its header from the step that makes the
    scene. It used to stay a block of prose until every heading of the paste
    was made and its turn came to be read, one scene at a time, and the
    scene's text was written with it. Close the page before then — every
    script a writer drives the app with ends by closing its browser — and the
    block stayed prose for good, recording nothing: Part 6's app book A1
    reported it in about thirty scenes (`docs/records/run-10-part-6-attempt-1.md`).
    Now the block is drawn as
    the header at once, and remembered as a line the page has not read yet
    (`keptHeaderLines`), which a reload draws as the header and reads.
  */
  function holdPastedHeader(state: EditorState, spec: TransactionSpec, id: string): TransactionSpec {
    const next = state.update(spec).state
    const headings = next.field(headingsField)
    const i = headings.findIndex((h) => h.id === id)
    const header = i < 0 ? null : sceneRegion(next.doc, headings, i, new Set([id])).header
    if (!header) return spec
    rememberHeader(id, header)
    const effects = spec.effects === undefined ? [] : Array.isArray(spec.effects) ? spec.effects : [spec.effects]
    return { ...spec, effects: [...effects, showHeader.of(id)] }
  }
  function rememberHeader(id: string, header: string) {
    keptHeaders.current.add(id)
    keepLine(id, { line: header, unknown: { names: [], place: null } })
  }

  /** Make what a typed heading asks for: see `typedHeading`. */
  function make(typed: Typed, at: number, caretAfter: boolean, opts: { pasted?: boolean; atEnd?: boolean } = {}) {
    const view = viewRef.current
    if (!view) return
    if (typed.kind === 'stray') {
      view.dispatch(clearLine(view.state, at))
      setNotice(REFUSALS['chapter-text'])
      return
    }
    const owed = shownValues(draftSegments(view.state))
    // What is owed before the line is made, the line still in it: what a page closed before the act is written keeps.
    const before = pendingWrites(baseRef.current, owed)
    const heading = view.state.doc.lineAt(at).text
    oweHeadings(worldId, [heading], { pasted: !!opts.pasted, atEnd: opts.atEnd })
    const settle = new Map<string, Held | null>()
    let spec: TransactionSpec
    let act: () => Promise<boolean>
    let goTo: string
    if (typed.kind === 'first-scene') {
      const id = generateId()
      spec = lineToHeading(view.state, at, { id, kind: 'scene' })
      if (opts.pasted) spec = holdPastedHeader(view.state, spec, id)
      /*
        What will be under the heading is the new scene's from the start, and
        written with it. Settled as '', the page then saved that prose as an
        ordinary edit, the store never showed the act as the page expected,
        and every scene a paste made under an empty chapter waited out the
        three seconds below. A reload in that time lost what was still above
        them: the first scene and its prose, writer run 11's W-1.
      */
      const text = shownValues(draftSegments(view.state.update(spec).state)).get(id)?.text ?? ''
      settle.set(id, { kind: 'scene', title: typed.title, text })
      // One write, the scene and its prose: a page closed between two left the scene made and its prose nowhere.
      act = () => inOneWrite(async () => {
        if (!(await createEventAt(typed.chapterId, 0, typed.title, { id }))) return false
        if (text) await setSceneText(worldId, id, text)
        return true
      })
      goTo = id
      if (opts.pasted) pastedScenes.current.push(id)
    } else {
      /*
        The scene the line was typed in is saved without it first, so undo puts
        back the prose it had — by the act, in its one write: saved before it,
        a page closed in between kept the scene without the line and with all
        that was to go under it, a pasted header block and all, as its prose.
      */
      const cut = typed.cut
      const { head, tail } = cut ? splitProse(cut.prose, cut.at) : { head: '', tail: '' }
      const was = cut ? owed.get(cut.sceneId) : undefined
      if (cut && was) {
        owed.delete(cut.sceneId)
        settle.set(cut.sceneId, { ...was, text: head })
      }
      const first = cut && was ? () => setSceneText(worldId, cut.sceneId, cut.prose) : async () => {}
      const id = generateId()
      if (typed.kind === 'split') {
        spec = lineToHeading(view.state, at, { id, kind: 'scene' })
        const held = opts.pasted ? holdPastedHeader(view.state, spec, id) : spec
        // With its header held, the new scene's prose is what is under the block, not the block and all.
        const text = held === spec ? tail : shownValues(draftSegments(view.state.update(held).state)).get(id)?.text ?? ''
        spec = held
        settle.set(id, { kind: 'scene', title: typed.title, text })
        // Pasted, what follows the heading is new writing, not the rest of the scene it landed in: it carries nothing from it.
        // The new scene's prose as the page has it, written by the split: written after it, a page closed between kept the block in the prose.
        act = () => inOneWrite(async () => {
          await first()
          return !!(await splitScene(typed.cut.sceneId, typed.cut.at, typed.title, { id, carry: !opts.pasted, ...(text !== tail ? { prose: text } : {}) }))
        })
        goTo = id
        if (opts.pasted) pastedScenes.current.push(id)
      } else {
        const rest = cut?.tail ? { id: generateId(), title: cut.sceneTitle } : undefined
        spec = lineToHeading(view.state, at, { id, kind: 'chapter' }, rest)
        settle.set(id, { kind: 'chapter', title: typed.title, text: '' })
        if (rest) settle.set(rest.id, { kind: 'scene', title: rest.title, text: tail })
        act = () => inOneWrite(async () => {
          await first()
          return !!(await startChapter({
            chapterId: typed.chapterId, afterSceneId: cut?.sceneId ?? null, title: typed.title, id,
            split: rest && cut ? { at: cut.at, id: rest.id } : undefined,
            // Pasted, the scenes after the heading are the paste's own, made first: whether it ends the timeline is the paste's to say.
            ...(opts.pasted ? { atTimelineEnd: !!opts.atEnd } : {}),
            // On All timelines it goes after the chapter it was typed in, whichever timeline comes next.
            ...(whole ? { inBook: true } : {}),
          }))
        })
        goTo = rest?.id ?? id
      }
    }
    view.dispatch(spec)
    forgetHistory(view)
    if (caretAfter) caretUnder(view, goTo)
    void restructure({ owed, settle, act, before: before.filter((w) => settle.has(w.id)), heading })
  }

  function join(j: Join, before: EditorState, seam: number, changes: ChangeDesc) {
    const view = viewRef.current
    if (!view) return
    // The joined scene's header line first: left where it was, it would be read as the prose it joined.
    const header = j.kind === 'scene' ? joinedHeaderSpec(before, changes, j.id) : null
    if (header) {
      const tr = view.state.update(header)
      view.dispatch(tr)
      seam = tr.changes.mapPos(seam, -1)
    }
    // Joined by taking its ## away: its title stays, as a line — with one paragraph break under it, not the gap its header line left.
    if (j.title) {
      const tidy = joinSpec(view.state, view.state.doc.lineAt(seam).to)
      if (tidy) view.dispatch(tidy)
    }
    const spec = joinSpec(view.state, seam)
    const owed = shownValues(draftSegments(view.state))
    const into = owed.get(j.into)
    if (!into) return
    const was = shownValues(draftSegments(before))
    for (const id of [j.into, j.id]) { const v = was.get(id); if (v) owed.set(id, v) }
    const settle = new Map<string, Held | null>([[j.id, null]])
    let act: () => Promise<boolean>
    if (j.kind === 'scene') {
      const prose = joinedProse(view.state, j.into, seam)
      settle.set(j.into, { ...into, text: prose })
      act = () => joinWithNext(j.into, { prose })
    } else {
      /*
        Joined by taking its # away: its title is the last line of the chapter
        before's last scene — written by the join, so its undo takes it back,
        and owed as it was before it.
      */
      const headings = before.field(headingsField)
      const last = j.title ? headings[headings.findIndex((h) => h.id === j.id) - 1] : undefined
      const held = last && was.get(last.id)
      if (last && held) {
        const text = joinedProse(view.state, last.id, seam)
        owed.set(last.id, held)
        settle.set(last.id, { ...held, text })
        act = () => joinChapterToPrevious(j.id, { prose: { eventId: last.id, text }, inBook: whole })
      } else {
        act = () => joinChapterToPrevious(j.id, { inBook: whole })
      }
    }
    if (spec) view.dispatch(spec)
    forgetHistory(view)
    void restructure({ owed, settle, act })
  }

  /**
   * Bring the header lines into step with the records — except the one the
   * caret is on, which the writer may be typing, and any kept as typed.
   */
  function syncHeaders() {
    const view = viewRef.current
    if (!view || busy.current) return
    const spec = headerSyncSpec(view.state, renderedRef.current, headersNotToTouch(view))
    if (spec) view.dispatch(spec)
  }

  /** The scenes whose header line is the writer's for now, not the records': see `syncHeaders`. */
  function headersNotToTouch(view: EditorView): Set<string> {
    const skip = new Set(keptHeaders.current)
    /*
      Nor a scene whose header is being applied: what is on its line is what
      the apply is reading, and the records it is about may not be written yet.
      Records arriving meanwhile from something else — the person just made
      from the picker on that line — drew the line over from them, and a place
      typed on it went before it could be kept, so creating that place from the
      note set nothing — the headerPickerRun4 spec failed so under load, six
      times in eight. With `headerSyncSpec`'s own guard, it held 32 in 32.
    */
    for (const id of applying.current.keys()) skip.add(id)
    for (const [id, { was, at }] of settling.current) {
      if ((renderedRef.current.get(id) ?? '') === was && Date.now() - at < 3000) skip.add(id)
      else settling.current.delete(id)
    }
    const at = view.state.doc.lineAt(view.state.selection.main.head).from
    // The caret's own block too, while a line of it is mid-word and it does not read as a header: see `openBlockOf`.
    const here = firstLineOf(view.state, at) ?? headerOf(view.state, at) ?? openBlockOf(view.state, at)
    if (here) skip.add(here.id)
    return skip
  }

  /**
   * Scene `id`'s first line has been left: make the records say what its
   * header line says, as a scene card does when its box is left. A line that
   * does not read as a header changes nothing — deleting it clears the screen,
   * not the cast — and the records' own line comes back. One that names
   * somebody this world has not got is kept as typed, and said.
   */
  function applyHeader(id: string): Promise<void> {
    const view = viewRef.current
    if (!view || busy.current) return Promise.resolve()
    const headings = view.state.field(headingsField)
    const i = headings.findIndex((h) => h.id === id)
    if (i < 0) return Promise.resolve()
    let { header } = sceneRegion(view.state.doc, headings, i, new Set([id]))
    // Words typed in front of its `[`: the scene's first paragraph, and the header still a header (`typedBeforeHeader`).
    const moved = header ? null : typedBeforeHeader(view.state, i)
    if (moved) {
      view.dispatch(moved)
      oweSave()
      header = sceneRegion(view.state.doc, view.state.field(headingsField), i, new Set([id])).header
    }
    if (!header) { forgetKept(id); syncHeaders(); return Promise.resolve() }
    if (!view.state.field(headerScenes).has(id)) {
      view.dispatch({ effects: showHeader.of(id) })
      /*
        The block is the header now, not the scene's first lines of prose — and
        the page's text did not change, so nothing else says there is something
        to save. Owed like typing: before writer run 10, a page left a few
        seconds after a paste kept the block in the scene's stored text, and
        the header showed twice on the next visit, the copy going into the export.
      */
      oweSave()
    }
    // Before anything is awaited: the page catches up with the records straight after this starts.
    settling.current.set(id, { was: renderedRef.current.get(id) ?? '', at: Date.now() })
    /*
      And remembered, until what it says is written (`applyHeaderNow` forgets
      it then). Leaving the line starts writes that a closing page does not wait
      for, and the line was kept only while the caret was on it: a hand-off
      typed and left a moment before a reload was neither written nor kept, and
      the scene came back saying what it had before (the close-anywhere
      harness, next-plan.md Part A). Remembered, it is read again on opening.
    */
    rememberHeader(id, header)
    /*
      One at a time for a scene, each with the line as it was when it was left:
      leaving a line can start a second apply while the first is still writing,
      and two that each found somebody unrecorded here would each record them —
      two states for one person at one scene.
    */
    const before = applying.current.get(id) ?? Promise.resolve()
    const next: Promise<void> = before.then(() => applyHeaderNow(id, header, () => applying.current.get(id) !== next))
    applying.current.set(id, next)
    // Applied: the page catches up with the records it skipped meanwhile.
    void next.finally(() => {
      if (applying.current.get(id) === next) { applying.current.delete(id); syncHeaders() }
      /*
        After the page has caught up: redrawing a header is a change to the
        page, and a change clears the notice. Beside what is said already, as
        the kept headers' line is (\`keptByPaste\`): set on its own, it took the
        place of what a paste had made (round-trip-plan-3.md, T13, S5).
      */
      if (owedNotice.current) {
        const owed = owedNotice.current
        owedNotice.current = null
        setNotice((n) => (n && !n.includes(owed) ? `${n} ${owed}` : owed))
      }
    })
    return next
  }
  /** A notice an apply has to give once the page has caught up with it: see `applyHeader`. */
  const owedNotice = useRef<string | null>(null)
  /** `queued`: another apply of this scene is waiting, with a newer line — this one does not hand the line back. */
  async function applyHeaderNow(id: string, header: string, queued: () => boolean) {
    const event = await db.events.get(id)
    if (!event) { if (!queued()) { settling.current.delete(id); forgetKept(id) } return }
    const plan = await planHeaderFromStore(worldId, id, header, event)
    const clean = planIsClean(plan)
    if (!clean) {
      keptHeaders.current.add(id)
      keepLine(id, { line: header, unknown: plan.unknown })
      setWaiting((all) => (all.has(id) ? all : new Set([...all, id])))
      setHeaderWarning({ sceneId: id, unknown: plan.unknown })
      setHeaderPlace(plan.unknown.place ? { sceneId: id, name: plan.unknown.place, names: plan.unknown.names } : null)
    }
    // A change reaches the line through the records; with none, the line is put as the records draw it.
    const itemList = plan.items.involvedItemIds
    if (plan.update || itemList || plan.time) await updateEvent(id, { ...plan.update, ...(itemList ? { involvedItemIds: itemList } : {}), ...plan.time })
    // The header says where and who: the cast is recorded there. Before the fates, so a death here is at the scene's place.
    await placeCastAtScene(worldId, id, plan.update?.involvedCharacterIds ?? event.involvedCharacterIds, plan.update ? plan.update.locationMarkerId : event.locationMarkerId, event.locationMarkerId)
    if (plan.fates.length) await recordFates(worldId, id, plan.fates)
    const itemWrites = plan.items.give.length + plan.items.put.length + plan.items.takeBack.length + plan.items.unput.length + plan.items.condition.length + plan.items.uncondition.length
    if (itemWrites) await recordItemChanges(worldId, id, plan.items)
    const f = plan.facts
    const factWrites = factPlanWrites(f)
    if (factWrites) {
      const { filedAt } = await recordFactChanges(worldId, id, plan.facts)
      if (filedAt) owedNotice.current = knownBeforeNote((await db.events.get(filedAt))?.title)
    }
    const r = plan.relations
    const relationWrites = r.create.length + r.relabel.length + r.state.length + r.unstate.length
    if (relationWrites) await recordRelationshipChanges(worldId, id, plan.relations)
    const statusWrites = plan.placeStatus.set || plan.placeStatus.unset
    if (statusWrites) await recordPlaceStatus(worldId, id, plan.placeStatus)
    const nameWrites = plan.identity.rename.length + plan.identity.unrename.length + plan.identity.reveal.length + plan.identity.unreveal.length
    if (nameWrites) await recordIdentityChanges(id, plan.identity)
    /*
      A clean line is forgotten once what it says is written, not before: a
      page closed in between lost the line and the records with it, and a
      pasted scene came back with neither (`holdPastedHeader`). Closed after
      the writes and before this, the line is read again on the next visit,
      and changes nothing.
    */
    // Not while a newer line for the scene waits its turn: that one is what is owed now, and it forgets itself.
    if (clean && !queued()) forgetKept(id)
    if (!plan.update && !itemList && !plan.time && !plan.fates.length && !itemWrites && !factWrites && !relationWrites && !statusWrites && !nameWrites && !queued()) { settling.current.delete(id); syncHeaders() }
  }
  function forgetKept(id: string) {
    if (keptHeaders.current.delete(id) && keptHeaders.current.size === 0) { setHeaderWarning(null); setHeaderPlace(null) }
    // The note about this scene goes with it, whatever other scene still has a line kept: it went on saying a place just made did not exist.
    setHeaderWarning((w) => (w?.sceneId === id ? null : w))
    setHeaderPlace((p) => (p?.sceneId === id ? null : p))
    forgetLine(id)
    setRemembered((all) => {
      if (!(id in all)) return all
      const { [id]: _gone, ...rest } = all
      return rest
    })
    setWaiting((all) => {
      if (!all.has(id)) return all
      const rest = new Set(all)
      rest.delete(id)
      return rest
    })
    // The note was about this scene: it moves on to another that waits, rather than going quiet until the next visit.
    if (headerWarningRef.current?.sceneId === id) void surfaceWaiting(id)
  }

  /** The note on the next scene that still waits on a name, planned against the records as they are now. */
  async function surfaceWaiting(settled: string) {
    for (const id of waitingRef.current) {
      if (id === settled) continue
      const kept = keptLine(id)
      const event = await db.events.get(id)
      if (!kept || !event) continue
      const plan = await planHeaderFromStore(worldId, id, kept.line, event)
      if (planIsClean(plan)) continue
      // Not over a note something else has put up meanwhile.
      if (headerWarningRef.current && headerWarningRef.current.sceneId !== settled) return
      setHeaderWarning({ sceneId: id, unknown: plan.unknown })
      setHeaderPlace(plan.unknown.place ? { sceneId: id, name: plan.unknown.place, names: plan.unknown.names } : null)
      return
    }
  }

  /** Every waiting header read again: a name made for one scene may be the one another waits on. */
  async function reapplyWaiting() {
    for (const id of [...waitingRef.current]) await applyHeader(id)
  }

  /*
    *Create all*: every name the waiting headers have that the world has not
    got, made — each place in the first scene that names it, as its own button
    would — and every waiting header then read again. A name nothing answers on
    a Cast line is made too: the button names each such person before the
    click, which is the check against a misspelling (round-trip-plan-4.md,
    T21.1, D-15). This comment said they were not made, and so did the guide,
    though they always were.
  */
  async function createAllWaiting() {
    const made = new Set<string>()
    const was = [...waitingRef.current]
    for (const id of was) {
      const kept = keptLine(id)
      const event = await db.events.get(id)
      if (!kept || !event) continue
      const { unknown } = await planHeaderFromStore(worldId, id, kept.line, event)
      if (unknown.place && !made.has(`place:${unknown.place}`)) { made.add(`place:${unknown.place}`); await createHeaderPlace(id, unknown.place) }
      for (const t of unknown.facts ?? []) if (!made.has(`fact:${t}`)) { made.add(`fact:${t}`); await createHeaderFact(worldId, t) }
      for (const n of unknown.items ?? []) if (!made.has(`item:${n}`)) { made.add(`item:${n}`); await createHeaderItem(worldId, n) }
      for (const n of unknown.people ?? []) if (!made.has(`person:${n}`)) { made.add(`person:${n}`); await createHeaderCharacter(worldId, n) }
    }
    setHeaderPlace(null)
    await reapplyWaiting()
    /*
      What the note said of the paste's waiting headers, said again of those
      still waiting: none, where every one is applied. It went on saying they
      "were not applied" after they were (writer run, W3-11).
    */
    const still: string[] = []
    for (const id of was) if (keptLine(id)) still.push((await db.events.get(id))?.title || 'Untitled scene')
    setNotice((n) => withKeptByPaste(n, still))
  }

  /*
    A line kept on an earlier visit says so again, as it did when it was typed:
    the warning, and the place it can make. Once, when the book's scenes are in.
  */
  const warnedRemembered = useRef(false)
  useEffect(() => {
    if (warnedRemembered.current || !events || !ready) return
    warnedRemembered.current = true
    // Not a line kept only because the tab closed on it: that one has nothing to say until it is left.
    const kept = events.filter((e) => remembered[e.id] && !planIsClean({ unknown: remembered[e.id].unknown }))
    void (async () => {
      let first = true
      for (const e of kept) {
        /*
          Planned again, against the records as they are: what the line named
          may have been made since it was kept. The note used to say what was
          missing when it was kept, and offered to make a place the book
          already had (writer run 11).
        */
        const plan = await planHeaderFromStore(worldId, e.id, remembered[e.id].line, e)
        if (planIsClean(plan)) { void applyHeader(e.id); continue }
        // Every one that still waits is marked; the note speaks for the first (round-trip-plan.md, T4).
        setWaiting((all) => (all.has(e.id) ? all : new Set([...all, e.id])))
        if (!first) continue
        first = false
        const { unknown } = plan
        setHeaderWarning({ sceneId: e.id, unknown })
        setHeaderPlace(unknown.place ? { sceneId: e.id, name: unknown.place, names: unknown.names } : null)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page and its scenes are in; `planHeaderFromStore` reads only the store
  }, [events, remembered, ready])

  /** The note's answer for a place name several places answer to: set the scene at the one picked, then read the header again. */
  async function pickHeaderPlace(sceneId: string, placeId: string) {
    const before = await db.events.get(sceneId)
    await updateEvent(sceneId, { locationMarkerId: placeId })
    if (before) await placeCastAtScene(worldId, sceneId, before.involvedCharacterIds, placeId, before.locationMarkerId)
    await applyHeader(sceneId)
  }
  /** The note's answer for a fact title: make the fact, then read the header again, so what it says of the fact is written. */
  async function makeHeaderFact(sceneId: string, title: string) {
    await createHeaderFact(worldId, title)
    await applyHeader(sceneId)
    await reapplyWaiting()
  }
  /** The same for an item: make it, then read the header again, so the Items line puts it in the scene. */
  async function makeHeaderItem(sceneId: string, name: string) {
    await createHeaderItem(worldId, name)
    await applyHeader(sceneId)
    await reapplyWaiting()
  }
  /** And for somebody a Relationships or Facts line names: make them, then read the header again. */
  async function makeHeaderPerson(sceneId: string, name: string) {
    await createHeaderCharacter(worldId, name)
    await applyHeader(sceneId)
    await reapplyWaiting()
  }

  /**
   * The warning's answer for a place, as on a scene card: make it without a map
   * and set the scene there, then read the header again, as for a fact or an
   * item. Whatever else the line names that the world has not got stays kept
   * and offered; the rest is written. It used to keep only unknown *people*
   * and redraw the line from the records — which dropped every item and fact
   * still waiting for its button, with no trace (writer run 5, W5-1).
   */
  async function makeHeaderPlace({ sceneId, name }: { sceneId: string; name: string }) {
    await createHeaderPlace(sceneId, name)
    setHeaderPlace(null)
    await applyHeader(sceneId)
    await reapplyWaiting()
  }

  function showMention(next: PageMention | null) {
    const was = mentionRef.current
    const same = was === next || (!!was && !!next && was.start === next.start && was.end === next.end
      && was.query === next.query && was.intent === next.intent && was.sceneId === next.sceneId && was.inHeader === next.inHeader)
    if (same) return
    mentionRef.current = next
    setMention(next)
    moveHighlight(0)
  }
  function moveHighlight(index: number) { highlightRef.current = index; setHighlight(index) }

  /**
   * The rows for `m`: presence is about people, and out in the prose `@@` may
   * not invent one — see `MentionPickerOptions`. In the header line naming
   * somebody is saying they are present, and a new one may be made there.
   */
  function mentionRows(m: PageMention): MentionSuggestion[] {
    return mentionSuggestions(m.query, candidatesRef.current, {
      canCreateLocation: true,
      ...(m.intent === 'present' || m.inHeader ? { kinds: ['character'] as const, allowCreate: m.inHeader } : {}),
      ...(m.intent === 'present' ? { exclude: offStageRef.current } : {}),
    })
  }

  /** The plain name into the prose, and the record against the scene. */
  function chooseMention(suggestion: MentionSuggestion) {
    const view = viewRef.current
    const m = mentionRef.current
    if (!view || !m) return
    const name = suggestion.type === 'existing' ? suggestion.insert : suggestion.name
    // In the header line the sigil is its syntax, not a trigger to be consumed: see `mentionInsert`.
    const { insert, caret, autoSpace } = mentionInsert(name, {
      inHeader: m.inHeader,
      before: view.state.sliceDoc(view.state.doc.lineAt(m.start).from, m.start),
      after: view.state.sliceDoc(m.end, view.state.doc.lineAt(m.end).to),
    })
    view.dispatch({ changes: { from: m.start, to: m.end, insert }, selection: { anchor: m.start + caret }, userEvent: 'input.complete' })
    autoSpaceRef.current = autoSpace === null ? null : m.start + autoSpace
    showMention(null)
    void recordMention(m.sceneId, suggestion, m.inHeader ? 'present' : m.intent, { ...placesRef.current, place: !m.inHeader })
      .then((made) => { if (made) setNewCharacters((all) => [...all.filter((c) => c.id !== made.id), made]) })
  }

  /** A key while the picker is open: see `mentionKey`. False leaves it to the page. */
  function mentionKeyRun(key: string): boolean {
    const m = mentionRef.current
    if (!m) return false
    const action = mentionKey(key, mentionRows(m), highlightRef.current)
    if (!action) return false
    if (action.kind === 'highlight') moveHighlight(action.index)
    else if (action.kind === 'select') chooseMention(action.suggestion)
    else { showMention(null); return !action.passThrough }
    return true
  }

  /*
    Tab, with no picker open, stays in the page. It left it: pressed to indent
    a paragraph, it put the caret in the chapter's title, selected, and the
    next sentence became the chapter's name; with the panel shut the sentence
    went nowhere (writer run 11). The way out by keyboard is the editor's own,
    Escape and then Tab, and it is said, since nothing else shows it.
  */
  function keepTab(): boolean {
    setNotice(TAB_STAYS)
    return true
  }

  /** Which scene the Focus button would open. */
  function noteCaret(state: EditorState) {
    const id = focusScene(state, state.selection.main.head)
    if (id !== caretSceneRef.current) { caretSceneRef.current = id; setCaretScene(id) }
  }

  /** The words chosen on the page as a note's anchor: within one scene's prose, never its title or header. */
  function chosenPassage(state: EditorState): { anchor: NoteAnchor; sceneTitle: string } | null {
    const { from, to } = state.selection.main
    if (from === to) return null
    const headings = state.field(headingsField)
    let i = -1
    for (let k = 0; k < headings.length && headings[k].pos <= from; k++) i = k
    if (i < 0 || headings[i].kind !== 'scene') return null
    const region = regionOf(state, i)
    const a = from - region.bodyFrom
    const b = to - region.bodyFrom
    if (a < 0 || b > region.text.length) return null
    const anchor = anchorFrom(headings[i].id, region.text, a, b)
    return anchor ? { anchor, sceneTitle: events?.find((e) => e.id === headings[i].id)?.title ?? '' } : null
  }

  /** A note on the words chosen: written in the panel, which opens for it. */
  function addNote(): boolean {
    const view = viewRef.current
    if (!view) return false
    const passage = chosenPassage(view.state)
    if (!passage) { setNotice('Choose some words in a scene’s prose to write a note on: not its title, and not its header.'); return true }
    setNotice(null)
    setNoteDraft(passage)
    setFocusedNote(null)
    setNotesOpen(true)
    return true
  }
  addNoteRef.current = addNote

  /** The page at a note's words, chosen, as they are now on the page. */
  function goToNote(row: NoteRow) {
    const view = viewRef.current
    if (!view || !row.place) return
    const headings = view.state.field(headingsField)
    const i = headings.findIndex((h) => h.id === row.place!.eventId)
    if (i < 0) return
    const region = regionOf(view.state, i)
    const here = placeNote({ ...row.note, eventId: headings[i].id }, [{ eventId: headings[i].id, text: region.text }]) ?? row.place
    const targetPos = region.bodyFrom + here.from
    view.dispatch({
      selection: { anchor: targetPos, head: region.bodyFrom + here.to },
      effects: EditorView.scrollIntoView(targetPos, { y: 'center' }),
    })
    view.focus()
    setFocusedNote(row.note.id)
    const place = placeInBook(view.state, targetPos)
    if (place) {
      if (place.sceneId) enteredScene.current = place.sceneId
      onPlaceRef.current?.(place)
    }
  }

  /** The suggestion for the caret's scene as the page reads now: see `suggestCast`. */
  function suggestionNow(state: EditorState): ProseSuggestion | null {
    const id = caretSceneRef.current
    const headings = state.field(headingsField)
    const i = id ? headings.findIndex((h) => h.id === id) : -1
    const event = i >= 0 && headings[i].kind === 'scene' ? events?.find((e) => e.id === id) : undefined
    if (!id || !event) return null
    const region = regionOf(state, i)
    const accounted = accountedFor(event, region.header ? parseSceneHeader(region.header).characters : [], characters, dismissed[id])
    const ids = suggestCast(region.text, characters, accounted, [...markers, ...items].map((t) => t.name))
    if (ids.length === 0) return null
    return { sceneId: id, people: ids.map((cid) => ({ id: cid, name: characters.find((c) => c.id === cid)!.name })) }
  }
  showSuggestionRef.current = () => {
    const view = viewRef.current
    if (!view) return
    const next = suggestionNow(view.state)
    if (JSON.stringify(next) === JSON.stringify(suggestionRef.current)) return
    suggestionRef.current = next
    view.dispatch({ effects: setSuggestion.of(next) })
  }
  function clearSuggestion() {
    suggestionRef.current = null
    viewRef.current?.dispatch({ effects: setSuggestion.of(null) })
  }
  /** Taken: the names put on the scene's header line, as the writer would have typed them, and the line applied. */
  addSuggestedRef.current = () => {
    const view = viewRef.current
    const s = suggestionRef.current
    if (!view || !s || busy.current) return false
    const headings = view.state.field(headingsField)
    const i = headings.findIndex((h) => h.id === s.sceneId)
    if (i < 0) return false
    const region = regionOf(view.state, i)
    const line = withCast(region.header, s.people.map((p) => p.name))
    const lineEnd = view.state.doc.lineAt(headings[i].pos).to
    const changes = region.header !== null
      ? { from: region.headerFrom!, to: region.headerTo!, insert: line }
      : region.text !== ''
        ? { from: lineEnd, to: region.bodyFrom, insert: `\n\n${line}\n\n` }
        : { from: lineEnd, insert: `\n\n${line}` }
    /*
      Past the page's rules for the writer's own edits, as the page's catching
      up with the records is: those keep a typed line from going above the
      header, and this is the header. Not an edit to undo on its own: Ctrl+Z
      takes back what applying it wrote, from the journal, and the line follows.
    */
    view.dispatch({ changes, filter: false, annotations: Transaction.addToHistory.of(false) })
    clearSuggestion()
    void applyHeader(s.sceneId)
    return true
  }
  /** Set aside: not offered for this scene again, on this device. */
  dismissSuggestedRef.current = () => {
    const s = suggestionRef.current
    if (!s) return false
    setDismissed(dismissSuggestion(worldId, s.sceneId, s.people.map((p) => p.id)))
    clearSuggestion()
    return true
  }
  /** Insert the wrap-up card's header block into the finished scene and apply it through the native header pipeline. */
  function applyWrapUp(sceneId: string, headerBlock: string) {
    const view = viewRef.current
    if (!view || busy.current) return
    const headings = view.state.field(headingsField)
    const i = headings.findIndex((h) => h.kind === 'scene' && h.id === sceneId)
    if (i < 0) return
    const region = regionOf(view.state, i)
    const lineEnd = view.state.doc.lineAt(headings[i].pos).to
    const changes = region.header !== null
      ? { from: region.headerFrom!, to: region.headerTo!, insert: headerBlock }
      : region.text !== ''
        ? { from: lineEnd, to: region.bodyFrom, insert: `\n\n${headerBlock}\n\n` }
        : { from: lineEnd, insert: `\n\n${headerBlock}` }
    view.dispatch({ changes, filter: false, annotations: Transaction.addToHistory.of(false) })
    setWrapUpSceneId(null)
    void applyHeader(sceneId)
    view.focus()
  }
  /** Dismiss the wrap-up card for `sceneId` on this device and return focus to the Page. */
  function ignoreWrapUp(sceneId: string) {
    setDismissedWrapUps(dismissWrapUp(worldId, sceneId))
    setWrapUpSceneId(null)
    viewRef.current?.focus()
  }
  useEffect(() => {
    const order = positionLookup(bookEvents, bookChapters)
    const sceneById = new Map(bookEvents.map((e) => [e.id, e]))
    const numberOf = new Map(bookChapters.map((c) => [c.id, c.number]))
    const timelineName = new Map(timelines.map((t) => [t.id, t.name]))
    leakInfo.current = {
      facts: facts ?? [],
      order,
      describe: (leak, sceneId) => {
        const reveal = sceneById.get(leak.revealEventId)
        const n = reveal ? numberOf.get(reveal.chapterId) : undefined
        // The era, where it is not this scene's: a braided book's reveal is in another strand.
        const era = reveal && reveal.timelineId !== sceneById.get(sceneId)?.timelineId ? `, ${timelineName.get(reveal.timelineId) ?? 'another timeline'}` : ''
        return `Gives away “${leak.fact.title}”: the reader learns this in Ch. ${n ?? '?'}${era}.`
      },
    }
    viewRef.current?.dispatch({ effects: redrawLeaks.of(null) })
  }, [facts, bookEvents, bookChapters, timelines])

  useEffect(() => {
    if (!nameSource || !commonWords) return
    const accepted = new Set(spellingAccepted ?? [])
    const isCommon = (w: string) => w in commonWords || accepted.has(w)
    const all = worldNames(nameSource)
    const use = wordUse(worldTexts.map((t) => t.text))
    nameInfo.current = {
      check: namesToCheck(all, isCommon),
      known: new Set(nameWords(all).map((w) => w.toLowerCase())),
      isCommon,
      used: (w) => use.get(w) ?? 0,
      keep: (word) => { void setSpellingAccepted(worldId, word, true) },
    }
    viewRef.current?.dispatch({ effects: redrawNames.of(null) })
  }, [nameSource, commonWords, spellingAccepted, worldTexts, worldId])

  useEffect(() => {
    noteInfo.current = {
      notes: notes.filter((n) => n.status === 'open'),
      foundIn: new Map([...notePlaces].map(([id, place]) => [id, place?.eventId ?? null])),
      open: (id) => { setNotesOpen(true); setFocusedNote(id) },
    }
    viewRef.current?.dispatch({ effects: redrawNotes.of(null) })
  }, [notes, notePlaces])

  // Read again when the caret goes to another scene, or what it is read against changes.
  useEffect(() => { scheduleSuggestion.current() }, [caretScene, events, characters, markers, items, dismissed])
  useEffect(() => () => { if (suggestTimer.current) clearTimeout(suggestTimer.current) }, [])

  /**
   * Focus mode on scene `id`, once what the page owes is written: Focus mode
   * starts from the stored prose and writes the whole of it back, so it must
   * start from the page's.
   */
  async function openFocus(id: string) {
    const pending = busy.current
    if (pending?.acting) await pending.acted
    await saveRef.current()
    /*
      And every write already on its way. A save counts words as written when
      it starts, so one begun a moment ago — the autosave — leaves this save
      nothing to do, and the store without them until it lands.
    */
    await landing.current
    const text = (await db.sceneTexts.where('eventId').equals(id).first())?.text ?? ''
    setFocus({ id, text })
  }

  /** A new scene after `id`, or `id` split at `at`, from Focus mode — which goes on in the scene made. */
  async function makeFromFocus(id: string, kind: 'new' | 'split', title: string, at: number) {
    const scene = events?.find((e) => e.id === id)
    if (!scene) return
    const siblings = (events ?? []).filter((e) => e.chapterId === scene.chapterId).sort((a, b) => a.sortOrder - b.sortOrder)
    const created = kind === 'split'
      ? await splitScene(id, at, title)
      : await createEventAt(scene.chapterId, siblings.findIndex((e) => e.id === id) + 1, title)
    if (created) await openFocus(created.id)
  }

  /** Out of Focus mode: the page, with the caret in the scene the writer was last in. */
  function closeFocus(id: string) {
    setFocus(null)
    const view = viewRef.current
    if (!view) return
    caretUnder(view, id)
    view.focus()
  }

  /*
    The chips follow the records: a chapter given to another timeline, here or
    anywhere, is redrawn with its new one.
  */
  useEffect(() => {
    const view = viewRef.current
    if (!view || !ready) return
    const info: ChipInfo | null = whole && chapters
      ? {
          timelines: timelines.map((t) => ({ id: t.id, name: t.name, color: t.color })),
          chapters: new Map(chapters.map((c) => [c.id, { timelineId: c.timelineId, title: c.title }])),
          onChange: (chapterId, to) => { void moveChapterToTimeline(chapterId, to) },
        }
      : null
    view.dispatch({ effects: chipSlot.current.reconfigure(info ? timelineChips(info) : []) })
  }, [ready, whole, chapters, timelines])

  /** Alt+T: the chapter the caret is in goes to the next timeline, in tab order — the chip's menu, from the keyboard. */
  const nextTimelineRef = useRef<(view: EditorView) => boolean>(() => false)
  nextTimelineRef.current = (view) => {
    if (!whole || timelines.length < 2) return false
    const place = placeInBook(view.state, view.state.selection.main.head)
    const chapter = place && chapters?.find((c) => c.id === place.chapterId)
    if (!chapter) return false
    const next = timelines[(timelines.findIndex((t) => t.id === chapter.timelineId) + 1) % timelines.length]
    void moveChapterToTimeline(chapter.id, next.id)
    setNotice(`“${chapter.title}” is now ${next.name}’s.`)
    return true
  }

  function extensions() {
    const typing = (tr: { isUserEvent: (e: string) => boolean }) => tr.isUserEvent('input') || tr.isUserEvent('delete')
    const journal = (from: 'undo' | 'redo') => (view: EditorView) => {
      const depth = from === 'undo' ? undoDepth(view.state) : redoDepth(view.state)
      if (depth > 0 || structural.current !== from) return false
      structural.current = from === 'undo' ? 'redo' : 'undo'
      const take = () => (from === 'undo' ? undoRef.current() : redoRef.current())
      const pending = busy.current
      void (pending?.acting ? pending.acted.then((acted) => (acted ? take() : undefined)) : take())
      return true
    }
    return [
      undoHistory.current.of(history()),
      chipSlot.current.of([]),
      Prec.highest(keymap.of([
        ...['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].map((key) => ({ key, run: () => mentionKeyRun(key) })),
        { key: 'Mod-z', run: journal('undo') },
        { key: 'Mod-Shift-z', run: journal('redo') },
        { key: 'Mod-y', run: journal('redo') },
      ])),
      Prec.high(keymap.of([
        { key: 'Enter', run: enterOnHeading },
        { key: 'Tab', run: keepTab, shift: keepTab },
        // The scene keys, as in a scene card's draft: see `sceneShortcut`.
        { key: 'Mod-Alt-ArrowDown', run: stepScene('next') },
        { key: 'Mod-Alt-ArrowUp', run: stepScene('previous') },
        { key: 'Mod-Enter', run: openSceneLine('new') },
        { key: 'Mod-Shift-Enter', run: openSceneLine('split') },
        { key: 'Alt-t', run: (view) => nextTimelineRef.current(view) },
        // A note on the chosen words: see `addNote`.
        { key: 'Mod-Alt-m', run: () => addNoteRef.current() },
        // The suggestion under the caret's scene's header: see `suggestCast`.
        { key: ADD_KEY, run: () => addSuggestedRef.current() },
        { key: DISMISS_KEY, run: () => dismissSuggestedRef.current() },
      ])),
      keymap.of([...searchKeymap, ...historyKeymap, ...defaultKeymap]),
      search({ top: true }),
      // A comma straight after a picked name takes the place of the space put after it: see `punctuate`.
      EditorView.inputHandler.of((view, from, to, text) => {
        const space = autoSpaceRef.current
        autoSpaceRef.current = null
        if (space === null || from !== to) return false
        const done = punctuate(view.state.sliceDoc(space, space + 1), 0, from - space, text)
        if (!done) return false
        view.dispatch({ changes: { from: space, to: space + 1, insert: text }, selection: { anchor: space + text.length }, userEvent: 'input.type' })
        return true
      }),
      /*
        S-1: the time cursor jumped to chapter 1. Focused from code — a
        script's `element.focus()`, or assistive technology — with the
        selection outside the page, Chromium puts it at the start of the book.
        CodeMirror undoes that only when the selection arrives within 200ms of
        the focus; on a page busy re-rendering it did not, and the caret went
        to the top of the book, the cursor and the chapter after it, and the
        next keystroke into chapter 1's heading. Focus arriving is not the
        writer moving: the first selection after it that lands at the very
        start, with no pointer or key behind it, is put back.
      */
      EditorView.domEventHandlers({
        focus: (_e, view) => { arrivedRef.current = view.state.selection; return false },
        mousedown: () => { arrivedRef.current = null; return false },
        touchstart: () => { arrivedRef.current = null; return false },
        keydown: () => { arrivedRef.current = null; return false },
        blur: () => { arrivedRef.current = null; return false },
      }),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': 'The book, as one page', spellcheck: 'true' }),
      headingStyles,
      suggestions.current,
      leaks.current,
      names.current,
      notesExt.current,
      editsExt.current,
      keptExt.current,
      lineEndExt.current,
      theme,
      EditorView.updateListener.of((u) => {
        if (u.docChanged) { dropCarriedStyles(u.view); scheduleSuggestion.current() }
        const arrived = arrivedRef.current
        if (arrived && (u.selectionSet || u.docChanged)) {
          arrivedRef.current = null
          if (arrivedAtStart(u, arrived)) {
            // After this update: a view may not be dispatched to from inside one.
            setTimeout(() => { if (u.view.state.selection.eq(u.state.selection)) u.view.dispatch({ selection: arrived }) })
            return
          }
        }
        if (u.selectionSet || u.docChanged) {
          // The space after a picked name is only that while the writer goes straight on from it.
          if (!u.transactions.some((tr) => tr.isUserEvent('input.complete'))) autoSpaceRef.current = null
          noteCaret(u.state)
          setHasSelection(!u.state.selection.main.empty)
          /*
            A picker is opened by typing a token, never by arriving in one: a
            click at the end of `@@Silas Wren` offered it, and the Enter meant
            to start the next line completed the name instead. Moving within
            the token already open keeps it.
          */
          const token = mentionAt(u.state, candidatesRef.current)
          const open = mentionRef.current
          showMention(u.docChanged || (token && open && token.start === open.start) ? token : null)
          /*
            The writer's own moves only — typing, a click, the arrows, the scene
            keys. The caret starts at the top of the book and is put where the
            binder sends it; neither is the writer going somewhere.
          */
          const own = u.transactions.some((tr) => tr.isUserEvent('select') || tr.isUserEvent('input') || tr.isUserEvent('delete'))
          const place = own ? placeInBook(u.state, u.state.selection.main.head) : null
          /*
            Another chapter — against the chapter open now, not the last one
            reported: "Whole book" closes it, and going back in opens it again.
            Or another scene: reported once, on the way in, so a time cursor the
            writer has since moved elsewhere is not pulled back by every
            keystroke in the scene they are still in.
          */
          const newScene = !!place?.sceneId && place.sceneId !== enteredScene.current
          if (place && (place.chapterId !== openRef.current || newScene)) {
            if (place.sceneId) enteredScene.current = place.sceneId
            onPlaceRef.current?.(place)
          }
        }
        if (u.focusChanged && !u.view.hasFocus) showMention(null)
        if (u.selectionSet || u.docChanged) {
          const at = u.state.doc.lineAt(u.state.selection.main.head).from
          if (at !== caretIn.current.line) {
            const header = headerOf(u.state, at)?.id ?? null
            /*
              Only when no line typed on is in play. On one, a block deleted to be
              typed again stays gone until it is left; and one just left is applied
              first, below — drawn from the records before that, what was typed on
              it would be drawn over and lost.
            */
            const typed = u.state.field(lineTyped)
            if (caretIn.current.header && caretIn.current.header !== header && typed.line === null && typed.left === null) queueMicrotask(() => syncHeaders())
            caretIn.current = { line: at, header }
          }
        }
        if (!oneEnterSaid.current && typedAfterOneEnter(u)) {
          oneEnterSaid.current = true
          sayOneEnter()
          setOneEnter(true)
        }
        const effects = u.transactions.flatMap((tr) => tr.effects)
        const why = effects.find((e) => e.is(refused))
        if (why) setNotice(REFUSALS[why.value as Refusal])
        // Typing after a structural undo: there is no redo to go back to.
        if (structural.current === 'redo' && u.transactions.some((tr) => tr.docChanged && typing(tr))) structural.current = null
        // Pasted `## ` and `# ` lines: each made in turn, as if typed and left (`revisitLeft`), from the bottom up.
        const pasted = u.docChanged && u.transactions.some((tr) => tr.isUserEvent('input.paste')) ? insertedHeadingLines(u.state, u.changes) : []
        if (u.docChanged) {
          if (leftWhileBusy.current.length) leftWhileBusy.current = leftWhileBusy.current.map((at) => u.changes.mapPos(at, -1))
          /*
            The writer's edits take a notice away; a page redrawn from the
            records does not — a header line brought into step after Alt+T
            gave a chapter to another timeline took away the notice saying so.
          */
          if (u.transactions.some((tr) => tr.docChanged && tr.annotation(Transaction.addToHistory) !== false)) setNotice(null)
          oweSave()
        }
        // The page cannot be changed from inside its own update: what follows runs straight after it.
        const j = effects.find((e) => e.is(joined))
        if (j) {
          const value = j.value as Join
          const seam = u.changes.mapPos(value.at, -1)
          const before = u.startState
          const changes = u.changes
          queueMicrotask(() => join(value, before, seam, changes))
          return
        }
        // A heading typed below one is made once the caret leaves its line, or the page.
        const { line, left } = u.state.field(lineTyped)
        const blurred = u.focusChanged && !u.view.hasFocus
        const from = left ?? (blurred ? line : null)
        // Left while a split or join is still being written: looked at again once it is (`revisitLeft`).
        if (from !== null && (busy.current || pasted.length)) leftWhileBusy.current.push(from)
        // A header pasted as a scene's first lines: read with the rest of the paste, as one under a pasted `## ` is.
        const headed = u.docChanged && u.transactions.some((tr) => tr.isUserEvent('input.paste')) ? pastedHeaderScene(u.state, u.changes) : null
        if (headed) {
          pastedScenes.current.push(headed)
          // Its header from now, as a pasted scene's is: see `holdPastedHeader`.
          queueMicrotask(() => {
            const view = viewRef.current
            if (!view || view.state.field(headerScenes).has(headed)) return
            const headings = view.state.field(headingsField)
            const i = headings.findIndex((h) => h.id === headed)
            const header = i < 0 ? null : sceneRegion(view.state.doc, headings, i, new Set([headed])).header
            if (!header) return
            rememberHeader(headed, header)
            view.dispatch({ effects: showHeader.of(headed) })
            oweSave()
          })
        }
        if (pasted.length || headed) {
          leftWhileBusy.current.push(...pasted)
          // Nothing after it on the page but blank lines: the paste ends the timeline, whatever its headings make.
          pasteMade.current ??= { scenes: 0, chapters: 0, atEnd: pastedAtEnd(u.state, u.changes) }
          // Owed from now, where a closing page cannot lose them: headings not made before it closes are made on opening (`owedHeadings`).
          oweHeadings(worldId, pasted.map((at) => u.state.doc.lineAt(at).text), { pasted: true, atEnd: pasteMade.current.atEnd })
          queueMicrotask(() => revisitLeft())
        }
        const typed = from !== null && !busy.current && !pasted.length ? typedHeading(u.state, from) : null
        if (from !== null && typed) {
          // Left by going on below it, under the same heading: the writer goes on under the new one.
          const head = u.state.selection.main.head
          const after = !blurred && head > u.state.doc.lineAt(from).to && placeAt(u.state, head)?.id === placeAt(u.state, from)?.id
          queueMicrotask(() => make(typed, from, after))
          return
        }
        // A line a scene key opened and the writer left untitled goes, before anything is saved.
        if (from !== null && abandonedLine(u.state, from)) {
          queueMicrotask(() => {
            const view = viewRef.current
            const spec = view && abandonedLine(view.state, from)
            if (spec) view.dispatch(spec)
            if (blurred) void saveRef.current()
          })
          return
        }
        // A scene's first line, or a line of its header, left: the header applied — or one just typed there, made one.
        const first = from !== null ? firstLineOf(u.state, from) ?? headerOf(u.state, from) : null
        if (first) queueMicrotask(() => { void applyHeader(first.id) })
        if (left !== null) queueMicrotask(() => {
          viewRef.current?.dispatch({ effects: settled.of(null) })
          // The page catches up with the records once the writer is off a line: a header line deleted comes back.
          syncHeaders()
        })
        if (blurred) void saveRef.current()
      }),
    ]
  }
  const extensionsRef = useRef(extensions)
  extensionsRef.current = extensions

  // The editor is made once, when the book first arrives whole.
  useEffect(() => {
    if (!book || viewRef.current || !hostRef.current) return
    baseRef.current = storedValues(book)
    viewRef.current = new EditorView({ parent: hostRef.current, state: draftState(book, extensionsRef.current()) })
    noteCaret(viewRef.current.state)
    setReady(true)
  }, [book])

  /*
    A line the tab was closed on, kept by `keepHeaderBeingTyped`, was left by the
    closing: it is applied now, as leaving it would have. One kept for naming
    something unknown waits for its spelling to be fixed, as it always has.
  */
  const appliedClosed = useRef(false)
  useEffect(() => {
    if (!ready || appliedClosed.current) return
    appliedClosed.current = true
    for (const [id, kept] of Object.entries(remembered)) if (planIsClean(kept)) void applyHeader(id)
    /*
      And headings the page was closed on before it had made them — typed and
      left, or a paste's still waiting their turn: each is still a line of the
      scene it was in, saved there as text. Made now, as they would have been.
    */
    const owed = owedHeadings(worldId)
    const view = viewRef.current
    if (owed && view) {
      const lines = new Set(owed.lines)
      const unmade: number[] = []
      for (let n = 1; n <= view.state.doc.lines; n++) {
        const line = view.state.doc.line(n)
        if (lines.has(line.text) && typedHeading(view.state, line.from)) unmade.push(line.from)
      }
      if (unmade.length) {
        leftWhileBusy.current.push(...unmade)
        if (owed.pasted) pasteMade.current ??= { scenes: 0, chapters: 0, atEnd: owed.atEnd }
        queueMicrotask(() => revisitLeft())
      } else paidHeadings(worldId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, with the lines remembered when the page opened
  }, [ready])

  // Leaving the page writes what is owed.
  useEffect(() => () => {
    void saveRef.current()
    viewRef.current?.destroy()
    viewRef.current = null
  }, [])

  /*
    And so does leaving the *browser* page — a reload, a closed tab, a laptop
    lid. Unmounting only happens inside the app, so the last second of typing
    before a reload was never written: the save is on a one-second timer. The
    writes start here, while the page is still alive to start them; hiding the
    tab is the same, since a hidden tab is often the last thing a phone does
    before it is killed.
  */
  useEffect(() => {
    const flush = () => {
      keepHeaderBeingTyped()
      const view = viewRef.current
      /*
        Kept synchronously first: the save below is started, but an unloading
        page may not live to finish it. With what is already being written, and
        without what a split or join still being written will settle — the page
        shows it, and the store may never.
      */
      const pending = view ? pendingWrites(baseRef.current, shownValues(draftSegments(view.state))).filter((w) => !acting.current.has(w.id)) : []
      /*
        Only when there is something to keep. A closing tab runs this twice —
        hidden, then gone — and the second time the save the first one started
        has moved the base, so nothing reads as owed: stashed regardless, that
        emptied the stash the first had just made, and the typing was lost on
        every reload (the close-anywhere harness, 3 of 3).
      */
      if (pending.length) stashOwedRef.current(pending)
      if (saveTimer.current) void saveRef.current()
    }
    const hidden = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [worldId])

  /*
    The header line the caret is still on, kept as typed if it says something the
    records do not yet: it is applied only on leaving it, and is not prose, so a
    tab closed on it lost it — the token a writer had just typed (writer run 5,
    S3). Kept synchronously, as unsaved prose is, it comes back on the next visit
    as a line kept as typed, and is applied when it is left.
  */
  function keepHeaderBeingTyped() {
    const view = viewRef.current
    if (!view) return
    const at = view.state.doc.lineAt(view.state.selection.main.head).from
    const here = firstLineOf(view.state, at) ?? headerOf(view.state, at)
    if (!here || keptHeaders.current.has(here.id)) return
    const { header } = sceneRegion(view.state.doc, view.state.field(headingsField), here.index, new Set([here.id]))
    if (!header || header === (renderedRef.current.get(here.id) ?? '')) return
    keepLine(here.id, { line: header, unknown: { names: [], place: null } })
  }

  // The store moved: take what only it changed, and rebuild if the book's shape did.
  function sync() {
    const view = viewRef.current
    const current = bookRef.current
    if (!view || !current || busy.current) return
    const shown = shownValues(draftSegments(view.state))
    const plan = planSync(storedValues(current), baseRef.current, shown, inFlight.current)
    baseRef.current = plan.base
    if (plan.restructure || plan.take.length > 0) {
      const place = placeOf(view.state)
      const scroll = view.scrollSnapshot()
      const typing = view.state.field(lineTyped).line
      const onTypedLine = typing !== null && typing === view.state.doc.lineAt(view.state.selection.main.head).from
      /*
        A rebuild draws every header line from the records. The ones the
        writer is typing, or that wait as typed, are carried into it as they
        stand: `syncHeaders` spares them, but only after this, and the line was
        already gone. A chapter retitled a moment before a name was typed on a
        scene's Characters line took the name with it as its title saved,
        three times in three (round-trip-plan-2.md, T7.3; writer run
        2026-11-10, N1).
      */
      const headings = view.state.field(headingsField)
      const typed = new Map<string, string>()
      for (const id of headersNotToTouch(view)) {
        const i = headings.findIndex((h) => h.id === id)
        if (i < 0) continue
        const { header } = sceneRegion(view.state.doc, headings, i, new Set([id]))
        if (header && header !== (renderedRef.current.get(id) ?? '')) typed.set(id, header)
      }
      const toShow = bookToShow(current, plan.base, shown, new Set(plan.take))
        .map((c) => ({ ...c, scenes: c.scenes.map((sc) => (typed.has(sc.id) ? { ...sc, header: typed.get(sc.id) } : sc)) }))
      view.setState(draftState(toShow, extensionsRef.current()))
      const at = positionOf(view.state, place)
      // And the line being typed is still being typed, so that leaving it applies it.
      if (at !== null) view.dispatch({ selection: { anchor: at }, effects: onTypedLine ? [scroll, stillTyping.of(null)] : scroll })
    }
    syncHeaders()
  }
  const syncRef = useRef(sync)
  syncRef.current = sync

  useEffect(() => {
    const pending = busy.current
    if (pending) { if (!pending.acting && book && pending.done(book)) pending.finish(); return }
    syncRef.current()
  }, [book])

  // Going to a chapter or a scene: from the binder, or arriving at a chapter.
  useEffect(() => {
    const view = viewRef.current
    if (!view || !target) return
    const headings = view.state.field(headingsField)
    const i = headings.findIndex((h) => h.id === target.id)
    if (i < 0) return
    view.dispatch({
      ...(headings[i].kind === 'scene' ? toProse(view.state, i) : { selection: { anchor: headings[i].pos } }),
      effects: EditorView.scrollIntoView(headingScrollPos(headings, i), { y: 'start', yMargin: 16 }),
    })
    if (target.focus) view.focus()
    /*
      Jumping across a long book — especially when the right-hand ChapterPanel
      opens on the same click and narrows the editor — can shift wrapped line
      heights above the target after the first scrollIntoView. Re-align once
      layout and CodeMirror measurements settle unless the writer scrolled first.
    */
    let cancelled = false
    let raf1 = 0
    let raf2 = 0
    const cancel = () => { cancelled = true }
    const scroller = view.scrollDOM
    scroller.addEventListener('wheel', cancel, { passive: true, once: true })
    scroller.addEventListener('touchstart', cancel, { passive: true, once: true })
    scroller.addEventListener('pointerdown', cancel, { passive: true, once: true })
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (cancelled) return
        const v = viewRef.current
        if (!v) return
        const currentHeadings = v.state.field(headingsField)
        const idx = currentHeadings.findIndex((h) => h.id === target.id)
        if (idx < 0) return
        const scrollPos = headingScrollPos(currentHeadings, idx)
        const coords = v.coordsAtPos(scrollPos)
        const scrollerTop = v.scrollDOM.getBoundingClientRect().top
        if (!coords || Math.abs(coords.top - (scrollerTop + 16)) > 48) {
          v.dispatch({ effects: EditorView.scrollIntoView(scrollPos, { y: 'start', yMargin: 16 }) })
        }
      })
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      scroller.removeEventListener('wheel', cancel)
      scroller.removeEventListener('touchstart', cancel)
      scroller.removeEventListener('pointerdown', cancel)
    }
  }, [target, ready])

  const titleOf = (id: string | null) => (id ? events?.find((e) => e.id === id)?.title ?? '' : '')

  const onPage = useMemo(() => new Set((book ?? []).flatMap((c) => c.scenes.map((sc) => sc.id))), [book])
  const noteHelp = useMemo(() => {
    const chapterOfScene = new Map(bookEvents.map((e) => [e.id, e.chapterId]))
    const titleOfScene = new Map(bookEvents.map((e) => [e.id, e.title]))
    const prose = new Map(worldTexts.map((t) => [t.eventId, t.text]))
    return {
      chapters: [...bookChapters].sort((a, b) => a.number - b.number).map((c) => ({ id: c.id, number: c.number, title: c.title })),
      chapterOf: (id: string) => chapterOfScene.get(id) ?? null,
      sceneTitle: (id: string) => titleOfScene.get(id) ?? '',
      order: positionLookup(bookEvents, bookChapters),
      proseOf: (id: string) => prose.get(id) ?? null,
    }
  }, [bookEvents, bookChapters, worldTexts])
  const openNotes = openCount(notes)
  const focusEvent = focus ? events?.find((e) => e.id === focus.id) : undefined

  const focusTitle = caretScene ? `Write “${titleOf(caretScene)}” distraction-free` : 'Put the caret in a scene to write it distraction-free'
  const focusButton = focusSlot ? (
    <Button
      size="icon"
      variant="outline"
      className="h-9 w-9 shrink-0 pointer-coarse:h-11 pointer-coarse:w-11"
      aria-label="Focus"
      disabled={!caretScene}
      onClick={() => { if (caretScene) void openFocus(caretScene) }}
      title={focusTitle}
    >
      <Maximize2 className="h-4 w-4" aria-hidden="true" />
    </Button>
  ) : (
    <Button
      size="sm"
      variant="outline"
      className="h-6 gap-1 px-2 text-[11px] pointer-coarse:h-11 pointer-coarse:px-3"
      disabled={!caretScene}
      onClick={() => { if (caretScene) void openFocus(caretScene) }}
      title={focusTitle}
    >
      <Maximize2 className="h-3 w-3" aria-hidden="true" /> Focus
    </Button>
  )

  const notesLabel = `Notes${openNotes > 0 ? ` · ${openNotes}` : ''}`
  const notesButton = focusSlot ? (
    <Button
      variant={notesOpen ? 'secondary' : 'outline'}
      size="sm"
      className="gap-1 pointer-coarse:h-11"
      aria-pressed={notesOpen}
      onClick={() => { setNotesOpen((o) => !o); setResearchOpen(false) }}
    >
      <MessagesSquare className="h-4 w-4" aria-hidden="true" /> {notesLabel}
    </Button>
  ) : (
    <Button
      size="sm"
      variant={notesOpen ? 'secondary' : 'outline'}
      className="h-6 shrink-0 gap-1 px-2 text-[11px] pointer-coarse:h-11 pointer-coarse:px-3"
      aria-pressed={notesOpen}
      onClick={() => { setNotesOpen((o) => !o); setResearchOpen(false) }}
    >
      <MessagesSquare className="h-3 w-3" aria-hidden="true" /> {notesLabel}
    </Button>
  )

  // No reading-mode case: the Page is not offered in reading mode (`pageOffered`).
  // In *Book tools* below the Page's full width, beside Notes (UX-4-5): it was rendered only where Book tools is
  // not, so on a tablet or a phone the Page had no Research at all.
  const researchButton = focusSlot ? (
    <Button
      variant={researchOpen ? 'secondary' : 'outline'}
      size="sm"
      className="gap-1 pointer-coarse:h-11"
      aria-pressed={researchOpen}
      title="Research on the scene the caret is in"
      onClick={() => { setResearchOpen((o) => !o); setNotesOpen(false) }}
    >
      <Library className="h-4 w-4" aria-hidden="true" /> Research
    </Button>
  ) : (
    <Button
      size="sm"
      variant={researchOpen ? 'secondary' : 'outline'}
      className="h-6 shrink-0 gap-1 px-2 text-[11px] pointer-coarse:h-11 pointer-coarse:px-3"
      aria-pressed={researchOpen}
      title="Research on the scene the caret is in"
      onClick={() => { setResearchOpen((o) => !o); setNotesOpen(false) }}
    >
      <Library className="h-3 w-3" aria-hidden="true" /> Research
    </Button>
  )

  // What the kept line's scene holds now, from its records: see `keptLineWarning`.
  const warnedScene = headerWarning ? events?.find((e) => e.id === headerWarning.sceneId) : undefined
  // Named when it is not the scene the caret is in: on opening, the note can be about any scene of the book (writer run 11).
  const warnedElsewhere = warnedScene && warnedScene.id !== caretScene ? `In “${warnedScene.title || 'Untitled scene'}”: ` : ''
  const warningText = headerWarning ? warnedElsewhere + keptLineWarning(headerWarning.unknown, {
    cast: (warnedScene?.involvedCharacterIds ?? []).flatMap((id) => characters.find((c) => c.id === id)?.name ?? []),
    place: labelOf(warnedScene?.locationMarkerId ?? null),
  }) : null

  const notesPanel = notesOpen ? (
    <NotesPanel
      worldId={worldId}
      notes={notes}
      places={notePlaces}
      {...noteHelp}
      focusedId={focusedNote}
      draft={noteDraft}
      onDraftDone={(note) => { setNoteDraft(null); if (note) setFocusedNote(note.id) }}
      canGoTo={(row) => !!row.place && onPage.has(row.place.eventId)}
      onGoTo={goToNote}
      onClose={() => { setNotesOpen(false); setNoteDraft(null) }}
      onAddNote={focusSlot && hasSelection && !noteDraft ? () => { addNote() } : undefined}
      fromFile={notesFrom}
    />
  ) : researchOpen ? (
    <SceneResearchPanel bookId={worldId} sceneId={caretScene} onClose={() => setResearchOpen(false)} />
  ) : null

  return (
    <div className="relative flex min-h-0 flex-1">
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {focusSlot && createPortal(focusButton, focusSlot)}
      {focusSlot && notesSlot && createPortal(notesButton, notesSlot)}
      {focusSlot && notesSlot && createPortal(researchButton, notesSlot)}
      {/* A sprint too (#706): in the row it wrapped it, and cost the page 44px with the keyboard up. */}
      {focusSlot && notesSlot && createPortal(<SprintControl worldId={worldId} />, notesSlot)}
      {/*
        Wraps: something to say takes a line of its own (W-6). With the Notes
        buttons in the row too, a notice beside them was squeezed to 242px at
        1280 — not a column nine lines tall, but on its way back to one.
      */}
      <div className={cn('flex flex-wrap items-center gap-x-3 px-4', focusSlot ? '' : 'py-1')}>
        {/* With the button elsewhere, the row is only as tall as what it has to say. */}
        {/*
          `min-w-0`, and the key hints make way while there is something to say:
          the hints keep their full width, so a notice beside them was squeezed
          to a 50px column nine lines tall at 1280–1440px, pushing the book down.
        */}
        {oneEnter && (
          <div role="note" aria-label="One Enter" className="flex basis-full items-start gap-2 rounded-md border border-sky-500/40 bg-sky-500/5 px-2 py-1 text-xs">
            <p className="min-w-0 flex-1">
              <span className="font-medium">One Enter starts a new line, not a new paragraph.</span>{' '}
              Read, Word and every export join the line to the one before it; the <span aria-hidden="true">↵</span> marks
              show where. Press <kbd className="rounded border px-1 font-mono text-[10px]">Enter</kbd> twice, leaving a
              blank line, for a new paragraph.
            </p>
            <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-[11px] pointer-coarse:h-11" onClick={() => { setOneEnter(false); viewRef.current?.focus() }}>
              Got it
            </Button>
          </div>
        )}
        <p role="status" className={cn('min-w-0 flex-1 text-xs text-[hsl(var(--muted-foreground))]', !focusSlot && 'min-h-[1.5rem]', focusSlot && 'py-1 empty:py-0', (notice || warningText) && 'basis-full')}>
          {/*
            The notice and the note together: a paste's notice used to stand in
            for the note, Create buttons and all, until the writer typed — so a
            pasted header naming a new place said only what the paste made
            (writer run 11).
          */}
          {[notice, warningText].filter(Boolean).join(' ') || (book && book.length === 0 ? 'No chapters yet — add one to write in.' : '')}
          {headerWarning && headerPlace && (
            <>
              {' '}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ml-1 h-6 px-2 text-[11px] pointer-coarse:h-11"
                onClick={() => { void makeHeaderPlace(headerPlace) }}
              >
                Create “{headerPlace.name}” as a place
              </Button>
            </>
          )}
          {/* Several places answer to the Place line's name: setting the scene at one of them settles which. */}
          {(headerWarning ? placeChoices(headerWarning.unknown) : []).map((c) => (
            <Button
              key={c.id}
              type="button"
              variant="outline"
              size="sm"
              className="ml-1 h-6 px-2 text-[11px] pointer-coarse:h-11"
              onClick={() => { void pickHeaderPlace(headerWarning!.sceneId, c.id) }}
            >
              Set at “{c.label}”
            </Button>
          ))}
          {/* A fact title nothing answers, offered as a place is: as likely new as misspelt, and made only when asked. */}
          {headerWarning && (headerWarning.unknown.facts ?? []).map((title) => (
            <Button
              key={title}
              type="button"
              variant="outline"
              size="sm"
              className="ml-1 h-6 px-2 text-[11px] pointer-coarse:h-11"
              onClick={() => { void makeHeaderFact(headerWarning.sceneId, title) }}
            >
              Create “{title}” as a fact
            </Button>
          ))}
          {/* An item, likewise: the header had no way to make one, and the prose's "@" was the only door. */}
          {headerWarning && (headerWarning.unknown.items ?? []).map((name) => (
            <Button
              key={name}
              type="button"
              variant="outline"
              size="sm"
              className="ml-1 h-6 px-2 text-[11px] pointer-coarse:h-11"
              onClick={() => { void makeHeaderItem(headerWarning.sceneId, name) }}
            >
              Create “{name}” as an item
            </Button>
          ))}
          {/* More than one scene waits: everything they name, made at once, and every header read again (round-trip-plan.md, T4). */}
          {headerWarning && waiting.size > 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-1 h-6 px-2 text-[11px] pointer-coarse:h-11"
              onClick={() => { void createAllWaiting() }}
            >
              {createAll ?? `Create all that the ${waiting.size} waiting headers name`}
            </Button>
          )}
          {headerWarning && (headerWarning.unknown.people ?? []).map((name) => (
            <Button
              key={name}
              type="button"
              variant="outline"
              size="sm"
              className="ml-1 h-6 px-2 text-[11px] pointer-coarse:h-11"
              onClick={() => { void makeHeaderPerson(headerWarning.sceneId, name) }}
            >
              Create “{name}” as a character
            </Button>
          ))}
        </p>
        {/* The keys a scene card shows under its draft, for the same reason: keys nobody can see are keys nobody uses. */}
        {/* And to the Notes panel: beside it the row is narrower than the window says, and the hints stood twelve lines tall again. */}
        <span className={cn('hidden min-w-0 truncate text-[10px] text-[hsl(var(--muted-foreground))]', !(notice ?? headerWarning) && !notesOpen && !researchOpen && (open ? '2xl:inline' : 'lg:inline'))}>
          @ names someone · @@ says who is here
          <span className="hidden 2xl:inline">
            {' · '}<kbd className="font-sans">{MOD}{ALT}↓ ↑</kbd> next or previous scene
            {' · '}<kbd className="font-sans">{MOD}Enter</kbd> new scene after
            {' · '}<kbd className="font-sans">{MOD}{SHIFT}Enter</kbd> split here
          </span>
        </span>
        {/* Everything the header can say, always within reach: the hints beside it give way to a notice, this does not. */}
        {/* Narrow, the row is kept to what it was: the sheet is under the phone's *Book tools* instead. */}
        {!focusSlot && <HeaderCheatSheet className="shrink-0" />}
        {/*
          Notes on the prose (R1): one on the words chosen, and the panel of all
          of them. On a phone the page has no row of buttons — Focus is in the
          header's — and the header's row has no room for another (with a
          chapter open it wrapped, and cost the page 48px), so Notes is under
          *Book tools* there, and the panel offers the note on the words chosen.
        */}
        {!focusSlot && <Button
          size="sm"
          variant="outline"
          className="h-6 shrink-0 gap-1 px-2 text-[11px] pointer-coarse:h-11 pointer-coarse:px-3"
          disabled={!hasSelection}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { addNote() }}
          title={hasSelection ? `A note on the chosen words (${ADD_NOTE_KEYS})` : `Choose some words to write a note on them (${ADD_NOTE_KEYS})`}
        >
          <MessageSquarePlus className="h-3 w-3" aria-hidden="true" /> Add note
        </Button>}
        {!focusSlot && notesButton}
        {!focusSlot && researchButton}
        {!focusSlot && <SprintControl worldId={worldId} />}
        {/* Whether the page is written: the one thing a writer about to close the tab needs to know. */}
        <span className="shrink-0 text-[10px] text-[hsl(var(--muted-foreground))]" data-save-state={unsaved ? 'saving' : 'saved'}>
          {unsaved ? 'Saving…' : 'Saved'}
        </span>
        {!focusSlot && focusButton}
      </div>
      {/* Kept across a reload, so only for somebody who still exists, and still has no other names. */}
      <PendingNamesPrompt
        className="px-4 pb-1"
        pending={newCharacters}
        characters={characters}
        onDone={(ids) => setNewCharacters((all) => all.filter((n) => !ids.includes(n.id)))}
      />
      {wrapUpEvent && (() => {
        const view = viewRef.current
        let prose = texts?.find((t) => t.eventId === wrapUpEvent.id)?.text ?? ''
        if (view) {
          const headings = view.state.field(headingsField)
          const i = headings.findIndex((h) => h.kind === 'scene' && h.id === wrapUpEvent.id)
          if (i >= 0) prose = regionOf(view.state, i).text
        }
        return (
          <SceneWrapUpCard
            key={wrapUpEvent.id}
            className="px-4 pb-1"
            sceneTitle={wrapUpEvent.title}
            prose={prose}
            characters={characters}
            markers={wrapUpMarkers}
            onApply={(headerBlock) => applyWrapUp(wrapUpEvent.id, headerBlock)}
            onIgnore={() => ignoreWrapUp(wrapUpEvent.id)}
          />
        )
      })()}
      <div ref={hostRef} className="min-h-0 flex-1" />
      {mention && (() => {
        const rows = mentionRows(mention)
        return (
          <MentionMenu
            matches={rows}
            highlight={highlight}
            onHighlight={moveHighlight}
            onSelect={chooseMention}
            nobody={rows.length === 0 && mention.query.trim() !== '' ? mention.query.trim() : null}
            caret={() => {
              const at = viewRef.current?.coordsAtPos(mention.end)
              return at ? { top: at.top, left: at.left, lineHeight: at.bottom - at.top } : null
            }}
            placeKey={`${mention.start}:${mention.end}`}
          />
        )
      })()}
      {focus && (
        <FocusMode
          key={focus.id}
          worldId={worldId}
          eventId={focus.id}
          title={focusEvent?.title ?? ''}
          header={focusEvent ? formatSceneHeaderLine({
            place: markers.find((m) => m.id === focusEvent.locationMarkerId)?.name ?? null,
            characters: focusEvent.involvedCharacterIds
              .map((id) => characters.find((c) => c.id === id)?.name)
              .filter((n): n is string => !!n),
          }) : ''}
          initialText={focus.text}
          onExit={() => closeFocus(focus.id)}
          keys={{
            step: (dir) => {
              const view = viewRef.current
              const next = view ? sceneBeside(view.state, focus.id, dir) : null
              if (!next) return false
              void openFocus(next)
              return true
            },
            make: (kind, title, at) => { void makeFromFocus(focus.id, kind, title, at) },
          }}
          mentions={{
            candidates,
            canCreateLocation: true,
            excludePresent: offStage,
            onPick: (suggestion, intent) => {
              void recordMention(focus.id, suggestion, intent, placesRef.current)
                .then((made) => { if (made) setNewCharacters((all) => [...all.filter((c) => c.id !== made.id), made]) })
            },
          }}
        />
      )}
    </div>
    {/*
      Beside the page where there is room for both; over it where there is
      not. Rendered only where it is shown (see CLAUDE.md on hidden copies).
    */}
    {changeOpen && (
      <ChangesDialog
        worldId={worldId}
        open
        onOpenChange={(o) => { if (!o) setChangeOpen(null) }}
        focusedId={changeOpen}
        onGoToScene={(eventId) => {
          const view = viewRef.current
          if (!view) return
          const headings = view.state.field(headingsField)
          const i = headings.findIndex((h) => h.id === eventId)
          if (i < 0) return
          view.dispatch({
            ...(headings[i].kind === 'scene' ? toProse(view.state, i) : { selection: { anchor: headings[i].pos } }),
            effects: EditorView.scrollIntoView(headingScrollPos(headings, i), { y: 'start', yMargin: 16 }),
          })
          view.focus()
          const place = placeInBook(view.state, view.state.selection.main.head)
          if (place) {
            if (place.sceneId) enteredScene.current = place.sceneId
            onPlaceRef.current?.(place)
          }
        }}
      />
    )}
    {notesPanel && (notesBeside
      ? <div className="flex w-72 shrink-0 lg:w-80">{notesPanel}</div>
      : <div className="absolute inset-y-0 right-0 z-20 flex w-full max-w-sm shadow-xl">{notesPanel}</div>)}
    </div>
  )
}

/** Where the caret is, as a heading and an offset from it — positions do not survive a rebuild. */
function placeOf(state: EditorState): { id: string; offset: number } | null {
  return placeAt(state, state.selection.main.head)
}

function placeAt(state: EditorState, pos: number): { id: string; offset: number } | null {
  let found: { id: string; offset: number } | null = null
  for (const h of state.field(headingsField)) if (h.pos <= pos) found = { id: h.id, offset: pos - h.pos }
  return found
}

function positionOf(state: EditorState, place: { id: string; offset: number } | null): number | null {
  if (!place) return null
  const headings = state.field(headingsField)
  const i = headings.findIndex((h) => h.id === place.id)
  if (i < 0) return null
  // Before the next heading's line break, or anywhere up to the end of the book.
  const end = headings[i + 1] ? headings[i + 1].pos - 1 : state.doc.length
  return Math.min(headings[i].pos + place.offset, Math.max(headings[i].pos, end))
}
