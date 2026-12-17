import { PlaceRefused } from '@/lib/syncTransport'
import {
  cloudAvailable, configuredClientId, loadAccount, noteSignIn, redirectUri, startSignIn, swapAccount, takeSignInNotice,
  tokenSource,
} from '@/lib/oauth'

/**
 * Signing in to OneDrive from a browser with no server of Kathala's own — the
 * same PKCE redirect as Dropbox (`src/lib/oauth.ts`), against Microsoft's
 * identity platform, for **personal Microsoft accounts** (the `consumers`
 * authority).
 *
 * What the experiment (`docs/records/onedrive-experiment.md`) measured: the
 * token endpoint and Microsoft Graph let a page in. What it took from
 * Microsoft's documentation, and what this is built on until a real
 * registration shows otherwise:
 * - A browser app is registered as a "Single-page application", the only kind
 *   whose code may be redeemed from a page, with no secret.
 * - Its refresh token lasts **about a day** from signing in, and a refresh
 *   does not extend it. So a OneDrive connection ends a day after it is made,
 *   and backup pauses — said on the chip and in the panel, with Connect
 *   OneDrive — until the reader signs in again. It is not hidden: a refresh
 *   refused forgets the account, as a revoked Dropbox connection does.
 * - Microsoft rotates refresh tokens: each refresh gives a new one, kept.
 * - The app folder (`Files.ReadWrite.AppFolder`, `Apps/<the app's name>`) is
 *   for personal accounts only, so the authority is `consumers`.
 *
 * Only offered where an app key is configured (`VITE_ONEDRIVE_CLIENT_ID`), and
 * not in the desktop app.
 */

const AUTHORITY = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
export const ONEDRIVE_TOKEN_URL = `${AUTHORITY}/token`
const AUTHORIZE = `${AUTHORITY}/authorize`
/** The scopes asked for: the app folder, a refresh token, and the reader's name to show which account it is. */
export const ONEDRIVE_SCOPE = 'openid profile offline_access Files.ReadWrite.AppFolder'
/** Said on `window` when the connected account changes. */
export const ONEDRIVE_ACCOUNT_EVENT = 'kathala-onedrive-account'

export interface OneDriveAccount {
  id: 'onedrive'
  refreshToken: string
  accessToken: string
  /** When the access token stops working, by this device's clock, with a minute to spare. */
  expiresAt: number
  /** When the reader signed in: the connection ends about a day after it, whatever is refreshed. */
  signedInAt: number
  /** The account's name, from the sign-in's ID token, to show which account is connected. */
  name?: string
}

/** The app key (the application's client id), or null where none is configured. */
export function onedriveClientId(): string | null {
  return configuredClientId(import.meta.env.VITE_ONEDRIVE_CLIENT_ID as string | undefined, 'kathala-e2e-onedrive-client-id')
}

/** Whether OneDrive may be offered here: an app key, a browser rather than the desktop app, and the crypto PKCE needs. */
export function onedriveAvailable(): boolean {
  return cloudAvailable(onedriveClientId())
}

/** Send the reader to Microsoft to connect, keeping what the return needs. */
export async function startOneDriveSignIn(): Promise<void> {
  const clientId = onedriveClientId()
  if (!clientId) throw new Error('OneDrive is not set up in this copy of Kathala.')
  await startSignIn('onedrive', AUTHORIZE, { client_id: clientId, scope: ONEDRIVE_SCOPE, response_mode: 'query' })
}

export function noteOneDrive(text: string) {
  noteSignIn('onedrive', text, ONEDRIVE_ACCOUNT_EVENT)
}

export function takeOneDriveNotice(): string | null {
  return takeSignInNotice('onedrive')
}

/** The reader's name in an ID token's claims, read without checking it: it only says which account this is. */
export function nameInIdToken(idToken: string | undefined): string | undefined {
  try {
    const part = idToken?.split('.')[1]
    if (!part) return undefined
    const json = decodeURIComponent(Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''))
    const claims = JSON.parse(json) as { name?: string; preferred_username?: string }
    return claims.name || claims.preferred_username || undefined
  } catch {
    return undefined
  }
}

/** Exchange a code from Microsoft for tokens, and keep the account. */
export async function finishOneDriveSignIn(code: string, verifier: string, fetchFn: typeof fetch = fetch): Promise<OneDriveAccount> {
  const clientId = onedriveClientId()
  if (!clientId) throw new Error('OneDrive is not set up in this copy of Kathala.')
  const res = await fetchFn(ONEDRIVE_TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri(), scope: ONEDRIVE_SCOPE }),
  })
  if (!res.ok) {
    // Microsoft says why in the body, with its AADSTS code; it is what a reader, or whoever set the app up, needs.
    let why = ''
    try { why = ((await res.json()) as { error_description?: string }).error_description?.split('\n')[0] ?? '' } catch { why = '' }
    throw new Error(`OneDrive did not connect (${res.status})${why ? `: ${why}` : '.'}`)
  }
  const t = await res.json() as { access_token: string; refresh_token: string; expires_in: number; id_token?: string }
  const now = Date.now()
  const account: OneDriveAccount = {
    id: 'onedrive', accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: now + (t.expires_in - 60) * 1000,
    signedInAt: now, name: nameInIdToken(t.id_token),
  }
  await saveOneDriveAccount(account)
  return account
}

export function loadOneDriveAccount(): Promise<OneDriveAccount | null> {
  return loadAccount<OneDriveAccount>('onedrive')
}

export async function saveOneDriveAccount(account: OneDriveAccount): Promise<void> {
  await swapAccount<OneDriveAccount>('onedrive', () => true, account, ONEDRIVE_ACCOUNT_EVENT)
}

/**
 * Forget the account here. A browser app has no endpoint to revoke its
 * tokens; forgotten, they are nowhere on this device, and the refresh token
 * ends within a day in any case. OneDrive keeps the files.
 */
export async function clearOneDriveAccount(): Promise<void> {
  await swapAccount<OneDriveAccount>('onedrive', () => true, null, ONEDRIVE_ACCOUNT_EVENT)
}

/** The connection to OneDrive has ended — a day on, or revoked: the account is to be connected again. */
export class OneDriveSignedOut extends PlaceRefused {
  constructor() {
    super('Kathala’s connection to OneDrive has ended — Microsoft keeps a browser connected for about a day. Connect OneDrive again to carry on.')
    this.name = 'OneDriveSignedOut'
  }
}

/** An access token that works now, refreshed where it has run out; a refused refresh forgets the account. */
export const onedriveToken = tokenSource<OneDriveAccount>({
  id: 'onedrive',
  event: ONEDRIVE_ACCOUNT_EVENT,
  refresh: (account, fetchFn) => {
    const clientId = onedriveClientId()
    return clientId ? fetchFn(ONEDRIVE_TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({ client_id: clientId, grant_type: 'refresh_token', refresh_token: account.refreshToken, scope: ONEDRIVE_SCOPE }),
    }) : null
  },
  signedOut: () => new OneDriveSignedOut(),
  unreachable: (status) => new Error(`OneDrive could not be reached (${status}).`),
})
