import { ACCOUNTS, openDb } from '@/lib/folderSync'
import { PlaceRefused } from '@/lib/syncTransport'

/**
 * A WebDAV server of the reader's own (#809): a folder on it, reached from the
 * browser with a username and an app password.
 *
 * Offered as an opt-in for a server whose owner lets Kathala's address in.
 * A page can only talk to a server that answers it with CORS headers, and the
 * experiment recorded on #809 found nine of ten hosted WebDAV services, and a
 * stock Nextcloud, refuse a browser outright. So the panel says plainly who it
 * is for, and **Test connection** says plainly when the server refuses this
 * page, rather than leaving a reader to find out at the first save.
 *
 * Not in the desktop app, which keeps a folder — a mounted WebDAV share among
 * them — and is not offered a server the browser would refuse anyway.
 *
 * The password is kept on this device, in the folder-sync database beside the
 * Dropbox account, because automatic sync needs it when no one is there to
 * type it. The panel says so, and asks for an app password, one the reader can
 * revoke on the server without changing their own.
 */

export interface WebdavAccount {
  id: 'webdav'
  /** The folder's address, ending in `/`. */
  url: string
  username: string
  password: string
}

/** Said on `window` when the WebDAV account kept here changes. */
export const WEBDAV_ACCOUNT_EVENT = 'kathala-webdav-account'

/** Whether WebDAV may be offered here: a browser, not the desktop app. */
export function webdavAvailable(): boolean {
  if (typeof window === 'undefined') return false
  return typeof (window as { electronAPI?: unknown }).electronAPI === 'undefined'
}

/** What went wrong reaching the server, by what the reader can do about it. */
export type WebdavProblem = 'auth-failed' | 'forbidden' | 'cors-blocked' | 'offline' | 'not-found' | 'not-a-folder' | 'conflict' | 'no-if-match' | 'bad-address' | 'server'

export class WebdavError extends Error {
  readonly problem: WebdavProblem
  constructor(problem: WebdavProblem, message: string) {
    super(message)
    this.problem = problem
    this.name = 'WebdavError'
  }
}

/** The server refused the username and password (401): they are to be given again. */
export class WebdavRefused extends PlaceRefused {
  readonly problem = 'auth-failed'
  constructor() {
    super('The server refused the username and password. Enter them again, or make a new app password on the server.')
    this.name = 'WebdavRefused'
  }
}

/**
 * The server took the password but does not let this user do that here (403):
 * a read-only share, a folder this user may not write to. Paused, as a refusal
 * is, but no password brings it back — it was read as one, and entering the
 * password again passed Test connection and paused again (#816 review).
 */
export class WebdavForbidden extends PlaceRefused {
  readonly problem = 'forbidden'
  constructor(what: 'read' | 'write' = 'write') {
    super(what === 'read'
      ? 'The server took the password but does not let this user into that folder (403). Check the address, or the folder’s sharing on the server.'
      : 'The server took the password but does not let this user write to that folder (403). The folder may be read-only to this user, or shared without write access.')
    this.name = 'WebdavForbidden'
  }
}

/** What a refusal is, by its status: 401 the password, 403 this user not being allowed here. */
export function refusalOf(res: Response, what: 'read' | 'write'): PlaceRefused | null {
  if (res.status === 401) return new WebdavRefused()
  if (res.status === 403) return new WebdavForbidden(what)
  return null
}

/**
 * An ETag as Kathala records and sends it: strong, quoted. A server marks a tag
 * weak (`W/"…"`) for a while — Apache within a second of a write — and may
 * write the same tag differently in a header and in a listing. Recorded as
 * given, the two forms of one version compared as two versions, and every edit
 * after went to a conflict copy (#816 review).
 */
