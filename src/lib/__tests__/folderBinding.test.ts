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

/**
 * Choosing a folder that already holds something (D-1, UX-6-1), and what Load
 * makes of the folder's copy once this device knows when the two last agreed
 * (UX-6-8), driven through the real runner against a folder in memory.
 */

const W = 'w-bind'
const FILE = 'Thaw.pwk'

interface StoredFile { text: string; lastModified: number }
let clock = 1_000_000
const tick = (ms = 5_000) => { clock += ms }

// A prototype method and a captured Map, as in folderSyncRoundTrip.test.ts:
// the binding is stored in IndexedDB, so the handle has to structured-clone.
class FakeFolder {
  name = 'Dropbox'
  files = new Map<string, StoredFile>()
  async getFileHandle(name: string, opts?: { create?: boolean }) {
    const files = this.files
    if (!files.has(name) && !opts?.create) throw new DOMException(`no such file: ${name}`, 'NotFoundError')
    return {
      getFile: async () => {
        const f = files.get(name)
        if (!f) throw new DOMException('gone', 'NotFoundError')
        return { lastModified: f.lastModified, text: async () => f.text }
      },
      createWritable: async () => {
        let buffer = ''
        return {
          write: async (chunk: string) => { buffer += chunk },
          close: async () => { files.set(name, { text: buffer, lastModified: clock }) },
        }
      },
    }
  }
  async queryPermission() { return 'granted' }
}

let folder: FakeFolder
const handle = () => folder as unknown as FileSystemDirectoryHandle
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
const stateNow = async () => (await readFolderSyncState(W, await stored())).state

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
  folder = new FakeFolder()
  await Promise.all(db.tables.map((t) => t.clear()))
  // Bindings are kept in a store of their own, which clearing the world's tables leaves.
  await clearFolderBinding(W)
  await seed()
})

afterEach(() => { vi.restoreAllMocks() })

describe('choosing a folder reads it first (D-1, UX-6-1)', () => {
  it('an empty folder is bound as new, and the first save writes it', async () => {
    const found = await bindFolder(W, handle(), FILE)
    expect(found.found).toBe('empty')
    expect(await stateNow()).toBe('never-synced')
  })

  it('a folder holding this world as it is here is up to date, and auto-save writes nothing', async () => {
    folder.files.set(FILE, { text: await serializeWorldForSync(W), lastModified: clock })
    tick()
    expect((await bindFolder(W, handle(), FILE)).found).toBe('same')
    expect(await stateNow()).toBe('in-sync')
    expect(await autoSaveToFolder(W, stored)).toBe('in-sync')
  })

  it('a folder holding another device’s newer copy is never written over by auto-save', async () => {
    const theirs = await otherDevicesCopy((f) => {
      ;(f.world as Record<string, unknown>).description = 'OTHER DEVICE WORK'
      characterIn(f, 'c-ana').description = 'a ferrywoman, and a smuggler'
    })
    folder.files.set(FILE, { text: theirs, lastModified: clock })
    tick()

    expect((await bindFolder(W, handle(), FILE)).found).toBe('differs')
    // It was "Not saved yet", with a plain Save, and auto-save wrote over the file.
    expect(await stateNow()).toBe('remote-ahead')
    expect(await autoSaveToFolder(W, stored)).toBe('remote-ahead')

    // An edit here too: this device's work goes beside the file, never over it.
    tick()
    await updateCharacter('c-bo', { description: 'a miller, and a liar' })
    expect(await stateNow()).toBe('conflict')
    expect(await autoSaveToFolder(W, stored)).toBe('conflict-copy')
    expect(folder.files.get(FILE)!.text).toBe(theirs)
    expect(folder.files.size).toBe(2)
  })

  it('a folder holding another world’s file of this name binds nothing, and offers a name beside it', async () => {
    const other = JSON.stringify({ type: 'full', world: { id: 'w-other', name: 'Thaw (the other one)' } })
    folder.files.set(FILE, { text: other, lastModified: clock })
    folder.files.set('Thaw (2).pwk', { text: other, lastModified: clock })

    const found = await bindFolder(W, handle(), FILE)
    expect(found).toEqual({ found: 'other', otherName: 'Thaw (the other one)', beside: 'Thaw (3).pwk' })
    expect(await loadFolderBinding(W)).toBeNull()

    await bindBeside(W, handle(), 'Thaw (3).pwk')
    expect(await stateNow()).toBe('never-synced')
    await pushWorldToFolder(W, await stored())
    expect(folder.files.get(FILE)!.text).toBe(other)
    expect(JSON.parse(folder.files.get('Thaw (3).pwk')!.text).world.id).toBe(W)
  })

  it('a file Kathala cannot read is not written over either', async () => {
    folder.files.set(FILE, { text: 'my shopping list', lastModified: clock })
    expect(await bindFolder(W, handle(), FILE)).toEqual({ found: 'other', otherName: null, beside: 'Thaw (2).pwk' })
  })
})

