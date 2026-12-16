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

export type SyncTransportKind = 'folder' | 'webdav' | 'dropbox' | 'gdrive'

/** What a file kept there is, without its contents. */
export interface SyncMeta {
  /**
   * When the place last wrote it, in epoch ms, as the place says, never this
   * device's clock: comparing our clock with the place's is what would make
   * phantom conflicts.
   */
  modified: number
  /** The place's own word for this version of the file, for `expectedRev`. */
  rev: string
}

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
   * `expectedRev`: write only if the file is still that version, else throw
   * `SyncRevConflict` and write nothing. Absent, the write is unconditional.
   */
  writeText(name: string, text: string, options?: { expectedRev?: string }): Promise<SyncMeta>
  /** Write a file beside the world's that nothing keeps track of: a conflict copy, or the copy kept before a replace. */
  writeSideFile(name: string, text: string): Promise<void>
  /** The hashes of every picture kept under `blobs/`. */
  listBlobs(): Promise<Set<string>>
  /** The picture kept under `sha256`, or null where there is none. */
  readBlob(sha256: string): Promise<Blob | null>
  writeBlob(sha256: string, data: Blob): Promise<void>
}

/** The folder beside the `.pwk` its pictures are kept in. */
export const BLOB_DIR = 'blobs'
