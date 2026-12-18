import { Cloud } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * A connected cloud account in a book's Cloud Sync panel — Dropbox (#810),
 * OneDrive — offered for keeping this book, where it is kept nowhere yet.
 *
 * Connecting and signing out are App settings' (settings-plan.md, D-7): an
 * account is connected once per device, for every book, so a book only
 * chooses which connected account keeps it. A book whose account was signed
 * out keeps its one repair button, in Backup paused, where the trouble is.
 */
export function CloudAccountGroup({ cloud, account, bound, busy, keptBlurb, onKeep }: {
  /** The cloud's name: Dropbox, OneDrive. */
  cloud: string
  /** The connected account, with its name where known; null where none is. */
  account: { name?: string } | null
  /** The book is kept somewhere already. */
  bound: boolean
  busy: boolean
  /** What keeping it here does. */
  keptBlurb: string
  onKeep: () => void
}) {
  if (!account || bound) return null
  return (
    <div role="group" aria-label={cloud} className="space-y-2 rounded-md border border-[hsl(var(--border))] p-3">
      <p className="flex items-center gap-2 text-xs font-medium text-[hsl(var(--foreground))]">
        <Cloud className="h-4 w-4 text-[hsl(var(--muted-foreground))]" />
        {`${cloud}: connected${account.name ? ` as ${account.name}` : ''}`}
      </p>
      <p className="text-xs text-[hsl(var(--muted-foreground))]">{keptBlurb}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={onKeep} disabled={busy}>
          <Cloud className="h-3.5 w-3.5" />
          {`Keep in ${cloud}`}
        </Button>
      </div>
    </div>
  )
}
