import { describe, it, expect, beforeEach } from 'vitest'
import { dropboxTransport, headerJson, listDropboxWorlds } from '@/lib/transports/dropbox'
import { DropboxSignedOut } from '@/lib/dropbox'
import { SyncRevConflict } from '@/lib/syncTransport'
import { FakeDropbox } from '@/test/fakeDropbox'

/**
 * The Dropbox transport against Dropbox's API held in memory (#810): what the
 * shared contract in `syncTransport.test.ts` does not reach — a refused token,
 * a listing in pages, a name that is not ASCII, the worlds a phone may open.
 */

let d: FakeDropbox
/** The token the app holds, and how often it asked for a new one. */
let held: string
let refreshed: number
const token = async (fresh?: boolean) => {
  if (fresh) { refreshed++; held = d.accessToken }
  return held
}

beforeEach(() => {
  d = new FakeDropbox()
  held = d.accessToken
  refreshed = 0
})

describe('a token Dropbox refuses', () => {
  it('is refreshed once, and the request made again', async () => {
    const t = dropboxTransport(token, d.fetch)
    await t.writeText('Thaw.pwk', 'one')
    d.accessToken = 'access-new'
    expect((await t.readText('Thaw.pwk'))!.text).toBe('one')
    expect(refreshed).toBe(1)
    expect(d.calls.filter((c) => c.startsWith('401'))).toHaveLength(1)
  })

  it('refused again after a refresh means the account is to be connected again', async () => {
    const t = dropboxTransport(async () => 'never-valid', d.fetch)
    await expect(t.readMeta('Thaw.pwk')).rejects.toBeInstanceOf(DropboxSignedOut)
  })
})

describe('writing', () => {
  it('writes over a file only at the rev expected, and refuses, writing nothing, at any other', async () => {
    const t = dropboxTransport(token, d.fetch)
    const first = await t.writeText('Thaw.pwk', 'mine')
    d.put('/Thaw.pwk', 'another device’s')
    await expect(t.writeText('Thaw.pwk', 'mine again', { expectedRev: first.rev })).rejects.toBeInstanceOf(SyncRevConflict)
    expect(d.text('/Thaw.pwk')).toBe('another device’s')
  })

  /*
    Dropbox, asked without strict_conflict, lets these two through: an update
    of a file since deleted writes it again, and an update at a stale rev of
    content already there is no conflict. Either way the write a sync makes
    on the strength of what it last read goes ahead when it should not
    (#815 review).
  */
  it('refuses an update of a file deleted since it was read', async () => {
    const t = dropboxTransport(token, d.fetch)
    const first = await t.writeText('Thaw.pwk', 'mine')
    d.files.delete('/thaw.pwk')
    await expect(t.writeText('Thaw.pwk', 'mine again', { expectedRev: first.rev })).rejects.toBeInstanceOf(SyncRevConflict)
    expect(d.text('/Thaw.pwk')).toBeNull()
  })

  it('refuses an update at a stale rev even where the file holds the same text', async () => {
    const t = dropboxTransport(token, d.fetch)
    const first = await t.writeText('Thaw.pwk', 'same')
    const theirs = d.put('/Thaw.pwk', 'same')
    await expect(t.writeText('Thaw.pwk', 'same', { expectedRev: first.rev })).rejects.toBeInstanceOf(SyncRevConflict)
    expect(d.files.get('/thaw.pwk')!.rev).toBe(theirs.rev)
  })

  it('sends a name that is not ASCII in the header escaped, as Dropbox asks, and reads it back', async () => {
    expect(headerJson({ path: '/Château d’If.pwk' })).toBe('{"path":"/Ch\\u00e2teau d\\u2019If.pwk"}')
    const t = dropboxTransport(token, d.fetch)
    await t.writeText('Château d’If.pwk', 'text')
    expect((await t.readText('Château d’If.pwk'))!.text).toBe('text')
    expect(d.text('/Château d’If.pwk')).toBe('text')
  })
})

describe('reading', () => {
  it('refuses a file whose version Dropbox did not say, rather than read it as no version', async () => {
    const t = dropboxTransport(token, d.fetch)
    await t.writeText('Thaw.pwk', 'one')
    const noResult: typeof fetch = async (input, init) => {
      const res = await d.fetch(input, init)
      const headers = new Headers(res.headers)
      headers.delete('Dropbox-API-Result')
      return new Response(res.body, { status: res.status, headers })
    }
    await expect(dropboxTransport(token, noResult).readText('Thaw.pwk')).rejects.toThrow(/without saying which version/)
    // And with it, it is read.
    expect((await t.readText('Thaw.pwk'))!.meta.rev).toBe(d.files.get('/thaw.pwk')!.rev)
  })
})

describe('pictures', () => {
  it('lists every picture across pages, with its size', async () => {
    d.pageSize = 2
    for (const h of ['a', 'b', 'c', 'd', 'e']) d.put(`/blobs/${h}`, h.repeat(3))
    const t = dropboxTransport(token, d.fetch)
    expect(await t.listBlobs()).toEqual(new Map(['a', 'b', 'c', 'd', 'e'].map((h) => [h, 3])))
    expect(d.calls.filter((c) => c.startsWith('files/list_folder/continue'))).toHaveLength(2)
  })

  it('has none to list before the first is written', async () => {
    expect(await dropboxTransport(token, d.fetch).listBlobs()).toEqual(new Map())
  })
})

describe('the worlds in the app folder', () => {
  it('lists each world’s file, newest first, leaving out side copies and pictures', async () => {
    let now = Date.parse('2026-12-01T10:00:00Z')
    d.now = () => now
    d.put('/Thaw.pwk', '{}')
    now += 60_000
    d.put('/The_Salt_Books_series.pwk', '{}')
    d.put('/Thaw (conflict copy 2026-12-01 1001).pwk', '{}')
    d.put('/Thaw (this device before loading 2026-12-01 1001).pwk', '{}')
    // The Dropbox desktop app's copy of a file two machines changed at once.
    d.put('/Thaw (Ana’s conflicted copy 2026-12-01).pwk', '{}')
    d.put('/Thaw (Ana’s conflicted copy).pwk', '{}')
    d.put('/notes.txt', 'x')
    d.put('/blobs/abc', 'x')
    expect((await listDropboxWorlds(token, d.fetch)).map((w) => w.name)).toEqual(['The_Salt_Books_series.pwk', 'Thaw.pwk'])
  })

  it('reads every page, and refreshes a token refused once', async () => {
    d.pageSize = 2
    for (const n of ['A', 'B', 'C', 'D', 'E']) d.put(`/${n}.pwk`, '{}')
    d.accessToken = 'access-new'
    expect((await listDropboxWorlds(token, d.fetch)).map((w) => w.name).sort()).toEqual(['A.pwk', 'B.pwk', 'C.pwk', 'D.pwk', 'E.pwk'])
    expect(refreshed).toBe(1)
    expect(d.calls.filter((c) => c.startsWith('files/list_folder/continue'))).toHaveLength(2)
  })

  it('refused again after a refresh means the account is to be connected again', async () => {
    await expect(listDropboxWorlds(async () => 'never-valid', d.fetch)).rejects.toBeInstanceOf(DropboxSignedOut)
  })
})
