import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { db } from '@/db/database'
import { applyWorldImport, previewWorldMerge, serializeWorldForSync } from '@/lib/exportImport'
import { updateCharacter } from '@/db/hooks/useCharacters'
import { updateWorld } from '@/db/hooks/useWorlds'
import {
  autoSaveToFolder, bindFolder, bindBeside, markPulled, mergeKept, pushWorldToFolder,
  readFolderSyncState, syncBase, writeSideCopy,
} from '@/features/worlds/folderSyncRunner'
import { clearFolderBinding, loadFolderBinding, type FolderBinding } from '@/lib/folderSync'
import { MERGED_UNSAVED } from '@/lib/folderSyncState'
import { previewSyncFile } from '@/features/worlds/cloudSyncHelpers'
import { folderTransport } from '@/lib/transports/folder'
import type { SyncTransport } from '@/lib/syncTransport'
import { FakeFolder, setFolderClock } from '@/test/fakeFolder'
import { MemoryTransport } from '@/test/memoryTransport'

/**
 * Choosing a folder that already holds something (D-1, UX-6-1), and what Load
 * makes of the folder's copy once this device knows when the two last agreed
 * (UX-6-8), driven through the real runner against a folder in memory.
 */

const W = 'w-bind'
const FILE = 'Thaw.pwk'

let clock = 1_000_000
const tick = (ms = 5_000) => { clock += ms }

/**
 * The place the folder's copy is kept, run over a folder on disk and over a
 * place held in memory (#807): what choosing a folder finds there must not
 * depend on which. The handle is a folder either way, since a binding keeps
 * one and asks it for permission.
 */
interface Place {
  transport: SyncTransport
  /** Another device's write: \`text\` under \`name\`, stamped now. */
  put(name: string, text: string): void
  read(name: string): string
  count(): number
}

const PLACES: Array<{ name: string; make: (folder: FakeFolder) => Place }> = [
  {
    name: 'a folder on disk',
    make: (f) => ({
      transport: folderTransport(f.handle),
      put: (name, text) => { f.files.set(name, { data: text, lastModified: clock }) },
      read: (name) => f.read(name),
      count: () => f.files.size,
    }),
  },
  {
    name: 'a place held in memory',
    make: () => {
      const m = new MemoryTransport(() => clock)
      return {
        transport: m,
        put: (name, text) => { m.files.set(name, { text, meta: m.stamp() }) },
        read: (name) => m.read(name),
        count: () => m.files.size,
      }
    },
  },
]

let folder: FakeFolder
let place: Place
const handle = () => folder.handle
/**
 * The binding as stored, given the folder back: IndexedDB keeps the handle by
 * structured clone, which a real directory handle survives and this stand-in's
 * methods do not.
 */
const stored = async (): Promise<FolderBinding> => {
  const b = await loadFolderBinding(W)
  if (!b) throw new Error('nothing bound')
  return { ...b, handle: handle() }
}
const stateNow = async () => (await readFolderSyncState(W, await stored(), place.transport)).state

async function seed() {
  await db.worlds.put({ id: W, name: 'Thaw', description: 'A river town', coverImageId: null, theme: null, continuityStaleThreshold: 5, createdAt: 1_000, updatedAt: 1_000 } as never)
  await db.characters.bulkPut([
    { id: 'c-ana', worldId: W, name: 'Ana', description: 'a ferrywoman', aliases: [], tags: [], color: null, portraitImageId: null, isAlive: true, birthDate: null, createdAt: 1_000, updatedAt: 1_000 },
    { id: 'c-bo', worldId: W, name: 'Bo', description: 'a miller', aliases: [], tags: [], color: null, portraitImageId: null, isAlive: true, birthDate: null, createdAt: 1_000, updatedAt: 1_000 },
  ] as never)
}

/** Another device's copy: this one's, with `change` made to it there, later. */
async function otherDevicesCopy(change: (file: Record<string, unknown>) => void): Promise<string> {
  const file = JSON.parse(await serializeWorldForSync(W))
  change(file)
  return JSON.stringify(file)
}

