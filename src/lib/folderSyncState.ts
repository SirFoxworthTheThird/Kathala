/**
 * Deciding whether it is safe to write a world to its bound folder.
 *
 * Folder sync is how one author keeps a world on two machines: the bound folder
 * is usually inside Dropbox/iCloud/OneDrive, so the file travels between them.
 * That makes the file shared state, and auto-save has to treat it as such —
 * writing unconditionally would let whichever device saved last silently
 * destroy the other's work.
 *
 * Two questions decide it, and the operation journal answers the first:
 *   1. Do we have local edits the folder hasn't seen? (journal seq moved on)
 *   2. Has the file changed since we wrote it? (lastModified moved on)
 *
 * Everything here is a pure function over those two facts so the rules can be
 * tested without a filesystem.
 */

export type FolderSyncState =
  /** Never written to the folder — the first save is unambiguous. */
  | 'never-synced'
  /** Local and folder agree; nothing to do. */
  | 'in-sync'
  /** We have edits the folder lacks. Safe to push. */
  | 'local-ahead'
  /** The folder moved on and we have no local edits. Safe to pull. */
  | 'remote-ahead'
  /** Both moved on. Not safe to do anything automatically. */
  | 'conflict'

export interface FolderSyncInput {
  /** Highest journal seq for this world right now; for a series, each part's, in one string. */
  localSeq: number | string
  /** Journal seq at our last successful write; undefined if never written. */
  lastSyncedSeq?: number | string
  /** The bound file's current lastModified, or undefined if it is missing. */
  fileModified?: number
  /** The file's lastModified immediately after our last write. */
  lastPushedFileModified?: number
}

/**
 * A tolerance for filesystem timestamp granularity. Some filesystems and sync
 * clients round lastModified to the nearest second, so an exact comparison
 * would report phantom remote changes.
 */
export const MODIFIED_TOLERANCE_MS = 1_500

export function resolveFolderSyncState(input: FolderSyncInput): FolderSyncState {
  const { localSeq, lastSyncedSeq, fileModified, lastPushedFileModified } = input

  // Never pushed, or the file has since been deleted from the folder: the next
  // write cannot clobber anything we know about.
  if (lastSyncedSeq === undefined || lastPushedFileModified === undefined) return 'never-synced'
  if (fileModified === undefined) return 'never-synced'

  // A journal that has gone *backwards* means it was reset by a bulk import
  // (see markJournalDiscontinuity), not that we are up to date. The store
  // changed wholesale, so treat it as dirty rather than assume it is clean.
  const localDirty = localSeq !== lastSyncedSeq

  const remoteChanged = fileModified - lastPushedFileModified > MODIFIED_TOLERANCE_MS

  if (localDirty && remoteChanged) return 'conflict'
  if (localDirty) return 'local-ahead'
  if (remoteChanged) return 'remote-ahead'
  return 'in-sync'
}

/**
 * Whether auto-save may write without asking. It may only do so when it cannot
 * destroy anything: nothing has been pushed yet, or the folder still holds
 * exactly what we last put there.
 */
export function canAutoPush(state: FolderSyncState): boolean {
  return state === 'never-synced' || state === 'local-ahead'
}

/** Whether the user has to make a decision before anything is written. */
export function needsAttention(state: FolderSyncState): boolean {
  return state === 'conflict' || state === 'remote-ahead'
}

/**
 * The name of the side file a conflicted auto-save writes to.
 *
 * Pausing auto-save protects the *other* device but strands this one: the
 * author keeps writing with nothing reaching the folder, and finds out only if
 * they happen to open Settings. Writing a conflicted copy — the convention
 * Dropbox and friends use — keeps both invariants at once: the other device's
 * file is untouched, and this device's work is still on disk.
 *
 * One copy per divergence, not one per auto-save tick: the name is stored on
 * the binding and reused until the conflict is resolved.
 */
export function conflictCopyName(fileName: string, at: Date): string {
  return sideCopyName(fileName, 'conflict copy', at)
}

/**
 * The name of the copy of this device's world written beside the folder's
 * before **Replace this device’s copy** takes the folder's over it (UX-6-4). Undo cannot take
 * a replace back — it starts a fresh history — so this file is the way back.
 */
export function beforeLoadCopyName(fileName: string, at: Date): string {
  return sideCopyName(fileName, 'this device before loading', at)
}

/** `World (what it is 2026-11-30 1412).pwk`: a side file beside `fileName`, stamped to the minute. */
function sideCopyName(fileName: string, what: string, at: Date): string {
  const stamp = [
    at.getFullYear(),
    String(at.getMonth() + 1).padStart(2, '0'),
    String(at.getDate()).padStart(2, '0'),
  ].join('-') + ' ' + [
    String(at.getHours()).padStart(2, '0'),
    String(at.getMinutes()).padStart(2, '0'),
  ].join('')

  const dot = fileName.lastIndexOf('.')
  const base = dot > 0 ? fileName.slice(0, dot) : fileName
  const ext = dot > 0 ? fileName.slice(dot) : ''
  return `${base} (${what} ${stamp})${ext}`
}

/**
 * `World (2).pwk`, `(3)` and on: the names this world is offered beside a
 * file of its own name that holds another world, rather than written over it (D-1).
 */
export function numberedName(fileName: string, n: number): string {
  const dot = fileName.lastIndexOf('.')
  const base = dot > 0 ? fileName.slice(0, dot) : fileName
  const ext = dot > 0 ? fileName.slice(dot) : ''
  return `${base} (${n})${ext}`
}

/**
 * What a binding records as the version the folder holds after a merge that
 * kept work of this device's the file lacks. No journal reads it, so the
 * world reads as *Unsaved changes* and auto-save writes the merge to the
 * folder: recording the merge's own seq instead called it *Up to date* while
 * the folder lacked half of it.
 */
export const MERGED_UNSAVED = 'merged here, not yet saved'

/**
 * The folder bound and the browser no longer letting Kathala at it: the panel's
 * name for it is the chip's, so the two say one thing (UX-6-7).
 */
export const NO_PERMISSION_LABEL = {
  label: 'Backup paused',
  detail: 'Kathala has lost access to the folder, so nothing is saved there. Grant access to carry on.',
}

export const FOLDER_SYNC_LABELS: Record<FolderSyncState, { label: string; detail: string }> = {
  'never-synced': {
    label: 'Not saved yet',
    detail: 'This world has not been written to the folder yet.',
  },
  'in-sync': {
    label: 'Up to date',
    detail: 'The folder holds the same version as this device.',
  },
  'local-ahead': {
    label: 'Unsaved changes',
    detail: 'You have edits the folder has not received yet.',
  },
  'remote-ahead': {
    label: 'Newer copy in folder',
    detail: 'Another device saved to this folder. Load it to catch up.',
  },
  conflict: {
    label: 'Saved to a conflict copy',
    detail:
      'Another device saved to this folder while you were working, so your changes go to a separate conflict copy instead — neither version is lost. Load the folder copy to compare, or save yours over it.',
  },
}
