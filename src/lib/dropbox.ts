import { ACCOUNTS, openDb } from '@/lib/folderSync'
import { PlaceRefused } from '@/lib/syncTransport'

/**
 * Signing in to Dropbox from a browser with no server of Kathala's own (#810).
 *
 * OAuth 2.0 with PKCE: the app proves it is the one that asked by keeping a
 * secret it made (the verifier) and sending only its hash (the challenge), so
 * there is no client secret to hide. The flow is a redirect, not a popup —
 * popups are unreliable in an installed app on a phone — so what the return
 * needs (the verifier, the state, where in the app to come back to) is kept in
 * `sessionStorage`, which survives the round trip in the same tab.
 *
 * Dropbox gives a refresh token to such an app (`token_access_type=offline`),
 * so the account stays connected until it is disconnected here or in Dropbox.
 * Tokens are kept in the folder-sync database (`accounts`), on this device only.
 *
 * Only offered where an app key is configured (`VITE_DROPBOX_CLIENT_ID`), and
 * not in the desktop app, which keeps a folder (a Dropbox folder included) and
 * cannot be returned to by a web redirect.
 */

const AUTHORIZE = 'https://www.dropbox.com/oauth2/authorize'
export const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token'
const ACCOUNT_URL = 'https://api.dropboxapi.com/2/users/get_current_account'
const PENDING = 'kathala-dropbox-pending'
/** Said on `window` when the connected account changes. */
export const DROPBOX_ACCOUNT_EVENT = 'kathala-dropbox-account'

export interface DropboxAccount {
  id: 'dropbox'
  refreshToken: string
  accessToken: string
  /** When the access token stops working, by this device's clock, with a minute to spare. */
  expiresAt: number
  /** The account's name, as Dropbox gives it, to show which account is connected. */
  name?: string
}

/** The app key, or null where none is configured. A build for the browser tests may set one at run time. */
export function dropboxClientId(): string | null {
  const configured = import.meta.env.VITE_DROPBOX_CLIENT_ID as string | undefined
  if (configured) return configured
  if (import.meta.env.DEV || import.meta.env.VITE_E2E) {
    try { return localStorage.getItem('kathala-e2e-dropbox-client-id') } catch { return null }
  }
  return null
}

/** Whether Dropbox may be offered here: an app key, a browser rather than the desktop app, and the crypto PKCE needs. */
export function dropboxAvailable(): boolean {
  if (typeof window === 'undefined') return false
  const electron = typeof (window as { electronAPI?: unknown }).electronAPI !== 'undefined'
  return !!dropboxClientId() && !electron && !!globalThis.crypto?.subtle
}

/**
 * Where Dropbox sends the reader back: this page, without its query or hash.
 * Registered in the Dropbox app's settings, so the same page opened as
 * `…/index.html` gives the address registered, `…/` (#815 review).
 */
export function redirectUri(): string {
  return `${location.origin}${location.pathname.replace(/\/index\.html$/, '/')}`
}

function base64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** A PKCE code challenge for `verifier` (RFC 7636, S256). */
export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64url(new Uint8Array(digest))
}

function randomString(bytes: number): string {
  const a = new Uint8Array(bytes)
  crypto.getRandomValues(a)
  return base64url(a)
}

interface Pending { verifier: string; state: string; back: string; at: number }

/** How long a sign-in may take before what it left here is not trusted. */
const PENDING_MS = 15 * 60_000

/*
  What the return needs is kept in sessionStorage, and in localStorage as
  well: an app installed to a phone's home screen can be brought back from
  Dropbox in another browsing context than the one that left, which has the
  same localStorage and not the same sessionStorage (#815 review). The state
  still has to match, and the copy is dropped at the return or once stale.
*/
function keepPending(p: Pending) {
  const text = JSON.stringify(p)
  sessionStorage.setItem(PENDING, text)
  try { localStorage.setItem(PENDING, text) } catch { /* sessionStorage holds it */ }
}

function readPending(): Pending | null {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const p = JSON.parse(store.getItem(PENDING) ?? 'null') as Pending | null
      if (p && typeof p.state === 'string' && Date.now() - (p.at ?? 0) < PENDING_MS) return p
    } catch { /* unreadable: look in the other */ }
  }
  return null
}

function dropPending() {
  try { sessionStorage.removeItem(PENDING) } catch { /* nothing to drop */ }
  try { localStorage.removeItem(PENDING) } catch { /* nothing to drop */ }
}

