import { daySaid } from '@/lib/when'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Trash2, Globe, Download, Loader2, ChevronDown, Files, BookCopy, BookMarked, Users, Library } from 'lucide-react'
import type { World } from '@/types'
import { Button } from '@/components/ui/button'
import { useMenuKeyboard } from '@/components/ui/useMenuKeyboard'
import { PortraitImage } from '@/components/PortraitImage'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { StartSequelDialog } from './StartSequelDialog'
import { MakeSeriesDialog } from './SeriesCard'
import { JoinSeriesDialog } from './JoinSeriesDialog'
import { useAllSeries } from '@/db/hooks/useSeries'
import { deleteWorld } from '@/db/hooks/useWorlds'
import { useReadingProgress } from '@/db/hooks/useReading'
import { useWorldSummary } from '@/db/hooks/useWorldSummary'
import { worldActivity } from '@/lib/worldActivity'
import { shelfCounts, hasShelfCounts } from '@/lib/shelfCounts'
import { exportWorld, exportWorldSplit } from '@/lib/exportImport'

/** A date a reader cannot misread: the month is named, not numbered (X-6), and written as everywhere else (UX-2-27). */
const formatDate = daySaid

interface WorldCardProps {
  world: World
}

export function WorldCard({ world }: WorldCardProps) {
  const navigate = useNavigate()
  const [exporting, setExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sequelOpen, setSequelOpen] = useState(false)
  const [seriesOpen, setSeriesOpen] = useState(false)
  const [joinOpen, setJoinOpen] = useState(false)
  const anySeries = useAllSeries().length > 0
  const menuRef = useRef<HTMLDivElement>(null)
  const progress = useReadingProgress(world.id)
  const summary = useWorldSummary(world.id)
  const activity = worldActivity(world, summary.lastOperationAt)
  const counts = shelfCounts({
    readingMode: !!world.readingMode,
    chapters: summary.chapters,
    characters: summary.characters,
  })

  // A menu to the keyboard as well as the mouse (UX-1-10): arrows, Escape, focus handed back, and a click outside.
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const menuPopupRef = useRef<HTMLDivElement>(null)
  const menuKeys = useMenuKeyboard({ open: menuOpen, setOpen: setMenuOpen, rootRef: menuRef, triggerRef: menuTriggerRef, popupRef: menuPopupRef })

  function handleDelete(e: React.MouseEvent) {
    e.stopPropagation()
    setConfirmOpen(true)
  }

  async function doDelete() {
    await deleteWorld(world.id)
  }

  async function handleExport(fn: (id: string, onProgress: (done: number, total: number) => void) => Promise<void>) {
    setMenuOpen(false)
    setExporting(true)
    setExportProgress(null)
    try {
      await fn(world.id, (done, total) => setExportProgress({ done, total }))
    } finally {
      setExporting(false)
      setExportProgress(null)
    }
  }

  return (
    <div
      onClick={() => navigate(`/worlds/${world.id}`)}
      className="group relative flex cursor-pointer flex-col gap-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 transition-colors hover:border-[hsl(var(--ring))] hover:bg-[hsl(var(--accent))]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <PortraitImage
            imageId={world.coverImageId}
            alt=""
            className="h-9 w-9 shrink-0 rounded-md bg-[hsl(var(--muted))] object-contain"
            fallbackClassName="h-9 w-9 shrink-0 rounded-md"
            fallbackIcon={Globe}
          />
          <div>
            <h3 className="font-semibold text-[hsl(var(--foreground))]">{world.name}</h3>
            {/*
              SEL-3 and X-6: this was a bare `4/1/2026` — created or edited?
              April or January? The month is named rather than numbered, and the
              line says which of the two it is. The counts are the other half:
              the card a writer sees a hundred times told them less about the
              world than the Library card they saw once.

              It now answers "which of these did I last touch", which is the
              question a returning writer with several worlds actually has — but
              only where it can. See `worldActivity`: the operation journal is
              what knows, and an imported world's journal is deliberately empty,
              so such a card goes on saying "Created" rather than printing a
              date the app cannot stand behind.
            */}
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              {activity.label} {formatDate(activity.at)}
            </p>
          </div>
        </div>

        {/*
          Over the card's corner rather than beside the title: kept in the row,
          invisible, they still took their width, and *Strange Case of Dr Jekyll
          and Mr Hyde* wrapped to three lines around nothing (UX-1-20). They sit
          on the hover's own ground, so a long title runs under them only while
          they are shown.
        */}
        <div
          className={`absolute right-3 top-3 flex items-center gap-1 rounded-md bg-[hsl(var(--card)/0.92)] transition-opacity group-hover:bg-[hsl(var(--accent))] group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100 max-[1024px]:opacity-100 ${
            menuOpen ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {/* Export split-button */}
          <div ref={menuRef} className="relative" onClick={(e) => e.stopPropagation()}>
            <div className="flex">
              <Button
                variant="ghost"
                size="icon"
                className={`h-7 rounded-r-none hover:text-blue-400 ${exporting && exportProgress ? 'w-12 px-1' : 'w-6'}`}
                onClick={() => handleExport(exportWorld)}
                disabled={exporting}
                title="Export world (single file)"
                aria-label={`Export ${world.name} (single file)`}
              >
                {exporting && exportProgress
                  ? <span className="text-[10px] tabular-nums">{exportProgress.done}/{exportProgress.total}</span>
                  : exporting
                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  : <Download className="h-3.5 w-3.5" />
                }
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-4 rounded-l-none border-l border-[hsl(var(--border))] px-0 hover:text-blue-400"
                ref={menuTriggerRef}
                onClick={() => setMenuOpen((v) => !v)}
                onKeyDown={menuKeys.onTriggerKeyDown}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                disabled={exporting}
                // Not "More export options": this menu also starts a sequel,
                // and a name that advertises only exports is a menu a writer
                // has no reason to open unless they want to export. Named for
                // its world: a page of cards is a page of these, and "More
                // actions" alone could not say which.
                title="More actions"
                aria-label={`More actions for ${world.name}`}
              >
                <ChevronDown className="h-3 w-3" />
              </Button>
            </div>

            {menuOpen && (
              <div
                ref={menuPopupRef}
                role="menu"
                aria-label={`More actions for ${world.name}`}
                onKeyDown={menuKeys.onPopupKeyDown}
                className="absolute right-0 top-full z-50 mt-1 w-48 overflow-hidden rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-lg"
              >
                <button
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-[hsl(var(--accent))] focus-visible:bg-[hsl(var(--accent))] focus-visible:outline-none transition-colors"
                  onClick={() => handleExport(exportWorld)}
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>Single file</span>
                </button>
                <button
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-[hsl(var(--accent))] focus-visible:bg-[hsl(var(--accent))] focus-visible:outline-none transition-colors"
                  onClick={() => handleExport(exportWorldSplit)}
                >
                  <Files className="h-3.5 w-3.5 shrink-0" />
                  <div>
                    <div>Split into .pwk + .pwb</div>
                    <div className="text-[10px] text-[hsl(var(--muted-foreground))]">data file + images file</div>
                  </div>
                </button>
                <div className="border-t border-[hsl(var(--border))]" />
                <button
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-[hsl(var(--accent))] focus-visible:bg-[hsl(var(--accent))] focus-visible:outline-none transition-colors"
                  onClick={() => { menuKeys.close(); setSequelOpen(true) }}
                >
                  <BookCopy className="h-3.5 w-3.5 shrink-0" />
                  <div>
                    <div>Start a sequel</div>
                    <div className="text-[10px] text-[hsl(var(--muted-foreground))]">new book from this one</div>
                  </div>
                </button>
                {!world.seriesId && (
                  <button
                    role="menuitem"
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-[hsl(var(--accent))] focus-visible:bg-[hsl(var(--accent))] focus-visible:outline-none transition-colors"
                    onClick={() => { menuKeys.close(); setSeriesOpen(true) }}
                  >
                    <Library className="h-3.5 w-3.5 shrink-0" />
                    <div>
                      <div>Make a series</div>
                      <div className="text-[10px] text-[hsl(var(--muted-foreground))]">books sharing this cast and world</div>
                    </div>
                  </button>
                )}
                {!world.seriesId && anySeries && (
                  <button
                    role="menuitem"
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-[hsl(var(--accent))] focus-visible:bg-[hsl(var(--accent))] focus-visible:outline-none transition-colors"
                    onClick={() => { menuKeys.close(); setJoinOpen(true) }}
                  >
                    <Library className="h-3.5 w-3.5 shrink-0" />
                    <div>
                      <div>Join a series</div>
                      <div className="text-[10px] text-[hsl(var(--muted-foreground))]">as its next book, its cast matched</div>
                    </div>
                  </button>
                )}
              </div>
            )}
          </div>

          {/*
            HB-2a / LORE-1: `opacity-0` with pointer events still live hit-tests
            to itself, and this one deletes the world. On a touch device there
            is no hover, so the resting state is the only state and a tap on
            apparently blank card chrome reached it.

            The gate is on **this button alone**, not the cluster it sits in.
            Gating the whole row took Export with it, and a control that is
            merely hidden until wanted should not be hard to reach — only the
            destructive one is worth costing a deliberate hover. `importExport`
            caught that within one run.
          */}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 pointer-events-none hover:text-red-400 group-hover:pointer-events-auto focus-visible:pointer-events-auto"
            onClick={handleDelete}
            title="Delete world"
            aria-label={`Delete ${world.name}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      {world.description && (
        <p className="text-sm text-[hsl(var(--muted-foreground))] line-clamp-2">
          {world.description}
        </p>
      )}

      {/* See `shelfCounts`: a reader is not told how large the cast is. */}
      {hasShelfCounts(counts) && (
        <p className="flex items-center gap-3 text-xs text-[hsl(var(--muted-foreground))]">
          {counts.chapters !== null && (
            <span className="flex items-center gap-1">
              <BookCopy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {counts.chapters} {counts.chapters === 1 ? 'chapter' : 'chapters'}
            </span>
          )}
          {counts.characters !== null && (
            <span className="flex items-center gap-1">
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {counts.characters} {counts.characters === 1 ? 'character' : 'characters'}
            </span>
          )}
        </p>
      )}

      {/*
        Where this book was left. Shown only for a world being read that has a
        real position — not for a draft, and not for a reader who asked to see
        all chapters, which is not a place in the book.
      */}
      {progress && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--muted-foreground))]">
            <BookMarked className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Chapter {progress.chapter} of {progress.total}</span>
          </div>
          <div
            className="h-1 w-full overflow-hidden rounded-full bg-[hsl(var(--muted))]"
            role="progressbar"
            aria-label={`Reading progress: chapter ${progress.chapter} of ${progress.total}`}
            aria-valuenow={progress.chapter}
            aria-valuemin={0}
            aria-valuemax={progress.total}
          >
            <div
              className="h-full rounded-full bg-[hsl(var(--ring))]"
              style={{ width: `${Math.min(100, (progress.chapter / progress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${world.name}"?`}
        description="This will permanently delete the world and all its data. This cannot be undone."
        onConfirm={doDelete}
      />
      <div onClick={(e) => e.stopPropagation()}>
        <StartSequelDialog
          open={sequelOpen}
          onOpenChange={setSequelOpen}
          world={world}
          onCreated={(id) => navigate(`/worlds/${id}`)}
        />
        <MakeSeriesDialog open={seriesOpen} onOpenChange={setSeriesOpen} book={world} />
        <JoinSeriesDialog open={joinOpen} onOpenChange={setJoinOpen} book={world} />
      </div>
    </div>
  )
}
