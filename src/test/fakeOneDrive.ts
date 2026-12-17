import { createHash } from 'node:crypto'

/**
 * Microsoft's identity platform and OneDrive's app folder through Microsoft
 * Graph, as far as Kathala uses them, held in memory: the authorize step, the
 * token endpoint, `/me/drive/special/approot` (items by path, children with
 * paging, upload, folder creation) and the pre-authenticated download host.
 * Run in Node either way, so the unit tests (through `fetch`) and the browser
 * spec (through Playwright's routing) talk to the same OneDrive.
 *
 * Strict where Microsoft is, or where its documentation says it is
 * (docs/solutions/a-fake-must-refuse-what-the-service-refuses.md):
 * - a code is redeemed only with the verifier its challenge was made from,
 *   the same redirect address and client, and gives a refresh token only for
 *   `offline_access`;
 * - refresh tokens rotate — each refresh gives a new one, and this fake spends
 *   the old, stricter than Microsoft promises (it asks only that the old one
 *   be discarded), so a client that keeps the old one is caught —
 *   and a browser app's last a fixed day from signing in (AADSTS700084);
 * - an upload is refused at a stale `If-Match` (412) and, with
 *   `@microsoft.graph.conflictBehavior=fail`, where the file is there (409);
 * - an upload into a folder that is not there is refused (404), so the
 *   client makes `blobs/` itself;
 * - content is read from the download host, not from Graph.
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

interface Stored { data: Uint8Array; eTag: string; modified: string; name: string }

const enc = new TextEncoder()
const dec = new TextDecoder()
export const GRAPH_ROOT = 'https://graph.microsoft.com/v1.0/me/drive/special/approot'
/** Items by id; only the app folder's is answered. */
export const GRAPH_ITEMS = 'https://graph.microsoft.com/v1.0/me/drive/items'
export const APP_FOLDER_ID = 'APPROOT!101'
export const DOWNLOAD_HOST = 'https://download.fake-1drv.test'
const DAY = 24 * 3600_000

export class FakeOneDrive {
  /** Files by path below the app folder (`Thaw.pwk`, `blobs/ab12…`). */
  readonly files = new Map<string, Stored>()
  /** Folders below the app folder. */
  readonly folders = new Set<string>()
  /** Every call, as `METHOD what`, so a test can say what travelled. */
  readonly calls: string[] = []
  /** Codes exchanged, and the verifier each was exchanged with. */
  readonly codes = new Map<string, string>()
  accessToken = 'access-1'
  /** The refresh token that works now; each refresh spends it (stricter than Microsoft, on purpose). */
  refreshToken = 'refresh-1'
  /** When the sign-in the refresh tokens descend from was made: they all end a day after it. */
  signedInAt = 0
  pageSize = 200
  /** Whether a simple upload honours `If-Match`: undocumented on Microsoft's side, so a test can take it away. */
  honoursIfMatch = true
  /** Whether `If-Match` refuses every write, even at the file's own version. */
  refusesEveryIfMatch = false
  /** Whether `@microsoft.graph.conflictBehavior=fail` is honoured. */
  honoursConflictFail = true
  /**
   * Whether the app folder is there. Microsoft makes it when it is first
   * looked at (a GET of the folder itself), and refuses a write into it
   * before then — measured on a real OneDrive, where Keep in OneDrive as a new
   * account's first act failed with 404 itemNotFound.
   */
  appFolderMade = false
  /** How many of the next Graph requests are answered 429, asking the client to wait. */
  throttleNext = 0
  displayName = 'Ana Ferreira'
  /** The account's `sub`: another person signing in is another. */
  userId = 'user-ana'
  now: () => number = () => Date.now()
  private issued = new Map<string, { challenge: string; method: string; redirectUri: string; clientId: string; scope: string }>()
  private tags = 0
  private tokens = 1
  private downloads = new Map<string, string>()

  /** Another device writing a file: a new eTag, now. */
  put(path: string, text: string | Uint8Array): Stored {
    this.appFolderMade = true
    const data = typeof text === 'string' ? enc.encode(text) : text
    const stored = { data, eTag: `"{F${(++this.tags).toString(16).padStart(6, '0')}},1"`, modified: new Date(this.now()).toISOString(), name: path.split('/').pop()! }
    this.files.set(path, stored)
    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
    if (parent) this.folders.add(parent)
    return stored
  }

  text(path: string): string | null {
    const f = this.files.get(path)
    return f ? dec.decode(f.data) : null
  }

  /** Make the current access token stop working, as an expired one does. */
  expireToken(): void {
    this.accessToken = `access-${++this.tokens}-unissued`
  }

