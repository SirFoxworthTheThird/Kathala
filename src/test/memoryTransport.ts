import { MODIFIED_TOLERANCE_MS } from '@/lib/folderSyncState'
import { SyncRevConflict, type SyncMeta, type SyncTransport } from '@/lib/syncTransport'

/**
 * A synced place held in memory, for tests (#807): the contract a place that is
 * not a folder will meet, with none of a folder's machinery. `now` stamps each
 * write, as the place's own clock would, so a test owns the timestamps the
 * folder's state is read from.
 */
export class MemoryTransport implements SyncTransport {
  readonly kind = 'webdav' as const
  readonly files = new Map<string, { text: string; meta: SyncMeta }>()
  readonly blobs = new Map<string, Blob>()
  /** Every picture written, in order, so a test can say what travelled. */
  readonly blobWrites: string[] = []
  private readonly now: () => number

  constructor(now: () => number = Date.now) {
    this.now = now
  }

  private stamp(): SyncMeta {
    const modified = this.now()
    return { modified, rev: String(modified) }
  }

  async readMeta(name: string) {
    return this.files.get(name)?.meta ?? null
  }

  async readText(name: string) {
    return this.files.get(name) ?? null
  }

  async writeText(name: string, text: string, options: { expectedRev?: string } = {}) {
    if (options.expectedRev !== undefined) {
      const now = this.files.get(name)
      if (!now || Math.abs(now.meta.modified - Number(options.expectedRev)) > MODIFIED_TOLERANCE_MS) throw new SyncRevConflict(name)
    }
    const meta = this.stamp()
    this.files.set(name, { text, meta })
    return meta
  }

  async writeSideFile(name: string, text: string) {
    this.files.set(name, { text, meta: this.stamp() })
  }

  async listBlobs() {
    return new Set(this.blobs.keys())
  }

  async readBlob(sha256: string) {
    return this.blobs.get(sha256) ?? null
  }

  async writeBlob(sha256: string, data: Blob) {
    this.blobs.set(sha256, data)
    this.blobWrites.push(sha256)
  }

  /** The text kept under `name`; throws where there is none, as a test reading a file it expects would. */
  read(name: string): string {
    const f = this.files.get(name)
    if (!f) throw new Error(`no such file: ${name}`)
    return f.text
  }
}
