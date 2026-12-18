import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { settingsPath } from '@/lib/settingsGroups'
import { Link } from 'react-router-dom'
import { ArrowRight, MessageSquareQuote, RotateCcw, X } from 'lucide-react'
import type { Character, WorldEvent } from '@/types'
import { useCharacters } from '@/db/hooks/useCharacters'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { useWorld } from '@/db/hooks/useWorlds'
import { pinSpeechTurn, unpinSpeechTurn } from '@/db/hooks/useSpeech'
import { charColor } from '@/lib/characterColor'
import { assignSceneSpeechColors } from '@/lib/speechColors'
import type { ManuscriptChapter } from '@/lib/manuscriptCompile'
import { plural } from '@/lib/plural'
import { prosePassRollup, type ProsePassRollup } from '@/lib/prosePassNav'
import { attributeBookSpeech, type AttributionSource, type SceneSpeech, type SpeechTurn } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import type { ScenePass } from './SceneXRay'

/*
  The speech pass on Read: spoken turns underlined in each speaker's colour on
  the page, and listed beside the page to isolate one character or a
  two-character exchange, or pin ambiguous lines with one click. In reading mode
  (`readOnly`), only the coloured underlines are drawn — gated to reached scenes
  and revealed speakers — while the "In this scene" panel stays in place as the
  colour key, with no controls to assign or pin speakers.
*/

const UNATTRIBUTED = '__unattributed__'
const NOT_DIALOGUE = '__not_dialogue__'

const SOURCE_LABEL: Record<AttributionSource, string> = {
  pinned: 'Pinned',
  named: 'Named in paragraph',
  continuation: 'Continued speech',
  beat: 'Preceding beat',
  alternation: 'Turn-taking',
  unattributed: 'Unattributed',
}

export interface SpeechPass {
  /** Whether a paragraph should dim while a speaker/exchange focus filter is active. */
  paragraphDimmed: (eventId: string, p: number) => boolean
  /** A span of a scene's prose with spoken stretches underlined in each speaker's colour. */
  marked: (eventId: string, p: number, s: number, text: string) => ReactNode
  /** Per-scene categorical speech colour for a speaker with attributed lines in that scene. */
  colorFor: (eventId: string | null, characterId: string) => string | undefined
  /** Quiet reader-mode notice when the scene in view has no attributed speakers to underline. */
  statusFor: (eventId: string | null) => string | null
  /** Writer-only side panel for filtering and pinning speakers; null in reading mode. */
  side: ScenePass | null
}