describe('Load knows which copy changed what, once the two have agreed (UX-6-8)', () => {
  async function savedThenChangedThere(change: (file: Record<string, unknown>) => void) {
    await bindFolder(W, handle(), FILE)
    tick()
    await pushWorldToFolder(W, await stored())
    tick()
    clock += 1
    const theirs = await otherDevicesCopy((f) => {
      change(f)
    })
    folder.files.set(FILE, { text: theirs, lastModified: clock })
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
    expect(syncBase(binding)).toBeDefined()

    const { preview, parsed } = await previewWorldMerge(theirs, syncBase(binding))
    expect(preview.known).toBe(true)
    expect(preview.conflicts).toEqual([])
    expect(preview.characters).toEqual({ added: 0, updated: 1 })

    await applyWorldImport(parsed, 'merge', 'local', false, syncBase(binding))
    expect((await db.characters.get('c-ana'))!.description).toBe('a ferrywoman, and a smuggler')
  })

  it('saved, then nothing changed anywhere: no differences at all, not "changed in both" (Dracula showed six)', async () => {
    await bindFolder(W, handle(), FILE)
    tick()
    await db.characters.update('c-ana', { aliases: [], nameChanges: [{ name: 'Annie', fromEventId: 'e-1' }] } as never)
    await pushWorldToFolder(W, await stored())
    const { preview } = await previewWorldMerge(folder.files.get(FILE)!.text)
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
    const { preview } = await previewWorldMerge(theirs, syncBase(await stored()))
    expect(preview.conflicts.map((c) => [c.entity, c.label, c.fields.map((f) => f.field)])).toEqual([['Character', 'Ana', ['description']]])
  })

  it('the world’s own record is merged as any record is, and shown when both changed it', async () => {
    const theirs = await savedThenChangedThere((f) => {
      const world = f.world as Record<string, unknown>
      world.description = 'OTHER DEVICE WORK'
      world.updatedAt = clock
    })
    tick()
    await updateWorld(W, { name: 'Thaw, renamed here' })
    const base = syncBase(await stored())
    const { preview, parsed } = await previewWorldMerge(theirs, base)
    expect(preview.conflicts.map((c) => c.entity)).toEqual(['World'])
    // It took the incoming world whole, so the name given here was lost.
    await applyWorldImport(parsed, 'merge', 'local', false, base)
    expect((await db.worlds.get(W))!.name).toBe('Thaw, renamed here')
  })

  it('without a time they last agreed, it says it cannot tell', async () => {
    const theirs = await otherDevicesCopy((f) => { characterIn(f, 'c-ana').description = 'theirs' })
    const { preview } = await previewWorldMerge(theirs)
    expect(preview.known).toBe(false)
    expect(preview.conflicts).toHaveLength(1)
  })
})

