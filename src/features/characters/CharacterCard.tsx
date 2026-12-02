import { useParams, Link } from 'react-router-dom'
import { MapPin, Package, Skull } from 'lucide-react'
import type { Character, CharacterSnapshot } from '@/types'
import { PortraitImage } from '@/components/PortraitImage'
import { InheritedBadge } from '@/components/InheritedBadge'
import { useActiveEventId } from '@/store'
import { useLocationMarker } from '@/db/hooks/useLocationMarkers'
import { cn } from '@/lib/utils'

interface CharacterCardProps {
  character: Character
  snapshot?: CharacterSnapshot
  /** In a series, the book they first appear in, where this book does not tell of them (issue #698). */
  firstIn?: string | null
}

/**
 * Where the card says they are — including when the record says nobody knows.
 *
 * This returned `null` for a record with no marker, so a character carrying an
 * empty state showed a blank line where every other card has text: the cards
 * for "nothing recorded here" and "a record here that names no place" looked
 * identical, and only the second one is a statement. That is the same
 * distinction the Current State panel draws between carried-forward and
 * recorded-at-this-scene, on the screen a writer scans first.
 */
function LocationBadge({ locationId }: { locationId: string | null }) {
  const loc = useLocationMarker(locationId)
  return (
    <span className="flex items-center gap-1 text-xs text-[hsl(var(--muted-foreground))]">
      <MapPin className="h-3 w-3" />
      {loc ? loc.name : <span className="italic">Whereabouts not recorded</span>}
    </span>
  )
}

export function CharacterCard({ character, snapshot, firstIn }: CharacterCardProps) {
  const { worldId } = useParams<{ worldId: string }>()
  const activeEventId = useActiveEventId()
  const isInherited = !!snapshot && snapshot.eventId !== activeEventId

  return (
    // A Link rather than a clickable div — see ItemCard.
    <Link
      to={`/worlds/${worldId}/characters/${character.id}`}
      className={cn(
        'group flex items-start gap-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3 transition-colors hover:border-[hsl(var(--ring))] hover:bg-[hsl(var(--accent))]',
      )}
    >
      {/*
        The dead recede by their portrait and their struck-out name. The whole
        card was faded to 0.6, which took its words with it: the name to 2.5:1
        on Paper and *deceased* to 1.9:1 (UX-6-17).
      */}
      <PortraitImage
        imageId={character.portraitImageId}
        alt={character.name}
        className={cn('h-12 w-12 rounded-full object-cover', snapshot && !snapshot.isAlive && 'opacity-60 grayscale')}
        fallbackClassName={cn('h-12 w-12 rounded-full', snapshot && !snapshot.isAlive && 'opacity-60')}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className={cn('font-medium truncate', snapshot && !snapshot.isAlive ? 'text-[hsl(var(--muted-foreground))] line-through' : 'text-[hsl(var(--foreground))]')}>{character.name}</span>
          {snapshot && !snapshot.isAlive && (
            <span className="flex items-center gap-0.5 text-xs text-red-400">
              <Skull className="h-3 w-3" aria-hidden="true" />
              deceased
            </span>
          )}
        </div>
        {firstIn && <p className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">First in {firstIn}</p>}
        {snapshot ? (
          <div className="mt-0.5 flex flex-col gap-0.5">
            <LocationBadge locationId={snapshot.currentLocationMarkerId} />
            {snapshot.inventoryItemIds.length > 0 && (
              <span className="flex items-center gap-1 text-xs text-[hsl(var(--muted-foreground))]">
                <Package className="h-3 w-3" />
                {snapshot.inventoryItemIds.length} item{snapshot.inventoryItemIds.length !== 1 ? 's' : ''}
              </span>
            )}
            {isInherited && <InheritedBadge className="mt-0.5 self-start" />}
          </div>
        ) : activeEventId ? (
          <p className="mt-0.5 text-xs text-[hsl(var(--muted-foreground))]">No state recorded at this moment</p>
        ) : (
          <p className="mt-0.5 text-xs italic text-[hsl(var(--muted-foreground))]">Pick a moment to see where they are</p>
        )}
      </div>
    </Link>
  )
}
