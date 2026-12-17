import { BLOB_DIR, SyncRevConflict, type SyncMeta, type SyncTransport } from '@/lib/syncTransport'
import {
  PROPFIND_BODY, WebdavError, WebdavRefused, basicAuth, entryAt, loadWebdavAccount, parseMultistatus, unreachable,
  CHECK_FILE, type DavEntry, type WebdavAccount,
} from '@/lib/webdav'

/**
 * A folder on a WebDAV server (#809). A world is kept there as in a folder —
 * its `.pwk`, and its pictures under `blobs/`.
 *
 * - A file's rev is its ETag, and a write conditional on it is `If-Match`,
 *   which the server checks as it writes: unlike a folder on this machine,
 *   there is no gap between the check and the write. `If-None-Match: *` is a
 *   write only where there is no file.
 * - A file is read at the ETag its listing gave (`GET` with `If-Match`), so
 *   the text and the rev it is recorded at are the same version: a file
 *   written between the two is read again, not recorded at the wrong rev.
 * - Revs are read from the listing (`PROPFIND`), not from response headers:
 *   a page reads a cross-origin response's `ETag` only where the server
 *   exposes it, and a server set up only to let the page in may not.
 * - A refused password is `WebdavRefused`, which reads as *Backup paused*.
 *
 * `account` and `fetchFn` are the tests' to give.
 */

const PROPFIND = (depth: '0' | '1') => ({ method: 'PROPFIND', headers: { Depth: depth, 'Content-Type': 'application/xml; charset=utf-8' }, body: PROPFIND_BODY })

