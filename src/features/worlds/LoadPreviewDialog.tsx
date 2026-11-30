import { momentSaid } from '@/lib/when'
import { useState } from 'react'
import { AlertTriangle, GitMerge, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { fieldLabel, valueInWords } from '@/lib/valueWords'
import type { ConflictPreference, MergePreview, PreviewConflict } from './cloudSyncHelpers'

interface Props {
  preview: MergePreview
  /** The series the folder's file is, for a book of one (#698): it comes in whole. */
  seriesName?: string
  /** Asks first (UX-6-4): the panel's confirm says what it replaces. */
  onReplace: () => void
  onMerge:   (prefer: ConflictPreference) => void
  onCancel:  () => void
  isApplying: boolean
}

function ConflictList({ conflicts, prefer }: { conflicts: PreviewConflict[]; prefer: ConflictPreference }) {
  // Only the first few: the point is to show what kind of disagreement this is,
  // not to make someone read a hundred of them in a modal.
  const shown = conflicts.slice(0, 4)
  const rest = conflicts.length - shown.length

  return (
    <div className="space-y-2">
      {shown.map((c) =>
        c.fields.map((f) => {
          // Which side this preference will actually take, so the highlight
          // matches what pressing Merge does rather than what the default did.
          const takingIncoming = prefer === 'incoming' || (prefer === 'newer' && f.kept === 'incoming')
          return (
            <div key={`${c.id}-${f.field}`} className="rounded border border-[hsl(var(--border))] p-2 text-[11px]">
              <p className="font-medium text-[hsl(var(--foreground))]">
                {c.entity}{c.label ? ` · ${c.label}` : ''} — {fieldLabel(f.field)}
              </p>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <div className={takingIncoming ? 'opacity-50' : ''}>
                  <p className="text-[10px] uppercase tracking-wide text-[hsl(var(--muted-foreground))]">
                    Yours{takingIncoming ? '' : ' · kept'}
                  </p>
                  <p className="break-words text-[hsl(var(--foreground))]">{valueInWords(f.local)}</p>
                </div>
                <div className={takingIncoming ? '' : 'opacity-50'}>
                  <p className="text-[10px] uppercase tracking-wide text-[hsl(var(--muted-foreground))]">
                    Theirs{takingIncoming ? ' · kept' : ''}
                  </p>
                  <p className="break-words text-[hsl(var(--foreground))]">{valueInWords(f.incoming)}</p>
                </div>
              </div>
            </div>
          )
        }))}
      {rest > 0 && (
        <p className="text-[10px] text-[hsl(var(--muted-foreground))]">
          and {rest} more {rest === 1 ? 'record' : 'records'} like these
        </p>
      )}
    </div>
  )
}

interface StatRowProps { label: string; added: number; updated: number }

function StatRow({ label, added, updated }: StatRowProps) {
  if (added === 0 && updated === 0) return null
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-[hsl(var(--muted-foreground))]">{label}</span>
      <span className="flex gap-2">
        {added   > 0 && <span className="text-green-500">+{added} new</span>}
        {updated > 0 && <span className="text-[hsl(var(--warning))]">~{updated} changed</span>}
      </span>
    </div>
  )
}

/** What Smart merge does where both changed a value, as the choice above it now says (UX-6-8: it said "newer" whatever was chosen). */
const WHERE_BOTH: Record<ConflictPreference, string> = {
  newer: 'takes the more recent',
  local: 'keeps yours',
  incoming: 'takes the folder’s',
}

/**
 * The folder's copy against this device's, before either is written.
 *
 * It was a hand-made overlay (UX-6-2): no dialog role, no focus, no Escape,
 * Tab walking out into the page, and no height limit, so on a 1280×800 laptop
 * with a few conflicts its title was above the screen and **Cancel** below it,
 * and nothing scrolled. It is the shared `Dialog` now; the list scrolls between
 * a header and actions that stay on screen.
 */
