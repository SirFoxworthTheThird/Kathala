import { saveFolderBinding, loadFolderBinding, clearFolderBinding, checkPermission, type FolderBinding } from '@/lib/folderSync'
import { db, bibleOf } from '@/db/database'
import { latestSeq } from '@/db/hooks/useOperations'
import { resolveFolderSyncState, conflictCopyName, numberedName, MERGED_UNSAVED, type FolderSyncState } from '@/lib/folderSyncState'
import { fileWorld, sameWorldFile } from '@/lib/syncFile'
import { SyncRevConflict, type SyncMeta, type SyncTransport, type WriteCondition } from '@/lib/syncTransport'
import { folderTransport } from '@/lib/transports/folder'
import { diffBlobs, hydrateSyncFile } from '@/lib/blobSync'
import { exportSyncData, exportSyncFiles } from './cloudSyncHelpers'

/**
 * The synced place's side of folder sync: reading the bound file's timestamp,
 * and writing the world to it while recording enough to detect the next remote
 * change. The rules for what those facts mean live in
 * `src/lib/folderSyncState.ts`, which is pure and unit-tested.
 *
 * Every read and write goes through a `SyncTransport` (#807): the binding's
 * folder by default (`transportOf`), or the one a caller gives — a test's, or a
 * place that is not a folder.
 */

/** The place a binding keeps its world in. */
export const transportOf = (binding: FolderBinding): SyncTransport => folderTransport(binding.handle)

/**
 * Write the world to its bound file: its uploaded pictures first, each only if
 * the place does not hold it whole yet, then the file that lists them, so a
 * reader never finds a file naming a picture this device has not written.
 *
 * A picture is held whole when its file is there at its full size. A write
 * that was cut off (a closed tab, an aborted stream) can leave the name with
 * fewer bytes or none, and taking the name alone as the picture would publish a
 * file listing a picture nobody can read. Such a picture is written again.
 */
async function writeWorld(
  worldId: string,
  name: string,
  transport: SyncTransport,
  condition: WriteCondition = {},
): Promise<SyncMeta> {
  const { json, files } = await exportSyncFiles(worldId)
  const there = files.size ? await transport.listBlobs() : new Map<string, number>()
  const whole = [...there].filter(([sha256, size]) => files.get(sha256)?.data.size === size).map(([sha256]) => sha256)
  const { toUpload } = diffBlobs(files.keys(), whole)
  for (const sha256 of toUpload) await transport.writeBlob(sha256, files.get(sha256)!.data)
  return transport.writeText(name, json, condition)
}

/** This device's picture of an id, for a synced copy to take rather than read from the place. */
async function localPicture(id: string): Promise<Blob | null> {
  const data = (await db.blobs.get(id))?.data
  return data instanceof Blob ? data : null
}

/**
 * The bound file as an import reads it: its listed pictures put back inline
 * (\`hydrateSyncFile\`), or null where there is no file. Throws
 * \`MissingPictures\` where the place does not hold them all yet.
 */
export async function readSyncCopy(binding: FolderBinding, transport: SyncTransport = transportOf(binding)): Promise<string | null> {
  const file = await transport.readText(binding.fileName)
  if (!file) return null
  return hydrateSyncFile(file.text, { local: localPicture, remote: (sha256) => transport.readBlob(sha256) })
}

/*
  A series in a folder (issue #698). A book of a series is kept in its folder as
  the series is, one file holding the series and every book in it, since a book
  cannot come back over itself on its own: its file carries the series' cast,
  and the cast is the series'. So a book's folder is its series' folder, and
  every function here is given the world kept there, `syncKeyOf(book)`.
*/

/** The world a world is kept in a folder as: its series, for a book of one, else itself. */
export const syncKeyOf = (worldId: string): string => bibleOf(worldId)

/** A series' file in its folder, named apart from any book's of the same name. */
export const seriesFileName = (name: string) => `${name.replace(/[^a-z0-9]/gi, '_')}_series.pwk`

/**
 * How far the world kept in a folder has moved: its journal's seq, or, for a
 * series, every part's (the series' and each book's), in one string, so an edit
 * in any book moves it, and a book added or taken out does too.
 */
export async function syncVersion(key: string): Promise<number | string> {
  const here = await db.worlds.get(key)
  if (here?.kind !== 'series') return latestSeq(key)
  const books = (await db.worlds.where('seriesId').equals(key).primaryKeys()).map(String).sort()
  const parts = [key, ...books]
  const seqs = await Promise.all(parts.map(latestSeq))
  return parts.map((id, i) => `${id}:${seqs[i]}`).join('|')
}