export function webdavTransport(
  account: () => Promise<WebdavAccount | null> = loadWebdavAccount,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): SyncTransport {
  async function call(url: string, init: RequestInit): Promise<Response> {
    const a = await account()
    if (!a) throw new WebdavRefused()
    let res: Response
    try {
      res = await fetchFn(url, { ...init, headers: { ...init.headers, Authorization: basicAuth(a.username, a.password) } })
    } catch {
      throw unreachable()
    }
    if (res.status === 401 || res.status === 403) throw new WebdavRefused()
    return res
  }

  async function urlOf(name: string): Promise<string> {
    const a = await account()
    if (!a) throw new WebdavRefused()
    return a.url + name.split('/').map(encodeURIComponent).join('/')
  }

  async function failed(res: Response, what: string): Promise<never> {
    throw new WebdavError('server', `The server could not ${what} (${res.status}).`)
  }

  /** The file's entry, or null where there is none. */
  async function stat(name: string): Promise<DavEntry | null> {
    const url = await urlOf(name)
    const res = await call(url, PROPFIND('0'))
    if (res.status === 404) return null
    if (res.status !== 207) await failed(res, 'list the folder')
    return entryAt(parseMultistatus(await res.text(), url), url) ?? null
  }

  const metaOf = (e: DavEntry): SyncMeta => ({ modified: e.modified ?? 0, rev: e.etag ?? '' })

  /** Read a file at the version its listing gives, again where it changed in between. */
  async function read(name: string): Promise<{ res: Response; entry: DavEntry } | null> {
    for (let tries = 0; tries < 4; tries++) {
      const entry = await stat(name)
      if (!entry || entry.folder) return null
      if (!entry.etag) throw new WebdavError('no-if-match', 'The server did not say which version of the file it holds (its ETag), so it was not read.')
      const res = await call(await urlOf(name), { method: 'GET', headers: { 'If-Match': entry.etag } })
      if (res.status === 404) return null
      if (res.status === 412) continue
      if (!res.ok) await failed(res, 'read a file')
      return { res, entry }
    }
    throw new WebdavError('conflict', `“${name}” kept changing while it was read. Try again.`)
  }

  async function put(name: string, data: string | Blob, headers: Record<string, string> = {}): Promise<Response> {
    const res = await call(await urlOf(name), { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', ...headers }, body: data })
    if (res.status === 412) throw new SyncRevConflict(name)
    if (res.status === 409) throw new WebdavError('not-found', `The folder for “${name}” is not on the server any more.`)
    if (!res.ok) await failed(res, 'write a file')
    return res
  }

  let blobDir: Promise<void> | null = null
  /** `blobs/`, made once where it is not there yet: a PUT does not make the folders above it. */
  function ensureBlobDir(): Promise<void> {
    blobDir ??= (async () => {
      const res = await call(await urlOf(`${BLOB_DIR}/`), { method: 'MKCOL' })
      // 405: it is there already.
      if (!res.ok && res.status !== 405) await failed(res, 'make the pictures folder')
    })().catch((e: unknown) => { blobDir = null; throw e })
    return blobDir
  }

  return {
    kind: 'webdav',

    async readMeta(name) {
      const e = await stat(name)
      return e && !e.folder ? metaOf(e) : null
    },

    async readText(name) {
      const got = await read(name)
      return got ? { text: await got.res.text(), meta: metaOf(got.entry) } : null
    },

    async writeText(name, text, options = {}) {
      const headers: Record<string, string> = {}
      if (options.expectedRev !== undefined) headers['If-Match'] = options.expectedRev
      else if (options.expectAbsent) headers['If-None-Match'] = '*'
      const res = await put(name, text, headers)
      /*
        The rev this write made. The response's ETag is it, where the page may
        read it. Otherwise the listing's, but only where it is the size just
        written: another device writing in between would otherwise be recorded
        as this device's, and its work never read. Unsure, the rev is left
        empty, which reads as changed and is looked at again — a look that
        finds the same text merges to nothing.
      */
      const said = res.headers.get('ETag') ?? undefined
      const e = await stat(name)
      const size = new TextEncoder().encode(text).length
      const rev = said ?? (e?.etag && e.size === size ? e.etag : '')
      return { modified: e?.modified ?? 0, rev }
    },

    async writeSideFile(name, text) {
      await put(name, text)
    },

    async listBlobs() {
      const url = await urlOf(`${BLOB_DIR}/`)
      const res = await call(url, PROPFIND('1'))
      if (res.status === 404) return new Map()
      if (res.status !== 207) await failed(res, 'list the pictures')
      const out = new Map<string, number>()
      for (const e of parseMultistatus(await res.text(), url)) {
        if (!e.folder && e.size !== undefined) out.set(e.name, e.size)
      }
      return out
    },

    async readBlob(sha256) {
      const res = await call(await urlOf(`${BLOB_DIR}/${sha256}`), { method: 'GET' })
      if (res.status === 404) return null
      if (!res.ok) await failed(res, 'read a picture')
      return res.blob()
    },

    async writeBlob(sha256, data) {
      await ensureBlobDir()
      await put(`${BLOB_DIR}/${sha256}`, data)
    },
  }
}

/** The `.pwk` files in the folder, newest first: a world to open on a device that has none. */
export async function listWebdavWorlds(
  account: () => Promise<WebdavAccount | null> = loadWebdavAccount,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Promise<Array<{ name: string; modified: number }>> {
  const a = await account()
  if (!a) throw new WebdavRefused()
  let res: Response
  try {
    res = await fetchFn(a.url, { ...PROPFIND('1'), headers: { ...PROPFIND('1').headers, Authorization: basicAuth(a.username, a.password) } })
  } catch {
    throw unreachable()
  }
  if (res.status === 401 || res.status === 403) throw new WebdavRefused()
  if (res.status !== 207) throw new WebdavError('server', `The server could not list the folder (${res.status}).`)
  return parseMultistatus(await res.text(), a.url)
    .filter((e) => !e.folder && /\.pwk$/i.test(e.name) && e.name !== CHECK_FILE && !/\((conflict copy|this device before loading) /.test(e.name))
    .map((e) => ({ name: e.name, modified: e.modified ?? 0 }))
    .sort((x, y) => y.modified - x.modified)
}
