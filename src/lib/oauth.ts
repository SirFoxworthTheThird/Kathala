import { ACCOUNTS, openDb } from '@/lib/folderSync'
import type { PlaceRefused } from '@/lib/syncTransport'

/**
 * Signing in to a cloud from a browser with no server of Kathala's own: what
 * Dropbox (#810) and OneDrive share.
 *
 * OAuth 2.0 with PKCE: the app proves it is the one that asked by keeping a
 * secret it made (the verifier) and sending only its hash (the challenge), so
 * there is no client secret to hide. The flow is a redirect, not a popup —
 * popups are unreliable in an installed app on a phone — so what the return
 * needs is kept across the round trip, and the return is taken off the
 * address before the app's router reads it (`src/lib/signInReturn.ts`).
 *
 * Each cloud keeps its account in the folder-sync database's `accounts` store
 * under its own id, and says when it changes with its own window event.
 */

export type Provider = 'dropbox' | 'onedrive'
export const PROVIDERS: Provider[] = ['dropbox', 'onedrive']
const LABEL: Record<Provider, string> = { dropbox: 'Dropbox', onedrive: 'OneDrive' }

/** An app key, or null where none is configured. A build for the browser tests may set one at run time. */
export function configuredClientId(configured: string | undefined, e2eKey: string): string | null {
  if (configured) return configured
  if (import.meta.env.DEV || import.meta.env.VITE_E2E) {
    try { return localStorage.getItem(e2eKey) } catch { return null }
  }
  return null
}

/** Whether a cloud may be offered here: an app key, a browser rather than the desktop app, and the crypto PKCE needs. */
export function cloudAvailable(clientId: string | null): boolean {
  if (typeof window === 'undefined') return false
  const electron = typeof (window as { electronAPI?: unknown }).electronAPI !== 'undefined'
  return !!clientId && !electron && !!globalThis.crypto?.subtle
}

/**
 * Where a cloud sends the reader back: this page, without its query or hash.
 * Registered in the cloud's app settings, so the same page opened as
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

export function randomString(bytes: number): string {
  const a = new Uint8Array(bytes)
  crypto.getRandomValues(a)
  return base64url(a)
}

interface Pending { verifier: string; state: string; back: string; at: number }

/** How long a sign-in may take before what it left here is not trusted. */
const PENDING_MS = 15 * 60_000
const pendingKey = (provider: Provider) => `kathala-${provider}-pending`

/*
  What the return needs is kept in sessionStorage, and in localStorage as
  well: an app installed to a phone's home screen can be brought back in
  another browsing context than the one that left, which has the same
  localStorage and not the same sessionStorage (#815 review). The state still
  has to match, and the copy is dropped at the return or once stale.
*/
function keepPending(provider: Provider, p: Pending) {
  const text = JSON.stringify(p)
  sessionStorage.setItem(pendingKey(provider), text)
  try { localStorage.setItem(pendingKey(provider), text) } catch { /* sessionStorage holds it */ }
}

/** What a sign-in to `provider` left here, stale or not. */
function readPending(provider: Provider): (Pending & { stale: boolean }) | null {
  let stale: Pending | null = null
  for (const store of [sessionStorage, localStorage]) {
    try {
      const p = JSON.parse(store.getItem(pendingKey(provider)) ?? 'null') as Pending | null
      if (!p || typeof p.state !== 'string') continue
      if (Date.now() - (p.at ?? 0) < PENDING_MS) return { ...p, stale: false }
      stale ??= p
    } catch { /* unreadable: look in the other */ }
  }
  return stale ? { ...stale, stale: true } : null
}

function dropPending(provider: Provider) {
  try { sessionStorage.removeItem(pendingKey(provider)) } catch { /* nothing to drop */ }
  try { localStorage.removeItem(pendingKey(provider)) } catch { /* nothing to drop */ }
}

/**
 * Send the reader to `authorize` to connect, keeping what the return needs.
 * `params` are the cloud's own, besides the PKCE, state and redirect ones.
 */
export async function startSignIn(provider: Provider, authorize: string, params: Record<string, string>): Promise<void> {
  const verifier = randomString(48)
  const state = randomString(16)
  keepPending(provider, { verifier, state, back: location.hash, at: Date.now() })
  const url = new URL(authorize)
  url.search = new URLSearchParams({
    ...params,
    response_type: 'code',
    code_challenge: await codeChallenge(verifier),
    code_challenge_method: 'S256',
    redirect_uri: redirectUri(),
    state,
  }).toString()
  location.assign(url.toString())
}

const noticeKey = (provider: Provider) => `kathala-${provider}-notice`

/** Keep a word about a sign-in that came back without connecting, for whatever asks next (`takeSignInNotice`). */
export function noteSignIn(provider: Provider, text: string, event: string) {
  try { sessionStorage.setItem(noticeKey(provider), text) } catch { /* said in the console only */ }
  console.error(`${LABEL[provider]} did not connect:`, text)
  announce(event)
}

/** What the last sign-in to `provider` said went wrong, once: null where nothing did. */
export function takeSignInNotice(provider: Provider): string | null {
  try {
    const text = sessionStorage.getItem(noticeKey(provider))
    if (text !== null) sessionStorage.removeItem(noticeKey(provider))
    return text
  } catch { return null }
}

export type SignInReturn =
  | { provider: Provider; code: string; verifier: string }
  | { provider?: Provider; error: string }

/**
 * On starting, take a return from a cloud off the address — at once, before
 * the app reads it — and put back where the reader was. Gives the cloud and
 * the code to exchange, an error to say, or null where this is no return.
 * Which cloud it is from is the one whose sign-in left the matching state.
 *
 * A return this device did not start, or started too long ago, is taken off
 * the address too, and said: a code left in the address was a code in the
 * history, and a sign-in that came back to nothing looked like one that had
 * not happened (#815 review).
 */
