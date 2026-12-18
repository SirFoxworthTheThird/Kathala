import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  codeChallenge, dropboxAvailable, dropboxToken, finishDropboxSignIn, loadDropboxAccount, saveDropboxAccount,
  clearDropboxAccount, DropboxSignedOut, redirectUri, noteDropbox, takeDropboxNotice, DROPBOX_ACCOUNT_EVENT,
} from '@/lib/dropbox'
import { hasAccess } from '@/lib/syncPlaces'
import { takeSignInReturn } from '@/lib/oauth'

/** A return taken off the address, as Dropbox's: the shared return, without naming the cloud. */
const takeDropboxReturn = () => {
  const r = takeSignInReturn()
  if (!r) return null
  if ('code' in r) { expect(r.provider).toBe('dropbox'); return { code: r.code, verifier: r.verifier } }
  return { error: r.error }
}
import { FakeDropbox } from '@/test/fakeDropbox'

/**
 * Connecting Dropbox from the browser (#810): PKCE as RFC 7636 defines it, the
 * return from Dropbox taken off the address before the app reads it, the code
 * exchanged for tokens, and a token refreshed when it runs out.
 */

let d: FakeDropbox

beforeEach(async () => {
  d = new FakeDropbox()
  localStorage.setItem('kathala-e2e-dropbox-client-id', 'test-app-key')
  sessionStorage.clear()
  localStorage.removeItem('kathala-dropbox-pending')
  history.replaceState(null, '', '/')
  await clearDropboxAccount(d.fetch)
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.removeItem('kathala-e2e-dropbox-client-id')
})

describe('PKCE', () => {
  it('makes the S256 challenge of RFC 7636’s example verifier', async () => {
    expect(await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })
})

describe('where Dropbox is offered', () => {
  it('only with an app key, and never in the desktop app', () => {
    expect(dropboxAvailable()).toBe(true)
    localStorage.removeItem('kathala-e2e-dropbox-client-id')
    expect(dropboxAvailable()).toBe(false)
    localStorage.setItem('kathala-e2e-dropbox-client-id', 'test-app-key')
    ;(window as { electronAPI?: unknown }).electronAPI = {}
    try {
      expect(dropboxAvailable()).toBe(false)
    } finally {
      delete (window as { electronAPI?: unknown }).electronAPI
    }
  })
})

describe('the return from Dropbox', () => {
  const pending = (state: string, at = Date.now(), store: Storage = sessionStorage) =>
    store.setItem('kathala-dropbox-pending', JSON.stringify({ verifier: 'the-verifier', state, back: '#/worlds/w/settings', at }))

  it('takes the code off the address and puts back where the reader was', () => {
    pending('s1')
    history.replaceState(null, '', '/?code=the-code&state=s1')
    expect(takeDropboxReturn()).toEqual({ code: 'the-code', verifier: 'the-verifier' })
    expect(location.search).toBe('')
    expect(location.hash).toBe('#/worlds/w/settings')
    // Taken once: the same address again is no return.
    expect(takeDropboxReturn()).toBeNull()
  })

  it('is not exchanged where this device did not start it, and is taken off the address all the same, and said', () => {
    pending('s1')
    history.replaceState(null, '', '/?code=the-code&state=someone-else')
    expect(takeDropboxReturn()).toEqual({ error: expect.stringMatching(/not started here/) })
    // A code left in the address was a code in the history (#815 review).
    expect(location.search).toBe('')
    history.replaceState(null, '', '/')
    expect(takeDropboxReturn()).toBeNull()
  })

  it('is exchanged where only localStorage kept what it needs, as an app on a phone’s home screen may come back', () => {
    pending('s1', Date.now(), localStorage)
    history.replaceState(null, '', '/?code=the-code&state=s1')
    expect(takeDropboxReturn()).toEqual({ code: 'the-code', verifier: 'the-verifier' })
    expect(localStorage.getItem('kathala-dropbox-pending')).toBeNull()
  })

  it('is not exchanged once what it left here is stale', () => {
    pending('s1', Date.now() - 16 * 60_000)
    history.replaceState(null, '', '/?code=the-code&state=s1')
    expect(takeDropboxReturn()).toEqual({ error: expect.stringMatching(/took too long/) })
    pending('s1', Date.now() - 14 * 60_000)
    history.replaceState(null, '', '/?code=the-code&state=s1')
    expect(takeDropboxReturn()).toEqual({ code: 'the-code', verifier: 'the-verifier' })
  })

  it('leaves a word for the next panel to say, once', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    noteDropbox('The user chose not to give your app access')
    expect(takeDropboxNotice()).toBe('The user chose not to give your app access')
    expect(takeDropboxNotice()).toBeNull()
  })

  it('is to the page as registered, whether it was opened as / or as /index.html', () => {
    history.replaceState(null, '', '/Kathala/index.html#/worlds')
    expect(redirectUri()).toBe(`${location.origin}/Kathala/`)
    history.replaceState(null, '', '/Kathala/')
    expect(redirectUri()).toBe(`${location.origin}/Kathala/`)
  })

  it('says what Dropbox said where the reader declined', () => {
    pending('s1')
    history.replaceState(null, '', '/?error=access_denied&error_description=The+user+chose+not+to+give+your+app+access&state=s1')
    expect(takeDropboxReturn()).toEqual({ error: 'The user chose not to give your app access' })
  })
})

