import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '@/db/database'
import { applyWorldImport, serializeWorldForSync, type BlobExport } from '@/lib/exportImport'
import {
  blobManifest, blobToBase64, diffBlobs, hydrateSyncFile, isListed, MissingPictures, sha256Hex,
  type PictureSources, type StoredBlob,
} from '@/lib/blobSync'
import { MemoryTransport } from '@/test/memoryTransport'
import { bindFolder, readFolderSyncState } from '@/features/worlds/folderSyncRunner'
import { clearFolderBinding, loadFolderBinding } from '@/lib/folderSync'
import { FakeFolder } from '@/test/fakeFolder'

/**
 * A synced copy's pictures kept apart from its text (#807): listed by hash in
 * the `.pwk`, kept once under `blobs/`, and put back inline before an import
 * reads the file.
 *
 * Picture bytes do not survive `fake-indexeddb` (a Blob comes back as `{}`, see
 * `saveImageLocally.test.ts`), so the bytes here travel through the pure
 * functions and a place in memory; the whole trip through the app, with real
 * IndexedDB, is `e2e/folderSyncPictures.spec.ts`.
 */

const png = (...b: number[]) => new Blob([new Uint8Array(b)], { type: 'image/png' })
const stored = (id: string, data: Blob, over: Partial<StoredBlob> = {}): StoredBlob =>
  ({ id, worldId: 'w', mimeType: data.type || 'image/png', data, createdAt: 1, ...over })

/** What a picture's entry in a backup holds, for comparison with one put back. */
const inline = async (b: StoredBlob): Promise<BlobExport> =>
  ({ id: b.id, worldId: b.worldId, mimeType: b.mimeType, dataBase64: await blobToBase64(b.data!), createdAt: b.createdAt })

const nowhere: PictureSources = { local: async () => null, remote: async () => null }

