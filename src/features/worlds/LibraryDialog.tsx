import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useOverlayFocus } from '@/lib/useOverlayFocus'
import { useFocusTrap } from '@/lib/useFocusTrap'
import { escapeCloses, somethingAbove } from '@/lib/escapeCloses'
import { BookOpen, Download, Check, X, AlertTriangle, Search, Library, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  downloadBytes, downloadLibraryWorld, fetchLibraryIndex, formatBytes,
  type LibraryEntry, type LibrarySeriesBook,
} from '@/lib/library'
import { browseLibrary, groupByProse } from '@/lib/libraryBrowse'
import { libraryCatalogueUrl, bundledCatalogueUrl, libraryCoverUrl } from '@/lib/librarySite'
import { withBundledFallback } from '@/lib/libraryFallback'
import { needsNewerApp } from '@/lib/appVersion'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger, TabCount } from '@/components/ui/tabs'

/**
 * Cover art on a catalogue card.
 *
 * A remote image on a card that has to stay readable without it, so a URL that
 * 404s or is blocked takes itself off the card rather than leaving a broken
 * frame. Lazily loaded — the list is longer than the dialog.
 */
function LibraryCover({ src, title, compact = false }: { src: string; title: string; compact?: boolean }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <img
      src={libraryCoverUrl(src)}
      alt={`${title} cover`}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${compact ? 'h-20 w-14' : 'h-24 w-16'} shrink-0 rounded border border-[hsl(var(--border))] bg-[hsl(var(--muted))] object-cover`}
    />
  )
}

/**
 * One tab's worth of the catalogue.
 *
 * The note above the list is not decoration: the tab label says which shelf
 * this is, and the line under it says what that means — *Structure only* is
 * meaningless to a reader who has not been told there is text in the other
 * books.
 */
function Shelf<T extends { id: string }>({
  note, entries, render, empty,
}: {
  note: string
  entries: readonly T[]
  render: (entry: T) => ReactNode
  empty: ReactNode
}) {
  return (
    <>
      <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{note}</p>
      {entries.length === 0 ? empty : (
        <ul className="mt-2 flex flex-col gap-2">{entries.map(render)}</ul>
      )}
    </>
  )
}

/**
 * What a tab says when a search has emptied it and the other tab has the books.
 *
 * Tabs hide half the catalogue, which is the point of them and also their one
 * hazard: a search for *neuromancer* on the reading shelf finds nothing, and a
 * bare "no matches" would be a lie about the catalogue — the book is there, one
 * tab across. So the count comes with a way to go to it.
 *
 * When the other tab is empty too, the dialog has already said that nothing
 * matches anywhere, and this renders nothing rather than repeating it.
 */
function Elsewhere({
  count, query, other, onSwitch,
}: {
  count: number
  query: string
  other: string
  onSwitch: () => void
}) {
  if (count === 0) return null
  return (
    <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-[hsl(var(--muted-foreground))]">
      <span>
        Nothing here matches “{query.trim()}”, but {count === 1 ? 'one book does' : `${count} books do`} under
        {' '}<strong className="font-medium text-[hsl(var(--foreground))]">{other}</strong>.
      </span>
      <Button variant="outline" size="sm" onClick={onSwitch}>Show {other}</Button>
    </div>
  )
}

interface PendingConfirm {
  entry: LibraryEntry
  withImages: boolean
  book?: LibrarySeriesBook
  existingBookTitles?: string[]
  /** Trigger element to restore focus to when the confirmation is dismissed. */
  opener: HTMLElement | null
}

interface LibraryBrowserProps {
  open: boolean
  onClose: () => void
  onOpenWorld: (worldId: string) => void
  installedWorldIds: ReadonlySet<string>
}

/**
 * Shared state and rendering for the Library catalogue, used by both the
 * desktop side column (`LibraryRail`) and the narrow-screen modal
 * (`LibraryDialog`) so behaviour, search, series downloads and replace
 * confirmations never drift apart.
 */
function useLibraryCatalogue({
  open,
  onOpenWorld,
  installedWorldIds,
  compact,
}: {
  open: boolean
  onOpenWorld: (worldId: string) => void
  installedWorldIds: ReadonlySet<string>
  compact: boolean
}) {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [offlineError, setOfflineError] = useState(false)
  const [failedDownload, setFailedDownload] = useState<{
    entry: LibraryEntry
    withImages: boolean
    book?: LibrarySeriesBook
  } | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [stage, setStage] = useState<string>('')
  const [imagesWarning, setImagesWarning] = useState<string | null>(null)
  /** Entry awaiting confirmation that replacing the local copy is intended. */
  const [confirming, setConfirming] = useState<PendingConfirm | null>(null)
  const [query, setQuery] = useState('')

  const baseUrl = libraryCatalogueUrl()
  /*
    A packaged app asks the library site first and uses the copy it shipped with
    when that cannot be reached, so a reader with no connection can still browse
    and import. A browser build passes no fallback: it has nothing bundled, and
    it was served over a network anyway.
  */
  const fetcher = useMemo(
    () => withBundledFallback({ remote: baseUrl, bundled: bundledCatalogueUrl() }),
    [baseUrl],
  )

  useEffect(() => {
    if (!open || entries) return
    let cancelled = false
    fetchLibraryIndex(baseUrl, fetcher)
      .then((index) => {
        if (!cancelled) {
          setEntries(index.entries)
          setError(null)
          setOfflineError(false)
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false
          setOfflineError(isOffline)
          setError(e instanceof Error ? e.message : 'Could not load the library')
        }
      })
    return () => { cancelled = true }
  }, [open, entries, baseUrl, fetcher, retryCount])

  function retry() {
    if (failedDownload) {
      void download(failedDownload.entry, failedDownload.withImages, failedDownload.book)
      return
    }
    if (entries === null) {
      setError(null)
      setOfflineError(false)
      setRetryCount((n) => n + 1)
    }
  }

  /*
    Alphabetical, filed past a leading article, and narrowed by the search box.
    See `lib/libraryBrowse` for why the article matters at this size.
  */
  const shown = useMemo(() => browseLibrary(entries ?? [], query), [entries, query])
  const groups = useMemo(() => groupByProse(shown), [shown])
  /*
    Which tab is showing. Not reset when the library closes: a reader who came
    for the structure-only worlds is likely to come back for them.
  */
  const [shelf, setShelf] = useState<'readable' | 'structure'>('readable')

  /**
   * Import reuses the world id in the file and replaces whatever is under it,
   * so re-downloading a world (or upgrading a standalone book into its series)
   * would throw away any notes made in it. Ask first.
   */
  function start(entry: LibraryEntry, withImages: boolean, book?: LibrarySeriesBook) {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (book) {
      if (installedWorldIds.has(book.worldId)) {
        setConfirming({ entry, withImages, book, opener })
        return
      }
      void download(entry, withImages, book)
      return
    }
    const existingBooks = entry.kind === 'series'
      ? (entry.books ?? []).filter((b) => installedWorldIds.has(b.worldId)).map((b) => b.title)
      : []
    if (installedWorldIds.has(entry.worldId) || existingBooks.length > 0) {
      setConfirming({
        entry,
        withImages,
        existingBookTitles: installedWorldIds.has(entry.worldId) ? undefined : existingBooks,
        opener,
      })
      return
    }
    void download(entry, withImages)
  }

  async function download(entry: LibraryEntry, withImages: boolean, book?: LibrarySeriesBook) {
    const targetKey = book ? `${entry.id}:${book.worldId}` : entry.id
    setConfirming(null)
    setFailedDownload(null)
    setBusyId(targetKey)
    setError(null)
    setOfflineError(false)
    setImagesWarning(null)
    try {
      const result = await downloadLibraryWorld(baseUrl, entry, {
        fetcher,
        withImages,
        bookWorldId: book?.worldId,
        onStage: (s) => setStage(s === 'images' ? 'Fetching images…' : 'Downloading…'),
      })
      if (result.imagesFailed) {
        setImagesWarning(`${book ? book.title : entry.title} downloaded, but its images could not be fetched.`)
      }
      onOpenWorld(result.worldId)
    } catch (e) {
      setFailedDownload({ entry, withImages, book })
      setOfflineError(typeof navigator !== 'undefined' && navigator.onLine === false)
      setError(e instanceof Error ? e.message : 'Download failed')
    } finally {
      setBusyId(null)
      setStage('')
    }
  }

  /** One catalogue card. Declared here because both shelves render it. */
  function renderEntry(entry: LibraryEntry) {
    const isSeries = entry.kind === 'series' && Array.isArray(entry.books) && entry.books.length > 0
    const installed = installedWorldIds.has(entry.worldId)
    const entryBusy = busyId === entry.id
    const anyBookBusy = busyId !== null && (busyId === entry.id || busyId.startsWith(`${entry.id}:`))
    const firstBookId = isSeries ? entry.books![0].worldId : entry.worldId
    const tooOld = needsNewerApp(entry.minAppVersion)
    /*
      Each button named by what it says and then the book: forty were named by
      their size alone, "Download (1.7 MB)" three times over, and nothing in
      the name said which book (writer run 11). The visible words come first,
      so a voice user can still ask for what they see.
    */
    const key = entry.id.replace(/[^A-Za-z0-9_-]/g, '_')
    const entryTitleId = `library-title-${key}`
    const named = (what: string) => ({ id: `library-${what}-${key}`, 'aria-labelledby': `library-${what}-${key} ${entryTitleId}` })
    return (
      <li
        key={entry.id}
        className="rounded-md border border-[hsl(var(--border))] p-3"
      >
        <div className="flex gap-3">
          {entry.cover && <LibraryCover src={entry.cover} title={entry.title} compact={compact} />}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h3 id={entryTitleId} className="text-sm font-semibold text-[hsl(var(--foreground))]">{entry.title}</h3>
              {isSeries && (
                <span className="inline-flex items-center gap-1 rounded bg-[hsl(var(--muted))] px-1.5 py-0.5 text-[10px] font-medium text-[hsl(var(--muted-foreground))]">
                  <Library className="h-2.5 w-2.5" aria-hidden="true" />
                  Series · {entry.books!.length} {entry.books!.length === 1 ? 'book' : 'books'}
                </span>
              )}
              <span className="text-xs text-[hsl(var(--muted-foreground))]">{entry.author}</span>
            </div>
            <p className="mt-1 text-sm text-[hsl(var(--muted-foreground))]">{entry.blurb}</p>

            {entry.counts && (
              <p className="mt-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
                {[
                  entry.counts.characters && `${entry.counts.characters} characters`,
                  entry.counts.chapters && `${entry.counts.chapters} chapters`,
                  entry.counts.events && `${entry.counts.events} ${entry.counts.events === 1 ? 'scene' : 'scenes'}`,
                  entry.counts.locations && `${entry.counts.locations} locations`,
                ].filter(Boolean).join(' · ')}
              </p>
            )}

            <p className="mt-2 text-[11px] italic text-[hsl(var(--muted-foreground))]">
              {entry.notice}
            </p>
          </div>
        </div>

        {isSeries && (
          <ol className="mt-3 divide-y divide-[hsl(var(--border))] rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--muted)/0.25)]">
            {entry.books!.map((book, idx) => {
              const bookInstalled = installedWorldIds.has(book.worldId)
              const bookBusy = busyId === `${entry.id}:${book.worldId}`
              return (
                <li key={book.worldId} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="tabular-nums text-[11px] text-[hsl(var(--muted-foreground))]">{idx + 1}.</span>
                    <span className="truncate text-xs font-medium text-[hsl(var(--foreground))]">{book.title}</span>
                    {book.counts?.chapters && !compact ? (
                      <span className="hidden shrink-0 text-[11px] text-[hsl(var(--muted-foreground))] sm:inline">
                        {book.counts.chapters} {book.counts.chapters === 1 ? 'chapter' : 'chapters'}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {bookInstalled ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        aria-label={`Open ${book.title}`}
                        onClick={() => onOpenWorld(book.worldId)}
                      >
                        <Check className="mr-1 h-3 w-3" aria-hidden="true" />
                        Open
                      </Button>
                    ) : !tooOld ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        disabled={anyBookBusy}
                        aria-label={`Download ${book.title} alone`}
                        onClick={() => start(entry, !!entry.images, book)}
                      >
                        {bookBusy ? (stage || 'Downloading…') : 'Book only'}
                      </Button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ol>
        )}

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {installed ? (
            <>
              <Button size="sm" {...named('open')} onClick={() => onOpenWorld(firstBookId)}>
                <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {isSeries ? 'Open Book 1' : 'Open'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={anyBookBusy}
                {...named('again')}
                onClick={() => start(entry, !!entry.images)}
              >
                {entryBusy ? stage || 'Downloading…' : isSeries ? 'Download series again' : 'Download again'}
              </Button>
            </>
          ) : (
            <>
              {/*
                One button. Where a world ships an image bundle it
                comes with the book, and the size on the button is the
                whole of what will be fetched — which is the part that
                matters on a phone. It used to be a second button,
                "With images (14.6 MB)", on the reasoning that nobody
                should start fifteen megabytes without meaning to; but
                a reader choosing between two downloads has to know
                what a `.pwb` is to choose, and the one they were more
                likely to press was the one that quietly left the maps
                blank.
              */}
              {tooOld ? (
                /*
                  Said here rather than discovered halfway through an
                  import. The books are published separately from the
                  app now, so a copy of Kathala installed a year ago
                  can meet a book written for something newer; the
                  book names what it needs and this is where a reader
                  finds out. Nearly no book sets it.
                */
                <span className="text-xs text-[hsl(var(--muted-foreground))]">
                  Needs Kathala {entry.minAppVersion} or newer
                </span>
              ) : (
                <Button size="sm" disabled={anyBookBusy} {...named('download')} onClick={() => start(entry, !!entry.images)}>
                  {entryBusy ? stage || 'Downloading…' : (
                    <>
                      <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {isSeries ? 'Download series' : 'Download'} ({formatBytes(downloadBytes(entry))})
                    </>
                  )}
                </Button>
              )}
              {/*
                Said before the download rather than discovered after
                it. Most shipped worlds keep their maps and covers as
                links rather than bytes — Dracula's `.pwk` carries 76
                of them — so the book arrives complete in every respect
                except that its maps need a connection to draw. The map
                screen says so honestly once you are there; the card
                was offering "Download (363 KB)" and leaving you to
                find out on a train.
              */}
              <span className="text-[11px] text-[hsl(var(--muted-foreground))]">
                {entry.images ? 'Embedded images' : 'Pictures load from the web'}
              </span>
            </>
          )}
        </div>
      </li>
    )
  }

  return {
    entries,
    error,
    offlineError,
    imagesWarning,
    confirming,
    setConfirming,
    query,
    setQuery,
    shown,
    groups,
    shelf,
    setShelf,
    retry,
    download,
    renderEntry,
  }
}

function LibraryStatusBanners({
  error,
  offlineError,
  imagesWarning,
  onRetry,
}: {
  error: string | null
  offlineError: boolean
  imagesWarning: string | null
  onRetry: () => void
}) {
  return (
    <>
      {error && offlineError && (
        <div className="mt-3 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--muted)/0.35)] px-3 py-2.5 text-sm text-[hsl(var(--muted-foreground))]">
          <p className="flex items-start gap-2">
            <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              You’re offline — the Library needs a connection to browse or download books. Any worlds you have already downloaded stay ready on your shelf.
            </span>
          </p>
          <Button variant="outline" size="sm" className="mt-2 h-7 text-xs" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
      {error && !offlineError && (
        <div className="mt-3 rounded-md border border-[hsl(var(--destructive)/0.4)] bg-[hsl(var(--destructive)/0.1)] px-3 py-2 text-sm text-[hsl(var(--foreground))]">
          <p>{error}</p>
          <Button variant="outline" size="sm" className="mt-2 h-7 text-xs" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
      {imagesWarning && (
        <p className="mt-3 flex items-start gap-2 rounded-md border border-[hsl(var(--border))] px-3 py-2 text-sm text-[hsl(var(--muted-foreground))]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {imagesWarning}
        </p>
      )}
    </>
  )
}

function LibraryCatalogueList({
  catalogue,
  compact = false,
}: {
  catalogue: ReturnType<typeof useLibraryCatalogue>
  compact?: boolean
}) {
  const { entries, error, shown, query, setQuery, groups, shelf, setShelf, renderEntry } = catalogue
  return (
    <>
      {entries === null && !error && (
        <p className="py-6 text-center text-sm text-[hsl(var(--muted-foreground))]">Loading…</p>
      )}
      {/*
        Says what was searched for, because "no results" on its own leaves
        a reader wondering whether the catalogue failed to load.
      */}
      {entries !== null && shown.length === 0 && query.trim() && (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-[hsl(var(--muted-foreground))]">
          <span>No book here matches “{query.trim()}”.</span>
          <Button variant="outline" size="sm" onClick={() => setQuery('')}>
            Show all {entries.length}
          </Button>
        </div>
      )}

      {/*
        Two shelves, because they are two different offers: one you can read
        and one you can only look at. A search narrows both, and a shelf with
        nothing left in it takes its heading with it — an empty "Structure
        only" under a search for "bronte" would read as a broken filter.
      */}
      {entries !== null && (groups.grouped ? (
        <Tabs value={shelf} onValueChange={(v) => setShelf(v as 'readable' | 'structure')} className="mt-3">
          <TabsList className={compact ? 'w-full' : undefined}>
            <TabsTrigger value="readable" className={compact ? 'flex-1 px-2 text-xs' : undefined}>
              Books you can read<TabCount n={groups.readable.length} />
            </TabsTrigger>
            <TabsTrigger value="structure" className={compact ? 'flex-1 px-2 text-xs' : undefined}>
              Structure only<TabCount n={groups.structureOnly.length} />
            </TabsTrigger>
          </TabsList>
          <TabsContent value="readable">
            <Shelf
              note="The whole text is in the book. Reading mode unlocks the world beside it, a chapter at a time."
              entries={groups.readable}
              render={renderEntry}
              empty={
                <Elsewhere
                  count={groups.structureOnly.length}
                  query={query}
                  other="Structure only"
                  onSwitch={() => setShelf('structure')}
                />
              }
            />
          </TabsContent>
          <TabsContent value="structure">
            <Shelf
              note="Characters, places, chronology and continuity — no text from the book."
              entries={groups.structureOnly}
              render={renderEntry}
              empty={
                <Elsewhere
                  count={groups.readable.length}
                  query={query}
                  other="Books you can read"
                  onSwitch={() => setShelf('readable')}
                />
              }
            />
          </TabsContent>
        </Tabs>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {shown.map(renderEntry)}
        </ul>
      ))}
    </>
  )
}

function LibraryConfirmModal({
  confirming,
  confirmTitleId,
  onCancel,
  onConfirm,
}: {
  confirming: PendingConfirm | null
  confirmTitleId: string
  onCancel: () => void
  onConfirm: (pending: PendingConfirm) => void
}) {
  const confirmRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  useFocusTrap(confirmRef, confirming !== null)

  useEffect(() => {
    if (confirming) {
      openerRef.current = confirming.opener
      confirmRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
      return
    }
    const opener = openerRef.current
    openerRef.current = null
    if (!opener || !opener.isConnected) return
    const active = document.activeElement as HTMLElement | null
    if (!active || active === document.body || !active.isConnected) {
      opener.focus({ preventScroll: true })
    }
  }, [confirming])

  if (!confirming) return null
  return (
    <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-4">
      <div ref={confirmRef} role="alertdialog" aria-modal="true" aria-labelledby={confirmTitleId} className="w-full max-w-sm rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4 shadow-xl">
        <h3 id={confirmTitleId} className="text-sm font-semibold text-[hsl(var(--foreground))]">
          {confirming.book
            ? `Replace your copy of “${confirming.book.title}”?`
            : confirming.existingBookTitles?.length
            ? `Replace ${confirming.existingBookTitles.map((t) => `“${t}”`).join(', ')} with the full series?`
            : `Replace your copy of “${confirming.entry.title}”?`}
        </h3>
        <p className="mt-2 text-sm text-[hsl(var(--muted-foreground))]">
          {confirming.existingBookTitles?.length
            ? `Downloading the full “${confirming.entry.title}” series replaces your existing standalone copy of ${confirming.existingBookTitles.map((t) => `“${t}”`).join(', ')} and discards any changes you made in it.`
            : confirming.entry.kind === 'series' && !confirming.book
            ? 'You already have this series. Downloading it again restores the original and discards anything you have changed or added in it.'
            : 'You already have this world. Downloading it again restores the original and discards anything you have changed or added in it.'}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={onCancel}>Cancel</Button>
          <Button size="sm" onClick={() => onConfirm(confirming)}>
            Replace
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * The docked desktop Library column (`>= 1024px`).
 *
 * Lives beside `<main>` as a complementary `<aside>` so newcomers on an empty
 * desktop shelf see published books immediately without hunting for the header
 * button, while returning writers can fold it away and keep their choice.
 */
export function LibraryRail({
  open,
  onClose,
  onOpenWorld,
  installedWorldIds,
}: LibraryBrowserProps) {
  const catalogue = useLibraryCatalogue({ open, onOpenWorld, installedWorldIds, compact: true })
  const { confirming, setConfirming, entries, error, offlineError, imagesWarning, query, setQuery, retry, download } = catalogue
  const titleId = useId()
  const confirmTitleId = useId()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (confirming) {
        e.preventDefault()
        setConfirming(null)
        return
      }
      if (!escapeCloses(e) || somethingAbove(document)) return
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, confirming, setConfirming, onClose])

  if (!open) return null

  return (
    <>
      <aside
        aria-labelledby={titleId}
        inert={confirming ? true : undefined}
        className="flex w-[24rem] xl:w-[26rem] shrink-0 flex-col overflow-hidden border-l border-[hsl(var(--border))] bg-[hsl(var(--card))]"
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-[hsl(var(--border))] px-4 py-3">
          <BookOpen className="h-4 w-4 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
          <h2 id={titleId} className="flex-1 text-sm font-semibold text-[hsl(var(--foreground))]">Library</h2>
          <button
            onClick={onClose}
            aria-label="Close library"
            className="pw-tap rounded-md p-1.5 text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="shrink-0 px-4 pt-3">
          <p className="text-xs leading-relaxed text-[hsl(var(--muted-foreground))]">
            Worlds built from published books, to explore how Kathala fits together — and to
            read alongside. Set the chapter cursor to where you are and the app will only tell
            you what is true by then.
          </p>

          <LibraryStatusBanners
            error={error}
            offlineError={offlineError}
            imagesWarning={imagesWarning}
            onRetry={retry}
          />

          {/*
            The search box appears once the catalogue has, so it never offers to
            filter nothing. No autofocus: opening the page should not steal focus
            from the shelf or header.
          */}
          {entries !== null && entries.length > 0 && (
            <div className="relative mt-3">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[hsl(var(--muted-foreground))]"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search the library by title or author"
                placeholder="Search by title or author…"
                className="h-9 pl-8 text-sm"
              />
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <LibraryCatalogueList catalogue={catalogue} compact />
        </div>
      </aside>

      <LibraryConfirmModal
        confirming={confirming}
        confirmTitleId={confirmTitleId}
        onCancel={() => setConfirming(null)}
        onConfirm={(pending) => void download(pending.entry, pending.withImages, pending.book)}
      />
    </>
  )
}

/**
 * The library modal (used on narrow screens where there is no room for the
 * desktop column beside the shelf).
 *
 * These worlds double as a reading companion: because every view reads state
 * relative to the time cursor, a reader can set it to the chapter they have
 * reached and ask where everyone is without being told anything that happens
 * later. That is the reason to ship them, and it only works if the reader
 * controls the cursor — so they land as ordinary local worlds rather than
 * anything remote or read-through.
 */
export function LibraryDialog({
  open,
  onClose,
  onOpenWorld,
  installedWorldIds,
}: LibraryBrowserProps) {
  const catalogue = useLibraryCatalogue({ open, onOpenWorld, installedWorldIds, compact: false })
  const { confirming, setConfirming, entries, error, offlineError, imagesWarning, query, setQuery, retry, download } = catalogue

  /*
    Escape backs out of whatever is in front of you: the replace confirm if it
    is up, the catalogue otherwise.

    Both halves were missing. This dialog is hand-rolled rather than the shared
    `Dialog`, so **X-11**'s Escape sweep passed it by exactly as it did the Help
    panel — and unlike those, it has no backdrop click either, so its close
    button was the only way out. The confirm stacked on top is hand-rolled too
    and had no key of its own, so Escape in front of it did nothing at all.

    Innermost first, in one handler, which is the rule **X-13** was filed for:
    two listeners that both fire would answer the question *and* throw away the
    catalogue behind it in a single keypress.
  */
  /*
    A dialog to the keyboard and a screen reader (UX-1-5): it had no role, no
    name and no focus trap, so focus stayed on *Library* behind the backdrop,
    Shift+Tab walked the covered page, and closing dropped focus on <body>. The
    trap holds the whole overlay; the catalogue is `inert` while the confirm is
    up, so Tab there stays on the question.
  */
  const overlayRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const confirmTitleId = useId()
  useOverlayFocus(overlayRef, open)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (confirming) setConfirming(null)
      else onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, confirming, setConfirming, onClose])

  if (!open) return null

  return (
    <div ref={overlayRef} className="fixed inset-0 z-[2000] flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:p-8">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        inert={confirming ? true : undefined}
        className="w-full max-w-2xl rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-xl"
      >
        <div className="flex items-center gap-2 border-b border-[hsl(var(--border))] px-4 py-3">
          <BookOpen className="h-4 w-4 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
          <h2 id={titleId} className="flex-1 text-sm font-semibold text-[hsl(var(--foreground))]">Library</h2>
          <button
            onClick={onClose}
            aria-label="Close library"
            className="pw-tap rounded-md p-1.5 text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-4 py-3">
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Worlds built from published books, to explore how Kathala fits together — and to
            read alongside. Set the chapter cursor to where you are and the app will only tell
            you what is true by then.
          </p>

          <LibraryStatusBanners
            error={error}
            offlineError={offlineError}
            imagesWarning={imagesWarning}
            onRetry={retry}
          />

          {/*
            The search box appears once the catalogue has, so it never offers to
            filter nothing. No autofocus: on a phone that throws the keyboard up
            over the list the reader came to look at.
          */}
          {entries !== null && entries.length > 0 && (
            <div className="relative mt-3">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[hsl(var(--muted-foreground))]"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search the library by title or author"
                placeholder="Search by title or author…"
                className="h-9 pl-8 text-sm"
              />
            </div>
          )}

          <LibraryCatalogueList catalogue={catalogue} />
        </div>
      </div>

      <LibraryConfirmModal
        confirming={confirming}
        confirmTitleId={confirmTitleId}
        onCancel={() => setConfirming(null)}
        onConfirm={(pending) => void download(pending.entry, pending.withImages, pending.book)}
      />
    </div>
  )
}
