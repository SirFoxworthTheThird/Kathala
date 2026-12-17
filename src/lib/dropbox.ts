import { PlaceRefused } from '@/lib/syncTransport'
import {
  cloudAvailable, configuredClientId, loadAccount, noteSignIn, redirectUri, startSignIn, swapAccount, takeSignInNotice,
  takeSignInReturn, tokenSource,
} from '@/lib/oauth'

export { codeChallenge, redirectUri } from '@/lib/oauth'

/**
 * Signing in to Dropbox from a browser with no server of Kathala's own (#810).
 * The PKCE redirect, the return and the token refresh are shared with OneDrive
 * (`src/lib/oauth.ts`); what is Dropbox's is here.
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
const REVOKE_URL = 'https://api.dropboxapi.com/2/auth/token/revoke'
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
  return configuredClientId(import.meta.env.VITE_DROPBOX_CLIENT_ID as string | undefined, 'kathala-e2e-dropbox-client-id')
}

/** Whether Dropbox may be offered here: an app key, a browser rather than the desktop app, and the crypto PKCE needs. */
export function dropboxAvailable(): boolean {
  return cloudAvailable(dropboxClientId())
}

/** Send the reader to Dropbox to connect, keeping what the return needs. */
export async function startDropboxSignIn(): Promise<void> {
  const clientId = dropboxClientId()
  if (!clientId) throw new Error('Dropbox is not set up in this copy of Kathala.')
  await startSignIn('dropbox', AUTHORIZE, { client_id: clientId, token_access_type: 'offline' })
}

/** Keep a word about the sign-in for whatever asks next (`takeDropboxNotice`). */
export function noteDropbox(text: string) {
  noteSignIn('dropbox', text, DROPBOX_ACCOUNT_EVENT)
}

/** What the last sign-in said went wrong, once: null where nothing did. */
export function takeDropboxNotice(): string | null {
  return takeSignInNotice('dropbox')
}

/**
 * A return from signing in, taken off the address (`takeSignInReturn`), as
 * Dropbox's: the code and verifier to exchange, or an error to say.
 */
export function takeDropboxReturn(): { code: string; verifier: string } | { error: string } | null {
  const r = takeSignInReturn()
  if (!r) return null
  return 'code' in r ? { code: r.code, verifier: r.verifier } : { error: r.error }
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

export function loadDropboxAccount(): Promise<DropboxAccount | null> {
  return loadAccount<DropboxAccount>('dropbox')
}

export async function saveDropboxAccount(account: DropboxAccount): Promise<void> {
  await swapAccount<DropboxAccount>('dropbox', () => true, account, DROPBOX_ACCOUNT_EVENT)
}

/**
 * Forget the account here, and ask Dropbox to stop honouring its tokens, so
 * a copy of them left anywhere is worth nothing. Dropbox keeps the files; a
 * binding to it stays, and asks to connect again. Forgotten here first: the
 * revoke is a courtesy, and a device offline still disconnects.
 */
export async function clearDropboxAccount(fetchFn: typeof fetch = fetch): Promise<void> {
  const account = await loadDropboxAccount()
  await swapAccount<DropboxAccount>('dropbox', () => true, null, DROPBOX_ACCOUNT_EVENT)
  if (!account) return
  try {
    await fetchFn(REVOKE_URL, { method: 'POST', headers: { Authorization: `Bearer ${account.accessToken}` } })
  } catch {
    // Offline, or Dropbox down: the tokens are gone from here all the same.
  }
}

/** Dropbox refused the connection: the account is to be connected again. */
export class DropboxSignedOut extends PlaceRefused {
  constructor() {
    super('Kathala is no longer connected to Dropbox. Connect it again to carry on.')
    this.name = 'DropboxSignedOut'
  }
}

/**
 * An access token that works now: the kept one, or a new one from the refresh
 * token where it has run out, or where `fresh` (Dropbox refused the kept one).
 * Calls that find it run out together share one refresh.
 */
export const dropboxToken = tokenSource<DropboxAccount>({
  id: 'dropbox',
  event: DROPBOX_ACCOUNT_EVENT,
  refresh: (account, fetchFn) => {
    const clientId = dropboxClientId()
    return clientId ? fetchFn(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: account.refreshToken, client_id: clientId }),
    }) : null
  },
  signedOut: () => new DropboxSignedOut(),
  unreachable: (status) => new Error(`Dropbox could not be reached (${status}).`),
})
