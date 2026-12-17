import { useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, bibleOf } from '@/db/database'
import { readUnsaved } from '@/db/hooks/unsavedRescue'
import { autoSaveToFolder } from './folderSyncRunner'
import { announceFolderSync, noteSaveOutcome } from './useFolderStanding'

const DEBOUNCE_MS = 30_000 // save 30 s after the last change
/** How soon a pull put off because someone was writing is tried again. */
export const PULL_RETRY_MS = 20_000
/** How often an open page that is shown looks for a newer copy on its own. */
export const IDLE_PULL_MS = 20_000
/** A browser spec's own interval for that look, in ms; \`0\` is never. */
export const IDLE_PULL_KEY = 'kathala-e2e-idle-pull-ms'

/**
 * How often the idle look is taken; 0 is never. The browser specs take every
 * look themselves, by showing or focusing the page, and several check what the
 * panel says before anything is taken: under a driven browser
 * (\`navigator.webdriver\`) the idle look is off unless a spec sets
 * \`IDLE_PULL_KEY\`. Only in a dev or test build; a released one always looks.
 */
export function idlePullMs(): number {
  if (import.meta.env.DEV || import.meta.env.VITE_E2E) {
    try {
      const set = localStorage.getItem(IDLE_PULL_KEY)
      if (set !== null) return Math.max(0, Number(set) || 0)
    } catch { /* storage refused: as unset */ }
    if (typeof navigator !== 'undefined' && navigator.webdriver) return 0
  }
  return IDLE_PULL_MS
}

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
  // shortly, rather than waiting for the next time the app is left. And while
  // the page stays open and shown, every \`IDLE_PULL_MS\`: a device left on a
  // screen takes what another device saved without being left and come back
  // to. That look only takes a copy; an edit here is auto-save's to write.
  useEffect(() => {
    if (!worldId) return
    const id = worldId
    let retry: ReturnType<typeof setTimeout> | undefined
    let gone = false
    async function look(idle = false) {
      if (gone) return
      const mayPull = mayPullNow(id)
      // The idle look is only for taking a copy: nothing to do while someone writes, hidden, or offline.
      if (idle && (!mayPull || document.visibilityState !== 'visible' || !navigator.onLine)) return
      clearTimeout(retry)
      try {
        const did = await autoSaveToFolder(id, { mayPull, stillMayPull: () => mayPullNow(id), pullOnly: idle })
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
    const every = idlePullMs()
    const idle = every > 0 ? setInterval(() => { void look(true) }, every) : undefined
    document.addEventListener('visibilitychange', shown)
    window.addEventListener('focus', back)
    window.addEventListener('online', back)
    return () => {
      gone = true
      clearTimeout(retry)
      clearInterval(idle)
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
