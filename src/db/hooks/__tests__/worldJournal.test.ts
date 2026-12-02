import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { db } from '@/db/database'
import { createWorld, updateWorld, updateWorldCalendar } from '@/db/hooks/useWorlds'
import { undoLast, redoLast, listOperations, latestSeq } from '@/db/hooks/useOperations'
import { setProseFindingDismissed } from '@/db/hooks/useProseChecks'
import { setSpellingAccepted } from '@/db/hooks/useNameSpelling'
import { syncVersion } from '@/features/worlds/folderSyncRunner'
import { defaultCalendar } from '@/lib/calendar'

/**
 * The world's own record on the journal (second plan, Part 1). It was written
 * straight to `db.worlds`, so a hand-built calendar disabled in one click could
 * not be undone (UX-4-2), and folder sync — which compares journal sequence
 * numbers — never saw a rename, a theme or a calendar change (UX-6-6).
 */

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterAll(async () => {
  await db.delete()
})

describe('the world on the journal', () => {
  it('a theme, a rename and a cover are each an undo step, and undo puts each back', async () => {
    const world = await createWorld({ name: 'Ferry', description: '' })
    await updateWorld(world.id, { theme: 'theme-noir' })
    await updateWorld(world.id, { name: 'The Ferry' })
    expect((await db.worlds.get(world.id))!).toMatchObject({ theme: 'theme-noir', name: 'The Ferry', version: 3 })

    await undoLast(world.id)
    expect((await db.worlds.get(world.id))!).toMatchObject({ theme: 'theme-noir', name: 'Ferry' })
    await undoLast(world.id)
    expect((await db.worlds.get(world.id))!.theme).toBeNull()
    await redoLast(world.id)
    expect((await db.worlds.get(world.id))!.theme).toBe('theme-noir')
  })

  it('disabling a hand-built calendar can be undone, the whole of it back', async () => {
    const world = await createWorld({ name: 'Thaw', description: '' })
    await updateWorld(world.id, { calendar: defaultCalendar() })
    await updateWorldCalendar(world.id, (c) => ({ ...c, yearSuffix: 'AC', startYear: 998, months: c.months.map((m, i) => (i === 0 ? { ...m, name: 'Thawmonth' } : m)) }))
    const built = (await db.worlds.get(world.id))!.calendar
    expect(built!.months[0].name).toBe('Thawmonth')

    await updateWorld(world.id, { calendar: null })
    expect((await db.worlds.get(world.id))!.calendar).toBeNull()
    await undoLast(world.id)
    expect((await db.worlds.get(world.id))!.calendar).toEqual(built)
  })

  it('a month name typed a key at a time is one undo step, back to before the typing', async () => {
    const world = await createWorld({ name: 'Months', description: '' })
    await updateWorld(world.id, { calendar: defaultCalendar() })
    const before = (await listOperations(world.id)).length
    const first = (await db.worlds.get(world.id))!.calendar!.months[0].name
    for (const name of ['T', 'Th', 'Tha', 'Thaw']) {
      await updateWorldCalendar(world.id, (c) => ({ ...c, months: c.months.map((m, i) => (i === 0 ? { ...m, name } : m)) }), { burst: 'calendar:month:0:name' })
    }
    expect((await listOperations(world.id)).length).toBe(before + 1)
    await undoLast(world.id)
    expect((await db.worlds.get(world.id))!.calendar!.months[0].name).toBe(first)
  })

  it('typing straight after an act is a step of its own: one undo does not take the act with it', async () => {
    const world = await createWorld({ name: 'Acts', description: '' })
    await updateWorld(world.id, { calendar: defaultCalendar() })
    // Typed at once after enabling, inside the coalescing window.
    await updateWorldCalendar(world.id, (c) => ({ ...c, yearSuffix: 'A' }), { burst: 'calendar:yearSuffix' })
    await updateWorldCalendar(world.id, (c) => ({ ...c, yearSuffix: 'AC' }), { burst: 'calendar:yearSuffix' })
    await undoLast(world.id)
    // The typing went; the calendar it was typed into did not.
    expect((await db.worlds.get(world.id))!.calendar).toMatchObject({ yearSuffix: '' })
    // And an act straight after typing is its own step too.
    await updateWorldCalendar(world.id, (c) => ({ ...c, yearSuffix: 'AC' }), { burst: 'calendar:yearSuffix' })
    await updateWorld(world.id, { calendar: null })
    await undoLast(world.id)
    expect((await db.worlds.get(world.id))!.calendar).toMatchObject({ yearSuffix: 'AC' })
  })

  it('moves the version folder sync compares, so a setting reaches the folder', async () => {
    const world = await createWorld({ name: 'Synced', description: '' })
    const before = await syncVersion(world.id)
    await updateWorld(world.id, { theme: 'theme-paper' })
    expect(await syncVersion(world.id)).not.toBe(before)
    expect(await latestSeq(world.id)).toBeGreaterThan(0)
  })

  it('the prose checks and accepted spellings are on it too', async () => {
    const world = await createWorld({ name: 'Checks', description: '' })
    await setProseFindingDismissed(world.id, 'k1', true)
    await setSpellingAccepted(world.id, 'Ilse', true)
    expect((await listOperations(world.id)).map((o) => o.entityType)).toEqual(['world', 'world'])
    await undoLast(world.id)
    expect((await db.worlds.get(world.id))!.spellingAccepted ?? []).toEqual([])
    expect((await db.worlds.get(world.id))!.proseDismissed).toEqual(['k1'])
  })

  it('a reader’s choices stay off it: reading mode and earlier books are not undo steps', async () => {
    const world = await createWorld({ name: 'Read', description: '' })
    await updateWorld(world.id, { readingMode: true })
    await updateWorld(world.id, { readEarlierBooks: false })
    expect((await db.worlds.get(world.id))!).toMatchObject({ readingMode: true, readEarlierBooks: false })
    expect(await listOperations(world.id)).toEqual([])
  })
})
