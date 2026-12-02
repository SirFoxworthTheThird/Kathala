import { useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { FileText, Image as ImageIcon, Link2, Quote, Trash2, Pencil, X, Globe } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useBlobUrlState } from '@/db/hooks/useBlobs'
import { attachResearch, deleteResearchItem, detachResearch, giveResearchFile, updateResearchItem } from '@/db/hooks/useResearch'
import { formatBytes, isAttached, isImage, isLoose, isPdf } from '@/lib/research'
import type { ResearchItem, ResearchLink } from '@/types'
import { useAppStore } from '@/store'
import { useUndoAction } from '@/features/history'
import { keepFocus, rowSuccessor } from '@/lib/keepFocus'
import { TARGET_WORDS, type ResearchTargetOption } from './useResearchNames'

/*
  One research item (issue #700): what it is, its note, what it is attached
  to, and the means to open, change, attach and delete it.
*/

export function kindWord(item: ResearchItem): string {
  if (item.kind === 'link') return 'Link'
  if (item.kind === 'clip') return 'Clipping'
  return isImage(item.mimeType) ? 'Image' : isPdf(item.mimeType) ? 'PDF' : 'File'
}

function KindIcon({ item }: { item: ResearchItem }) {
  const cls = 'h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]'
  if (item.kind === 'link') return <Link2 className={cls} aria-hidden="true" />
  if (item.kind === 'clip') return <Quote className={cls} aria-hidden="true" />
  return isImage(item.mimeType) ? <ImageIcon className={cls} aria-hidden="true" /> : <FileText className={cls} aria-hidden="true" />
}

/**
 * A file's thumbnail, or why there is none. A file this copy does not have can
 * be given back from here (UX-4-19), keeping the item's note and attachments.
 */
function Thumb({ item }: { item: ResearchItem }) {
  const { url, missing } = useBlobUrlState(item.kind === 'file' ? item.blobId ?? null : null)
  const input = useRef<HTMLInputElement>(null)
  const pushToast = useAppStore((s) => s.pushToast)
  if (item.kind !== 'file') return null
  if (missing) return (
    <span className="flex flex-wrap items-center gap-2 text-[11px] italic text-[hsl(var(--muted-foreground))]">
      File not in this copy
      <Button size="sm" variant="outline" className="h-6 text-[11px] not-italic pointer-coarse:h-11"
        aria-label={`Choose the file for “${item.title}”…`} onClick={() => input.current?.click()}>Choose the file…</Button>
      <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" tabIndex={-1} aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) giveResearchFile(item.id, file).catch((err) => pushToast({ message: err instanceof Error ? err.message : String(err) }))
        }} />
    </span>
  )
  if (!isImage(item.mimeType) || !url) return null
  return <img src={url} alt="" className="h-16 w-24 shrink-0 rounded border border-[hsl(var(--border))] object-cover" />
}

/*
  A chip's ✕, a finger's size on touch (UX-4-15): it was 12px. The chips wrap
  with 6px between them, so a 44px overlay would reach the next chip; the
  button itself grows to 32 instead, which the chip's padding holds.
*/
const CHIP_X = 'inline-flex items-center justify-center rounded-full pointer-coarse:-my-1.5 pointer-coarse:h-8 pointer-coarse:w-8'

