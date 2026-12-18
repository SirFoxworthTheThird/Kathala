import { useState, useRef, useMemo } from 'react'
import faviconUrl from '/logo-128.png'
import { Plus, Scroll, Upload, Sparkles, AlertCircle, FileText, BookOpen, Cloud, Server, Settings } from 'lucide-react'
import { dropboxAvailable } from '@/lib/dropbox'
import { OpenFromDropboxDialog } from './OpenFromDropboxDialog'
import { OpenFromServerDialog } from './OpenFromServerDialog'
import { OpenFromOneDriveDialog } from './OpenFromOneDriveDialog'
import { onedriveAvailable } from '@/lib/onedrive'
import { webdavAvailable } from '@/lib/webdav'
import { useWorldsQuery } from '@/db/hooks/useWorlds'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/EmptyState'
import { WorldCard } from './WorldCard'
import { SeriesCard, SeriesImportDialog } from './SeriesCard'
import { CreateWorldDialog } from './CreateWorldDialog'
import { ImportManuscriptDialog } from './ImportManuscriptDialog'
import { LibraryDialog, LibraryRail } from './LibraryDialog'
import { LLMPromptDialog } from './LLMPromptDialog'
import { useNavigate, Link } from 'react-router-dom'
import { importWorld, importWorldImages, importSeriesData, isSeriesFile, readSeriesFile, type SeriesExportFile } from '@/lib/exportImport'
import { startReadingAtOpening } from '@/db/hooks/useReadingStart'
import { partitionShelfWorlds, readingLeads } from '@/lib/worldShelves'
import { importCollision, type ImportCollision } from '@/lib/importCollision'
import { resolveLibraryRailOpen } from '@/lib/libraryRail'
import { useMediaQuery, WIDE } from '@/lib/useMediaQuery'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useAppStore } from '@/store'

/** A chosen file set, parked while the writer decides whether to overwrite. */
interface PendingImport {
  files: File[]
  dataIdx: number
  imagesIdx: number
  collision: ImportCollision
}

declare global {
  interface Window {
    electronAPI?: {
      openFiles: () => Promise<Array<{ name: string; content: string }> | null>
    }
  }
}

