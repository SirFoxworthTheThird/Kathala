import { clockSaid, momentSaid } from '@/lib/when'
import { useState, useEffect, useRef } from 'react'
import { FolderOpen, RefreshCw, Upload, Download, Unlink, KeyRound, Cloud, Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { clearFolderBinding, isFolderSyncSupported } from '@/lib/folderSync'
import { askAccess, isDropbox, isOneDrive, isWebdav, placeName, webdavPlace } from '@/lib/syncPlaces'
import { ONEDRIVE_ACCOUNT_EVENT, loadOneDriveAccount, onedriveAvailable, startOneDriveSignIn, takeOneDriveNotice, type OneDriveAccount } from '@/lib/onedrive'
import { checkOneDrive } from '@/lib/transports/onedrive'
import { CloudAccountGroup } from './CloudAccountGroup'
import { webdavAvailable } from '@/lib/webdav'
import { WebdavServer, useWebdavAccount } from './WebdavServer'
import { Link } from 'react-router-dom'
import { settingsPath } from '@/lib/settingsGroups'
import { DROPBOX_ACCOUNT_EVENT, dropboxAvailable, loadDropboxAccount, startDropboxSignIn, takeDropboxNotice, type DropboxAccount } from '@/lib/dropbox'
import { exportWorld } from '@/lib/exportImport'
import { useBookDrafts } from '@/db/hooks/useBookDrafts'
import { useWorld } from '@/db/hooks/useWorlds'
import { useResearchItems } from '@/db/hooks/useResearch'
import { EXPORT_FILES_SOFT_LIMIT, filesTotal, formatBytes } from '@/lib/research'
import { plural } from '@/lib/plural'
import { previewSyncFile } from './cloudSyncHelpers'
import {
  pushWorldToFolder, markPulled, mergeKept, seriesFileName, syncBase,
  bindFolder, bindBeside, writeSideCopy, worldCounts, readSyncCopy, type SyncCopy, type SyncWhere,
} from './folderSyncRunner'
import { FOLDER_SYNC_LABELS, NO_DROPBOX_LABEL, NO_ONEDRIVE_LABEL, NO_ONEDRIVE_SIGNED_OUT_LABEL, oneDriveOtherLabel, NO_PERMISSION_LABEL, NO_WEBDAV_LABEL, NO_WEBDAV_OTHER_LABEL, NO_WEBDAV_WRITE_LABEL, beforeLoadCopyName, needsAttention, type FolderSyncState } from '@/lib/folderSyncState'
import type { BackupState } from '@/lib/backupStanding'
import type { ConflictPreference, MergePreview } from './cloudSyncHelpers'
import { LoadPreviewDialog } from './LoadPreviewDialog'
import { SettingsSection } from './SettingsSection'
import { announceFolderSync, noteSaveOutcome, useFolderStanding } from './useFolderStanding'

type SyncState = 'idle' | 'saving' | 'loading'

/** A standing that is the folder's own, of the five, rather than the chip's words for no folder or lost access. */
const bound = (s: BackupState): s is FolderSyncState => s !== 'unbacked' && s !== 'unsupported' && s !== 'no-permission'

/** Told after an act: what happened, and whether it went wrong. */
interface Status { text: string; error?: boolean }

/** A file of this world's name in the chosen folder that holds another world (D-1): offered, not written over. */
interface BesideOffer {
  where: SyncWhere
  fileName: string
  otherName: string | null
  beside: string
}

export function CloudSyncPanel({ worldId, worldName }: { worldId: string; worldName: string }) {
  const [exportingFallback, setExportingFallback] = useState(false)
  const drafts = useBookDrafts(worldId)
  const [includeDrafts, setIncludeDrafts] = useState(false)
  /*
    Research files (#700, D-3): in the copy unless the writer says not, and
    not by default once they are so many that the copy might not open again.
  */
  const researchBytes = filesTotal(useResearchItems(worldId))
  const filesTooMany = researchBytes > EXPORT_FILES_SOFT_LIMIT
  const [researchChoice, setResearchChoice] = useState<boolean | null>(null)
  const withResearchFiles = researchChoice ?? !filesTooMany
  const [syncState, setSyncState] = useState<SyncState>('idle')
  const [status, setStatus] = useState<Status | null>(null)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [loadPreview, setLoadPreview] = useState<{
    preview: MergePreview
    apply: (mode: 'replace' | 'merge', prefer?: ConflictPreference) => Promise<string>
    /** The folder's file as the load read it, to tell after a merge whether this device kept work it lacks. */
    read: () => string
    /** The file as read, with the version it was read at: what the load records as agreed (#808 review). */
    copy: SyncCopy
  } | null>(null)
  const [confirmReplace, setConfirmReplace] = useState<{ copyName: string; chapters: number; scenes: number } | null>(null)
  const [beside, setBeside] = useState<BesideOffer | null>(null)
  /*
    A book of a series is kept in its folder as its series is (#698): one file,
    the series and every book in it. So the folder here is the series'.
  */
  const world = useWorld(worldId)
  const series = useWorld(world?.seriesId ?? null)
  const key = world?.seriesId ?? worldId
  const known = world !== undefined
  // Read once the book is known, so a book of a series reads its series' folder;
  // and read as the chip reads it, on the same poll and told of every act (UX-6-7).
  const { binding, standing, paused } = useFolderStanding(known ? worldId : undefined)
  const busy = syncState !== 'idle'

  /*
    Where focus goes after an act that takes away the control it was on:
    choosing a folder replaces its button, and disconnecting takes away the
    whole bound panel. It was left on <body> (UX-6-19).
  */
  const standingRef = useRef<HTMLDivElement>(null)
  const besideRef = useRef<HTMLDivElement>(null)
  const chooseRef = useRef<HTMLButtonElement>(null)
  const [focusNext, setFocusNext] = useState<'standing' | 'beside' | 'choose' | null>(null)
  useEffect(() => {
    if (!focusNext) return
    const target = focusNext === 'standing' ? standingRef.current : focusNext === 'beside' ? besideRef.current : chooseRef.current
    if (!target) return
    target.focus()
    setFocusNext(null)
  }, [focusNext, binding, standing, beside])

  const supported = isFolderSyncSupported()
  // Dropbox (#810), where this copy of Kathala is set up for it: the connected account, told of every change.
  const dropbox = dropboxAvailable()
  const [account, setAccount] = useState<DropboxAccount | null>(null)
  // A WebDAV server of the reader's own (#809): offered in every browser, as an opt-in.
  const webdav = webdavAvailable()
  const webdavAccount = useWebdavAccount()
  /** Bumped to open the server's form, from Backup paused's button. */
  const [askWebdav, setAskWebdav] = useState(0)
  useEffect(() => {
    if (!dropbox) return
    let gone = false
    const read = () => {
      void loadDropboxAccount().then((a) => { if (!gone) setAccount(a) }, () => {})
      // A sign-in that came back without connecting is said here, where the reader set out from (#815 review).
      const notice = takeDropboxNotice()
      if (notice) setStatus({ text: `Dropbox did not connect: ${notice}`, error: true })
    }
    read()
    window.addEventListener(DROPBOX_ACCOUNT_EVENT, read)
    return () => { gone = true; window.removeEventListener(DROPBOX_ACCOUNT_EVENT, read) }
  }, [dropbox])

  // OneDrive, the same way, where this copy of Kathala is set up for it.
  const onedrive = onedriveAvailable()
  const [oneDriveAccount, setOneDriveAccount] = useState<OneDriveAccount | null>(null)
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

  /** The places offered here that no account is connected to yet. */
  const unconnected = [
    ...(dropbox && !account ? ['your Dropbox'] : []),
    ...(onedrive && !oneDriveAccount ? ['your OneDrive'] : []),
    ...(webdav && webdavAccount === null ? ['your own server (WebDAV)'] : []),
  ]

  async function handleChooseFolder() {
    let handle: FileSystemDirectoryHandle
    try {
      handle = await window.showDirectoryPicker({ mode: 'readwrite' })
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') setStatus({ text: (e as Error).message, error: true })
      return
    }
    await bindTo(handle)
  }

  /** Keep the world in the connected Dropbox's Kathala folder, read first as a chosen folder is (#810). */
  async function handleKeepInDropbox() {
    await bindTo({ place: 'dropbox' })
  }

  /**
   * Keep the world in the connected OneDrive's Kathala folder, once OneDrive
   * has shown it refuses a write over a newer copy: that guard is allowed but
   * not in Microsoft's published contract, so it is tried, not assumed.
   */
  async function handleKeepInOneDrive() {
    setSyncState('loading')
    try {
      await checkOneDrive()
    } catch (e) {
      setStatus({ text: (e as Error).message, error: true })
      setSyncState('idle')
      return
    }
    // Kept in this account's OneDrive: another signed in here later reads as paused, not as this world's (#817 review).
    await bindTo({ place: 'onedrive', account: oneDriveAccount?.user, accountName: oneDriveAccount?.name })
  }

  /** Keep the world in the WebDAV server's folder, read first as a chosen folder is (#809). */
  async function handleKeepOnWebdav(url: string) {
    await bindTo({ place: 'webdav', url })
  }

  async function bindTo(where: SyncWhere) {
    const fileName = series ? seriesFileName(series.name) : `${worldName.replace(/[^a-z0-9]/gi, '_')}.pwk`
    setSyncState('loading')
    try {
      // Read first (D-1): a folder that already holds a copy is never written over unasked.
      const found = await bindFolder(key, where, fileName)
      if (found.found === 'other') {
        setBeside({ where, fileName, otherName: found.otherName, beside: found.beside })
        setStatus(null)
        setFocusNext('beside')
        return
      }
      setBeside(null)
      setStatus(
        found.found === 'same' ? { text: 'The folder already held this world, the same as here.' }
        : found.found === 'differs' ? { text: 'The folder already held a copy of this world, different from this one. Nothing is written over it until you load it or save over it.' }
        : null,
      )
      announceFolderSync()
      setFocusNext('standing')
    } catch (e) {
      setStatus({ text: (e as Error).message, error: true })
    } finally {
      setSyncState('idle')
    }
  }

  async function handleBeside() {
    if (!beside) return
    await bindBeside(key, beside.where, beside.beside)
    setBeside(null)
    setStatus(null)
    announceFolderSync()
    setFocusNext('standing')
  }

  /*
    A refusal says so and leaves Save and Load as they were. It used to set the
    panel to an error state that disabled both until the page was reloaded
    (UX-6-7), so one "Block" on the browser's prompt ended syncing for the
    session.
  */
  const refused: Status = { text: 'Kathala was not given access to the folder, so nothing was done. Try again, and allow it when the browser asks.', error: true }
  const signedOut: Status = { text: 'Kathala is not connected to Dropbox, so nothing was done. Connect Dropbox again to carry on.', error: true }
  const noServer: Status = paused === 'other-server'
    ? { text: 'This world is kept on another server than the one set up here, so nothing was done. Connect to its server to carry on.', error: true }
    : { text: 'Kathala cannot sign in to this world’s server, so nothing was done. Enter the password again to carry on.', error: true }
  const oneDriveEnded: Status = paused === 'other-account'
    ? { text: `This world is kept in ${binding?.accountName ? `${binding.accountName}’s` : 'another account’s'} OneDrive, not the one connected here, so nothing was done. Connect that account to carry on.`, error: true }
    : { text: 'Kathala is not connected to OneDrive, so nothing was done. Connect OneDrive again to carry on.', error: true }
  const notAllowed = (b: NonNullable<typeof binding>) => isDropbox(b) ? signedOut : isOneDrive(b) ? oneDriveEnded : isWebdav(b) ? noServer : refused

  async function handleConnectDropbox() {
    try {
      await startDropboxSignIn()
    } catch (e) {
      setStatus({ text: (e as Error).message, error: true })
    }
  }

  async function handleConnectOneDrive() {
    try {
      await startOneDriveSignIn()
    } catch (e) {
      setStatus({ text: (e as Error).message, error: true })
    }
  }

  async function handleGrant() {
    if (!binding) return
    // Dropbox is given back by connecting again, which leaves the page for Dropbox and returns here.
    if (isDropbox(binding)) { await handleConnectDropbox(); return }
    if (isOneDrive(binding)) { await handleConnectOneDrive(); return }
    // A server is given back by its password, in the server's own form.
    if (isWebdav(binding)) { setAskWebdav((n) => n + 1); return }
    if (await askAccess(binding)) {
      setStatus({ text: 'Access granted: Kathala saves to the folder again.' })
    } else {
      setStatus(refused)
    }
    announceFolderSync()
  }

  async function handleSave() {
    if (!binding) return
    setSyncState('saving')
    setStatus(null)
    try {
      if (!(await askAccess(binding))) { setStatus(notAllowed(binding)); return }
      await pushWorldToFolder(binding.worldId, binding)
      noteSaveOutcome(worldId)
      setStatus({ text: `Saved — ${clockSaid(Date.now())}` })
    } catch (e) {
      noteSaveOutcome(worldId, e)
      setStatus({ text: (e as Error).message, error: true })
    } finally {
      setSyncState('idle')
      announceFolderSync()
    }
  }

  async function handleLoad() {
    if (!binding) return
    setSyncState('loading')
    setStatus(null)
    try {
      if (!(await askAccess(binding))) { setStatus(notAllowed(binding)); return }
      // With its pictures put back from the folder's \`blobs/\` (#807).
      const copy = await readSyncCopy(binding)
      if (copy === null) { setStatus({ text: `There is no “${binding.fileName}” in the folder to load.`, error: true }); return }
      // Preview diff before committing — shows LoadPreviewDialog. The base says
      // which of the differences this device made and which the folder's copy did.
      const result = await previewSyncFile(binding.worldId, copy.text, await syncBase(binding))
      // The copy is kept with it, so the load records the version it read (#808 review).
      setLoadPreview({ ...result, copy })
    } catch (e) {
      setStatus({ text: (e as Error).message, error: true })
    } finally {
      setSyncState('idle')
    }
  }

  async function handleApplyLoad(
    mode: 'replace' | 'merge',
    prefer: ConflictPreference = 'newer',
    keptAs?: string,
  ) {
    if (!binding || !loadPreview) return
    setSyncState('loading')
    try {
      await loadPreview.apply(mode, prefer)
      // The folder's copy is now what we hold, so the next auto-save must not
      // read it as the folder being ahead of us — unless a merge kept work of
      // ours the folder lacks, which then has to reach it.
      const kept = mode === 'merge' && await mergeKept(binding.worldId, loadPreview.read())
      await markPulled(binding.worldId, binding, { kept, pulled: loadPreview.copy })
      setStatus({ text: mode === 'merge'
        ? `Loaded and merged — ${clockSaid(Date.now())}.${kept ? ' What this device had that the folder did not is saved to it next.' : ''}`
        : `Loaded, replacing this device’s copy — ${clockSaid(Date.now())}.${keptAs ? ` This device’s copy was kept in the folder as “${keptAs}”.` : ''}` })
    } catch (e) {
      setStatus({ text: (e as Error).message, error: true })
    } finally {
      setSyncState('idle')
      setLoadPreview(null)
      announceFolderSync()
    }
  }

  /**
   * **Replace this device’s copy** asks first, saying what it replaces (UX-6-4). Undo cannot
   * take a replace back, so this device's copy is written to the folder first,
   * beside the folder's, as the way back.
   */
  async function askReplace() {
    if (!binding) return
    const counts = await worldCounts(key)
    setConfirmReplace({ copyName: beforeLoadCopyName(binding.fileName, new Date()), ...counts })
  }

  async function handleReplace() {
    if (!binding || !confirmReplace) return
    const { copyName } = confirmReplace
    setConfirmReplace(null)
    setSyncState('loading')
    try {
      await writeSideCopy(binding.worldId, binding, copyName)
    } catch (e) {
      // No copy kept, so nothing is replaced.
      setStatus({ text: `This device’s copy could not be written to the folder, so nothing was replaced: ${(e as Error).message}`, error: true })
      setSyncState('idle')
      setLoadPreview(null)
      return
    }
    await handleApplyLoad('replace', 'newer', copyName)
  }

  async function handleDisconnect() {
    await clearFolderBinding(key)
    setStatus(null)
    setSyncState('idle')
    announceFolderSync()
    setFocusNext('choose')
  }

  /*
    The standing in words: one of the folder's five, or lost access, named as
    the chip names it (UX-6-7). 'unbacked' and 'unsupported' are the chip's
    words for no folder, where this panel shows the chooser instead.
  */
  const shown = !binding || !standing ? null
    : standing === 'no-permission'
      ? (isDropbox(binding) ? NO_DROPBOX_LABEL
        : isOneDrive(binding) ? (paused === 'other-account' ? oneDriveOtherLabel(binding.accountName) : paused === 'signed-out' ? NO_ONEDRIVE_SIGNED_OUT_LABEL : NO_ONEDRIVE_LABEL)
        : isWebdav(binding) ? (paused === 'other-server' ? NO_WEBDAV_OTHER_LABEL : paused === 'forbidden' ? NO_WEBDAV_WRITE_LABEL : NO_WEBDAV_LABEL)
        : NO_PERMISSION_LABEL)
    : bound(standing) ? FOLDER_SYNC_LABELS[standing]
    : null
  const warn = !!standing && (standing === 'no-permission' || (bound(standing) && needsAttention(standing)))

  /** The places offered here beyond a folder, in words: "in your Dropbox, in your OneDrive or on a WebDAV server of your own". */
  const offered = [dropbox && 'in your Dropbox', onedrive && 'in your OneDrive', webdav && 'on a WebDAV server of your own'].filter((x): x is string => !!x)
  const clouds = offered.length > 1 ? `${offered.slice(0, -1).join(', ')} or ${offered[offered.length - 1]}` : offered[0] ?? ''

  const lastSynced = binding?.lastSyncedAt
    ? momentSaid(binding.lastSyncedAt)
    : null

  return (
    <SettingsSection id="settings-cloud-sync" label="Cloud Sync"
      /*
        It said Kathala only reads or writes when told to (UX-6-19, G-8). Auto-save
        writes half a minute after an edit, as the guide says; and where there is
        no folder picker, the blurb promised a folder the panel then said it
        could not keep.
      */
      blurb={supported
        ? <>Keep this world in a folder on your computer — your Google Drive, OneDrive, Dropbox, or any synced folder{clouds ? ` — or straight ${clouds}, from any device` : ''}.
            Once one is chosen, Kathala saves to it on its own half a minute after you stop, and never writes over a copy
            another device left there.</>
        : clouds
          ? <>Keep this world {clouds}, up to date on every device you connect, or keep a copy yourself.</>
          : <>Keep a copy of this world outside this browser.</>}
    >
      {/*
        Not a browser check — `isFolderSyncSupported` asks whether
        `showDirectoryPicker` exists. Naming Chrome and Edge, as this used to,
        was wrong in both directions: Opera, Vivaldi and the desktop app have
        the API, while Brave blocks it with no flag to re-enable it and no
        Chromium on Android exposes it at all. So a reader on Brave was told
        Kathala required a browser they were arguably already using, and given
        nothing to do about it.

        The one-off export at the foot of this panel is that something:
        `exportWorld` falls back to a plain download link when the picker is
        missing, so it works everywhere.
      */}
      {!supported && (
        <p className="text-xs text-[hsl(var(--muted-foreground))]">
          This browser does not offer the folder picker, so Kathala cannot keep a copy
          in a folder for you. Brave blocks it, and no mobile browser has it;
          Chrome, Edge, Opera, Vivaldi and the desktop app all do. You can still keep
          a copy yourself, below{clouds ? `, or keep it ${clouds}` : ''}.
        </p>
      )}

      {(supported || dropbox || onedrive) && series && (
        <p className="text-xs text-[hsl(var(--muted-foreground))]">
          {`This book is kept with its series. The folder holds “${series.name}” as one file: the shared cast and world, and every book in it.`}
        </p>
      )}

      {supported && !binding && (
        <Button ref={chooseRef} variant="outline" size="sm" className="w-full gap-2 justify-start" onClick={handleChooseFolder} disabled={busy}>
          <FolderOpen className="h-4 w-4" />
          Choose sync folder…
        </Button>
      )}

      {/*
        Dropbox (#810): the Kathala folder in the reader's Dropbox, reached from
        the browser itself — the way to keep a world on a phone, where no
        browser has the folder picker. Offered only where this copy of Kathala
        has a Dropbox app key, and not in the desktop app.
      */}
      {/*
        Said here as well as in the kept world's box: the acts of a world kept
        nowhere yet — Keep in Dropbox, Connect Dropbox, Sign out of Dropbox —
        failed or finished with nothing on screen, since this line was drawn only
        in that box (#815 review).
      */}
      {!binding && status && (
        <p role="status" className={`text-xs ${status.error ? 'text-[hsl(var(--error-ink))]' : 'text-[hsl(var(--muted-foreground))]'}`}>
          {status.text}
        </p>
      )}

      {/*
        Connecting is App settings' (settings-plan.md, D-7): an account is
        connected once, for every book on this device. A book kept nowhere yet
        says where, naming the places not connected.
      */}
      {!binding && unconnected.length > 0 && (
        <p className="text-xs text-[hsl(var(--muted-foreground))]">
          {`To keep this book in ${orList(unconnected)}, connect it in `}
          <Link to={settingsPath(worldId, 'settings-accounts')} state={{ section: 'settings-accounts' }} className="underline underline-offset-2 hover:text-[hsl(var(--foreground))]">App settings</Link>
          {', under Accounts on this device.'}
        </p>
      )}

      {dropbox && (
        <CloudAccountGroup
          cloud="Dropbox" account={account} bound={!!binding} busy={busy}
          keptBlurb="Keep this world in your Dropbox, in Apps/Kathala. Any device connected to the same Dropbox keeps it up to date, a phone too."
          onKeep={() => { void handleKeepInDropbox() }}
        />
      )}

      {/*
        OneDrive: the Kathala folder in a personal OneDrive, the same way. Its
        connection ends about a day after it is made — Microsoft's limit for a
        browser app — so it says so before anyone relies on it, and Backup
        paused says it again when it happens.
      */}
      {onedrive && (
        <CloudAccountGroup
          cloud="OneDrive" account={oneDriveAccount} bound={!!binding} busy={busy}
          keptBlurb="Keep this world in your OneDrive, in Apps/Kathala. Any device connected to the same OneDrive keeps it up to date, a phone too. Microsoft keeps a browser connected for about a day; after that, backup pauses until you connect OneDrive again."
          onKeep={() => { void handleKeepInOneDrive() }}
        />
      )}

      {/*
        A WebDAV server of the reader's own (#809), an opt-in in every browser.
        Shown for a world kept nowhere yet or kept on a server; for a world kept
        elsewhere, only where a server is set up, so its password can be
        forgotten from here.
      */}
      {webdav && (
        <WebdavServer
          bound={!!binding}
          boundUrl={binding && isWebdav(binding) ? binding.url : undefined}
          busy={busy}
          onKeep={(url) => { void handleKeepOnWebdav(url) }}
          onStatus={setStatus}
          openSignal={askWebdav}
        />
      )}

      {/*
        The folder holds a file of this world's name that is another world, or
        one Kathala cannot read (D-1). It is not written over; this world can go
        beside it, under another name.
      */}
      {/* Not only where there is a folder picker: Keep in Dropbox, on a phone, finds the same (#815 review). */}
      {beside && (
        <div
          ref={besideRef}
          tabIndex={-1}
          role="group"
          aria-label="The folder holds another file of this name"
          className="space-y-2 rounded-md border border-[hsl(var(--border))] p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]"
        >
          <p className="text-xs text-[hsl(var(--foreground))]">
            {`“${!('place' in beside.where) ? beside.where.name : beside.where.place === 'dropbox' ? 'Dropbox' : beside.where.place === 'onedrive' ? 'OneDrive' : webdavPlace(beside.where.url)}” already holds “${beside.fileName}”, and it is ${beside.otherName ? `another world, “${beside.otherName}”` : 'not a copy Kathala can read'}. Nothing has been written to it.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={handleBeside}>
              {`Save beside it as “${beside.beside}”`}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setBeside(null); setFocusNext(binding ? 'standing' : 'choose') }}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {binding && (supported || isDropbox(binding) || isOneDrive(binding) || isWebdav(binding)) && (
        <div className="rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--muted)/0.3)] p-3 space-y-3">
          {/* Folder + file name */}
          <div className="flex items-center gap-2 min-w-0">
            {isDropbox(binding) || isOneDrive(binding)
              ? <Cloud className="h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]" />
              : isWebdav(binding)
              ? <Server className="h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]" />
              : <FolderOpen className="h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]" />}
            <span className="text-sm font-medium truncate">{placeName(binding)}</span>
            <span className="text-xs text-[hsl(var(--muted-foreground))] shrink-0">/ {binding.fileName}</span>
          </div>

          {lastSynced && (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">Last synced: {lastSynced}</p>
          )}

          {status && (
            <p role="status" className={`text-xs ${status.error ? 'text-[hsl(var(--error-ink))]' : 'text-[hsl(var(--muted-foreground))]'}`}>
              {status.text}
            </p>
          )}

          {/* Sync state — the folder is shared with the author's other machines,
              so anything it holds that this device hasn't seen has to be shown
              rather than quietly overwritten. */}
          {shown && (
            <div
              ref={standingRef}
              tabIndex={-1}
              className={
                (warn
                  ? 'rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2'
                  : 'rounded-md border border-[hsl(var(--border))] px-3 py-2')
                + ' focus:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]'
              }
            >
              <p className={`text-xs font-semibold ${warn ? 'text-amber-400' : 'text-[hsl(var(--foreground))]'}`}>
                {shown.label}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[hsl(var(--muted-foreground))]">
                {shown.detail}
              </p>
              {binding?.conflictFileName && (
                <p className="mt-1 text-[11px] text-[hsl(var(--muted-foreground))]">
                  Your changes are going to <code className="font-mono">{binding.conflictFileName}</code>.
                </p>
              )}
              {/* Lost access (UX-6-7): the chip sends you here, so here is where it is given back. */}
              {/* No button where the server forbids this user: no password brings that back, only the server's sharing (#816 review). */}
              {standing === 'no-permission' && !(isWebdav(binding) && paused === 'forbidden') && (
                <Button size="sm" variant="outline" className="mt-2 gap-1.5" onClick={handleGrant} disabled={busy}>
                  <KeyRound className="h-3.5 w-3.5" />
                  {isDropbox(binding) ? 'Connect Dropbox' : isOneDrive(binding) ? 'Connect OneDrive' : isWebdav(binding) ? (paused === 'other-server' ? 'Connect to this world’s server' : 'Enter the password again') : 'Grant access'}
                </Button>
              )}
            </div>
          )}

          {/* Save / Load */}
          <div className="flex gap-2">
            <Button
              size="sm" variant="outline" className="flex-1 gap-1.5"
              onClick={handleSave} disabled={busy}
            >
              {syncState === 'saving'
                ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                : <Upload className="h-3.5 w-3.5" />}
              {standing && bound(standing) && needsAttention(standing) ? 'Save over' : 'Save'}
            </Button>
            <Button
              size="sm" variant="outline" className="flex-1 gap-1.5"
              onClick={handleLoad} disabled={busy}
            >
              {syncState === 'loading'
                ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                : <Download className="h-3.5 w-3.5" />}
              Load
            </Button>
          </div>

          {/* Change folder / Disconnect */}
          <div className="flex gap-2">
            {supported && !isDropbox(binding) && !isOneDrive(binding) && !isWebdav(binding) && (
              <Button
                size="sm" variant="ghost"
                className="flex-1 gap-1.5 text-[hsl(var(--muted-foreground))]"
                onClick={handleChooseFolder}
                disabled={busy}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Change folder
              </Button>
            )}
            <Button
              size="sm" variant="ghost"
              className="flex-1 gap-1.5 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--danger-ink))]"
              onClick={() => setConfirmDisconnect(true)}
            >
              <Unlink className="h-3.5 w-3.5" />
              Disconnect
            </Button>
          </div>
        </div>
      )}

      {/*
        A copy you keep yourself, on every browser.

        This panel is where the backup chip and the dashboard nudge now land,
        and until this button existed the only export here was *Export as HTML*
        — a read-only snapshot that cannot be imported. A writer with eleven
        thousand words followed the warning about their only copy, arrived here,
        and left believing the app had no world export at all; the `.pwk` was on
        the world card's menu, two screens back.

        A bound folder is still the better answer, because it keeps itself up to
        date. This is the one that always works.
      */}
      <div className="space-y-2 border-t border-[hsl(var(--border))] pt-3">
        <p className="text-xs text-[hsl(var(--muted-foreground))]">
          {binding
            ? 'Or take a copy by hand — the whole world, pictures included, as one file you can put anywhere.'
            : 'Or take a copy now — the whole world, pictures included, as one file you can put anywhere. Unlike Export as HTML, this one can be imported again.'}
        </p>
        {/*
          Named drafts (R3) stay on this device unless asked for: a .pwk is
          what goes to a reader, and they need not see the book's history.
        */}
        {drafts.length > 0 && (
          <label className="flex items-center gap-2 text-xs text-[hsl(var(--foreground))]">
            <input type="checkbox" checked={includeDrafts} onChange={(e) => setIncludeDrafts(e.target.checked)} className="accent-[hsl(var(--ring))]" />
            Include the book&rsquo;s {drafts.length === 1 ? 'draft' : `${drafts.length} drafts`}
          </label>
        )}
        {researchBytes > 0 && (
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-xs text-[hsl(var(--foreground))]">
              <input type="checkbox" checked={withResearchFiles} onChange={(e) => setResearchChoice(e.target.checked)} className="accent-[hsl(var(--ring))]" />
              Include research files ({formatBytes(researchBytes)})
            </label>
            {filesTooMany && (
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                More than {formatBytes(EXPORT_FILES_SOFT_LIMIT)} of research files: a copy that size may not open again in a browser. Without them, the research comes along without its files, and loading the copy here keeps the files you have.
              </p>
            )}
          </div>
        )}
        <Button
          variant="outline" size="sm" className="w-full gap-2 justify-start"
          disabled={exportingFallback}
          onClick={async () => {
            setExportingFallback(true)
            try { await exportWorld(worldId, undefined, { includeDrafts: includeDrafts && drafts.length > 0, withoutResearchFiles: researchBytes > 0 && !withResearchFiles }) } finally { setExportingFallback(false) }
          }}
        >
          <Download className="h-4 w-4" />
          {exportingFallback ? 'Exporting…' : 'Export a .pwk copy…'}
        </Button>
      </div>

      {loadPreview && (
        <LoadPreviewDialog
          preview={loadPreview.preview}
          seriesName={series?.name}
          onMerge={(prefer) => handleApplyLoad('merge', prefer)}
          onReplace={askReplace}
          onCancel={() => setLoadPreview(null)}
          isApplying={syncState === 'loading'}
        />
      )}

      <ConfirmDialog
        open={!!confirmReplace}
        onOpenChange={(v) => { if (!v) setConfirmReplace(null) }}
        title="Replace this device’s copy?"
        description={confirmReplace
          ? `This device’s “${series?.name ?? worldName}” — ${plural(confirmReplace.chapters, 'chapter')} and ${plural(confirmReplace.scenes, 'scene')}${binding?.lastSyncedAt ? `, and everything written here since ${momentSaid(binding.lastSyncedAt)}` : ''} — is replaced by the folder’s copy. Undo cannot bring it back, so this device’s copy is written to the folder first, as “${confirmReplace.copyName}”: import that file to return to it.`
          : undefined}
        confirmLabel="Replace this device’s copy"
        onConfirm={handleReplace}
      />

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={(v) => { if (!v) setConfirmDisconnect(false) }}
        title={binding && isDropbox(binding) ? 'Stop keeping this in Dropbox?' : binding && isOneDrive(binding) ? 'Stop keeping this in OneDrive?' : binding && isWebdav(binding) ? 'Stop keeping this on the server?' : 'Disconnect folder sync?'}
        description={binding && isWebdav(binding)
          ? `${series ? `The series “${series.name}”, and every book in it, is` : 'This world is'} no longer kept on ${binding.url ? webdavPlace(binding.url) : 'the server'} from this device. The file on the server is not deleted, and the server stays set up here. You can keep it there again at any time with Keep on this server.`
          : binding && (isDropbox(binding) || isOneDrive(binding))
          ? `${series ? `The series “${series.name}”, and every book in it, is` : 'This world is'} no longer kept in ${isOneDrive(binding) ? 'OneDrive' : 'Dropbox'} from this device. The file in ${isOneDrive(binding) ? 'OneDrive' : 'Dropbox'} is not deleted, and ${isOneDrive(binding) ? 'OneDrive' : 'Dropbox'} stays connected. You can keep it there again at any time with Keep in ${isOneDrive(binding) ? 'OneDrive' : 'Dropbox'}.`
          : series
          ? `This removes the link between the series “${series.name}” and the folder, for every book in it. The file in the folder is not deleted. You can reconnect at any time by choosing the folder again.`
          : 'This removes the link between this world and the folder. The file in the folder is not deleted. You can reconnect at any time by choosing the folder again.'}
        // It said Delete, under a sentence saying nothing is deleted (UX-6-5).
        confirmLabel="Disconnect"
        onConfirm={handleDisconnect}
      />
    </SettingsSection>
  )
}

/** "a", "a or b", "a, b or c". */
function orList(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`
}
