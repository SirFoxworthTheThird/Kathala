import { checkPermission, ensurePermission, type FolderBinding } from '@/lib/folderSync'
import { folderTransport } from '@/lib/transports/folder'
import { dropboxTransport } from '@/lib/transports/dropbox'
import { loadDropboxAccount } from '@/lib/dropbox'
import type { SyncTransport } from '@/lib/syncTransport'

/**
 * What a binding's place is (#810): a folder on this machine, or the Kathala
 * app folder in the connected Dropbox account. Everything the runner and the
 * panel ask of a place — how to reach it, whether they may, what to call it —
 * is asked here, so neither has to know which it is.
 */

export const isDropbox = (binding: Pick<FolderBinding, 'place'>): boolean => binding.place === 'dropbox'

/** How the binding's world is reached. */
export function transportOf(binding: FolderBinding): SyncTransport {
  if (isDropbox(binding)) return dropboxTransport()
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
  return !!binding.handle && checkPermission(binding.handle).catch(() => false)
}

/**
 * Whether it may be, asking where asking can help: the browser's permission
 * prompt for a folder, from a user gesture. Dropbox cannot be asked here — a
 * lost connection is made again from the panel's *Connect Dropbox*.
 */
export async function askAccess(binding: FolderBinding): Promise<boolean> {
  if (isDropbox(binding)) return hasAccess(binding)
  return !!binding.handle && ensurePermission(binding.handle).catch(() => false)
}

/** What to call the place on screen. */
export function placeName(binding: FolderBinding): string {
  return isDropbox(binding) ? 'Dropbox · Apps/Kathala' : binding.handle?.name ?? 'Folder'
}
