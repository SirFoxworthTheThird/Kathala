import { useEffect, useMemo, useState } from 'react'
import { Copy, Check, Download } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { compileManuscript, exportExtent, type BuiltManuscript, type CompileFormat } from '@/lib/manuscriptCompile'
import { compileDocx, compileEpub, roundedWordCount } from '@/lib/manuscriptExport'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { readSubmissionDetails, keepSubmissionDetails, type SubmissionDetails } from '@/lib/submissionDetails'
import { freshSentDraftName, openBookDraft, saveBookDraft, useLatestSentBack, wentDraftOf } from '@/db/hooks/useBookDrafts'
import { useProseNotes } from '@/db/hooks/useProseNotes'
import { useEditSuggestions } from '@/db/hooks/useEditImport'
import { declinedName, markedPlan, shapeSaid, tallyLine, tallyNote } from '@/lib/markedDocx'
import type { DraftBook } from '@/lib/bookDraft'
import { Field } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { EventStatus } from '@/types'
import { plural } from '@/lib/plural'
import { manuscriptFileName } from '@/lib/manuscriptFileName'
import { downloadBlob } from '@/lib/download'
import { exportableCover } from '@/lib/coverImage'
import { CHAPTER_HEADING_STYLES, headingExample, type ChapterHeadingStyle } from '@/lib/chapterHeading'
import { TRIM_SIZES } from '@/lib/pdfLayout'

type ExportFormat = CompileFormat | 'docx' | 'epub' | 'pdf'

