import { useNavigate } from 'react-router-dom'
import { db } from '@/db/database'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { cursorForChapter } from '@/lib/chapterCursor'
import { useAppStore } from '@/store'
import type { Chapter } from '@/types'

/** Explicit reading navigation may advance the bookmark to a chapter's opening. */
export function useOpenReadingChapter() {
  const gate = useGate()
  const navigate = useNavigate()
  return async (chapter: Chapter) => {
    // Display hooks withhold future scenes. Resolve only the requested opening.
    const events = await db.events.where('chapterId').equals(chapter.id).toArray()
    const start = cursorForChapter(events, null)
    if (start && (gate.cursor === null || !gate.hasReached(start))) {
      useAppStore.getState().setActiveEventId(start)
    }
    navigate(`/worlds/${chapter.worldId}/manuscript/${chapter.id}`)
  }
}
