import { useEffect, useState } from 'react'
import { Cloud, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { momentSaid } from '@/lib/when'
import { db } from '@/db/database'
import { DROPBOX_ACCOUNT_EVENT, loadDropboxAccount, startDropboxSignIn, takeDropboxNotice, type DropboxAccount } from '@/lib/dropbox'
import { dropboxTransport, listDropboxWorlds } from '@/lib/transports/dropbox'
import { hydrateSyncFile } from '@/lib/blobSync'
import { fileWorld } from '@/lib/syncFile'
import { bindBeside, markPulled, type SyncWhere } from './folderSyncRunner'
import type { SyncTransport } from '@/lib/syncTransport'
import { announceFolderSync } from './useFolderStanding'

/**
 * A world kept in Dropbox, opened on a device that does not have it yet (#810):
 * a phone, most often, where there is no folder to choose. The world is brought
 * in with its pictures and kept in Dropbox from then on, as **Keep in Dropbox**
 * would have kept it.
 *
 * A world already here is not brought in over itself: it is opened as it is.
 * Kept in Dropbox from its Cloud Sync panel, it is read first, and a copy that
 * differs is loaded with the merge's questions, never written over.
 *
 * A series' file brings in the series and its books, and the dialog leaves the
 * reader on the world list, where they are, as Import does. Sent to the
 * series' own id, the app opened its shared cast and maps as though they were
 * a book with no chapters (#815 review).
 */

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The world brought in, or the one already here, to go to. Not called for a series, whose books are on the world list. */
  onOpened: (worldId: string) => void
}

/** Bring a world kept in Dropbox in, and keep it there. Gives the world's id. */
export function openFromDropbox(name: string): Promise<{ worldId: string; already: boolean; series: boolean }> {
  return openKept(name, dropboxTransport(), { place: 'dropbox' })
}

/**
 * Bring a world kept in a place in, and keep it there (#810, #809): Dropbox,
 * or a WebDAV server. Gives the world's id, whether it was here already, and
 * whether the file was a series'.
 */
export async function openKept(name: string, transport: SyncTransport, where: SyncWhere): Promise<{ worldId: string; already: boolean; series: boolean }> {
  const file = await transport.readText(name)
  if (!file) throw new Error(`“${name}” is no longer there.`)
  const held = fileWorld(file.text)
  if (!held) throw new Error(`“${name}” is not a world Kathala can read.`)
  const lib = await import('@/lib/exportImport')
  const series = lib.isSeriesFile(JSON.parse(file.text))
  if (await db.worlds.get(held.id)) return { worldId: held.id, already: true, series }
  const text = await hydrateSyncFile(file.text, { local: async () => null, remote: (sha256) => transport.readBlob(sha256) })
  const data: unknown = JSON.parse(text)
  const worldId = series
    ? await lib.importSeriesData(lib.readSeriesFile(data), 'replace')
    : await lib.importWorldFromJson(text)
  // Kept in Dropbox from here, and level with it: this device holds exactly the
  // file it read. Recorded as a load records it — the version read, and the file
  // as the ancestor — rather than compared again, since the import fills in
  // defaults the file does not spell out.
  const binding = await bindBeside(worldId, where, name)
  await markPulled(worldId, binding, { pulled: { text, raw: file.text, meta: file.meta } }, transport)
  announceFolderSync()
  return { worldId, already: false, series }
}

export function OpenFromDropboxDialog({ open, onOpenChange, onOpened }: Props) {
  const [account, setAccount] = useState<DropboxAccount | null | undefined>(undefined)
  const [worlds, setWorlds] = useState<Array<{ name: string; modified: number }> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let gone = false
    const read = () => {
      void loadDropboxAccount().then((a) => { if (!gone) setAccount(a) }, () => { if (!gone) setAccount(null) })
      // A sign-in started here that came back without connecting says why (#815 review).
      const notice = takeDropboxNotice()
      if (notice && !gone) setError(`Dropbox did not connect: ${notice}`)
    }
    read()
    window.addEventListener(DROPBOX_ACCOUNT_EVENT, read)
    return () => { gone = true; window.removeEventListener(DROPBOX_ACCOUNT_EVENT, read) }
  }, [open])

  useEffect(() => {
    if (!open || !account) return
    let gone = false
    setWorlds(null)
    setError(null)
    listDropboxWorlds().then((w) => { if (!gone) setWorlds(w) }, (e: Error) => { if (!gone) setError(e.message) })
    return () => { gone = true }
  }, [open, account])

  async function pick(name: string) {
    setOpening(name)
    setError(null)
    try {
      const { worldId, series } = await openFromDropbox(name)
      onOpenChange(false)
      if (!series) onOpened(worldId)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOpening(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-w-sm flex-col p-5">
        <DialogHeader>
          <DialogTitle>Open from Dropbox</DialogTitle>
          <DialogDescription>
            {account === null
              ? 'Connect your Dropbox to open a world you keep there. Kathala can reach only its own folder, Apps/Kathala.'
              : 'The worlds in your Dropbox’s Apps/Kathala folder. One you open is kept there from then on, on this device too.'}
          </DialogDescription>
        </DialogHeader>
        {account === null && (
          <Button variant="outline" className="gap-1.5" onClick={() => { void startDropboxSignIn().catch((e: Error) => setError(e.message)) }}>
            <Cloud className="h-4 w-4" />
            Connect Dropbox
          </Button>
        )}
        {account && worlds === null && !error && (
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Reading your Dropbox…</p>
        )}
        {account && worlds !== null && worlds.length === 0 && (
          <p className="text-xs text-[hsl(var(--muted-foreground))]">There is no world in Apps/Kathala yet. Keep one there from a world’s Cloud Sync settings.</p>
        )}
        {account && worlds && worlds.length > 0 && (
          <ul aria-label="Worlds in Dropbox" className="max-h-72 space-y-1 overflow-y-auto">
            {worlds.map((w) => (
              <li key={w.name}>
                <Button variant="ghost" className="h-auto w-full justify-between gap-2 py-2 text-left" disabled={opening !== null} onClick={() => { void pick(w.name) }}>
                  <span className="truncate">{w.name.replace(/\.pwk$/i, '').replace(/_/g, ' ')}</span>
                  <span className="shrink-0 text-[10px] text-[hsl(var(--muted-foreground))]">
                    {opening === w.name ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : momentSaid(w.modified)}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}
        {error && <p role="alert" className="text-xs text-[hsl(var(--error-ink))]">{error}</p>}
      </DialogContent>
    </Dialog>
  )
}