const characterIn = (file: Record<string, unknown>, id: string) =>
  (file.characters as Array<Record<string, unknown>>).find((c) => c.id === id)!

beforeEach(async () => {
  clock = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  setFolderClock(() => clock)
  folder = new FakeFolder()
  await Promise.all(db.tables.map((t) => t.clear()))
  // Bindings are kept in a store of their own, which clearing the world's tables leaves.
  await clearFolderBinding(W)
  await seed()
})

afterEach(() => { vi.restoreAllMocks() })

describe.each(PLACES)('choosing a folder reads it first (D-1, UX-6-1), over $name', ({ make }) => {
  beforeEach(() => { place = make(folder) })

  it('an empty folder is bound as new, and the first save writes it', async () => {
    const found = await bindFolder(W, handle(), FILE, place.transport)
    expect(found.found).toBe('empty')
    expect(await stateNow()).toBe('never-synced')
  })

  it('a folder holding this world as it is here is up to date, and auto-save writes nothing', async () => {
    place.put(FILE, await serializeWorldForSync(W))
    tick()
    expect((await bindFolder(W, handle(), FILE, place.transport)).found).toBe('same')
    expect(await stateNow()).toBe('in-sync')
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place.transport })).toBe('in-sync')
  })

  it('a folder holding another device’s newer copy is never written over by auto-save', async () => {
    const theirs = await otherDevicesCopy((f) => {
      ;(f.world as Record<string, unknown>).description = 'OTHER DEVICE WORK'
      characterIn(f, 'c-ana').description = 'a ferrywoman, and a smuggler'
    })
    place.put(FILE, theirs)
    tick()

    expect((await bindFolder(W, handle(), FILE, place.transport)).found).toBe('differs')
    // It was "Not saved yet", with a plain Save, and auto-save wrote over the file.
    expect(await stateNow()).toBe('remote-ahead')
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place.transport })).toBe('remote-ahead')

    // An edit here too: this device's work goes beside the file, never over it.
    tick()
    await updateCharacter('c-bo', { description: 'a miller, and a liar' })
    expect(await stateNow()).toBe('conflict')
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place.transport })).toBe('conflict-copy')
    expect(place.read(FILE)).toBe(theirs)
    expect(place.count()).toBe(2)
  })

  it('a folder holding another world’s file of this name binds nothing, and offers a name beside it', async () => {
    const other = JSON.stringify({ type: 'full', world: { id: 'w-other', name: 'Thaw (the other one)' } })
    place.put(FILE, other)
    place.put('Thaw (2).pwk', other)

    const found = await bindFolder(W, handle(), FILE, place.transport)
    expect(found).toEqual({ found: 'other', otherName: 'Thaw (the other one)', beside: 'Thaw (3).pwk' })
    expect(await loadFolderBinding(W)).toBeNull()

    await bindBeside(W, handle(), 'Thaw (3).pwk')
    expect(await stateNow()).toBe('never-synced')
    await pushWorldToFolder(W, await stored(), place.transport)
    expect(place.read(FILE)).toBe(other)
    expect(JSON.parse(place.read('Thaw (3).pwk')).world.id).toBe(W)
  })

  it('a file Kathala cannot read is not written over either', async () => {
    place.put(FILE, 'my shopping list')
    expect(await bindFolder(W, handle(), FILE, place.transport)).toEqual({ found: 'other', otherName: null, beside: 'Thaw (2).pwk' })
  })
})

