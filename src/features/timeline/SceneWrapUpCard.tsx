import { useMemo, useState } from 'react'
import { Check, MapPin, Clock, Plus, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { buildWrapUpHeader, suggestWrapUpCharacters } from '@/lib/sceneWrapUp'
import { looksLikeTime } from '@/lib/sceneTime'

const INITIAL_CAST_LIMIT = 10
const NONE_PLACE = '__none__'

export interface SceneWrapUpCardProps {
  sceneTitle: string
  prose: string
  characters: ReadonlyArray<{ id: string; name: string; aliases?: readonly string[] }>
  markers: ReadonlyArray<{ id: string; name: string }>
  onApply: (headerBlock: string) => void
  onIgnore: () => void
  className?: string
}

/**
 * Compact, ignorable scene wrap-up strip shown above the Page when the writer
 * leaves a freshly drafted scene with no cast, setting, or timing yet.
 * Never steals focus from the editor; fills in the native scene header block.
 */
export function SceneWrapUpCard({
  sceneTitle,
  prose,
  characters,
  markers,
  onApply,
  onIgnore,
  className,
}: SceneWrapUpCardProps) {
  const mentionedIds = useMemo(
    () => new Set(suggestWrapUpCharacters(prose, characters)),
    [prose, characters],
  )
  const orderedCharacters = useMemo(() => {
    const mentioned = characters.filter((c) => mentionedIds.has(c.id))
    const rest = characters.filter((c) => !mentionedIds.has(c.id))
    return [...mentioned, ...rest]
  }, [characters, mentionedIds])

  const [selectedCharIds, setSelectedCharIds] = useState<string[]>([])
  const [placeId, setPlaceId] = useState<string>('')
  const [whenText, setWhenText] = useState<string>('')
  const [showAllCast, setShowAllCast] = useState(false)

  const visibleCharacters = showAllCast
    ? orderedCharacters
    : orderedCharacters.slice(0, Math.max(INITIAL_CAST_LIMIT, mentionedIds.size))
  const hiddenCount = orderedCharacters.length - visibleCharacters.length

  function toggleChar(id: string) {
    setSelectedCharIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const selectedNames = useMemo(
    () => selectedCharIds
      .map((id) => characters.find((c) => c.id === id)?.name)
      .filter((n): n is string => !!n),
    [selectedCharIds, characters],
  )
  const selectedPlaceName = useMemo(
    () => markers.find((m) => m.id === placeId)?.name ?? null,
    [placeId, markers],
  )

  const headerBlock = useMemo(
    () => buildWrapUpHeader({ place: selectedPlaceName, characters: selectedNames, when: whenText }),
    [selectedPlaceName, selectedNames, whenText],
  )
  const timingHint = whenText.trim().length > 0 && !looksLikeTime(whenText.trim())

  return (
    <div className={className}>
      <section
        aria-label="Scene wrap-up"
        className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3.5 py-2.5 text-xs shadow-sm"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium text-[hsl(var(--foreground))]">
              Wrap up “{sceneTitle || 'Untitled scene'}”
            </p>
            <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
              Fill in its scene header (cast, place, or timing), or ignore and keep writing.
            </p>
          </div>
          <button
            type="button"
            onClick={onIgnore}
            aria-label="Dismiss scene wrap-up"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-2.5 flex flex-col gap-2">
          {orderedCharacters.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] text-[hsl(var(--muted-foreground))]">
                <Users className="h-3 w-3" aria-hidden="true" /> Cast
              </span>
              {visibleCharacters.map((ch) => {
                const picked = selectedCharIds.includes(ch.id)
                const mentioned = mentionedIds.has(ch.id)
                return (
                  <button
                    key={ch.id}
                    type="button"
                    aria-pressed={picked}
                    onClick={() => toggleChar(ch.id)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] pointer-coarse:min-h-9',
                      picked
                        ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent))] font-medium text-[hsl(var(--foreground))]'
                        : mentioned
                          ? 'border-dashed border-[hsl(var(--border))] bg-transparent text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent)/0.6)]'
                          : 'border-[hsl(var(--border))] bg-transparent text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.5)] hover:text-[hsl(var(--foreground))]',
                    )}
                  >
                    {picked
                      ? <Check className="h-2.5 w-2.5" aria-hidden="true" />
                      : mentioned
                        ? <Plus className="h-2.5 w-2.5 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
                        : null}
                    {ch.name}
                  </button>
                )
              })}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllCast(true)}
                  className="rounded px-1.5 py-0.5 text-[11px] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:underline"
                >
                  +{hiddenCount} more
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {markers.length > 0 && (
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3 w-3 shrink-0 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
                <Select
                  value={placeId || NONE_PLACE}
                  onValueChange={(v) => setPlaceId(v === NONE_PLACE ? '' : v)}
                >
                  <SelectTrigger aria-label="Scene place" className="h-7 w-44 text-xs">
                    <SelectValue placeholder="Place (optional)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_PLACE} className="text-xs">No place</SelectItem>
                    {markers.map((m) => (
                      <SelectItem key={m.id} value={m.id} className="text-xs">{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <Clock className="h-3 w-3 shrink-0 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
              <Input
                aria-label="Scene timing"
                value={whenText}
                onChange={(e) => setWhenText(e.target.value)}
                placeholder="+1 day, same day, day 3…"
                className="h-7 w-48 text-xs"
              />
            </div>

            <div className="ml-auto flex items-center gap-1.5">
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2.5 text-xs" onClick={onIgnore}>
                Ignore
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={!headerBlock}
                onClick={() => { if (headerBlock) onApply(headerBlock) }}
              >
                Add to header
              </Button>
            </div>
          </div>
          {timingHint && (
            <p role="status" className="text-[11px] text-[hsl(var(--warning))]">
              Unrecognized timing — try “+1 day”, “same day”, or “day 3”.
            </p>
          )}
        </div>
      </section>
    </div>
  )
}
