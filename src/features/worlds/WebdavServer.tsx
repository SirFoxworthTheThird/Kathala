import { useEffect, useRef, useState } from 'react'
import { Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  WEBDAV_ACCOUNT_EVENT, clearWebdavAccount, folderUrl, loadWebdavAccount, sameFolder, saveWebdavAccount, testWebdav,
  type WebdavAccount,
} from '@/lib/webdav'
import { webdavPlace } from '@/lib/syncPlaces'

/**
 * A WebDAV server of the reader's own (#809): its folder's address, a username
 * and an app password, tested before they are kept.
 *
 * An opt-in, and it says so: a browser page can reach only a server that lets
 * its address in (CORS), and most hosted services do not. Test connection
 * says which of the things Kathala needs a server does not do — let the page
 * in, take the password, take a write, keep to a file's version.
 */

/** The WebDAV server kept on this device, told of every change: undefined until read. */
export function useWebdavAccount(): WebdavAccount | null | undefined {
  const [account, setAccount] = useState<WebdavAccount | null | undefined>(undefined)
  useEffect(() => {
    let gone = false
    const read = () => { void loadWebdavAccount().then((a) => { if (!gone) setAccount(a) }, () => { if (!gone) setAccount(null) }) }
    read()
    window.addEventListener(WEBDAV_ACCOUNT_EVENT, read)
    return () => { gone = true; window.removeEventListener(WEBDAV_ACCOUNT_EVENT, read) }
  }, [])
  return account
}

