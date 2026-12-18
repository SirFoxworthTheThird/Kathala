import { useEffect, useState } from 'react'
import { Cloud, Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { db } from '@/db/database'
import { loadAllFolderBindings, type FolderBinding } from '@/lib/folderSync'
import { isDropbox, isOneDrive, isWebdav, webdavPlace } from '@/lib/syncPlaces'
import { booksKeptIn, booksLine, type WorldKind } from '@/lib/accountBooks'
import { DROPBOX_ACCOUNT_EVENT, clearDropboxAccount, dropboxAvailable, loadDropboxAccount, startDropboxSignIn, takeDropboxNotice, type DropboxAccount } from '@/lib/dropbox'
import { ONEDRIVE_ACCOUNT_EVENT, clearOneDriveAccount, loadOneDriveAccount, onedriveAvailable, startOneDriveSignIn, takeOneDriveNotice, type OneDriveAccount } from '@/lib/onedrive'
import { clearWebdavAccount, sameFolder, webdavAvailable } from '@/lib/webdav'
import { SettingsSection } from './SettingsSection'
import { WebdavForm, useWebdavAccount } from './WebdavServer'
import { FOLDER_SYNC_EVENT, announceFolderSync } from './useFolderStanding'

/*
  The cloud accounts on this device (docs/records/settings-plan.md, D-7).

  Dropbox, OneDrive and a WebDAV server are connected once per device, not
  once per book, so they are connected, changed and signed out of here, in App
  settings. A book's Cloud Sync only chooses which of them keeps that book, and
  keeps its one repair button where a book's backup is paused.

  Signing out says first what it pauses: the books on this device kept there,
  counted by `booksKeptIn`, a series' every book.
*/

type Status = { text: string; error?: boolean }

/** The bindings on this device and the worlds they key, read again whenever a book's place or an account changes. */
function useKept(): { bindings: FolderBinding[]; worlds: WorldKind[] } {
  const [kept, setKept] = useState<{ bindings: FolderBinding[]; worlds: WorldKind[] }>({ bindings: [], worlds: [] })
  useEffect(() => {
    let gone = false
    const read = () => {
      void Promise.all([loadAllFolderBindings(), db.worlds.toArray()]).then(([bindings, worlds]) => {
        if (!gone) setKept({ bindings, worlds: worlds.map((w) => ({ id: w.id, kind: w.kind, seriesId: w.seriesId })) })
      }, () => {})
    }
    read()
    const events = [FOLDER_SYNC_EVENT, DROPBOX_ACCOUNT_EVENT, ONEDRIVE_ACCOUNT_EVENT]
    for (const e of events) window.addEventListener(e, read)
    return () => { gone = true; for (const e of events) window.removeEventListener(e, read) }
  }, [])
  return kept
}

/** One cloud account: whether it is connected and as whom, how many books it keeps, and Connect or Sign out. */
function AccountRow({ cloud, account, books, note, onConnect, onSignOut }: {
  cloud: string
  account: { name?: string } | null
  books: number
  note?: string
  onConnect: () => void
  onSignOut: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div role="group" aria-label={cloud} className="space-y-2 rounded-md border border-[hsl(var(--border))] p-3">
      <p className="flex items-center gap-2 text-sm font-medium text-[hsl(var(--foreground))]">
        <Cloud className="h-4 w-4 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
        {account ? `${cloud}: connected${account.name ? ` as ${account.name}` : ''}` : cloud}
      </p>
      <p className="text-xs text-[hsl(var(--muted-foreground))]">
        {account
          ? `${booksLine(books)} on this device kept here.`
          : `Not connected. Connecting lets any book here be kept in your ${cloud}, in Apps/Kathala — Kathala can reach only that folder.`}
      </p>
      {note && <p className="text-[11px] leading-snug text-[hsl(var(--muted-foreground))]">{note}</p>}
      {confirming ? (
        <div className="space-y-2">
          <p className="text-xs text-[hsl(var(--foreground))]">
            {`Signing out pauses the backup of the ${booksLine(books)} kept in ${cloud} on this device. Your files in ${cloud} stay where they are.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => { setConfirming(false); onSignOut() }}>{`Sign out of ${cloud}`}</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {account ? (
            // Nothing kept there, nothing to pause: signed out at once.
            <Button size="sm" variant="ghost" className="text-[hsl(var(--muted-foreground))]" onClick={() => (books > 0 ? setConfirming(true) : onSignOut())}>
              {books > 0 ? `Sign out of ${cloud}…` : `Sign out of ${cloud}`}
            </Button>
          ) : (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={onConnect}>
              <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
              {`Connect ${cloud}`}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** The WebDAV server set up on this device: set up, changed, or forgotten. */
function WebdavRow({ books, onStatus }: { books: (url: string) => number; onStatus: (s: Status) => void }) {
  const account = useWebdavAccount()
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  if (account === undefined) return null
  const n = account ? books(account.url) : 0

  async function forget() {
    setConfirming(false)
    await clearWebdavAccount()
    onStatus({ text: 'The server is forgotten on this device, its password with it. Your files on it are where they were.' })
  }

  return (
    <div role="group" aria-label="WebDAV server" className="space-y-2 rounded-md border border-[hsl(var(--border))] p-3">
      <p className="flex items-center gap-2 text-sm font-medium text-[hsl(var(--foreground))]">
        <Server className="h-4 w-4 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
        {account ? `WebDAV: ${account.username} at ${webdavPlace(account.url)}` : 'Your own server (WebDAV)'}
      </p>
      {!open && (
        <p className="text-xs text-[hsl(var(--muted-foreground))]">
          {account
            ? `${booksLine(n)} on this device kept here.`
            : 'For a WebDAV server you run, or one that lets Kathala’s address in (CORS) — most hosted services do not, so test it first. Any book here can then be kept in a folder there.'}
        </p>
      )}
      {open ? (
        <WebdavForm
          initialUrl={account?.url ?? ''}
          initialUsername={account?.username ?? ''}
          currentUrl={account?.url}
          onConnected={(a) => { setOpen(false); onStatus({ text: `Connected to ${webdavPlace(a.url)}.` }) }}
          onCancel={() => setOpen(false)}
        />
      ) : confirming ? (
        <div className="space-y-2">
          <p className="text-xs text-[hsl(var(--foreground))]">
            {`Forgetting the server pauses the backup of the ${booksLine(n)} kept on it from this device. Your files on it stay where they are.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => { void forget() }}>Forget server</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {account ? (
            <>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setOpen(true)}>
                <Server className="h-3.5 w-3.5" aria-hidden="true" />
                Change server…
              </Button>
              <Button size="sm" variant="ghost" className="text-[hsl(var(--muted-foreground))]" onClick={() => (n > 0 ? setConfirming(true) : void forget())}>
                {n > 0 ? 'Forget server…' : 'Forget server'}
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setOpen(true)}>
              <Server className="h-3.5 w-3.5" aria-hidden="true" />
              Set up a server…
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** Accounts on this device, in App settings; nothing where no cloud can be offered, as in the desktop app. */
export function AccountsSection() {
  const dropbox = dropboxAvailable()
  const onedrive = onedriveAvailable()
  const webdav = webdavAvailable()
  const [dropboxAccount, setDropboxAccount] = useState<DropboxAccount | null>(null)
  const [oneDriveAccount, setOneDriveAccount] = useState<OneDriveAccount | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const { bindings, worlds } = useKept()

  useEffect(() => {
    if (!dropbox) return
    let gone = false
    const read = () => {
      void loadDropboxAccount().then((a) => { if (!gone) setDropboxAccount(a) }, () => {})
      // A sign-in begun here comes back here, and one that did not connect is said here.
      const notice = takeDropboxNotice()
      if (notice) setStatus({ text: `Dropbox did not connect: ${notice}`, error: true })
    }
    read()
    window.addEventListener(DROPBOX_ACCOUNT_EVENT, read)
    return () => { gone = true; window.removeEventListener(DROPBOX_ACCOUNT_EVENT, read) }
  }, [dropbox])

  useEffect(() => {
    if (!onedrive) return
    let gone = false
    const read = () => {
      void loadOneDriveAccount().then((a) => { if (!gone) setOneDriveAccount(a) }, () => {})
      const notice = takeOneDriveNotice()
      if (notice) setStatus({ text: `OneDrive did not connect: ${notice}`, error: true })
    }
    read()
    window.addEventListener(ONEDRIVE_ACCOUNT_EVENT, read)
    return () => { gone = true; window.removeEventListener(ONEDRIVE_ACCOUNT_EVENT, read) }
  }, [onedrive])

  if (!dropbox && !onedrive && !webdav) return null

  const connect = (start: () => Promise<void>) => () => { start().catch((e: unknown) => setStatus({ text: (e as Error).message, error: true })) }
  const signOut = (cloud: string, clear: () => Promise<void>) => () => {
    void clear().then(() => {
      setStatus({ text: `Signed out of ${cloud} on this device. Your files in ${cloud} are where they were.` })
      announceFolderSync()
    })
  }

  return (
    <SettingsSection id="settings-accounts" label="Accounts on this device"
      blurb={<>Connected once, for every book on this device. A book’s <em>Backup &amp; sharing</em> chooses which of them keeps it.</>}
    >
      {status && (
        <p role="status" className={`text-xs ${status.error ? 'text-[hsl(var(--error-ink))]' : 'text-[hsl(var(--muted-foreground))]'}`}>
          {status.text}
        </p>
      )}
      {dropbox && (
        <AccountRow
          cloud="Dropbox" account={dropboxAccount}
          books={booksKeptIn(bindings, worlds, isDropbox)}
          onConnect={connect(startDropboxSignIn)} onSignOut={signOut('Dropbox', clearDropboxAccount)}
        />
      )}
      {onedrive && (
        <AccountRow
          cloud="OneDrive" account={oneDriveAccount}
          // A book kept in another account's OneDrive is not this account's to pause.
          books={booksKeptIn(bindings, worlds, (b) => isOneDrive(b) && (!b.account || b.account === oneDriveAccount?.user))}
          note="Microsoft keeps a browser connected for about a day. After that, backup pauses until you connect OneDrive again."
          onConnect={connect(startOneDriveSignIn)} onSignOut={signOut('OneDrive', clearOneDriveAccount)}
        />
      )}
      {webdav && (
        <WebdavRow
          books={(url) => booksKeptIn(bindings, worlds, (b) => isWebdav(b) && !!b.url && sameFolder(b.url, url))}
          onStatus={setStatus}
        />
      )}
    </SettingsSection>
  )
}
