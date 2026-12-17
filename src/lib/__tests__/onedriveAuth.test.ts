import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  ONEDRIVE_ACCOUNT_EVENT, ONEDRIVE_SCOPE, OneDriveSignedOut, clearOneDriveAccount, finishOneDriveSignIn, loadOneDriveAccount,
  nameInIdToken, onedriveAvailable, onedriveToken, saveOneDriveAccount, signedOutOfOneDriveHere,
} from '@/lib/onedrive'
import { codeChallenge, redirectUri, takeSignInReturn } from '@/lib/oauth'
import { hasAccess } from '@/lib/syncPlaces'
import { FakeOneDrive } from '@/test/fakeOneDrive'

/**
 * Signing in to OneDrive from the browser: the same PKCE redirect as Dropbox,
 * against Microsoft's `consumers` authority, with refresh tokens that rotate
 * and, for a browser app, end a day after signing in.
 */

let o: FakeOneDrive
let clock = Date.parse('2026-12-17T10:00:00Z')

beforeEach(async () => {
  o = new FakeOneDrive()
  clock = Date.parse('2026-12-17T10:00:00Z')
  o.now = () => clock
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  localStorage.setItem('kathala-e2e-onedrive-client-id', 'onedrive-app-id')
  sessionStorage.clear()
  localStorage.removeItem('kathala-onedrive-pending')
  localStorage.removeItem('kathala-dropbox-pending')
  history.replaceState(null, '', '/')
  await clearOneDriveAccount()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.removeItem('kathala-e2e-onedrive-client-id')
})

/** Microsoft issuing `the-code` for the challenge of `verifier`, to this page, as its authorize step does. */
async function issued(verifier: string, scope = ONEDRIVE_SCOPE) {
  const asked = new URL('https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize')
  asked.search = new URLSearchParams({ client_id: 'onedrive-app-id', code_challenge: await codeChallenge(verifier), code_challenge_method: 'S256', redirect_uri: redirectUri(), scope, state: 's' }).toString()
  o.authorize(asked)
}

describe('where OneDrive is offered', () => {
  it('only with an app key, and never in the desktop app', () => {
    expect(onedriveAvailable()).toBe(true)
    localStorage.removeItem('kathala-e2e-onedrive-client-id')
    expect(onedriveAvailable()).toBe(false)
    localStorage.setItem('kathala-e2e-onedrive-client-id', 'onedrive-app-id')
    ;(window as { electronAPI?: unknown }).electronAPI = {}
    try {
      expect(onedriveAvailable()).toBe(false)
    } finally {
      delete (window as { electronAPI?: unknown }).electronAPI
    }
  })

  it('asks for the app folder and a refresh token, from personal accounts', () => {
    expect(ONEDRIVE_SCOPE.split(' ')).toEqual(expect.arrayContaining(['offline_access', 'Files.ReadWrite.AppFolder']))
    expect(ONEDRIVE_SCOPE).not.toMatch(/Files\.ReadWrite(?!\.AppFolder)/)
  })
})

describe('the return', () => {
  const pending = (provider: string, state: string) =>
    sessionStorage.setItem(`kathala-${provider}-pending`, JSON.stringify({ verifier: `${provider}-verifier`, state, back: '#/worlds/w/settings', at: Date.now() }))

  it('goes to the cloud whose sign-in left the state it came back with', () => {
    pending('dropbox', 'for-dropbox')
    pending('onedrive', 'for-onedrive')
    history.replaceState(null, '', '/?code=c1&state=for-onedrive')
    expect(takeSignInReturn()).toEqual({ provider: 'onedrive', code: 'c1', verifier: 'onedrive-verifier' })
    expect(location.search).toBe('')
    history.replaceState(null, '', '/?code=c2&state=for-dropbox')
    expect(takeSignInReturn()).toEqual({ provider: 'dropbox', code: 'c2', verifier: 'dropbox-verifier' })
  })

  it('says what Microsoft said where the reader declined, and the cloud it was', () => {
    pending('onedrive', 's1')
    history.replaceState(null, '', '/?error=access_denied&error_description=The+user+has+denied+access&state=s1')
    expect(takeSignInReturn()).toEqual({ provider: 'onedrive', error: 'The user has denied access' })
  })

  /*
    A sign-in left too long used to match no cloud, and be said by both — so a
    stale Dropbox sign-in came back as "OneDrive did not connect" (#817 review).
  */
  it('is said to its own cloud where it was left too long', () => {
    sessionStorage.setItem('kathala-dropbox-pending', JSON.stringify({ verifier: 'v', state: 'old', back: '', at: Date.now() - 20 * 60_000 }))
    pending('onedrive', 'fresh')
    history.replaceState(null, '', '/?code=c&state=old')
    expect(takeSignInReturn()).toEqual({ provider: 'dropbox', error: 'This Dropbox sign-in took too long. Connect Dropbox again.' })
    // OneDrive's own sign-in, still waiting, is left for its return.
    expect(sessionStorage.getItem('kathala-onedrive-pending')).not.toBeNull()
  })

  it('belongs to no cloud where no sign-in here left its state, and drops what each left', () => {
    pending('onedrive', 's1')
    history.replaceState(null, '', '/?code=c&state=someone-else')
    expect(takeSignInReturn()).toEqual({ error: expect.stringMatching(/not started here/) })
    expect(sessionStorage.getItem('kathala-onedrive-pending')).toBeNull()
  })
})

