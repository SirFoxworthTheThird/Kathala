import { momentSaid } from '@/lib/when'
import { useState } from 'react'
import { AlertTriangle, GitMerge, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ConflictPreference, MergePreview, PreviewConflict } from './cloudSyncHelpers'

interface Props {
  preview: MergePreview
  /** The series the folder's file is, for a book of one (#698): it comes in whole. */
  seriesName?: string
  onReplace: () => void
  onMerge:   (prefer: ConflictPreference) => void
  onCancel:  () => void
  isApplying: boolean
}

/** A value as a reader can take it in, not as JSON. */
function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '(empty)'
  if (Array.isArray(value)) return value.join(', ') || '(empty)'
  const text = String(value)
  return text.length > 90 ? `${text.slice(0, 90)}…` : text
}

/** Turn a field name into something worth reading: povCharacterId → Pov character. */
function fieldLabel(field: string): string {
  const spaced = field.replace(/([A-Z])/g, ' $1').replace(/\bId\b/i, '').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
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
                  <p className="break-words text-[hsl(var(--foreground))]">{show(f.local)}</p>
                </div>
                <div className={takingIncoming ? '' : 'opacity-50'}>
                  <p className="text-[10px] uppercase tracking-wide text-[hsl(var(--muted-foreground))]">
                    Theirs{takingIncoming ? ' · kept' : ''}
                  </p>
                  <p className="break-words text-[hsl(var(--foreground))]">{show(f.incoming)}</p>
                </div>
              </div>
            </div>
          )
        }))}
      {rest > 0 && (
        <p className="text-[10px] text-[hsl(var(--muted-foreground))]">
          and {rest} more {rest === 1 ? 'record' : 'records'} with changes on both sides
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
        {updated > 0 && <span className="text-[hsl(var(--warning))]">~{updated} updated</span>}
      </span>
    </div>
  )
}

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-sm rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--background))] p-5 shadow-xl space-y-4">
        <div>
          <h2 className="text-sm font-semibold">Load from folder</h2>
          <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
            Saved {momentSaid(preview.exportedAt)}
          </p>
          {seriesName && (
            <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
              {`The series “${seriesName}”, its shared cast and world and every book in it, comes in as one.`}
            </p>
          )}
        </div>

        {hasChanges ? (
          <div className="rounded border border-[hsl(var(--border))] bg-[hsl(var(--muted)/0.3)] p-3 space-y-1.5">
            <p className="text-xs font-medium mb-2">Changes detected vs. your local version:</p>
            <StatRow label="Characters" {...preview.characters} />
            <StatRow label="Scenes"     {...preview.events}     />
            <StatRow label="Chapters"   {...preview.chapters}   />
            <StatRow label="Locations"  {...preview.locations}  />
            <StatRow label="Items"      {...preview.items}      />
          </div>
        ) : (
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            No differences detected in the main entities.
          </p>
        )}

        {conflicts.length > 0 && (
          <div className="space-y-2 rounded border border-amber-500/40 bg-amber-500/5 p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Changed in both copies
            </p>
            <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
              Lists, tags and casts are combined automatically. These are single
              values that cannot be, so one version has to win.
            </p>

            <ConflictList conflicts={conflicts} prefer={prefer} />

            <div className="flex gap-1 pt-1">
              {([
                ['newer', 'Most recent'],
                ['local', 'Keep mine'],
                ['incoming', 'Use theirs'],
              ] as const).map(([value, label]) => (
                <Button
                  key={value}
                  size="sm"
                  variant={prefer === value ? 'default' : 'outline'}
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

        <div className="space-y-2">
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
            Keeps your newer local edits. Pulls in remote additions and newer remote changes.
          </p>
        </div>

        <div className="flex gap-2 pt-1 border-t border-[hsl(var(--border))]">
          <Button
            size="sm" variant="destructive" className="flex-1"
            onClick={onReplace}
            disabled={isApplying}
          >
            Replace all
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
    </div>
  )
}
