import { useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, bibleOf } from '@/db/database'
import { readUnsaved } from '@/db/hooks/unsavedRescue'
import { autoSaveToFolder } from './folderSyncRunner'
import { announceFolderSync, noteSaveOutcome } from './useFolderStanding'

const DEBOUNCE_MS = 30_000 // save 30 s after the last change
/** How soon a pull put off because someone was writing is tried again. */
export const PULL_RETRY_MS = 20_000

/**
 * Whether a newer copy may be taken now (#808): not while anything typed here
 * is still owed to the store (\`unsavedRescue\`), nor while a field or editor
 * has focus, since a merge rewrites the store under whatever is open.
 */
export function mayPullNow(worldId: string): boolean {
  if (readUnsaved()?.worldId === worldId) return false
  const el = typeof document === 'undefined' ? null : document.activeElement
  if (el instanceof HTMLElement && (el.isContentEditable || el.matches('input, textarea, select'))) return false
  return true
}

/**
 * Watches all world data via liveQuery and auto-saves to the bound folder
 * 30 seconds after the last change.
 *
 * The bound folder is usually inside Dropbox/iCloud/OneDrive, so the file is
 * shared state between the author's machines. Auto-save therefore refuses to
 * write whenever the file has changed since we last wrote it — otherwise
 * whichever device saved last would silently destroy the other's work. Those
 * cases surface in the Cloud Sync panel for the user to resolve; see
 * src/lib/folderSyncState.ts.
 *
 * Must be called from a component that stays mounted for the lifetime of a
 * world session (e.g. AppShell).
 */
export function useAutoFolderSync(worldId: string | undefined) {
  const isFirst = useRef(true)

  // Subscribe to all world data. liveQuery re-fires whenever any of these
  // tables change for this world, including edits to existing records.
  const version = useLiveQuery(async () => {
    if (!worldId) return undefined
    await Promise.all([
      db.worlds.get(worldId),
      db.characters.where('worldId').equals(bibleOf(worldId)).toArray(),
      db.items.where('worldId').equals(bibleOf(worldId)).toArray(),
      db.locationMarkers.where('worldId').equals(bibleOf(worldId)).toArray(),
      db.events.where('worldId').equals(worldId).toArray(),
      db.chapters.where('worldId').equals(worldId).toArray(),
      db.characterSnapshots.where('worldId').equals(worldId).toArray(),
      db.itemPlacements.where('worldId').equals(worldId).toArray(),
      db.locationSnapshots.where('worldId').equals(worldId).toArray(),
      db.itemSnapshots.where('worldId').equals(worldId).toArray(),
      db.itemCustody.where('worldId').equals(worldId).toArray(),
      db.relationships.where('worldId').equals(bibleOf(worldId)).toArray(),
      db.relationshipSnapshots.where('worldId').equals(worldId).toArray(),
      db.timelines.where('worldId').equals(worldId).toArray(),
      db.mapAnnotations.where('worldId').equals(bibleOf(worldId)).toArray(),
      db.mapRegions.where('worldId').equals(bibleOf(worldId)).toArray(),
      db.proseNotes.where('worldId').equals(worldId).toArray(),
      db.revisionTasks.where('worldId').equals(worldId).toArray(),
      db.customFieldDefs.where('worldId').equals(bibleOf(worldId)).toArray(),
      db.fieldValues.where('worldId').equals(worldId).toArray(),
      db.researchItems.where('worldId').equals(bibleOf(worldId)).toArray(),
      db.successions.where('worldId').equals(bibleOf(worldId)).toArray(),
      // Prose is saved outside the journal, and is the work most worth sending (#808 review).
      db.sceneTexts.where('worldId').equals(worldId).toArray(),
    ])
    return Date.now()
  }, [worldId])

  // Look, and take a newer copy where nothing here can be lost, when the world
  // opens and whenever the app is come back to: shown again, focused, or back
  // online (#808). A pull put off because someone was writing is tried again
  // shortly, rather than waiting for the next time the app is left.
  useEffect(() => {
    if (!worldId) return
    const id = worldId
    let retry: ReturnType<typeof setTimeout> | undefined
    let gone = false
    async function look() {
      clearTimeout(retry)
      if (gone) return
      const mayPull = mayPullNow(id)
      try {
        const did = await autoSaveToFolder(id, { mayPull, stillMayPull: () => mayPullNow(id) })
        if (['saved', 'conflict-copy', 'pulled'].includes(did)) { noteSaveOutcome(id); announceFolderSync() }
        if (did === 'remote-ahead' && !mayPull && !gone) retry = setTimeout(() => { void look() }, PULL_RETRY_MS)
      } catch (e) {
        // As auto-save: the world is committed here, and the panel shows where the folder stands — told now.
        noteSaveOutcome(id, e)
        announceFolderSync()
      }
    }
    const shown = () => { if (document.visibilityState === 'visible') void look() }
    const back = () => { void look() }
    void look()
    document.addEventListener('visibilitychange', shown)
    window.addEventListener('focus', back)
    window.addEventListener('online', back)
    return () => {
      gone = true
      clearTimeout(retry)
      document.removeEventListener('visibilitychange', shown)
      window.removeEventListener('focus', back)
      window.removeEventListener('online', back)
    }
  }, [worldId])

  useEffect(() => {
    if (version === undefined) return
    // Skip the initial emission on mount — we don't want to save immediately.
    if (isFirst.current) {
      isFirst.current = false
      return
    }

    const timer = setTimeout(async () => {
      if (!worldId) return
      try {
        // Said at once to the chip and the panel, rather than at their next look (UX-6-7).
        if (['saved', 'conflict-copy'].includes(await autoSaveToFolder(worldId))) { noteSaveOutcome(worldId); announceFolderSync() }
      } catch (e) {
        noteSaveOutcome(worldId, e)
        // A failed auto-save is not silent data loss: the world is already
        // committed locally, and the panel shows the folder is behind. Told
        // now, not at the standing's next look twenty seconds on: a refusal
        // from Dropbox reads as Backup paused at once (#815 review).
        announceFolderSync()
      }
    }, DEBOUNCE_MS)

    return () => clearTimeout(timer)
  }, [version, worldId])
}
