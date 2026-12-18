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
import { setSceneText } from '@/db/hooks/useManuscript'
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
  await applyWorldImport(JSON.parse((await readSyncCopy(device.binding, place.transport))!.text), 'merge')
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

  // The look an open page takes on its own, every IDLE_PULL_MS: it takes a copy, and writes nothing.
  async function idleLook(device: Device) {
    const did = await autoSaveToFolder(W, { mayPull: true, pullOnly: true, load: async () => device.binding, transportFor: () => place.transport })
    const stored = await loadFolderBinding(W)
    if (stored) device.binding = { ...stored, handle: place.handle }
    return did
  }

  it('the idle look takes a newer copy, as coming back does', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'The Reckoning' }); tick(); await look(a) })
    tick()
    await on(b, async () => {
      expect(await idleLook(b)).toBe('pulled')
      expect((await db.events.get('ev-1'))!.title).toBe('The Reckoning')
      expect(await stateOf(b)).toBe('in-sync')
      expect(await idleLook(b)).toBe('in-sync')
    })
  })

  it('the idle look leaves an edit here to auto-save, and a copy changed on both sides alone', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(b, async () => {
      await updateEvent('ev-2', { title: 'B’s crossing' })
      tick()
      const before = place.read(FILE)
      expect(await idleLook(b)).toBe('left-to-save')
      expect(place.read(FILE)).toBe(before)
      // Auto-save, after a pause in the writing, does write it.
      expect(await look(b, false)).toBe('saved')
      expect(JSON.parse(place.read(FILE)).events.find((e: { id: string }) => e.id === 'ev-2').title).toBe('B’s crossing')
    })
    tick()
    // Both moved: A takes B's save, edits and saves; B edits again, unsaved.
    await on(a, async () => { expect(await look(a)).toBe('pulled') })
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'A’s reckoning' }); tick(); expect(await look(a)).toBe('saved') })
    tick()
    await on(b, async () => {
      await updateEvent('ev-2', { title: 'B again' })
      tick()
      expect(await stateOf(b)).toBe('conflict')
      const before = place.read(FILE)
      expect(await idleLook(b)).toBe('left-to-save')
      expect(place.read(FILE)).toBe(before)
      expect(b.binding.conflictFileName).toBeUndefined()
      expect(await look(b)).toBe('conflict-copy')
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
      const copy = (await readSyncCopy(b.binding, place.transport))!
      const load = await previewSyncFile(W, copy.text, await syncBase(b.binding))
      expect(load.preview.conflicts).toEqual([])
      await load.apply('merge')
      b.binding = await markPulled(W, b.binding, { kept: await mergeKept(W, load.read()), pulled: copy }, place.transport)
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
      const load = await previewSyncFile(W, (await readSyncCopy(b.binding, place.transport))!.text, await syncBase(b.binding))
      expect(load.preview.conflicts.map((c) => c.fields.map((f) => [f.field, f.local, f.incoming]))).toEqual([
        [['description', 'B: a ferrywoman, still', 'A: a smuggler']],
      ])
    })
  })

  // ── Found in review (#814) ─────────────────────────────────────────────────

  /** The place, with \`after\` run once, just after the bound file is next read whole. */
  function afterRead(t: SyncTransport, after: () => Promise<void>): SyncTransport {
    const readText = t.readText.bind(t)
    let done = false
    return Object.assign(Object.create(Object.getPrototypeOf(t)), t, {
      readText: async (name: string) => {
        const got = await readText(name)
        if (!done && name === FILE) { done = true; await after() }
        return got
      },
    })
  }

  /** Another device writing the folder's file now: \`change\` made to it, stamped later. */
  async function anotherDeviceSaves(change: (file: Record<string, unknown> & { events: Array<Record<string, unknown>> }) => void) {
    const file = JSON.parse(place.read(FILE))
    change(file)
    tick()
    await place.transport.writeText(FILE, JSON.stringify(file))
  }

  it('prose written here is this device’s edit: saved to the folder, never pulled over, and asked about in Load when both wrote it', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => {
      await setSceneText(W, 'ev-1', 'The ferry left at dawn.')
      tick()
      // Prose alone moves the version: auto-save sends it.
      expect(await stateOf(a)).toBe('local-ahead')
      expect(await look(a)).toBe('saved')
    })
    tick()
    await on(b, async () => {
      expect(await look(b)).toBe('pulled')
      tick()
      await setSceneText(W, 'ev-1', 'B: the ferry left at noon.')
      expect(await stateOf(b)).toBe('local-ahead')
    })
    tick()
    await on(a, async () => {
      await setSceneText(W, 'ev-1', 'A: the ferry left at dusk.')
      tick()
      expect(await look(a)).toBe('saved')
    })
    tick()
    await on(b, async () => {
      // Both wrote the scene: nothing is taken on its own, and B's draft goes beside A's.
      expect(await look(b)).toBe('conflict-copy')
      expect((await db.sceneTexts.where('eventId').equals('ev-1').first())!.text).toBe('B: the ferry left at noon.')
      const copy = JSON.parse(place.read(b.binding.conflictFileName!))
      expect(copy.sceneTexts[0].text).toBe('B: the ferry left at noon.')
      expect(JSON.parse(place.read(FILE)).sceneTexts[0].text).toBe('A: the ferry left at dusk.')
      // Load names the scene and the two drafts, and takes the one chosen.
      const load = await previewSyncFile(W, (await readSyncCopy(b.binding, place.transport))!.text, await syncBase(b.binding))
      expect(load.preview.conflicts.map((c) => [c.entity, c.label, c.fields.map((f) => [f.field, f.local, f.incoming])])).toEqual([
        ['Prose', 'The Meeting', [['text', 'B: the ferry left at noon.', 'A: the ferry left at dusk.']]],
      ])
      await load.apply('merge', 'local')
      expect((await db.sceneTexts.where('eventId').equals('ev-1').first())!.text).toBe('B: the ferry left at noon.')
    })
  })

  it('a pull records the version it read, so a copy written after it is still newer (automatic pull)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'The Reckoning' }); tick(); await look(a) })
    tick()
    await on(b, async () => {
      const racing = afterRead(place.transport, () => anotherDeviceSaves((f) => { f.events[0].title = 'The Reckoning, later' }))
      expect(await autoSaveToFolder(W, { mayPull: true, load: async () => b.binding, transportFor: () => racing })).toBe('pulled')
      b.binding = { ...(await loadFolderBinding(W))!, handle: place.handle }
      expect((await db.events.get('ev-1'))!.title).toBe('The Reckoning')
      expect(await stateOf(b)).toBe('remote-ahead')
    })
  })

  it('a pull records the version it read, so a copy written after it is still newer (Load)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'The Reckoning' }); tick(); await look(a) })
    tick()
    await on(b, async () => {
      const copy = (await readSyncCopy(b.binding, place.transport))!
      const load = await previewSyncFile(W, copy.text, await syncBase(b.binding))
      await load.apply('merge')
      await anotherDeviceSaves((f) => { f.events[0].title = 'The Reckoning, later' })
      b.binding = await markPulled(W, b.binding, { kept: await mergeKept(W, load.read()), pulled: copy }, place.transport)
      expect(await stateOf(b)).toBe('remote-ahead')
    })
  })

  it('another world’s file in the folder is never brought in, by a pull or by Load', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'The Reckoning' }); tick(); await look(a) })
    tick()
    await anotherDeviceSaves((f) => {
      ;(f.world as Record<string, unknown>).id = 'w-someone-else'
      for (const k of Object.keys(f)) if (Array.isArray(f[k])) for (const r of f[k] as Array<Record<string, unknown>>) if (r.worldId === W) r.worldId = 'w-someone-else'
    })
    await on(b, async () => {
      const ancestor = await loadAncestor(W)
      const binding = { ...b.binding }
      expect(await look(b)).toBe('remote-ahead')
      expect(await db.worlds.get('w-someone-else')).toBeUndefined()
      expect((await db.events.get('ev-1'))!.title).toBe('The Meeting')
      expect(await loadAncestor(W)).toBe(ancestor)
      expect({ ...b.binding, handle: undefined }).toEqual({ ...binding, handle: undefined })
      await expect(previewSyncFile(W, (await readSyncCopy(b.binding, place.transport))!.text, await syncBase(b.binding))).rejects.toThrow('The file in the folder is another world.')
    })
  })

  it('an edit made while the file is being written is still this device’s to send', async () => {
    const a = newDevice('A')
    await on(a, async () => {
      await seed()
      tick()
      a.binding = await pushWorldToFolder(W, a.binding, place.transport)
      tick()
      await updateEvent('ev-1', { title: 'The Reckoning' })
      // The edit lands after the world is read for the file, before the file is written.
      const writeText = place.transport.writeText.bind(place.transport)
      const during = Object.assign(Object.create(Object.getPrototypeOf(place.transport)), place.transport, {
        writeText: async (...args: Parameters<SyncTransport['writeText']>) => {
          await updateCharacter('c-ana', { description: 'written during the upload' })
          return writeText(...args)
        },
      }) as SyncTransport
      a.binding = await pushWorldToFolder(W, a.binding, during)
      expect(JSON.parse(place.read(FILE)).characters[0].description).not.toBe('written during the upload')
      expect(await stateOf(a)).toBe('local-ahead')
      expect(await look(a)).toBe('saved')
      expect(JSON.parse(place.read(FILE)).characters[0].description).toBe('written during the upload')
    })
  })

  it('an edit made here while the pull reads the folder puts the pull off, and keeps the edit and its Undo (#814 review)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'The Reckoning' }); tick(); await look(a) })
    tick()
    await on(b, async () => {
      const editing = afterRead(place.transport, async () => { await updateCharacter('c-ana', { description: 'typed while it read' }) })
      expect(await autoSaveToFolder(W, { mayPull: true, load: async () => b.binding, transportFor: () => editing })).toBe('remote-ahead')
      expect((await db.events.get('ev-1'))!.title).toBe('The Meeting')
      expect((await db.characters.get('c-ana'))!.description).toBe('typed while it read')
      expect(await db.operations.where('worldId').equals(W).count()).toBeGreaterThan(0)
    })
  })

  it('someone starting to type while the pull reads the folder puts it off too (#814 review)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await updateEvent('ev-1', { title: 'The Reckoning' }); tick(); await look(a) })
    tick()
    await on(b, async () => {
      let typing = false
      const starting = afterRead(place.transport, async () => { typing = true })
      expect(await autoSaveToFolder(W, { mayPull: true, stillMayPull: () => !typing, load: async () => b.binding, transportFor: () => starting })).toBe('remote-ahead')
      expect((await db.events.get('ev-1'))!.title).toBe('The Meeting')
      // Nobody typing: the same look takes it.
      expect(await autoSaveToFolder(W, { mayPull: true, stillMayPull: () => true, load: async () => b.binding, transportFor: () => place.transport })).toBe('pulled')
    })
  })

  // ── Found in the second review (#814) ──────────────────────────────────────

  const proseOf = async (eventId: string) => db.sceneTexts.where('eventId').equals(eventId).toArray()

  /** Both devices holding \`texts\` as their scenes' prose, saved by A and loaded by B. */
  async function twoDevicesWithProse(texts: Record<string, string>) {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => {
      for (const [id, text] of Object.entries(texts)) await setSceneText(W, id, text)
      tick()
      expect(await look(a)).toBe('saved')
    })
    tick()
    await on(b, async () => { expect(await look(b)).toBe('pulled') })
    return { a, b }
  }

  it('a prose edit stamped by a clock running behind still reaches the folder (#814 review)', async () => {
    const { b } = await twoDevicesWithProse({ 'ev-1': 'The ferry left.', 'ev-2': 'The crossing.' })
    tick()
    await on(b, async () => {
      const now = clock
      clock -= 60_000
      await setSceneText(W, 'ev-1', 'The ferry left at noon.')
      clock = now
      expect(await stateOf(b)).toBe('local-ahead')
      expect(await look(b)).toBe('saved')
    })
    expect(JSON.parse(place.read(FILE)).sceneTexts.find((t: { eventId: string }) => t.eventId === 'ev-1').text).toBe('The ferry left at noon.')
  })

  it('the word count is the chosen draft’s, never the other draft’s (#814 review)', async () => {
    const { a, b } = await twoDevicesWithProse({ 'ev-1': 'one' })
    tick()
    await on(a, async () => { await setSceneText(W, 'ev-1', 'two words'); tick(); expect(await look(a)).toBe('saved') })
    tick()
    await on(b, async () => {
      await setSceneText(W, 'ev-1', 'local')
      const load = await previewSyncFile(W, (await readSyncCopy(b.binding, place.transport))!.text, await syncBase(b.binding))
      await load.apply('merge', 'local')
      expect((await proseOf('ev-1')).map((t) => [t.text, t.wordCount])).toEqual([['local', 1]])
      await load.apply('merge', 'incoming')
      expect((await proseOf('ev-1')).map((t) => [t.text, t.wordCount])).toEqual([['two words', 2]])
    })
  })

  it('two first drafts of one scene are one scene’s prose: asked about, and one row either way (#814 review)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await setSceneText(W, 'ev-1', 'A’s first draft.'); tick(); expect(await look(a)).toBe('saved') })
    tick()
    await on(b, async () => {
      await setSceneText(W, 'ev-1', 'B’s first draft.')
      const load = await previewSyncFile(W, (await readSyncCopy(b.binding, place.transport))!.text, await syncBase(b.binding))
      expect(load.preview.conflicts.map((c) => [c.entity, c.fields.map((f) => [f.field, f.local, f.incoming])])).toEqual([
        ['Prose', [['text', 'B’s first draft.', 'A’s first draft.']]],
      ])
      await load.apply('merge', 'local')
      expect((await proseOf('ev-1')).map((t) => t.text)).toEqual(['B’s first draft.'])
      await load.apply('merge', 'incoming')
      expect((await proseOf('ev-1')).map((t) => t.text)).toEqual(['A’s first draft.'])
    })
  })

  it('prose cleared on one device, unchanged on the other, is cleared there too, and not written back (#814 review)', async () => {
    const { a, b } = await twoDevicesWithProse({ 'ev-1': 'Words to be cut.' })
    tick()
    await on(a, async () => { await setSceneText(W, 'ev-1', ''); tick(); expect(await look(a)).toBe('saved') })
    tick()
    await on(b, async () => {
      expect(await look(b)).toBe('pulled')
      expect(await proseOf('ev-1')).toEqual([])
      tick()
      expect(await look(b)).toBe('in-sync')
    })
    expect(JSON.parse(place.read(FILE)).sceneTexts ?? []).toEqual([])
  })

  it('prose cleared on one device and rewritten on the other is asked about, keeping either (#814 review)', async () => {
    const { a, b } = await twoDevicesWithProse({ 'ev-1': 'Words to be cut.' })
    tick()
    await on(a, async () => { await setSceneText(W, 'ev-1', ''); tick(); expect(await look(a)).toBe('saved') })
    tick()
    await on(b, async () => {
      await setSceneText(W, 'ev-1', 'Words rewritten here.')
      expect(await look(b)).toBe('conflict-copy')
      const load = await previewSyncFile(W, (await readSyncCopy(b.binding, place.transport))!.text, await syncBase(b.binding))
      expect(load.preview.conflicts.map((c) => [c.entity, c.fields.map((f) => [f.field, f.local, f.incoming])])).toEqual([
        ['Prose', [['text', 'Words rewritten here.', undefined]]],
      ])
      await load.apply('merge', 'local')
      expect((await proseOf('ev-1')).map((t) => t.text)).toEqual(['Words rewritten here.'])
      await load.apply('merge', 'incoming')
      expect(await proseOf('ev-1')).toEqual([])
    })
  })

  // ── Found in the third review (#814) ───────────────────────────────────────

  it('two first drafts are asked about even when one device’s clock runs behind, and the choice is honoured (#814 review)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => {
      const now = clock
      clock -= 60_000
      await setSceneText(W, 'ev-1', 'A’s first draft.')
      clock = now
      tick()
      expect(await look(a)).toBe('saved')
    })
    tick()
    await on(b, async () => {
      await setSceneText(W, 'ev-1', 'B’s first draft.')
      const load = await previewSyncFile(W, (await readSyncCopy(b.binding, place.transport))!.text, await syncBase(b.binding))
      expect(load.preview.conflicts.map((c) => [c.entity, c.fields.map((f) => [f.field, f.local, f.incoming])])).toEqual([
        ['Prose', [['text', 'B’s first draft.', 'A’s first draft.']]],
      ])
      await load.apply('merge', 'incoming')
      expect((await proseOf('ev-1')).map((t) => t.text)).toEqual(['A’s first draft.'])
    })
  })

  it('once two first drafts are settled, the devices agree and stop sending the file back and forth (#814 review)', async () => {
    const { a, b } = await twoDevices()
    tick()
    await on(a, async () => { await setSceneText(W, 'ev-1', 'A’s first draft.'); tick(); expect(await look(a)).toBe('saved') })
    tick()
    await on(b, async () => {
      await setSceneText(W, 'ev-1', 'B’s first draft.')
      const copy = (await readSyncCopy(b.binding, place.transport))!
      const load = await previewSyncFile(W, copy.text, await syncBase(b.binding))
      await load.apply('merge', 'local')
      b.binding = await markPulled(W, b.binding, { kept: await mergeKept(W, load.read()), pulled: copy }, place.transport)
      tick()
      expect(await look(b)).toBe('saved')
    })
    tick()
    await on(a, async () => {
      expect(await look(a)).toBe('pulled')
      expect((await proseOf('ev-1')).map((t) => t.text)).toEqual(['B’s first draft.'])
      tick()
      expect(await look(a)).toBe('in-sync')
    })
    tick()
    await on(b, async () => { expect(await look(b)).toBe('in-sync') })
    // One id for the scene's prose, the same on both.
    const ids = async (d: Device) => on(d, async () => (await proseOf('ev-1')).map((t) => t.id))
    expect(await ids(a)).toEqual(await ids(b))
    // Eight device boots over a real folder: longer than the default five seconds when the suite is busy.
  }, 20_000)

  it('a prose edit is seen whatever else fails to be written beside it (#814 review)', async () => {
    const { b } = await twoDevicesWithProse({ 'ev-1': 'The ferry left.' })
    tick()
    await on(b, async () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
      await setSceneText(W, 'ev-1', 'The ferry left at noon.')
      setItem.mockRestore()
      expect(await stateOf(b)).toBe('local-ahead')
      expect(await look(b)).toBe('saved')
    })
    expect(JSON.parse(place.read(FILE)).sceneTexts[0].text).toBe('The ferry left at noon.')
  })

  it('a prose edit that keeps the text’s length, and its time, is still seen (#814 review)', async () => {
    const { b } = await twoDevicesWithProse({ 'ev-1': 'The ferry left at noon.' })
    await on(b, async () => {
      // Written without moving the clock: the same length, the same time — only the words differ.
      await setSceneText(W, 'ev-1', 'The ferry left at dawn.')
      expect(await stateOf(b)).toBe('local-ahead')
      expect(await look(b)).toBe('saved')
    })
    expect(JSON.parse(place.read(FILE)).sceneTexts[0].text).toBe('The ferry left at dawn.')
  })
})
