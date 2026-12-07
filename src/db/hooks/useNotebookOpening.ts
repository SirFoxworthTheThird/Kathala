import { db } from '@/db/database'
import { compareByPosition } from '@/lib/fractionalOrder'
import type { Chapter, Timeline, WorldEvent } from '@/types'
import { journalGroup } from './useOperations'
import { createChapter, createEvent, createTimeline } from './useTimeline'

export interface BlankNotebookResult {
  timeline: Timeline
  chapter: Chapter
  event: WorldEvent
}

export interface BlankNotebookOptions {
  timelineName?: string
  sceneTitle?: string
}

/**
 * Open a blank world directly onto a ready-to-write notebook page: creates
 * a timeline, Chapter 1, and an opening scene in a single atomic, undoable
 * transaction — reusing any existing timeline, chapter, or scene if already
 * present so repeated invocations never duplicate starter structure.
 */
export async function startBlankNotebook(
  worldId: string,
  options: BlankNotebookOptions = {},
): Promise<BlankNotebookResult> {
  const timelineName = options.timelineName?.trim() || 'Main Timeline'
  const sceneTitle = options.sceneTitle?.trim() || 'Scene 1'

  return journalGroup(
    () => db.transaction('rw', db.tables, async () => {
      const existingTimelines = await db.timelines.where('worldId').equals(worldId).toArray()
      const timeline = existingTimelines[0] ?? await createTimeline({
        worldId,
        name: timelineName,
        description: '',
        color: '#6366f1',
      })

      const existingChapters = (await db.chapters.where('timelineId').equals(timeline.id).toArray())
        .sort((a, b) => a.number - b.number)
      const chapter = existingChapters[0] ?? await createChapter({
        worldId,
        timelineId: timeline.id,
        number: 1,
        title: 'Chapter 1',
        synopsis: '',
      })

      const existingEvents = (await db.events.where('chapterId').equals(chapter.id).toArray())
        .sort(compareByPosition)
      const event = existingEvents[0] ?? await createEvent({
        worldId,
        timelineId: timeline.id,
        chapterId: chapter.id,
        title: sceneTitle,
        description: '',
        locationMarkerId: null,
        involvedCharacterIds: [],
        involvedItemIds: [],
        tags: [],
        sortOrder: 0,
      })

      return { timeline, chapter, event }
    }),
    { label: 'Start writing' },
  )
}
