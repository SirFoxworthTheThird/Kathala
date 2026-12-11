import type { Character, DialogueStyle, SpeechPin, WorldEvent } from '@/types'
import { allNames } from '@/lib/characterNames'
import { extractDialogueSpans, type DialogueSpan } from '@/lib/dialogue'
import { placeNote } from '@/lib/noteAnchor'
import { plainScene, type PlainScene } from '@/lib/proseChecks/text'

/**
 * Cast-first, language-agnostic speaker attribution.
 *
 * Uses Kathala's scene cast (`involvedCharacterIds ∪ remoteCharacterIds`),
 * character names/aliases, and structural discourse signals (same-paragraph
 * narration, preceding beat, multi-paragraph continuation, two-person
 * turn-taking) without relying on English dialogue verbs or dictionaries.
 *
 * Explicit writer pins (`WorldEvent.speechPins`) anchored via `noteAnchor.ts`
 * always take precedence over automatic inference.
 */

export type AttributionSource =
  | 'pinned'
  | 'named'
  | 'continuation'
  | 'beat'
  | 'alternation'
  | 'unattributed'

export interface SpeechTurn {
  /** Stable key within the scene: `${eventId}:${paragraph}:${start}` */
  key: string
  eventId: string
  paragraph: number
  /** Inclusive start of the first spoken span in `plain.text`. */
  start: number
  /** Exclusive end of the last spoken span in `plain.text`. */
  end: number
  /** Every spoken span belonging to this turn (e.g. split around a mid-sentence tag). */
  spans: Array<{ start: number; end: number }>
  /** Combined spoken text of this turn. */
  spoken: string
  /** Resolved speaker character ID, or null if unattributed / excluded. */
  speakerId: string | null
  /** How the speaker was determined. */
  source: AttributionSource
  /** Present when a manual `SpeechPin` matched this turn. */
  pinId?: string
  /** True when the writer explicitly pinned this span as non-dialogue (`speakerId: null`). */
  excluded?: boolean
  /** True when the turn ended with an unclosed quote continuing into the next paragraph. */
  continuesToNext: boolean
}

export interface SceneSpeech {
  eventId: string
  plain: PlainScene
  /** Every extracted turn, including spans pinned as non-dialogue. */
  allTurns: SpeechTurn[]
  /** Active spoken turns (excluding spans pinned as non-dialogue). */
  turns: SpeechTurn[]
}

/** Multilingual honorifics/titles excluded from standalone single-word name matching. */
const HONORIFICS = new Set([
  'mr', 'mrs', 'ms', 'miss', 'dr', 'st', 'sr', 'sra', 'srta',
  'dom', 'dona', 'don', 'doña', 'mme', 'mlle', 'monsieur', 'madame',
  'herr', 'frau', 'fräulein', 'signor', 'signora', 'sig',
  'sir', 'lady', 'lord', 'king', 'queen', 'prince', 'princess',
  'duke', 'duchess', 'duc', 'count', 'countess', 'comte', 'comtesse',
  'baron', 'baroness', 'marquis', 'marquise', 'viscount', 'earl',
  'captain', 'capt', 'general', 'gen', 'colonel', 'col', 'major', 'lieutenant', 'lt', 'sergeant', 'sgt',
  'professor', 'prof', 'doctor', 'abbé', 'father', 'mother', 'brother', 'sister', 'uncle', 'aunt',
  'master', 'mistress', 'inspector', 'detective', 'judge', 'president', 'governor', 'chief',
])

const CJK_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const SENTENCE_END = /[.!?。！？]/

