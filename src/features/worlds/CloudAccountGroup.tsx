import { Cloud } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * A cloud account in the Cloud Sync panel — Dropbox (#810), OneDrive — with
 * what can be done with it here: connect, keep this world in it, sign out.
 *
 * Shown wherever the account is connected, so it can be signed out of: a
 * phone whose every world is kept in Dropbox — the usual state after Open
 * from Dropbox — had nowhere to do it (#815 review). Where the world is kept
 * somewhere already, it is not offered for keeping.
 */
export function CloudAccountGroup({ cloud, account, bound, busy, keptBlurb, connectBlurb, note, onConnect, onKeep, onSignOut }: {
  /** The cloud's name: Dropbox, OneDrive. */
  cloud: string
  /** The connected account, with its name where known; null where none is. */
  account: { name?: string } | null
  /** The world is kept somewhere already. */
  bound: boolean
  busy: boolean
  /** What keeping it here does, said where an account is connected. */
  keptBlurb: string
  /** What connecting does, said where none is. */
  connectBlurb: string
  /** A word about this cloud that holds whether or not it is connected. */
  note?: string
  onConnect: () => void
  onKeep: () => void
  onSignOut: () => void
}) {
  if (bound && !account) return null
  return (
    <div role="group" aria-label={cloud} className="space-y-2 rounded-md border border-[hsl(var(--border))] p-3">
      <p className="flex items-center gap-2 text-xs font-medium text-[hsl(var(--foreground))]">
        <Cloud className="h-4 w-4 text-[hsl(var(--muted-foreground))]" />
        {account ? `${cloud}: connected${account.name ? ` as ${account.name}` : ''}` : cloud}
      </p>
      {!bound && <p className="text-xs text-[hsl(var(--muted-foreground))]">{account ? keptBlurb : connectBlurb}</p>}
      {note && <p className="text-[11px] leading-snug text-[hsl(var(--muted-foreground))]">{note}</p>}
      <div className="flex flex-wrap gap-2">
        {account ? (
          <>
            {!bound && (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={onKeep} disabled={busy}>
                <Cloud className="h-3.5 w-3.5" />
                {`Keep in ${cloud}`}
              </Button>
            )}
            {/* Not "Disconnect": beside a kept world's own Disconnect, two Disconnects meant two different things. */}
            <Button size="sm" variant="ghost" className="gap-1.5 text-[hsl(var(--muted-foreground))]" onClick={onSignOut} disabled={busy}>
              {`Sign out of ${cloud}`}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={onConnect} disabled={busy}>
            <Cloud className="h-3.5 w-3.5" />
            {`Connect ${cloud}`}
          </Button>
        )}
      </div>
    </div>
  )
}
