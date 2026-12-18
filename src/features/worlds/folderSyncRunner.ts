import { saveFolderBinding, loadFolderBinding, clearFolderBinding, saveAncestor, loadAncestor, type FolderBinding } from '@/lib/folderSync'
import { hasAccess, transportOf } from '@/lib/syncPlaces'
import { db, bibleOf } from '@/db/database'
import { latestSeq } from '@/db/hooks/useOperations'
import { resolveFolderSyncState, conflictCopyName, numberedName, planSyncAction, MERGED_UNSAVED, type FolderSyncState } from '@/lib/folderSyncState'
import { fileWorld, sameWorldFile } from '@/lib/syncFile'
import { SyncRevConflict, type SyncMeta, type SyncTransport, type WriteCondition } from '@/lib/syncTransport'
import { diffBlobs, hydrateSyncFile, MissingPictures } from '@/lib/blobSync'
import { exportSyncData, exportSyncFiles, previewSyncFile } from './cloudSyncHelpers'
import type { SyncBase } from '@/lib/exportImport'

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

/** The place a binding keeps its world in: a folder, or Dropbox (#810, \`src/lib/syncPlaces.ts\`). */
export { transportOf }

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
): Promise<{ meta: SyncMeta; json: string }> {
  const { json, files } = await exportSyncFiles(worldId)
  const there = files.size ? await transport.listBlobs() : new Map<string, number>()
  const whole = [...there].filter(([sha256, size]) => files.get(sha256)?.data.size === size).map(([sha256]) => sha256)
  const { toUpload } = diffBlobs(files.keys(), whole)
  for (const sha256 of toUpload) await transport.writeBlob(sha256, files.get(sha256)!.data)
  return { meta: await transport.writeText(name, json, condition), json }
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
export async function readSyncCopy(binding: FolderBinding, transport: SyncTransport = transportOf(binding)): Promise<SyncCopy | null> {
  const file = await transport.readText(binding.fileName)
  if (!file) return null
  return {
    text: await hydrateSyncFile(file.text, { local: localPicture, remote: (sha256) => transport.readBlob(sha256) }),
    raw: file.text,
    meta: file.meta,
  }
}

/**
 * The bound file as a load read it: \`text\` with its pictures put back, for the
 * import; \`raw\`, as the folder holds it, the ancestor a load leaves; and
 * \`meta\`, the version it was read at — what a load records as agreed, never
 * a version read after, which may be another device's newer file (#808 review).
 */
export interface SyncCopy {
  text: string
  raw: string
  meta: SyncMeta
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
  if (here?.kind !== 'series') return `${await latestSeq(key)}${await proseMark(key)}`
  const books = (await db.worlds.where('seriesId').equals(key).primaryKeys()).map(String).sort()
  const parts = [key, ...books]
  const seqs = await Promise.all(parts.map(async (id) => `${await latestSeq(id)}${await proseMark(id)}`))
  return parts.map((id, i) => `${id}:${seqs[i]}`).join('|')
}

/**
 * What a world's prose holds, as a fingerprint (#814 reviews). A scene's text
 * is saved outside the journal, so the journal's seq never saw one written.
 * A count of rows and the latest time missed an edit stamped by a clock
 * running behind; a counter kept beside the prose missed one when the counter
 * could not be written. The texts themselves cannot miss: each scene's id and
 * text, in scene order, hashed (FNV-1a, two seeds), so the mark moves exactly
 * when the prose differs, whatever wrote it.
 */
async function proseMark(worldId: string): Promise<string> {
  const rows = await db.sceneTexts.where('worldId').equals(worldId).toArray()
  if (rows.length === 0) return ''
  rows.sort((a, b) => (a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0))
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995
  for (const r of rows) {
    const s = `${r.eventId}\u0000${r.text}\u0001`
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i)
      h1 = Math.imul(h1 ^ c, 0x01000193)
      h2 = Math.imul(h2 ^ c, 0x01000193) ^ (h2 >>> 15)
    }
  }
  return `~p${(h1 >>> 0).toString(36)}.${(h2 >>> 0).toString(36)}`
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
    // The whole place, as the book had it: a WebDAV server's address too, or the series could reach nothing (#816 review).
    place: own.place,
    handle: own.handle,
    url: own.url,
    account: own.account,
    accountName: own.accountName,
    fileName: seriesFileName(series.name),
    lastSyncedAt: 0,
    lastSyncedSeq: await syncVersion(key),
    lastPushedFileModified: 0,
  }
  await saveFolderBinding(adopted)
  await clearFolderBinding(worldId)
  // Nothing of the series' has been agreed with this folder yet.
  await saveAncestor(key, null)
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
      fileRev: meta?.rev,
      lastPushedRev: binding.lastPushedRev,
      revIsTime: transport.kind === 'folder',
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
  // The version this file holds, taken before the world is read for it: an
  // edit made while it is written — the pictures and the file take time — is
  // then still one the folder has not seen, and the next look sends it (#808
  // review). Taken after, it was counted as written.
  const seq = await syncVersion(worldId)
  // The place gives back the file's timestamp rather than this device's clock:
  // it is the authority, and it may round or skew. Comparing our own clock
  // against its value is what would produce phantom conflicts.
  const { meta: written, json } = await writeWorld(worldId, binding.fileName, transport, condition)
  const next: FolderBinding = {
    ...binding,
    lastSyncedAt: Date.now(),
    lastSyncedSeq: seq,
    lastPushedFileModified: written.modified,
    lastPushedRev: written.rev,
    baseAt,
  }
  // Writing the bound file ends the divergence; the side copy stays on disk as
  // a record but is no longer where auto-save goes.
  delete next.conflictFileName
  delete next.conflictSince
  await saveFolderBinding(next)
  // What was written is now what both hold: the ancestor of the next merge (#808).
  await saveAncestor(binding.worldId, json)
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
 *
 * `pulled`: the folder's file as the load read it (\`readSyncCopy\`). Either way
 * it is the last copy both this device and the folder have held, and so the
 * ancestor of the next merge (#808): what this device kept of its own is a
 * change since it. Its version is recorded as the one agreed: a file another
 * device wrote since the load read it is then still newer. Without it, the
 * file is read again, as it is now.
 */
export async function markPulled(
  worldId: string,
  binding: FolderBinding,
  options: { kept?: boolean; pulled?: SyncCopy } = {},
  transport: SyncTransport = transportOf(binding),
): Promise<FolderBinding> {
  const seq = await syncVersion(worldId)
  const read = options.pulled ?? await transport.readText(binding.fileName)
  const meta = read?.meta ?? null
  await saveAncestor(binding.worldId, options.pulled?.raw ?? read?.text ?? null)
  const next: FolderBinding = {
    ...binding,
    lastSyncedAt: Date.now(),
    lastSyncedSeq: options.kept ? MERGED_UNSAVED : seq,
    lastPushedFileModified: meta?.modified,
    lastPushedRev: meta?.rev,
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

/**
 * When this device and the folder last held the same, and what they held then,
 * for a merge to tell whose a change is: the ancestor where there is one (#808),
 * field by field; the time, by this device's clock, for what it does not hold.
 */
export async function syncBase(binding: FolderBinding): Promise<SyncBase> {
  const { readAncestor } = await import('@/lib/exportImport')
  return { at: binding.baseAt, ancestor: readAncestor(await loadAncestor(binding.worldId)) }
}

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

/** Where a world is bound: a folder chosen here, or the connected Dropbox (#810). */
export type SyncWhere = FileSystemDirectoryHandle | { place: 'dropbox' } | { place: 'onedrive'; account?: string; accountName?: string } | { place: 'webdav'; url: string }

/** A binding to \`where\`, as it starts: nothing written or read yet. */
function freshBinding(key: string, where: SyncWhere, fileName: string): FolderBinding {
  if ('place' in where && where.place === 'dropbox') return { worldId: key, place: 'dropbox', fileName, lastSyncedAt: 0 }
  if ('place' in where && where.place === 'onedrive') return { worldId: key, place: 'onedrive', account: where.account, accountName: where.accountName, fileName, lastSyncedAt: 0 }
  if ('place' in where && where.place === 'webdav') return { worldId: key, place: 'webdav', url: where.url, fileName, lastSyncedAt: 0 }
  return { worldId: key, handle: where as FileSystemDirectoryHandle, fileName, lastSyncedAt: 0 }
}

export async function bindFolder(
  key: string,
  where: SyncWhere,
  fileName: string,
  transport: SyncTransport = transportOf(freshBinding(key, where, fileName)),
): Promise<FolderFound> {
  const fresh = freshBinding(key, where, fileName)
  const file = await transport.readText(fileName)
  if (!file) {
    await saveFolderBinding(fresh)
    await saveAncestor(key, null)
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
    const binding: FolderBinding = { ...fresh, lastSyncedAt: now, lastSyncedSeq: seq, lastPushedFileModified: file.meta.modified, lastPushedRev: file.meta.rev, baseAt: now }
    await saveFolderBinding(binding)
    await saveAncestor(key, inline)
    return { found: 'same', binding }
  }
  // As `loadSyncBinding` adopts a folder: recorded as if the file were written
  // by another device after the last save from here, which it may have been.
  const binding: FolderBinding = { ...fresh, lastSyncedSeq: seq, lastPushedFileModified: 0 }
  await saveFolderBinding(binding)
  // The two have not agreed on anything yet.
  await saveAncestor(key, null)
  return { found: 'differs', binding }
}

/** Bind `fileName`, beside another world's file in the folder: a new file, so nothing is there to read. */
export async function bindBeside(key: string, where: SyncWhere, fileName: string): Promise<FolderBinding> {
  const binding = freshBinding(key, where, fileName)
  await saveFolderBinding(binding)
  await saveAncestor(key, null)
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

/** What sync did with one look at the folder. */
export type AutoSaved = 'unbound' | 'no-permission' | 'busy' | 'in-sync' | 'remote-ahead' | 'pulled' | 'conflict-copy' | 'saved' | 'left-to-save'

/** A look at the folder per world at a time: one already running is not started again beside it. */
const inFlight = new Set<string>()

export interface SyncOptions {
  /**
   * Whether a newer copy may be taken now, where this device has no edits
   * since the two last agreed (#808). The caller says no while someone is
   * writing — prose not yet saved, an editor in focus — since a merge rewrites
   * the store under them. Absent, nothing is pulled: auto-save after an edit
   * only ever writes.
   */
  mayPull?: boolean
  /**
   * Asked again just before a pull is applied, after the file has been read:
   * whether it may still be taken (#808 review). Absent, as \`mayPull\` said.
   */
  stillMayPull?: () => boolean
  /**
   * Only take a newer copy, and write nothing (\`left-to-save\`). The look an
   * open page takes on its own (\`useAutoFolderSync\`) leaves an edit here to
   * auto-save, which waits for a pause in the writing, and a copy changed on
   * both sides to that save or the next time the app is come back to.
   */
  pullOnly?: boolean
  /** The binding, for a test to give. */
  load?: (worldId: string) => Promise<FolderBinding | null>
  /** The place a binding keeps its world in, for a test to give. */
  transportFor?: (binding: FolderBinding) => SyncTransport
}

/**
 * Take the folder's newer copy, where this device has no edits since the two
 * last agreed (#808). A merge against what both last held: with nothing
 * changed here, it takes every change the folder's copy made. It waits —
 * returning false, and changing nothing — where it cannot be sure of that: no
 * ancestor, pictures not yet arrived, or anything the merge would have to ask
 * about.
 */
async function pullFromFolder(
  binding: FolderBinding,
  transport: SyncTransport,
  /** This device's version at the look that decided to pull. */
  version: number | string,
  stillMayPull: () => boolean,
): Promise<boolean> {
  const base = await syncBase(binding)
  if (!base.ancestor) return false
  let copy: SyncCopy | null
  try {
    copy = await readSyncCopy(binding, transport)
  } catch (e) {
    if (e instanceof MissingPictures) return false
    throw e
  }
  if (copy === null) return false
  let load: Awaited<ReturnType<typeof previewSyncFile>>
  try {
    load = await previewSyncFile(binding.worldId, copy.text, base)
  } catch {
    // Not this world's file (#808 review), or not one Kathala can read: taken
    // by nobody, and left for Load to say what it is.
    return false
  }
  if (load.preview.conflicts.length > 0) return false
  // Reading the file and its pictures takes time. An edit made here meanwhile,
  // or someone starting to type, makes this a device with work of its own, and
  // a merge would empty its Undo: checked again just before, and put off
  // (#808 review). The merge reads and writes the store as one import, so this
  // narrows what can land in between to that import's own reads.
  if ((await syncVersion(binding.worldId)) !== version || !stillMayPull()) return false
  await load.apply('merge')
  await markPulled(binding.worldId, binding, { kept: await mergeKept(binding.worldId, load.read()), pulled: copy }, transport)
  return true
}

/**
 * Sync's one look at the folder: 30 s after the last change
 * (\`useAutoFolderSync\`), and, with \`mayPull\`, when the world opens or the app
 * is come back to (#808). A book of a series is synced as its series is, whole,
 * with the series' folder (#698).
 *
 * It does only what cannot destroy anything (\`planSyncAction\`). The folder is
 * usually shared between the author's machines, so a copy there that another
 * device wrote is never written over: with no edits here it is taken, where
 * that may be done now, and otherwise left to be loaded; with edits here too,
 * this device's work goes to a side copy.
 */
export async function autoSaveToFolder(worldId: string, options: SyncOptions = {}): Promise<AutoSaved> {
  const { load = loadSyncBinding, transportFor = transportOf, mayPull = false, stillMayPull = () => mayPull, pullOnly = false } = options
  const binding = await load(worldId)
  if (!binding) return 'unbound'
  // Only proceed if the user already granted permission this session.
  // Auto-save cannot show a permission prompt (no user gesture).
  if (!(await hasAccess(binding))) return 'no-permission'
  if (inFlight.has(binding.worldId)) return 'busy'
  inFlight.add(binding.worldId)
  try {
    return await lookOnce(binding, transportFor(binding), mayPull, stillMayPull, pullOnly)
  } finally {
    inFlight.delete(binding.worldId)
  }
}

async function lookOnce(binding: FolderBinding, transport: SyncTransport, mayPull: boolean, stillMayPull: () => boolean, pullOnly: boolean): Promise<AutoSaved> {
  // Twice at most: a write the place refuses, because another device wrote in
  // between, is planned again from a fresh look rather than written over.
  for (let attempt = 0; ; attempt++) {
    const { state, meta, localSeq } = await readFolderSyncState(binding.worldId, binding, transport)
    const action = planSyncAction(state, { mayPull })
    if (action === 'none') return 'in-sync'
    if (action === 'wait') return 'remote-ahead'
    if (action === 'auto-pull') return (await pullFromFolder(binding, transport, localSeq, stillMayPull)) ? 'pulled' : 'remote-ahead'
    if (pullOnly) return 'left-to-save'
    if (action === 'conflict-copy' || attempt > 0) {
      // Both sides moved. Writing the bound file would destroy the other
      // device's work; writing nothing would strand this one. A side copy
      // keeps both, without the author having to notice anything.
      await pushConflictCopy(binding.worldId, binding, transport)
      return 'conflict-copy'
    }
    // auto-push: nothing there to lose at this look. Written only if that is
    // still so when the write comes, since the pictures and the file take time
    // to make. The rev is the place's own, from this look: a server's ETag is
    // not a timestamp.
    const condition: WriteCondition = meta ? { expectedRev: meta.rev } : { expectAbsent: true }
    try {
      await pushWorldToFolder(binding.worldId, binding, transport, condition)
      return 'saved'
    } catch (e) {
      if (!(e instanceof SyncRevConflict)) throw e
    }
  }
}
