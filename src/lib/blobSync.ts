import type { BlobExport } from '@/lib/exportImport'

/**
 * A synced world's pictures kept apart from its text (issue #807).
 *
 * A `.pwk` written for backup carries each uploaded picture inline, as base64,
 * so folder sync rewrote every map and portrait whenever a word changed. The
 * copy a synced place keeps instead *lists* each uploaded picture by the
 * SHA-256 of its bytes, and the bytes are kept once, under `blobs/<sha256>`
 * beside it (`src/lib/syncTransport.ts`). A picture already there is not
 * written again, and two worlds in one folder that share a picture share the
 * file.
 *
 * Loading puts the pictures back first (`hydrateSyncFile`), so what the import
 * reads is the inline `.pwk` it has always read: merging, previews and the
 * comparisons in `src/lib/syncFile.ts` see no difference.
 *
 * A linked picture (one kept as a URL) has no bytes here, and travels as it
 * always has.
 */

/** A stored picture, as `db.blobs` holds it. */
export interface StoredBlob {
  id: string
  worldId: string
  mimeType: string
  data?: Blob
  url?: string
  createdAt: number
}

/** A picture's bytes, to be kept under `blobs/` by its hash. */
export interface BlobFile {
  sha256: string
  mimeType: string
  data: Blob
}

/** The lowercase hex SHA-256 of a picture's bytes: its name under `blobs/`. */
export async function sha256Hex(data: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await data.arrayBuffer())
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = reader.result as string
      resolve(result.split(',')[1])
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = atob(base64)
  const array = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i++) {
    array[i] = bytes.charCodeAt(i)
  }
  return new Blob([array], { type: mimeType })
}

/**
 * Whether a file's picture entry lists the picture rather than carrying it: a
 * hash, and neither its bytes nor a link. Such an entry is only a picture where
 * the `blobs/` folder beside its file can be read.
 */
export function isListed(b: BlobExport): boolean {
  return typeof b.sha256 === 'string' && b.dataBase64 === undefined && !b.url
}

/**
 * The picture entries for a synced copy, and the files to keep under `blobs/`.
 * An uploaded picture is listed by hash; a linked one keeps its URL. One whose
 * bytes are missing is written as an export writes it, empty, so this copy says
 * no more about it than a backup does.
 */
export async function blobManifest(raw: readonly StoredBlob[]): Promise<{ entries: BlobExport[]; files: Map<string, BlobFile> }> {
  const entries: BlobExport[] = []
  const files = new Map<string, BlobFile>()
  for (const b of raw) {
    const base = { id: b.id, worldId: b.worldId, mimeType: b.mimeType, createdAt: b.createdAt }
    if (b.url) { entries.push({ ...base, url: b.url }); continue }
    if (!b.data) { entries.push({ ...base, dataBase64: '' }); continue }
    const sha256 = await sha256Hex(b.data)
    entries.push({ ...base, sha256 })
    if (!files.has(sha256)) files.set(sha256, { sha256, mimeType: b.mimeType, data: b.data })
  }
  return { entries, files }
}

/**
 * What has to travel between this device and a synced place, by hash:
 * `toUpload`, held here and not there; `toDownload`, there and not held here.
 */
export function diffBlobs(local: Iterable<string>, remote: Iterable<string>): { toUpload: string[]; toDownload: string[] } {
  const here = new Set(local)
  const there = new Set(remote)
  return {
    toUpload: [...here].filter((h) => !there.has(h)).sort(),
    toDownload: [...there].filter((h) => !here.has(h)).sort(),
  }
}

/** A synced copy names pictures that cannot be read yet: it is not loaded, since it would load without them. */
export class MissingPictures extends Error {
  readonly count: number
  constructor(count: number) {
    super(count === 1
      ? 'One picture this copy names has not reached the folder yet. Try again once the folder has finished syncing.'
      : `${count} pictures this copy names have not reached the folder yet. Try again once the folder has finished syncing.`)
    this.name = 'MissingPictures'
    this.count = count
  }
}

/** Where `hydrateSyncFile` finds a listed picture's bytes. */
export interface PictureSources {
  /** This device's picture of that id, if it has one. */
  local(id: string): Promise<Blob | null>
  /** The synced place's picture of that hash. */
  remote(sha256: string): Promise<Blob | null>
}

/**
 * A synced copy with its listed pictures put back inline: the `.pwk` an
 * import reads. A picture this device already holds, the same bytes under the
 * same id, is taken from here; the rest are read from the place, and checked
 * against their hash, since a cloud client may still be writing one.
 *
 * Throws `MissingPictures`, before anything is written, if any listed picture
 * is neither here nor readable there. A copy with nothing listed — every copy
 * from before #807 — comes back as it was given.
 */
export async function hydrateSyncFile(text: string, sources: PictureSources): Promise<string> {
  let file: { blobs?: unknown }
  try { file = JSON.parse(text) } catch { return text }
  if (!file || typeof file !== 'object' || !Array.isArray(file.blobs)) return text
  const blobs = file.blobs as BlobExport[]
  const listed = blobs.filter(isListed)
  if (listed.length === 0) return text

  const bytes = new Map<string, Blob>()
  for (const b of listed) {
    if (bytes.has(b.sha256!)) continue
    const mine = await sources.local(b.id)
    if (mine && (await sha256Hex(mine)) === b.sha256) bytes.set(b.sha256!, mine)
  }
  const { toDownload } = diffBlobs(bytes.keys(), listed.map((b) => b.sha256!))
  for (const sha256 of toDownload) {
    const theirs = await sources.remote(sha256)
    if (theirs && (await sha256Hex(theirs)) === sha256) bytes.set(sha256, theirs)
  }
  const missing = listed.filter((b) => !bytes.has(b.sha256!))
  if (missing.length) throw new MissingPictures(missing.length)

  file.blobs = await Promise.all(blobs.map(async (b) => {
    if (!isListed(b)) return b
    const inline: BlobExport = { ...b, dataBase64: await blobToBase64(bytes.get(b.sha256!)!) }
    delete inline.sha256
    return inline
  }))
  return JSON.stringify(file)
}