describe.each(PLACES)('Load knows which copy changed what, once the two have agreed (UX-6-8), over $name', ({ make }) => {
  beforeEach(() => { place = make(folder) })

  async function savedThenChangedThere(change: (file: Record<string, unknown>) => void) {
    await bindFolder(W, handle(), FILE, place.transport)
    tick()
    await pushWorldToFolder(W, await stored(), place.transport)
    tick()
    clock += 1
    const theirs = await otherDevicesCopy((f) => {
      change(f)
    })
    place.put(FILE, theirs)
    tick()
    return theirs
  }

  it('saved, then a character changed on the other device only: one-sided, no conflict, taken even with "keep mine"', async () => {
    const theirs = await savedThenChangedThere((f) => {
      const ana = characterIn(f, 'c-ana')
      ana.description = 'a ferrywoman, and a smuggler'
      ana.updatedAt = clock
    })
    const binding = await stored()
    expect((await syncBase(binding)).at).toBeDefined()

    const { preview, parsed } = await previewWorldMerge(theirs, await syncBase(binding))
    expect(preview.known).toBe(true)
    expect(preview.conflicts).toEqual([])
    expect(preview.characters).toEqual({ added: 0, updated: 1 })

    await applyWorldImport(parsed, 'merge', 'local', false, await syncBase(binding))
    expect((await db.characters.get('c-ana'))!.description).toBe('a ferrywoman, and a smuggler')
  })

  it('saved, then nothing changed anywhere: no differences at all, not "changed in both" (Dracula showed six)', async () => {
    await bindFolder(W, handle(), FILE, place.transport)
    tick()
    await db.characters.update('c-ana', { aliases: [], nameChanges: [{ name: 'Annie', fromEventId: 'e-1' }] } as never)
    await pushWorldToFolder(W, await stored(), place.transport)
    const { preview } = await previewWorldMerge(place.read(FILE))
    expect(preview.conflicts).toEqual([])
    expect(preview.characters).toEqual({ added: 0, updated: 0 })
  })

  it('a record both copies changed since is still offered as a conflict', async () => {
    const theirs = await savedThenChangedThere((f) => {
      const ana = characterIn(f, 'c-ana')
      ana.description = 'theirs'
      ana.updatedAt = clock
    })
    tick()
    await updateCharacter('c-ana', { description: 'mine' })
    const { preview } = await previewWorldMerge(theirs, await syncBase(await stored()))
    expect(preview.conflicts.map((c) => [c.entity, c.label, c.fields.map((f) => f.field)])).toEqual([['Character', 'Ana', ['description']]])
  })

  it('the world’s own record is merged as any record is: two fields changed apart both kept, one changed on both shown (#808)', async () => {
    const theirs = await savedThenChangedThere((f) => {
      const world = f.world as Record<string, unknown>
      world.description = 'OTHER DEVICE WORK'
      world.updatedAt = clock
    })
    tick()
    await updateWorld(W, { name: 'Thaw, renamed here' })
    const base = await syncBase(await stored())
    const apart = await previewWorldMerge(theirs, base)
    // The name was changed here and the description there: nothing to choose between.
    expect(apart.preview.conflicts).toEqual([])
    await applyWorldImport(apart.parsed, 'merge', 'local', false, base)
    const world = (await db.worlds.get(W))!
    expect(world.name).toBe('Thaw, renamed here')
    expect(world.description).toBe('OTHER DEVICE WORK')

    // The same field changed on both is shown, with each side's value.
    tick()
    await updateWorld(W, { description: 'MY WORK' })
    const both = JSON.parse(theirs)
    both.world.description = 'THEIR NEWER WORK'
    const { preview } = await previewWorldMerge(JSON.stringify(both), base)
    expect(preview.conflicts.map((c) => [c.entity, c.fields.map((x) => [x.field, x.local, x.incoming])])).toEqual([
      ['World', [['description', 'MY WORK', 'THEIR NEWER WORK']]],
    ])
  })

  it('without a time they last agreed, it says it cannot tell', async () => {
    const theirs = await otherDevicesCopy((f) => { characterIn(f, 'c-ana').description = 'theirs' })
    const { preview } = await previewWorldMerge(theirs)
    expect(preview.known).toBe(false)
    expect(preview.conflicts).toHaveLength(1)
  })
})

