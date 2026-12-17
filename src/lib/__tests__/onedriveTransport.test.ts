import { describe, it, expect, beforeEach } from 'vitest'
import { onedriveTransport, checkOneDrive, listOneDriveWorlds, GRAPH } from '@/lib/transports/onedrive'
import { OneDriveSignedOut } from '@/lib/onedrive'
import { SyncRevConflict } from '@/lib/syncTransport'
import { FakeOneDrive, DOWNLOAD_HOST } from '@/test/fakeOneDrive'

/**
 * OneDrive's app folder through Microsoft Graph, against one held in memory:
 * what the shared contract in `syncTransport.test.ts` does not reach — a
 * refused token, the download host, a file written while it is read, the
 * pictures folder, the guard check, the worlds a phone may open.
 */

let o: FakeOneDrive
let held: string
let refreshed: number
const token = async (fresh?: boolean) => {
  if (fresh) { refreshed++; held = o.accessToken }
  return held
}
const noWait = async () => {}

beforeEach(() => {
  o = new FakeOneDrive()
  held = o.accessToken
  refreshed = 0
})

describe('a token Graph refuses', () => {
  it('is refreshed once, and the request made again', async () => {
    const t = onedriveTransport(token, o.fetch, noWait)
    await t.writeText('Thaw.pwk', 'one')
    o.accessToken = 'access-new'
    expect((await t.readText('Thaw.pwk'))!.text).toBe('one')
    expect(refreshed).toBe(1)
  })

  it('refused again after a refresh means the connection has ended', async () => {
    await expect(onedriveTransport(async () => 'never-valid', o.fetch, noWait).readMeta('Thaw.pwk')).rejects.toBeInstanceOf(OneDriveSignedOut)
  })
})

describe('writing', () => {
  it('writes over a file only at the eTag expected, and refuses, writing nothing, at any other', async () => {
    const t = onedriveTransport(token, o.fetch, noWait)
    const first = await t.writeText('Thaw.pwk', 'mine')
    expect(first.rev).toBe(o.files.get('Thaw.pwk')!.eTag)
    o.put('Thaw.pwk', 'another device’s')
    await expect(t.writeText('Thaw.pwk', 'mine again', { expectedRev: first.rev })).rejects.toBeInstanceOf(SyncRevConflict)
    expect(o.text('Thaw.pwk')).toBe('another device’s')
  })

  it('writes a file only where there is none, when asked to, and refuses where another device made one', async () => {
    const t = onedriveTransport(token, o.fetch, noWait)
    await t.writeText('New.pwk', 'first', { expectAbsent: true })
    await expect(t.writeText('New.pwk', 'second', { expectAbsent: true })).rejects.toBeInstanceOf(SyncRevConflict)
    expect(o.text('New.pwk')).toBe('first')
  })

  it('makes blobs/ once before the first picture, and finds it there on another device', async () => {
    const t = onedriveTransport(token, o.fetch, noWait)
    await t.writeBlob('aa', new Blob([new Uint8Array([1, 2, 3])]))
    await t.writeBlob('bb', new Blob([new Uint8Array([4])]))
    expect(o.calls.filter((c) => c.startsWith('POST'))).toEqual(['POST //children'])
    expect(await t.listBlobs()).toEqual(new Map([['aa', 3], ['bb', 1]]))
    await onedriveTransport(token, o.fetch, noWait).writeBlob('cc', new Blob([new Uint8Array([5])]))
    expect(o.text('blobs/cc')).not.toBeNull()
  })

  it('refuses a write at an empty rev, which can name no version', async () => {
    const t = onedriveTransport(token, o.fetch, noWait)
    await t.writeText('Thaw.pwk', 'mine')
    await expect(t.writeText('Thaw.pwk', 'again', { expectedRev: '' })).rejects.toBeInstanceOf(SyncRevConflict)
    expect(o.text('Thaw.pwk')).toBe('mine')
  })

  it('makes blobs/ again after a first attempt that failed', async () => {
    let failed = false
    const once: typeof fetch = async (input, init = {}) => {
      if (!failed && init.method === 'POST') { failed = true; return new Response('{}', { status: 500 }) }
      return o.fetch(input, init)
    }
    const t = onedriveTransport(token, once, noWait)
    await expect(t.writeBlob('aa', new Blob([new Uint8Array([1])]))).rejects.toThrow(/pictures folder/)
    await t.writeBlob('aa', new Blob([new Uint8Array([1])]))
    expect(o.text('blobs/aa')).not.toBeNull()
  })

  it('waits once where Graph asks it to slow down, for as long as it says', async () => {
    o.throttleNext = 1
    const waits: number[] = []
    const t = onedriveTransport(token, o.fetch, async (ms) => { waits.push(ms) })
    await t.writeText('Thaw.pwk', 'mine')
    expect(waits).toEqual([2000])
    expect(o.text('Thaw.pwk')).toBe('mine')
  })

  it('reads and writes a name that is not ASCII', async () => {
    const t = onedriveTransport(token, o.fetch, noWait)
    await t.writeText('Château d’If.pwk', 'text')
    expect(o.text('Château d’If.pwk')).toBe('text')
    expect((await t.readText('Château d’If.pwk'))!.text).toBe('text')
  })
})