describe('the tokens', () => {
  /** Dropbox issuing `the-code` for the challenge of `verifier`, to this page, as its authorize step does. */
  const issued = async (verifier: string, redirect = redirectUri()) => {
    const asked = new URL('https://www.dropbox.com/oauth2/authorize')
    asked.search = new URLSearchParams({ client_id: 'test-app-key', code_challenge: await codeChallenge(verifier), code_challenge_method: 'S256', redirect_uri: redirect, state: 's' }).toString()
    d.authorize(asked)
  }

  it('is refused by Dropbox with a verifier other than the one the challenge was made from, or another address', async () => {
    await issued('the-verifier')
    await expect(finishDropboxSignIn('the-code', 'the-verifier-x', d.fetch)).rejects.toThrow(/did not connect/)
    await issued('the-verifier', 'https://elsewhere.example/')
    await expect(finishDropboxSignIn('the-code', 'the-verifier', d.fetch)).rejects.toThrow(/did not connect/)
    expect(await loadDropboxAccount()).toBeNull()
  })

  it('exchanges the code with its verifier, and keeps the account and its name', async () => {
    await issued('the-verifier')
    const account = await finishDropboxSignIn('the-code', 'the-verifier', d.fetch)
    expect(d.codes.get('the-code')).toBe('the-verifier')
    expect(account).toMatchObject({ refreshToken: 'refresh-1', accessToken: d.accessToken, name: 'Test Writer' })
    expect(await loadDropboxAccount()).toMatchObject({ refreshToken: 'refresh-1', name: 'Test Writer' })
  })

  it('gives the kept token while it lasts, a new one once it has run out or when asked, and says signed out when refused', async () => {
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-1', accessToken: 'kept', expiresAt: Date.now() + 60_000 })
    expect(await dropboxToken(false, d.fetch)).toBe('kept')
    expect(await dropboxToken(true, d.fetch)).toBe(d.accessToken)
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-1', accessToken: 'old', expiresAt: Date.now() - 1 })
    const fresh = await dropboxToken(false, d.fetch)
    expect(fresh).toBe(d.accessToken)
    expect((await loadDropboxAccount())!.accessToken).toBe(fresh)
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'revoked', accessToken: 'old', expiresAt: 0 })
    await expect(dropboxToken(false, d.fetch)).rejects.toBeInstanceOf(DropboxSignedOut)
    await clearDropboxAccount(d.fetch)
    await expect(dropboxToken(false, d.fetch)).rejects.toBeInstanceOf(DropboxSignedOut)
  })

  /*
    Revoked in Dropbox, the account used to stay here: everything that asked
    whether Dropbox was connected was told yes, nothing could be written, and
    backup stopped without a word (#815 review).
  */
  it('forgets an account whose refresh Dropbox refuses, so nothing reads it as connected', async () => {
    const binding = { worldId: 'w', fileName: 'Thaw.pwk', place: 'dropbox' as const, lastSyncedAt: 0 }
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'revoked', accessToken: 'old', expiresAt: 0 })
    expect(await hasAccess(binding)).toBe(true)
    await expect(dropboxToken(false, d.fetch)).rejects.toBeInstanceOf(DropboxSignedOut)
    expect(await loadDropboxAccount()).toBeNull()
    expect(await hasAccess(binding)).toBe(false)
  })

  /** A fetch whose token requests wait until let go. */
  function held() {
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    let refreshes = 0
    const fetchFn: typeof fetch = async (input, init) => {
      if (String(input).includes('/oauth2/token')) { refreshes++; await gate }
      return d.fetch(input, init)
    }
    return { fetchFn, release, refreshes: () => refreshes }
  }

  it('does not bring back an account disconnected while its refresh waited', async () => {
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-1', accessToken: 'old', expiresAt: 0 })
    const h = held()
    const asked = dropboxToken(false, h.fetchFn)
    await vi.waitFor(() => expect(h.refreshes()).toBe(1))
    await clearDropboxAccount(d.fetch)
    h.release()
    await expect(asked).rejects.toBeInstanceOf(DropboxSignedOut)
    expect(await loadDropboxAccount()).toBeNull()
  })

  it('does not write an old account over one connected while its refresh waited, and gives the new one’s token', async () => {
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-1', accessToken: 'old', expiresAt: 0 })
    const h = held()
    const asked = dropboxToken(false, h.fetchFn)
    await vi.waitFor(() => expect(h.refreshes()).toBe(1))
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-other', accessToken: 'other-access', expiresAt: Date.now() + 60_000, name: 'Other' })
    h.release()
    expect(await asked).toBe('other-access')
    expect(await loadDropboxAccount()).toMatchObject({ refreshToken: 'refresh-other', accessToken: 'other-access', name: 'Other' })
  })

  it('says the account changed when it is connected or forgotten, and not when only its token is renewed', async () => {
    let told = 0
    const count = () => { told++ }
    window.addEventListener(DROPBOX_ACCOUNT_EVENT, count)
    try {
      await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-1', accessToken: 'old', expiresAt: 0 })
      expect(told).toBe(1)
      await dropboxToken(false, d.fetch)
      expect((await loadDropboxAccount())!.accessToken).toBe(d.accessToken)
      expect(told).toBe(1)
      await clearDropboxAccount(d.fetch)
      expect(told).toBe(2)
    } finally {
      window.removeEventListener(DROPBOX_ACCOUNT_EVENT, count)
    }
  })

  it('refreshes once for calls that find the token run out together', async () => {
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-1', accessToken: 'old', expiresAt: 0 })
    const h = held()
    const asked = [dropboxToken(false, h.fetchFn), dropboxToken(false, h.fetchFn), dropboxToken(true, h.fetchFn)]
    await vi.waitFor(() => expect(h.refreshes()).toBe(1))
    h.release()
    const tokens = await Promise.all(asked)
    expect(new Set(tokens)).toEqual(new Set([d.accessToken]))
    expect(h.refreshes()).toBe(1)
  })

  it('asks Dropbox to stop honouring the tokens on Disconnect, and forgets them here even where Dropbox cannot be reached', async () => {
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-1', accessToken: d.accessToken, expiresAt: Date.now() + 60_000 })
    await clearDropboxAccount(d.fetch)
    expect(d.calls).toContain('auth/token/revoke')
    expect(await loadDropboxAccount()).toBeNull()
    // The refresh token is no good anywhere now.
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-1', accessToken: 'x', expiresAt: 0 })
    await expect(dropboxToken(false, d.fetch)).rejects.toBeInstanceOf(DropboxSignedOut)
    // Offline: forgotten here all the same.
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'refresh-2', accessToken: 'x', expiresAt: 0 })
    await clearDropboxAccount(async () => { throw new TypeError('Failed to fetch') })
    expect(await loadDropboxAccount()).toBeNull()
  })
})
