import { BLOB_DIR, SyncRevConflict, type SyncMeta, type SyncTransport } from '@/lib/syncTransport'
import { OneDriveSignedOut, onedriveToken } from '@/lib/onedrive'

/**
 * The Kathala app folder in a personal OneDrive, through Microsoft Graph:
 * `/me/drive/special/approot`, which the owner sees as `Apps/<the app's name>`.
 * A world is kept there as in a folder — its `.pwk`, and its pictures under
 * `blobs/`.
 *
 * - A file's rev is its `eTag`, read from the item's JSON, the form every
 *   look and every write gives it in.
 * - A write conditional on a rev is a `PUT …/content` with `If-Match`, refused
 *   412; one conditional on there being no file is the same with
 *   `@microsoft.graph.conflictBehavior=fail`, refused 409. `If-Match` on this
 *   simple upload is allowed by Graph's CORS (measured) but not in Microsoft's
 *   published contract, so `checkOneDrive` tries it before a world is kept
 *   here or opened from here, and Kathala keeps nothing in a OneDrive that
 *   would write over a newer copy.
 * - Content is read from the item's `@microsoft.graph.downloadUrl`, another
 *   host, with no `Authorization`, as Microsoft asks of a browser app; then the
 *   item is looked at again, and a file written meanwhile is read again, so
 *   the text and the rev recorded for it are the same version.
 * - An access token refused (401) is refreshed once and the request made
 *   again; a refresh refused means the connection has ended
 *   (`OneDriveSignedOut`), which a day after signing in it does.
 * - Graph asking to slow down (429, 503) is waited for once, for as long as
 *   its `Retry-After` says, up to ten seconds; a first save with many
 *   pictures used to stop part-way on it (#817 review).
 *
 * `token`, `fetchFn` and `wait` are the tests' to give.
 */

export const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive/special/approot'
/** Items by id. A folder is made in the app folder through its id, not `special/approot` (below). */
export const GRAPH_ITEMS = 'https://graph.microsoft.com/v1.0/me/drive/items'

interface DriveItem {
  id?: string
  name: string
  eTag?: string
  size?: number
  lastModifiedDateTime?: string
  file?: unknown
  folder?: unknown
  '@microsoft.graph.downloadUrl'?: string
}

/** A path below the app folder, as Graph addresses it: `…/approot:/blobs/ab12:`. */
const itemUrl = (path: string) => `${GRAPH}:/${path.split('/').map(encodeURIComponent).join('/')}:`

const metaOf = (item: DriveItem): SyncMeta => ({ modified: Date.parse(item.lastModifiedDateTime ?? '') || 0, rev: item.eTag ?? '' })

