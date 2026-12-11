import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, MessageSquareQuote, Pin, RotateCcw, Search } from 'lucide-react'
import type { Character } from '@/types'
import { useBookOf } from '@/db/hooks/useSeries'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { useCharacters } from '@/db/hooks/useCharacters'
import { useWorldChapters, useWorldEvents } from '@/db/hooks/useTimeline'
import { useShowMoment } from '@/db/hooks/useShowMoment'
import { pinSpeechTurn, unpinSpeechTurn, useBookSpeech, type BookSpeechData } from '@/db/hooks/useSpeech'
import { charColor } from '@/lib/characterColor'
import { plural } from '@/lib/plural'
import type { SpeechTurn } from '@/lib/speech'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'

interface SpeechTabProps {
  character: Character
  bookSpeech?: BookSpeechData
}

const NOT_DIALOGUE = '__not_dialogue__'
const UNATTRIBUTED = '__unattributed__'

export function SpeechTab({ character, bookSpeech: provided }: SpeechTabProps) {
  const bookId = useBookOf(character)
  const fallback = useBookSpeech(provided ? null : bookId)
  const bookSpeech = provided ?? fallback
  const gate = useGate()
  const navigate = useNavigate()
  const showMoment = useShowMoment()
  const events = useWorldEvents(bookId)
  const chapters = useWorldChapters(bookId)
  const roster = useCharacters(bookId)

  const [query, setQuery] = useState('')
  const [pinnedOnly, setPinnedOnly] = useState(false)

  const eventById = useMemo(() => new Map(events.map((e) => [e.id, e])), [events])
  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters])
  const charById = useMemo(() => new Map(roster.map((c) => [c.id, c])), [roster])

  const myTurns = useMemo(
    () => bookSpeech.allTurns.filter((t) => t.speakerId === character.id),
    [bookSpeech.allTurns, character.id],
  )
  const pinnedCount = useMemo(() => myTurns.filter((t) => t.source === 'pinned').length, [myTurns])
  const profile = bookSpeech.patterns.byCharacter.get(character.id) ?? null
  const castAvg = bookSpeech.patterns.castAverage

  const filteredTurns = useMemo(() => {
    const q = query.trim().toLowerCase()
    return myTurns.filter((t) => {
      if (pinnedOnly && t.source !== 'pinned') return false
      if (q && !t.spoken.toLowerCase().includes(q)) return false
      return true
    })
  }, [myTurns, query, pinnedOnly])

  const grouped = useMemo(() => {
    const groups: Array<{
      eventId: string
      chapterId: string
      chapterNumber: number | null
      chapterTitle: string
      sceneTitle: string
      turns: SpeechTurn[]
    }> = []
    const byEvent = new Map<string, (typeof groups)[number]>()
    for (const turn of filteredTurns) {
      let g = byEvent.get(turn.eventId)
      if (!g) {
        const ev = eventById.get(turn.eventId)
        const ch = ev ? chapterById.get(ev.chapterId) : undefined
        g = {
          eventId: turn.eventId,
          chapterId: ev?.chapterId ?? '',
          chapterNumber: ch?.number ?? null,
          chapterTitle: ch?.title ?? '',
          sceneTitle: ev?.title?.trim() || 'Untitled scene',
          turns: [],
        }
        byEvent.set(turn.eventId, g)
        groups.push(g)
      }
      g.turns.push(turn)
    }
    return groups
  }, [filteredTurns, eventById, chapterById])

  const accent = charColor(character)

  async function handleReassign(turn: SpeechTurn, value: string) {
    const scene = bookSpeech.byScene.get(turn.eventId)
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

  function jumpToScene(eventId: string, chapterId: string) {
    showMoment(eventId)
    if (chapterId) navigate(`/worlds/${bookId}/manuscript/${chapterId}`)
    else navigate(`/worlds/${bookId}/manuscript`)
  }

  if (myTurns.length === 0) {
    return (
      <EmptyState
        icon={MessageSquareQuote}
        title={gate.active ? 'No spoken lines so far' : 'No spoken lines found yet'}
        description={
          gate.active
            ? `${character.name} has not spoken in the scenes read so far.`
            : 'Kathala attributes dialogue automatically from written scenes (quotes, dashes, guillemets, or corner brackets). Open Speech pass on Read to review or pin speakers.'
        }
        action={!gate.active && bookId ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate(`/worlds/${bookId}/manuscript`, { state: { speechPass: true } })}
          >
            Open Speech pass
          </Button>
        ) : undefined}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Writer-mode craft summary: self-relative speech patterns */}
      {!gate.active && profile && (
        <section
          aria-label="How they speak"
          className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[hsl(var(--foreground))]">How they speak</h3>
            <span className="text-xs text-[hsl(var(--muted-foreground))]">
              Measured against this book’s cast
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCell label="Spoken lines" value={String(profile.lineCount)} />
            <StatCell label="Spoken words" value={profile.wordCount.toLocaleString()} />
            <StatCell
              label="Words / turn"
              value={String(profile.wordsPerTurn)}
              hint={castAvg.speakers >= 2 ? `cast avg ${castAvg.wordsPerTurn}` : undefined}
            />
            <StatCell
              label="Share in scenes"
              value={`${Math.round(profile.sceneShare * 100)}%`}
              hint="of attributed dialogue"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[hsl(var(--border))] pt-3 text-xs text-[hsl(var(--muted-foreground))]">
            <span>{profile.wordsPerSentence} words / sentence</span>
            <span aria-hidden="true">·</span>
            <span>{Math.round(profile.questionShare * 100)}% questions</span>
            <span aria-hidden="true">·</span>
            <span>{Math.round(profile.exclamationShare * 100)}% exclamations</span>
            {profile.interruptionShare >= 0.05 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{Math.round(profile.interruptionShare * 100)}% trailing / interrupted</span>
              </>
            )}
          </div>

          {profile.distinctiveWords.length > 0 && (
            <div className="mt-3 border-t border-[hsl(var(--border))] pt-3">
              <p className="mb-1.5 text-xs font-medium text-[hsl(var(--muted-foreground))]">
                Distinctive words (vs. rest of cast)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {profile.distinctiveWords.map((dw) => (
                  <span
                    key={dw.word}
                    title={`Used ${dw.count} times (${dw.lift}× the rest of the cast)`}
                    className="inline-flex items-center gap-1 rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/50 px-2.5 py-0.5 text-xs text-[hsl(var(--foreground))]"
                  >
                    <span className="font-medium">{dw.word}</span>
                    <span className="text-[11px] tabular-nums text-[hsl(var(--muted-foreground))]">×{dw.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {profile.similarSpeakers.length > 0 && (
            <div className="mt-3 border-t border-[hsl(var(--border))] pt-3 text-xs text-[hsl(var(--muted-foreground))]">
              <span>Similar spoken rhythm to </span>
              {profile.similarSpeakers.map((sim, idx) => {
                const other = charById.get(sim.characterId)
                if (!other) return null
                return (
                  <span key={sim.characterId}>
                    {idx > 0 && ', '}
                    <Link
                      to={`/worlds/${bookId}/characters/${other.id}?tab=speech`}
                      className="font-medium text-[hsl(var(--foreground))] underline underline-offset-2"
                    >
                      {other.name}
                    </Link>
                    <span> ({plural(sim.sharedScenes, 'shared scene')})</span>
                  </span>
                )
              })}
              <span>.</span>
            </div>
          )}
        </section>
      )}

      {/* Reading-mode header */}
      {gate.active && (
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[hsl(var(--foreground))]">
            Spoken so far · {plural(myTurns.length, 'line')}
          </h3>
        </div>
      )}

      {/* Search & filter controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter spoken lines…"
            aria-label="Filter spoken lines"
            className="h-8 w-full rounded-md border border-[hsl(var(--input))] bg-[hsl(var(--background))] pl-8 pr-3 text-xs text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--ring))]"
          />
        </div>
        {!gate.active && pinnedCount > 0 && (
          <Button
            type="button"
            size="sm"
            variant={pinnedOnly ? 'secondary' : 'outline'}
            className="h-8 gap-1 text-xs"
            aria-pressed={pinnedOnly}
            onClick={() => setPinnedOnly((v) => !v)}
          >
            <Pin className="h-3 w-3" aria-hidden="true" />
            Pinned ({pinnedCount})
          </Button>
        )}
      </div>

      {/* Grouped lines by scene */}
      {grouped.length === 0 ? (
        <p className="py-6 text-center text-xs text-[hsl(var(--muted-foreground))]">
          No spoken lines match that filter.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {grouped.map((group) => {
            const ev = eventById.get(group.eventId)
            const castIds = new Set([...(ev?.involvedCharacterIds ?? []), ...(ev?.remoteCharacterIds ?? [])])
            const sceneCast = roster.filter((c) => castIds.has(c.id))
            const otherCast = roster.filter((c) => !castIds.has(c.id))

            return (
              <section
                key={group.eventId}
                aria-label={`${group.chapterNumber !== null ? `Ch. ${group.chapterNumber} ` : ''}${group.sceneTitle}`}
                className="flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => jumpToScene(group.eventId, group.chapterId)}
                    className="inline-flex min-w-0 items-center gap-1.5 text-left text-xs font-medium text-[hsl(var(--muted-foreground))] transition-colors hover:text-[hsl(var(--foreground))]"
                  >
                    <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {group.chapterNumber !== null ? `Ch. ${group.chapterNumber}` : 'Scene'}
                      {group.sceneTitle ? ` · ${group.sceneTitle}` : ''}
                    </span>
                  </button>
                  <span className="shrink-0 text-[11px] tabular-nums text-[hsl(var(--muted-foreground))]">
                    {plural(group.turns.length, 'line')}
                  </span>
                </div>

                <ul className="flex flex-col gap-1.5">
                  {group.turns.map((turn) => (
                    <li
                      key={turn.key}
                      className="flex flex-col gap-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-2.5 sm:flex-row sm:items-start sm:justify-between"
                      style={{ borderLeftWidth: '3px', borderLeftColor: accent }}
                    >
                      <p className="min-w-0 flex-1 text-sm leading-relaxed text-[hsl(var(--foreground))]">
                        “{turn.spoken}”
                      </p>

                      {!gate.active && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          {(turn.source === 'beat' || turn.source === 'alternation') && (
                            <span
                              title={turn.source === 'alternation' ? 'Inferred from two-person turn-taking' : 'Inferred from a preceding beat'}
                              className="rounded bg-[hsl(var(--muted))] px-1.5 py-0.5 text-[10px] text-[hsl(var(--muted-foreground))]"
                            >
                              Inferred
                            </span>
                          )}
                          {turn.source === 'pinned' && turn.pinId && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 gap-1 px-1.5 text-[11px] text-[hsl(var(--muted-foreground))]"
                              title="Remove manual pin and return to automatic attribution"
                              onClick={() => void unpinSpeechTurn(turn.eventId, turn.pinId!)}
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" /> Unpin
                            </Button>
                          )}
                          <select
                            aria-label={`Speaker for "${turn.spoken.slice(0, 40)}"`}
                            value={turn.speakerId ?? UNATTRIBUTED}
                            onChange={(e) => void handleReassign(turn, e.target.value)}
                            className="h-7 max-w-[160px] rounded border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-1.5 text-[11px] text-[hsl(var(--foreground))] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--ring))]"
                          >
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
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

function StatCell({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-[11px] text-[hsl(var(--muted-foreground))]">{label}</span>
      <span className="text-lg font-semibold tabular-nums text-[hsl(var(--foreground))]">{value}</span>
      {hint && <span className="text-[11px] text-[hsl(var(--muted-foreground))]">{hint}</span>}
    </div>
  )
}
