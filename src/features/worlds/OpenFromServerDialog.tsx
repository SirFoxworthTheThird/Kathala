import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { momentSaid } from '@/lib/when'
import { listWebdavWorlds, webdavTransport } from '@/lib/transports/webdav'
import { webdavPlace } from '@/lib/syncPlaces'
import { openKept } from './OpenFromDropboxDialog'
import { WebdavForm, useWebdavAccount } from './WebdavServer'

/**
 * A world kept on a WebDAV server of the reader's own, opened on a device that
 * does not have it yet (#809): a phone, most often, where there is no world
 * whose Cloud Sync could set the server up. So the server is set up here too.
 * The world is brought in with its pictures and kept on the server from then
 * on; a series' file brings in its books, and leaves the reader on the world
 * list, as Import does.
 */

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The world brought in, or the one already here, to go to. Not called for a series. */
  onOpened: (worldId: string) => void
}

export function OpenFromServerDialog({ open, onOpenChange, onOpened }: Props) {
  const account = useWebdavAccount()
  const [settingUp, setSettingUp] = useState(false)
  const [worlds, setWorlds] = useState<Array<{ name: string; modified: number }> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !account) return
    let gone = false
    setWorlds(null)
    setError(null)
    listWebdavWorlds().then((w) => { if (!gone) setWorlds(w) }, (e: Error) => { if (!gone) setError(e.message) })
    return () => { gone = true }
  }, [open, account])

  async function pick(name: string) {
    if (!account) return
    setOpening(name)
    setError(null)
    try {
      const { worldId, series } = await openKept(name, webdavTransport(), { place: 'webdav', url: account.url })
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
          <DialogTitle>Open from a WebDAV server</DialogTitle>
          <DialogDescription>
            {account
              ? `The worlds in ${webdavPlace(account.url)}. One you open is kept there from then on, on this device too.`
              : 'For a WebDAV server of your own that lets Kathala’s address in (CORS). Give its folder, and open a world kept there.'}
          </DialogDescription>
        </DialogHeader>
        {account === null && (settingUp
          ? <WebdavForm onConnected={() => setSettingUp(false)} onCancel={() => setSettingUp(false)} />
          : <Button variant="outline" onClick={() => setSettingUp(true)}>Set up a server…</Button>)}
        {account && worlds === null && !error && (
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Reading the folder…</p>
        )}
        {account && worlds !== null && worlds.length === 0 && (
          <p className="text-xs text-[hsl(var(--muted-foreground))]">There is no world in that folder yet. Keep one there from a world’s Cloud Sync settings.</p>
        )}
        {account && worlds && worlds.length > 0 && (
          <ul aria-label="Worlds on the server" className="max-h-72 space-y-1 overflow-y-auto">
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
