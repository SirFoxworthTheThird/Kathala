import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { db } from '@/db/database'
import { applyWorldImport, serializeWorldForSync } from '@/lib/exportImport'
import { updateEvent } from '@/db/hooks/useTimeline'
import { deleteCharacter } from '@/db/hooks/useCharacters'
import { moveTo, inPositionOrder } from '@/lib/fractionalOrder'
import { readFolderSyncState, pushWorldToFolder, markPulled, readSyncCopy, mergeKept, syncBase } from '@/features/worlds/folderSyncRunner'
import { folderTransport } from '@/lib/transports/folder'
import type { SyncTransport } from '@/lib/syncTransport'
import { FakeFolder, setFolderClock } from '@/test/fakeFolder'
import { MemoryTransport } from '@/test/memoryTransport'
import { loadAncestor, loadFolderBinding, saveAncestor, saveFolderBinding, type FolderBinding } from '@/lib/folderSync'
import { autoSaveToFolder } from '@/features/worlds/folderSyncRunner'
import { previewSyncFile } from '@/features/worlds/cloudSyncHelpers'
import { updateCharacter } from '@/db/hooks/useCharacters'
import type { Operation } from '@/types/operation'

/**
 * Two machines keeping one world in the same synced folder, driven through the
 * real runner rather than the pieces underneath it.
 *
 * `folderSyncState.test.ts` covers the state machine and `mergeDivergent.test.ts`
 * covers the merge, but nothing exercised the seam where they meet — and the
 * property that matters is only visible there. A sync system is judged on
 * convergence: after edits on both sides have travelled in both directions, the
 * two devices have to *agree*, not merely each end up with something reasonable.
 * That cannot be asserted from either half on its own.
 */

const W = 'w-folder'
const FILE = 'Divergent.pwk'

// ── A place both devices can see ────────────────────────────────────────────
// The same exchange is run over a folder on disk (\`folderTransport\` over a
// stand-in handle) and over a place held in memory (\`MemoryTransport\`): the
// runner goes through \`SyncTransport\` (#807), so it must not care which.

interface Place {
  handle: FileSystemDirectoryHandle
  transport: SyncTransport
  read(name: string): string
}

const PLACES: Array<{ name: string; make: () => Place }> = [
  {
    name: 'a folder on disk',
    make: () => {
      const f = new FakeFolder()
      return { handle: f.handle, transport: folderTransport(f.handle), read: (n) => f.read(n) }
    },
  },
  {
    name: 'a place held in memory',
    make: () => {
      const m = new MemoryTransport(() => clock)
      return { handle: new FakeFolder().handle, transport: m, read: (n) => m.read(n) }
    },
  },
]

// ── Clock ───────────────────────────────────────────────────────────────────
// Real timestamps decide which side wins a scalar conflict, so the test has to
// own them. Date.now is stubbed rather than using fake timers, which deadlock
// against fake-indexeddb.

let clock = 1_000_000
/** Comfortably past MODIFIED_TOLERANCE_MS, so a write is seen as a real change. */
function tick(ms = 5_000) { clock += ms }

let place: Place

// ── Devices ─────────────────────────────────────────────────────────────────
// One process, one IndexedDB, so a "device" is its own disk image: a .pwk of
// everything it holds. Booting one restores that image over the database.

interface Device {
  name: string
  image: string | null
  /** Device-local and deliberately absent from .pwk, so it is carried separately. */
  journal: Operation[]
  binding: FolderBinding
  /** The last copy it and the folder both held (#808): kept per device, as the folder-sync store is. */
  ancestor: string | null
}

function newDevice(name: string): Device {
  return {
    name,
    image: null,
    journal: [],
    ancestor: null,
    binding: {
      worldId: W,
      handle: place.handle,
      fileName: FILE,
      lastSyncedAt: 0,
    },
  }
}

async function clearAll() {
  await Promise.all(db.tables.map((t) => t.clear()))
}

