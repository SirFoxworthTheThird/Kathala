import { BLOB_DIR, SyncRevConflict, type SyncMeta, type SyncTransport } from '@/lib/syncTransport'
import { DropboxSignedOut, dropboxToken } from '@/lib/dropbox'

/**
 * The Kathala app folder in a Dropbox account (#810): `/Apps/Kathala/` as the
 * account's owner sees it, and the root `/` as the app does. A world is kept
 * there as in a folder — its `.pwk`, and its pictures under `blobs/` — so
 * desktop folder sync pointed at `~/Dropbox/Apps/Kathala/` reads and writes
 * the same files.
 *
 * - A file's rev is Dropbox's own (`rev`), an opaque token, and a write
 *   conditional on it is Dropbox's `update` mode, which refuses atomically:
 *   unlike a folder, there is no gap between the check and the write.
 * - A write conditional on there being no file is `add` with no renaming,
 *   refused where one is there.
 * - An access token Dropbox refuses (401) is refreshed once, and the request
 *   made again; a refresh refused means the account is to be connected again
 *   (`DropboxSignedOut`).
 *
 * `token` and `fetchFn` are the tests' to give.
 */

const API = 'https://api.dropboxapi.com/2'
const CONTENT = 'https://content.dropboxapi.com/2'

interface FileMetadata {
  '.tag'?: 'file' | 'folder'
  name: string
  rev: string
  size: number
  server_modified: string
}

/**
 * JSON for the `Dropbox-API-Arg` header: HTTP headers carry ASCII only, so
 * every other character is written as an escape, as Dropbox asks.
 */