export default function WorldSelectorView() {
  const worldsQuery = useWorldsQuery()
  const worldsLoaded = worldsQuery !== undefined
  const worlds = useMemo(() => worldsQuery ?? [], [worldsQuery])
  const installedWorldIds = useMemo(() => new Set(worlds.map((w) => w.id)), [worlds])
  // A book of a series is on the shelf inside its series' card, not beside it (issue #698).
  const { drafts, reading } = useMemo(() => partitionShelfWorlds(worlds), [worlds])
  const positionByWorld = useAppStore((st) => st.eventByWorld)
  const openingByWorld = useAppStore((st) => st.openingByWorld)
  const libraryRailPref = useAppStore((st) => st.libraryRailOpen)
  const setLibraryRailOpen = useAppStore((st) => st.setLibraryRailOpen)
  const wide = useMediaQuery(WIDE)
  const railOpen = resolveLibraryRailOpen({
    wide,
    worldsLoaded,
    worldCount: worlds.length,
    preference: libraryRailPref,
  })
  const shelfGridClass = railOpen
    ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3'
    : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
  const readingBooks = useMemo(
    () => reading.flatMap((w) => (w.kind === 'series' ? worlds.filter((b) => b.seriesId === w.id) : [w])),
    [reading, worlds],
  )
  const readingFirst = useMemo(
    () => readingLeads(readingBooks, positionByWorld, openingByWorld),
    [readingBooks, positionByWorld, openingByWorld],
  )

  /*
    One shelf, rendered at whichever end `readingFirst` puts it. Written once
    rather than twice so the two orders cannot drift apart — a copy would be two
    places to change the heading and one of them would be missed.
  */
  const readingShelf = reading.length > 0 && (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
        <BookOpen className="h-4 w-4" aria-hidden="true" />
        Reading
      </h2>
      <div className={shelfGridClass}>
        {reading.map((world) => (
          world.kind === 'series'
            ? <SeriesCard key={world.id} series={world} />
            : <WorldCard key={world.id} world={world} />
        ))}
      </div>
    </section>
  )
  const [dialogOpen, setDialogOpen] = useState(false)
  const [manuscriptOpen, setManuscriptOpen] = useState(false)
  const [promptOpen, setPromptOpen] = useState(false)
  const [libraryModalOpen, setLibraryModalOpen] = useState(false)
  const libraryButtonRef = useRef<HTMLButtonElement>(null)
  /*
    The file formats used to be explained permanently in the header — an action
    nobody had started, described with two extensions a new user has never seen.
    It is the same sentence, asked for at the one moment it is useful: just
    before the picker opens, when "select both files together" is still
    something you can act on.
  */
  const [importPromptOpen, setImportPromptOpen] = useState(false)
  const dropbox = dropboxAvailable()
  const [dropboxOpen, setDropboxOpen] = useState(false)
  // A WebDAV server of the reader's own (#809): in every browser, not the desktop app.
  const webdav = webdavAvailable()
  const [serverOpen, setServerOpen] = useState(false)
  // OneDrive, where this copy of Kathala is set up for it.
  const onedrive = onedriveAvailable()
  const [oneDriveOpen, setOneDriveOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  const isElectron = typeof window.electronAPI !== 'undefined'

  /** A selection held back because importing it would overwrite a local world. */
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)
  /** A series' file held back because the series is here already. */
  const [pendingSeries, setPendingSeries] = useState<SeriesExportFile | null>(null)

  async function bringInSeries(mode: 'merge' | 'replace') {
    const file = pendingSeries
    if (!file) return
    setPendingSeries(null)
    setImporting(true)
    setImportError(null)
    try {
      await importSeriesData(file, mode)
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setImporting(false)
    }
  }

  async function processFiles(files: File[]) {
    const texts = await Promise.all(files.map((f) => f.text()))
    const parsed = texts.map((t) => JSON.parse(t) as Record<string, unknown>)
    // A series' file comes in whole (issue #698, part 5): over the series it copies only when asked how.
    const seriesFile = parsed.find(isSeriesFile)
    if (seriesFile) {
      const file = readSeriesFile(seriesFile)
      if (worlds.some((w) => w.id === file.series.world.id)) {
        setPendingSeries(file)
        return
      }
      await importSeriesData(file)
      return
    }
    const imagesIdx = parsed.findIndex((p) => p.type === 'images')
    const dataIdx = parsed.findIndex((_, i) => i !== imagesIdx)

    if (dataIdx === -1) {
      // Images only. Nothing to warn about: this path adds blobs to a world
      // that already exists rather than replacing one.
      if (imagesIdx === -1) throw new Error('No data file found. Select the .pwk data file.')
      const worldId = await importWorldImages(files[imagesIdx])
      navigate(`/worlds/${worldId}`)
      return
    }

    /*
      Ask first when the file lands on a world that is already here.

      `importWorld` replaces: it deletes every record for the incoming world's
      id before writing the file's. Re-importing a backup over a day's writing
      took the day's writing with it, with no confirm and nothing said
      afterwards. The Library has asked this question before replacing a
      downloaded copy for a long time — the same question, on the door writers
      use for their own exports.
    */
    const collision = importCollision(parsed[dataIdx], worlds)
    if (collision) {
      setPendingImport({ files, dataIdx, imagesIdx, collision })
      return
    }
    await runImport(files, dataIdx, imagesIdx)
  }

  async function runImport(files: File[], dataIdx: number, imagesIdx: number) {
    const worldId = await importWorld(files[dataIdx])
    if (imagesIdx !== -1) await importWorldImages(files[imagesIdx])
    // An imported world can be in reading mode too — someone handing a draft to
    // a beta reader, or a `.pwk` of a Library book passed on. Same treatment as
    // a download: open it at the first scene rather than at "all chapters".
    await startReadingAtOpening(worldId)
    navigate(`/worlds/${worldId}`)
  }

  async function confirmPendingImport() {
    const pending = pendingImport
    if (!pending) return
    setPendingImport(null)
    setImporting(true)
    setImportError(null)
    try {
      await runImport(pending.files, pending.dataIdx, pending.imagesIdx)
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setImporting(false)
    }
  }

  async function handleImportClick() {
    if (isElectron) {
      // Use Electron's native file dialog — avoids hidden-input unreliability
      setImporting(true)
      setImportError(null)
      try {
        const results = await window.electronAPI!.openFiles()
        if (!results || results.length === 0) return
        const files = results.map((r) => new File([r.content], r.name, { type: 'application/json' }))
        await processFiles(files)
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Import failed')
      } finally {
        setImporting(false)
      }
    } else {
      importRef.current?.click()
    }
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    if (files.length === 0) return
    setImporting(true)
    setImportError(null)
    try {
      await processFiles(files)
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setImporting(false)
      e.target.value = ''
    }
  }

  return (
    <div className="flex min-h-[100dvh] flex-col lg:h-[100dvh] lg:overflow-hidden">
      <header className="shrink-0 border-b border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <img src={faviconUrl} alt="Kathala" className="h-10 w-10 rounded object-cover" />
            <div>
              <h1 className="text-xl font-bold text-[hsl(var(--foreground))]">Kathala</h1>
              <p className="text-sm text-[hsl(var(--muted-foreground))]">Where stories take shape across time and worlds</p>
            </div>
            {/* What is every book's on this device, reachable without opening one (settings-plan.md, D-2). */}
            <Link
              to="/settings"
              className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-md px-2 text-sm text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent)/0.5)] hover:text-[hsl(var(--foreground))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] sm:ml-2 sm:self-center"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              App settings
            </Link>
          </div>
          {/*
            Five equal-weight buttons in a row meant a newcomer had to read all
            five to find themselves. Two of them mean "I am starting fresh" and
            three mean "I already have something"; the headings say so, and the
            groups are real `role="group"`s so the split reaches a screen reader
            rather than only the eye. Nothing is buried in a menu — Library is
            the best first run this app has, and hiding it would cost more than
            the row of five did.
          */}
          <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
            <div role="group" aria-labelledby="start-fresh-heading" className="flex flex-col gap-1.5">
              <span id="start-fresh-heading" className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                Start something new
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => setDialogOpen(true)}>
                  <Plus className="h-4 w-4" />
                  New World
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setPromptOpen(true)}
                >
                  <Sparkles className="h-4 w-4" />
                  Generate World from AI
                </Button>
              </div>
            </div>

            {/*
              No rule between the groups: their headings divide them. A rule drawn
              from \`sm\` up stood alone at 1280, right of the first group, once the
              second had wrapped beneath it (UX-1-20).
            */}

            <div role="group" aria-labelledby="bring-in-heading" className="flex flex-col gap-1.5">
              <span id="bring-in-heading" className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                Bring something in
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  ref={libraryButtonRef}
                  variant="outline"
                  aria-expanded={wide ? railOpen : libraryModalOpen}
                  className={wide && railOpen ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent))] text-[hsl(var(--accent-foreground))]' : undefined}
                  onClick={() => {
                    if (wide) setLibraryRailOpen(!railOpen)
                    else setLibraryModalOpen(true)
                  }}
                >
                  <BookOpen className="h-4 w-4" />
                  Library
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setImportPromptOpen(true)}
                  disabled={importing}
                >
                  <Upload className="h-4 w-4" />
                  {importing ? 'Importing...' : 'Import World'}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setManuscriptOpen(true)}
                >
                  <FileText className="h-4 w-4" />
                  Import Manuscript
                </Button>
                {/* A world kept in Dropbox, onto a device that has none (#810). */}
                {dropbox && (
                  <Button variant="outline" onClick={() => setDropboxOpen(true)}>
                    <Cloud className="h-4 w-4" />
                    Open from Dropbox
                  </Button>
                )}
                {/* A world kept in a personal OneDrive, onto a device that has none. */}
                {onedrive && (
                  <Button variant="outline" onClick={() => setOneDriveOpen(true)}>
                    <Cloud className="h-4 w-4" />
                    Open from OneDrive
                  </Button>
                )}
                {/* A world kept on a WebDAV server of the reader's own, onto a device that has none (#809). */}
                {webdav && (
                  <Button variant="outline" onClick={() => setServerOpen(true)}>
                    <Server className="h-4 w-4" />
                    Open from a WebDAV server
                  </Button>
                )}
              </div>
            </div>

            <input
              ref={importRef}
              type="file"
              aria-label="Import world file"
              accept=".pwk,.pwb,application/json"
              multiple
              className="hidden"
              onChange={handleImport}
            />
          </div>
        </div>
        {importError && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-red-400" role="alert">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {importError}
          </p>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-1 p-6 lg:overflow-y-auto">
          {worlds.length === 0 ? (
            /*
              No buttons here on purpose.

              Three of the five entry points used to sit in this space, ungrouped,
              directly under the header's two labelled groups — a second, competing
              hierarchy, with a different label for the same thing ("Create World"
              for what the header calls "New World") and no mention of the Library
              at all, which is the best first run this app has.

              Repeating a button that is already on screen and already grouped is
              what caused that, so the empty state names the routes in prose and
              points up at them instead. It also keeps every entry point to exactly
              one control: two buttons reading "New World" on one screen is an
              ambiguity for anyone navigating by name, not only for a test.
            */
            <EmptyState
              icon={Scroll}
              title="No worlds yet"
              description={
                railOpen
                  ? 'Use New World at the top of the screen to start from scratch, or pick a published book from the Library on the right. You can also bring in a .pwk export or a manuscript draft from there.'
                  : 'Use New World at the top of the screen to start from scratch, or the Library to open a world built from a published book. You can also bring in a .pwk export or a manuscript draft from there.'
              }
            />
          ) : (
            /*
              Two shelves, not one.

              A book downloaded from the library and a draft being written are
              different things that happen to share a card, and they sort
              together, so a reader with half the library loses their own two
              drafts among eight other people's books. The cards already differ —
              a reading world carries "Chapter 5 of 17" and a draft does not — and
              the actions do too: you export and sequel a draft, you resume a book.

              This used to say the sort date "for a download is whenever it was
              fetched". It is not: `applyWorldImport` writes the world record
              straight out of the `.pwk`, so a downloaded book keeps the date the
              fixture was authored on. That is why the split alone was not enough
              — see W19-5 on the ordering in `useWorlds`.

              Your own work leads, because this is a writing tool — unless a book
              on the reading shelf has somebody's place kept in it, in which case
              they are coming back to it and it goes first (`readingLeads`). A
              reader on a 390px phone met the strapline, five ways to start a
              world and the demo worlds before their book, which began 916px down
              an 844px viewport.

              Swapped by reordering the sections, not by CSS `order`: that would
              leave the reading shelf second in the DOM and second in the tab
              order while sitting first on screen, which is the visual-order trap
              WCAG 1.3.2 and 2.4.3 name.

              Either shelf is dropped when empty rather than standing there as an
              empty heading.
            */
            <div className="flex flex-col gap-8">
              {readingFirst && readingShelf}
              <section className="flex flex-col gap-3">
                {reading.length > 0 && (
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                    Your worlds
                  </h2>
                )}
                <div className={shelfGridClass}>
                  {drafts.map((world) => (
                    world.kind === 'series'
                      ? <SeriesCard key={world.id} series={world} />
                      : <WorldCard key={world.id} world={world} />
                  ))}
                  {/*
                    Stays with the drafts: it makes a world to write, not to read.

                    SEL-5: it read "New World", the same as the header button, so
                    the screen offered the same thing under one name in two places
                    with nothing saying they were the same thing. The empty state
                    above already refuses to do that, and its comment says why —
                    but the populated case did it anyway.

                    Named for what it is instead, in the app's own words: the
                    empty state calls this route "start from scratch". Deliberately
                    not "Start a new world", which still *contains* "new world" —
                    `getByRole` matches names by substring, so that would leave the
                    ambiguity exactly where it was. The title states the relation
                    the finding asked for.
                  */}
                  <button
                    onClick={() => setDialogOpen(true)}
                    title="Start from scratch — the same as New World, at the top of the screen"
                    className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] transition-colors hover:border-[hsl(var(--ring))] hover:text-[hsl(var(--foreground))]"
                  >
                    <Plus className="h-6 w-6" />
                    <span className="text-sm">Start from scratch</span>
                  </button>
                </div>
              </section>

              {!readingFirst && readingShelf}
            </div>
          )}
        </main>

        {wide && (
          <LibraryRail
            open={railOpen}
            onClose={() => {
              setLibraryRailOpen(false)
              libraryButtonRef.current?.focus()
            }}
            onOpenWorld={(worldId) => navigate(`/worlds/${worldId}`)}
            installedWorldIds={installedWorldIds}
          />
        )}
      </div>

      <CreateWorldDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={(id) => navigate(`/worlds/${id}`)}
      />
      {dropbox && (
        <OpenFromDropboxDialog
          open={dropboxOpen}
          onOpenChange={setDropboxOpen}
          onOpened={(id) => navigate(`/worlds/${id}`)}
        />
      )}
      {onedrive && (
        <OpenFromOneDriveDialog
          open={oneDriveOpen}
          onOpenChange={setOneDriveOpen}
          onOpened={(id) => navigate(`/worlds/${id}`)}
        />
      )}
      {webdav && (
        <OpenFromServerDialog
          open={serverOpen}
          onOpenChange={setServerOpen}
          onOpened={(id) => navigate(`/worlds/${id}`)}
        />
      )}
      <ImportManuscriptDialog
        open={manuscriptOpen}
        onOpenChange={setManuscriptOpen}
        onImported={(id) => navigate(`/worlds/${id}`)}
      />
      <LLMPromptDialog
        open={promptOpen}
        onOpenChange={setPromptOpen}
        onImported={(id) => navigate(`/worlds/${id}`)}
      />
      <ConfirmDialog
        open={importPromptOpen}
        onOpenChange={setImportPromptOpen}
        title="Import a world"
        description="Choose the .pwk file you exported. If you exported with split files, select both the .pwk and its .pwb images file together."
        confirmLabel="Choose file…"
        destructive={false}
        onConfirm={() => { setImportPromptOpen(false); handleImportClick() }}
      />

      {/*
        Names the world being overwritten and says what is lost, because "this
        will replace the existing world" does not tell you whether the existing
        world is the one you spent this morning in.
      */}
      <ConfirmDialog
        open={pendingImport !== null}
        onOpenChange={(v) => { if (!v) setPendingImport(null) }}
        title={`Replace your copy of “${pendingImport?.collision.localName ?? ''}”?`}
        description={
          [
            /*
              Reachable: the file carries the name the world had when it was
              exported, so renaming a world afterwards makes the two disagree —
              and then "a world you already have" is the confusing half, since
              the writer is looking for a name that is no longer on screen.
            */
            pendingImport && pendingImport.collision.incomingName !== pendingImport.collision.localName
              ? `The file calls it “${pendingImport.collision.incomingName}”, but it is the same world.`
              : 'This file is an export of a world you already have.',
            'Importing it restores the file’s version and discards anything you have written in that world since it was exported. Your other worlds are untouched.',
          ].join(' ')
        }
        confirmLabel="Replace"
        onConfirm={() => void confirmPendingImport()}
      />

      <SeriesImportDialog
        open={pendingSeries !== null}
        name={pendingSeries?.series.world.name ?? ''}
        onCancel={() => setPendingSeries(null)}
        onChoose={(mode) => void bringInSeries(mode)}
      />

      {!wide && (
        <LibraryDialog
          open={libraryModalOpen}
          onClose={() => setLibraryModalOpen(false)}
          onOpenWorld={(worldId) => { setLibraryModalOpen(false); navigate(`/worlds/${worldId}`) }}
          installedWorldIds={installedWorldIds}
        />
      )}
    </div>
  )
}
