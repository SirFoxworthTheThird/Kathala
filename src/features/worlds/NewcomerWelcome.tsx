import { useEffect, useId, useMemo, useState } from 'react'
import { BookOpen, MapPin, Activity, UserRound, Monitor, Cloud, AlertCircle, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { downloadLibraryWorld, fetchLibraryIndex, type LibraryEntry } from '@/lib/library'
import { libraryCatalogueUrl, bundledCatalogueUrl } from '@/lib/librarySite'
import { withBundledFallback } from '@/lib/libraryFallback'
import { needsNewerApp } from '@/lib/appVersion'
import { isFolderSyncSupported } from '@/lib/folderSync'
import { dropboxAvailable } from '@/lib/dropbox'
import { onedriveAvailable } from '@/lib/onedrive'
import { webdavAvailable } from '@/lib/webdav'
import {
  DEMO_CHARACTER, DEMO_STOPS, FIRST_BOOK, bookCountsLine, stopPlace, syncLine,
} from '@/lib/newcomer'

interface NewcomerWelcomeProps {
  /** Whether the Library column is open beside this, so the copy can point at it. */
  libraryBeside: boolean
  onOpenWorld: (worldId: string) => void
}

/**
 * The world list with no worlds in it: what Kathala is, one book to open, and
 * a small look at what it does.
 *
 * Someone arriving with nothing here used to meet "No worlds yet" and a
 * sentence on how to start, which says how but not what the app is for. This
 * is shown only while there are no worlds, so nobody who has one sees it.
 *
 * It still repeats none of the header's entry points (the reason is on the
 * empty state this replaced, in `WorldSelectorView`): its one action opens a
 * particular book, which no other control on the screen does, and the routes
 * the header offers are named here in prose.
 */
export function NewcomerWelcome({ libraryBeside, onOpenWorld }: NewcomerWelcomeProps) {
  const headingId = useId()
  const alsoId = useId()
  const baseUrl = libraryCatalogueUrl()
  const fetcher = useMemo(
    () => withBundledFallback({ remote: baseUrl, bundled: bundledCatalogueUrl() }),
    [baseUrl],
  )
  const [entry, setEntry] = useState<LibraryEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [at, setAt] = useState(0)

  // For the book's counts beside its button. Nothing is lost if this fails: the button fetches again.
  useEffect(() => {
    let cancelled = false
    fetchLibraryIndex(baseUrl, fetcher)
      .then((index) => {
        if (!cancelled) setEntry(index.entries.find((e) => e.id === FIRST_BOOK.id) ?? null)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [baseUrl, fetcher])

  async function openFirstBook() {
    setBusy(true)
    setError(null)
    try {
      const found = entry ?? (await fetchLibraryIndex(baseUrl, fetcher)).entries.find((e) => e.id === FIRST_BOOK.id)
      if (!found) throw new Error(`${FIRST_BOOK.title} is not in the Library just now. The Library button at the top of the screen has its other books.`)
      if (needsNewerApp(found.minAppVersion)) {
        throw new Error(`This copy of ${FIRST_BOOK.title} needs a newer Kathala. Update the app to open it.`)
      }
      const { worldId } = await downloadLibraryWorld(baseUrl, found, { fetcher, withImages: !!found.images })
      onOpenWorld(worldId)
    } catch (e) {
      setError(e instanceof Error ? e.message : `${FIRST_BOOK.title} could not be opened.`)
      setBusy(false)
    }
  }

  const counts = bookCountsLine(entry?.counts)
  const sync = syncLine({
    folder: isFolderSyncSupported(),
    dropbox: dropboxAvailable(),
    onedrive: onedriveAvailable(),
    webdav: webdavAvailable(),
  })
  const stop = DEMO_STOPS[at]

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 py-4 sm:py-8">
      <section aria-labelledby={headingId} className="flex flex-wrap items-center gap-x-12 gap-y-8">
        <div className="flex min-w-0 flex-[1_1_22rem] flex-col gap-5">
          <p className="text-xs font-semibold uppercase tracking-widest text-[hsl(var(--ring))]">New here?</p>
          <h2 id={headingId} className="text-3xl font-bold leading-tight tracking-tight text-[hsl(var(--foreground))] sm:text-4xl lg:text-[2.75rem]">
            Know what is true at every moment of your story.
          </h2>
          <p className="text-base leading-relaxed text-[hsl(var(--muted-foreground))] sm:text-lg">
            Kathala keeps track of where every character is, what they carry, who they know and
            what has happened to them, scene by scene. Move to any chapter and the whole world is
            as it was then.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button size="lg" className="min-h-12 w-full gap-2.5 text-base sm:w-auto" onClick={() => void openFirstBook()} disabled={busy}>
              <BookOpen className="h-5 w-5" aria-hidden="true" />
              {busy ? `Opening ${FIRST_BOOK.title}…` : `Open ${FIRST_BOOK.title}`}
            </Button>
            <p className="text-sm leading-snug text-[hsl(var(--muted-foreground))]">
              A finished world from the Library{counts ? `: ${counts}.` : '.'}
            </p>
          </div>
          {error && (
            <p role="alert" className="flex items-start gap-1.5 text-sm text-[hsl(var(--error-ink))]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Writing your own? Use <strong className="font-semibold text-[hsl(var(--foreground))]">New World</strong> at
            the top of the screen.{' '}
            {libraryBeside
              ? 'Other books are in the Library, on the right.'
              : <>Other books are in the <strong className="font-semibold text-[hsl(var(--foreground))]">Library</strong>, up there too.</>}
          </p>
        </div>

        <figure
          aria-label={`${DEMO_CHARACTER} in ${FIRST_BOOK.title}, chapter by chapter`}
          className="m-0 min-w-0 flex-[1_1_26rem] overflow-hidden rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[hsl(var(--border))] px-4 py-3 text-sm">
            <span className="text-[hsl(var(--muted-foreground))]">{FIRST_BOOK.title} · pick a chapter</span>
            <span className="whitespace-nowrap text-[hsl(var(--foreground))]">Chapter {stop.chapter}</span>
          </div>
          <div role="group" aria-label="Chapter" className="grid grid-cols-2 gap-1.5 px-4 pt-3 sm:grid-cols-4">
            {DEMO_STOPS.map((s, i) => (
              <Button
                key={s.chapter}
                variant={i === at ? 'default' : 'outline'}
                aria-pressed={i === at}
                className="min-h-11"
                onClick={() => setAt(i)}
              >
                Chapter {s.chapter}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-4 p-4">
            <div aria-hidden="true" className="relative h-52 min-w-0 flex-[1_1_14rem] overflow-hidden rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--background))]">
              <svg className="absolute inset-0 h-full w-full" viewBox="0 0 300 230" preserveAspectRatio="none">
                <path d="M10 170 C 60 120, 90 150, 140 110 S 230 60, 290 80" fill="none" stroke="hsl(var(--muted))" strokeWidth="18" strokeLinecap="round" />
                <path d="M40 200 L 110 140 L 165 92 L 210 70" fill="none" stroke="hsl(var(--muted-foreground))" strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray="4 4" />
              </svg>
              {[
                ['Budapest', 19, 82], ['Bistritz', 44, 58], ['Borgo Pass', 58, 40], ['Castle Dracula', 37, 12],
              ].map(([name, x, y]) => (
                <span key={name} className="absolute text-[11px] text-[hsl(var(--muted-foreground))]" style={{ left: `${x}%`, top: `${y}%` }}>
                  {name}
                </span>
              ))}
              <span
                data-testid="demo-marker"
                className="absolute flex h-7 w-7 items-center justify-center rounded-full bg-[hsl(var(--primary))] text-[11px] font-bold text-[hsl(var(--primary-foreground))] shadow-[0_0_0_4px_hsl(var(--ring)/0.45)] motion-safe:transition-[left,top] motion-safe:duration-500"
                style={{ left: `calc(${stop.x}% - 0.875rem)`, top: `calc(${stop.y}% - 0.875rem)` }}
              >
                JH
              </span>
            </div>
            <div aria-live="polite" className="flex min-w-0 flex-[1_1_12rem] flex-col gap-3">
              <div>
                <p className="font-semibold text-[hsl(var(--foreground))]">{DEMO_CHARACTER}</p>
                <p className="text-sm text-[hsl(var(--muted-foreground))]">{stop.scene}</p>
              </div>
              <p className="flex items-start gap-2.5 text-sm leading-snug">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ring))]" aria-hidden="true" />
                <span><span className="text-[hsl(var(--muted-foreground))]">Where </span><span data-testid="demo-place" className="text-[hsl(var(--foreground))]">{stopPlace(stop)}</span></span>
              </p>
              <p className="flex items-start gap-2.5 text-sm leading-snug">
                <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ring))]" aria-hidden="true" />
                <span><span className="text-[hsl(var(--muted-foreground))]">State </span><span className="text-[hsl(var(--foreground))]">{stop.state}</span></span>
              </p>
            </div>
          </div>
        </figure>
      </section>

      <ul aria-label="Before you start" className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-4 p-0">
        <Assurance icon={UserRound} title="No account">Nothing to sign up for. Open a book and start.</Assurance>
        <Assurance icon={Monitor} title="Your books stay on this device">Kept here, and nowhere else unless you say so.</Assurance>
        {sync && <Assurance icon={Cloud} title="Sync if you want it">{sync}</Assurance>}
      </ul>

      <section aria-labelledby={alsoId} className="flex flex-col gap-4">
        <h2 id={alsoId} className="text-lg font-semibold text-[hsl(var(--foreground))]">Also in every world</h2>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(14rem,100%),1fr))] gap-4 p-0">
          <Also title="Maps">Your own map images, with places, sub-maps and routes, showing who is where at each scene.</Also>
          <Also title="Relationships">Who knows whom, and how that changes from chapter to chapter.</Also>
          <Also title="Continuity checks">Catches a character in two places at once, or holding something they gave away.</Also>
          <Also title="The manuscript">Write the prose beside the facts, and read it back as a book.</Also>
        </ul>
      </section>
    </div>
  )
}

function Assurance({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3.5 rounded-xl border border-[hsl(var(--border))] p-5">
      <Icon className="h-5 w-5 shrink-0 text-[hsl(var(--ring))]" aria-hidden="true" />
      <div>
        <p className="font-semibold text-[hsl(var(--foreground))]">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">{children}</p>
      </div>
    </li>
  )
}

function Also({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="rounded-xl bg-[hsl(var(--card))] px-5 py-4">
      <p className="font-semibold text-[hsl(var(--foreground))]">{title}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">{children}</p>
    </li>
  )
}
