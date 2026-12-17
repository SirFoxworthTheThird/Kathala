import { createHash } from 'node:crypto'

/**
 * Dropbox's HTTP API as far as Kathala uses it (#810), held in memory: the
 * authorize step, the token endpoint, the account, file metadata, folder
 * listing, download and upload, with Dropbox's revs, conflicts and 401s. No
 * app imports, and run in Node either way, so the unit tests (through `fetch`)
 * and the browser spec (through Playwright's routing) talk to the same Dropbox.
 *
 * Where Dropbox is strict, so is this (#815 review): a code is exchanged only
 * with the verifier whose challenge it was issued for, and the same redirect
 * address; and an upload's conflicts are Dropbox's, which without
 * `strict_conflict` let an `update` re-create a deleted file and accept
 * identical content at a stale rev.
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

interface Stored { data: Uint8Array; rev: string; modified: string; name: string }

const enc = new TextEncoder()
const dec = new TextDecoder()

export class FakeDropbox {
  /** Files by lowercase path, as Dropbox matches paths. */
  readonly files = new Map<string, Stored>()
  /** Every API call made, as `endpoint path`, so a test can say what travelled. */
  readonly calls: string[] = []
  accessToken = 'access-1'
  refreshToken = 'refresh-1'
  /** Refuse every file request, whatever the token: a connection that renews and still is not let in. */
  refusesFiles = false
  /** How many entries a listing gives per page, so a test can make it page. */
  pageSize = 1000
  /** Codes the token endpoint has exchanged, and the verifier each was exchanged with. */
  readonly codes = new Map<string, string>()
  /** Codes the authorize step has issued, with what the exchange must match. */
  private issued = new Map<string, { challenge: string; method: string; redirectUri: string; clientId: string }>()
  private revs = 0
  private tokens = 1
  now: () => number = () => Date.now()

  /** Another device writing a file: a new rev, now. */
  put(path: string, text: string | Uint8Array): Stored {
    const data = typeof text === 'string' ? enc.encode(text) : text
    const stored: Stored = { data, rev: `rev${(++this.revs).toString(16).padStart(9, '0')}`, modified: new Date(this.now()).toISOString().replace(/\.\d{3}Z$/, 'Z'), name: path.split('/').pop()! }
    this.files.set(path.toLowerCase(), stored)
    return stored
  }

  text(path: string): string | null {
    const f = this.files.get(path.toLowerCase())
    return f ? dec.decode(f.data) : null
  }

  /** Make the current access token stop working, as an expired one does. */
  expireToken(): void {
    this.accessToken = `access-${++this.tokens}-unissued`
  }

  /**
   * The reader allowing access at Dropbox's authorize address: a code for what
   * was asked, to come back with. Gives the address Dropbox sends the reader to.
   */
  authorize(asked: URL, code = 'the-code'): string {
    const q = asked.searchParams
    this.issued.set(code, { challenge: q.get('code_challenge') ?? '', method: q.get('code_challenge_method') ?? '', redirectUri: q.get('redirect_uri') ?? '', clientId: q.get('client_id') ?? '' })
    return `${q.get('redirect_uri')}?code=${encodeURIComponent(code)}&state=${encodeURIComponent(q.get('state') ?? '')}`
  }

  handle(req: FakeRequest): FakeResponse {
    const url = new URL(req.url)
    const json = (status: number, value: unknown, headers: Record<string, string> = {}): FakeResponse =>
      ({ status, headers: { 'Content-Type': 'application/json', ...headers }, body: enc.encode(JSON.stringify(value)) })
    const fail = (summary: string, status = 409) => json(status, { error_summary: summary, error: { '.tag': summary.split('/')[0] } })

    if (url.pathname === '/oauth2/token') {
      const form = new URLSearchParams(req.body ? dec.decode(req.body) : '')
      this.calls.push(`oauth2/token ${form.get('grant_type')}`)
      if (form.get('grant_type') === 'authorization_code') {
        const code = form.get('code') ?? '', verifier = form.get('code_verifier') ?? ''
        const issued = this.issued.get(code)
        if (!verifier || !form.get('client_id')) return json(400, { error: 'invalid_request' })
        // RFC 7636: the verifier's S256 hash is the challenge the code was issued for.
        const challenge = createHash('sha256').update(verifier).digest('base64url')
        if (!issued || issued.method !== 'S256' || issued.challenge !== challenge || issued.clientId !== form.get('client_id')) return json(400, { error: 'invalid_grant', error_description: 'code verifier does not match the challenge' })
        if (issued.redirectUri !== form.get('redirect_uri')) return json(400, { error: 'invalid_grant', error_description: 'redirect_uri mismatch' })
        this.issued.delete(code)
        this.codes.set(code, verifier)
        this.accessToken = `access-${++this.tokens}`
        return json(200, { access_token: this.accessToken, refresh_token: this.refreshToken, expires_in: 14400, token_type: 'bearer' })
      }
      if (form.get('grant_type') === 'refresh_token') {
        if (form.get('refresh_token') !== this.refreshToken) return json(400, { error: 'invalid_grant' })
        this.accessToken = `access-${++this.tokens}`
        return json(200, { access_token: this.accessToken, expires_in: 14400, token_type: 'bearer' })
      }
      return json(400, { error: 'unsupported_grant_type' })
    }

    if (req.headers.authorization !== `Bearer ${this.accessToken}` || (this.refusesFiles && !url.pathname.includes('/users/'))) {
      this.calls.push(`401 ${url.pathname}`)
      return json(401, { error_summary: 'expired_access_token/', error: { '.tag': 'expired_access_token' } })
    }

    const endpoint = url.pathname.replace(/^\/2\//, '')
    if (endpoint === 'users/get_current_account') {
      this.calls.push(endpoint)
      return json(200, { name: { display_name: 'Test Writer' } })
    }

    if (endpoint === 'auth/token/revoke') {
      // Every token of the connection stops working: the access token, and the refresh token behind it.
      this.calls.push(endpoint)
      this.refreshToken = `refresh-revoked-${++this.tokens}`
      this.expireToken()
      return json(200, null)
    }

    const argHeader = req.headers['dropbox-api-arg']
    if (argHeader !== undefined && /[^\x20-\x7e]/.test(argHeader)) return json(400, { error_summary: 'Dropbox-API-Arg is not ASCII' })
    const arg = (argHeader !== undefined ? JSON.parse(argHeader) : JSON.parse(req.body ? dec.decode(req.body) : '{}')) as Record<string, unknown>
    this.calls.push(`${endpoint} ${String(arg.path ?? arg.cursor ?? '')}`)
    const meta = (f: Stored, path: string) => ({ '.tag': 'file', name: f.name, path_display: path, rev: f.rev, size: f.data.length, server_modified: f.modified })

    if (endpoint === 'files/get_metadata') {
      const path = String(arg.path)
      const f = this.files.get(path.toLowerCase())
      if (f) return json(200, meta(f, path))
      if ([...this.files.keys()].some((k) => k.startsWith(`${path.toLowerCase()}/`))) return json(200, { '.tag': 'folder', name: path.split('/').pop(), path_display: path })
      return fail('path/not_found/')
    }

    if (endpoint === 'files/list_folder' || endpoint === 'files/list_folder/continue') {
      const [folder, start] = endpoint === 'files/list_folder' ? [String(arg.path).toLowerCase(), 0] : String(arg.cursor).split('|').map((x, i) => (i ? Number(x) : x)) as [string, number]
      const prefix = `${folder}/`
      const entries = [...this.files].filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/')).sort(([a], [b]) => (a < b ? -1 : 1))
      if (entries.length === 0 && folder !== '') return fail('path/not_found/')
      const page = entries.slice(start, start + this.pageSize)
      const next = start + page.length
      return json(200, { entries: page.map(([k, f]) => meta(f, k)), cursor: `${folder}|${next}`, has_more: next < entries.length })
    }

    if (endpoint === 'files/download') {
      const path = String(arg.path)
      const f = this.files.get(path.toLowerCase())
      if (!f) return fail('path/not_found/')
      // Headers carry ASCII only: Dropbox escapes the rest, as it asks of the argument header.
      const result = JSON.stringify(meta(f, path)).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
      return { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Result': result }, body: f.data }
    }

    if (endpoint === 'files/upload') {
      const path = String(arg.path)
      const mode = arg.mode as { '.tag': string; update?: string }
      const now = this.files.get(path.toLowerCase())
      const body = req.body ?? new Uint8Array()
      let conflict = mode['.tag'] === 'add' ? !!now : mode['.tag'] === 'update' ? (!now || now.rev !== mode.update) : false
      if (conflict && arg.strict_conflict !== true) {
        // Not strict: an update of a file since deleted writes it again, and content already there is no conflict.
        if (!now) conflict = false
        else if (now.data.length === body.length && now.data.every((b, i) => b === body[i])) return json(200, meta(now, path))
      }
      if (conflict) {
        if (arg.autorename !== true) return fail('path/conflict/file/')
        const renamed = path.replace(/(\.[^./]*)?$/, ' (1)$1')
        return json(200, meta(this.put(renamed, body), renamed))
      }
      return json(200, meta(this.put(path, body), path))
    }

    return json(404, { error_summary: `unknown endpoint ${endpoint}` })
  }

  /** As \`fetch\`, for the unit tests. */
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
