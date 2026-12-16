import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { db } from '@/db/database'
import { updateCharacter } from '@/db/hooks/useCharacters'
import { autoSaveToFolder, bindFolder } from '@/features/worlds/folderSyncRunner'
import { clearFolderBinding, loadFolderBinding, type FolderBinding } from '@/lib/folderSync'
import { FakeFolder } from '@/test/fakeFolder'
import { MemoryTransport } from '@/test/memoryTransport'

/**
 * Auto-save checks the folder, then makes the world's pictures and file and
 * writes them, which takes time. Another device writing the file in that gap
 * used to be written over. Auto-save now gives what it found (#807): the
 * file's rev as the place gave it (`expectedRev`), or that there was no file
 * (`expectAbsent`). A write the place refuses becomes a conflict copy.
 *
 * `MemoryTransport`'s revs are opaque (`etag-N`), not timestamps, as a server's
 * are: a timestamp passed where the rev belongs is refused there.
 */

const W = 'w-race'
const FILE = 'Race.pwk'
let clock = 1_000_000
const tick = (ms = 5_000) => { clock += ms }

let folder: FakeFolder
let place: MemoryTransport
const stored = async (): Promise<FolderBinding> => ({ ...(await loadFolderBinding(W))!, handle: folder.handle })

/** The place, with another device writing the file just before this device's next write lands. */
function anotherDeviceWritesFirst(t: MemoryTransport): MemoryTransport {
  const write = t.writeText.bind(t)
  let once = false
  t.writeText = async (name, text, options) => {
    if (!once && name === FILE) {
      once = true
      tick()
      await write(name, 'THE OTHER DEVICE’S COPY')
      tick()
    }
    return write(name, text, options)
  }
  return t
}

beforeEach(async () => {
  clock = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  folder = new FakeFolder()
  place = new MemoryTransport(() => clock)
  await Promise.all(db.tables.map((t) => t.clear()))
  await clearFolderBinding(W)
  await db.worlds.put({ id: W, name: 'Race', description: '', coverImageId: null, theme: null, continuityStaleThreshold: 5, createdAt: 1, updatedAt: 1 } as never)
  await db.characters.put({ id: 'c-ana', worldId: W, name: 'Ana', description: 'a ferrywoman', aliases: [], tags: [], color: null, portraitImageId: null, isAlive: true, birthDate: null, createdAt: 1, updatedAt: 1 } as never)
  // Bound and saved once, then edited here: the folder still holds what this device wrote.
  await bindFolder(W, folder.handle, FILE, place)
  tick()
  expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place })).toBe('saved')
  tick()
  await updateCharacter('c-ana', { description: 'a ferrywoman, and a smuggler' })
  tick()
})

afterEach(() => { vi.restoreAllMocks() })

describe('auto-save and another device writing at the same moment', () => {
  it('saves over its own last copy when nothing wrote in between', async () => {
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place })).toBe('saved')
    expect(JSON.parse(place.read(FILE)).characters[0].description).toBe('a ferrywoman, and a smuggler')
  })

  it('saves over its own last copy, the rev an opaque token, and a second edit saves again', async () => {
    expect(place.files.get(FILE)!.meta.rev).toMatch(/^etag-\d+$/)
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place })).toBe('saved')
    tick()
    await updateCharacter('c-ana', { description: 'a ferrywoman, a smuggler, a liar' })
    tick()
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place })).toBe('saved')
    expect(JSON.parse(place.read(FILE)).characters[0].description).toBe('a ferrywoman, a smuggler, a liar')
    expect((await loadFolderBinding(W))?.conflictFileName).toBeUndefined()
  })

  it('writes a conflict copy, and leaves the other device’s file, when it wrote in between', async () => {
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => anotherDeviceWritesFirst(place) })).toBe('conflict-copy')
    expect(place.read(FILE)).toBe('THE OTHER DEVICE’S COPY')
    const binding = await loadFolderBinding(W)
    expect(binding?.conflictFileName).toMatch(/^Race \(conflict copy .*\)\.pwk$/)
    expect(JSON.parse(place.read(binding!.conflictFileName!)).characters[0].description).toBe('a ferrywoman, and a smuggler')
  })
})

describe('auto-save to a file that is not there', () => {
  it('writes it when nothing arrives meanwhile', async () => {
    place.files.delete(FILE)
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place })).toBe('saved')
    expect(JSON.parse(place.read(FILE)).characters[0].description).toBe('a ferrywoman, and a smuggler')
  })

  it('keeps another device’s copy that arrives in between, and this device’s work beside it', async () => {
    place.files.delete(FILE)
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => anotherDeviceWritesFirst(place) })).toBe('conflict-copy')
    expect(place.read(FILE)).toBe('THE OTHER DEVICE’S COPY')
    const binding = await loadFolderBinding(W)
    expect(JSON.parse(place.read(binding!.conflictFileName!)).characters[0].description).toBe('a ferrywoman, and a smuggler')
  })
})

describe('one look at the folder per world at a time (#808)', () => {
  it('a second look while one is running does nothing, and says so', async () => {
    let release!: () => void
    const held = new Promise<void>((r) => { release = r })
    const slow = new MemoryTransport(() => clock)
    for (const [name, f] of place.files) slow.files.set(name, f)
    const readMeta = slow.readMeta.bind(slow)
    slow.readMeta = async (name) => { await held; return readMeta(name) }
    const first = autoSaveToFolder(W, { load: stored, transportFor: () => slow })
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => place })).toBe('busy')
    release()
    expect(await first).toBe('saved')
    // Once it is done, the next look runs.
    expect(await autoSaveToFolder(W, { load: stored, transportFor: () => slow })).toBe('in-sync')
  })
})