describe('reading', () => {
  it('reads from the download address, with no token sent there', async () => {
    o.put('Thaw.pwk', 'text')
    const sent: Array<{ url: string; auth?: string }> = []
    const watched: typeof fetch = async (input, init = {}) => {
      sent.push({ url: String(input), auth: (init.headers as Record<string, string> | undefined)?.Authorization })
      return o.fetch(input, init)
    }
    expect((await onedriveTransport(token, watched, noWait).readText('Thaw.pwk'))!.text).toBe('text')
    const download = sent.find((s) => s.url.startsWith(DOWNLOAD_HOST))
    expect(download).toBeDefined()
    expect(download!.auth).toBeUndefined()
  })

  it('reads again where the file changed between its item and its download, so the text and its rev agree', async () => {
    o.put('Thaw.pwk', 'first')
    let changed = false
    const racing: typeof fetch = async (input, init) => {
      const res = await o.fetch(input, init)
      if (!changed && String(input).startsWith(DOWNLOAD_HOST)) { changed = true; o.put('Thaw.pwk', 'second') }
      return res
    }
    const waits: number[] = []
    const got = await onedriveTransport(token, racing, async (ms) => { waits.push(ms) }).readText('Thaw.pwk')
    expect(got!.text).toBe('second')
    expect(got!.meta.rev).toBe(o.files.get('Thaw.pwk')!.eTag)
    expect(waits).toEqual([400])
  })

  it('reads again where the download address had nothing, as one that expired', async () => {
    o.put('Thaw.pwk', 'text')
    let gone = false
    const expired: typeof fetch = async (input, init) => {
      if (!gone && String(input).startsWith(DOWNLOAD_HOST)) { gone = true; return new Response(null, { status: 404 }) }
      return o.fetch(input, init)
    }
    expect((await onedriveTransport(token, expired, noWait).readText('Thaw.pwk'))!.text).toBe('text')
  })

  it('says so where the download address does not let the page read the file', async () => {
    o.put('Thaw.pwk', 'text')
    const blocked: typeof fetch = async (input, init) => {
      if (String(input).startsWith(DOWNLOAD_HOST)) throw new TypeError('Failed to fetch')
      return o.fetch(input, init)
    }
    await expect(onedriveTransport(token, blocked, noWait).readText('Thaw.pwk')).rejects.toThrow(/download address did not let this page read/)
  })

  it('has nothing where there is no file, and no pictures before the first', async () => {
    const t = onedriveTransport(token, o.fetch, noWait)
    expect(await t.readText('Thaw.pwk')).toBeNull()
    expect(await t.readMeta('Thaw.pwk')).toBeNull()
    expect(await t.listBlobs()).toEqual(new Map())
    expect(await t.readBlob('aa')).toBeNull()
  })

  it('lists pictures across pages', async () => {
    o.pageSize = 2
    for (const h of ['a', 'b', 'c', 'd', 'e']) o.put(`blobs/${h}`, h.repeat(3))
    expect(await onedriveTransport(token, o.fetch, noWait).listBlobs()).toEqual(new Map(['a', 'b', 'c', 'd', 'e'].map((h) => [h, 3])))
  })
})

