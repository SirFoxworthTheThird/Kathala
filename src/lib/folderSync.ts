/**
 * Persists a FileSystemDirectoryHandle per world in a dedicated IndexedDB store.
 * The handle lets the app re-access the chosen folder across page reloads without
 * prompting the user to pick it again (though permission may need re-granting).
 */

export interface FolderBinding {
  /** The world kept in the folder: a world on its own, or the series of a book in one (#698). */
  worldId: string
  /**
   * Where the world is kept (#810): a folder on this machine (absent, as every
   * binding before #810 is), the Kathala app folder in the Dropbox account
   * connected here, or a folder on a WebDAV server (#809).
   */
  place?: 'folder' | 'dropbox' | 'webdav' | 'onedrive'
  /** The WebDAV folder's address, for a binding to one (#809): the server kept here must be this one. */
  url?: string
  /** For a binding to OneDrive: the account it is kept in (its `sub`), and that account's name to say which (#817 review). */
  account?: string
  accountName?: string
  /** The folder, for a binding to one; absent for Dropbox. */
  handle?: FileSystemDirectoryHandle
  fileName: string   // e.g. "My_World.pwk"
  lastSyncedAt: number // epoch ms, 0 if never synced
  /**
   * The journal seq at our last successful write, and the file's lastModified
   * immediately after it. Together these let sync tell "we have new edits" from
   * "another device wrote this file" — see src/lib/folderSyncState.ts. Both are
   * optional: bindings created before conflict detection existed have neither,
   * and are treated as never-synced (the safe reading).
   */
  /**
   * A series is kept as one file (#698), and its version is every part's seq
   * in one string (`syncVersion`, src/features/worlds/folderSyncRunner.ts).
   */
  lastSyncedSeq?: number | string
  lastPushedFileModified?: number
  /** The place's own version of the file as this device last wrote or read it (\`SyncMeta.rev\`, #808). */
  lastPushedRev?: string
  /**
   * The side file auto-save is currently writing to because the bound file
   * diverged. Reused for the whole divergence rather than minted per tick, and
   * cleared once the conflict is resolved.
   */
  conflictFileName?: string
  conflictSince?: number
  /**
   * When this device and the folder's file last held the same: the start of
   * our last write, or a load that left this device holding exactly the
   * folder's copy. A merge's preview reads it to tell a change one copy made
   * from one both made (`changedBy`, src/lib/mergeFields.ts). Absent where it is
   * not known — a folder never saved to from here, or a merge that kept work
   * the file lacks — and then a difference is offered as one, undivided.
   */
  baseAt?: number
}

const DB_NAME    = 'pw-folder-sync'
const STORE_NAME = 'bindings'
/** The last copy this device and the folder both held, per world (#808): a merge's ancestor. */
const ANCESTORS  = 'ancestors'
/** Accounts with places that are not a folder here (#810): Dropbox's tokens. */
export const ACCOUNTS = 'accounts'

/** The folder-sync database, for the stores beside the bindings. */
export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // 2 adds the ancestors (#808), 3 the accounts (#810). Each store is made
    // only where missing, so a database at an earlier version keeps its bindings.
    const req = indexedDB.open(DB_NAME, 3)
    req.onupgradeneeded = () => {
      const names = req.result.objectStoreNames
      if (!names.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME, { keyPath: 'worldId' })
      if (!names.contains(ANCESTORS)) req.result.createObjectStore(ANCESTORS, { keyPath: 'worldId' })
      if (!names.contains(ACCOUNTS)) req.result.createObjectStore(ACCOUNTS, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror   = () => reject(req.error)
  })
}

export async function saveFolderBinding(binding: FolderBinding): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(binding)
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror    = () => { db.close(); reject(tx.error) }
  })
}

export async function loadFolderBinding(worldId: string): Promise<FolderBinding | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).get(worldId)
    req.onsuccess = () => { db.close(); resolve(req.result ?? null) }
    req.onerror   = () => { db.close(); reject(req.error) }
  })
}

/** Every world's or series' binding on this device: what App settings counts per account (settings-plan.md, D-7). */
export async function loadAllFolderBindings(): Promise<FolderBinding[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).getAll()
    req.onsuccess = () => { db.close(); resolve((req.result ?? []) as FolderBinding[]) }
    req.onerror   = () => { db.close(); reject(req.error) }
  })
}

/** Forget a world's folder, and with it what the two last agreed on. */
export async function clearFolderBinding(worldId: string): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, ANCESTORS], 'readwrite')
    tx.objectStore(STORE_NAME).delete(worldId)
    tx.objectStore(ANCESTORS).delete(worldId)
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror    = () => { db.close(); reject(tx.error) }
  })
}

/**
 * Keep \`text\`, a copy of the world's file, as the last copy this device and
 * the folder both held (#808): what a merge compares each side with. Its
 * pictures are left out, since a merge reads only records; \`null\` forgets it,
 * where what they last agreed on is not known.
 */
export async function saveAncestor(worldId: string, text: string | null): Promise<void> {
  let kept: string | null = null
  if (text !== null) {
    try {
      const file = JSON.parse(text) as Record<string, unknown>
      kept = JSON.stringify({ ...file, blobs: [] })
    } catch {
      kept = null
    }
  }
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ANCESTORS, 'readwrite')
    if (kept === null) tx.objectStore(ANCESTORS).delete(worldId)
    else tx.objectStore(ANCESTORS).put({ worldId, text: kept })
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror    = () => { db.close(); reject(tx.error) }
  })
}

/** The last copy this device and the folder both held, or null where it is not known. */
export async function loadAncestor(worldId: string): Promise<string | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(ANCESTORS, 'readonly')
    const req = tx.objectStore(ANCESTORS).get(worldId)
    req.onsuccess = () => { db.close(); resolve((req.result as { text?: string } | undefined)?.text ?? null) }
    req.onerror   = () => { db.close(); reject(req.error) }
  })
}

/** Returns true if readwrite permission is already granted (no prompt). Safe to call without a user gesture. */
export async function checkPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const perm = await handle.queryPermission({ mode: 'readwrite' })
  return perm === 'granted'
}

/** Returns true if readwrite permission is granted (requests it if needed). Must be called from a user gesture. */
export async function ensurePermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const current = await handle.queryPermission({ mode: 'readwrite' })
  if (current === 'granted') return true
  const result = await handle.requestPermission({ mode: 'readwrite' })
  return result === 'granted'
}

export function isFolderSyncSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window
}
