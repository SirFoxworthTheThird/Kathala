import { wordCount } from '@/lib/manuscript'
import { formatSceneHeader } from '@/lib/sceneHeader'
import { looksLikeTime } from '@/lib/sceneTime'

/** Minimum drafted prose words before leaving a scene offers a wrap-up header card. */
export const WRAP_UP_MIN_WORDS = 25

/** localStorage key holding the scene IDs whose wrap-up card the writer dismissed in `worldId`. */
export const wrapUpDismissedKey = (worldId: string) => `kathala-wrapup-dismissed-${worldId}`

export function readDismissedWrapUps(worldId: string): Set<string> {
  try {
    const raw = localStorage.getItem(wrapUpDismissedKey(worldId))
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === 'string')) : new Set()
  } catch {
    return new Set()
  }
}

export function dismissWrapUp(worldId: string, sceneId: string): Set<string> {
  const next = readDismissedWrapUps(worldId)
  next.add(sceneId)
  try {
    localStorage.setItem(wrapUpDismissedKey(worldId), JSON.stringify([...next]))
  } catch {
    /* private mode */
  }
  return next
}

export interface WrapUpEventShape {
  id: string
  involvedCharacterIds: readonly string[]
  remoteCharacterIds?: readonly string[]
  locationMarkerId: string | null
  travelDays: number | null
  inWorldTime: number | null
}

/**
 * Whether leaving `event` should surface the ignorable Scene Wrap-Up card.
 *
 * Fires only when a scene has real prose (`>= WRAP_UP_MIN_WORDS`), has no
 * recorded cast, setting, timing, or header block yet, has at least one
 * character or place in the world to pick from, and has not been dismissed.
 */
export function needsSceneWrapUp(args: {
  event: WrapUpEventShape
  prose: string
  hasHeader: boolean
  hasCastOrPlaces: boolean
  dismissedIds: ReadonlySet<string>
}): boolean {
  const { event, prose, hasHeader, hasCastOrPlaces, dismissedIds } = args
  if (!hasCastOrPlaces) return false
  if (hasHeader) return false
  if (dismissedIds.has(event.id)) return false
  if (event.involvedCharacterIds.length > 0) return false
  if ((event.remoteCharacterIds?.length ?? 0) > 0) return false
  if (event.locationMarkerId != null) return false
  if (event.travelDays != null || event.inWorldTime != null) return false
  return wordCount(prose) >= WRAP_UP_MIN_WORDS
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Return character IDs whose name or alias appears as a whole word in `prose`,
 * preserving roster order so the wrap-up card can float likely cast members first.
 */
export function suggestWrapUpCharacters(
  prose: string,
  characters: ReadonlyArray<{ id: string; name: string; aliases?: readonly string[] }>,
): string[] {
  if (!prose.trim() || characters.length === 0) return []
  const matched: string[] = []
  for (const ch of characters) {
    const names = [ch.name, ...(ch.aliases ?? [])].map((n) => n.trim()).filter((n) => n.length >= 2)
    if (names.some((n) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(n)}(?![\\p{L}\\p{N}])`, 'iu').test(prose))) {
      matched.push(ch.id)
    }
  }
  return matched
}

/**
 * Format the wrap-up card's selections as a native Kathala scene header block.
 * Returns `''` when nothing valid is selected (including a When-only string
 * that `looksLikeTime` would not recognize as a header).
 */
export function buildWrapUpHeader(input: {
  place?: string | null
  characters: readonly string[]
  when?: string | null
}): string {
  const place = input.place?.trim() || null
  const characters = input.characters.map((n) => n.trim()).filter(Boolean)
  const when = input.when?.trim() || undefined
  if (!place && characters.length === 0 && (!when || !looksLikeTime(when))) return ''
  return formatSceneHeader({ place, characters, when })
}