export function headerJson(value: unknown): string {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

const metaOf = (m: FileMetadata): SyncMeta => ({ modified: Date.parse(m.server_modified), rev: m.rev })
const pathOf = (name: string) => `/${name}`

export function dropboxTransport(
  token: (fresh?: boolean) => Promise<string> = dropboxToken,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): SyncTransport {
  /** A request with the account's token, made again once with a new one if Dropbox refuses it. */
  async function call(url: string, init: RequestInit): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetchFn(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await token(attempt > 0)}` } })
      if (res.status !== 401) return res
      if (attempt > 0) throw new DropboxSignedOut()
    }
  }

  /** Dropbox's error for a 409, as its summary: `path/not_found/..`, `path/conflict/file/..`. */
  async function summary(res: Response): Promise<string> {
    try { return ((await res.json()) as { error_summary?: string }).error_summary ?? '' } catch { return '' }
  }

  async function failed(res: Response, what: string): Promise<never> {
    throw new Error(`Dropbox could not ${what} (${res.status}${res.status === 409 ? `: ${await summary(res)}` : ''}).`)
  }

  async function rpc<T>(endpoint: string, args: unknown): Promise<T | null> {
    const res = await call(`${API}/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
    if (res.status === 409 && (await summary(res.clone())).includes('not_found')) return null
    if (!res.ok) await failed(res, 'read the folder')
    return (await res.json()) as T
  }

  async function download(path: string): Promise<{ body: Response; meta: FileMetadata } | null> {
    const res = await call(`${CONTENT}/files/download`, { method: 'POST', headers: { 'Dropbox-API-Arg': headerJson({ path }) } })
    if (res.status === 409 && (await summary(res.clone())).includes('not_found')) return null
    if (!res.ok) await failed(res, 'read a file')
    /*
      The file's rev comes in this header. Read as '{}' when it could not be
      read, every copy carried no rev, so another device's newer file never
      read as changed and the next save went over it at a rev read fresh (#815
      review). A read that cannot say which version it read is no read.
    */
    let meta: Partial<FileMetadata> = {}
    try { meta = JSON.parse(res.headers.get('Dropbox-API-Result') ?? '{}') as Partial<FileMetadata> } catch { meta = {} }
    if (typeof meta.rev !== 'string' || !meta.rev || Number.isNaN(Date.parse(meta.server_modified ?? ''))) {
      throw new Error('Dropbox sent a file without saying which version it is, so it was not read.')
    }
    return { body: res, meta: meta as FileMetadata }
  }

  async function upload(path: string, data: string | Blob, mode: unknown): Promise<FileMetadata> {
    const res = await call(`${CONTENT}/files/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': headerJson({ path, mode, autorename: false, mute: true, strict_conflict: true }),
      },
      body: data,
    })
    if (res.status === 409 && (await summary(res.clone())).includes('conflict')) throw new SyncRevConflict(path.slice(1))
    if (!res.ok) await failed(res, 'write a file')
    return (await res.json()) as FileMetadata
  }

  return {
    kind: 'dropbox',

    async readMeta(name) {
      const m = await rpc<FileMetadata>('files/get_metadata', { path: pathOf(name) })
      return m && m['.tag'] !== 'folder' ? metaOf(m) : null
    },

    async readText(name) {
      const got = await download(pathOf(name))
      return got ? { text: await got.body.text(), meta: metaOf(got.meta) } : null
    },

    async writeText(name, text, options = {}) {
      const mode = options.expectedRev !== undefined ? { '.tag': 'update', update: options.expectedRev }
        : options.expectAbsent ? { '.tag': 'add' }
        : { '.tag': 'overwrite' }
      return metaOf(await upload(pathOf(name), text, mode))
    },

    async writeSideFile(name, text) {
      await upload(pathOf(name), text, { '.tag': 'overwrite' })
    },

    async listBlobs() {
      const out = new Map<string, number>()
      let page = await rpc<{ entries: FileMetadata[]; cursor: string; has_more: boolean }>('files/list_folder', { path: `/${BLOB_DIR}` })
      while (page) {
        for (const e of page.entries) if (e['.tag'] === 'file') out.set(e.name, e.size)
        if (!page.has_more) break
        page = await rpc('files/list_folder/continue', { cursor: page.cursor })
      }
      return out
    },

    async readBlob(sha256) {
      const got = await download(`/${BLOB_DIR}/${sha256}`)
      return got ? got.body.blob() : null
    },

    async writeBlob(sha256, data) {
      await upload(`/${BLOB_DIR}/${sha256}`, data, { '.tag': 'overwrite' })
    },
  }
}

/** The `.pwk` files kept in the app folder, newest first: a world to open on a device that has none. */
export async function listDropboxWorlds(
  token: (fresh?: boolean) => Promise<string> = dropboxToken,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Promise<Array<{ name: string; modified: number }>> {
  const auth = async (fresh: boolean) => `Bearer ${await token(fresh)}`
  const post = async (endpoint: string, args: unknown, fresh = false): Promise<Response> => {
    const res = await fetchFn(`${API}/${endpoint}`, { method: 'POST', headers: { Authorization: await auth(fresh), 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
    if (res.status === 401 && !fresh) return post(endpoint, args, true)
    if (res.status === 401) throw new DropboxSignedOut()
    return res
  }
  const out: Array<{ name: string; modified: number }> = []
  let res = await post('files/list_folder', { path: '' })
  for (;;) {
    if (!res.ok) throw new Error(`Dropbox could not list the folder (${res.status}).`)
    const page = (await res.json()) as { entries: FileMetadata[]; cursor: string; has_more: boolean }
    for (const e of page.entries) {
      // Not Kathala's own side copies, nor the copies the Dropbox desktop app makes of a file two machines changed.
      if (e['.tag'] === 'file' && /\.pwk$/i.test(e.name) && !/\((conflict copy|this device before loading) /.test(e.name) && !/ conflicted copy[ )]/i.test(e.name)) {
        out.push({ name: e.name, modified: Date.parse(e.server_modified) })
      }
    }
    if (!page.has_more) break
    res = await post('files/list_folder/continue', { cursor: page.cursor })
  }
  return out.sort((a, b) => b.modified - a.modified)
}