/**
 * Run a block as `device`: restore its disk image and journal, do the work,
 * save both back.
 *
 * The journal has to be restored separately, because it is exactly what a `.pwk`
 * leaves out — and a replace-import clears it as a discontinuity. Without it
 * `latestSeq` would read 0 on every boot and the binding's `lastSyncedSeq`
 * comparison would report every device as clean, which is the one signal these
 * tests turn on.
 */
async function on<T>(device: Device, fn: () => Promise<T>): Promise<T> {
  await clearAll()
  if (device.image) await applyWorldImport(JSON.parse(device.image), 'replace')
  if (device.journal.length) await db.operations.bulkPut(device.journal)
  await saveAncestor(W, device.ancestor)
  // The folder-sync store is one per browser, so each device's binding is put back too.
  await saveFolderBinding(device.binding)
  const result = await fn()
  device.image = await serializeWorldForSync(W)
  device.journal = await db.operations.where('worldId').equals(W).toArray()
  device.ancestor = await loadAncestor(W)
  return result
}

/** Take the folder's copy and fold it into whatever this device already has. */
async function pull(device: Device) {
  await applyWorldImport(JSON.parse((await readSyncCopy(device.binding, place.transport))!), 'merge')
  device.binding = await markPulled(W, device.binding, {}, place.transport)
}

async function stateOf(device: Device) {
  return (await readFolderSyncState(W, device.binding, place.transport)).state
}

// ── The world both devices start from ───────────────────────────────────────

const character = (over: Record<string, unknown> = {}) => ({
  id: 'c-ana', worldId: W, name: 'Ana', description: '', aliases: [], tags: [],
  color: null, portraitImageId: null, isAlive: true, birthDate: null,
  createdAt: 1_000, updatedAt: 1_000, ...over,
})

const event = (over: Record<string, unknown> = {}) => ({
  id: 'ev-1', worldId: W, chapterId: 'ch-1', title: 'The Meeting', description: '',
  sortOrder: 1, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [],
  tags: [], threadIds: [], povCharacterId: null, locationMarkerId: null,
  status: 'draft', createdAt: 1_000, updatedAt: 1_000, ...over,
})

async function seed(events = [event()]) {
  await db.worlds.put({
    id: W, name: 'Divergent', description: '', coverImageId: null, theme: null,
    continuityStaleThreshold: 5, createdAt: 1_000, updatedAt: 1_000,
  } as never)
  await db.characters.put(character() as never)
  await db.events.bulkPut(events as never)
}

/** What the two devices have to agree on. */
async function storyState() {
  const byId = <T extends { id: string }>(rows: T[]) =>
    rows.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const [events, characters, tombstones] = await Promise.all([
    db.events.toArray(), db.characters.toArray(), db.tombstones.toArray(),
  ])
  return { events: byId(events), characters: byId(characters), tombstones: byId(tombstones) }
}

beforeEach(async () => {
  clock = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  setFolderClock(() => clock)
  await clearAll()
})

afterEach(() => { vi.restoreAllMocks() })

