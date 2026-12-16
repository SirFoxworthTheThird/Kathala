/**
 * A folder on disk held in memory, for tests of `folderTransport`: the parts of
 * the File System Access API it touches — files, a subfolder, and listing a
 * folder's names. Each file is stamped by the folder clock (`setFolderClock`),
 * as a filesystem stamps it, not by the writer.
 *
 * Methods are the class's, and the clock is the module's, never an own
 * property: a binding keeps its handle in IndexedDB, and a real handle
 * structured-clones where a function-valued own property would not.
 */
let folderClock: () => number = () => Date.now()

/** What stamps every write to a `FakeFolder`, so a test owns the timestamps. */
export function setFolderClock(now: () => number): void {
  folderClock = now
}

export class FakeFolder {
  readonly name = 'Dropbox'
  readonly files = new Map<string, { data: string | Blob; lastModified: number }>()
  readonly dirs = new Map<string, FakeFolder>()

  async getFileHandle(name: string, opts?: { create?: boolean }) {
    const files = this.files
    if (!files.has(name) && !opts?.create) throw new DOMException(`no such file: ${name}`, 'NotFoundError')
    return {
      getFile: async () => {
        const f = files.get(name)
        if (!f) throw new DOMException('gone', 'NotFoundError')
        const blob = typeof f.data === 'string' ? new Blob([f.data]) : f.data
        return Object.assign(blob, { lastModified: f.lastModified, text: async () => (typeof f.data === 'string' ? f.data : await f.data.text()) })
      },
      createWritable: async () => {
        const parts: (string | Blob)[] = []
        return {
          write: async (chunk: string | Blob) => { parts.push(chunk) },
          close: async () => {
            const data = parts.every((p) => typeof p === 'string') ? parts.join('') : new Blob(parts)
            files.set(name, { data, lastModified: folderClock() })
          },
        }
      },
    }
  }

  async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
    let dir = this.dirs.get(name)
    if (!dir) {
      if (!opts?.create) throw new DOMException(`no such folder: ${name}`, 'NotFoundError')
      dir = new FakeFolder()
      this.dirs.set(name, dir)
    }
    return dir
  }

  /** Granted: what a folder chosen this session answers. */
  async queryPermission(): Promise<PermissionState> {
    return 'granted'
  }

  async *keys() {
    yield* this.files.keys()
  }

  /** The text kept under `name`; throws where there is none. */
  read(name: string): string {
    const f = this.files.get(name)
    if (!f || typeof f.data !== 'string') throw new Error(`no such file: ${name}`)
    return f.data
  }

  /** As a directory handle, for code that takes one. */
  get handle(): FileSystemDirectoryHandle {
    return this as unknown as FileSystemDirectoryHandle
  }
}