/**
 * The folder a world is kept in: its own, or its series'. A book bound to a
 * folder before it was in a series gives that folder to its series, for the
 * series' file, and its own binding goes: one book's file in the folder would
 * be a copy that could not come back. The series has not been written there,
 * so it is recorded as if the folder held a file this device did not write:
 * no file there, and the next save writes it; one there, written by another
 * device, and it is loaded or kept apart, never written over.
 */
export async function loadSyncBinding(worldId: string): Promise<FolderBinding | null> {
  const key = syncKeyOf(worldId)
  const bound = await loadFolderBinding(key)
  if (bound || key === worldId) return bound
  const own = await loadFolderBinding(worldId)
  const series = own && await db.worlds.get(key)
  if (!own || !series) return null
  const adopted: FolderBinding = {
    worldId: key,
    handle: own.handle,
    fileName: seriesFileName(series.name),
    lastSyncedAt: 0,
    lastSyncedSeq: await syncVersion(key),
    lastPushedFileModified: 0,
  }
  await saveFolderBinding(adopted)
  await clearFolderBinding(worldId)
  return adopted
}

/** The bound file's lastModified, or undefined if it is gone or unreadable. */
export async function readFileModified(binding: FolderBinding, transport: SyncTransport = transportOf(binding)): Promise<number | undefined> {
  return (await transport.readMeta(binding.fileName))?.modified
}

export interface FolderSyncStatus {
  state: FolderSyncState
  localSeq: number | string
  fileModified?: number
  /** The bound file as the place gave it at this look, or null where there was none: its \`rev\` is what a write conditional on this look expects. */
  meta: SyncMeta | null
}

export async function readFolderSyncState(
  worldId: string,
  binding: FolderBinding,
  transport: SyncTransport = transportOf(binding),
): Promise<FolderSyncStatus> {
  const [localSeq, meta] = await Promise.all([
    syncVersion(worldId),
    transport.readMeta(binding.fileName),
  ])
  const fileModified = meta?.modified
  return {
    meta,
    state: resolveFolderSyncState({
      localSeq,
      lastSyncedSeq: binding.lastSyncedSeq,
      fileModified,
      lastPushedFileModified: binding.lastPushedFileModified,
    }),
    localSeq,
    fileModified,
  }
}

/**
 * Write the world to its bound folder and record the two facts the next
 * conflict check needs: the journal seq this file represents, and the
 * lastModified the filesystem gave it.
 *
 * Unconditional unless a \`condition\` is given — callers decide whether writing
 * is safe. Auto-save checks first, and gives what it found, so a file another
 * device wrote since is not written over (\`SyncRevConflict\`); "save anyway"
 * from the panel is the user overriding on purpose.
 */
export async function pushWorldToFolder(
  worldId: string,
  binding: FolderBinding,
  transport: SyncTransport = transportOf(binding),
  condition: WriteCondition = {},
): Promise<FolderBinding> {
  // Taken before the world is read: a record written while the file is being
  // made may or may not be in it, so it counts as changed since.
  const baseAt = Date.now()
  // The place gives back the file's timestamp rather than this device's clock:
  // it is the authority, and it may round or skew. Comparing our own clock
  // against its value is what would produce phantom conflicts.
  const written = await writeWorld(worldId, binding.fileName, transport, condition)
  const seq = await syncVersion(worldId)
  const next: FolderBinding = {
    ...binding,
    lastSyncedAt: Date.now(),
    lastSyncedSeq: seq,
    lastPushedFileModified: written.modified,
    baseAt,
  }
  // Writing the bound file ends the divergence; the side copy stays on disk as
  // a record but is no longer where auto-save goes.
  delete next.conflictFileName
  delete next.conflictSince
  await saveFolderBinding(next)
  return next
}

/**
 * Write this device's world to a *side* file, leaving the bound file untouched.
 *
 * Used when the folder diverged: pausing would protect the other device while
 * stranding this one, so the author's work still lands on disk — the same
 * conflicted-copy convention Dropbox and friends use. The bound file's
 * bookkeeping is deliberately not updated, because we have not written it.
 */