const FORMATS: { id: ExportFormat; label: string; ext: string; mime: string; binary?: boolean }[] = [
  { id: 'markdown', label: 'Markdown', ext: 'md', mime: 'text/markdown' },
  { id: 'html', label: 'HTML', ext: 'html', mime: 'text/html' },
  { id: 'text', label: 'Plain text', ext: 'txt', mime: 'text/plain' },
  { id: 'docx', label: 'Word', ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', binary: true },
  { id: 'epub', label: 'EPUB', ext: 'epub', mime: 'application/epub+zip', binary: true },
  { id: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf', binary: true },
]

/** The PDF's three layouts (issue #701): for reading, for a printer, and for an agent. */
const PDF_LAYOUTS = [
  { id: 'reading', label: 'Reading copy' },
  { id: 'print', label: 'Print interior' },
  { id: 'submission', label: 'Submission' },
] as const

export function ExportManuscriptDialog({
  worldId,
  open,
  onOpenChange,
  manuscript,
  title,
  timelineName,
  timelineCount,
  coverUrl,
  chapterHeading = 'ch-title',
  onChapterHeading,
  onOpenChanges,
}: {
  /** Opens Changes, where a change still waiting is decided: offered beside the tally when one is (UX-2-3, D-3). */
  onOpenChanges?: () => void
  /** The book: what the writer's details are remembered against (`submissionDetails`). */
  worldId: string | undefined
  open: boolean
  onOpenChange: (open: boolean) => void
  manuscript: BuiltManuscript
  /** The book's title — the world's name, which is what goes on the page. */
  title: string
  /** Only reaches the file name, and only when there is more than one (N11). */
  timelineName: string | undefined
  timelineCount: number
  /** Resolved URL for the world's cover, whether uploaded or linked. */
  coverUrl?: string
  /** How chapters are headed, remembered on the book: see `chapterHeading`. */
  chapterHeading?: ChapterHeadingStyle
  onChapterHeading?: (style: ChapterHeadingStyle) => void
}) {
  const [format, setFormat] = useState<ExportFormat>('markdown')
  const [chapterTitles, setChapterTitles] = useState(true)
  /*
    Markdown's alone: it is the format that comes back into Kathala, and with
    each scene under its `## Title` an import rebuilds the same chapters and
    scenes. The formats made for readers — Word, EPUB, HTML — keep the break.
  */
  const [sceneTitles, setSceneTitles] = useState(true)
  const [onlyWritten, setOnlyWritten] = useState(true)
  /*
    Which scenes are finished enough to send.

    A threshold rather than tick-boxes, because the five statuses are a
    progression: "revised and final" is one choice, not two, and it keeps
    meaning the same thing if a stage is ever added between them. `none` is the
    default, so an export that nobody configured is the whole written draft, as
    it has always been.
  */
  const [minStatus, setMinStatus] = useState<'none' | EventStatus>('none')
  /*
    The writer's details, and Word's layout: remembered per book, on this
    device (`submissionDetails`), and read again each time the dialog opens.
    The byline's name is the author line of every book format too.
  */
  const [details, setDetails] = useState<SubmissionDetails>(() => readSubmissionDetails(worldId ?? ''))
  useEffect(() => { if (open && worldId) setDetails(readSubmissionDetails(worldId)) }, [open, worldId])
  const change = (patch: Partial<SubmissionDetails>) => setDetails((d) => {
    const next = { ...d, ...patch }
    if (worldId) keepSubmissionDetails(worldId, next)
    return next
  })
  const author = details.name
  // A submission: Word's layout, or the PDF's (D-1), with the same writer's details.
  const submission = (format === 'docx' && details.layout === 'submission') || (format === 'pdf' && details.pdfLayout === 'submission')
  const printInterior = format === 'pdf' && details.pdfLayout === 'print'
  // What the last PDF came to, and anything it could not set (issue #701).
  const [pdfMade, setPdfMade] = useState<string | null>(null)
  /*
    The revision going back marked (round-trip-plan-2.md, T5.4): once an
    editor's file has come back, the changes since it, as tracked changes signed
    with the byline, and that editor's threads with the writer's replies.
  */
  const sentBack = useLatestSentBack(worldId ?? null)
  const notes = useProseNotes(worldId ?? null)
  // The editor's changes still waiting in Changes: undecided, so neither standing nor turned back (UX-2-3, D-3).
  const suggestions = useEditSuggestions(worldId ?? null)
  const waiting = useMemo(() => suggestions.flatMap((x) => (x.eventId && !x.outside && !x.comment
    ? [{ eventId: x.eventId, before: x.before, after: x.after, prefix: x.prefix, suffix: x.suffix }]
    : [])), [suggestions])
  const [sentBackBook, setSentBackBook] = useState<DraftBook | null>(null)
  // And the book as it went to that editor: what tells a change that turns their edit back from new writing (T10.1).
  const [wentBook, setWentBook] = useState<DraftBook | null>(null)
  useEffect(() => {
    let live = true
    setSentBackBook(null)
    setWentBook(null)
    if (open && sentBack) {
      void openBookDraft(sentBack).then((b) => { if (live) setSentBackBook(b) })
      void wentDraftOf(sentBack).then((d) => (d ? openBookDraft(d) : null)).then((b) => { if (live) setWentBook(b) })
    }
    return () => { live = false }
  }, [open, sentBack])
  const [markBack, setMarkBack] = useState(true)
  // And beside the marked file, one with none of it, for the editor to read the revision through (T10.3, D-10).
  const [cleanCopy, setCleanCopy] = useState(true)
  const marking = useMemo(() => (sentBack && sentBackBook
    ? markedPlan({
      sentBack, base: sentBackBook, went: wentBook, notes, author: details.name, now: Date.now(), waiting,
      scenes: manuscript.chapters.flatMap((c) => c.scenes.map((sc) => ({ eventId: sc.eventId, text: sc.text, chapterId: c.id }))),
      chapters: manuscript.chapters.map((c) => ({ id: c.id, number: c.number, title: c.title })),
    })
    : null), [sentBack, sentBackBook, wentBook, notes, details.name, manuscript, waiting])
  const tally = marking?.tally ? tallyLine(sentBack?.editors ?? [], marking.tally) : null
  /*
    And for the cover note, those not taken, each with its scene and words:
    every one not listed stands (round-trip-plan-4.md, T18.1, D-14).
  */
  const note = marking?.tally ? tallyNote(sentBack?.editors ?? [], marking.tally, marking.notTaken, marking.marked.author) : null
  const [tallyCopied, setTallyCopied] = useState(false)
  const [copied, setCopied] = useState(false)
  const [includeCover, setIncludeCover] = useState(true)
  const [coverError, setCoverError] = useState('')
  const [downloading, setDownloading] = useState(false)

  const fmt = FORMATS.find((f) => f.id === format)!
  const fileNameNow = manuscriptFileName({ worldName: title, timelineName, timelineCount, ext: fmt.ext })
  const opts = {
    chapterTitles, chapterHeading, sceneTitles, onlyWritten, title, author, minStatus: minStatus === 'none' ? null : minStatus,
    submission: submission ? { name: details.name, legalName: details.legalName, contact: details.contact, wordCount: details.wordCount, font: details.font, paper: details.paper } : undefined,
  }
  const extent = exportExtent(manuscript, opts)
  async function loadCover() {
    if (!includeCover || !coverUrl || format === 'text' || format === 'pdf' || submission) return undefined
    const response = await fetch(coverUrl)
    if (!response.ok) throw new Error(`Cover request failed (${response.status})`)
    // A WebP, as every Library cover is, goes as a JPEG (UX-2-14).
    return exportableCover(await response.blob())
  }

  function dataUrl(cover: { data: Uint8Array; mimeType: string }): string {
    let binary = ''
    for (const byte of cover.data) binary += String.fromCharCode(byte)
    return `data:${cover.mimeType};base64,${btoa(binary)}`
  }

  async function handleCopy() {
    try {
      setCoverError('')
      const cover = await loadCover()
      const copyOutput = compileManuscript(manuscript, format as CompileFormat, {
        ...opts,
        coverDataUrl: cover ? dataUrl(cover) : undefined,
      })
      await navigator.clipboard.writeText(copyOutput)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch (error) {
      setCoverError(error instanceof Error ? error.message : 'The manuscript could not be copied')
    }
  }

  async function handleDownload() {
    setDownloading(true)
    setCoverError('')
    setPdfMade(null)
    try {
      if (format === 'pdf') {
        // pdf-lib and the fonts, loaded now and only now: they are a PDF's alone.
        const { makePdf } = await import('@/lib/pdfExport')
        const made = await makePdf(manuscript, {
          ...opts,
          kind: details.pdfLayout,
          paper: details.readingPaper,
          trim: details.trim,
          front: { copyright: details.copyright, dedication: details.dedication },
          back: details.about.trim() ? [{ title: 'About the Author', text: details.about }] : [],
        })
        downloadBlob(new Blob([made.data as BlobPart], { type: fmt.mime }), manuscriptFileName({ worldName: title, timelineName, timelineCount, ext: 'pdf' }))
        setPdfMade(`${plural(made.pages, 'page')}.${made.missing ? ` ${made.missing === 1 ? 'One character' : `${made.missing} characters`} no bundled font has ${made.missing === 1 ? 'is' : 'are'} drawn as �.` : ''}`)
        return
      }
      const cover = await loadCover()
      const fileName = manuscriptFileName({ worldName: title, timelineName, timelineCount, ext: fmt.ext })
      /*
        For an editor (R4): a draft of the book saved as the file is made, and
        each scene marked with its place in it, so their changes can come back
        to the right scenes, and edits made with tracking off can be found.
      */
      let forEditing
      if (format === 'docx' && details.forEditing && worldId) {
        const marked = markBack && marking ? marking.marked : undefined
        const draft = await saveBookDraft(worldId, await freshSentDraftName(worldId, fileName, Date.now(), marked ? 'Sent marked' : undefined), Date.now(), { sentAs: fileName })
        const index = new Map((await openBookDraft(draft)).chapters.flatMap((c) => c.scenes).map((s, i) => [s.id, i]))
        forEditing = { draftId: draft.id, worldId, sceneIndex: (id: string) => index.get(id), ...(marked ? { marked } : {}) }
      }
      const exportOpts = { ...opts, cover, coverDataUrl: cover ? dataUrl(cover) : undefined, forEditing }
      const textOutput = fmt.binary ? '' : compileManuscript(manuscript, format as CompileFormat, exportOpts)
      const blob = fmt.binary
      ? new Blob(
          [(format === 'docx' ? compileDocx(manuscript, exportOpts) : compileEpub(manuscript, exportOpts)) as BlobPart],
          { type: fmt.mime },
        )
        : new Blob([textOutput], { type: `${fmt.mime};charset=utf-8` })
      downloadBlob(blob, fileName)
      // The clean copy beside the marked file: the same book, with nothing to read back but what it is (T10.3).
      if (forEditing?.marked && cleanCopy) {
        downloadBlob(new Blob([compileDocx(manuscript, { ...opts, cover, cleanOf: fileName }) as BlobPart], { type: fmt.mime }), cleanName(fileName))
      }
    } catch (error) {
      setCoverError(error instanceof Error ? error.message : 'The cover could not be added')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-w-lg flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>Export manuscript</DialogTitle>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <div>
            <p className="mb-1.5 text-xs font-medium text-[hsl(var(--muted-foreground))]">Format</p>
            {/*
              A grid with hairlines between, rather than one row that clips: at
              390px PDF lay wholly past the edge, and at 320 Word and EPUB did
              too, with no way to swipe to them (UX-2-2). Three across on a
              phone, all six in a row from `sm` up, as before.
            */}
            <div className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--border))] text-xs sm:grid-cols-6">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFormat(f.id)}
                  aria-pressed={format === f.id}
                  className={cn(
                    'min-w-0 px-1 py-1.5 transition-colors pointer-coarse:min-h-11',
                    format === f.id ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]' : 'bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2 text-[hsl(var(--foreground))]">
              <input type="checkbox" checked={chapterTitles} onChange={(e) => setChapterTitles(e.target.checked)} className="accent-[hsl(var(--ring))]" />
              Include chapter titles
            </label>
            {/* Not Markdown's: it keeps "Ch. N — Title", which is what an import reads back. */}
            {chapterTitles && format !== 'markdown' && (
              <Field label="Chapter headings" className="gap-1 pl-6">
                <Select value={chapterHeading} onValueChange={(v) => onChapterHeading?.(v as ChapterHeadingStyle)}>
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CHAPTER_HEADING_STYLES.map((id) => <SelectItem key={id} value={id}>{headingExample(id, manuscript.chapters)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            )}
            {format === 'markdown' && (
              <label className="flex items-center gap-2 text-[hsl(var(--foreground))]">
                <input type="checkbox" checked={sceneTitles} onChange={(e) => setSceneTitles(e.target.checked)} className="accent-[hsl(var(--ring))]" />
                Scene titles as ## headings, so an import gets the same scenes back
              </label>
            )}
            <label className="flex items-center gap-2 text-[hsl(var(--foreground))]">
              <input type="checkbox" checked={onlyWritten} onChange={(e) => setOnlyWritten(e.target.checked)} className="accent-[hsl(var(--ring))]" />
              Only written scenes
            </label>
            <Field label="Scenes to include" className="gap-1 pt-1">
              <Select value={minStatus} onValueChange={(v) => setMinStatus(v as 'none' | EventStatus)}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Every scene</SelectItem>
                  {/*
                    Not "Revised and final only": that contains "Final only"
                    whole, so every lookup by name matches both and the app's
                    own rule is to grep before naming a control.
                  */}
                  <SelectItem value="revised">Revised and final</SelectItem>
                  <SelectItem value="final">Final only</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            <label className="flex items-center gap-2 text-[hsl(var(--foreground))]">
              <input type="checkbox" checked={includeCover && !submission && format !== 'pdf'} disabled={!coverUrl || format === 'text' || format === 'pdf' || submission} onChange={(e) => setIncludeCover(e.target.checked)} className="accent-[hsl(var(--ring))]" />
              Include world cover{format === 'text' ? ' (not supported by plain text)' : submission ? ' (not on a submission)' : format === 'pdf' ? ' (not in a PDF: a cover is made apart)' : ''}
            </label>
          </div>

          {format === 'docx' && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[hsl(var(--muted-foreground))]">Layout</p>
              <div role="group" aria-label="Layout" className="flex overflow-hidden rounded-md border border-[hsl(var(--border))] text-sm">
                {(['book', 'submission'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => change({ layout: l })}
                    aria-pressed={details.layout === l}
                    className={cn(
                      'flex-1 border-l border-[hsl(var(--border))] px-3 py-1.5 transition-colors first:border-l-0',
                      details.layout === l ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]' : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]',
                    )}
                  >
                    {l === 'book' ? 'Book' : 'Submission'}
                  </button>
                ))}
              </div>
              <label className="flex items-start gap-2 text-sm text-[hsl(var(--foreground))]">
                <input type="checkbox" checked={details.forEditing} onChange={(e) => change({ forEditing: e.target.checked })} className="mt-1 accent-[hsl(var(--ring))]" />
                <span>
                  For an editor
                  <span className="block text-xs text-[hsl(var(--muted-foreground))]">
                    Marks each scene, and saves a draft of the book, so that their tracked changes and comments can come back with Bring in edits, whatever the file is called by then.
                  </span>
                </span>
              </label>
              {details.forEditing && sentBack && (
                <label className="ml-6 flex items-start gap-2 text-sm text-[hsl(var(--foreground))]">
                  <input type="checkbox" checked={markBack} onChange={(e) => setMarkBack(e.target.checked)} className="mt-1 accent-[hsl(var(--ring))]" />
                  <span>
                    Show my changes since {sentBack.editors?.length ? `${sentBack.editors.join(' and ')}’s` : 'the editor’s'} file ({sentBack.sentBack})
                    <span className="block text-xs text-[hsl(var(--muted-foreground))]">
                      {marking
                        ? `${plural(marking.changes, 'change')} and ${plural(marking.threads, 'comment thread')}, signed ${marking.marked.author}: what you changed of their version, and their comments with your replies.`
                        : 'Reading what came back…'}
                      {/*
                        Those that put back what they changed go signed apart, so they can tell a choice from an accident (T10.1, D-7).
                        Where what became of their changes is counted, its figure is the one said: one set of figures (T18.1).
                      */}
                      {marking && marking.declined > 0 && (marking.tally
                        ? ` Those that turn an edit of theirs back are signed ${declinedName(marking.marked.author)}.`
                        : ` ${marking.declined === 1 ? '1 of those puts' : `${marking.declined} of those put`} back what they changed, signed ${declinedName(marking.marked.author)}.`)}
                      {/* A chapter put in, a scene break taken out: marked as changes too, so that rejecting every one gives their file's shape (T15). */}
                      {marking?.shape && shapeSaid(marking.shape) && ` ${shapeSaid(marking.shape)}`}
                    </span>
                  </span>
                </label>
              )}
              {/* What became of their changes, for the cover note (T10.2). */}
              {details.forEditing && sentBack && markBack && tally && (
                <div className="ml-12 flex flex-wrap items-center gap-2 text-xs text-[hsl(var(--muted-foreground))]">
                  <span role="status" aria-label="What became of their changes">
                    {tally}
                    {marking && marking.notTaken.length > 0 && ` The copy lists the ${marking.notTaken.length === 1 ? 'one' : marking.notTaken.length} not taken, each with its scene and words.`}
                    {!!marking?.tally?.waiting && ` ${marking.tally.waiting === 1 ? 'The one still waiting goes' : `The ${marking.tally.waiting} still waiting go`} marked as the book has it for now, not signed as declined.`}
                  </span>
                  {!!marking?.tally?.waiting && onOpenChanges && (
                    <Button type="button" size="sm" variant="link" className="h-6 px-1 text-xs" onClick={onOpenChanges}>
                      Decide in Changes
                    </Button>
                  )}
                  <Button
                    type="button" size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs"
                    onClick={() => { void navigator.clipboard.writeText(note ?? tally).then(() => { setTallyCopied(true); setTimeout(() => setTallyCopied(false), 1500) }) }}
                  >
                    {tallyCopied ? <><Check className="h-3 w-3" aria-hidden="true" /> Copied</> : <><Copy className="h-3 w-3" aria-hidden="true" /> Copy for the cover note</>}
                  </Button>
                </div>
              )}
              {details.forEditing && sentBack && markBack && (
                <label className="ml-6 flex items-start gap-2 text-sm text-[hsl(var(--foreground))]">
                  <input type="checkbox" checked={cleanCopy} onChange={(e) => setCleanCopy(e.target.checked)} className="mt-1 accent-[hsl(var(--ring))]" />
                  <span>
                    And a clean copy to read
                    <span className="block text-xs text-[hsl(var(--muted-foreground))]">
                      A second file, {cleanName(fileNameNow)}, with every change made and no marks or comments: for reading the revision straight through. Their changes go in the marked file; Bring in edits refuses this one.
                    </span>
                  </span>
                </label>
              )}
              {submission && (
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Standard manuscript format, for an agent or an editor: double-spaced, a running header with your surname, the title and the page, and a title page with your contact details and the word count.
                </p>
              )}
            </div>
          )}

          {format === 'pdf' && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[hsl(var(--muted-foreground))]">Layout</p>
              <div role="group" aria-label="Layout" className="flex overflow-hidden rounded-md border border-[hsl(var(--border))] text-sm">
                {PDF_LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => change({ pdfLayout: l.id })}
                    aria-pressed={details.pdfLayout === l.id}
                    className={cn(
                      'flex-1 border-l border-[hsl(var(--border))] px-3 py-1.5 transition-colors first:border-l-0',
                      details.pdfLayout === l.id ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]' : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.4)]',
                    )}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              {details.pdfLayout === 'reading' && (
                <>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    The book to read or print at home: a title page, each chapter on a new page, page numbers.
                  </p>
                  <Field label="Paper" className="gap-1">
                    <Select value={details.readingPaper} onValueChange={(v) => change({ readingPaper: v as SubmissionDetails['readingPaper'] })}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="a4">A4</SelectItem>
                        <SelectItem value="letter">US Letter</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </>
              )}
              {printInterior && (
                <>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    The inside of a printed book, for a print-on-demand service: the trim size, the wider margin at the spine, the author over left pages and the title over right ones, and each chapter on a right-hand page. Every font is in the file. The cover is made apart.
                  </p>
                  <Field label="Trim size" className="gap-1">
                    <Select value={details.trim} onValueChange={(v) => change({ trim: v })}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {TRIM_SIZES.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Copyright page (optional)" className="gap-1">
                    <Textarea rows={2} value={details.copyright} onChange={(e) => change({ copyright: e.target.value })} placeholder={`© ${new Date().getFullYear()} ${details.name.trim() || 'Your name'}. All rights reserved.`} />
                  </Field>
                  <Field label="Dedication (optional)" className="gap-1">
                    <Textarea rows={2} value={details.dedication} onChange={(e) => change({ dedication: e.target.value })} />
                  </Field>
                  <Field label="About the Author page (optional)" className="gap-1">
                    <Textarea rows={2} value={details.about} onChange={(e) => change({ about: e.target.value })} placeholder="At the back of the book, on a page of its own" />
                  </Field>
                </>
              )}
              {submission && (
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Standard manuscript format, as the Word submission has it: double-spaced, a running header with your surname, the title and the page, and a title page with your contact details and the word count.
                </p>
              )}
            </div>
          )}

          {fmt.binary && (
            <div className="space-y-2">
              <Field label={submission ? 'Name on the byline' : 'Author (optional)'} className="gap-1">
                <Input value={details.name} onChange={(e) => change({ name: e.target.value })} placeholder="Author name" className="h-9" />
              </Field>
              {submission && (
                <>
                  <Field label="Legal name, if not the byline’s" className="gap-1">
                    <Input value={details.legalName} onChange={(e) => change({ legalName: e.target.value })} className="h-9" />
                  </Field>
                  <Field label="Contact details" className="gap-1">
                    <Textarea rows={3} value={details.contact} onChange={(e) => change({ contact: e.target.value })} placeholder={'Address, email, telephone: a line each'} />
                  </Field>
                  <p className="text-[11px] text-[hsl(var(--muted-foreground))]">Your name is put above these lines.</p>
                  <Field label="Word count on the title page" className="gap-1">
                    <Input value={details.wordCount} onChange={(e) => change({ wordCount: e.target.value })} placeholder={roundedWordCount(extent.words)} className="h-9" />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Font" className="gap-1">
                      <Select value={details.font} onValueChange={(v) => change({ font: v as SubmissionDetails['font'] })}>
                        <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="times">Times New Roman</SelectItem>
                          <SelectItem value="courier">Courier New</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="Paper" className="gap-1">
                      <Select value={details.paper} onValueChange={(v) => change({ paper: v as SubmissionDetails['paper'] })}>
                        <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="letter">US Letter</SelectItem>
                          <SelectItem value="a4">A4</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                </>
              )}
              <p className="text-[10px] text-[hsl(var(--muted-foreground))]">
                Kept on this device for this book, for the next export. It goes into the file you download and nowhere else — not into the book’s backups.
              </p>
            </div>
          )}
        </div>

        <div className="mt-4 shrink-0 space-y-2 border-t border-[hsl(var(--border))] pt-3">
          {/*
            What this export contains, not what the book contains.

            These were the whole manuscript's totals, which was true while the
            only option was "only written scenes" and would have become a lie
            the moment a status threshold could drop written ones — the figure
            beside the button describing a different document from the one the
            button produces.
          */}
          <div data-export-extent
            className="flex items-center justify-between rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--muted)/0.4)] px-3 py-2 text-xs text-[hsl(var(--muted-foreground))]">
            <span>{plural(extent.words, 'word')}</span>
            <span>{plural(extent.scenes, 'scene')}</span>
          </div>

          {submission && !details.name.trim() && <p className="text-xs text-[hsl(var(--muted-foreground))]">A submission needs the name on its byline.</p>}
          {/* Beside the button that was pressed: it sat under the cover box, far up a long dialog (UX-2-14). */}
          {coverError && <p role="alert" className="text-xs text-[hsl(var(--error-ink))]">{coverError}</p>}
          {pdfMade && <p role="status" className="text-xs text-[hsl(var(--muted-foreground))]">Saved the PDF: {pdfMade}</p>}
          <div className="flex gap-2">
            {!fmt.binary && (
              <Button variant="outline" className="flex-1 gap-2" onClick={handleCopy}>
                {copied ? <><Check className="h-4 w-4 text-green-400" /> Copied!</> : <><Copy className="h-4 w-4" /> Copy</>}
              </Button>
            )}
            <Button className="flex-1 gap-2" onClick={handleDownload} disabled={downloading || (submission && !details.name.trim())}>
              <Download className="h-4 w-4" /> {downloading ? 'Preparing…' : `Download .${fmt.ext}`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** The clean copy's name: the marked file's, with -clean before its extension (T10.3). */
function cleanName(fileName: string): string {
  return fileName.replace(/(\.[^.]+)?$/, (ext) => `-clean${ext}`)
}
