import { ACCOUNTS, openDb } from '@/lib/folderSync'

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

/** Where Dropbox sends the reader back: this page, without its query or hash. Registered in the Dropbox app's settings. */
export function redirectUri(): string {
  return `${location.origin}${location.pathname}`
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

/** Send the reader to Dropbox to connect, keeping what the return needs. */
export async function startDropboxSignIn(): Promise<void> {
  const clientId = dropboxClientId()
  if (!clientId) throw new Error('Dropbox is not set up in this copy of Kathala.')
  const verifier = randomString(48)
  const state = randomString(16)
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state, back: location.hash }))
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

/**
 * On starting, take a return from Dropbox off the address — at once, before
 * the app reads it — and put back where the reader was. Gives the code to
 * exchange, or null where this is no return from Dropbox, or not one this tab
 * started (its state does not match).
 */
export function takeDropboxReturn(): { code: string; verifier: string } | { error: string } | null {
  const params = new URLSearchParams(location.search)
  const code = params.get('code'), state = params.get('state'), error = params.get('error')
  if (!state || (!code && !error)) return null
  let pending: { verifier: string; state: string; back: string } | null = null
  try { pending = JSON.parse(sessionStorage.getItem(PENDING) ?? 'null') } catch { pending = null }
  if (!pending || pending.state !== state) return null
  sessionStorage.removeItem(PENDING)
  history.replaceState(null, '', `${location.pathname}${pending.back || ''}`)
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
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ACCOUNTS, 'readwrite')
    tx.objectStore(ACCOUNTS).put(account)
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror = () => { db.close(); reject(tx.error) }
  })
  announceDropbox()
}

/** Forget the account here. Dropbox keeps the files; a binding to it stays, and asks to connect again. */
export async function clearDropboxAccount(): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ACCOUNTS, 'readwrite')
    tx.objectStore(ACCOUNTS).delete('dropbox')
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror = () => { db.close(); reject(tx.error) }
  })
  announceDropbox()
}

function announceDropbox() {
  try { window.dispatchEvent(new Event(DROPBOX_ACCOUNT_EVENT)) } catch { /* no window */ }
}

/** Dropbox refused the connection: the account is to be connected again. */
export class DropboxSignedOut extends Error {
  constructor() {
    super('Kathala is no longer connected to Dropbox. Connect it again to carry on.')
    this.name = 'DropboxSignedOut'
  }
}

/**
 * An access token that works now: the kept one, or a new one from the refresh
 * token where it has run out, or where `fresh` (Dropbox refused the kept one).
 */
export async function dropboxToken(fresh = false, fetchFn: typeof fetch = fetch): Promise<string> {
  const account = await loadDropboxAccount()
  if (!account) throw new DropboxSignedOut()
  if (!fresh && account.expiresAt > Date.now()) return account.accessToken
  const clientId = dropboxClientId()
  if (!clientId) throw new DropboxSignedOut()
  const res = await fetchFn(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: account.refreshToken, client_id: clientId }),
  })
  if (res.status === 400 || res.status === 401) throw new DropboxSignedOut()
  if (!res.ok) throw new Error(`Dropbox could not be reached (${res.status}).`)
  const t = await res.json() as { access_token: string; expires_in: number }
  const next = { ...account, accessToken: t.access_token, expiresAt: Date.now() + (t.expires_in - 60) * 1000 }
  await saveDropboxAccount(next)
  return next.accessToken
}
