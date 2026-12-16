import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  codeChallenge, dropboxAvailable, dropboxToken, finishDropboxSignIn, loadDropboxAccount, saveDropboxAccount,
  clearDropboxAccount, takeDropboxReturn, DropboxSignedOut,
} from '@/lib/dropbox'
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
  history.replaceState(null, '', '/')
  await clearDropboxAccount()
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
  const pending = (state: string) => sessionStorage.setItem('kathala-dropbox-pending', JSON.stringify({ verifier: 'the-verifier', state, back: '#/worlds/w/settings' }))

  it('takes the code off the address and puts back where the reader was', () => {
    pending('s1')
    history.replaceState(null, '', '/?code=the-code&state=s1')
    expect(takeDropboxReturn()).toEqual({ code: 'the-code', verifier: 'the-verifier' })
    expect(location.search).toBe('')
    expect(location.hash).toBe('#/worlds/w/settings')
    // Taken once: the same address again is no return.
    expect(takeDropboxReturn()).toBeNull()
  })

  it('is not taken where this tab did not start it: another state, or none', () => {
    pending('s1')
    history.replaceState(null, '', '/?code=the-code&state=someone-else')
    expect(takeDropboxReturn()).toBeNull()
    expect(location.search).toBe('?code=the-code&state=someone-else')
    history.replaceState(null, '', '/')
    expect(takeDropboxReturn()).toBeNull()
  })

  it('says what Dropbox said where the reader declined', () => {
    pending('s1')
    history.replaceState(null, '', '/?error=access_denied&error_description=The+user+chose+not+to+give+your+app+access&state=s1')
    expect(takeDropboxReturn()).toEqual({ error: 'The user chose not to give your app access' })
  })
})

describe('the tokens', () => {
  it('exchanges the code with its verifier, and keeps the account and its name', async () => {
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
    await clearDropboxAccount()
    await expect(dropboxToken(false, d.fetch)).rejects.toBeInstanceOf(DropboxSignedOut)
  })
})
