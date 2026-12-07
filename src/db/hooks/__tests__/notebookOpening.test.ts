import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { db } from '@/db/database'
import { createTimeline } from '@/db/hooks/useTimeline'
import { startBlankNotebook } from '@/db/hooks/useNotebookOpening'
import { undoLast } from '@/db/hooks/useOperations'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterAll(async () => {
  await db.delete()
})

describe('startBlankNotebook', () => {
  it('creates Main Timeline, Chapter 1, and Scene 1 by default in one undoable group', async () => {
    const res = await startBlankNotebook('world-1')

    expect(res.timeline.name).toBe('Main Timeline')
    expect(res.timeline.color).toBe('#6366f1')
    expect(res.chapter.number).toBe(1)
    expect(res.chapter.title).toBe('Chapter 1')
    expect(res.chapter.timelineId).toBe(res.timeline.id)
    expect(res.event.title).toBe('Scene 1')
    expect(res.event.chapterId).toBe(res.chapter.id)
    expect(res.event.timelineId).toBe(res.timeline.id)
    expect(res.event.sortOrder).toBe(0)

    const ops = await db.operations.where('worldId').equals('world-1').toArray()
    expect(ops).toHaveLength(3)
    const groupIds = new Set(ops.map((o) => o.groupId))
    expect(groupIds.size).toBe(1)
    expect(ops[0].groupId).toBeTruthy()
    expect(ops[0].groupLabel).toBe('Start writing')

    // A single Undo removes all three starter records cleanly.
    await undoLast('world-1')
    expect(await db.timelines.count()).toBe(0)
    expect(await db.chapters.count()).toBe(0)
    expect(await db.events.count()).toBe(0)
  })

  it('uses trimmed custom timeline and scene names and falls back on blank strings', async () => {
    const custom = await startBlankNotebook('world-custom', {
      timelineName: '  The Long Road  ',
      sceneTitle: '  The Lighthouse  ',
    })
    expect(custom.timeline.name).toBe('The Long Road')
    expect(custom.event.title).toBe('The Lighthouse')

    const whitespace = await startBlankNotebook('world-ws', {
      timelineName: '   ',
      sceneTitle: '\t ',
    })
    expect(whitespace.timeline.name).toBe('Main Timeline')
    expect(whitespace.event.title).toBe('Scene 1')
  })

  it('is idempotent and reuses existing timeline/chapter/scene without duplicating', async () => {
    const first = await startBlankNotebook('world-dup', { sceneTitle: 'Opening' })
    const second = await startBlankNotebook('world-dup', { sceneTitle: 'Different' })

    expect(second.timeline.id).toBe(first.timeline.id)
    expect(second.chapter.id).toBe(first.chapter.id)
    expect(second.event.id).toBe(first.event.id)
    expect(await db.timelines.where('worldId').equals('world-dup').count()).toBe(1)
    expect(await db.chapters.where('worldId').equals('world-dup').count()).toBe(1)
    expect(await db.events.where('worldId').equals('world-dup').count()).toBe(1)
  })

  it('reuses an existing empty timeline and adds Chapter 1 and Scene 1 inside it', async () => {
    const tl = await createTimeline({
      worldId: 'world-partial',
      name: 'Existing Strand',
      description: '',
      color: '#10b981',
    })
    const res = await startBlankNotebook('world-partial')
    expect(res.timeline.id).toBe(tl.id)
    expect(res.timeline.name).toBe('Existing Strand')
    expect(res.chapter.timelineId).toBe(tl.id)
    expect(res.event.chapterId).toBe(res.chapter.id)
    expect(await db.timelines.where('worldId').equals('world-partial').count()).toBe(1)
  })
})