export async function pushConflictCopy(
  worldId: string,
  binding: FolderBinding,
  transport: SyncTransport = transportOf(binding),
): Promise<FolderBinding> {
  const name = binding.conflictFileName ?? conflictCopyName(binding.fileName, new Date())
  await writeSideCopy(worldId, binding, name, transport)

  const next: FolderBinding = {
    ...binding,
    conflictFileName: name,
    conflictSince: binding.conflictSince ?? Date.now(),
  }
  await saveFolderBinding(next)
  return next
}

/**
 * Write this device's world to `name` beside the bound file, touching neither
 * that file nor the binding's bookkeeping: a conflict copy, or the copy kept
 * before **Replace this device’s copy** (UX-6-4).
 *
 * Whole, its pictures inline, as a backup is (#807): a side copy is the way
 * back, imported by hand with **Import World**, which cannot read the folder's
 * \`blobs/\`. Listed there, a picture only this device had — the very thing a
 * replace removes — would not come back with it.
 */
export async function writeSideCopy(worldId: string, binding: FolderBinding, name: string, transport: SyncTransport = transportOf(binding)): Promise<void> {
  await transport.writeSideFile(name, await exportSyncData(worldId))
}

/** Forget the conflict copy — the divergence has been resolved either way. */
export async function clearConflictCopy(binding: FolderBinding): Promise<FolderBinding> {
  if (!binding.conflictFileName) return binding
  const next = { ...binding }
  delete next.conflictFileName
  delete next.conflictSince
  await saveFolderBinding(next)
  return next
}

/**
 * Record that the folder's copy is now what this device holds — used after a
 * successful load, so the next auto-save doesn't immediately think the folder
 * is ahead of us.
 *
 * `kept`: the load was a merge that kept work of this device's the folder's
 * file lacks (`mergeKept`). Then the folder is behind, not level: the version
 * recorded is one no journal has (`MERGED_UNSAVED`), so the world reads as
 * *Unsaved changes* and auto-save writes the merge out, and when the copies
 * last agreed is not known until it has.
 */
export async function markPulled(
  worldId: string,
  binding: FolderBinding,
  options: { kept?: boolean } = {},
  transport: SyncTransport = transportOf(binding),
): Promise<FolderBinding> {
  const seq = await syncVersion(worldId)
  const fileModified = await readFileModified(binding, transport)
  const next: FolderBinding = {
    ...binding,
    lastSyncedAt: Date.now(),
    lastSyncedSeq: options.kept ? MERGED_UNSAVED : seq,
    lastPushedFileModified: fileModified,
    baseAt: Date.now(),
  }
  if (options.kept) delete next.baseAt
  delete next.conflictFileName
  delete next.conflictSince
  await saveFolderBinding(next)
  return next
}

/**
 * Whether this device now holds something the folder's file does not: after a
 * merge, whether it kept work of its own. `json` is the file as the merge read
 * it (\`previewSyncFile\`'s \`read\`), with the defaults an import fills in, which
 * this device's own copy then has too.
 */
export async function mergeKept(worldId: string, json: string): Promise<boolean> {
  return !sameWorldFile(json, await exportSyncData(worldId))
}

/** When this device and the folder last held the same, for a merge to tell whose a change is (`changedBy`). */
export const syncBase = (binding: FolderBinding): number | undefined => binding.baseAt

/**
 * What choosing a folder found there (D-1, UX-6-1):
 * - `empty`: no file of this world's name; bound, and the first save writes it.
 * - `same`: this world's copy, holding what this device holds; bound as up to date.
 * - `differs`: this world's copy, holding something else. Bound as a copy this
 *   device did not write — *Newer copy in folder*, and *Saved to a conflict
 *   copy* once there are edits here — so auto-save never writes over it: Load
 *   or Save over settles it.
 * - `other`: a file of this world's name holding another world, or one Kathala
 *   cannot read. Nothing is bound; `beside` is a free name to write this world
 *   under instead, for the panel to offer.
 */
export type FolderFound =
  | { found: 'empty' | 'same' | 'differs'; binding: FolderBinding }
  | { found: 'other'; otherName: string | null; beside: string }

