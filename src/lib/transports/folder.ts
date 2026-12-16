import { MODIFIED_TOLERANCE_MS } from '@/lib/folderSyncState'
import { BLOB_DIR, SyncRevConflict, type SyncMeta, type SyncTransport } from '@/lib/syncTransport'

/**
 * A folder on this machine, chosen with `showDirectoryPicker` and kept as a
 * `FileSystemDirectoryHandle` (`src/lib/folderSync.ts`): the transport desktop
 * folder sync has always used, now behind `SyncTransport` (#807).
 *
 * A file's rev is its `lastModified`. Some filesystems and sync clients round
 * that to the second, so `expectedRev` allows the same tolerance the folder's
 * state does (`MODIFIED_TOLERANCE_MS`). The folder cannot write a file only if
 * it is unchanged in one step: the check is made just before the write, which
 * narrows the race with another device to that gap and does not close it.
 */
export function folderTransport(handle: FileSystemDirectoryHandle): SyncTransport {
  async function file(name: string): Promise<File | null> {
    try {
      return await (await handle.getFileHandle(name)).getFile()
    } catch {
      // NotFoundError (someone moved or deleted it) or a permission failure.
      // Both mean "there is no file here to clobber", which is the safe reading.
      return null
    }
  }

  const metaOf = (f: File): SyncMeta => ({ modified: f.lastModified, rev: String(f.lastModified) })

  async function write(name: string, data: string | Blob): Promise<void> {
    const writable = await (await handle.getFileHandle(name, { create: true })).createWritable()
    await writable.write(data)
    await writable.close()
  }

  async function blobDir(create: boolean): Promise<FileSystemDirectoryHandle | null> {
    try {
      return await handle.getDirectoryHandle(BLOB_DIR, { create })
    } catch {
      return null
    }
  }

  return {
    kind: 'folder',

    async readMeta(name) {
      const f = await file(name)
      return f ? metaOf(f) : null
    },

    async readText(name) {
      const f = await file(name)
      return f ? { text: await f.text(), meta: metaOf(f) } : null
    },

    async writeText(name, text, options = {}) {
      if (options.expectedRev !== undefined) {
        const now = await file(name)
        const expected = Number(options.expectedRev)
        if (!now || Math.abs(now.lastModified - expected) > MODIFIED_TOLERANCE_MS) throw new SyncRevConflict(name)
      }
      await write(name, text)
      // Read the timestamp back rather than using Date.now(): the filesystem
      // is the authority, and it may round or skew.
      const written = await file(name)
      if (!written) throw new Error(`“${name}” could not be read back after it was written.`)
      return metaOf(written)
    },

    async writeSideFile(name, text) {
      await write(name, text)
    },

    async listBlobs() {
      const dir = await blobDir(false)
      const out = new Set<string>()
      if (!dir) return out
      for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) out.add(name)
      return out
    },

    async readBlob(sha256) {
      const dir = await blobDir(false)
      if (!dir) return null
      try {
        return await (await dir.getFileHandle(sha256)).getFile()
      } catch {
        return null
      }
    },

    async writeBlob(sha256, data) {
      const dir = await blobDir(true)
      if (!dir) throw new Error(`The “${BLOB_DIR}” folder could not be made.`)
      const writable = await (await dir.getFileHandle(sha256, { create: true })).createWritable()
      await writable.write(data)
      await writable.close()
    },
  }
}