  /** The reader allowing access at the authorize address: gives the address Microsoft sends them back to, with a code. */
  authorize(asked: URL, code = 'the-code'): string {
    const q = asked.searchParams
    this.issued.set(code, { challenge: q.get('code_challenge') ?? '', method: q.get('code_challenge_method') ?? '', redirectUri: q.get('redirect_uri') ?? '', clientId: q.get('client_id') ?? '', scope: q.get('scope') ?? '' })
    return `${q.get('redirect_uri')}?code=${encodeURIComponent(code)}&state=${encodeURIComponent(q.get('state') ?? '')}`
  }

  private idToken(): string {
    const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
    return `${part({ alg: 'none' })}.${part({ name: this.displayName, preferred_username: 'ana@example.com', sub: this.userId })}.`
  }

  handle(req: FakeRequest): FakeResponse {
    const url = new URL(req.url)
    const json = (status: number, value: unknown, headers: Record<string, string> = {}): FakeResponse =>
      ({ status, headers: { 'Content-Type': 'application/json', ...headers }, body: enc.encode(JSON.stringify(value)) })
    const graphError = (status: number, code: string) => json(status, { error: { code, message: code } })

    if (url.host === 'login.microsoftonline.com' && url.pathname.endsWith('/oauth2/v2.0/token')) {
      const form = new URLSearchParams(req.body ? dec.decode(req.body) : '')
      this.calls.push(`token ${form.get('grant_type')}`)
      const refused = (description: string) => json(400, { error: 'invalid_grant', error_description: description })
      if (form.get('grant_type') === 'authorization_code') {
        const code = form.get('code') ?? '', verifier = form.get('code_verifier') ?? ''
        const issued = this.issued.get(code)
        if (!issued) return refused('AADSTS70000: The provided value for the code parameter is not valid.')
        if (issued.method !== 'S256' || issued.challenge !== createHash('sha256').update(verifier).digest('base64url')) return refused('AADSTS501481: The Code_Verifier does not match the code_challenge supplied in the authorization request.')
        if (issued.redirectUri !== form.get('redirect_uri') || issued.clientId !== form.get('client_id')) return refused('AADSTS50011: The redirect URI does not match.')
        this.issued.delete(code)
        this.codes.set(code, verifier)
        this.signedInAt = this.now()
        this.accessToken = `access-${++this.tokens}`
        const offline = issued.scope.split(' ').includes('offline_access')
        if (offline) this.refreshToken = `refresh-${++this.tokens}`
        return json(200, { token_type: 'Bearer', scope: issued.scope, expires_in: 3600, access_token: this.accessToken, ...(offline ? { refresh_token: this.refreshToken } : {}), id_token: this.idToken() })
      }
      if (form.get('grant_type') === 'refresh_token') {
        if (form.get('refresh_token') !== this.refreshToken) return refused('AADSTS70000: The provided refresh token is not valid.')
        if (this.now() - this.signedInAt >= DAY) return refused('AADSTS700084: The refresh token was issued to a single page app (SPA), and therefore has a fixed, limited lifetime of 1.00:00:00, which cannot be extended.')
        this.accessToken = `access-${++this.tokens}`
        this.refreshToken = `refresh-${++this.tokens}`
        return json(200, { token_type: 'Bearer', expires_in: 3600, access_token: this.accessToken, refresh_token: this.refreshToken })
      }
      return refused('AADSTS70003: unsupported grant type')
    }

    if (url.origin === DOWNLOAD_HOST) {
      const path = this.downloads.get(url.pathname.slice(1))
      this.calls.push(`download ${path ?? '?'}`)
      const f = path !== undefined ? this.files.get(path) : undefined
      if (!f) return { status: 404, headers: {}, body: new Uint8Array() }
      return { status: 200, headers: { 'Content-Type': 'application/octet-stream' }, body: f.data }
    }

    // The app folder by id: as `special/approot`, which is all it is here.
    const byId = `${GRAPH_ITEMS}/${encodeURIComponent(APP_FOLDER_ID)}`
    const viaId = req.url.startsWith(byId)
    if (!viaId && !req.url.startsWith(GRAPH_ROOT)) return graphError(404, 'itemNotFound')
    if (req.headers.authorization !== `Bearer ${this.accessToken}`) {
      this.calls.push(`401 ${req.method}`)
      return json(401, { error: { code: 'InvalidAuthenticationToken', message: 'Access token has expired or is not yet valid.' } })
    }

    // After the app folder: '' | '/children' | ':/path:' | ':/path:/children' | ':/path:/content'
    let rest = decodeURIComponent(url.pathname.slice(new URL(viaId ? byId : GRAPH_ROOT).pathname.length))
    let path = '', tail = rest
    if (rest.startsWith(':/')) {
      rest = rest.slice(2)
      const end = rest.indexOf(':')
      path = rest.slice(0, end)
      tail = rest.slice(end + 1)
    }
    this.calls.push(`${req.method} ${path || '/'}${tail}`)
    if (this.throttleNext > 0) { this.throttleNext--; return json(429, { error: { code: 'activityLimitReached' } }, { 'Retry-After': '2' }) }
    const itemOf = (p: string, f: Stored) => {
      const key = `d${++this.tokens}`
      this.downloads.set(key, p)
      return { name: f.name, eTag: f.eTag, cTag: f.eTag.replace('{', 'c{'), size: f.data.length, lastModifiedDateTime: f.modified, file: { mimeType: 'application/octet-stream' }, '@microsoft.graph.downloadUrl': `${DOWNLOAD_HOST}/${key}` }
    }
    const folderOf = (p: string) => ({ ...(p === '' ? { id: APP_FOLDER_ID } : {}), name: p.split('/').pop() || 'Kathala', folder: { childCount: 0 } })
    const isFolder = (p: string) => p === '' || this.folders.has(p)
    const children = (p: string) => {
      const prefix = p ? `${p}/` : ''
      const files = [...this.files].filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/')).map(([k, f]) => itemOf(k, f))
      const folders = [...this.folders].filter((k) => k.startsWith(prefix) && k !== p && !k.slice(prefix.length).includes('/')).map(folderOf)
      return [...folders, ...files].sort((a, b) => (a.name < b.name ? -1 : 1))
    }
    const page = (all: unknown[]) => {
      const skip = Number(url.searchParams.get('$skiptoken') ?? 0)
      const value = all.slice(skip, skip + this.pageSize)
      const next = skip + value.length
      const nextLink = next < all.length ? (() => { const u = new URL(req.url); u.searchParams.set('$skiptoken', String(next)); return u.toString() })() : undefined
      return json(200, { value, ...(nextLink ? { '@odata.nextLink': nextLink } : {}) })
    }

    if (req.method === 'GET' && tail === '' && path === '') this.appFolderMade = true
    if (!this.appFolderMade) return graphError(404, 'itemNotFound')
    if (req.method === 'GET' && tail === '') {
      const f = this.files.get(path)
      if (f) return json(200, itemOf(path, f))
      if (isFolder(path)) return json(200, folderOf(path))
      return graphError(404, 'itemNotFound')
    }
    if (req.method === 'GET' && tail === '/children') {
      if (!isFolder(path)) return graphError(404, 'itemNotFound')
      return page(children(path))
    }
    if (req.method === 'POST' && tail === '/children') {
      // Measured on a real OneDrive: a folder asked for through `special/approot`
      // is refused, where the same request through the folder's id is made.
      if (!viaId && path === '') return graphError(400, 'invalidRequest')
      const asked = JSON.parse(req.body ? dec.decode(req.body) : '{}') as { name: string; folder?: unknown; '@microsoft.graph.conflictBehavior'?: string }
      const p = path ? `${path}/${asked.name}` : asked.name
      if (!isFolder(path)) return graphError(404, 'itemNotFound')
      if (isFolder(p) || this.files.has(p)) {
        if (asked['@microsoft.graph.conflictBehavior'] === 'fail') return graphError(409, 'nameAlreadyExists')
      }
      this.folders.add(p)
      return json(201, folderOf(p))
    }
    if (req.method === 'PUT' && tail === '/content') {
      const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
      if (!isFolder(parent)) return graphError(404, 'itemNotFound')
      const now = this.files.get(path)
      const ifMatch = req.headers['if-match']
      if (this.refusesEveryIfMatch && ifMatch !== undefined) return graphError(412, 'resourceModified')
      if (this.honoursIfMatch && ifMatch !== undefined && (!now || (ifMatch !== '*' && ifMatch !== now.eTag && ifMatch !== now.eTag.replace('{', 'c{')))) return graphError(412, 'resourceModified')
      if (this.honoursConflictFail && url.searchParams.get('@microsoft.graph.conflictBehavior') === 'fail' && now) return graphError(409, 'nameAlreadyExists')
      const stored = this.put(path, req.body ?? new Uint8Array())
      return json(now ? 200 : 201, itemOf(path, stored))
    }
    return graphError(405, 'invalidRequest')
  }

  /** As `fetch`, for the unit tests. */
  readonly fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries((init.headers ?? {}) as Record<string, string>)) headers[k.toLowerCase()] = v
    const body = init.body == null ? null
      : typeof init.body === 'string' ? enc.encode(init.body)
      : init.body instanceof URLSearchParams ? enc.encode(init.body.toString())
      : new Uint8Array(await (init.body as Blob).arrayBuffer())
    const res = this.handle({ url: String(input), method: init.method ?? 'GET', headers, body })
    return new Response(res.body as BodyInit, { status: res.status, headers: res.headers })
  }
}
