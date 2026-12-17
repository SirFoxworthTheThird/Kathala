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
export type WebdavProblem = 'auth-failed' | 'cors-blocked' | 'offline' | 'not-found' | 'not-a-folder' | 'conflict' | 'no-if-match' | 'bad-address' | 'server'

export class WebdavError extends Error {
  readonly problem: WebdavProblem
  constructor(problem: WebdavProblem, message: string) {
    super(message)
    this.problem = problem
    this.name = 'WebdavError'
  }
}

/** The server refused the username and password: they are to be given again. */
export class WebdavRefused extends PlaceRefused {
  readonly problem = 'auth-failed'
  constructor() {
    super('The server refused the username and password. Enter them again, or make a new app password on the server.')
    this.name = 'WebdavRefused'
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
export async function testWebdav(account: Omit<WebdavAccount, 'id'>, fetchFn: typeof fetch = (...args) => fetch(...args)): Promise<void> {
  const auth = basicAuth(account.username, account.password)
  const send = async (url: string, init: RequestInit) => {
    try {
      return await fetchFn(url, { ...init, headers: { Authorization: auth, ...init.headers } })
    } catch {
      throw unreachable()
    }
  }
  const refused = (res: Response) => res.status === 401 || res.status === 403
  const folder = await send(account.url, { method: 'PROPFIND', headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' }, body: PROPFIND_BODY })
  if (refused(folder)) throw new WebdavRefused()
  if (folder.status === 404) throw new WebdavError('not-found', 'There is no folder at that address. Make it on the server first, or check the address.')
  if (folder.status !== 207) throw new WebdavError('server', `The server did not answer as a WebDAV server does (${folder.status}). Check the address is the folder’s WebDAV address.`)
  const self = entryAt(parseMultistatus(await folder.text(), account.url), account.url)
  if (self && !self.folder) throw new WebdavError('not-a-folder', 'That address is a file. Give the address of the folder to keep worlds in.')

  const check = `${account.url}${CHECK_FILE}`
  const put = await send(check, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'If-None-Match': '"kathala-never"' }, body: 'Kathala checks here that it can write to this folder.\n' })
  if (refused(put)) throw new WebdavRefused()
  if (!put.ok) throw new WebdavError('server', `The server would not take a file from this page (${put.status}). The folder may be read-only to this user.`)
  const meta = await send(check, { method: 'PROPFIND', headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' }, body: PROPFIND_BODY })
  const etag = meta.status === 207 ? entryAt(parseMultistatus(await meta.text(), check), check)?.etag : undefined
  if (!etag) throw new WebdavError('no-if-match', 'The server does not give a file’s version (its ETag), which Kathala needs to never write over another device’s copy.')
  // Stale on purpose first: a server that writes anyway would write over another device's copy.
  const stale = await send(check, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'If-Match': '"kathala-stale"' }, body: 'Kathala checks here that it can write to this folder.\n' })
  const current = await send(check, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'If-Match': etag }, body: 'Kathala checks here that it can write to this folder.\n' })
  if (stale.status !== 412 || !current.ok) {
    throw new WebdavError('no-if-match', 'The server does not keep to a file’s version when writing (If-Match), which Kathala needs to never write over another device’s copy.')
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
    const url = new URL(href, base).toString()
    const entry: DavEntry = { url, name: decodeURIComponent(url.replace(/\/$/, '').split('/').pop() ?? ''), folder: false }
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
  const bare = (u: string) => decodeURIComponent(new URL(u).pathname).replace(/\/$/, '')
  return entries.find((e) => bare(e.url) === bare(url))
}
