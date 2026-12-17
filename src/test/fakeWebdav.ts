/**
 * A WebDAV server held in memory (#809), as far as Kathala uses one: PROPFIND
 * at depth 0 and 1, GET, PUT and MKCOL, with strong ETags, `If-Match` and
 * `If-None-Match`, Basic authentication, and a server's refusals — a PUT into
 * a folder that is not there (409), a folder made twice (405), a condition not
 * met (412). Plain TypeScript with no app imports, so the unit tests (through
 * `fetch`) and the browser spec (through Playwright's routing) talk to the
 * same server.
 *
 * Where a real server is strict, so is this (docs/solutions/
 * a-fake-must-refuse-what-the-service-refuses.md): an ETag is compared whole
 * and strong, a PUT does not make the folders above it, and nothing is read or
 * written without the right password.
 */

export interface FakeRequest {
  url: string
  method: string
  headers: Record<string, string>
  body: Uint8Array | null
}

export interface FakeResponse {
  status: number
  headers: Record<string, string>
  body: Uint8Array
}

interface Stored { data: Uint8Array; etag: string; modified: number }

const enc = new TextEncoder()
const dec = new TextDecoder()

export class FakeWebdav {
  /** The folder Kathala is given, as a URL ending in `/`. */
  readonly root: string
  /** Files by path below the root, decoded (`Thaw.pwk`, `blobs/ab12…`). */
  readonly files = new Map<string, Stored>()
  /** Folders below the root, decoded, without a trailing slash. */
  readonly folders = new Set<string>()
  /** Every request, as `METHOD path`, so a test can say what travelled. */
  readonly calls: string[] = []
  username = 'ana'
  password = 'app-password-1'
  /** Whether a PUT's response carries the new ETag, as most servers' do. */
  etagOnPut = true
  /** Whether `If-Match` is honoured on a PUT; a server that ignores it writes over anything. */
  honoursIfMatch = true
  /** Whether `If-None-Match` is honoured on a PUT; a server that ignores it writes over a file just made elsewhere. */
  honoursIfNoneMatch = true
  /** Whether `If-Match` is honoured on a GET. */
  honoursIfMatchOnGet = true
  /** The ETag as a PUT's response writes it, where it differs from the listing's (`W/` and the like). */
  putEtagForm: (etag: string) => string = (etag) => etag
  /** The ETag as a listing writes it. */
  listedEtagForm: (etag: string) => string = (etag) => etag
  /** Refuse this user writes (403), as a read-only share does; or reads too. */
  forbids: 'nothing' | 'writes' | 'everything' = 'nothing'
  private etags = 0
  now: () => number = () => Date.now()

  constructor(root = 'https://dav.example.test/remote.php/dav/files/ana/Kathala/') {
    this.root = root.endsWith('/') ? root : `${root}/`
  }

  /** Another device writing a file: a new ETag, now. */
  put(path: string, text: string | Uint8Array): Stored {
    const data = typeof text === 'string' ? enc.encode(text) : text
    // To the second, as an HTTP date says it.
    const stored = { data, etag: `"e${++this.etags}"`, modified: Math.floor(this.now() / 1000) * 1000 }
    this.files.set(path, stored)
    return stored
  }

  text(path: string): string | null {
    const f = this.files.get(path)
    return f ? dec.decode(f.data) : null
  }

