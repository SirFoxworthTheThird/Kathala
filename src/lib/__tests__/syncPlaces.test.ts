import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { askAccess, hasAccess, isDropbox, isOneDrive, isWebdav, placeName, transportOf } from '@/lib/syncPlaces'
import { clearOneDriveAccount, saveOneDriveAccount } from '@/lib/onedrive'
import { clearWebdavAccount, saveWebdavAccount } from '@/lib/webdav'
import { FakeWebdav } from '@/test/fakeWebdav'
import { clearDropboxAccount, saveDropboxAccount } from '@/lib/dropbox'
import type { FolderBinding } from '@/lib/folderSync'
import { FakeFolder } from '@/test/fakeFolder'

/**
 * What a binding's place is (#810): a folder on this machine, or Dropbox.
 * Access to Dropbox is the account being connected here; to a folder, the
 * browser's permission for it.
 */

const dropbox: FolderBinding = { worldId: 'w', place: 'dropbox', fileName: 'Thaw.pwk', lastSyncedAt: 0 }
const folder = (): FolderBinding => ({ worldId: 'w', handle: new FakeFolder().handle, fileName: 'Thaw.pwk', lastSyncedAt: 0 })

beforeEach(async () => { await clearDropboxAccount(async () => new Response(null)); await clearWebdavAccount(); await clearOneDriveAccount() })

describe('a Dropbox place', () => {
  it('may be reached while the account is connected here, and not once it is not', async () => {
    expect(await hasAccess(dropbox)).toBe(false)
    expect(await askAccess(dropbox)).toBe(false)
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'r', accessToken: 'a', expiresAt: Date.now() + 60_000 })
    expect(await hasAccess(dropbox)).toBe(true)
    expect(await askAccess(dropbox)).toBe(true)
  })

  it('is reached through Dropbox, and named as the app folder', () => {
    expect(isDropbox(dropbox)).toBe(true)
    expect(transportOf(dropbox).kind).toBe('dropbox')
    expect(placeName(dropbox)).toBe('Dropbox · Apps/Kathala')
  })
})

describe('a OneDrive place', () => {
  const onedrive: FolderBinding = { worldId: 'w', place: 'onedrive', fileName: 'Thaw.pwk', lastSyncedAt: 0 }

  it('may be reached while the account is connected here, and not once it is not', async () => {
    expect(await hasAccess(onedrive)).toBe(false)
    expect(await askAccess(onedrive)).toBe(false)
    await saveOneDriveAccount({ id: 'onedrive', refreshToken: 'r', accessToken: 'a', expiresAt: Date.now() + 60_000, signedInAt: Date.now() })
    expect(await hasAccess(onedrive)).toBe(true)
    expect(await askAccess(onedrive)).toBe(true)
    // A Dropbox account is not a OneDrive one.
    await clearOneDriveAccount()
    await saveDropboxAccount({ id: 'dropbox', refreshToken: 'r', accessToken: 'a', expiresAt: Date.now() + 60_000 })
    expect(await hasAccess(onedrive)).toBe(false)
  })

  /*
    Signing in as another Microsoft account pointed every OneDrive world at
    that account's folder, where an older copy could be pulled in (#817
    review). A world is reached only through the account it was kept in.
  */
  it('is reached only through the account it is kept in, and nothing is sent to another’s', async () => {
    const ana = { ...onedrive, account: 'user-ana', accountName: 'Ana Ferreira' }
    await saveOneDriveAccount({ id: 'onedrive', refreshToken: 'r', accessToken: 'a', expiresAt: Date.now() + 60_000, signedInAt: Date.now(), user: 'user-bo' })
    expect(await hasAccess(ana)).toBe(false)
    const sent: string[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => { sent.push(String(input)); return new Response('{}') }) as typeof fetch
    try {
      await expect(transportOf(ana).readMeta('Thaw.pwk')).rejects.toThrow(/kept in Ana Ferreira’s OneDrive/)
      expect(sent).toEqual([])
    } finally {
      globalThis.fetch = realFetch
    }
    await saveOneDriveAccount({ id: 'onedrive', refreshToken: 'r', accessToken: 'a', expiresAt: Date.now() + 60_000, signedInAt: Date.now(), user: 'user-ana' })
    expect(await hasAccess(ana)).toBe(true)
    // A binding from before accounts were told apart takes the one connected.
    expect(await hasAccess(onedrive)).toBe(true)
  })

  it('is reached through Graph, and named as the app folder', () => {
    expect(isOneDrive(onedrive)).toBe(true)
    expect(isDropbox(onedrive)).toBe(false)
    expect(transportOf(onedrive).kind).toBe('onedrive')
    expect(placeName(onedrive)).toBe('OneDrive · Apps/Kathala')
  })
})