/** Send the reader to Dropbox to connect, keeping what the return needs. */
export async function startDropboxSignIn(): Promise<void> {
  const clientId = dropboxClientId()
  if (!clientId) throw new Error('Dropbox is not set up in this copy of Kathala.')
  const verifier = randomString(48)
  const state = randomString(16)
  keepPending({ verifier, state, back: location.hash, at: Date.now() })
  const url = new URL(AUTHORIZE)
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    code_challenge: await codeChallenge(verifier),
    code_challenge_method: 'S256',
    token_access_type: 'offline',
    redirect_uri: redirectUri(),
    state,
  }).toString()
  location.assign(url.toString())
}

/** What a sign-in that came back without connecting says, for the next panel or dialog to show. */
const NOTICE = 'kathala-dropbox-notice'

/** Keep a word about the sign-in for whatever asks next (`takeDropboxNotice`). */
export function noteDropbox(text: string) {
  try { sessionStorage.setItem(NOTICE, text) } catch { /* said in the console only */ }
  console.error('Dropbox did not connect:', text)
  announceDropbox()
}

/** What the last sign-in said went wrong, once: null where nothing did. */
export function takeDropboxNotice(): string | null {
  try {
    const text = sessionStorage.getItem(NOTICE)
    if (text !== null) sessionStorage.removeItem(NOTICE)
    return text
  } catch { return null }
}

/**
 * On starting, take a return from Dropbox off the address — at once, before
 * the app reads it — and put back where the reader was. Gives the code to
 * exchange, an error to say, or null where this is no return from Dropbox.
 *
 * A return this device did not start, or started too long ago, is taken off
 * the address too, and said: a code left in the address was a code in the
 * history, and a sign-in that came back to nothing looked like one that had
 * not happened (#815 review).
 */
export function takeDropboxReturn(): { code: string; verifier: string } | { error: string } | null {
  const params = new URLSearchParams(location.search)
  const code = params.get('code'), state = params.get('state'), error = params.get('error')
  if (!state || (!code && !error)) return null
  const pending = readPending()
  dropPending()
  history.replaceState(null, '', `${location.pathname}${pending?.state === state ? pending.back || '' : location.hash}`)
  if (!pending || pending.state !== state) return { error: 'This Dropbox sign-in was not started here, or took too long. Connect Dropbox again.' }
  if (error || !code) return { error: params.get('error_description') ?? error ?? 'Dropbox did not connect.' }
  return { code, verifier: pending.verifier }
}

/** Exchange a code from Dropbox for tokens, and keep the account. */
export async function finishDropboxSignIn(code: string, verifier: string, fetchFn: typeof fetch = fetch): Promise<DropboxAccount> {
  const clientId = dropboxClientId()
  if (!clientId) throw new Error('Dropbox is not set up in this copy of Kathala.')
  const res = await fetchFn(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ code, grant_type: 'authorization_code', code_verifier: verifier, client_id: clientId, redirect_uri: redirectUri() }),
  })
  if (!res.ok) throw new Error(`Dropbox did not connect (${res.status}).`)
  const t = await res.json() as { access_token: string; refresh_token: string; expires_in: number }
  const account: DropboxAccount = { id: 'dropbox', accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: Date.now() + (t.expires_in - 60) * 1000 }
  try {
    const me = await fetchFn(ACCOUNT_URL, { method: 'POST', headers: { Authorization: `Bearer ${account.accessToken}` } })
    if (me.ok) account.name = ((await me.json()) as { name?: { display_name?: string } }).name?.display_name
  } catch {
    // The name only says which account it is; the connection stands without it.
  }
  await saveDropboxAccount(account)
  return account
}

export async function loadDropboxAccount(): Promise<DropboxAccount | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction(ACCOUNTS, 'readonly').objectStore(ACCOUNTS).get('dropbox')
    req.onsuccess = () => { db.close(); resolve((req.result as DropboxAccount | undefined) ?? null) }
    req.onerror = () => { db.close(); reject(req.error) }
  })
}

export async function saveDropboxAccount(account: DropboxAccount): Promise<void> {
  await swapAccount(() => true, account)
}

/**
 * Put `next` in place of the account (null: forget it), in one transaction,
 * only where `still` holds of the account there now. A refresh reads the
 * account, waits on the network, and then writes: without the check, a
 * Disconnect or a new sign-in made while it waited was undone by it (#815
 * review). Gives whether it was written.
 */
