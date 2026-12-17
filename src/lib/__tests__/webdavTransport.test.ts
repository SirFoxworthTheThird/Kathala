import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { webdavTransport, listWebdavWorlds } from '@/lib/transports/webdav'
import {
  WebdavError, WebdavForbidden, WebdavRefused, WEBDAV_ACCOUNT_EVENT, clearWebdavAccount, folderUrl, loadWebdavAccount, parseMultistatus,
  sameFolder, saveWebdavAccount, strongTag, testWebdav, webdavAvailable, type WebdavAccount,
} from '@/lib/webdav'
import { PlaceRefused, SyncRevConflict } from '@/lib/syncTransport'
import { FakeWebdav } from '@/test/fakeWebdav'

/**
 * A WebDAV server of the reader's own (#809), against one held in memory: what
 * the shared contract in `syncTransport.test.ts` does not reach — ETags kept to
 * when writing and reading, `blobs/` made before a picture is put in it, a
 * refused password, a server that does not let the page in, and Test
 * connection.
 */

let w: FakeWebdav
let account: WebdavAccount
const held = async () => account
/** A fetch that does `then` after the request that `when` picks has been answered. */
const after = (when: (url: string, init: RequestInit) => boolean, then: () => void): typeof fetch => {
  let done = false
  return async (input, init = {}) => {
    const res = await w.fetch(input, init)
    if (!done && when(String(input), init)) { done = true; then() }
    return res
  }
}

beforeEach(() => {
  w = new FakeWebdav()
  account = { id: 'webdav', url: w.root, username: w.username, password: w.password }
})

afterEach(() => { vi.restoreAllMocks() })

describe('writing', () => {
  it('writes over a file only at the ETag expected, and refuses, writing nothing, at any other', async () => {
    const t = webdavTransport(held, w.fetch)
    const first = await t.writeText('Thaw.pwk', 'mine')
    expect(first.rev).toBe(w.files.get('Thaw.pwk')!.etag)
    w.put('Thaw.pwk', 'another device’s')
    await expect(t.writeText('Thaw.pwk', 'mine again', { expectedRev: first.rev })).rejects.toBeInstanceOf(SyncRevConflict)
    expect(w.text('Thaw.pwk')).toBe('another device’s')
    await expect(t.writeText('Thaw.pwk', 'new', { expectAbsent: true })).rejects.toBeInstanceOf(SyncRevConflict)
    expect(w.calls.filter((c) => c.startsWith('PUT'))).toHaveLength(3)
  })

  /*
    Where the page cannot read the PUT's ETag — a server that lets the page in
    without exposing it — the rev comes from the listing, but only where it is
    the size just written. Another device writing in between would otherwise
    be recorded as this device's version, and its work never read.
  */
  it('takes the rev from the listing where the response does not say it, but not another device’s written in between', async () => {
    w.etagOnPut = false
    const t = webdavTransport(held, w.fetch)
    expect((await t.writeText('Thaw.pwk', 'mine')).rev).toBe(w.files.get('Thaw.pwk')!.etag)
    const racing = webdavTransport(held, after((url, init) => init.method === 'PUT' && url.endsWith('Thaw.pwk'), () => w.put('Thaw.pwk', 'another device’s, longer')))
    const rev = (await racing.writeText('Thaw.pwk', 'mine again')).rev
    expect(rev).not.toBe(w.files.get('Thaw.pwk')!.etag)
    expect(rev).toBe('')
  })

  it('makes blobs/ once before the first picture, which a server will not make for a PUT', async () => {
    const t = webdavTransport(held, w.fetch)
    await t.writeBlob('aa', new Blob([new Uint8Array([1, 2, 3])]))
    await t.writeBlob('bb', new Blob([new Uint8Array([4])]))
    expect(w.calls.filter((c) => c.startsWith('MKCOL'))).toEqual(['MKCOL blobs'])
    expect(await t.listBlobs()).toEqual(new Map([['aa', 3], ['bb', 1]]))
    // A second device's transport finds blobs/ there already.
    await webdavTransport(held, w.fetch).writeBlob('cc', new Blob([new Uint8Array([5])]))
    expect([...w.files.keys()]).toContain('blobs/cc')
  })

  it('reads and writes a name that is not ASCII', async () => {
    const t = webdavTransport(held, w.fetch)
    await t.writeText('Château d’If.pwk', 'text')
    expect(w.text('Château d’If.pwk')).toBe('text')
    expect((await t.readText('Château d’If.pwk'))!.text).toBe('text')
  })
})