export function LoadPreviewDialog({ preview, seriesName, onReplace, onMerge, onCancel, isApplying }: Props) {
  const [prefer, setPrefer] = useState<ConflictPreference>('newer')
  const conflicts = preview.conflicts ?? []
  const hasChanges =
    preview.characters.added + preview.characters.updated +
    preview.events.added     + preview.events.updated     +
    preview.chapters.added   + preview.chapters.updated   +
    preview.locations.added  + preview.locations.updated  +
    preview.items.added      + preview.items.updated > 0

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isApplying) onCancel() }}>
      <DialogContent className="flex max-w-sm flex-col overflow-y-hidden p-5">
        <DialogHeader className="mb-3 shrink-0 pr-6">
          <DialogTitle>Load from folder</DialogTitle>
          <DialogDescription>Saved {momentSaid(preview.exportedAt)}</DialogDescription>
          {seriesName && (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              {`The series “${seriesName}”, its shared cast and world and every book in it, comes in as one.`}
            </p>
          )}
        </DialogHeader>

        <div
          role="region"
          aria-label="What the folder’s copy holds"
          // Focusable, so a keyboard can scroll it where nothing inside it takes focus.
          tabIndex={0}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]"
        >
          {hasChanges ? (
            <div className="rounded border border-[hsl(var(--border))] bg-[hsl(var(--muted)/0.3)] p-3 space-y-1.5">
              <p className="text-xs font-medium mb-2">The folder’s copy, against this device’s:</p>
              <StatRow label="Characters" {...preview.characters} />
              <StatRow label="Scenes"     {...preview.events}     />
              <StatRow label="Chapters"   {...preview.chapters}   />
              <StatRow label="Locations"  {...preview.locations}  />
              <StatRow label="Items"      {...preview.items}      />
            </div>
          ) : (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              No differences in characters, scenes, chapters, places or items.
            </p>
          )}

          {conflicts.length > 0 && (
            <div className="space-y-2 rounded border border-amber-500/40 bg-amber-500/5 p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--warning))]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {preview.known ? 'Changed in both copies' : 'Different in the two copies'}
              </p>
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                {preview.known
                  ? 'Each copy changed these since they last matched. Lists, tags and casts are combined; these are single values, so one version has to win.'
                  : 'This device has no record of when it last matched the folder, so it cannot tell which copy changed these. Lists, tags and casts are combined; these are single values, so one version has to win.'}
              </p>

              <ConflictList conflicts={conflicts} prefer={prefer} />

              <div role="group" aria-label="Where both differ" className="flex gap-1 pt-1">
                {([
                  ['newer', 'Most recent'],
                  ['local', 'Keep mine'],
                  ['incoming', 'Use theirs'],
                ] as const).map(([value, label]) => (
                  <Button
                    key={value}
                    size="sm"
                    variant={prefer === value ? 'default' : 'outline'}
                    aria-pressed={prefer === value}
                    className="flex-1 text-[11px]"
                    onClick={() => setPrefer(value)}
                    disabled={isApplying}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-3 shrink-0 space-y-2">
          <Button
            size="sm" className="w-full gap-2"
            onClick={() => onMerge(prefer)}
            disabled={isApplying}
          >
            {isApplying
              ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              : <GitMerge className="h-3.5 w-3.5" />}
            Smart merge
          </Button>
          <p className="text-[10px] text-[hsl(var(--muted-foreground))] text-center px-2">
            {`Adds what only the folder’s copy has and keeps what only this device has.${preview.known ? ' A change only one copy made is taken as it is.' : ''} Where both differ, it ${WHERE_BOTH[prefer]}.`}
          </p>

          <div className="flex gap-2 pt-2 border-t border-[hsl(var(--border))]">
            <Button
              size="sm" variant="destructive" className="flex-1"
              onClick={onReplace}
              disabled={isApplying}
            >
              Replace this device’s copy…
            </Button>
            <Button
              size="sm" variant="ghost" className="flex-1"
              onClick={onCancel}
              disabled={isApplying}
            >
              Cancel
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
