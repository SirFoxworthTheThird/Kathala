import { checkPermission, ensurePermission, type FolderBinding } from '@/lib/folderSync'
import { folderTransport } from '@/lib/transports/folder'
import { dropboxTransport } from '@/lib/transports/dropbox'
import { loadDropboxAccount } from '@/lib/dropbox'
import { OneDriveOtherAccount, loadOneDriveAccount, onedriveToken, type OneDriveAccount } from '@/lib/onedrive'
import { onedriveTransport } from '@/lib/transports/onedrive'
import { webdavTransport } from '@/lib/transports/webdav'
import { loadWebdavAccount, sameFolder, type WebdavAccount } from '@/lib/webdav'
import type { SyncTransport } from '@/lib/syncTransport'

/**
 * What a binding's place is (#810): a folder on this machine, or the Kathala
 * app folder in the connected Dropbox account. Everything the runner and the
 * panel ask of a place — how to reach it, whether they may, what to call it —
 * is asked here, so neither has to know which it is.
 */

export const isDropbox = (binding: Pick<FolderBinding, 'place'>): boolean => binding.place === 'dropbox'
export const isWebdav = (binding: Pick<FolderBinding, 'place'>): boolean => binding.place === 'webdav'
export const isOneDrive = (binding: Pick<FolderBinding, 'place'>): boolean => binding.place === 'onedrive'

/**
 * The OneDrive account connected here, where it is the one the binding is kept
 * in. A binding from before accounts were told apart has none, and takes the
 * one connected.
 */
async function onedriveFor(binding: FolderBinding): Promise<OneDriveAccount | null> {
  const account = await loadOneDriveAccount()
  return account && (!binding.account || binding.account === account.user) ? account : null
}

/**
 * The WebDAV server kept here, where it is the binding's (#809). A world kept
 * on one server reads as not reachable once another is set up here, rather
 * than being written to a server it was never kept on.
 */
async function webdavFor(binding: FolderBinding): Promise<WebdavAccount | null> {
  const account = await loadWebdavAccount()
  return account && sameFolder(account.url, binding.url) ? account : null
}

/** How the binding's world is reached. */
export function transportOf(binding: FolderBinding): SyncTransport {
  if (isDropbox(binding)) return dropboxTransport()
  if (isOneDrive(binding)) {
    // Through its own account only: another signed in here reads as paused, and nothing is read from or written to theirs.
    return onedriveTransport(async (fresh) => {
      if (!(await onedriveFor(binding))) throw new OneDriveOtherAccount(binding.accountName)
      return onedriveToken(fresh)
    })
  }
  if (isWebdav(binding)) return webdavTransport(() => webdavFor(binding))
  if (!binding.handle) throw new Error('This world’s folder is not known here any more. Choose it again.')
  return folderTransport(binding.handle)
}

/**
 * Whether the place may be read and written now, without asking anyone: a
 * folder whose permission is granted this session, or a Dropbox account still
 * connected. Safe without a user gesture.
 */
export async function hasAccess(binding: FolderBinding): Promise<boolean> {
  if (isDropbox(binding)) return !!(await loadDropboxAccount())
  if (isOneDrive(binding)) return !!(await onedriveFor(binding))
  if (isWebdav(binding)) return !!(await webdavFor(binding))
  return !!binding.handle && checkPermission(binding.handle).catch(() => false)
}

/**
 * Whether it may be, asking where asking can help: the browser's permission
 * prompt for a folder, from a user gesture. Dropbox cannot be asked here — a
 * lost connection is made again from the panel's *Connect Dropbox*.
 */
export async function askAccess(binding: FolderBinding): Promise<boolean> {
  if (isDropbox(binding) || isOneDrive(binding) || isWebdav(binding)) return hasAccess(binding)
  return !!binding.handle && ensurePermission(binding.handle).catch(() => false)
}

/** What to call the place on screen. */
export function placeName(binding: FolderBinding): string {
  if (isDropbox(binding)) return 'Dropbox · Apps/Kathala'
  if (isOneDrive(binding)) return 'OneDrive · Apps/Kathala'
  if (isWebdav(binding)) return `WebDAV · ${binding.url ? webdavPlace(binding.url) : 'server'}`
  return binding.handle?.name ?? 'Folder'
}

/** A WebDAV folder's address as a reader knows it: the server, and the folder's path, without the scheme. */
export function webdavPlace(url: string): string {
  const u = new URL(url)
  return decodeURIComponent(`${u.host}${u.pathname}`).replace(/\/$/, '')
}
