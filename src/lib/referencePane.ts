import { compareByPosition } from './fractionalOrder'
import { inBookChapterOrder } from './timelineOrder'
import type { Chapter, Character, LorePage, Timeline, WorldEvent } from '@/types'

export type ReferenceKind = 'scene' | 'character' | 'lore'

const REFERENCE_KINDS: readonly ReferenceKind[] = ['scene', 'character', 'lore']

export interface ReferenceTarget {
  kind: ReferenceKind
  id: string | null
}

type RefChapter = Pick<Chapter, 'id' | 'number' | 'title' | 'timelineId'>
type RefEvent = Pick<WorldEvent, 'id' | 'chapterId' | 'timelineId' | 'title' | 'sortOrder'>
type RefTimeline = Pick<Timeline, 'id' | 'createdAt' | 'position'>

export interface OrderedReferenceScene<
  E extends RefEvent = RefEvent,
  C extends RefChapter = RefChapter,
> {
  event: E
  chapter: C
  /** True for the scene immediately before `currentSceneId` in reading order. */
  isPrevious: boolean
  /** True when this scene is the one the caret is currently in. */
  isCurrent: boolean
}

export interface OrderedReferenceCharacter<C extends Pick<Character, 'id' | 'name'> = Pick<Character, 'id' | 'name'>> {
  character: C
  inCurrentScene: boolean
}

export interface OrderedReferenceLore<
  L extends Pick<LorePage, 'id' | 'title' | 'linkedEntityIds' | 'visibleFromEventId'> = Pick<LorePage, 'id' | 'title' | 'linkedEntityIds' | 'visibleFromEventId'>,
> {
  page: L
  linkedToScene: boolean
}

export interface ReferenceCandidates {
  scenes: readonly { event: { id: string }; isCurrent: boolean }[]
  characters: readonly { character: { id: string } }[]
  lore: readonly { page: { id: string } }[]
}

function compareText(a: string, b: string, idA: string, idB: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base' }) || idA.localeCompare(idB)
}

/**
 * Orders scenes in reading order (matching the Page), lifting the immediately
 * preceding scene to index 0 so the Reference Pane defaults to what just
 * happened without pinning the scene the writer is already editing.
 */
export function orderReferenceScenes<E extends RefEvent, C extends RefChapter>(
  chapters: readonly C[],
  events: readonly E[],
  currentSceneId: string | null,
  timelines: readonly RefTimeline[] = [],
): OrderedReferenceScene<E, C>[] {
  const orderedChapters = inBookChapterOrder(chapters, timelines)
  const eventsByChapter = new Map<string, E[]>()
  for (const ev of events) {
    const list = eventsByChapter.get(ev.chapterId)
    if (list) list.push(ev)
    else eventsByChapter.set(ev.chapterId, [ev])
  }

  const readingOrder: Array<{ event: E; chapter: C }> = []
  for (const ch of orderedChapters) {
    const chEvents = eventsByChapter.get(ch.id)
    if (!chEvents) continue
    chEvents.sort(compareByPosition)
    for (const ev of chEvents) readingOrder.push({ event: ev, chapter: ch })
  }

  if (readingOrder.length === 0) return []

  const currentIdx = currentSceneId
    ? readingOrder.findIndex((entry) => entry.event.id === currentSceneId)
    : -1
  const prevId = currentIdx > 0 ? readingOrder[currentIdx - 1].event.id : null

  const out: OrderedReferenceScene<E, C>[] = []
  if (prevId !== null) {
    const prev = readingOrder[currentIdx - 1]
    out.push({ event: prev.event, chapter: prev.chapter, isPrevious: true, isCurrent: false })
  }
  for (const entry of readingOrder) {
    if (entry.event.id === prevId) continue
    out.push({
      event: entry.event,
      chapter: entry.chapter,
      isPrevious: false,
      isCurrent: currentSceneId !== null && entry.event.id === currentSceneId,
    })
  }
  return out
}

/**
 * Orders characters with the current scene's cast first (alphabetical),
 * followed by the rest of the cast (alphabetical).
 */
