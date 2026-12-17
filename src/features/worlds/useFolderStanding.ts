import { useEffect, useState } from 'react'
import { isFolderSyncSupported, type FolderBinding } from '@/lib/folderSync'
import { hasAccess } from '@/lib/syncPlaces'
import { DROPBOX_ACCOUNT_EVENT, dropboxAvailable } from '@/lib/dropbox'
import { ONEDRIVE_ACCOUNT_EVENT, OneDriveOtherAccount, loadOneDriveAccount, onedriveAvailable, signedOutOfOneDriveHere } from '@/lib/onedrive'
import { PlaceRefused } from '@/lib/syncTransport'
import { WEBDAV_ACCOUNT_EVENT, WebdavForbidden, loadWebdavAccount } from '@/lib/webdav'
import { isOneDrive, isWebdav } from '@/lib/syncPlaces'
import type { BackupState } from '@/lib/backupStanding'
import { loadSyncBinding, readFolderSyncState } from './folderSyncRunner'

/**
 * Where a world's folder copy stands, read one way for the top bar's chip and
 * the Cloud Sync panel (UX-6-7).
 *
 * Each used to read it for itself. The chip looked every 20 seconds and was
 * told nothing in between, so it said *Not backed up* for twenty seconds after a
 * Save, and *Backed up just now* after a Disconnect. The panel looked once, when
 * it opened, and stayed on *Up to date* beside a chip saying *Newer copy in
 * folder*, and had no word at all for a folder Kathala had lost access to.
 *
 * Now both look on the same poll, and again whenever anything that changes the
 * standing says so (`announceFolderSync`): a save, a load, a disconnect, a
 * folder chosen, access granted, and auto-save writing.
 */

/** How often the standing is looked at again, for what nothing here was told: another device writing the file, or access lapsing. */
export const STANDING_POLL_MS = 20_000

/** Said on `window` when something here changed where a folder copy stands. */
export const FOLDER_SYNC_EVENT = 'kathala-folder-sync'

/**
 * The last refusal a save met, by world (#816 review). A place can let this
 * device read and not write — a WebDAV folder shared read-only answers every
 * look and refuses every save with a 403 — so a look alone saw nothing wrong,
 * and the chip said *Saving* for ever. A save that is refused says so here,
 * and one that goes through clears it.
 */
const refusals = new Map<string, PlaceRefused>()

/** What a save of `worldId` came to: a refusal is kept for the standing to read; anything else clears one. */
export function noteSaveOutcome(worldId: string, error?: unknown): void {
  if (error instanceof PlaceRefused) refusals.set(worldId, error)
  else refusals.delete(worldId)
}

/** Tell every reader of a folder's standing to look again now. */
export function announceFolderSync(): void {
  try { window.dispatchEvent(new Event(FOLDER_SYNC_EVENT)) } catch { /* no window: nothing to tell */ }
}

export interface FolderStanding {
  /** The folder this world is kept in: its own, or its series'. */
  binding: FolderBinding | null
  /** Null until first read, or where it could not be. */
  standing: BackupState | null
  /** When it was last looked at, so a time said ages on screen. */
  now: number
  /**
   * Why a world kept on a WebDAV server is paused (#816 review), so the chip
   * and the panel say what will bring it back: the password (`refused`), the
   * world's own server, where another is set up here (`other-server`), or the
   * server's sharing, where it does not let this user write (`forbidden`).
   */
  paused?: WebdavPause | OneDrivePause
}

export type WebdavPause = 'refused' | 'other-server' | 'forbidden'
/** Why a world kept in OneDrive is paused: Microsoft ended the connection, the reader signed out, or another account is connected (#817 review). */
export type OneDrivePause = 'ended' | 'signed-out' | 'other-account'

export function useFolderStanding(worldId: string | undefined): FolderStanding {
  const [binding, setBinding] = useState<FolderBinding | null>(null)
  const [standing, setStanding] = useState<BackupState | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [paused, setPaused] = useState<WebdavPause | OneDrivePause | undefined>(undefined)

  useEffect(() => {
    if (!worldId) return
    const id = worldId
    let cancelled = false
    // Looks can overlap, and the later one is the truer: an earlier, slower look
    // finishing last would put back what a save had just changed.
    let latest = 0

    async function look() {
      const mine = ++latest
      const stale = () => cancelled || mine !== latest
      const b = await loadSyncBinding(id)
      if (stale()) return
      setBinding(b)
      setNow(Date.now())
      setPaused(undefined)
      // Unbound: a place could be chosen here, a folder or Dropbox (#810), or none can.
      if (!b) { setStanding(isFolderSyncSupported() || dropboxAvailable() || onedriveAvailable() ? 'unbacked' : 'unsupported'); return }
      // Permission can lapse between sessions, and auto-save then writes nothing.
      if (!(await hasAccess(b))) {
        const why = isWebdav(b) ? ((await loadWebdavAccount()) ? 'other-server' : 'refused')
          : isOneDrive(b) ? ((await loadOneDriveAccount()) ? 'other-account' : signedOutOfOneDriveHere() ? 'signed-out' : 'ended')
          : undefined
        if (!stale()) { setPaused(why); setStanding('no-permission') }
        return
      }
      try {
        const refusal = refusals.get(id)
        if (refusal) throw refusal
        const { state } = await readFolderSyncState(b.worldId, b)
        if (!stale()) setStanding(state)
      } catch (e) {
        // The place refused this device — Dropbox's connection gone, a WebDAV password changed: paused, as a folder whose access lapsed is, and said so (#815 review, #809).
        if (stale()) return
        if (isWebdav(b) && e instanceof PlaceRefused) setPaused(e instanceof WebdavForbidden ? 'forbidden' : 'refused')
        if (isOneDrive(b) && e instanceof PlaceRefused) setPaused(e instanceof OneDriveOtherAccount ? 'other-account' : signedOutOfOneDriveHere() ? 'signed-out' : 'ended')
        setStanding(e instanceof PlaceRefused ? 'no-permission' : null)
      }
    }

    void look()
    const timer = setInterval(() => { void look() }, STANDING_POLL_MS)
    const told = () => { void look() }
    // An account changed: a refusal a save met was the old account's, and is looked at afresh.
    const reconnected = () => { refusals.delete(id); void look() }
    window.addEventListener(FOLDER_SYNC_EVENT, told)
    // Dropbox connected or signed out of: a world kept there stands otherwise now, not in twenty seconds.
    window.addEventListener(DROPBOX_ACCOUNT_EVENT, reconnected)
    window.addEventListener(ONEDRIVE_ACCOUNT_EVENT, reconnected)
    // A WebDAV server set up, forgotten, or its password given again (#809): the same.
    window.addEventListener(WEBDAV_ACCOUNT_EVENT, reconnected)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener(FOLDER_SYNC_EVENT, told)
      window.removeEventListener(DROPBOX_ACCOUNT_EVENT, reconnected)
      window.removeEventListener(ONEDRIVE_ACCOUNT_EVENT, reconnected)
      window.removeEventListener(WEBDAV_ACCOUNT_EVENT, reconnected)
    }
  }, [worldId])

  return { binding, standing, now, paused }
}
