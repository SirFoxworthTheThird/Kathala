import { useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookMarked, Download, Image as ImageIcon, Library, LogOut, Pencil, Plus, Trash2, Unlink, Upload } from 'lucide-react'
import type { World } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FieldName } from '@/components/ui/field'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PortraitImage } from '@/components/PortraitImage'
import { LinkImageButton } from '@/components/LinkImageButton'
import { db } from '@/db/database'
import { storeBlob } from '@/db/hooks/useBlobs'
import { useReadingProgress } from '@/db/hooks/useReading'
import { updateWorld } from '@/db/hooks/useWorlds'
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

/** Edit a series' name, description, and cover image. */
function EditSeriesDialog({ open, onOpenChange, series }: { open: boolean; onOpenChange: (open: boolean) => void; series: World }) {
  const [name, setName] = useState(series.name)
  const [description, setDescription] = useState(series.description)
  const [coverImageId, setCoverImageId] = useState<string | null>(series.coverImageId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const coverGroupId = useId()
  // Track blobs staged during this edit session so cancelling leaves no orphan rows in `db.blobs`.
  const stagedBlobsRef = useRef<string[]>([])

  function discardStaged(keepId: string | null = null) {
    const unused = stagedBlobsRef.current.filter((id) => id !== keepId)
    stagedBlobsRef.current = []
    if (unused.length > 0) void db.blobs.bulkDelete(unused)
  }

  function handleOpenChange(next: boolean) {
    if (!next) discardStaged(null)
    onOpenChange(next)
  }

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const blob = await storeBlob(series.id, file)
      stagedBlobsRef.current.push(blob.id)
      setCoverImageId(blob.id)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cover image could not be stored.')
    } finally {
      e.target.value = ''
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Series name is required.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await updateWorld(series.id, {
        name: trimmed,
        description: description.trim(),
        coverImageId,
      })
      discardStaged(coverImageId)
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The series could not be updated.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit series</DialogTitle>
          <DialogDescription>
            Update the title, summary, or cover art shown on the shelf for this series.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`edit-series-name-${series.id}`}>Series name</Label>
            <Input
              id={`edit-series-name-${series.id}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`edit-series-desc-${series.id}`}>Description</Label>
            <textarea
              id={`edit-series-desc-${series.id}`}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="A brief summary of the series…"
              className="w-full resize-none rounded-md border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 py-2 text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[hsl(var(--ring))]"
            />
          </div>
          <div role="group" aria-labelledby={coverGroupId} className="flex flex-col gap-1.5">
            <FieldName id={coverGroupId}>Cover image</FieldName>
            <div className="flex items-center gap-4">
              <PortraitImage
                imageId={coverImageId}
                alt={name ? `${name} cover` : 'Series cover'}
                className="h-24 w-36 shrink-0 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--muted))] object-contain"
                fallbackClassName="h-24 w-36 shrink-0 rounded-md border border-[hsl(var(--border))]"
                fallbackIcon={ImageIcon}
              />
              <div className="flex flex-col items-start gap-2">
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1.5 text-xs text-[hsl(var(--foreground))] transition-colors hover:bg-[hsl(var(--accent))] focus-within:ring-2 focus-within:ring-[hsl(var(--ring))]">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={handleCoverUpload}
                      aria-label="Upload series cover image"
                    />
                  </label>
                  <LinkImageButton
                    worldId={series.id}
                    onLinked={(blobId) => {
                      stagedBlobsRef.current.push(blobId)
                      setCoverImageId(blobId)
                    }}
                    triggerClassName="rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-2 text-[hsl(var(--foreground))] transition-colors hover:bg-[hsl(var(--accent))]"
                    triggerAriaLabel="Link series cover image by URL"
                  />
                </div>
                {coverImageId && (
                  <button
                    type="button"
                    onClick={() => setCoverImageId(null)}
                    className="inline-flex items-center gap-1 text-xs text-[hsl(var(--muted-foreground))] transition-colors hover:text-destructive"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" /> Remove cover
                  </button>
                )}
              </div>
            </div>
          </div>
          {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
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

function SeriesBookRow({
  book,
  index,
  isReading,
  onOpen,
  onLeave,
}: {
  book: World
  index: number
  isReading: boolean
  onOpen: () => void
  onLeave: () => void
}) {
  const progress = useReadingProgress(book.id)
  return (
    <li className="group/book flex items-center gap-1">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[hsl(var(--accent))]"
      >
        <span className="tabular-nums text-xs text-[hsl(var(--muted-foreground))]">{index + 1}.</span>
        <span className="min-w-0 flex-1 truncate text-[hsl(var(--foreground))]">{book.name}</span>
        {progress && (
          <span
            className="inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-[hsl(var(--muted-foreground))]"
            aria-label={`Chapter ${progress.chapter} of ${progress.total}`}
          >
            <BookMarked className="h-3 w-3 shrink-0" aria-hidden="true" />
            Ch. {progress.chapter}/{progress.total}
          </span>
        )}
      </button>
      {!isReading && (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 opacity-0 transition-opacity group-hover/book:opacity-100 focus-visible:opacity-100 pointer-coarse:h-11 pointer-coarse:w-11"
          title="Take out of the series"
          aria-label={`Take ${book.name} out of the series`}
          onClick={onLeave}
        >
          <LogOut className="h-3.5 w-3.5" />
        </Button>
      )}
    </li>
  )
}

export function SeriesCard({ series }: { series: World }) {
  const navigate = useNavigate()
  const books = useSeriesBooks(series.id)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [leaving, setLeaving] = useState<World | null>(null)
  const [dissolving, setDissolving] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const next = books.length + 1
  const titles = books.map((b) => `“${b.name}”`).join(', ')
  const isReading = !!series.readingMode || (books.length > 0 && books.every((b) => !!b.readingMode))

  return (
    <section
      aria-label={`Series: ${series.name}`}
      className="group relative flex flex-col gap-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5"
    >
      <div className="flex items-start gap-3">
        <PortraitImage
          imageId={series.coverImageId}
          alt=""
          className="h-9 w-9 shrink-0 rounded-md bg-[hsl(var(--muted))] object-contain"
          fallbackClassName="h-9 w-9 shrink-0 rounded-md"
          fallbackIcon={Library}
        />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-[hsl(var(--foreground))]">{series.name}</h3>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Series · {books.length} {books.length === 1 ? 'book' : 'books'}</p>
        </div>

        {/* Overlaid at the corner like `WorldCard` so invisible hover actions never shrink or truncate the title. */}
        <div className="absolute right-3 top-3 flex items-center gap-1 rounded-md bg-[hsl(var(--card)/0.92)] opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100 max-[1024px]:opacity-100">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setEditing(true)}
            title="Edit series"
            aria-label={`Edit the series ${series.name}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 hover:text-red-400"
            onClick={() => setConfirmOpen(true)}
            title="Delete series"
            aria-label={`Delete the series ${series.name}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {series.description && (
        <p className="line-clamp-2 text-xs text-[hsl(var(--muted-foreground))]">{series.description}</p>
      )}

      <ol className="flex flex-col gap-1">
        {books.map((book, k) => (
          <SeriesBookRow
            key={book.id}
            book={book}
            index={k}
            isReading={isReading}
            onOpen={() => navigate(`/worlds/${book.id}`)}
            onLeave={() => setLeaving(book)}
          />
        ))}
      </ol>

      {!isReading && (
        <>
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
        </>
      )}

      {editing && <EditSeriesDialog open onOpenChange={setEditing} series={series} />}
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