/*
  A server may write one version's ETag in two forms: weak in a header
  (`W/"x"`) and strong in a listing, or weak in the listing for a second
  after a write (Apache). Recorded from the header, the two forms compared as
  two versions, and every edit after went to a conflict copy (#816 review).
*/
describe('one version, written two ways', () => {
  it('records a write’s rev in the form every later look reads, where the response writes it weak', async () => {
    w.putEtagForm = (e) => `W/${e}`
    const t = webdavTransport(held, w.fetch, async () => {})
    const wrote = await t.writeText('Thaw.pwk', 'mine')
    expect(wrote.rev).toBe((await t.readMeta('Thaw.pwk'))!.rev)
    // And a write at it goes ahead: it is the file's version.
    await expect(t.writeText('Thaw.pwk', 'mine again', { expectedRev: wrote.rev })).resolves.toBeTruthy()
  })

  it('reads a listing’s weak tag as the strong one it was written as', async () => {
    const t = webdavTransport(held, w.fetch, async () => {})
    const wrote = await t.writeText('Thaw.pwk', 'mine')
    w.listedEtagForm = (e) => `W/${e}`
    expect((await t.readMeta('Thaw.pwk'))!.rev).toBe(wrote.rev)
    expect(strongTag('W/"e1"')).toBe('"e1"')
    expect(strongTag('e1')).toBe('"e1"')
  })

  it('waits a little more each time a read is refused at the tag it was listed at', async () => {
    w.put('Thaw.pwk', 'x')
    w.honoursIfMatchOnGet = true
    const waits: number[] = []
    let refusals = 2
    const flaky: typeof fetch = async (input, init = {}) => {
      if (init.method === 'GET' && refusals > 0) { refusals--; return new Response(null, { status: 412 }) }
      return w.fetch(input, init)
    }
    expect((await webdavTransport(held, flaky, async (ms) => { waits.push(ms) }).readText('Thaw.pwk'))!.text).toBe('x')
    expect(waits).toEqual([400, 800])
  })
})

describe('reading', () => {
  it('reads the text at the ETag its listing gave, and reads again where the file changed in between', async () => {
    w.put('Thaw.pwk', 'first')
    const t = webdavTransport(held, after((url, init) => init.method === 'PROPFIND' && url.endsWith('Thaw.pwk'), () => w.put('Thaw.pwk', 'second')))
    const got = await t.readText('Thaw.pwk')
    expect(got!.text).toBe('second')
    expect(got!.meta.rev).toBe(w.files.get('Thaw.pwk')!.etag)
    expect(w.calls.filter((c) => c === 'GET Thaw.pwk')).toHaveLength(2)
  })

  it('has nothing where there is no file, and no pictures before the first', async () => {
    const t = webdavTransport(held, w.fetch)
    expect(await t.readText('Thaw.pwk')).toBeNull()
    expect(await t.readMeta('Thaw.pwk')).toBeNull()
    expect(await t.listBlobs()).toEqual(new Map())
    expect(await t.readBlob('aa')).toBeNull()
  })
})

describe('what goes wrong', () => {
  it('a password the server refuses is WebdavRefused, which reads as Backup paused', async () => {
    const t = webdavTransport(async () => ({ ...account, password: 'old' }), w.fetch)
    const e = await t.readMeta('Thaw.pwk').catch((x: unknown) => x)
    expect(e).toBeInstanceOf(WebdavRefused)
    expect(e).toBeInstanceOf(PlaceRefused)
    await expect(webdavTransport(async () => null, w.fetch).readMeta('Thaw.pwk')).rejects.toBeInstanceOf(WebdavRefused)
  })

  /*
    A 403 is this user not being allowed here — a read-only share — not a wrong
    password. Read as one, entering the password again passed Test connection
    and the world paused again (#816 review).
  */
  it('a write the server forbids (403) is WebdavForbidden, paused but not a password', async () => {
    w.forbids = 'writes'
    const e = await webdavTransport(held, w.fetch).writeText('Thaw.pwk', 'x').catch((x: unknown) => x)
    expect(e).toBeInstanceOf(WebdavForbidden)
    expect(e).not.toBeInstanceOf(WebdavRefused)
    expect(e).toBeInstanceOf(PlaceRefused)
    expect((e as Error).message).toMatch(/read-only/)
    // And reading still works where only writes are forbidden.
    expect(await webdavTransport(held, w.fetch).readMeta('Thaw.pwk')).toBeNull()
  })

  it('a server that does not let the page in says so, and an offline device says that instead', async () => {
    const blocked: typeof fetch = async () => { throw new TypeError('Failed to fetch') }
    const e = await webdavTransport(held, blocked).readMeta('Thaw.pwk').catch((x: unknown) => x) as WebdavError
    expect(e.problem).toBe('cors-blocked')
    expect(e.message).toMatch(/CORS/)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect((await webdavTransport(held, blocked).readMeta('Thaw.pwk').catch((x: unknown) => x) as WebdavError).problem).toBe('offline')
  })
})