async function swapAccount(still: (now: DropboxAccount | null) => boolean, next: DropboxAccount | null, announce = true): Promise<boolean> {
  const db = await openDb()
  const done = await new Promise<boolean>((resolve, reject) => {
    const tx = db.transaction(ACCOUNTS, 'readwrite')
    const store = tx.objectStore(ACCOUNTS)
    let wrote = false
    const req = store.get('dropbox')
    req.onsuccess = () => {
      if (!still((req.result as DropboxAccount | undefined) ?? null)) return
      wrote = true
      if (next) store.put(next)
      else store.delete('dropbox')
    }
    tx.oncomplete = () => { db.close(); resolve(wrote) }
    tx.onerror = () => { db.close(); reject(tx.error) }
  })
  if (done && announce) announceDropbox()
  return done
}

const REVOKE_URL = 'https://api.dropboxapi.com/2/auth/token/revoke'

/**
 * Forget the account here, and ask Dropbox to stop honouring its tokens, so
 * a copy of them left anywhere is worth nothing. Dropbox keeps the files; a
 * binding to it stays, and asks to connect again. Forgotten here first: the
 * revoke is a courtesy, and a device offline still disconnects.
 */
export async function clearDropboxAccount(fetchFn: typeof fetch = fetch): Promise<void> {
  const account = await loadDropboxAccount()
  await swapAccount(() => true, null)
  if (!account) return
  try {
    await fetchFn(REVOKE_URL, { method: 'POST', headers: { Authorization: `Bearer ${account.accessToken}` } })
  } catch {
    // Offline, or Dropbox down: the tokens are gone from here all the same.
  }
}

function announceDropbox() {
  try { window.dispatchEvent(new Event(DROPBOX_ACCOUNT_EVENT)) } catch { /* no window */ }
}

/** Dropbox refused the connection: the account is to be connected again. */
export class DropboxSignedOut extends PlaceRefused {
  constructor() {
    super('Kathala is no longer connected to Dropbox. Connect it again to carry on.')
    this.name = 'DropboxSignedOut'
  }
}

/** The account changed while a refresh waited: read it again. */
const CHANGED = Symbol('changed')

/** The one refresh in flight, for the refresh token it was made with. */
let refreshing: { refreshToken: string; done: Promise<string | typeof CHANGED> } | null = null

async function refresh(account: DropboxAccount, fetchFn: typeof fetch): Promise<string | typeof CHANGED> {
  const clientId = dropboxClientId()
  const same = (now: DropboxAccount | null) => now?.refreshToken === account.refreshToken
  const res = clientId ? await fetchFn(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: account.refreshToken, client_id: clientId }),
  }) : null
  if (!res || res.status === 400 || res.status === 401) {
    /*
      Refused: the connection was revoked, in Dropbox or by a Disconnect
      elsewhere. It is forgotten here too, so every reader of it sees it gone
      and the panel offers Connect Dropbox. Kept, it read as connected while
      nothing could be written, and backup stopped without a word (#815
      review).
    */
    if (!(await swapAccount(same, null)) && await loadDropboxAccount()) return CHANGED
    throw new DropboxSignedOut()
  }
  if (!res.ok) throw new Error(`Dropbox could not be reached (${res.status}).`)
  const t = await res.json() as { access_token: string; expires_in: number }
  const next = { ...account, accessToken: t.access_token, expiresAt: Date.now() + (t.expires_in - 60) * 1000 }
  /*
    Not announced: the same account with a new token is no change to anyone
    reading the account. Announced, every reader of the standing looked again,
    and a look that renewed the token announced again — where Dropbox renewed
    and still refused, the looks never settled, and the chip kept saying
    *Backed up* (#815 review).
  */
  if (await swapAccount(same, next, false)) return next.accessToken
  return CHANGED
}

/**
 * An access token that works now: the kept one, or a new one from the refresh
 * token where it has run out, or where `fresh` (Dropbox refused the kept one).
 * Calls that find it run out together share one refresh.
 */
export async function dropboxToken(fresh = false, fetchFn: typeof fetch = fetch): Promise<string> {
  for (let tries = 0; tries < 3; tries++) {
    const account = await loadDropboxAccount()
    if (!account) throw new DropboxSignedOut()
    if (!fresh && account.expiresAt > Date.now()) return account.accessToken
    if (refreshing?.refreshToken !== account.refreshToken) {
      const mine: { refreshToken: string; done: Promise<string | typeof CHANGED> } = { refreshToken: account.refreshToken, done: refresh(account, fetchFn) }
      refreshing = mine
      void mine.done.finally(() => { if (refreshing === mine) refreshing = null }).catch(() => {})
    }
    const got = await refreshing!.done
    if (got !== CHANGED) return got
    // Disconnected, or connected afresh, while it waited: the account now is the one to use.
    fresh = false
  }
  throw new DropboxSignedOut()
}
