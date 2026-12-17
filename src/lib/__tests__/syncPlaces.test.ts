import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { askAccess, hasAccess, isDropbox, placeName, transportOf } from '@/lib/syncPlaces'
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

beforeEach(async () => { await clearDropboxAccount(async () => new Response(null)) })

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