/*
  If-Match on Graph's simple upload is allowed (measured) but not in
  Microsoft's published contract. So it is tried, both ways, before a world
  is kept in OneDrive; a OneDrive that writes over a newer copy is refused.
*/
/*
  Microsoft makes the app folder when it is first looked at, and refuses a
  write into it before then. Measured on a real OneDrive: Keep in OneDrive as a
  new account's first act failed with "404: itemNotFound".
*/
describe('a OneDrive whose app folder is not there yet', () => {
  it('looks at the folder before the first write, so the write lands', async () => {
    expect(o.appFolderMade).toBe(false)
    await checkOneDrive(token, o.fetch)
    const firstPut = o.calls.findIndex((c) => c.startsWith('PUT'))
    expect(o.calls.slice(0, firstPut)).toContain('GET /')
    expect(o.text('.kathala-check')).toMatch(/Kathala checks/)
  })

  it('makes it once, however many writes follow', async () => {
    const t = onedriveTransport(token, o.fetch, noWait)
    await t.writeText('Thaw.pwk', 'one')
    await t.writeBlob('aa', new Blob([new Uint8Array([1])]))
    await t.writeText('Thaw.pwk', 'two')
    expect(o.calls.filter((c) => c === 'GET /')).toHaveLength(1)
  })

  // Measured on a real OneDrive: the first picture of a Keep failed with
  // "could not make the pictures folder (400: invalidRequest)".
  it('makes the pictures folder through the app folder’s id, where a real OneDrive refuses it through special/approot', async () => {
    const t = onedriveTransport(token, o.fetch, noWait)
    await t.writeBlob('aa', new Blob([new Uint8Array([1])]))
    expect(o.folders.has('blobs')).toBe(true)
    expect(o.files.get('blobs/aa')?.data).toEqual(new Uint8Array([1]))
    expect([...(await t.listBlobs())]).toEqual([['aa', 1]])
  })

  it('takes a pictures folder already there, and reports any other refusal', async () => {
    o.folders.add('blobs')
    o.appFolderMade = true
    await onedriveTransport(token, o.fetch, noWait).writeBlob('bb', new Blob([new Uint8Array([2])]))
    expect(o.files.has('blobs/bb')).toBe(true)
    const refuses: typeof fetch = async (input, init) => (init?.method === 'POST' ? new Response('{"error":{"code":"accessDenied"}}', { status: 403 }) : o.fetch(input, init))
    await expect(onedriveTransport(token, refuses, noWait).writeBlob('cc', new Blob([new Uint8Array([3])]))).rejects.toThrow(/could not make the pictures folder \(403/)
  })

  it('says so where the account will not have one', async () => {
    const none: typeof fetch = async (input, init) => (String(input) === GRAPH ? new Response('{"error":{"code":"itemNotFound"}}', { status: 404 }) : o.fetch(input, init))
    await expect(onedriveTransport(token, none, noWait).writeText('Thaw.pwk', 'x')).rejects.toThrow(/would not make Kathala’s folder in this account/)
  })
})

describe('the guard check', () => {
  it('passes a OneDrive that refuses a stale write and lets a current one through', async () => {
    await expect(checkOneDrive(token, o.fetch)).resolves.toBeUndefined()
    expect(o.text('.kathala-check')).toMatch(/Kathala checks/)
  })

  it('refuses a OneDrive that writes over a newer copy', async () => {
    o.honoursIfMatch = false
    await expect(checkOneDrive(token, o.fetch)).rejects.toThrow(/did not refuse a write over a newer copy/)
  })

  // Each of the three guards on its own, each said for what it failed to do (#817 review).
  it('refuses a OneDrive that refuses a write even at the file’s own version, as every save would conflict', async () => {
    o.refusesEveryIfMatch = true
    await expect(checkOneDrive(token, o.fetch)).rejects.toThrow(/refused a write at the file’s own version/)
  })

  it('refuses a OneDrive that makes a new file over one already there', async () => {
    o.honoursConflictFail = false
    await expect(checkOneDrive(token, o.fetch)).rejects.toThrow(/did not refuse a new file where one was already there/)
  })
})

describe('the worlds in the app folder', () => {
  it('lists each world’s file, newest first, across pages, leaving out side copies, the check file and pictures', async () => {
    let now = Date.parse('2026-12-01T10:00:00Z')
    o.now = () => now
    o.pageSize = 2
    o.put('Thaw.pwk', '{}')
    now += 60_000
    o.put('The_Salt_Books_series.pwk', '{}')
    o.put('Thaw (conflict copy 2026-12-01 1001).pwk', '{}')
    o.put('Thaw (this device before loading 2026-12-01 1001).pwk', '{}')
    o.put('.kathala-check', 'x')
    o.put('blobs/abc', 'x')
    expect((await listOneDriveWorlds(token, o.fetch)).map((w) => w.name)).toEqual(['The_Salt_Books_series.pwk', 'Thaw.pwk'])
  })

  it('has no worlds where the app folder is not there yet', async () => {
    const none: typeof fetch = async (input, init) => (String(input).includes('/children') ? new Response('{}', { status: 404 }) : o.fetch(input, init))
    expect(await listOneDriveWorlds(token, none)).toEqual([])
  })

  it('refreshes a token refused once, and is signed out where refused again', async () => {
    o.put('Thaw.pwk', '{}')
    o.accessToken = 'access-new'
    expect((await listOneDriveWorlds(token, o.fetch)).map((w) => w.name)).toEqual(['Thaw.pwk'])
    expect(refreshed).toBe(1)
    await expect(listOneDriveWorlds(async () => 'never-valid', o.fetch)).rejects.toBeInstanceOf(OneDriveSignedOut)
  })
})