export async function bindFolder(
  key: string,
  handle: FileSystemDirectoryHandle,
  fileName: string,
  transport: SyncTransport = folderTransport(handle),
): Promise<FolderFound> {
  const fresh: FolderBinding = { worldId: key, handle, fileName, lastSyncedAt: 0 }
  const file = await transport.readText(fileName)
  if (!file) {
    await saveFolderBinding(fresh)
    return { found: 'empty', binding: fresh }
  }
  const held = fileWorld(file.text)
  if (held?.id !== key) {
    let n = 2
    while (await transport.readMeta(numberedName(fileName, n))) n++
    return { found: 'other', otherName: held?.name ?? null, beside: numberedName(fileName, n) }
  }
  const seq = await syncVersion(key)
  // Compared with its pictures put back; one whose pictures have not all
  // arrived is not yet this device's copy, whatever else it holds.
  const inline = await hydrateSyncFile(file.text, { local: localPicture, remote: (sha256) => transport.readBlob(sha256) }).catch(() => null)
  if (inline !== null && sameWorldFile(inline, await exportSyncData(key))) {
    const now = Date.now()
    const binding: FolderBinding = { ...fresh, lastSyncedAt: now, lastSyncedSeq: seq, lastPushedFileModified: file.meta.modified, baseAt: now }
    await saveFolderBinding(binding)
    return { found: 'same', binding }
  }
  // As `loadSyncBinding` adopts a folder: recorded as if the file were written
  // by another device after the last save from here, which it may have been.
  const binding: FolderBinding = { ...fresh, lastSyncedSeq: seq, lastPushedFileModified: 0 }
  await saveFolderBinding(binding)
  return { found: 'differs', binding }
}

/** Bind `fileName`, beside another world's file in the folder: a new file, so nothing is there to read. */
export async function bindBeside(key: string, handle: FileSystemDirectoryHandle, fileName: string): Promise<FolderBinding> {
  const binding: FolderBinding = { worldId: key, handle, fileName, lastSyncedAt: 0 }
  await saveFolderBinding(binding)
  return binding
}

/** How much of the book this device holds, for the confirm before **Replace this device’s copy** says what goes (UX-6-4). */
export async function worldCounts(key: string): Promise<{ chapters: number; scenes: number }> {
  const parts = [key, ...(await db.worlds.where('seriesId').equals(key).primaryKeys()).map(String)]
  const [chapters, scenes] = await Promise.all([
    db.chapters.where('worldId').anyOf(parts).count(),
    db.events.where('worldId').anyOf(parts).count(),
  ])
  return { chapters, scenes }
}

/** What auto-save did with one look at the folder. */
export type AutoSaved = 'unbound' | 'no-permission' | 'in-sync' | 'remote-ahead' | 'conflict-copy' | 'saved'

/**
 * Auto-save's one look at the folder, 30 s after the last change
 * (`useAutoFolderSync`). A book of a series is saved as its series is, whole,
 * to the series' folder (#698).
 *
 * It writes only when it cannot destroy anything. The folder is usually shared
 * between the author's machines, so a copy there that another device wrote is
 * never written over: with no edits here it is left to be loaded, and with
 * edits here too, this device's work goes to a side copy. `load` reads the
 * binding, and is the test's to give.
 */
export async function autoSaveToFolder(
  worldId: string,
  load: (worldId: string) => Promise<FolderBinding | null> = loadSyncBinding,
  transportFor: (binding: FolderBinding) => SyncTransport = transportOf,
): Promise<AutoSaved> {
  const binding = await load(worldId)
  if (!binding) return 'unbound'
  // Only proceed if the user already granted permission this session.
  // Auto-save cannot show a permission prompt (no user gesture).
  if (!(await checkPermission(binding.handle))) return 'no-permission'
  const transport = transportFor(binding)
  const { state, meta } = await readFolderSyncState(binding.worldId, binding, transport)
  if (state === 'in-sync') return 'in-sync'
  if (state === 'conflict') {
    // Both sides moved. Writing the bound file would destroy the other
    // device's work; writing nothing would strand this one. A side copy
    // keeps both, without the author having to notice anything.
    await pushConflictCopy(binding.worldId, binding, transport)
    return 'conflict-copy'
  }
  // remote-ahead: the folder has work we don't, and we have none of our
  // own to lose. Leave it for the user to load.
  if (state === 'remote-ahead') return 'remote-ahead'
  // never-synced or local-ahead: nothing there to lose at this look. Written
  // only if that is still so when the write comes, since the pictures and the
  // file take time to make; another device writing in between makes this a
  // conflict. The rev is the place's own, from this look: a server's ETag is
  // not a timestamp.
  const condition: WriteCondition = meta ? { expectedRev: meta.rev } : { expectAbsent: true }
  try {
    await pushWorldToFolder(binding.worldId, binding, transport, condition)
  } catch (e) {
    if (!(e instanceof SyncRevConflict)) throw e
    await pushConflictCopy(binding.worldId, binding, transport)
    return 'conflict-copy'
  }
  return 'saved'
}