describe.each(PLACES)('a world shared through $name', ({ make }) => {
  beforeEach(() => { place = make() })

  it('converges after both devices edit offline and exchange through the folder', async () => {
    const a = newDevice('A')
    const b = newDevice('B')

    // A starts the world and puts it in the folder.
    await on(a, async () => {
      await seed()
      expect(await stateOf(a)).toBe('never-synced')
      tick()
      a.binding = await pushWorldToFolder(W, a.binding, place.transport)
      expect(await stateOf(a)).toBe('in-sync')
    })

    // B picks it up from the folder for the first time.
    await on(b, async () => {
      await applyWorldImport(JSON.parse(place.read(FILE)), 'replace')
      b.binding = await markPulled(W, b.binding, {}, place.transport)
      expect(await stateOf(b)).toBe('in-sync')
    })

    // ── Both go offline and edit the same scene, differently ────────────────
    // A adds someone to the cast first…
    tick()
    await on(a, async () => {
      await updateEvent('ev-1', { involvedCharacterIds: ['c-ana'] })
      // A has work the folder has not seen, and the folder has not moved.
      expect(await stateOf(a)).toBe('local-ahead')
    })

    // …and B retitles it afterwards, so B holds the later write.
    tick()
    await on(b, async () => {
      await updateEvent('ev-1', { title: 'The Reckoning' })
      expect(await stateOf(b)).toBe('local-ahead')
    })

    // A gets to the folder first.
    tick()
    await on(a, async () => {
      a.binding = await pushWorldToFolder(W, a.binding, place.transport)
    })

    // ── B comes back to a folder that moved under it ────────────────────────
    await on(b, async () => {
      // Both sides moved: the one state auto-save refuses to resolve alone.
      expect(await stateOf(b)).toBe('conflict')

      await pull(b)

      const ev = await db.events.get('ev-1')
      // B's retitle is the later write, so it keeps the scalar…
      expect(ev?.title).toBe('The Reckoning')
      // …and A's cast addition still arrives on the back of the *older* record,
      // which is precisely what whole-record merge threw away.
      expect(ev?.involvedCharacterIds).toEqual(['c-ana'])

      tick()
      b.binding = await pushWorldToFolder(W, b.binding, place.transport)
    })

    // ── A catches up ────────────────────────────────────────────────────────
    const bState = await on(b, storyState)

    const aState = await on(a, async () => {
      // A pushed and then did nothing, so only the folder has moved.
      expect(await stateOf(a)).toBe('remote-ahead')
      await pull(a)
      expect(await stateOf(a)).toBe('in-sync')
      return storyState()
    })

    // The point of the whole exercise: not "each device kept something
    // sensible" but "the two devices hold the same thing".
    expect(aState).toEqual(bState)
    expect(aState.events[0].title).toBe('The Reckoning')
    expect(aState.events[0].involvedCharacterIds).toEqual(['c-ana'])
  })

  it('keeps both reorders when each device moves a different card', async () => {
    const a = newDevice('A')
    const b = newDevice('B')

    await on(a, async () => {
      await seed([
        event({ id: 'ev-a', title: 'A', sortOrder: 1 }),
        event({ id: 'ev-b', title: 'B', sortOrder: 2 }),
        event({ id: 'ev-c', title: 'C', sortOrder: 3 }),
      ])
      tick()
      a.binding = await pushWorldToFolder(W, a.binding, place.transport)
    })

    await on(b, async () => {
      await applyWorldImport(JSON.parse(place.read(FILE)), 'replace')
      b.binding = await markPulled(W, b.binding, {}, place.transport)
    })

    /**
     * Drag a card, the way the board does: ask fractionalOrder where it goes and
     * write exactly what it says.
     *
     * The single-write assertion is the one that matters. Two devices converge
     * here only because each move touched one row; a `moveTo` that went back to
     * renumbering the column would still order this device correctly on its own
     * and only fall apart once the two were merged. Checking the write count
     * catches that at the point it is introduced rather than three steps later.
     */
    async function drag(id: string, toIndex: number) {
      const rows = (await db.events.toArray()).map((e) => ({ id: e.id, sortOrder: e.sortOrder }))
      const writes = moveTo(rows, id, toIndex)
      expect(writes).toHaveLength(1)
      for (const w of writes) await updateEvent(w.id, { sortOrder: w.sortOrder })
    }

    // A drags C to the front.
    tick()
    await on(a, async () => {
      await drag('ev-c', 0)
      tick()
      a.binding = await pushWorldToFolder(W, a.binding, place.transport)
    })

    // B, not yet knowing about that, drags B to the end.
    tick()
    await on(b, async () => {
      await drag('ev-b', 2)
      expect(await stateOf(b)).toBe('conflict')
      await pull(b)
      tick()
      b.binding = await pushWorldToFolder(W, b.binding, place.transport)
    })

    const order = async () =>
      inPositionOrder(await db.events.toArray()).map((e) => e.title)

    const bOrder = await on(b, order)
    const aOrder = await on(a, async () => { await pull(a); return order() })

    // Neither move was a renumbering, so neither had to overwrite the other.
    expect(bOrder).toEqual(['C', 'A', 'B'])
    expect(aOrder).toEqual(bOrder)
  })

  it('does not resurrect a character the other device deleted', async () => {
    const a = newDevice('A')
    const b = newDevice('B')

    await on(a, async () => {
      await seed()
      tick()
      a.binding = await pushWorldToFolder(W, a.binding, place.transport)
    })

    await on(b, async () => {
      await applyWorldImport(JSON.parse(place.read(FILE)), 'replace')
      b.binding = await markPulled(W, b.binding, {}, place.transport)
    })

    // A deletes Ana. The tombstone is what will carry that across.
    tick()
    await on(a, async () => {
      await deleteCharacter('c-ana')
      expect(await db.characters.get('c-ana')).toBeUndefined()
      tick()
      a.binding = await pushWorldToFolder(W, a.binding, place.transport)
    })

    // B still holds her, and merging must not read "absent here" as "new there".
    await on(b, async () => {
      expect(await db.characters.get('c-ana')).toBeDefined()
      await pull(b)
      expect(await db.characters.get('c-ana')).toBeUndefined()
    })

    // The opposite case, so the deletion is not just an unconditional drop: an
    // edit made after the deletion means someone still wanted the record.
    const c = newDevice('C')
    await on(c, async () => {
      await applyWorldImport(JSON.parse(place.read(FILE)), 'replace')
      c.binding = await markPulled(W, c.binding, {}, place.transport)
      // Re-create it locally, later than the tombstone, then merge again.
      await db.characters.put(character({ name: 'Ana the Quick', updatedAt: clock + 10_000 }) as never)
      await pull(c)
      expect((await db.characters.get('c-ana'))?.name).toBe('Ana the Quick')
    })
  })

  // ── Automatic sync (#808) ──────────────────────────────────────────────────

  /** One look at the folder as \`useAutoFolderSync\` takes it, as \`device\`; its binding read back after. */
  async function look(device: Device, mayPull = true) {
    const did = await autoSaveToFolder(W, { mayPull, load: async () => device.binding, transportFor: () => place.transport })
    const stored = await loadFolderBinding(W)
    if (stored) device.binding = { ...stored, handle: place.handle }
    return did
  }

  /** A and B both hold the world, saved by A and loaded by B. */
  async function twoDevices(events = [event({ id: 'ev-1', chapterId: 'ch-1' }), event({ id: 'ev-2', chapterId: 'ch-2', title: 'The Crossing', sortOrder: 2 })]) {
    const a = newDevice('A'), b = newDevice('B')
    await on(a, async () => {
      await seed(events)
      tick()
      a.binding = await pushWorldToFolder(W, a.binding, place.transport)
    })
    await on(b, async () => {
      await applyWorldImport(JSON.parse(place.read(FILE)), 'replace')
      b.binding = await markPulled(W, b.binding, {}, place.transport)
    })
    return { a, b }
  }

  it('a device with no edits of its own takes the newer copy when it looks, and the two agree (#808)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => {
      await updateEvent('ev-1', { title: 'The Reckoning' })
      tick()
      expect(await look(a)).toBe('saved')
    })
    tick()
    await on(b, async () => {
      expect(await stateOf(b)).toBe('remote-ahead')
      expect(await look(b)).toBe('pulled')
      expect((await db.events.get('ev-1'))!.title).toBe('The Reckoning')
      expect(await stateOf(b)).toBe('in-sync')
    })
    // B holds exactly the folder's copy — in sync, not *Unsaved changes* from a merge that kept
    // work of its own — and A, whose copy it is, is in sync with it too.
    await on(a, async () => { expect(await stateOf(a)).toBe('in-sync') })
  })

  it('takes nothing while someone is writing, and takes it at the next look (#808)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'The Reckoning' }); tick(); await look(a) })
    tick()
    await on(b, async () => {
      expect(await look(b, false)).toBe('remote-ahead')
      expect((await db.events.get('ev-1'))!.title).toBe('The Meeting')
      expect(await look(b, true)).toBe('pulled')
      expect((await db.events.get('ev-1'))!.title).toBe('The Reckoning')
    })
  })

  it('takes nothing on its own where what both last held is not known (#808)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'The Reckoning' }); tick(); await look(a) })
    b.ancestor = null
    tick()
    await on(b, async () => {
      expect(await look(b)).toBe('remote-ahead')
      expect((await db.events.get('ev-1'))!.title).toBe('The Meeting')
    })
  })

  it('takes nothing on its own where the merge would have something to ask (#808)', async () => {
    const { a, b } = await twoDevices()
    // A record both hold that the ancestor does not, different on each: nobody can call it one-sided.
    const stray = event({ id: 'ev-stray', chapterId: 'ch-1', sortOrder: 9 })
    tick()
    await on(a, async () => {
      await db.events.put({ ...stray, title: 'A’s', updatedAt: clock } as never)
      await updateEvent('ev-1', { title: 'The Reckoning' })
      tick()
      await look(a)
    })
    tick()
    await on(b, async () => {
      // Put straight in, not through the journal, so this device still has no edits of its own.
      await db.events.put({ ...stray, title: 'B’s', updatedAt: clock } as never)
      expect(await stateOf(b)).toBe('remote-ahead')
      expect(await look(b)).toBe('remote-ahead')
      expect((await db.events.get('ev-1'))!.title).toBe('The Meeting')
    })
  })

  it('edits apart on both, offline: a conflict copy, never a silent merge; Load asks nothing, and they converge (#808)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'Chapter one, from A' }) })
    tick()
    await on(b, async () => { await updateEvent('ev-2', { title: 'Chapter two, from B' }) })
    tick()
    await on(a, async () => { expect(await look(a)).toBe('saved') })
    tick()
    await on(b, async () => {
      expect(await look(b)).toBe('conflict-copy')
      // Nothing of A's was taken on its own.
      expect((await db.events.get('ev-1'))!.title).toBe('The Meeting')
      // Load: the two changes are apart, so there is nothing to choose.
      const load = await previewSyncFile(W, (await readSyncCopy(b.binding, place.transport))!, await syncBase(b.binding))
      expect(load.preview.conflicts).toEqual([])
      await load.apply('merge')
      b.binding = await markPulled(W, b.binding, { kept: await mergeKept(W, load.read()), pulled: load.read() }, place.transport)
      expect(await look(b)).toBe('saved')
    })
    tick()
    await on(a, async () => { expect(await look(a)).toBe('pulled') })
    const aState = await on(a, storyState)
    expect(await on(b, storyState)).toEqual(aState)
    expect(aState.events.map((e) => e.title)).toEqual(['Chapter one, from A', 'Chapter two, from B'])
  })

  it('the same field edited on both: a conflict copy, and Load asks about that field alone, losing neither (#808)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateCharacter('c-ana', { description: 'A: a smuggler', name: 'Ana Ferreira' }) })
    tick()
    await on(b, async () => { await updateCharacter('c-ana', { description: 'B: a ferrywoman, still' }) })
    tick()
    await on(a, async () => { await look(a) })
    tick()
    await on(b, async () => {
      expect(await look(b)).toBe('conflict-copy')
      const copy = JSON.parse(place.read(b.binding.conflictFileName!))
      expect(copy.characters[0].description).toBe('B: a ferrywoman, still')
      expect(JSON.parse(place.read(FILE)).characters[0].description).toBe('A: a smuggler')
      const load = await previewSyncFile(W, (await readSyncCopy(b.binding, place.transport))!, await syncBase(b.binding))
      expect(load.preview.conflicts.map((c) => c.fields.map((f) => [f.field, f.local, f.incoming]))).toEqual([
        [['description', 'B: a ferrywoman, still', 'A: a smuggler']],
      ])
    })
  })
})