export function strongTag(etag: string): string {
  const bare = etag.trim().replace(/^W\//, '').replace(/^"|"$/g, '')
  return `"${bare}"`
}

/** A path segment or address decoded, or as it is where it is not valid percent-encoding (a raw `%`). */
export function safeDecode(s: string): string {
  try { return decodeURIComponent(s) } catch { return s }
}

/**
 * Whether two folder addresses are the same folder: the host's case and the
 * path's escapes do not make another server (#816 review).
 */
export function sameFolder(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false
  try {
    const x = new URL(a), y = new URL(b)
    const path = (u: URL) => safeDecode(u.pathname).replace(/\/$/, '')
    return x.protocol === y.protocol && x.host === y.host && path(x) === path(y)
  } catch {
    return a === b
  }
}

/**
 * The folder's address, written as the transport uses it — absolute, ending in
 * `/` — or an error saying what is wrong with it. Only `https://`: the app's
 * Content-Security-Policy lets the page connect to `https:` and nowhere else
 * (`src/lib/contentSecurityPolicy.ts`, measured — an `http://` server was
 * refused before a byte was sent), and a password over `http://` would cross
 * the network unprotected anyway.
 */
export function folderUrl(input: string): string {
  let url: URL
  try { url = new URL(input.trim()) } catch {
    throw new WebdavError('bad-address', 'That is not a web address. It starts with https:// and names the folder, as your server shows it.')
  }
  if (url.protocol === 'http:') {
    throw new WebdavError('bad-address', 'Kathala reaches a server only over https://, which keeps the password from crossing the network unprotected. Use the server’s https:// address.')
  }
  if (url.protocol !== 'https:') {
    throw new WebdavError('bad-address', 'A WebDAV address starts with https://.')
  }
  url.search = ''
  url.hash = ''
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url.toString()
}

/** `Basic` credentials, encoded as UTF-8 so a name that is not ASCII still works. */
export function basicAuth(username: string, password: string): string {
  let s = ''
  for (const b of new TextEncoder().encode(`${username}:${password}`)) s += String.fromCharCode(b)
  return `Basic ${btoa(s)}`
}

/** A request failed before the server answered: offline, or a server that does not let this page in. */
export function unreachable(): WebdavError {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new WebdavError('offline', 'This device is offline. Kathala tries the server again when it is back online.')
  }
  return new WebdavError('cors-blocked', 'The server did not answer this page. Most often that is because it does not allow Kathala’s address (CORS) — most hosted services do not. It may also be down, or the address may be wrong.')
}

export async function loadWebdavAccount(): Promise<WebdavAccount | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction(ACCOUNTS, 'readonly').objectStore(ACCOUNTS).get('webdav')
    req.onsuccess = () => { db.close(); resolve((req.result as WebdavAccount | undefined) ?? null) }
    req.onerror = () => { db.close(); reject(req.error) }
  })
}

async function writeAccount(account: WebdavAccount | null): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ACCOUNTS, 'readwrite')
    if (account) tx.objectStore(ACCOUNTS).put(account)
    else tx.objectStore(ACCOUNTS).delete('webdav')
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror = () => { db.close(); reject(tx.error) }
  })
  try { window.dispatchEvent(new Event(WEBDAV_ACCOUNT_EVENT)) } catch { /* no window */ }
}

export const saveWebdavAccount = (account: WebdavAccount) => writeAccount(account)

/** Forget the server here: its address, name and password. The files on it are where they were. */
export const clearWebdavAccount = () => writeAccount(null)

/** The name of the probe file Test connection writes, to see the server takes a write from this page. */
export const CHECK_FILE = '.kathala-check'

/**
 * Whether Kathala can keep a world in the folder, from this page: the folder
 * is there and is a folder, the password is taken, a file can be written, and
 * a write conditional on its ETag is honoured — the guard that keeps one
 * device from writing over another's copy. Throws a `WebdavError` (or
 * `WebdavRefused`) saying which it is not.
 *
 * Leaves the small file `.kathala-check` in the folder.
 */