export function ResearchCard({ item, targets, label, onOpen, here }: {
  item: ResearchItem
  /** Everything it may be attached to, in this book. */
  targets: ResearchTargetOption[]
  label: (l: ResearchLink) => string | undefined
  onOpen: (item: ResearchItem) => void
  /** The record a panel shows it on: not repeated among its attachments, and the one *Take off* means. */
  here?: ResearchLink
}) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(item.title)
  const [note, setNote] = useState(item.note)
  const [confirm, setConfirm] = useState(false)
  const pushToast = useAppStore((s) => s.pushToast)
  // The book open's undo, as the top bar's and Ctrl+Z are: in a series the item's own world is the series'.
  const { worldId: bookId } = useParams<{ worldId: string }>()
  const undo = useUndoAction(bookId ?? null)
  const hereName = here ? label(here) : undefined

  /*
    UX-4-18: *Take off* was a bare button, three of them in a panel, none saying
    which; and it said nothing when it had. Its name says what it takes off, and
    where from, keeping its visible words first, and it says it did with an Undo,
    as a delete does. UX-4-11: the card goes from this panel, and focus with it;
    it goes to the next card's Take off, else to Add research.
  */
  function takeOff(from: HTMLElement) {
    if (!here) return
    const next = rowSuccessor(from, 'article', '[data-take-off]')
    void detachResearch(item.id, here).then(() => {
      pushToast({ message: `Took “${item.title}” off ${hereName ?? 'this'}`, actionLabel: 'Undo', onAction: () => { void undo() } })
    })
    keepFocus(from, () => next ?? document.querySelector('[data-add-research]'))
  }

  /** After a delete, focus goes to the next card's delete, else to Add research, not to <body> (UX-4-11). */
  function afterDelete() {
    const trash = document.querySelector(`[data-research-delete="${CSS.escape(item.id)}"]`)
    const next = trash ? rowSuccessor(trash, 'article', '[data-research-delete]') : null
    // Once the confirm has closed and handed focus back to the trash button, which then goes.
    setTimeout(() => keepFocus(trash, () => next ?? document.querySelector('[data-add-research]')), 0)
  }
  const [error, setError] = useState<string | null>(null)
  const shownOn = item.attachedTo.filter((l) => !(here && l.kind === here.kind && l.id === here.id)).map((l) => ({ l, name: label(l) })).filter((x) => !!x.name)
  const attachable = targets.filter((t) => !isAttached(item, t))

  async function save() {
    try {
      await updateResearchItem(item.id, { title: title.trim() || item.title, note })
      setEditing(false)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <article aria-label={`Research: ${item.title}`} className="flex gap-3 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
      <KindIcon item={item} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <button type="button" className="text-left text-sm font-medium hover:underline pointer-coarse:min-h-11" onClick={() => onOpen(item)}
            aria-label={`Open ${item.title}`} disabled={item.kind === 'clip'}>
            {item.title}
          </button>
          <span className="text-[11px] text-[hsl(var(--muted-foreground))]">
            {kindWord(item)}{item.size ? ` · ${formatBytes(item.size)}` : ''}{item.kind === 'link' && item.url ? ` · ${new URL(item.url).hostname}` : ''}
          </span>
        </div>
        {/* Beside a record its pictures are on the mood board above: not again here. */}
        {!(here && item.kind === 'file' && isImage(item.mimeType)) && <Thumb item={item} />}
        {item.kind === 'clip' && (
          <blockquote className="whitespace-pre-wrap border-l-2 border-[hsl(var(--border))] pl-2 text-xs">
            {item.text}
            {item.source && <footer className="mt-1 text-[11px] text-[hsl(var(--muted-foreground))]">— {item.source}</footer>}
          </blockquote>
        )}
        {editing ? (
          <div className="flex flex-col gap-2">
            <Field label="Title"><Input className="h-8 text-xs" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Research note"><Textarea className="min-h-[3rem] text-xs" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            {error && <p role="alert" className="text-xs text-[hsl(var(--error-ink))]">{error}</p>}
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void save()}>Save</Button>
              <Button size="sm" variant="outline" onClick={() => { setEditing(false); setTitle(item.title); setNote(item.note) }}>Cancel</Button>
            </div>
          </div>
        ) : item.note ? (
          <p className="whitespace-pre-wrap text-xs text-[hsl(var(--muted-foreground))]">{item.note}</p>
        ) : null}
        <ul aria-label="Attached to" className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {item.toWorld && (
            <li className="flex items-center gap-1 rounded-full border border-[hsl(var(--border))] px-2 py-0.5">
              <Globe className="h-3 w-3" aria-hidden="true" /> The world
              <button type="button" className={CHIP_X} aria-label={`Take ${item.title} off the world`} onClick={() => void updateResearchItem(item.id, { toWorld: false })}><X className="h-3 w-3" aria-hidden="true" /></button>
            </li>
          )}
          {shownOn.map(({ l, name }) => (
            <li key={`${l.kind}:${l.id}`} className="flex items-center gap-1 rounded-full border border-[hsl(var(--border))] px-2 py-0.5">
              <span className="text-[hsl(var(--muted-foreground))]">{TARGET_WORDS[l.kind]}:</span> {name}
              <button type="button" className={CHIP_X} aria-label={`Take ${item.title} off ${name}`} onClick={() => void detachResearch(item.id, l)}><X className="h-3 w-3" aria-hidden="true" /></button>
            </li>
          ))}
          {isLoose(item) && <li className="italic text-[hsl(var(--muted-foreground))]">Attached to nothing</li>}
        </ul>
        <div className="flex flex-wrap items-center gap-1">
          <div className="w-44">
            <Select value="" onValueChange={(v) => {
              if (v === 'world') void updateResearchItem(item.id, { toWorld: true })
              else { const t = attachable.find((x) => `${x.kind}:${x.id}` === v); if (t) void attachResearch(item.id, { kind: t.kind, id: t.id }) }
            }}>
              <SelectTrigger className="h-7 text-xs" aria-label={`Attach to… (${item.title})`}><SelectValue placeholder="Attach to…" /></SelectTrigger>
              {/* A filter: 186 scenes, places, characters and items in Dracula, with none to find one by (UX-3-12). */}
              <SelectContent filterPlaceholder="Filter scenes, places, characters…" emptyLabel="Nothing matches">
                {!item.toWorld && <SelectItem value="world" className="text-xs">The world as a whole</SelectItem>}
                {attachable.map((t) => <SelectItem key={`${t.kind}:${t.id}`} value={`${t.kind}:${t.id}`} className="text-xs">{`${TARGET_WORDS[t.kind]}: ${t.label}`}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex">
            {here && (
              <Button size="sm" variant="ghost" className="h-7 text-xs pointer-coarse:h-11" data-take-off
                aria-label={`Take off “${item.title}” from ${hereName ?? 'here'}`} onClick={(e) => takeOff(e.currentTarget)}>Take off</Button>
            )}
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0 pointer-coarse:h-11 pointer-coarse:w-11" aria-label={`Edit research ${item.title}`} onClick={() => setEditing(true)}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0 pointer-coarse:h-11 pointer-coarse:w-11" data-research-delete={item.id} aria-label={`Delete research ${item.title}`} onClick={() => setConfirm(true)}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={`Delete “${item.title}”?`}
        description={item.kind === 'file' ? 'Its file goes with it. Undo brings both back.' : 'Undo brings it back.'}
        confirmLabel="Delete research" onConfirm={() => { void deleteResearchItem(item.id); afterDelete() }} />
    </article>
  )
}
