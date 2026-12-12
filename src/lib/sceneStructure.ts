/**
 * Splitting one scene in two, and joining two into one — the rules, apart from
 * the writes. The writes are `splitScene` and `joinWithNext` in
 * `src/db/hooks/useSceneStructure.ts`.
 */
import type { Chapter, EventStatus, SpeechPin, WorldEvent } from '@/types'
import { EVENT_STATUSES } from '@/lib/eventStatus'
import { placeNote } from '@/lib/noteAnchor'
import { plainScene } from '@/lib/proseChecks/text'

/**
 * The prose either side of the caret. The first half loses its trailing
 * whitespace and the second its leading, so neither scene starts or ends on the
 * blank line that separated them.
 */
export function splitProse(text: string, at: number): { head: string; tail: string } {
  const cut = Math.max(0, Math.min(text.length, at))
  return { head: text.slice(0, cut).replace(/\s+$/, ''), tail: text.slice(cut).replace(/^\s+/, '') }
}

/** Two scenes' prose as one: a paragraph break between them, and nothing for an empty half. */
export function joinProse(first: string | null, second: string | null): string {
  return [first, second].map((t) => (t ?? '').trim()).filter(Boolean).join('\n\n')
}

/**
 * Partition a scene's `speechPins` between the two halves of a split by placing
 * each pin's text-quote anchor against `head` and `tail` (using `plainScene`
 * coordinates, matching how pins are created). Pins whose words moved to `tail`
 * follow `tail`; all others stay on `head`.
 */
export function splitSpeechPins(
  eventId: string,
  pins: readonly SpeechPin[] | undefined,
  head: string,
  tail: string,
): { headPins: SpeechPin[]; tailPins: SpeechPin[] } {
  if (!pins || pins.length === 0) return { headPins: [], tailPins: [] }
  if (!tail.trim()) return { headPins: [...pins], tailPins: [] }

  const TAIL_ID = '\u0000tail'
  const scenes = [
    { eventId, text: plainScene(head).text },
    { eventId: TAIL_ID, text: plainScene(tail).text },
  ]
  const headPins: SpeechPin[] = []
  const tailPins: SpeechPin[] = []
  for (const pin of pins) {
    const placed = placeNote({ eventId, quote: pin.quote, prefix: pin.prefix, suffix: pin.suffix }, scenes)
    if (placed?.eventId === TAIL_ID) tailPins.push(pin)
    else headPins.push(pin)
  }
  return { headPins, tailPins }
}

/** What the second half of a split starts with: the room it is in, and who is in it. */
export function splitCarries(scene: WorldEvent): Partial<WorldEvent> {
  return {
    locationMarkerId: scene.locationMarkerId,
    involvedCharacterIds: [...scene.involvedCharacterIds],
    involvedItemIds: [...scene.involvedItemIds],
    povCharacterId: scene.povCharacterId ?? null,
    status: scene.status,
    isFlashback: scene.isFlashback ?? false,
    threadIds: [...(scene.threadIds ?? [])],
    motifIds: [...(scene.motifIds ?? [])],
    tags: [...scene.tags],
  }
}

const union = (a: readonly string[] | undefined, b: readonly string[] | undefined) =>
  [...new Set([...(a ?? []), ...(b ?? [])])]

function mergeSpeechPins(first: readonly SpeechPin[] | undefined, second: readonly SpeechPin[] | undefined): SpeechPin[] | undefined {
  if (!first?.length && !second?.length) return undefined
  const seen = new Set<string>()
  const out: SpeechPin[] = []
  for (const pin of [...(first ?? []), ...(second ?? [])]) {
    if (seen.has(pin.id)) continue
    seen.add(pin.id)
    out.push(pin)
  }
  return out
}

/**
 * The fields of the scene that remains when `second` is joined onto `first`.
 *
 * - **Who and what is in it** is everyone in either; somebody present in one
 *   half is present, not merely mentioned.
 * - **Where, whose eyes, which beat, what day** are the first's, falling back to
 *   the second's where the first has none — the scene starts where it starts.
 * - **Status** is the less advanced of the two: a scene is only as finished as
 *   the least finished part of it.
 * - **Tension** is the higher: a scene is as tense as its tenser half.
 * - **Days covered** add up, since both halves took their time.
 * - **Speech pins** from both halves stay attached to their words.
 */
export function mergeSceneFields(first: WorldEvent, second: WorldEvent): Partial<WorldEvent> {
  const involved = union(first.involvedCharacterIds, second.involvedCharacterIds)
  const rank = (s: EventStatus | undefined) => EVENT_STATUSES.indexOf(s ?? 'draft')
  const status = rank(second.status) < rank(first.status) ? second.status : first.status
  const tensions = [first.tension, second.tension].filter((t): t is number => t !== null && t !== undefined)
  const days = [first.travelDays, second.travelDays].filter((d): d is number => d !== null && d !== undefined)
  const speechPins = mergeSpeechPins(first.speechPins, second.speechPins)
  return {
    involvedCharacterIds: involved,
    mentionedCharacterIds: union(first.mentionedCharacterIds, second.mentionedCharacterIds)
      .filter((id) => !involved.includes(id)),
    involvedItemIds: union(first.involvedItemIds, second.involvedItemIds),
    threadIds: union(first.threadIds, second.threadIds),
    motifIds: union(first.motifIds, second.motifIds),
    tags: union(first.tags, second.tags),
    locationMarkerId: first.locationMarkerId ?? second.locationMarkerId,
    povCharacterId: first.povCharacterId ?? second.povCharacterId ?? null,
    structureBeat: first.structureBeat ?? second.structureBeat ?? null,
    inWorldTime: first.inWorldTime ?? second.inWorldTime ?? null,
    status,
    tension: tensions.length > 0 ? Math.max(...tensions) : null,
    travelDays: days.length > 0 ? days.reduce((a, b) => a + b, 0) : null,
    description: [first.description, second.description].map((d) => d.trim()).filter(Boolean).join(' '),
    ...(speechPins ? { speechPins } : {}),
  }
}

/**
 * The fields of the chapter that remains when `second` is joined onto `first`:
 * the first's title, both synopses and both sets of notes (the first's, then
 * the second's), and the two word goals added together — the joined chapter
 * has both chapters' words to write. A goal only one of them had is kept.
 */
export function mergeChapterFields(first: Chapter, second: Chapter): Pick<Chapter, 'synopsis' | 'notes' | 'wordGoal'> {
  const both = (a: string, b: string) => [a, b].map((t) => t.trim()).filter(Boolean).join('\n\n')
  const goals = [first.wordGoal, second.wordGoal].filter((g): g is number => g !== null && g !== undefined)
  return {
    synopsis: both(first.synopsis, second.synopsis),
    notes: both(first.notes ?? '', second.notes ?? ''),
    wordGoal: goals.length > 0 ? goals.reduce((a, b) => a + b, 0) : null,
  }
}