describe('a picture’s hash', () => {
  it('is the SHA-256 of its bytes, in lowercase hex', async () => {
    // The standard test vector for "abc".
    expect(await sha256Hex(new Blob(['abc']))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('the manifest a synced copy lists', () => {
  it('lists an uploaded picture by hash, carries no bytes, and keeps its bytes to write under that hash', async () => {
    const map = stored('map', png(1, 2, 3))
    const { entries, files } = await blobManifest([map])
    const sha256 = await sha256Hex(map.data!)
    expect(entries).toEqual([{ id: 'map', worldId: 'w', mimeType: 'image/png', sha256, createdAt: 1 }])
    expect(entries[0].dataBase64).toBeUndefined()
    expect(isListed(entries[0])).toBe(true)
    expect([...files.keys()]).toEqual([sha256])
    expect(files.get(sha256)!.data).toBe(map.data)
  })

  it('keeps a linked picture’s URL, which is not listed and has no file to keep', async () => {
    const { entries, files } = await blobManifest([{ id: 'l', worldId: 'w', mimeType: 'image/jpeg', url: 'https://example.org/a.jpg', createdAt: 1 }])
    expect(entries).toEqual([{ id: 'l', worldId: 'w', mimeType: 'image/jpeg', url: 'https://example.org/a.jpg', createdAt: 1 }])
    expect(isListed(entries[0])).toBe(false)
    expect(files.size).toBe(0)
  })

  it('keeps one file for two pictures with the same bytes', async () => {
    const { entries, files } = await blobManifest([stored('a', png(7, 7)), stored('b', png(7, 7)), stored('c', png(8))])
    expect(entries.map((e) => e.sha256)).toEqual([entries[0].sha256, entries[0].sha256, expect.any(String)])
    expect(entries[2].sha256).not.toBe(entries[0].sha256)
    expect(files.size).toBe(2)
  })

  it('writes a picture with no bytes as a backup does, empty and not listed', async () => {
    const { entries, files } = await blobManifest([{ id: 'x', worldId: 'w', mimeType: 'image/png', createdAt: 1 }])
    expect(entries).toEqual([{ id: 'x', worldId: 'w', mimeType: 'image/png', dataBase64: '', createdAt: 1 }])
    expect(isListed(entries[0])).toBe(false)
    expect(files.size).toBe(0)
  })
})

describe('what has to travel', () => {
  it('uploads what is held here and not there, and downloads what is there and not here', () => {
    expect(diffBlobs(['b', 'a', 'c'], ['c', 'd'])).toEqual({ toUpload: ['a', 'b'], toDownload: ['d'] })
  })

  it('has nothing to move when both hold the same', () => {
    expect(diffBlobs(['a', 'b'], new Set(['b', 'a']))).toEqual({ toUpload: [], toDownload: [] })
  })
})

describe('putting a synced copy’s pictures back', () => {
  async function syncedCopy(pictures: StoredBlob[]) {
    const { entries, files } = await blobManifest(pictures)
    const place = new MemoryTransport()
    for (const [sha256, f] of files) await place.writeBlob(sha256, f.data)
    return { text: JSON.stringify({ version: 25, world: { id: 'w' }, blobs: entries }), place }
  }

  it('gives back a copy with nothing listed exactly as it was', async () => {
    const text = JSON.stringify({ version: 24, world: { id: 'w' }, blobs: [{ id: 'x', worldId: 'w', mimeType: 'image/png', dataBase64: 'AQID', createdAt: 1 }] })
    expect(await hydrateSyncFile(text, nowhere)).toBe(text)
    expect(await hydrateSyncFile('not json', nowhere)).toBe('not json')
  })

  it('round-trips: each picture comes back as a backup carries it, with no hash left in the entry', async () => {
    const map = stored('map', png(1, 2, 3, 4))
    const face = stored('face', png(9, 8), { mimeType: 'image/jpeg' })
    const linked: StoredBlob = { id: 'l', worldId: 'w', mimeType: 'image/jpeg', url: 'https://example.org/a.jpg', createdAt: 1 }
    const { text, place } = await syncedCopy([map, face, linked])
    const back = JSON.parse(await hydrateSyncFile(text, { local: async () => null, remote: (h) => place.readBlob(h) }))
    expect(back.blobs).toEqual([await inline(map), await inline(face), { id: 'l', worldId: 'w', mimeType: 'image/jpeg', url: 'https://example.org/a.jpg', createdAt: 1 }])
    expect(back.world).toEqual({ id: 'w' })
  })

  it('takes a picture this device holds, the same bytes, rather than reading it from the place', async () => {
    const map = stored('map', png(1, 2, 3))
    const { text } = await syncedCopy([map])
    const reads: string[] = []
    const back = JSON.parse(await hydrateSyncFile(text, {
      local: async (id) => (id === 'map' ? png(1, 2, 3) : null),
      remote: async (h) => { reads.push(h); return null },
    }))
    expect(reads).toEqual([])
    expect(back.blobs).toEqual([await inline(map)])
  })

  it('reads from the place a picture this device holds different bytes for, under the same id', async () => {
    const map = stored('map', png(1, 2, 3))
    const { text, place } = await syncedCopy([map])
    const back = JSON.parse(await hydrateSyncFile(text, { local: async () => png(5, 5, 5), remote: (h) => place.readBlob(h) }))
    expect(back.blobs).toEqual([await inline(map)])
  })

  it('refuses, naming how many, when a picture has not reached the place', async () => {
    const { text } = await syncedCopy([stored('a', png(1)), stored('b', png(2)), stored('c', png(2))])
    const error = await hydrateSyncFile(text, nowhere).catch((e) => e)
    expect(error).toBeInstanceOf(MissingPictures)
    // Three entries name two files: both are missing, and all three entries go without.
    expect(error.count).toBe(3)
    expect(error.message).toMatch(/^3 pictures this copy names have not reached the folder yet/)
  })

  it('refuses a picture whose bytes at the place do not match its hash, as one still being written would not', async () => {
    const map = stored('map', png(1, 2, 3))
    const { text } = await syncedCopy([map])
    const error = await hydrateSyncFile(text, { local: async () => null, remote: async () => png(1, 2) }).catch((e) => e)
    expect(error).toBeInstanceOf(MissingPictures)
    expect(error.message).toMatch(/^One picture this copy names has not reached the folder yet/)
  })
})

describe('a synced copy imported without its blobs folder', () => {
  const W = 'w-pics'

  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    await db.worlds.put({ id: W, name: 'Pictures', description: '', coverImageId: null, theme: null, continuityStaleThreshold: 5, createdAt: 1, updatedAt: 1 } as never)
  })

  it('keeps this device’s picture of a listed id, writes nothing for one it lacks, and still replaces the rest', async () => {
    // Linked pictures, since their URLs survive fake-indexeddb where bytes do not.
    await db.blobs.bulkPut([
      { id: 'listed-here', worldId: W, mimeType: 'image/png', url: 'https://example.org/here.png', createdAt: 1 },
      { id: 'not-in-file', worldId: W, mimeType: 'image/png', url: 'https://example.org/gone.png', createdAt: 1 },
    ])
    const file = JSON.parse(await serializeWorldForSync(W))
    file.blobs = [
      { id: 'listed-here', worldId: W, mimeType: 'image/png', sha256: 'a'.repeat(64), createdAt: 1 },
      { id: 'listed-elsewhere', worldId: W, mimeType: 'image/png', sha256: 'b'.repeat(64), createdAt: 1 },
    ]
    await applyWorldImport(file, 'replace')
    expect((await db.blobs.get('listed-here'))?.url).toBe('https://example.org/here.png')
    expect(await db.blobs.get('listed-elsewhere')).toBeUndefined()
    // A picture the file does not name is still replaced away, as a backup's import always has.
    expect(await db.blobs.get('not-in-file')).toBeUndefined()
  })
})

describe('choosing a folder whose copy names a picture that has not arrived', () => {
  const W = 'w-arriving'

  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    await clearFolderBinding(W)
    await db.worlds.put({ id: W, name: 'Arriving', description: '', coverImageId: null, theme: null, continuityStaleThreshold: 5, createdAt: 1, updatedAt: 1 } as never)
  })

  it('is a newer copy in the folder, not an error, and not up to date', async () => {
    const place = new MemoryTransport()
    const file = JSON.parse(await serializeWorldForSync(W))
    // The same world as here, and one picture listed whose file is not in the place yet.
    await place.writeText('Arriving.pwk', JSON.stringify({ ...file, blobs: [{ id: 'p', worldId: W, mimeType: 'image/png', sha256: 'c'.repeat(64), createdAt: 1 }] }))
    const found = await bindFolder(W, new FakeFolder().handle, 'Arriving.pwk', place)
    expect(found.found).toBe('differs')
    expect((await readFolderSyncState(W, (await loadFolderBinding(W))!, place)).state).toBe('remote-ahead')

    // The same file with nothing listed is this device's copy: up to date.
    await clearFolderBinding(W)
    await place.writeText('Arriving.pwk', JSON.stringify(file))
    expect((await bindFolder(W, new FakeFolder().handle, 'Arriving.pwk', place)).found).toBe('same')
  })
})