export function orderReferenceCharacters<C extends Pick<Character, 'id' | 'name'>>(
  characters: readonly C[],
  presentCharacterIds: readonly string[],
): OrderedReferenceCharacter<C>[] {
  const present = new Set(presentCharacterIds)
  const inScene: C[] = []
  const rest: C[] = []
  for (const ch of characters) {
    if (present.has(ch.id)) inScene.push(ch)
    else rest.push(ch)
  }
  inScene.sort((a, b) => compareText(a.name, b.name, a.id, b.id))
  rest.sort((a, b) => compareText(a.name, b.name, a.id, b.id))
  return [
    ...inScene.map((character) => ({ character, inCurrentScene: true })),
    ...rest.map((character) => ({ character, inCurrentScene: false })),
  ]
}

/**
 * Orders lore pages with pages linked to the current scene first — either
 * revealed at `currentSceneId` or linked to a present character / place — then
 * the remaining pages alphabetically.
 */
export function orderReferenceLore<
  L extends Pick<LorePage, 'id' | 'title' | 'linkedEntityIds' | 'visibleFromEventId'>,
>(
  lorePages: readonly L[],
  presentCharacterIds: readonly string[],
  currentSceneId: string | null,
  currentLocationId: string | null = null,
): OrderedReferenceLore<L>[] {
  const entityIds = new Set(presentCharacterIds)
  if (currentLocationId) entityIds.add(currentLocationId)

  const linked: L[] = []
  const rest: L[] = []
  for (const page of lorePages) {
    const revealedHere = currentSceneId !== null && page.visibleFromEventId === currentSceneId
    const linkedHere = page.linkedEntityIds.some((id) => entityIds.has(id))
    if (revealedHere || linkedHere) linked.push(page)
    else rest.push(page)
  }
  linked.sort((a, b) => compareText(a.title, b.title, a.id, b.id))
  rest.sort((a, b) => compareText(a.title, b.title, a.id, b.id))
  return [
    ...linked.map((page) => ({ page, linkedToScene: true })),
    ...rest.map((page) => ({ page, linkedToScene: false })),
  ]
}

/**
 * Resolves the active Reference Pane target, keeping a saved target if it still
 * exists and otherwise falling back to the best default for that kind (skipping
 * the scene currently being edited whenever another scene exists).
 */
export function resolveReferenceTarget(
  saved: ReferenceTarget | null | undefined,
  candidates: ReferenceCandidates,
): ReferenceTarget {
  const kind: ReferenceKind = saved?.kind && REFERENCE_KINDS.includes(saved.kind) ? saved.kind : 'scene'
  const savedId = saved?.id ?? null

  if (kind === 'scene') {
    if (savedId && candidates.scenes.some((s) => s.event.id === savedId)) {
      return { kind, id: savedId }
    }
    const nonCurrent = candidates.scenes.find((s) => !s.isCurrent)
    return { kind, id: nonCurrent?.event.id ?? candidates.scenes[0]?.event.id ?? null }
  }

  if (kind === 'character') {
    if (savedId && candidates.characters.some((c) => c.character.id === savedId)) {
      return { kind, id: savedId }
    }
    return { kind, id: candidates.characters[0]?.character.id ?? null }
  }

  if (savedId && candidates.lore.some((l) => l.page.id === savedId)) {
    return { kind, id: savedId }
  }
  return { kind, id: candidates.lore[0]?.page.id ?? null }
}

/**
 * Sanitises persisted `referenceByWorld` entries from localStorage, dropping
 * any malformed records rather than trusting raw persisted JSON.
 */
export function coerceReferenceByWorld(stored: unknown): Record<string, ReferenceTarget> {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
  const out: Record<string, ReferenceTarget> = {}
  for (const [worldId, value] of Object.entries(stored as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const rec = value as { kind?: unknown; id?: unknown }
    if (!REFERENCE_KINDS.includes(rec.kind as ReferenceKind)) continue
    const id = typeof rec.id === 'string' && rec.id.length > 0 ? rec.id : null
    out[worldId] = { kind: rec.kind as ReferenceKind, id }
  }
  return out
}