describe('the tokens', () => {
  it('exchanges the code with its verifier, and keeps the account, its name and when it was made', async () => {
    await issued('the-verifier')
    const account = await finishOneDriveSignIn('the-code', 'the-verifier', o.fetch)
    expect(o.codes.get('the-code')).toBe('the-verifier')
    expect(account).toMatchObject({ refreshToken: o.refreshToken, accessToken: o.accessToken, name: 'Ana Ferreira', signedInAt: clock, user: 'user-ana' })
    expect(await loadOneDriveAccount()).toMatchObject({ name: 'Ana Ferreira' })
  })

  it('is refused, saying Microsoft’s reason, with a verifier other than the one the challenge was made from', async () => {
    await issued('the-verifier')
    await expect(finishOneDriveSignIn('the-code', 'another', o.fetch)).rejects.toThrow(/AADSTS501481/)
    expect(await loadOneDriveAccount()).toBeNull()
  })

  /*
    Microsoft rotates refresh tokens: each refresh gives a new one, and asks
    that the old one be discarded. The fake spends the old one, stricter than
    Microsoft promises, so a client that kept it would be caught here.
  */
  it('keeps the new refresh token each refresh gives, so the next refresh works', async () => {
    await issued('v')
    await finishOneDriveSignIn('the-code', 'v', o.fetch)
    clock += 2 * 3600_000
    const first = await onedriveToken(false, o.fetch)
    expect(first).toBe(o.accessToken)
    expect((await loadOneDriveAccount())!.refreshToken).toBe(o.refreshToken)
    clock += 2 * 3600_000
    expect(await onedriveToken(false, o.fetch)).toBe(o.accessToken)
    expect(o.calls.filter((c) => c === 'token refresh_token')).toHaveLength(2)
  })

  /*
    A browser app's refresh token ends a day after signing in, whatever is
    refreshed. The account is then forgotten, so every reader sees it gone and
    the panel offers Connect OneDrive — the pause is said, not silent.
  */
  it('ends a day after signing in: the account is forgotten, and nothing reads it as connected', async () => {
    const binding = { worldId: 'w', fileName: 'Thaw.pwk', place: 'onedrive' as const, lastSyncedAt: 0 }
    await issued('v')
    await finishOneDriveSignIn('the-code', 'v', o.fetch)
    clock += 23 * 3600_000
    const renewed = await onedriveToken(true, o.fetch)
    expect(renewed).toBe(o.accessToken)
    expect(await hasAccess(binding)).toBe(true)
    clock += 2 * 3600_000
    const e = await onedriveToken(true, o.fetch).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(OneDriveSignedOut)
    expect((e as Error).message).toMatch(/about a day/)
    expect(await loadOneDriveAccount()).toBeNull()
    expect(await hasAccess(binding)).toBe(false)
  })

  it('says the account changed when it is connected or forgotten, and not when only its token is renewed', async () => {
    let told = 0
    const count = () => { told++ }
    window.addEventListener(ONEDRIVE_ACCOUNT_EVENT, count)
    try {
      await issued('v')
      await finishOneDriveSignIn('the-code', 'v', o.fetch)
      expect(told).toBe(1)
      await onedriveToken(true, o.fetch)
      expect(told).toBe(1)
      await clearOneDriveAccount()
      expect(told).toBe(2)
    } finally {
      window.removeEventListener(ONEDRIVE_ACCOUNT_EVENT, count)
    }
  })

  it('reads the reader’s name from the ID token, and nothing from one it cannot read', () => {
    const part = (x: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(x)))).replace(/=+$/, '')
    expect(nameInIdToken(`${part({})}.${part({ name: 'Zoë Ålund' })}.`)).toBe('Zoë Ålund')
    expect(nameInIdToken(`${part({})}.${part({ preferred_username: 'ana@example.com' })}.`)).toBe('ana@example.com')
    expect(nameInIdToken('not-a-token')).toBeUndefined()
    // A real token is base64url: '-' and '_' where base64 has '+' and '/' (#817 review).
    const real = Buffer.from(JSON.stringify({ name: 'Ana ~~~ Ferreira ÿÿÿ >>> ???' })).toString('base64url')
    expect(real).toMatch(/[-_]/)
    expect(nameInIdToken(`x.${real}.`)).toBe('Ana ~~~ Ferreira ÿÿÿ >>> ???')
    expect(nameInIdToken(undefined)).toBeUndefined()
  })

  it('is forgotten here on Sign out, and the files are untouched', async () => {
    await saveOneDriveAccount({ id: 'onedrive', refreshToken: 'r', accessToken: 'a', expiresAt: clock + 60_000, signedInAt: clock })
    o.put('Thaw.pwk', 'text')
    await clearOneDriveAccount()
    expect(await loadOneDriveAccount()).toBeNull()
    expect(o.text('Thaw.pwk')).toBe('text')
  })

  /*
    A pause after Sign out was blamed on Microsoft's day (#817 review): the
    sign-out is remembered, so the words say it, until the next sign-in.
  */
  it('remembers a sign-out here, and a refused refresh is not one, until the next sign-in', async () => {
    await clearOneDriveAccount()
    expect(signedOutOfOneDriveHere()).toBe(true)
    await issued('v')
    await finishOneDriveSignIn('the-code', 'v', o.fetch)
    expect(signedOutOfOneDriveHere()).toBe(false)
    clock += 25 * 3600_000
    await expect(onedriveToken(true, o.fetch)).rejects.toBeInstanceOf(OneDriveSignedOut)
    expect(signedOutOfOneDriveHere()).toBe(false)
  })
})
