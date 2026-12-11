import { useMemo } from 'react'
import { db } from '@/db/database'
import type { DialogueStyle, SpeechPin } from '@/types'
import { generateId } from '@/lib/id'
import { anchorFrom } from '@/lib/noteAnchor'
import { attributeBookSpeech, type BookSpeechScene, type SceneSpeech, type SpeechTurn } from '@/lib/speech'
import { computeBookSpeechPatterns, type BookSpeechPatterns } from '@/lib/speechPatterns'
import { useGate } from './ReadingGateContext'
import { useCharacters } from './useCharacters'
import { useWorldSceneTexts } from './useManuscript'
import { updateEvent, useWorldChapters, useWorldEvents } from './useTimeline'
import { changeWorld, useWorld } from './useWorlds'

/**
 * Pin or override the speaker of a dialogue turn in a scene.
 *
 * Uses W3C text-quote anchoring (`anchorFrom`) against the scene's `PlainScene`
 * text so the pin follows the line through edits elsewhere in the scene.
 * Passing `speakerId: null` marks the quoted stretch as non-dialogue.
 */
export async function pinSpeechTurn(input: {
  eventId: string
  plainText: string
  start: number
  end: number
  speakerId: string | null
  existingPinId?: string
}): Promise<SpeechPin | null> {
  const event = await db.events.get(input.eventId)
  if (!event) return null
  const anchor = anchorFrom(input.eventId, input.plainText, input.start, input.end)
  if (!anchor) return null

  const pin: SpeechPin = {
    id: input.existingPinId ?? generateId(),
    quote: anchor.quote,
    prefix: anchor.prefix,
    suffix: anchor.suffix,
    speakerId: input.speakerId,
  }

  const prev = event.speechPins ?? []
  const next = input.existingPinId
    ? [...prev.filter((p) => p.id !== input.existingPinId), pin]
    : [...prev.filter((p) => !(p.quote === pin.quote && p.prefix === pin.prefix && p.suffix === pin.suffix)), pin]

  await updateEvent(input.eventId, { speechPins: next })
  return pin
}

/** Remove a manual speaker pin so the line returns to automatic attribution. */
export async function unpinSpeechTurn(eventId: string, pinId: string): Promise<void> {
  const event = await db.events.get(eventId)
  if (!event?.speechPins?.length) return
  const next = event.speechPins.filter((p) => p.id !== pinId)
  await updateEvent(eventId, { speechPins: next.length > 0 ? next : undefined })
}

/** Save the book's dialogue punctuation preference (`'auto'` removes the override). */
export async function setWorldDialogueStyle(worldId: string, dialogueStyle: DialogueStyle): Promise<void> {
  await changeWorld(worldId, () => ({
    dialogueStyle: dialogueStyle === 'auto' ? undefined : dialogueStyle,
  }))
}

export interface BookSpeechData {
  byScene: Map<string, SceneSpeech>
  allTurns: SpeechTurn[]
  patterns: BookSpeechPatterns
  dialogueStyle: DialogueStyle
}

/**
 * Reactive book-wide speech attribution and self-relative speech patterns.
 *
 * Automatically respects the reading gate (unread scenes are omitted via
 * `useWorldEvents`, and revealed identities merge via `gate.identityOf`).
 */
export function useBookSpeech(bookId: string | null): BookSpeechData {
  const world = useWorld(bookId)
  const events = useWorldEvents(bookId)
  const chapters = useWorldChapters(bookId)
  const sceneTexts = useWorldSceneTexts(bookId)
  const characters = useCharacters(bookId)
  const gate = useGate()

  const dialogueStyle: DialogueStyle = world?.dialogueStyle ?? 'auto'

  return useMemo(() => {
    if (!bookId || events.length === 0 || sceneTexts.length === 0) {
      return {
        byScene: new Map(),
        allTurns: [],
        patterns: computeBookSpeechPatterns([], characters),
        dialogueStyle,
      }
    }

    const chapterNum = new Map(chapters.map((c) => [c.id, c.number]))
    const proseByEvent = new Map(sceneTexts.map((st) => [st.eventId, st.text]))
    const ordered: BookSpeechScene[] = [...events]
      .sort((a, b) => (chapterNum.get(a.chapterId) ?? 0) - (chapterNum.get(b.chapterId) ?? 0) || a.sortOrder - b.sortOrder)
      .map((event) => ({ event, prose: proseByEvent.get(event.id) ?? '' }))
      .filter((s) => s.prose.trim().length > 0)

    const { byScene, allTurns } = attributeBookSpeech(
      ordered,
      characters,
      dialogueStyle,
      gate.active ? gate.identityOf : undefined,
    )
    const patterns = computeBookSpeechPatterns(allTurns, characters)
    return { byScene, allTurns, patterns, dialogueStyle }
  }, [bookId, events, chapters, sceneTexts, characters, dialogueStyle, gate])
}