  handle(req: FakeRequest): FakeResponse {
    const reply = (status: number, body = '', headers: Record<string, string> = {}): FakeResponse =>
      ({ status, headers, body: enc.encode(body) })
    if (!req.url.startsWith(this.root.slice(0, -1))) return reply(404)
    const path = decodeURIComponent(req.url.slice(this.root.length).split('?')[0]).replace(/\/$/, '')
    this.calls.push(`${req.method} ${path}`)

    const expected = `Basic ${btoa(String.fromCharCode(...enc.encode(`${this.username}:${this.password}`)))}`
    if (req.headers.authorization !== expected) return reply(401, '', { 'WWW-Authenticate': 'Basic realm="fake"' })

    if (this.forbids === 'everything' || (this.forbids === 'writes' && (req.method === 'PUT' || req.method === 'MKCOL'))) return reply(403)

    const isFolder = path === '' || this.folders.has(path)
    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
    const parentThere = parent === '' || this.folders.has(parent)
    const file = this.files.get(path)
    const ifMatch = req.headers['if-match']
    const ifNoneMatch = req.headers['if-none-match']

    if (req.method === 'PROPFIND') {
      if (!isFolder && !file) return reply(404)
      const depth = req.headers.depth ?? 'infinity'
      if (depth !== '0' && depth !== '1') return reply(403, 'Depth infinity is not allowed here.')
      const entries: string[] = []
      const href = (p: string, folder: boolean) => new URL(this.root).pathname + p.split('/').map(encodeURIComponent).join('/') + (folder && p ? '/' : '')
      const fileEntry = (p: string, f: Stored) => `<d:response><d:href>${href(p, false)}</d:href><d:propstat><d:prop><d:getetag>${this.listedEtagForm(f.etag)}</d:getetag><d:getlastmodified>${new Date(f.modified).toUTCString()}</d:getlastmodified><d:getcontentlength>${f.data.length}</d:getcontentlength><d:resourcetype/></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
      const folderEntry = (p: string) => `<d:response><d:href>${href(p, true)}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
      if (file) entries.push(fileEntry(path, file))
      else {
        entries.push(folderEntry(path))
        if (depth === '1') {
          const prefix = path ? `${path}/` : ''
          for (const [p, f] of this.files) if (p.startsWith(prefix) && !p.slice(prefix.length).includes('/')) entries.push(fileEntry(p, f))
          for (const p of this.folders) if (p.startsWith(prefix) && p !== path && !p.slice(prefix.length).includes('/')) entries.push(folderEntry(p))
        }
      }
      return reply(207, `<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">${entries.join('')}</d:multistatus>`, { 'Content-Type': 'application/xml; charset=utf-8' })
    }

    if (req.method === 'GET') {
      if (!file) return reply(isFolder ? 405 : 404)
      if (this.honoursIfMatchOnGet && ifMatch !== undefined && ifMatch !== '*' && ifMatch !== file.etag) return reply(412)
      return { status: 200, headers: { 'Content-Type': 'application/octet-stream', ETag: file.etag, 'Last-Modified': new Date(file.modified).toUTCString() }, body: file.data }
    }

    if (req.method === 'PUT') {
      if (isFolder) return reply(405)
      if (!parentThere) return reply(409, 'The folder above does not exist.')
      if (this.honoursIfMatch && ifMatch !== undefined && (!file || (ifMatch !== '*' && ifMatch !== file.etag))) return reply(412)
      if (this.honoursIfNoneMatch && ifNoneMatch !== undefined && file && (ifNoneMatch === '*' || ifNoneMatch === file.etag)) return reply(412)
      const stored = this.put(path, req.body ?? new Uint8Array())
      return reply(file ? 204 : 201, '', this.etagOnPut ? { ETag: this.putEtagForm(stored.etag) } : {})
    }

    if (req.method === 'MKCOL') {
      if (isFolder || file) return reply(405)
      if (!parentThere) return reply(409)
      this.folders.add(path)
      return reply(201)
    }

    return reply(405)
  }

  /** As `fetch`, for the unit tests. */
  readonly fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries((init.headers ?? {}) as Record<string, string>)) headers[k.toLowerCase()] = v
    const body = init.body == null ? null
      : typeof init.body === 'string' ? enc.encode(init.body)
      : new Uint8Array(await (init.body as Blob).arrayBuffer())
    const res = this.handle({ url: String(input), method: init.method ?? 'GET', headers, body })
    const nullBody = res.status === 204 || res.status === 304
    return new Response(nullBody ? null : res.body as BodyInit, { status: res.status, headers: res.headers })
  }
}
