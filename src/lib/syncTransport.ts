/**
 * Where a synced world is kept, seen only as files (issue #807).
 *
 * Folder sync used to reach into a `FileSystemDirectoryHandle` wherever it read
 * or wrote. The runner now goes through this contract, so a place that is not a
 * folder on this machine — WebDAV, Dropbox, Google Drive (#809–#811) — is one
 * more implementation of it rather than a second runner.
 *
 * A world is kept as its `.pwk`, which lists its uploaded pictures by SHA-256,
 * and the pictures themselves under `blobs/`, one file per hash
 * (`src/lib/blobSync.ts`). So a typo fixed is a `.pwk` written, not every map
 * and portrait again.
 */

export type SyncTransportKind = 'folder' | 'webdav' | 'dropbox' | 'onedrive' | 'gdrive'

/** What a file kept there is, without its contents. */
export interface SyncMeta {
  /**
   * When the place last wrote it, in epoch ms, as the place says, never this
   * device's clock: comparing our clock with the place's is what would make
   * phantom conflicts.
   */
  modified: number
  /**
   * The place's own word for this version of the file, for `expectedRev`:
   * opaque, compared only for equality — a folder's is its \`lastModified\`, a
   * server's an ETag.
   */
  rev: string
}

/**
 * The place refused this device: a Dropbox connection gone, a WebDAV password
 * changed or revoked. Read as *Backup paused*, which asks the reader to connect
 * again, rather than as a place that could not be read (#809).
 */
export class PlaceRefused extends Error {}

/** A write refused because the file is no longer the version the writer expected. */
export class SyncRevConflict extends Error {
  constructor(name: string) {
    super(`“${name}” changed before it could be written.`)
    this.name = 'SyncRevConflict'
  }
}

export interface SyncTransport {
  kind: SyncTransportKind
  /** The file's meta, or null where there is none to read (gone, or unreadable). */
  readMeta(name: string): Promise<SyncMeta | null>
  /** The file's text and meta, or null where there is none. */
  readText(name: string): Promise<{ text: string; meta: SyncMeta } | null>
  /**
   * Write `name` and give back the meta the place gave it.
   *
   * A condition, where given, is checked before anything is written; a file
   * that does not meet it throws `SyncRevConflict`, and nothing is written.
   * - `expectedRev`: only if the file is still that version (its `rev`, exactly).
   * - `expectAbsent`: only if there is no such file.
   * With neither, the write is unconditional.
   */
  writeText(name: string, text: string, options?: WriteCondition): Promise<SyncMeta>
  /** Write a file beside the world's that nothing keeps track of: a conflict copy, or the copy kept before a replace. */
  writeSideFile(name: string, text: string): Promise<void>
  /**
   * Every picture kept under `blobs/`, by hash, with its size in bytes. The
   * size is how a writer tells a whole picture from one a write left short —
   * an aborted stream leaves the name with fewer bytes, or none.
   */
  listBlobs(): Promise<Map<string, number>>
  /** The picture kept under `sha256`, or null where there is none. */
  readBlob(sha256: string): Promise<Blob | null>
  writeBlob(sha256: string, data: Blob): Promise<void>
}

/** What must hold of a file for a conditional write to go ahead (`writeText`). */
export interface WriteCondition {
  expectedRev?: string
  expectAbsent?: boolean
}

/** Whether `meta`, the file as it is now (null where there is none), meets `condition`. */
export function meetsCondition(meta: SyncMeta | null, condition: WriteCondition = {}): boolean {
  if (condition.expectAbsent && meta) return false
  if (condition.expectedRev !== undefined && meta?.rev !== condition.expectedRev) return false
  return true
}

/** The folder beside the `.pwk` its pictures are kept in. */
export const BLOB_DIR = 'blobs'
