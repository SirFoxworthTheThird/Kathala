import { db } from '@/db/database'
import type { PersonSaid } from '@/lib/personState'
import type { Chapter, CharacterSnapshot, RelationshipSnapshot, WorldEvent } from '@/types'
import { giveTo, inventoryOf, takeFrom } from './useCustody'
import { journalGroup } from './useOperations'
import { upsertRelationshipSnapshot } from './useRelationshipSnapshots'
import { sayPerson } from './useSnapshots'
import { createChapter, createEvent, deleteEvent, updateChapter } from './useTimeline'

export interface ChapterAIImportData {
  chapter: Chapter
  events: WorldEvent[]
  characterSnapshots: CharacterSnapshot[]
  relationshipSnapshots?: RelationshipSnapshot[]
}

/**
 * What an AI's character entry says, and only that (Part B2). The prompt asks
 * for changes only, so a field left out is not said: an empty note does not
 * clear the last one, and a place of null — what the prompt used to ask for
 * where the place was unknown — does not put them nowhere.
 */
export function saidBy(snap: Partial<CharacterSnapshot>): PersonSaid {
  const said: PersonSaid = {}
  if (typeof snap.isAlive === 'boolean') said.isAlive = snap.isAlive
  if (snap.revived !== undefined) said.revived = snap.revived
  if (typeof snap.currentLocationMarkerId === 'string' && snap.currentLocationMarkerId) {
    said.currentLocationMarkerId = snap.currentLocationMarkerId
    said.currentMapLayerId = snap.currentMapLayerId ?? null
  }
  if (typeof snap.travelModeId === 'string' && snap.travelModeId) said.travelModeId = snap.travelModeId
  if (typeof snap.statusNotes === 'string' && snap.statusNotes.trim()) said.statusNotes = snap.statusNotes
  if (typeof snap.inventoryNotes === 'string' && snap.inventoryNotes.trim()) said.inventoryNotes = snap.inventoryNotes
  return said
}

/**
 * Apply a reviewed AI chapter response through ordinary journalled single
 * writes inside one atomic, undoable journal group.
 *
 * Unlike a raw bulkPut + `markJournalDiscontinuity`, this preserves the
 * world's prior Undo stack, makes the entire chapter import or update
 * reversible in a single Undo step (and restorable via Redo), and keeps person
 * records sparse and item custody intent-based through `sayPerson` and
 * `giveTo`/`takeFrom`.
 */
export async function applyChapterAIImport(
  data: ChapterAIImportData,
  replacing: boolean,
): Promise<string> {
  const worldId = data.chapter.worldId
  const label = replacing
    ? `Updated Ch. ${data.chapter.number} — “${data.chapter.title}”`
    : `Imported Ch. ${data.chapter.number} — “${data.chapter.title}”`

  await journalGroup(
    () => db.transaction('rw', db.tables, async () => {
      const existingChapter = replacing ? await db.chapters.get(data.chapter.id) : undefined
      if (existingChapter) {
        await updateChapter(data.chapter.id, {
          number: data.chapter.number,
          title: data.chapter.title,
          synopsis: data.chapter.synopsis ?? '',
          notes: data.chapter.notes ?? '',
          wordGoal: data.chapter.wordGoal ?? null,
        })
      } else {
        await createChapter({
          id: data.chapter.id,
          worldId: data.chapter.worldId,
          timelineId: data.chapter.timelineId,
          number: data.chapter.number,
          title: data.chapter.title,
          synopsis: data.chapter.synopsis ?? '',
          notes: data.chapter.notes ?? '',
          wordGoal: data.chapter.wordGoal ?? null,
        })
      }

      if (replacing) {
        const existingEvents = await db.events.where('chapterId').equals(data.chapter.id).toArray()
        for (const oldEv of existingEvents) {
          await deleteEvent(oldEv.id)
        }
      }

      const sortedEvents = [...data.events].sort((a, b) => a.sortOrder - b.sortOrder)
      for (const ev of sortedEvents) {
        const p = ev as Partial<WorldEvent>
        await createEvent({
          id: ev.id,
          worldId: ev.worldId,
          chapterId: ev.chapterId,
          timelineId: ev.timelineId,
          title: ev.title,
          description: p.description ?? '',
          locationMarkerId: p.locationMarkerId ?? null,
          involvedCharacterIds: p.involvedCharacterIds ?? [],
          mentionedCharacterIds: p.mentionedCharacterIds ?? [],
          remoteCharacterIds: p.remoteCharacterIds,
          involvedItemIds: p.involvedItemIds ?? [],
          tags: p.tags ?? [],
          sortOrder: ev.sortOrder,
          travelDays: p.travelDays ?? null,
          inWorldTime: p.inWorldTime ?? null,
          tension: p.tension ?? null,
          structureBeat: p.structureBeat ?? null,
          status: p.status ?? 'draft',
          povCharacterId: p.povCharacterId ?? null,
          isFlashback: p.isFlashback ?? false,
          threadIds: p.threadIds ?? [],
          motifIds: p.motifIds ?? [],
        })
      }

      const relSnaps = data.relationshipSnapshots ?? []

      // Walk scenes in order so sparse snapshots, custody diffs, and relationship
      // deduplication each see the state established by earlier scenes.
      for (const ev of sortedEvents) {
        const evSnaps = data.characterSnapshots.filter((s) => s.eventId === ev.id)
        for (const snap of evSnaps) {
          await sayPerson(worldId, snap.characterId, snap.eventId, saidBy(snap))
        }

        // Custody diff in two passes (gains before losses) so a hand-off from A
        // to B in the same scene records one clean transfer instead of drop+give.
        // An entry with no inventory says nothing about what they carry.
        const carrying = evSnaps.filter((snap) => Array.isArray(snap.inventoryItemIds))
        const beforeByChar = new Map<string, string[]>()
        for (const snap of carrying) {
          beforeByChar.set(snap.characterId, await inventoryOf(worldId, snap.characterId, ev.id))
        }
        for (const snap of carrying) {
          const before = beforeByChar.get(snap.characterId) ?? []
          for (const itemId of snap.inventoryItemIds!) {
            if (!before.includes(itemId)) await giveTo(worldId, itemId, ev.id, snap.characterId)
          }
        }
        for (const snap of carrying) {
          const before = beforeByChar.get(snap.characterId) ?? []
          for (const itemId of before) {
            if (!snap.inventoryItemIds!.includes(itemId)) await takeFrom(worldId, itemId, ev.id, snap.characterId)
          }
        }

        const evRelSnaps = relSnaps.filter((rs) => rs.eventId === ev.id)
        for (const rs of evRelSnaps) {
          await upsertRelationshipSnapshot({
            worldId: rs.worldId,
            relationshipId: rs.relationshipId,
            eventId: rs.eventId,
            isActive: rs.isActive,
            sentiment: rs.sentiment,
            strength: rs.strength,
            label: rs.label ?? '',
            description: rs.description ?? '',
            ...(rs.partner !== undefined ? { partner: rs.partner } : {}),
          })
        }
      }
    }),
    { quiet: true, label },
  )

  return data.chapter.id
}