export function onedriveTransport(
  token: (fresh?: boolean) => Promise<string> = onedriveToken,
  fetchFn: typeof fetch = (...args) => fetch(...args),
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): SyncTransport {
  /** A request with the account's token, made again once with a new one if Graph refuses it. */
  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    let waited = false
    for (let attempt = 0; ; ) {
      const res = await fetchFn(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await token(attempt > 0)}` } })
      if ((res.status === 429 || res.status === 503) && !waited) {
        waited = true
        await wait(Math.min(10, Math.max(1, Number(res.headers.get('Retry-After')) || 1)) * 1000)
        continue
      }
      if (res.status !== 401) return res
      if (attempt > 0) throw new OneDriveSignedOut()
      attempt++
    }
  }

  async function failed(res: Response, what: string): Promise<never> {
    let code = ''
    try { code = ((await res.json()) as { error?: { code?: string } }).error?.code ?? '' } catch { code = '' }
    throw new Error(`OneDrive could not ${what} (${res.status}${code ? `: ${code}` : ''}).`)
  }

  /** The item at `path`, or null where there is none. */
  async function stat(path: string): Promise<DriveItem | null> {
    const res = await call(itemUrl(path))
    if (res.status === 404) return null
    if (!res.ok) await failed(res, 'read the folder')
    return (await res.json()) as DriveItem
  }

  /** The file's content, read at the version its item gave, again where it changed meanwhile. */
  async function read<T>(path: string, take: (res: Response) => Promise<T>): Promise<{ data: T; item: DriveItem } | null> {
    for (let tries = 0; tries < 4; tries++) {
      if (tries > 0) await wait(400 * tries)
      const item = await stat(path)
      if (!item || item.folder) return null
      const from = item['@microsoft.graph.downloadUrl']
      if (!from) throw new Error(`OneDrive did not give an address to read “${path}” from.`)
      let res: Response
      try {
        res = await fetchFn(from)
      } catch {
        throw new Error('OneDrive’s download address did not let this page read the file. Try again; if it keeps happening, OneDrive cannot be used from this browser.')
      }
      if (res.status === 404) continue
      if (!res.ok) await failed(res, 'read a file')
      const data = await take(res)
      const after = await stat(path)
      if (after?.eTag === item.eTag) return { data, item }
    }
    throw new Error(`“${path}” kept changing while it was read. Try again.`)
  }

  let appFolder: Promise<string> | null = null
  /**
   * The app folder's id, asked for once before the first write: Microsoft makes
   * `Apps/<app>` when it is first looked at, and refuses (404) a write into it
   * before then. Measured on a real OneDrive: Keep in OneDrive, as a new
   * account's first act, failed with "404: itemNotFound", where a phone that
   * had looked into the folder first could write.
   */
  function ensureAppFolder(): Promise<string> {
    appFolder ??= (async () => {
      const res = await call(GRAPH)
      if (res.status === 404) throw new Error('OneDrive would not make Kathala’s folder in this account (404). If the account has never used OneDrive, open onedrive.live.com with it once, then try again.')
      if (!res.ok) await failed(res, 'reach Kathala’s folder')
      const { id } = (await res.json()) as DriveItem
      if (!id) throw new Error('OneDrive did not say which folder is Kathala’s. Try again.')
      return id
    })().catch((e: unknown) => { appFolder = null; throw e })
    return appFolder
  }

  async function upload(path: string, data: string | Blob, headers: Record<string, string>, failIfThere = false): Promise<DriveItem> {
    await ensureAppFolder()
    const url = `${itemUrl(path)}/content${failIfThere ? '?@microsoft.graph.conflictBehavior=fail' : ''}`
    const res = await call(url, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', ...headers }, body: data })
    if (res.status === 412 || (failIfThere && res.status === 409)) throw new SyncRevConflict(path)
    if (!res.ok) await failed(res, 'write a file')
    return (await res.json()) as DriveItem
  }

  let blobDir: Promise<void> | null = null
  /**
   * `blobs/`, made once where it is not there yet. Made through the app
   * folder's id: a real OneDrive refused the same request made to
   * `special/approot/children` with "400: invalidRequest", while it reads,
   * lists and writes files through that address.
   */
  function ensureBlobDir(): Promise<void> {
    blobDir ??= (async () => {
      const id = await ensureAppFolder()
      const res = await call(`${GRAPH_ITEMS}/${encodeURIComponent(id)}/children`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: BLOB_DIR, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
      })
      // 409: it is there already.
      if (!res.ok && res.status !== 409) await failed(res, 'make the pictures folder')
    })().catch((e: unknown) => { blobDir = null; throw e })
    return blobDir
  }

  return {
    kind: 'onedrive',

    async readMeta(name) {
      const item = await stat(name)
      return item && !item.folder ? metaOf(item) : null
    },

    async readText(name) {
      const got = await read(name, (res) => res.text())
      return got ? { text: got.data, meta: metaOf(got.item) } : null
    },

    async writeText(name, text, options = {}) {
      const headers: Record<string, string> = {}
      if (options.expectedRev !== undefined) headers['If-Match'] = options.expectedRev || '"kathala-unknown"'
      return metaOf(await upload(name, text, headers, !!options.expectAbsent && options.expectedRev === undefined))
    },

    async writeSideFile(name, text) {
      await upload(name, text, {})
    },

    async listBlobs() {
      const out = new Map<string, number>()
      let next: string | undefined = `${itemUrl(BLOB_DIR)}/children?$select=name,size,file&$top=200`
      while (next) {
        const res = await call(next)
        if (res.status === 404) break
        if (!res.ok) await failed(res, 'list the pictures')
        const page = (await res.json()) as { value: DriveItem[]; '@odata.nextLink'?: string }
        for (const item of page.value) if (item.file && item.size !== undefined) out.set(item.name, item.size)
        next = page['@odata.nextLink']
      }
      return out
    },

    async readBlob(sha256) {
      const got = await read(`${BLOB_DIR}/${sha256}`, (res) => res.blob())
      return got ? got.data : null
    },

    async writeBlob(sha256, data) {
      await ensureBlobDir()
      await upload(`${BLOB_DIR}/${sha256}`, data, {})
    },
  }
}

/** The name of the probe file `checkOneDrive` writes. */
export const CHECK_FILE = '.kathala-check'

/**
 * Whether this OneDrive keeps to the guards Kathala writes behind, tried both
 * ways before a world is kept there: a write at a stale `If-Match` refused, at
 * the current one let through, and one that asks to fail where a file is
 * there refused. `If-Match` on a simple upload is not in Microsoft's published
 * contract (docs/records/onedrive-experiment.md), so it is not assumed. Leaves
 * `.kathala-check` in the app folder.
 */
export async function checkOneDrive(
  token: (fresh?: boolean) => Promise<string> = onedriveToken,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Promise<void> {
  const t = onedriveTransport(token, fetchFn)
  const body = 'Kathala checks here that OneDrive keeps to a file’s version.\n'
  const first = await t.writeText(CHECK_FILE, body)
  const refused = async (write: Promise<unknown>) => write.then(() => false, (e: unknown) => { if (e instanceof SyncRevConflict) return true; throw e })
  // Each guard, said by what it failed to do (#817 review).
  if (!(await refused(t.writeText(CHECK_FILE, body, { expectedRev: '"kathala-stale"' })))) {
    throw new Error('OneDrive did not refuse a write over a newer copy, so Kathala will not keep a world there: it could write over another device’s work.')
  }
  if (await refused(t.writeText(CHECK_FILE, body, { expectedRev: first.rev }))) {
    throw new Error('OneDrive refused a write at the file’s own version, so every save would read as a conflict. Kathala will not keep a world there.')
  }
  if (!(await refused(t.writeText(CHECK_FILE, body, { expectAbsent: true })))) {
    throw new Error('OneDrive did not refuse a new file where one was already there, so Kathala will not keep a world there: it could write over another device’s work.')
  }
}

/** The `.pwk` files kept in the app folder, newest first: a world to open on a device that has none. */
export async function listOneDriveWorlds(
  token: (fresh?: boolean) => Promise<string> = onedriveToken,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Promise<Array<{ name: string; modified: number }>> {
  const out: Array<{ name: string; modified: number }> = []
  let next: string | undefined = `${GRAPH}/children?$select=name,lastModifiedDateTime,file&$top=200`
  while (next) {
    let res = await fetchFn(next, { headers: { Authorization: `Bearer ${await token(false)}` } })
    if (res.status === 401) res = await fetchFn(next, { headers: { Authorization: `Bearer ${await token(true)}` } })
    if (res.status === 401) throw new OneDriveSignedOut()
    if (res.status === 404) break
    if (!res.ok) throw new Error(`OneDrive could not list the folder (${res.status}).`)
    const page = (await res.json()) as { value: DriveItem[]; '@odata.nextLink'?: string }
    for (const item of page.value) {
      if (item.file && /\.pwk$/i.test(item.name) && !/\((conflict copy|this device before loading) /.test(item.name)) {
        out.push({ name: item.name, modified: Date.parse(item.lastModifiedDateTime ?? '') || 0 })
      }
    }
    next = page['@odata.nextLink']
  }
  return out.sort((a, b) => b.modified - a.modified)
}