interface NamePattern {
  characterId: string
  regex: RegExp
  length: number
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function foldPart(s: string): string {
  return s.replace(/\.+$/, '').trim().toLowerCase()
}

/**
 * Compile boundary-safe matchers for the candidate characters.
 *
 * Full names and aliases always match; single-word parts (e.g. `"João"` from
 * `"João Silva"`, `"Dantès"` from `"Edmond Dantès"`) match only when they
 * uniquely identify a single character in `candidates` and are not honorifics.
 */
function compileMatchers(candidates: readonly Character[]): NamePattern[] {
  const fullByChar = new Map<string, string[]>()
  const partOwners = new Map<string, Set<string>>()

  for (const ch of candidates) {
    const names = allNames(ch).filter((n) => n.trim().length > 0)
    fullByChar.set(ch.id, names)
    for (const full of names) {
      const parts = full.split(/\s+/).map((p) => p.replace(/\.+$/, '').trim()).filter(Boolean)
      if (parts.length <= 1) continue
      for (const part of parts) {
        const key = foldPart(part)
        const minLen = CJK_SCRIPT.test(part) ? 2 : 3
        if (key.length < minLen || HONORIFICS.has(key)) continue
        let owners = partOwners.get(key)
        if (!owners) { owners = new Set(); partOwners.set(key, owners) }
        owners.add(ch.id)
      }
    }
  }

  const patterns: NamePattern[] = []
  const seen = new Set<string>()
  const add = (characterId: string, raw: string) => {
    const clean = raw.trim()
    if (!clean) return
    const dedupe = `${characterId}\0${clean.toLowerCase()}`
    if (seen.has(dedupe)) return
    seen.add(dedupe)

    const escaped = escapeRegExp(clean)
    const isCjk = CJK_SCRIPT.test(clean)
    const regex = isCjk
      ? new RegExp(escaped, 'gu')
      : new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu')
    patterns.push({ characterId, regex, length: clean.length })
  }

  for (const [id, names] of fullByChar) {
    for (const n of names) add(id, n)
  }
  // Add unique single-word parts only when unambiguous across `candidates`.
  for (const ch of candidates) {
    for (const full of fullByChar.get(ch.id) ?? []) {
      const parts = full.split(/\s+/).map((p) => p.replace(/\.+$/, '').trim()).filter(Boolean)
      if (parts.length <= 1) continue
      for (const part of parts) {
        const owners = partOwners.get(foldPart(part))
        if (owners && owners.size === 1 && owners.has(ch.id)) {
          add(ch.id, part)
        }
      }
    }
  }

  // Longest matches first so `"Mr. Heathcliff"` claims its span before `"Heathcliff"`.
  return patterns.sort((a, b) => b.length - a.length)
}

interface Mention {
  characterId: string
  start: number
  end: number
}

function findMentions(text: string, patterns: readonly NamePattern[], baseOffset = 0): Mention[] {
  if (!text || patterns.length === 0) return []
  const hits: Mention[] = []
  const claimed: Array<[number, number]> = []

  for (const p of patterns) {
    p.regex.lastIndex = 0
    for (const m of text.matchAll(p.regex)) {
      const start = m.index
      const end = start + m[0].length
      if (claimed.some(([a, b]) => start < b && end > a)) continue
      claimed.push([start, end])
      hits.push({ characterId: p.characterId, start: baseOffset + start, end: baseOffset + end })
    }
  }
  return hits.sort((a, b) => a.start - b.start)
}

function paragraphBounds(plain: PlainScene, index: number): { start: number; end: number } {
  const start = plain.paragraphs[index].start
  const end = index + 1 < plain.paragraphs.length
    ? Math.max(start, plain.paragraphs[index + 1].start - 2)
    : plain.text.length
  return { start, end }
}

/** Non-spoken slices of a paragraph, excluding every dialogue span inside it. */
function narrationSlices(
  plain: PlainScene,
  paragraph: number,
  spans: readonly DialogueSpan[],
): Array<{ start: number; end: number; text: string }> {
  const { start, end } = paragraphBounds(plain, paragraph)
  const sorted = [...spans].sort((a, b) => a.start - b.start)
  const out: Array<{ start: number; end: number; text: string }> = []
  let cursor = start
  for (const s of sorted) {
    if (s.start > cursor) {
      out.push({ start: cursor, end: s.start, text: plain.text.slice(cursor, s.start) })
    }
    cursor = Math.max(cursor, s.end)
  }
  if (cursor < end) {
    out.push({ start: cursor, end, text: plain.text.slice(cursor, end) })
  }
  return out
}

/**
 * Given all mentions in a paragraph's non-spoken narration, return a single
 * unambiguous speaker ID, or `null` if none or ambiguous.
 *
 * When two characters appear in the narration, pick the one in the speech-tag
 * clause directly adjacent to a spoken span (with no sentence break between
 * them) if and only if every other character is in a separate sentence.
 */
function pickFromNarration(
  plainText: string,
  spans: readonly { start: number; end: number }[],
  mentions: readonly Mention[],
): string | null {
  if (mentions.length === 0) return null
  const unique = [...new Set(mentions.map((m) => m.characterId))]
  if (unique.length === 1) return unique[0]

  // Check clause-local adjacency to any spoken span.
  const adjacent = new Set<string>()
  for (const m of mentions) {
    const isAdjacent = spans.some((s) => {
      if (m.start >= s.end) {
        const between = plainText.slice(s.end, m.start)
        return between.length <= 40 && !SENTENCE_END.test(between)
      }
      if (m.end <= s.start) {
        const between = plainText.slice(m.end, s.start)
        return between.length <= 40 && !SENTENCE_END.test(between)
      }
      return false
    })
    if (isAdjacent) adjacent.add(m.characterId)
  }
  return adjacent.size === 1 ? [...adjacent][0] : null
}

interface PlacedPin {
  pin: SpeechPin
  from: number
  to: number
}

function resolvePins(
  eventId: string,
  plainText: string,
  pins: readonly SpeechPin[] | undefined,
): PlacedPin[] {
  if (!pins || pins.length === 0) return []
  const scene = [{ eventId, text: plainText }]
  const out: PlacedPin[] = []
  for (const pin of pins) {
    const at = placeNote({ eventId, quote: pin.quote, prefix: pin.prefix, suffix: pin.suffix }, scene)
    if (at && at.eventId === eventId) {
      out.push({ pin, from: at.from, to: at.to })
    }
  }
  return out
}

export interface AttributeSceneInput {
  event: Pick<WorldEvent, 'id' | 'involvedCharacterIds' | 'remoteCharacterIds' | 'speechPins'>
  prose: string
  characters: readonly Character[]
  dialogueStyle?: DialogueStyle
  /** Optional identity mapper (used in Reading Mode when two records merge after a reveal). */
  identityOf?: (characterId: string) => string
}

/**
 * Extract and attribute every spoken turn in a single scene.
 */
export function attributeSceneSpeech({
  event,
  prose,
  characters,
  dialogueStyle = 'auto',
  identityOf,
}: AttributeSceneInput): SceneSpeech {
  const plain = plainScene(prose)
  const spans = extractDialogueSpans(plain, dialogueStyle)
  if (spans.length === 0) {
    return { eventId: event.id, plain, allTurns: [], turns: [] }
  }

  const charById = new Map(characters.map((c) => [c.id, c]))
  const mapId = (id: string) => (identityOf ? identityOf(id) : id)

  // Eligible cast: on-stage + remote characters recorded on this scene.
  const castIds = [...new Set([...event.involvedCharacterIds, ...(event.remoteCharacterIds ?? [])])]
  const explicitCast = castIds.map((id) => charById.get(id)).filter((c): c is Character => !!c)

  // Fallback when a scene has no cast recorded yet: allow same-paragraph name
  // matching against on-stage world characters (without enabling 2-person alternation).
  const hasExplicitCast = explicitCast.length > 0
  const matchPool = hasExplicitCast
    ? explicitCast
    : characters.filter((c) => !c.offStage)

  const matchers = compileMatchers(matchPool)
  const placedPins = resolvePins(event.id, plain.text, event.speechPins)

  // Group spans by paragraph.
  const spansByParagraph = new Map<number, DialogueSpan[]>()
  for (const sp of spans) {
    let list = spansByParagraph.get(sp.paragraph)
    if (!list) { list = []; spansByParagraph.set(sp.paragraph, list) }
    list.push(sp)
  }

  // Build draft turns (merging split quotes in one paragraph unless distinct
  // speakers appear in separate narration segments around separate quotes).
  interface DraftTurn {
    paragraph: number
    spans: DialogueSpan[]
    narrationMentions: Mention[]
  }
  const drafts: DraftTurn[] = []

  const sortedParagraphs = [...spansByParagraph.keys()].sort((a, b) => a - b)
  for (const p of sortedParagraphs) {
    const pSpans = spansByParagraph.get(p)!
    const slices = narrationSlices(plain, p, pSpans)
    const sliceMentions = slices.map((sl) => ({
      slice: sl,
      mentions: findMentions(sl.text, matchers, sl.start),
    }))
    const allMentions = sliceMentions.flatMap((x) => x.mentions)
    const uniqueMentioned = new Set(allMentions.map((m) => m.characterId))

    if (pSpans.length === 1 || uniqueMentioned.size <= 1) {
      drafts.push({ paragraph: p, spans: pSpans, narrationMentions: allMentions })
    } else {
      // Multiple quotes and 2+ distinct characters in the paragraph's narration:
      // keep spans split only if individual spans have distinct local narration speakers.
      const perSpan = pSpans.map((sp, idx) => {
        const prevEnd = idx > 0 ? pSpans[idx - 1].end : paragraphBounds(plain, p).start
        const nextStart = idx + 1 < pSpans.length ? pSpans[idx + 1].start : paragraphBounds(plain, p).end
        const local = allMentions.filter((m) => m.start >= prevEnd && m.end <= nextStart)
        return { sp, local }
      })
      const distinctLocalSpeakers = new Set(
        perSpan.map((x) => pickFromNarration(plain.text, [x.sp], x.local)).filter((id): id is string => !!id),
      )
      if (distinctLocalSpeakers.size >= 2) {
        for (const { sp, local } of perSpan) {
          drafts.push({ paragraph: p, spans: [sp], narrationMentions: local })
        }
      } else {
        drafts.push({ paragraph: p, spans: pSpans, narrationMentions: allMentions })
      }
    }
  }

  // Helper to check a narration-only paragraph for a single character mention.
  const beatCache = new Map<number, string | null>()
  const narrationBeatSpeaker = (p: number): string | null => {
    if (p < 0 || p >= plain.paragraphs.length) return null
    if (spansByParagraph.has(p) || plain.paragraphs[p].verse) return null
    if (beatCache.has(p)) return beatCache.get(p)!
    const { start, end } = paragraphBounds(plain, p)
    const mentions = findMentions(plain.text.slice(start, end), matchers, start)
    const unique = [...new Set(mentions.map((m) => m.characterId))]
    const result = unique.length === 1 ? unique[0] : null
    beatCache.set(p, result)
    return result
  }

  const allTurns: SpeechTurn[] = []
  let prevActive: SpeechTurn | null = null
  const twoPersonIds = hasExplicitCast && explicitCast.length === 2
    ? [mapId(explicitCast[0].id), mapId(explicitCast[1].id)] as const
    : null

  for (const draft of drafts) {
    const start = draft.spans[0].start
    const end = draft.spans[draft.spans.length - 1].end
    const spoken = draft.spans.map((s) => s.spoken).join(' ').replace(/\s+/g, ' ').trim()
    const continuesToNext = draft.spans[draft.spans.length - 1].continuesToNext
    const key = `${event.id}:${draft.paragraph}:${start}`
    const turnSpans = draft.spans.map((s) => ({ start: s.start, end: s.end }))

    // 1. Explicit manual pin takes precedence.
    const matchedPin = placedPins.find((pp) => pp.from < end && pp.to > start)
    if (matchedPin) {
      if (matchedPin.pin.speakerId === null) {
        allTurns.push({
          key,
          eventId: event.id,
          paragraph: draft.paragraph,
          start,
          end,
          spans: turnSpans,
          spoken,
          speakerId: null,
          source: 'pinned',
          pinId: matchedPin.pin.id,
          excluded: true,
          continuesToNext,
        })
        continue
      }
      const mapped = mapId(matchedPin.pin.speakerId)
      if (charById.has(matchedPin.pin.speakerId) || charById.has(mapped)) {
        const turn: SpeechTurn = {
          key,
          eventId: event.id,
          paragraph: draft.paragraph,
          start,
          end,
          spans: turnSpans,
          spoken,
          speakerId: mapped,
          source: 'pinned',
          pinId: matchedPin.pin.id,
          continuesToNext,
        }
        allTurns.push(turn)
        prevActive = turn
        continue
      }
    }

    let speakerId: string | null = null
    let source: AttributionSource = 'unattributed'

    // 2. Multi-paragraph speech continuation (unclosed quote on previous paragraph).
    if (
      prevActive
      && prevActive.continuesToNext
      && prevActive.speakerId
      && draft.paragraph === prevActive.paragraph + 1
    ) {
      speakerId = prevActive.speakerId
      source = 'continuation'
    }

    // 3. Same-paragraph narration match (vocatives inside spoken spans are already excluded).
    if (!speakerId) {
      const named = pickFromNarration(plain.text, turnSpans, draft.narrationMentions)
      if (named) {
        speakerId = mapId(named)
        source = 'named'
      }
    }

    // 4. Preceding narration-only beat (when this paragraph has no named character of its own).
    if (!speakerId && draft.narrationMentions.length === 0) {
      const beat = narrationBeatSpeaker(draft.paragraph - 1)
      if (beat) {
        speakerId = mapId(beat)
        source = 'beat'
      }
    }

    // 5. Two-person scene turn-taking alternation.
    if (
      !speakerId
      && twoPersonIds
      && prevActive?.speakerId
      && (twoPersonIds[0] === prevActive.speakerId || twoPersonIds[1] === prevActive.speakerId)
    ) {
      const gap = draft.paragraph - prevActive.paragraph
      const canAlternate = gap === 1
        || (gap === 2 && !spansByParagraph.has(draft.paragraph - 1) && narrationBeatSpeaker(draft.paragraph - 1) === null)
      if (canAlternate) {
        speakerId = prevActive.speakerId === twoPersonIds[0] ? twoPersonIds[1] : twoPersonIds[0]
        source = 'alternation'
      }
    }

    const turn: SpeechTurn = {
      key,
      eventId: event.id,
      paragraph: draft.paragraph,
      start,
      end,
      spans: turnSpans,
      spoken,
      speakerId,
      source,
      continuesToNext,
    }
    allTurns.push(turn)
    prevActive = turn
  }

  return {
    eventId: event.id,
    plain,
    allTurns,
    turns: allTurns.filter((t) => !t.excluded),
  }
}

export interface BookSpeechScene {
  event: Pick<WorldEvent, 'id' | 'chapterId' | 'title' | 'sortOrder' | 'involvedCharacterIds' | 'remoteCharacterIds' | 'speechPins'>
  prose: string
}

/**
 * Attribute every written scene in a book, returning a map by `eventId` and a
 * flat ordered list of active turns across the book.
 */
export function attributeBookSpeech(
  scenes: readonly BookSpeechScene[],
  characters: readonly Character[],
  dialogueStyle: DialogueStyle = 'auto',
  identityOf?: (characterId: string) => string,
): { byScene: Map<string, SceneSpeech>; allTurns: SpeechTurn[] } {
  const byScene = new Map<string, SceneSpeech>()
  const allTurns: SpeechTurn[] = []
  for (const s of scenes) {
    if (!s.prose.trim()) continue
    const result = attributeSceneSpeech({
      event: s.event,
      prose: s.prose,
      characters,
      dialogueStyle,
      identityOf,
    })
    byScene.set(s.event.id, result)
    allTurns.push(...result.turns)
  }
  return { byScene, allTurns }
}