/** The server's details, tested, and kept on Connect. Used in the Cloud Sync panel and in Open from a server. */
export function WebdavForm({ initialUrl = '', initialUsername = '', currentUrl, onConnected, onCancel }: {
  initialUrl?: string
  initialUsername?: string
  /** The server set up here now, if any: connecting to another one pauses the worlds kept on it. */
  currentUrl?: string
  onConnected: (account: WebdavAccount) => void
  onCancel: () => void
}) {
  const [url, setUrl] = useState(initialUrl)
  const [username, setUsername] = useState(initialUsername)
  const [password, setPassword] = useState('')
  const [working, setWorking] = useState<'test' | 'connect' | null>(null)
  const [result, setResult] = useState<{ text: string; ok: boolean } | null>(null)
  const firstField = useRef<HTMLInputElement>(null)
  const passwordField = useRef<HTMLInputElement>(null)
  // Asked for the password again, the rest filled in: the cursor goes where the typing is (#816 review).
  useEffect(() => { (initialUrl && initialUsername ? passwordField : firstField).current?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, as the form opens
  /** The address typed is another server than the one set up here. */
  let switching = false
  try { switching = !!currentUrl && !!url.trim() && !sameFolder(folderUrl(url), currentUrl) } catch { switching = false }

  /** What was typed, checked, as an account; or null, with the reason shown. */
  function asked(): WebdavAccount | null {
    try {
      const address = folderUrl(url)
      if (!username.trim() || !password) { setResult({ text: 'Give the username and the app password.', ok: false }); return null }
      return { id: 'webdav', url: address, username: username.trim(), password }
    } catch (e) {
      setResult({ text: (e as Error).message, ok: false })
      return null
    }
  }

  async function check(then: 'test' | 'connect') {
    const a = asked()
    if (!a) return
    setWorking(then)
    setResult(null)
    try {
      await testWebdav(a)
      if (then === 'connect') {
        await saveWebdavAccount(a)
        onConnected(a)
      } else {
        setResult({ text: 'The server lets Kathala in, takes a write, and keeps to a file’s version. It can keep a world.', ok: true })
      }
    } catch (e) {
      setResult({ text: (e as Error).message, ok: false })
    } finally {
      setWorking(null)
    }
  }

  return (
    <form className="space-y-2" aria-label="WebDAV server details" onSubmit={(e) => { e.preventDefault(); void check('connect') }}>
      <Field label="Folder address" labelClassName="text-xs">
        <Input ref={firstField} type="url" inputMode="url" autoComplete="url" spellCheck={false} className="h-8 text-xs"
          placeholder="https://cloud.example.org/remote.php/dav/files/you/Kathala/" value={url} onChange={(e) => setUrl(e.target.value)} />
      </Field>
      <Field label="Username" labelClassName="text-xs">
        <Input autoComplete="username" spellCheck={false} autoCapitalize="none" className="h-8 text-xs" value={username} onChange={(e) => setUsername(e.target.value)} />
      </Field>
      <Field label="App password" labelClassName="text-xs">
        <Input ref={passwordField} type="password" autoComplete="current-password" className="h-8 text-xs" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <p className="text-[11px] leading-snug text-[hsl(var(--muted-foreground))]">
        Kathala keeps this password on this device, so it can save on its own. Use an app password made for Kathala on your server,
        one you can revoke there without changing your own.
      </p>
      {switching && (
        <p className="text-[11px] leading-snug text-[hsl(var(--muted-foreground))]">
          {`Kathala keeps one server set up at a time. Worlds kept on ${webdavPlace(currentUrl!)} pause until you connect to it again.`}
        </p>
      )}
      {/* Mounted before it has anything to say, so a screen reader hears what it says when it says it (#816 review). */}
      <p role="status" className={`text-xs empty:hidden ${result?.ok === false ? 'text-[hsl(var(--error-ink))]' : 'text-[hsl(var(--muted-foreground))]'}`}>{result?.text ?? ''}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={working !== null} onClick={() => { void check('test') }}>
          {working === 'test' ? 'Testing…' : 'Test connection'}
        </Button>
        <Button type="submit" size="sm" disabled={working !== null}>
          {working === 'connect' ? 'Connecting…' : 'Connect'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

interface Props {
  /** The world is kept somewhere already: the server is offered for keeping only where it is not. */
  bound: boolean
  /** The world is kept on a WebDAV server, at this folder. */
  boundUrl?: string
  /** The world is kept in a folder or in Dropbox: the server is shown only where one is set up, to be forgotten. */
  boundElsewhere?: boolean
  busy: boolean
  /** Keep the world in the server's folder. */
  onKeep: (url: string) => void
  /** Something to tell the reader, in the panel's own status line. */
  onStatus: (status: { text: string; error?: boolean } | null) => void
  /** Bumped from elsewhere in the panel to open the form: Backup paused's button. */
  openSignal?: number
}

/** The server in the Cloud Sync panel: set up, kept to, or forgotten. */
export function WebdavServer({ bound, boundUrl, boundElsewhere = false, busy, onKeep, onStatus, openSignal }: Props) {
  const account = useWebdavAccount()
  const [open, setOpen] = useState(false)

  // Asked to enter the password again: the form, for this world's server.
  useEffect(() => { if (openSignal) setOpen(true) }, [openSignal])

  async function forget() {
    await clearWebdavAccount()
    onStatus({ text: 'The server is forgotten on this device, its password with it. Your files on it are where they were.' })
  }

  if (account === undefined || (boundElsewhere && !account)) return null
  // This world's server is not the one set up here: the world reads as paused until it is.
  const otherServer = !!account && !!boundUrl && !sameFolder(account.url, boundUrl)

  return (
    <div role="group" aria-label="WebDAV server" className="space-y-2 rounded-md border border-[hsl(var(--border))] p-3">
      <p className="flex items-center gap-2 text-xs font-medium text-[hsl(var(--foreground))]">
        <Server className="h-4 w-4 text-[hsl(var(--muted-foreground))]" />
        {account ? `WebDAV: ${account.username} at ${webdavPlace(account.url)}` : 'Your own server (WebDAV)'}
      </p>
      {!open && !account && (
        <p className="text-xs text-[hsl(var(--muted-foreground))]">
          For a WebDAV server you run, or one that lets Kathala’s address in (CORS) — most hosted services do not, so test it first.
          Kathala keeps the world in a folder there, from any device.
        </p>
      )}
      {!open && account && !bound && (
        <p className="text-xs text-[hsl(var(--muted-foreground))]">Keep this world in that folder. Any device connected to the same server keeps it up to date.</p>
      )}
      {/* Connected to from Backup paused's button, which says the same. */}
      {!open && otherServer && (
        <p className="text-xs text-[hsl(var(--muted-foreground))]">{`This world is kept on another server, ${webdavPlace(boundUrl!)}.`}</p>
      )}

      {open ? (
        <WebdavForm
          initialUrl={boundUrl ?? account?.url ?? ''}
          initialUsername={boundUrl && !sameFolder(account?.url, boundUrl) ? '' : account?.username ?? ''}
          currentUrl={account?.url}
          onConnected={(a) => { setOpen(false); onStatus({ text: `Connected to ${webdavPlace(a.url)}.` }) }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {!account && (
            <Button size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={() => setOpen(true)}>
              <Server className="h-3.5 w-3.5" />
              Set up a server…
            </Button>
          )}
          {account && !bound && (
            <Button size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={() => onKeep(account.url)}>
              <Server className="h-3.5 w-3.5" />
              Keep on this server
            </Button>
          )}
          {account && (
            <Button size="sm" variant="ghost" className="text-[hsl(var(--muted-foreground))]" disabled={busy} onClick={() => { void forget() }}>
              Forget server
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