export function useSpeechPass(
  worldId: string | null,
  chapters: readonly ManuscriptChapter[],
  events: readonly WorldEvent[],
  options: { readOnly?: boolean } = {},
): SpeechPass | null {
  const readOnly = Boolean(options.readOnly)
  const gate = useGate()
  const world = useWorld(worldId)
  const characters = useCharacters(worldId)
  const [focusIds, setFocusIds] = useState<string[]>([])
  const [unattributedOnly, setUnattributedOnly] = useState(false)
  const [overrideScene, setOverrideScene] = useState<{ forObserved: string | null; target: string } | null>(null)

  const dialogueStyle = world?.dialogueStyle ?? 'auto'
  const sceneOrder = useMemo(
    () => chapters.flatMap((ch) => ch.scenes.filter((s) => s.written).map((s) => s.eventId)),
    [chapters],
  )

  const byScene = useMemo(() => {
    if (!worldId) return new Map<string, SceneSpeech>()
    const eventById = new Map(events.map((e) => [e.id, e]))
    const scenes = chapters.flatMap((ch) =>
      ch.scenes
        .filter((s) => s.written && s.text.trim().length > 0 && (!readOnly || !gate.active || gate.hasReached(s.eventId)))
        .map((s) => {
          const ev = eventById.get(s.eventId)
          if (!ev) return null
          return { event: ev, prose: s.text }
        })
        .filter((x): x is { event: WorldEvent; prose: string } => x !== null),
    )
    return attributeBookSpeech(scenes, characters, dialogueStyle, gate.active ? gate.identityOf : undefined).byScene
  }, [worldId, chapters, events, characters, dialogueStyle, readOnly, gate])

  const charById = useMemo(() => new Map(characters.map((c) => [c.id, c])), [characters])
  const eventById = useMemo(() => new Map(events.map((e) => [e.id, e])), [events])
  const chapterNumById = useMemo(() => new Map(chapters.map((c) => [c.id, c.number])), [chapters])

  return useMemo(() => {
    if (!worldId) return null

    const focusSet = readOnly ? new Set<string>() : new Set(focusIds)
    const rangesCache = new Map<string, Array<{ start: number; end: number; turn: SpeechTurn }>>()
    const colorsCache = new Map<string, Map<string, string>>()

    const colorsOf = (eventId: string): Map<string, string> => {
      let cached = colorsCache.get(eventId)
      if (!cached) {
        const scene = byScene.get(eventId)
        const speakerIds = (scene?.turns ?? [])
          .map((t) => t.speakerId)
          .filter((id): id is string => !!id && charById.has(id))
        cached = assignSceneSpeechColors(speakerIds, charById)
        colorsCache.set(eventId, cached)
      }
      return cached
    }

    const colorFor = (eventId: string | null, characterId: string): string | undefined => {
      if (!eventId) return undefined
      return colorsOf(eventId).get(characterId)
    }

    const statusFor = (eventId: string | null): string | null => {
      if (!readOnly || !eventId) return null
      if (gate.active && !gate.hasReached(eventId)) return null
      const scene = byScene.get(eventId)
      if (!scene || scene.turns.length === 0) return 'No spoken lines in this scene.'
      if (colorsOf(eventId).size === 0) return 'No speakers named in this scene.'
      return null
    }

    const rangesOf = (eventId: string) => {
      let cached = rangesCache.get(eventId)
      if (!cached) {
        const scene = byScene.get(eventId)
        cached = (scene?.turns ?? [])
          .flatMap((turn) => turn.spans.map((sp) => ({ start: sp.start, end: sp.end, turn })))
          .sort((a, b) => a.start - b.start)
        rangesCache.set(eventId, cached)
      }
      return cached
    }

    const paragraphDimmed = (eventId: string, p: number): boolean => {
      if (focusSet.size === 0) return false
      const scene = byScene.get(eventId)
      if (!scene) return true
      return !scene.turns.some((t) => t.paragraph === p && t.speakerId !== null && focusSet.has(t.speakerId))
    }

    const marked = (eventId: string, p: number, s: number, text: string): ReactNode => {
      const scene = byScene.get(eventId)
      const at = scene?.plain.paragraphs[p]?.spans[s]?.start
      if (at === undefined) return text
      const end = at + text.length
      const here = rangesOf(eventId).filter((r) => r.end > at && r.start < end)
      if (here.length === 0) return text

      const sceneColors = colorsOf(eventId)
      const out: ReactNode[] = []
      let from = at
      for (const r of here) {
        const a = Math.max(r.start, from)
        const b = Math.min(r.end, end)
        if (b <= a) continue
        if (a > from) out.push(text.slice(from - at, a - at))

        const speaker = r.turn.speakerId ? charById.get(r.turn.speakerId) : undefined
        const slice = text.slice(a - at, b - at)
        if (speaker) {
          const color = sceneColors.get(speaker.id) ?? charColor(speaker)
          const emphasized = focusSet.size === 0 || focusSet.has(speaker.id)
          out.push(
            <mark
              key={a}
              data-speech-speaker={speaker.id}
              data-speech-source={r.turn.source}
              title={readOnly ? speaker.name : `${speaker.name} (${SOURCE_LABEL[r.turn.source]})`}
              className={cn(
                'rounded-sm bg-transparent text-inherit underline decoration-2 underline-offset-4',
                !emphasized && 'opacity-50',
              )}
              style={{ textDecorationColor: color }}
            >
              {slice}
            </mark>,
          )
        } else if (readOnly) {
          // Reading mode never prompts the reader to assign speakers or leaks unrevealed cast.
          out.push(slice)
        } else {
          out.push(
            <mark
              key={a}
              data-speech-unattributed=""
              title="Unattributed dialogue — assign a speaker in Speech pass"
              className="rounded-sm bg-transparent text-inherit underline decoration-amber-500 decoration-dashed decoration-2 underline-offset-4"
            >
              {slice}
            </mark>,
          )
        }
        from = b
      }
      if (from < end) out.push(text.slice(from - at))
      return <Fragment>{out}</Fragment>
    }

    const toggleFocus = (id: string) => {
      setUnattributedOnly(false)
      setFocusIds((prev) => {
        if (prev.includes(id)) return prev.filter((x) => x !== id)
        // Allow solo (1) or two-character exchange (2).
        if (prev.length >= 2) return [prev[1], id]
        return [...prev, id]
      })
    }

    const unattributedIn = (id: string) => (byScene.get(id)?.turns ?? []).filter((t) => !t.speakerId).length

    return {
      paragraphDimmed,
      marked,
      colorFor,
      statusFor,
      side: readOnly ? null : {
        name: 'Speech pass',
        icon: MessageSquareQuote,
        list: (observedEventId: string | null) => {
          const activeEventId =
            overrideScene && overrideScene.forObserved === observedEventId && byScene.has(overrideScene.target)
              ? overrideScene.target
              : observedEventId
          const activeEvent = activeEventId ? (eventById.get(activeEventId) ?? null) : null
          const activeChapterNum = activeEvent ? chapterNumById.get(activeEvent.chapterId) : undefined
          const showingOtherScene = activeEventId !== null && activeEventId !== observedEventId
          const sceneHeading = activeEvent
            ? [activeChapterNum !== undefined ? `Ch. ${activeChapterNum}` : null, activeEvent.title?.trim() || null].filter(Boolean).join(' · ')
            : null
          return (
            <SpeechPassList
              worldId={worldId}
              eventId={activeEventId}
              scene={activeEventId ? (byScene.get(activeEventId) ?? null) : null}
              event={activeEvent}
              sceneHeading={showingOtherScene ? sceneHeading : null}
              rollup={prosePassRollup(sceneOrder, unattributedIn, activeEventId)}
              onJumpToScene={(targetId) => {
                setOverrideScene({ forObserved: observedEventId, target: targetId })
                const el = document.querySelector<HTMLElement>(`[data-scene-event-id="${CSS.escape(targetId)}"]`)
                el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
              characters={characters}
              charById={charById}
              colorFor={(id) => (activeEventId ? colorsOf(activeEventId).get(id) : undefined)}
              focusIds={focusIds}
              onToggleFocus={toggleFocus}
              onClearFocus={() => setFocusIds([])}
              unattributedOnly={unattributedOnly}
              onToggleUnattributed={() => {
                setFocusIds([])
                setUnattributedOnly((v) => !v)
              }}
            />
          )
        },
      },
    }
  }, [worldId, readOnly, gate, byScene, sceneOrder, characters, charById, eventById, chapterNumById, focusIds, unattributedOnly, overrideScene])
}

function SpeechPassList({
  worldId,
  eventId,
  scene,
  event,
  sceneHeading,
  rollup,
  onJumpToScene,
  characters,
  charById,
  colorFor,
  focusIds,
  onToggleFocus,
  onClearFocus,
  unattributedOnly,
  onToggleUnattributed,
}: {
  worldId: string
  eventId: string | null
  scene: SceneSpeech | null
  event: WorldEvent | null
  sceneHeading: string | null
  rollup: ProsePassRollup
  onJumpToScene: (targetId: string) => void
  characters: readonly Character[]
  charById: ReadonlyMap<string, Character>
  colorFor: (characterId: string) => string | undefined
  focusIds: readonly string[]
  onToggleFocus: (id: string) => void
  onClearFocus: () => void
  unattributedOnly: boolean
  onToggleUnattributed: () => void
}) {
  const quiet = 'px-1.5 py-1 text-xs text-[hsl(var(--muted-foreground))]'

  if (!eventId) {
    return <p className={quiet}>Scroll to a scene to inspect its spoken lines.</p>
  }

  const turns = scene?.turns ?? []
  const excluded = (scene?.allTurns ?? []).filter((t) => t.excluded)
  const unattributedCount = turns.filter((t) => !t.speakerId).length

  // Speakers in this scene, sorted by line count descending.
  const speakerCounts = new Map<string, number>()
  for (const t of turns) {
    if (t.speakerId) speakerCounts.set(t.speakerId, (speakerCounts.get(t.speakerId) ?? 0) + 1)
  }
  const speakers = [...speakerCounts.entries()]
    .map(([id, count]) => ({ char: charById.get(id), count }))
    .filter((x): x is { char: Character; count: number } => !!x.char)
    .sort((a, b) => b.count - a.count || a.char.name.localeCompare(b.char.name))

  const focusSet = new Set(focusIds)
  const visibleTurns = turns.filter((t) => {
    if (unattributedOnly) return !t.speakerId
    if (focusSet.size > 0) return t.speakerId !== null && focusSet.has(t.speakerId)
    return true
  })

  const castIds = new Set([...(event?.involvedCharacterIds ?? []), ...(event?.remoteCharacterIds ?? [])])
  const sceneCast = characters.filter((c) => castIds.has(c.id))
  const otherCast = characters.filter((c) => !castIds.has(c.id))

  const jumpToParagraph = (paragraph: number) => {
    const el = document.querySelector<HTMLElement>(
      `[data-scene-event-id="${CSS.escape(eventId)}"] [data-p="${paragraph}"]`,
    )
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const assign = async (turn: SpeechTurn, value: string) => {
    if (!scene) return
    if (value === UNATTRIBUTED) {
      if (turn.pinId) await unpinSpeechTurn(turn.eventId, turn.pinId)
      return
    }
    const speakerId = value === NOT_DIALOGUE ? null : value
    await pinSpeechTurn({
      eventId: turn.eventId,
      plainText: scene.plain.text,
      start: turn.start,
      end: turn.end,
      speakerId,
      existingPinId: turn.pinId,
    })
  }

  const focusedNames = focusIds
    .map((id) => charById.get(id)?.name)
    .filter((n): n is string => !!n)

  return (
    <div className="flex flex-col gap-2.5">
      {sceneHeading && (
        <p className="px-1.5 text-[11px] font-medium text-[hsl(var(--foreground))]">
          {sceneHeading}
        </p>
      )}
      {turns.length === 0 && excluded.length === 0 ? (
        <p className={quiet}>No dialogue detected in this scene.</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-1 px-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
            <span>
              {plural(turns.length, 'line')}
              {unattributedCount > 0 ? ` · ${unattributedCount} unattributed` : ''}
            </span>
            {focusIds.length > 0 && (
              <button
                type="button"
                onClick={onClearFocus}
                className="inline-flex items-center gap-0.5 text-[11px] underline underline-offset-2 hover:text-[hsl(var(--foreground))]"
              >
                <X className="h-3 w-3" aria-hidden="true" /> Clear
              </button>
            )}
          </div>

          {/* Speaker focus chips (select 1 for solo, 2 for a conversation exchange) */}
          {(speakers.length > 0 || unattributedCount > 0) && (
            <div className="flex flex-wrap gap-1 px-1" role="group" aria-label="Focus on speakers">
              {speakers.map(({ char, count }) => {
                const active = focusSet.has(char.id)
                return (
                  <button
                    key={char.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onToggleFocus(char.id)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                      active
                        ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))] font-medium'
                        : 'border-[hsl(var(--border))] bg-[hsl(var(--background))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]',
                    )}
                    title={active ? `Remove ${char.name} from focus` : `Focus on ${char.name} (pick up to 2 for an exchange)`}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colorFor(char.id) ?? charColor(char) }} aria-hidden="true" />
                    <span className="max-w-[100px] truncate">{char.name}</span>
                    <span className="tabular-nums opacity-75">{count}</span>
                  </button>
                )
              })}
              {unattributedCount > 0 && (
                <button
                  type="button"
                  aria-pressed={unattributedOnly}
                  onClick={onToggleUnattributed}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                    unattributedOnly
                      ? 'border-amber-500 bg-amber-500/15 font-medium text-[hsl(var(--foreground))]'
                      : 'border-[hsl(var(--border))] bg-[hsl(var(--background))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]',
                  )}
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                  <span>Unattributed</span>
                  <span className="tabular-nums opacity-75">{unattributedCount}</span>
                </button>
              )}
            </div>
          )}

          {focusedNames.length > 0 && (
            <p className="px-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
              Focusing on <span className="font-medium text-[hsl(var(--foreground))]">{focusedNames.join(' & ')}</span>.
              {focusIds.length === 1 && (
                <>
                  {' '}
                  <Link
                    to={`/worlds/${worldId}/characters/${focusIds[0]}?tab=speech`}
                    className="underline underline-offset-2 hover:text-[hsl(var(--foreground))]"
                  >
                    Open Speech tab
                  </Link>
                </>
              )}
            </p>
          )}

          {visibleTurns.length === 0 ? (
            <p className={quiet}>No lines in this scene match the current filter.</p>
          ) : (
            <ul aria-label="Spoken lines in this scene" className="flex flex-col gap-1.5">
              {visibleTurns.map((turn) => {
                const speaker = turn.speakerId ? charById.get(turn.speakerId) : undefined
                return (
                  <li
                    key={turn.key}
                    className="rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2 py-1.5 text-xs"
                    style={speaker ? { borderLeftWidth: '3px', borderLeftColor: colorFor(speaker.id) ?? charColor(speaker) } : undefined}
                  >
                    <button
                      type="button"
                      onClick={() => jumpToParagraph(turn.paragraph)}
                      className="line-clamp-2 block w-full text-left text-[hsl(var(--foreground))] hover:underline"
                      title={turn.spoken}
                    >
                      “{turn.spoken}”
                    </button>
                    <div className="mt-1.5 flex items-center gap-1">
                      <select
                        aria-label={`Speaker for "${turn.spoken.slice(0, 40)}"`}
                        value={turn.speakerId ?? UNATTRIBUTED}
                        onChange={(e) => void assign(turn, e.target.value)}
                        className="h-6 min-w-0 flex-1 rounded border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-1 text-[11px] text-[hsl(var(--foreground))] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--ring))]"
                      >
                        <option value={UNATTRIBUTED}>Unattributed</option>
                        {sceneCast.length > 0 && (
                          <optgroup label="In this scene">
                            {sceneCast.map((c) => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                          </optgroup>
                        )}
                        {otherCast.length > 0 && (
                          <optgroup label={sceneCast.length > 0 ? 'Other characters' : 'Characters'}>
                            {otherCast.map((c) => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                          </optgroup>
                        )}
                        <option value={NOT_DIALOGUE}>Not dialogue</option>
                      </select>
                      {(turn.source === 'beat' || turn.source === 'alternation') && (
                        <span
                          title={`Inferred via ${SOURCE_LABEL[turn.source].toLowerCase()}`}
                          className="shrink-0 rounded bg-[hsl(var(--muted))] px-1.5 py-0.5 text-[10px] text-[hsl(var(--muted-foreground))]"
                        >
                          Inferred
                        </span>
                      )}
                      {turn.source === 'pinned' && turn.pinId && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-6 w-6 shrink-0 p-0 text-[hsl(var(--muted-foreground))]"
                          aria-label="Remove manual pin"
                          title="Remove manual pin"
                          onClick={() => void unpinSpeechTurn(turn.eventId, turn.pinId!)}
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {excluded.length > 0 && (
            <div className="border-t border-[hsl(var(--border))] pt-2">
              <p className="mb-1 px-1.5 text-[11px] font-medium text-[hsl(var(--muted-foreground))]">
                Marked not dialogue ({excluded.length})
              </p>
              <ul className="flex flex-col gap-1">
                {excluded.map((turn) => (
                  <li key={turn.key} className="flex items-center justify-between gap-1 px-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
                    <span className="truncate">“{turn.spoken}”</span>
                    {turn.pinId && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-5 shrink-0 px-1.5 text-[11px]"
                        onClick={() => void unpinSpeechTurn(turn.eventId, turn.pinId!)}
                      >
                        Restore
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {rollup.otherFindings > 0 && rollup.nextSceneId && (
        <div className="flex flex-col gap-1 border-t border-[hsl(var(--border))] px-1.5 pt-2 text-[11px] text-[hsl(var(--muted-foreground))]">
          <span>{plural(rollup.otherFindings, 'unattributed line')} in {plural(rollup.otherScenes, 'other scene')}.</span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 w-fit gap-1 px-1.5 text-[11px] text-[hsl(var(--foreground))]"
            onClick={() => onJumpToScene(rollup.nextSceneId!)}
          >
            Next unattributed scene <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Button>
        </div>
      )}

      <Link
        to={settingsPath(worldId, 'settings-prose-checks')}
        state={{ section: 'settings-prose-checks' }}
        className="px-1.5 text-[11px] text-[hsl(var(--muted-foreground))] underline underline-offset-2"
      >
        Dialogue punctuation style
      </Link>
    </div>
  )
}
