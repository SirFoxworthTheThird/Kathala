import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Library, LogOut, Plus, Trash2, Unlink } from 'lucide-react'
import type { World } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { addBook, deleteSeries, dissolveSeries, leaveSeries, makeSeries, useSeriesBooks } from '@/db/hooks/useSeries'
import { exportSeries } from '@/lib/exportImport'

/*
  A series on the shelf (issue #698): one card for the series, its books in
  reading order inside it. A book of a series is not a card of its own as well:
  two cards for one book is one book in two places.
*/

/** Make a series of a book: its cast, items, places and maps, factions and lore become the series'. */
export function MakeSeriesDialog({ open, onOpenChange, book }: { open: boolean; onOpenChange: (open: boolean) => void; book: World }) {
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await makeSeries(book.id, name.trim() || `${book.name} series`)
      setName('')
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The series could not be made.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Make a series</DialogTitle>
          <DialogDescription>
            “{book.name}” becomes the first book of a series. Its cast, items, places and maps, factions and lore become
            the series’ own, shared by every book you add to it: a change made in one book is in all of them. Its chapters,
            scenes and prose stay its own.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="series-name">Series name</Label>
            <Input id="series-name" placeholder={`${book.name} series`} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Making…' : 'Make the series'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function AddBookDialog({ open, onOpenChange, series, next, onAdded }: {
  open: boolean; onOpenChange: (open: boolean) => void; series: World; next: number; onAdded: (id: string) => void
}) {
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const book = await addBook(series.id, name.trim() || `Book ${next}`)
      setName('')
      onOpenChange(false)
      onAdded(book.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The book could not be added.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add book {next} to {series.name}</DialogTitle>
          <DialogDescription>A new book, after the others, with the series’ cast, places and lore from its first page.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="book-name">Title</Label>
            <Input id="book-name" placeholder={`Book ${next}`} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add the book'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function SeriesCard({ series }: { series: World }) {
  const navigate = useNavigate()
  const books = useSeriesBooks(series.id)
  const [adding, setAdding] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [leaving, setLeaving] = useState<World | null>(null)
  const [dissolving, setDissolving] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const next = books.length + 1
  const titles = books.map((b) => `“${b.name}”`).join(', ')

  return (
    <section
      aria-label={`Series: ${series.name}`}
      className="group relative flex flex-col gap-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[hsl(var(--muted))]">
            <Library className="h-4 w-4 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-semibold text-[hsl(var(--foreground))]">{series.name}</h3>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">Series · {books.length} {books.length === 1 ? 'book' : 'books'}</p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => setConfirmOpen(true)}
          title="Delete series"
          aria-label={`Delete the series ${series.name}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      <ol className="flex flex-col gap-1">
        {books.map((book, k) => (
          <li key={book.id} className="group/book flex items-center gap-1">
            <button
              type="button"
              onClick={() => navigate(`/worlds/${book.id}`)}
              className="flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[hsl(var(--accent))]"
            >
              <span className="tabular-nums text-xs text-[hsl(var(--muted-foreground))]">{k + 1}.</span>
              <span className="truncate text-[hsl(var(--foreground))]">{book.name}</span>
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0 opacity-0 transition-opacity group-hover/book:opacity-100 focus-visible:opacity-100 pointer-coarse:h-11 pointer-coarse:w-11"
              title="Take out of the series"
              aria-label={`Take ${book.name} out of the series`}
              onClick={() => setLeaving(book)}
            >
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
          <Plus className="h-3.5 w-3.5" />
          Add a book
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDissolving(true)}>
          <Unlink className="h-3.5 w-3.5" />
          Dissolve series
        </Button>
        {/* The series whole, in one file: its bible, every book and every image (part 5). */}
        <Button
          variant="outline"
          size="sm"
          disabled={exporting}
          onClick={async () => {
            setExporting(true)
            setExportError(null)
            try {
              await exportSeries(series.id)
            } catch (err) {
              setExportError(err instanceof Error ? err.message : 'The series could not be exported.')
            } finally {
              setExporting(false)
            }
          }}
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? 'Exporting…' : 'Export series'}
        </Button>
      </div>
      {exportError && <p className="text-xs text-red-400" role="alert">{exportError}</p>}

      <AddBookDialog open={adding} onOpenChange={setAdding} series={series} next={next} onAdded={(id) => navigate(`/worlds/${id}`)} />
      <ConfirmDialog
        open={leaving !== null}
        onOpenChange={(v) => { if (!v) setLeaving(null) }}
        title={`Take “${leaving?.name ?? ''}” out of the series?`}
        description={`It becomes a book on its own, with its own copy of the cast, items, places and maps, factions and lore it shares now. From then on a change to its copy is not made in ${series.name}, and a change in ${series.name} is not made in it. What is kept to it goes with it. The other books stay in the series. It can join a series again later.`}
        confirmLabel="Take it out"
        destructive={false}
        onConfirm={() => { if (leaving) void leaveSeries(leaving.id) }}
      />
      <ConfirmDialog
        open={dissolving}
        onOpenChange={setDissolving}
        title={`Dissolve the series "${series.name}"?`}
        description={`Each of its books, ${titles || 'none yet'}, becomes a book on its own with its own copy of the cast, items, places and maps, factions and lore they share now, and the series is removed. Nothing in the books is lost; they just stop sharing.`}
        confirmLabel="Dissolve"
        destructive={false}
        onConfirm={() => void dissolveSeries(series.id)}
      />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete the series "${series.name}"?`}
        description={`This permanently deletes ${books.length ? `its ${books.length === 1 ? 'book' : `${books.length} books`}, ${titles}, and ` : ''}the cast, places and lore they share. This cannot be undone.`}
        onConfirm={() => deleteSeries(series.id)}
      />
    </section>
  )
}

/**
 * A series' file brought in over the series it is a copy of (part 5): merge,
 * which keeps what was written here since and takes what the file adds,
 * deletions included; or replace, which makes the series the file's.
 */
export function SeriesImportDialog({
  name,
  open,
  onCancel,
  onChoose,
}: {
  name: string
  open: boolean
  onCancel: () => void
  onChoose: (mode: 'merge' | 'replace') => void
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onCancel() }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{`Bring in “${name}”?`}</DialogTitle>
          <DialogDescription>
            This file is a copy of a series you already have. <strong>Merge</strong> keeps what you have written here since,
            takes what the file adds or changed later, and deletes here what was deleted there, in the shared cast and in
            each book. <strong>Replace</strong> makes the series the file’s: its books, cast and world as they were saved,
            and a book only here is deleted. Your other worlds are untouched either way.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button variant="destructive" onClick={() => onChoose('replace')}>Replace</Button>
          <Button onClick={() => onChoose('merge')}>Merge</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
