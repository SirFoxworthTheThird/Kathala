import { describe, it, expect, beforeEach } from 'vitest'
import { folderTransport } from '@/lib/transports/folder'
import { BLOB_DIR, SyncRevConflict, type SyncTransport } from '@/lib/syncTransport'
import { FakeFolder, setFolderClock } from '@/test/fakeFolder'
import { MemoryTransport } from '@/test/memoryTransport'
import { FakeDropbox } from '@/test/fakeDropbox'
import { dropboxTransport } from '@/lib/transports/dropbox'
import { FakeWebdav } from '@/test/fakeWebdav'
import { webdavTransport } from '@/lib/transports/webdav'
import { FakeOneDrive } from '@/test/fakeOneDrive'
import { onedriveTransport } from '@/lib/transports/onedrive'

/**
 * The contract every synced place meets (#807), held over the folder transport
 * desktop sync uses and the in-memory place the runner's tests use, so a test
 * passing over one is a test of the other.
 */

let clock = 1_000_000
const tick = (ms = 5_000) => { clock += ms }

const PLACES: Array<{ name: string; make: () => { transport: SyncTransport; folder?: FakeFolder } }> = [
  { name: 'a folder', make: () => { const folder = new FakeFolder(); return { transport: folderTransport(folder.handle), folder } } },
  { name: 'a place in memory', make: () => ({ transport: new MemoryTransport(() => clock) }) },
  {
    name: 'Dropbox',
    make: () => {
      const d = new FakeDropbox()
      d.now = () => clock
      return { transport: dropboxTransport(async () => d.accessToken, d.fetch) }
    },
  },
  {
    name: 'OneDrive',
    make: () => {
      const o = new FakeOneDrive()
      o.now = () => clock
      return { transport: onedriveTransport(async () => o.accessToken, o.fetch, async () => {}) }
    },
  },
  {
    name: 'a WebDAV server',
    make: () => {
      const w = new FakeWebdav()
      w.now = () => clock
      return { transport: webdavTransport(async () => ({ id: 'webdav', url: w.root, username: w.username, password: w.password }), w.fetch) }
    },
  },
]

const bytes = (...b: number[]) => new Blob([new Uint8Array(b)], { type: 'image/png' })
const read = async (b: Blob | null) => (b ? [...new Uint8Array(await b.arrayBuffer())] : null)

beforeEach(() => {
  clock = 1_000_000
  setFolderClock(() => clock)
})

describe.each(PLACES)('a synced place: $name', ({ make }) => {
  let t: SyncTransport
  beforeEach(() => { t = make().transport })

  it('has nothing to read before anything is written', async () => {
    expect(await t.readMeta('World.pwk')).toBeNull()
    expect(await t.readText('World.pwk')).toBeNull()
    expect(await t.listBlobs()).toEqual(new Map())
    expect(await t.readBlob('abc')).toBeNull()
  })

  it('gives back the text written, stamped by the place, and the same meta it then reads', async () => {
    tick()
    const meta = await t.writeText('World.pwk', '{"a":1}')
    expect(meta.modified).toBe(clock)
    expect(await t.readMeta('World.pwk')).toEqual(meta)
    expect(await t.readText('World.pwk')).toEqual({ text: '{"a":1}', meta })
  })

  it('writes when the file is still the version expected, its rev as read', async () => {
    const first = await t.writeText('World.pwk', 'one')
    tick()
    const seen = await t.readMeta('World.pwk')
    expect(seen!.rev).toBe(first.rev)
    await t.writeText('World.pwk', 'two', { expectedRev: seen!.rev })
    expect((await t.readText('World.pwk'))!.text).toBe('two')
  })

  it('refuses a rev that is not the file’s, however near', async () => {
    const first = await t.writeText('World.pwk', 'one')
    await expect(t.writeText('World.pwk', 'two', { expectedRev: `${first.rev}0` })).rejects.toBeInstanceOf(SyncRevConflict)
    expect((await t.readText('World.pwk'))!.text).toBe('one')
  })

  it('writes a file expected absent only while there is none', async () => {
    await t.writeText('World.pwk', 'first', { expectAbsent: true })
    expect((await t.readText('World.pwk'))!.text).toBe('first')
    await expect(t.writeText('World.pwk', 'second', { expectAbsent: true })).rejects.toBeInstanceOf(SyncRevConflict)
    expect((await t.readText('World.pwk'))!.text).toBe('first')
  })

  it('refuses, writing nothing, when the file moved on since the version expected', async () => {
    const first = await t.writeText('World.pwk', 'mine')
    tick()
    await t.writeText('World.pwk', 'another device’s')
    tick()
    await expect(t.writeText('World.pwk', 'mine again', { expectedRev: first.rev })).rejects.toBeInstanceOf(SyncRevConflict)
    expect((await t.readText('World.pwk'))!.text).toBe('another device’s')
  })

  it('refuses when a version was expected and the file is gone', async () => {
    await expect(t.writeText('World.pwk', 'x', { expectedRev: '1000000' })).rejects.toBeInstanceOf(SyncRevConflict)
    expect(await t.readText('World.pwk')).toBeNull()
  })

  it('writes a side file beside the world’s, readable as any file', async () => {
    await t.writeSideFile('World (conflict copy).pwk', 'side')
    expect((await t.readText('World (conflict copy).pwk'))!.text).toBe('side')
    expect(await t.readText('World.pwk')).toBeNull()
  })

  it('keeps pictures by hash, lists them with their sizes, and reads back their bytes', async () => {
    await t.writeBlob('aaa', bytes(1, 2, 3))
    await t.writeBlob('bbb', bytes(4))
    expect(await t.listBlobs()).toEqual(new Map([['aaa', 3], ['bbb', 1]]))
    expect(await read(await t.readBlob('aaa'))).toEqual([1, 2, 3])
    expect(await read(await t.readBlob('bbb'))).toEqual([4])
    expect(await t.readBlob('ccc')).toBeNull()
  })
})

describe('the folder transport', () => {
  it('keeps pictures in a blobs folder, and makes it only to write one', async () => {
    const folder = new FakeFolder()
    const t = folderTransport(folder.handle)
    await t.listBlobs()
    await t.readBlob('aaa')
    expect(folder.dirs.has(BLOB_DIR)).toBe(false)
    await t.writeBlob('aaa', bytes(9))
    expect([...folder.dirs.get(BLOB_DIR)!.files.keys()]).toEqual(['aaa'])
    expect(folder.files.size).toBe(0)
  })
})