describe('after a load', () => {
  it('a merge that kept work of this device’s is not "up to date": auto-save writes it to the folder', async () => {
    await bindFolder(W, handle(), FILE)
    tick()
    await pushWorldToFolder(W, await stored())
    tick()
    await updateCharacter('c-bo', { description: 'mine, unsaved' })
    // The other device's copy: Bo as both last had him, and Ana changed there.
    const theirs = await otherDevicesCopy((f) => {
      Object.assign(characterIn(f, 'c-bo'), { description: 'a miller', updatedAt: 1_000 })
      Object.assign(characterIn(f, 'c-ana'), { description: 'theirs', updatedAt: clock + 1 })
    })
    folder.files.set(FILE, { text: theirs, lastModified: clock })
    tick()

    const base = syncBase(await stored())
    await applyWorldImport(JSON.parse(theirs), 'merge', 'newer', false, base)
    const kept = await mergeKept(W, theirs)
    expect(kept).toBe(true)
    const pulled = await markPulled(W, await stored(), { kept })
    expect(pulled.lastSyncedSeq).toBe(MERGED_UNSAVED)
    expect(pulled.baseAt).toBeUndefined()
    expect(await stateNow()).toBe('local-ahead')

    tick()
    expect(await autoSaveToFolder(W, stored)).toBe('saved')
    const written = JSON.parse(folder.files.get(FILE)!.text)
    expect(characterIn(written, 'c-bo').description).toBe('mine, unsaved')
    expect(characterIn(written, 'c-ana').description).toBe('theirs')
    expect(await stateNow()).toBe('in-sync')
  })

  it('a merge that kept nothing of this device’s is up to date, and knows when the two agreed', async () => {
    await bindFolder(W, handle(), FILE)
    tick()
    await pushWorldToFolder(W, await stored())
    tick()
    const theirs = await otherDevicesCopy((f) => { characterIn(f, 'c-ana').description = 'theirs'; characterIn(f, 'c-ana').updatedAt = clock })
    folder.files.set(FILE, { text: theirs, lastModified: clock })
    tick()
    await applyWorldImport(JSON.parse(theirs), 'merge', 'newer', false, syncBase(await stored()))
    expect(await mergeKept(W, theirs)).toBe(false)
    const pulled = await markPulled(W, await stored(), { kept: false })
    expect(pulled.baseAt).toBe(clock)
    expect(await stateNow()).toBe('in-sync')
  })

  it('a merge is compared with the file as it read it, defaults filled in, not with the raw text', async () => {
    // A world as the app makes one has no word target; an import fills one in as null.
    await db.worlds.update(W, { wordTarget: undefined, targetDate: undefined } as never)
    await bindFolder(W, handle(), FILE)
    tick()
    await pushWorldToFolder(W, await stored())
    tick()
    const theirs = await otherDevicesCopy((f) => { Object.assign(characterIn(f, 'c-ana'), { description: 'theirs', updatedAt: clock }) })
    expect(JSON.parse(theirs).world).not.toHaveProperty('wordTarget')
    tick()

    const load = await previewSyncFile(W, theirs, syncBase(await stored()))
    await load.apply('merge')
    expect(await mergeKept(W, load.read())).toBe(false)
    // Read raw, the same merge looked as if it had kept work of this device's.
    expect(await mergeKept(W, theirs)).toBe(true)
  })

  it('the copy kept before a replace is this device’s world, beside the folder’s file, which it leaves alone', async () => {
    await bindFolder(W, handle(), FILE)
    folder.files.set(FILE, { text: 'the folder’s', lastModified: clock })
    await updateCharacter('c-bo', { description: 'only here' })
    await writeSideCopy(W, await stored(), 'Thaw (this device before loading 2026-11-30 1412).pwk')
    expect(folder.files.get(FILE)!.text).toBe('the folder’s')
    const copy = JSON.parse(folder.files.get('Thaw (this device before loading 2026-11-30 1412).pwk')!.text)
    expect(characterIn(copy, 'c-bo').description).toBe('only here')
  })
})