describe('a folder place', () => {
  it('is reached through its handle, named by it, and may be reached as the browser allows', async () => {
    const b = folder()
    expect(isDropbox(b)).toBe(false)
    expect(transportOf(b).kind).toBe('folder')
    expect(placeName(b)).toBe('Dropbox')
    expect(await hasAccess(b)).toBe(true)
    // A binding from before #810 has no place: a folder.
    expect(isDropbox({ ...b, place: undefined })).toBe(false)
  })

  it('without its handle cannot be reached, and says so', async () => {
    const b = { ...folder(), handle: undefined }
    expect(await hasAccess(b)).toBe(false)
    expect(() => transportOf(b)).toThrow('Choose it again.')
  })
})

describe('a WebDAV place (#809)', () => {
  const url = 'https://cloud.example.org/remote.php/dav/files/ana/Kathala/'
  const server: FolderBinding = { worldId: 'w', place: 'webdav', url, fileName: 'Thaw.pwk', lastSyncedAt: 0 }

  it('may be reached while its own server is set up here, and not another', async () => {
    expect(await hasAccess(server)).toBe(false)
    await saveWebdavAccount({ id: 'webdav', url, username: 'ana', password: 'p' })
    expect(await hasAccess(server)).toBe(true)
    expect(await askAccess(server)).toBe(true)
    // The same folder written another way — the host's case, an escape, no trailing slash — is the same server (#816 review).
    await saveWebdavAccount({ id: 'webdav', url: 'https://Cloud.Example.org/remote.php/dav/files/ana/Kathala', username: 'ana', password: 'p' })
    expect(await hasAccess(server)).toBe(true)
    // Another server set up here: this world's is not reached, nor written to.
    await saveWebdavAccount({ id: 'webdav', url: 'https://other.example.org/dav/', username: 'ana', password: 'p' })
    expect(await hasAccess(server)).toBe(false)
    expect(await askAccess(server)).toBe(false)
  })

  it('is reached over WebDAV, at its own server only, and named by it', async () => {
    expect(isWebdav(server)).toBe(true)
    expect(isDropbox(server)).toBe(false)
    expect(transportOf(server).kind).toBe('webdav')
    expect(placeName(server)).toBe('WebDAV · cloud.example.org/remote.php/dav/files/ana/Kathala')
    const w = new FakeWebdav(url)
    const realFetch = globalThis.fetch
    globalThis.fetch = w.fetch
    try {
      await saveWebdavAccount({ id: 'webdav', url: 'https://other.example.org/dav/', username: w.username, password: w.password })
      await expect(transportOf(server).readMeta('Thaw.pwk')).rejects.toThrow(/refused/)
      expect(w.calls).toEqual([])
      await saveWebdavAccount({ id: 'webdav', url, username: w.username, password: w.password })
      w.put('Thaw.pwk', 'text')
      expect((await transportOf(server).readText('Thaw.pwk'))!.text).toBe('text')
    } finally {
      globalThis.fetch = realFetch
    }
  })
})