export async function testWebdav(
  account: Omit<WebdavAccount, 'id'>,
  fetchFn: typeof fetch = (...args) => fetch(...args),
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  const auth = basicAuth(account.username, account.password)
  const send = async (url: string, init: RequestInit) => {
    try {
      return await fetchFn(url, { ...init, headers: { Authorization: auth, ...init.headers } })
    } catch {
      throw unreachable()
    }
  }
  const folder = await send(account.url, { method: 'PROPFIND', headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' }, body: PROPFIND_BODY })
  const notIn = refusalOf(folder, 'read')
  if (notIn) throw notIn
  if (folder.status === 404) throw new WebdavError('not-found', 'There is no folder at that address. Make it on the server first, or check the address.')
  if (folder.status !== 207) throw new WebdavError('server', `The server did not answer as a WebDAV server does (${folder.status}). Check the address is the folder’s WebDAV address.`)
  const self = entryAt(parseMultistatus(await folder.text(), account.url), account.url)
  if (self && !self.folder) throw new WebdavError('not-a-folder', 'That address is a file. Give the address of the folder to keep worlds in.')

  const check = `${account.url}${CHECK_FILE}`
  const body = 'Kathala checks here that it can write to this folder.\n'
  const put = (headers: Record<string, string> = {}) => send(check, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', ...headers }, body })
  const get = (ifMatch: string) => send(check, { method: 'GET', headers: { 'If-Match': ifMatch } })
  const wrote = await put()
  const notWritten = refusalOf(wrote, 'write')
  if (notWritten) throw notWritten
  if (!wrote.ok) throw new WebdavError('server', `The server would not take a file from this page (${wrote.status}). The folder may be read-only to this user.`)
  const versionless = 'The server does not give a file’s version (its ETag), which Kathala needs to never write over another device’s copy.'
  /** The check file's tag, once the server says it strongly: Apache marks a file's tag weak within a second of a write. */
  async function tag(): Promise<string> {
    for (let tries = 0; ; tries++) {
      const meta = await send(check, { method: 'PROPFIND', headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' }, body: PROPFIND_BODY })
      const etag = meta.status === 207 ? entryAt(parseMultistatus(await meta.text(), check), check)?.etag : undefined
      if (!etag) throw new WebdavError('no-if-match', versionless)
      if (!/^W\//.test(etag.trim()) || tries >= 2) return strongTag(etag)
      await wait(1100)
    }
  }
  /*
    Each guard Kathala writes and reads behind, tried both ways: refused where
    it should be, let through where it should be. A server that ignores one
    writes over, or reads past, another device's copy.
  */
  const unguarded = (how: string) => new WebdavError('no-if-match', `The server does not ${how}, which Kathala needs to never write over another device’s copy.`)
  if ((await put({ 'If-None-Match': '*' })).status !== 412) throw unguarded('refuse a new file where one is already there (If-None-Match)')
  if ((await put({ 'If-Match': '"kathala-stale"' })).status !== 412 || !(await put({ 'If-Match': await tag() })).ok) {
    throw unguarded('keep to a file’s version when writing (If-Match)')
  }
  if ((await get('"kathala-stale"')).status !== 412 || !(await get(await tag())).ok) {
    throw unguarded('keep to a file’s version when reading (If-Match)')
  }
}

/** Asks for only what Kathala reads. */
export const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:getetag/><d:getlastmodified/><d:getcontentlength/><d:resourcetype/></d:prop></d:propfind>'

export interface DavEntry {
  /** The entry's address, absolute. */
  url: string
  /** Its last path segment, decoded: a file's name. */
  name: string
  folder: boolean
  etag?: string
  modified?: number
  size?: number
}

/**
 * A `207 Multi-Status` body, as entries, each with its address resolved
 * against `base`. Only the properties a `200` propstat gives are read: a
 * server lists the ones it does not have under a `404`.
 */
export function parseMultistatus(xml: string, base: string): DavEntry[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const DAV = 'DAV:'
  const out: DavEntry[] = []
  for (const response of Array.from(doc.getElementsByTagNameNS(DAV, 'response'))) {
    const href = response.getElementsByTagNameNS(DAV, 'href')[0]?.textContent?.trim()
    if (!href) continue
    let url: string
    try { url = new URL(href, base).toString() } catch { continue }
    // Decoded where it can be: one name with a raw % used to throw, and lose the whole listing (#816 review).
    const entry: DavEntry = { url, name: safeDecode(url.replace(/\/$/, '').split('/').pop() ?? ''), folder: false }
    for (const propstat of Array.from(response.getElementsByTagNameNS(DAV, 'propstat'))) {
      const status = propstat.getElementsByTagNameNS(DAV, 'status')[0]?.textContent ?? ''
      if (!/\s2\d\d\s/.test(` ${status} `)) continue
      const prop = (name: string) => propstat.getElementsByTagNameNS(DAV, name)[0]
      if (prop('resourcetype')?.getElementsByTagNameNS(DAV, 'collection').length) entry.folder = true
      const etag = prop('getetag')?.textContent?.trim()
      if (etag) entry.etag = etag
      const modified = Date.parse(prop('getlastmodified')?.textContent ?? '')
      if (!Number.isNaN(modified)) entry.modified = modified
      const size = Number(prop('getcontentlength')?.textContent ?? NaN)
      if (!Number.isNaN(size)) entry.size = size
    }
    out.push(entry)
  }
  return out
}

/** The entry for `url` itself among a listing's, whichever way the server wrote its address. */
export function entryAt(entries: DavEntry[], url: string): DavEntry | undefined {
  return entries.find((e) => sameFolder(e.url, url))
}