describe('the worlds in the folder', () => {
  it('lists each world’s file, newest first, leaving out side copies, the check file, pictures and folders', async () => {
    let now = Date.parse('2026-12-01T10:00:00Z')
    w.now = () => now
    w.put('Thaw.pwk', '{}')
    now += 60_000
    w.put('The_Salt_Books_series.pwk', '{}')
    w.put('Thaw (conflict copy 2026-12-01 1001).pwk', '{}')
    w.put('Thaw (this device before loading 2026-12-01 1001).pwk', '{}')
    w.put('.kathala-check', 'x')
    w.put('notes.txt', 'x')
    w.folders.add('blobs')
    w.put('blobs/abc', 'x')
    expect((await listWebdavWorlds(held, w.fetch)).map((x) => x.name)).toEqual(['The_Salt_Books_series.pwk', 'Thaw.pwk'])
    // One name that is not valid percent-encoding loses only itself, not the listing (#816 review).
    const odd: typeof fetch = async (input, init) => {
      const res = await w.fetch(input, init)
      const xml = (await res.text()).replace('</d:multistatus>', '<d:response><d:href>/remote.php/dav/files/ana/Kathala/100%.pwk</d:href><d:propstat><d:prop><d:resourcetype/></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>')
      return new Response(xml, { status: res.status, headers: res.headers })
    }
    expect((await listWebdavWorlds(held, odd)).map((x) => x.name)).toEqual(['The_Salt_Books_series.pwk', 'Thaw.pwk', '100%.pwk'])
    await expect(listWebdavWorlds(async () => ({ ...account, password: 'old' }), w.fetch)).rejects.toBeInstanceOf(WebdavRefused)
  })
})

describe('a multistatus', () => {
  /*
    A server lists the properties it does not have under a 404, as empty
    elements. Read, an empty getcontentlength is a size of 0 — a picture that
    reads as cut short, and is written again on every save.
  */
  it('reads only what a 200 propstat gives, with addresses resolved and names decoded', () => {
    const xml = `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">
      <D:response><D:href>/dav/Kathala/Ch%C3%A2teau.pwk</D:href>
        <D:propstat><D:prop><D:getetag>"x1"</D:getetag><D:getcontentlength>12</D:getcontentlength><D:resourcetype/></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
        <D:propstat><D:prop><D:getlastmodified/><D:getcontentlength/></D:prop><D:status>HTTP/1.1 404 Not Found</D:status></D:propstat>
      </D:response>
      <D:response><D:href>https://dav.example.test/dav/Kathala/blobs/</D:href>
        <D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
      </D:response></D:multistatus>`
    const [file, folder] = parseMultistatus(xml, 'https://dav.example.test/dav/Kathala/')
    expect(file).toMatchObject({ name: 'Château.pwk', etag: '"x1"', size: 12, folder: false, url: 'https://dav.example.test/dav/Kathala/Ch%C3%A2teau.pwk' })
    expect(file.modified).toBeUndefined()
    expect(folder).toMatchObject({ name: 'blobs', folder: true })
  })
})

describe('the same folder', () => {
  it('whatever the host’s case, the path’s escapes or a trailing slash, and not another path', () => {
    const url = 'https://cloud.example.org/remote.php/dav/files/ana/Kath%C3%A1la/'
    expect(sameFolder(url, 'https://Cloud.Example.org/remote.php/dav/files/ana/Kathála')).toBe(true)
    expect(sameFolder(url, 'https://cloud.example.org/remote.php/dav/files/ana/Kath%c3%a1la/')).toBe(true)
    expect(sameFolder(url, 'https://cloud.example.org/remote.php/dav/files/ana/Other/')).toBe(false)
    expect(sameFolder(url, 'https://other.example.org/remote.php/dav/files/ana/Kath%C3%A1la/')).toBe(false)
    expect(sameFolder(url, undefined)).toBe(false)
  })
})

