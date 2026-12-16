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
 * used to be written over. Auto-save now gives the version it checked
 * (`expectedRev`, #807), and a write the place refuses becomes a conflict copy.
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
  expect(await autoSaveToFolder(W, stored, () => place)).toBe('saved')
  tick()
  await updateCharacter('c-ana', { description: 'a ferrywoman, and a smuggler' })
  tick()
})

afterEach(() => { vi.restoreAllMocks() })

describe('auto-save and another device writing at the same moment', () => {
  it('saves over its own last copy when nothing wrote in between', async () => {
    expect(await autoSaveToFolder(W, stored, () => place)).toBe('saved')
    expect(JSON.parse(place.read(FILE)).characters[0].description).toBe('a ferrywoman, and a smuggler')
  })

  it('writes a conflict copy, and leaves the other device’s file, when it wrote in between', async () => {
    expect(await autoSaveToFolder(W, stored, () => anotherDeviceWritesFirst(place))).toBe('conflict-copy')
    expect(place.read(FILE)).toBe('THE OTHER DEVICE’S COPY')
    const binding = await loadFolderBinding(W)
    expect(binding?.conflictFileName).toMatch(/^Race \(conflict copy .*\)\.pwk$/)
    expect(JSON.parse(place.read(binding!.conflictFileName!)).characters[0].description).toBe('a ferrywoman, and a smuggler')
  })
})