export function takeSignInReturn(): SignInReturn | null {
  const params = new URLSearchParams(location.search)
  const code = params.get('code'), state = params.get('state'), error = params.get('error')
  if (!state || (!code && !error)) return null
  // The cloud is the one whose sign-in left this state, stale or not: one left too long is still that cloud's to say
  // so, where it used to match neither and be said by both (#817 review).
  const provider = PROVIDERS.find((p) => readPending(p)?.state === state)
  const pending = provider ? readPending(provider) : null
  if (provider) dropPending(provider)
  else PROVIDERS.forEach(dropPending)
  history.replaceState(null, '', `${location.pathname}${pending ? pending.back || '' : location.hash}`)
  if (!provider || !pending) return { error: 'This sign-in was not started here. Connect again.' }
  if (pending.stale) return { provider, error: `This ${LABEL[provider]} sign-in took too long. Connect ${LABEL[provider]} again.` }
  if (error || !code) return { provider, error: params.get('error_description') ?? error ?? `${LABEL[provider]} did not connect.` }
  return { provider, code, verifier: pending.verifier }
}

function announce(event: string) {
  try { window.dispatchEvent(new Event(event)) } catch { /* no window */ }
}

/** An account kept in the `accounts` store. */
export async function loadAccount<A>(id: string): Promise<A | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction(ACCOUNTS, 'readonly').objectStore(ACCOUNTS).get(id)
    req.onsuccess = () => { db.close(); resolve((req.result as A | undefined) ?? null) }
    req.onerror = () => { db.close(); reject(req.error) }
  })
}

/**
 * Put `next` in place of the account `id` (null: forget it), in one
 * transaction, only where `still` holds of the account there now. A refresh
 * reads the account, waits on the network, and then writes: without the
 * check, a Disconnect or a new sign-in made while it waited was undone by it
 * (#815 review). Gives whether it was written; says so on `event` where
 * `announceIt`.
 */
export async function swapAccount<A>(
  id: string, still: (now: A | null) => boolean, next: A | null, event: string, announceIt = true,
): Promise<boolean> {
  const db = await openDb()
  const done = await new Promise<boolean>((resolve, reject) => {
    const tx = db.transaction(ACCOUNTS, 'readwrite')
    const store = tx.objectStore(ACCOUNTS)
    let wrote = false
    const req = store.get(id)
    req.onsuccess = () => {
      if (!still((req.result as A | undefined) ?? null)) return
      wrote = true
      if (next) store.put(next)
      else store.delete(id)
    }
    tx.oncomplete = () => { db.close(); resolve(wrote) }
    tx.onerror = () => { db.close(); reject(tx.error) }
  })
  if (done && announceIt) announce(event)
  return done
}

/** What every cloud account holds to stay connected. */
export interface TokenAccount {
  id: string
  refreshToken: string
  accessToken: string
  /** When the access token stops working, by this device's clock, with a minute to spare. */
  expiresAt: number
}

/** The account changed while a refresh waited: read it again. */
const CHANGED = Symbol('changed')

/**
 * An access token source for one cloud: the kept token while it lasts, a new
 * one from the refresh token where it has run out or where `fresh` (the cloud
 * refused the kept one). Calls that find it run out together share one
 * refresh, which writes only over the account it was made for (#815 review).
 *
 * A refresh the cloud refuses (400, 401) forgets the account, so every reader
 * sees it gone and the panel offers to connect again; kept, it read as
 * connected while nothing could be written, and backup stopped without a word
 * (#815 review). A refresh that renews the same account is not announced: it
 * is no change to anyone reading it, and announced it set every reader of the
 * standing looking again, each look renewing again (#815 review).
 */
export function tokenSource<A extends TokenAccount>(options: {
  id: string
  event: string
  /** The refresh request, or null where this copy of Kathala has no app key. */
  refresh: (account: A, fetchFn: typeof fetch) => Promise<Response> | null
  signedOut: () => PlaceRefused
  unreachable: (status: number) => Error
}): (fresh?: boolean, fetchFn?: typeof fetch) => Promise<string> {
  let refreshing: { refreshToken: string; done: Promise<string | typeof CHANGED> } | null = null

  async function refresh(account: A, fetchFn: typeof fetch): Promise<string | typeof CHANGED> {
    const same = (now: A | null) => now?.refreshToken === account.refreshToken
    const asked = options.refresh(account, fetchFn)
    const res = asked ? await asked : null
    if (!res || res.status === 400 || res.status === 401) {
      if (!(await swapAccount<A>(options.id, same, null, options.event)) && await loadAccount<A>(options.id)) return CHANGED
      throw options.signedOut()
    }
    if (!res.ok) throw options.unreachable(res.status)
    const t = await res.json() as { access_token: string; expires_in: number; refresh_token?: string }
    // A cloud that rotates refresh tokens (OneDrive) gives a new one with each refresh; it is the one to keep.
    const next: A = { ...account, accessToken: t.access_token, expiresAt: Date.now() + (t.expires_in - 60) * 1000, refreshToken: t.refresh_token ?? account.refreshToken }
    if (await swapAccount<A>(options.id, same, next, options.event, false)) return next.accessToken
    return CHANGED
  }

  return async function token(fresh = false, fetchFn: typeof fetch = fetch): Promise<string> {
    for (let tries = 0; tries < 3; tries++) {
      const account = await loadAccount<A>(options.id)
      if (!account) throw options.signedOut()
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
    throw options.signedOut()
  }
}