describe.each(PLACES)('after a load, over $name', ({ make }) => {
  beforeEach(() => { place = make(folder) })

  it('a merge that kept work of this device’s is not "up to date": auto-save writes it to the folder', async () => {
    await bindFolder(W, handle(), FILE, place.transport)
    tick()
    await pushWorldToFolder(W, await stored(), place.transport)
    tick()
    await updateCharacter('c-bo', { description: 'mine, unsaved' })
    // The other device's copy: Bo as both last had him, and Ana changed there.
    const theirs = await otherDevicesCopy((f) => {
      Object.assign(characterIn(f, 'c-bo'), { description: 'a miller', updatedAt: 1_000 })
      Object.assign(characterIn(f, 'c-ana'), { description: 'theirs', updatedAt: clock + 1 })
    })
    place.put(FILE, theirs)
    tick()

    const base = await syncBase(await stored())
    await applyWorldImport(JSON.parse(theirs), 'merge', 'newer', false, base)
    const kept = await mergeKept(W, theirs)
    expect(kept).toBe(true)
    const pulled = await markPulled(W, await stored(), { kept }, place.transport)
    expect(pulled.lastSyncedSeq).toBe(MERGED_UNSAVED)
    expect(pulled.baseAt).toBeUndefined()
    expect(await stateNow()).toBe('local-ahead')

    tick()
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place.transport })).toBe('saved')
    const written = JSON.parse(place.read(FILE))
    expect(characterIn(written, 'c-bo').description).toBe('mine, unsaved')
    expect(characterIn(written, 'c-ana').description).toBe('theirs')
    expect(await stateNow()).toBe('in-sync')
  })

  it('a merge that kept nothing of this device’s is up to date, and knows when the two agreed', async () => {
    await bindFolder(W, handle(), FILE, place.transport)
    tick()
    await pushWorldToFolder(W, await stored(), place.transport)
    tick()
    const theirs = await otherDevicesCopy((f) => { characterIn(f, 'c-ana').description = 'theirs'; characterIn(f, 'c-ana').updatedAt = clock })
    place.put(FILE, theirs)
    tick()
    await applyWorldImport(JSON.parse(theirs), 'merge', 'newer', false, await syncBase(await stored()))
    expect(await mergeKept(W, theirs)).toBe(false)
    const pulled = await markPulled(W, await stored(), { kept: false }, place.transport)
    expect(pulled.baseAt).toBe(clock)
    expect(await stateNow()).toBe('in-sync')
  })

  it('a merge is compared with the file as it read it, defaults filled in, not with the raw text', async () => {
    // A world as the app makes one has no word target; an import fills one in as null.
    await db.worlds.update(W, { wordTarget: undefined, targetDate: undefined } as never)
    await bindFolder(W, handle(), FILE, place.transport)
    tick()
    await pushWorldToFolder(W, await stored(), place.transport)
    tick()
    const theirs = await otherDevicesCopy((f) => { Object.assign(characterIn(f, 'c-ana'), { description: 'theirs', updatedAt: clock }) })
    expect(JSON.parse(theirs).world).not.toHaveProperty('wordTarget')
    tick()

    const load = await previewSyncFile(W, theirs, await syncBase(await stored()))
    await load.apply('merge')
    expect(await mergeKept(W, load.read())).toBe(false)
    // Read raw, the same merge looked as if it had kept work of this device's.
    expect(await mergeKept(W, theirs)).toBe(true)
  })

  it('the copy kept before a replace is this device’s world, beside the folder’s file, which it leaves alone', async () => {
    await bindFolder(W, handle(), FILE, place.transport)
    place.put(FILE, 'the folder’s')
    await updateCharacter('c-bo', { description: 'only here' })
    await writeSideCopy(W, await stored(), 'Thaw (this device before loading 2026-11-30 1412).pwk', place.transport)
    expect(place.read(FILE)).toBe('the folder’s')
    const copy = JSON.parse(place.read('Thaw (this device before loading 2026-11-30 1412).pwk'))
    expect(characterIn(copy, 'c-bo').description).toBe('only here')
  })
})