describe('the folder’s address', () => {
  it('ends in a slash, without a query, and is refused where it is not an address or not https', () => {
    expect(folderUrl('https://cloud.example.org/remote.php/dav/files/ana/Kathala')).toBe('https://cloud.example.org/remote.php/dav/files/ana/Kathala/')
    expect(folderUrl(' https://cloud.example.org/dav/?x=1#y ')).toBe('https://cloud.example.org/dav/')
    expect(() => folderUrl('cloud.example.org/dav')).toThrow(/not a web address/)
    expect(() => folderUrl('ftp://cloud.example.org/')).toThrow(/starts with https:\/\//)
    // The app's Content-Security-Policy connects to https: only, and a password over http would cross the network unprotected.
    expect(() => folderUrl('http://nas.local/dav/')).toThrow(/only over https:\/\//)
  })
})

describe('Test connection', () => {
  const asked = () => ({ url: w.root, username: w.username, password: w.password })
  const problem = (p: Promise<unknown>) => p.then(() => 'ok', (e: WebdavError) => e.problem)

  it('passes a server that lets the page in, takes a write and keeps to an ETag', async () => {
    await expect(testWebdav(asked(), w.fetch)).resolves.toBeUndefined()
    expect(w.text('.kathala-check')).toMatch(/Kathala checks/)
  })

  it('says which of the things Kathala needs a server does not do', async () => {
    expect(await problem(testWebdav({ ...asked(), password: 'wrong' }, w.fetch))).toBe('auth-failed')
    expect(await problem(testWebdav({ ...asked(), url: `${w.root}missing/` }, w.fetch))).toBe('not-found')
    w.put('a-file', 'x')
    expect(await problem(testWebdav({ ...asked(), url: `${w.root}a-file` }, w.fetch))).toBe('not-a-folder')
    expect(await problem(testWebdav(asked(), async () => { throw new TypeError('Failed to fetch') }))).toBe('cors-blocked')
    // A server that writes over a file whatever version was asked for.
    w.honoursIfMatch = false
    expect(await problem(testWebdav(asked(), w.fetch))).toBe('no-if-match')
  })

  it('says a server that forbids this user the folder (403) is not a wrong password (#816 review)', async () => {
    w.forbids = 'writes'
    const e = await testWebdav(asked(), w.fetch).catch((x: unknown) => x) as WebdavError
    expect(e.problem).toBe('forbidden')
    expect(e.message).toMatch(/read-only/)
    w.forbids = 'everything'
    expect(await problem(testWebdav(asked(), w.fetch))).toBe('forbidden')
  })

  it('refuses a server that writes a new file over one already there, or reads past a stale version (#816 review)', async () => {
    w.honoursIfNoneMatch = false
    await expect(testWebdav(asked(), w.fetch)).rejects.toThrow(/If-None-Match/)
    w.honoursIfNoneMatch = true
    w.honoursIfMatchOnGet = false
    await expect(testWebdav(asked(), w.fetch)).rejects.toThrow(/when reading/)
    w.honoursIfMatchOnGet = true
    await expect(testWebdav(asked(), w.fetch)).resolves.toBeUndefined()
  })

  it('waits for a tag a server says weakly just after a write, as Apache does for a second', async () => {
    let weak = 2
    w.listedEtagForm = (e) => (weak > 0 ? `W/${e}` : e)
    const waits: number[] = []
    await expect(testWebdav(asked(), w.fetch, async (ms) => { waits.push(ms); weak-- })).resolves.toBeUndefined()
    expect(waits).toEqual([1100, 1100])
  })
})

describe('the account kept here', () => {
  it('is kept, said when it changes, and forgotten', async () => {
    let told = 0
    const count = () => { told++ }
    window.addEventListener(WEBDAV_ACCOUNT_EVENT, count)
    try {
      await saveWebdavAccount(account)
      expect(await loadWebdavAccount()).toEqual(account)
      await clearWebdavAccount()
      expect(await loadWebdavAccount()).toBeNull()
      expect(told).toBe(2)
    } finally {
      window.removeEventListener(WEBDAV_ACCOUNT_EVENT, count)
    }
  })

  it('is offered in a browser, and not in the desktop app', () => {
    expect(webdavAvailable()).toBe(true)
    ;(window as { electronAPI?: unknown }).electronAPI = {}
    try {
      expect(webdavAvailable()).toBe(false)
    } finally {
      delete (window as { electronAPI?: unknown }).electronAPI
    }
  })
})
