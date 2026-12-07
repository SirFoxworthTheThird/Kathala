import type {
  KnowledgeFact, KnowledgeReveal, WorldEvent, Chapter, Character, CharacterSnapshot,
} from '@/types'

/** A fact the app proposes from a significant state change (currently deaths). */
export interface FactSuggestion {
  title: string
  originEventId: string
  /** Characters present at the origin event (candidate first knowers). */
  presentCharacterIds: string[]
  chapterNumber: number | null
}

/** A proposed reveal: a character who shared a scene with someone who already
 *  knew the fact, but who has no reveal of their own. */
export interface RevealSuggestion {
  characterId: string
  eventId: string
  viaCharacterId: string
  chapterNumber: number | null
}

function orderMap(events: WorldEvent[], chapters: Chapter[]) {
  const chapterNumber = new Map(chapters.map((c) => [c.id, c.number]))
  const ordered = [...events].sort((a, b) => {
    const byChapter = (chapterNumber.get(a.chapterId) ?? 0) - (chapterNumber.get(b.chapterId) ?? 0)
    return byChapter !== 0 ? byChapter : a.sortOrder - b.sortOrder
  })
  return { ordered, order: new Map(ordered.map((e, i) => [e.id, i])), chapterNumber }
}

function presentAt(ev: WorldEvent): string[] {
  const ids = new Set(ev.involvedCharacterIds)
  if (ev.povCharacterId) ids.add(ev.povCharacterId)
  return [...ids]
}

function firstDeathOrders(snapshots: CharacterSnapshot[], order: Map<string, number>): Map<string, number> {
  const deathOrder = new Map<string, number>()
  for (const s of snapshots) {
    if (s.isAlive) continue
    const o = order.get(s.eventId)
    if (o === undefined) continue
    const prev = deathOrder.get(s.characterId)
    if (prev === undefined || o < prev) deathOrder.set(s.characterId, o)
  }
  return deathOrder
}

/**
 * Proposes a "<name> is dead" fact for each character's first death, unless a
 * fact already originates at that event. Origin is set so the anachronism check
 * works out of the box.
 */
export function suggestDeathFacts({
  characters, snapshots, events, chapters, existingFacts,
}: {
  characters: Character[]
  snapshots: CharacterSnapshot[]
  events: WorldEvent[]
  chapters: Chapter[]
  existingFacts: KnowledgeFact[]
}): FactSuggestion[] {
  const { order, chapterNumber } = orderMap(events, chapters)
  const eventById = new Map(events.map((e) => [e.id, e]))
  const takenOrigins = new Set(existingFacts.map((f) => f.originEventId).filter(Boolean) as string[])
  const charName = new Map(characters.map((c) => [c.id, c.name]))
  const deathOrder = firstDeathOrders(snapshots, order)

  const snapsByChar = new Map<string, CharacterSnapshot[]>()
  for (const s of snapshots) {
    const arr = snapsByChar.get(s.characterId)
    if (arr) arr.push(s)
    else snapsByChar.set(s.characterId, [s])
  }

  const out: FactSuggestion[] = []
  for (const [charId, snaps] of snapsByChar) {
    const sorted = [...snaps].sort((a, b) => (order.get(a.eventId) ?? 0) - (order.get(b.eventId) ?? 0))
    const death = sorted.find((s) => !s.isAlive)
    if (!death || takenOrigins.has(death.eventId)) continue
    const ev = eventById.get(death.eventId)
    if (!ev) continue
    const evOrder = order.get(death.eventId) ?? 0
    // Only living witnesses learn of the death: neither the deceased nor anyone
    // already dead at or before this scene can witness it.
    const witnesses = presentAt(ev).filter((id) => {
      if (id === charId) return false
      const d = deathOrder.get(id)
      return d === undefined || d > evOrder
    })
    out.push({
      title: `${charName.get(charId) ?? 'A character'} is dead`,
      originEventId: death.eventId,
      presentCharacterIds: witnesses,
      chapterNumber: chapterNumber.get(ev.chapterId) ?? null,
    })
  }
  return out
}

/**
 * For one fact, proposes reveals for characters who shared a scene with someone
 * who already knew it (at or before that scene) but who have no reveal yet.
 * One suggestion per character — the earliest such co-presence.
 *
 * **The dead are in neither half.** A writer's run on a murder story opened the
 * fact *"Teodor Ilm did not fall — he was struck with his own rain gauge"* and
 * found Teodor Ilm himself at the top of *Might also know*: he has a snapshot
 * marking him dead in chapter 1, and he is in chapter 2's cast because the scene
 * is his autopsy. He was the first row on every fact, and had to be skipped
 * seven times.
 *
 * A list whose first row is obviously wrong is a list a writer stops reading,
 * which costs more than the seven clicks did. `suggestDeathFacts`, twenty lines
 * above, reads `isAlive` to *find* deaths — the data was in the module and this
 * function simply was not given it.
 *
 * Neither side of the co-presence counts: a corpse does not learn a secret, and
 * it does not pass one on either.
 */
export function suggestReveals({
  fact, reveals, events, chapters, snapshots,
}: {
  fact: KnowledgeFact
  reveals: KnowledgeReveal[]
  events: WorldEvent[]
  chapters: Chapter[]
  snapshots: CharacterSnapshot[]
}): RevealSuggestion[] {
  const { ordered, order, chapterNumber } = orderMap(events, chapters)

  /** characterId → the order they are first recorded dead at, if ever. */
  const deathOrder = firstDeathOrders(snapshots, order)
  const deadBy = (characterId: string, at: number) => {
    const d = deathOrder.get(characterId)
    return d !== undefined && d <= at
  }

  const learnedOrder = new Map<string, number>()
  for (const r of reveals) {
    if (r.factId !== fact.id) continue
    const o = order.get(r.eventId)
    if (o === undefined) continue
    const prev = learnedOrder.get(r.characterId)
    if (prev === undefined || o < prev) learnedOrder.set(r.characterId, o)
  }
  if (learnedOrder.size === 0) return [] // nobody knows it yet — nothing to spread

  const suggested = new Set<string>()
  const out: RevealSuggestion[] = []
  for (const ev of ordered) {
    const evOrder = order.get(ev.id)!
    const present = presentAt(ev)
    const knowerHere = present.find((id) => {
      const l = learnedOrder.get(id)
      return l !== undefined && l <= evOrder && !deadBy(id, evOrder)
    })
    if (!knowerHere) continue
    for (const id of present) {
      if (id === knowerHere) continue
      if (learnedOrder.has(id) || suggested.has(id)) continue
      if (deadBy(id, evOrder)) continue
      suggested.add(id)
      out.push({ characterId: id, eventId: ev.id, viaCharacterId: knowerHere, chapterNumber: chapterNumber.get(ev.chapterId) ?? null })
    }
  }
  return out
}
