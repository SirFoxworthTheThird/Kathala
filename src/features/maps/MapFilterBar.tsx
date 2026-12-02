import { useState, useRef, useEffect } from 'react'
import { Users, Route, MapPin, ChevronDown, Tag, History } from 'lucide-react'
import type { Character } from '@/types'
import { ICON_COLORS } from './mapUtils'
import { FLOAT_PANEL } from './MapToolbar'

export interface MapFilters {
  showCharacters: boolean
  showTrails: boolean
  showLocations: boolean
  showSubMapLinks: boolean
  showLocationLabels: boolean
  showJourneys: boolean
  characterIds: Set<string>   // empty = all
  locationTypes: Set<string>  // empty = all
}

export const DEFAULT_MAP_FILTERS: MapFilters = {
  showCharacters: true,
  showTrails: true,
  showLocations: true,
  showSubMapLinks: true,
  showLocationLabels: true,
  showJourneys: false,
  characterIds: new Set(),
  locationTypes: new Set(),
}

const ALL_LOCATION_TYPES = ['city', 'town', 'dungeon', 'landmark', 'building', 'region', 'custom']

export function MapFilterBar({
  filters,
  characters,
  onChange,
}: {
  filters: MapFilters
  characters: Character[]
  onChange: (f: MapFilters) => void
}) {
  const [charOpen, setCharOpen] = useState(false)
  const [typeOpen, setTypeOpen] = useState(false)
  const charRef = useRef<HTMLDivElement>(null)
  const typeRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (charRef.current && !charRef.current.contains(e.target as Node)) setCharOpen(false)
      if (typeRef.current && !typeRef.current.contains(e.target as Node)) setTypeOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  function toggleCharId(id: string) {
    const next = new Set(filters.characterIds)
    if (next.has(id)) next.delete(id); else next.add(id)
    onChange({ ...filters, characterIds: next })
  }

  function toggleLocType(type: string) {
    const next = new Set(filters.locationTypes)
    if (next.has(type)) next.delete(type); else next.add(type)
    onChange({ ...filters, locationTypes: next })
  }

  const activeBtn = 'border-[hsl(var(--ring))] bg-[hsl(var(--ring)/0.12)] text-[hsl(var(--foreground))]'
  /*
    Off is drawn as off, not as disabled (UX-5-10, UX-6-15): it was faded to half
    on muted ink, 2.1:1 on Paper, so *Journeys*, off by default, looked like a
    control that could not be used. It keeps the muted ink, and says it is off
    by having no fill and a plain border, and to a screen reader by aria-pressed.
  */
  const inactiveBtn = 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
  const chevronBtn = (open: boolean) =>
    `flex items-center border border-l-0 px-1 py-1 transition-colors rounded-r-md ${
      open ? 'border-[hsl(var(--ring))] bg-[hsl(var(--ring)/0.12)] text-[hsl(var(--foreground))]'
           : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
    }`

  const charCount = filters.characterIds.size
  const typeCount = filters.locationTypes.size

  return (
    <div className={`pointer-events-auto flex flex-wrap items-center gap-1 p-1 ${FLOAT_PANEL}`}>
      {/* Characters */}
      <div ref={charRef} className="relative flex items-center">
        <button
          onClick={() => onChange({ ...filters, showCharacters: !filters.showCharacters })}
          aria-label="Characters"
          aria-pressed={filters.showCharacters}
          title="Show character pins"
          className={`flex items-center gap-1 rounded-l-md border px-2 py-1 text-[10px] font-medium transition-colors ${filters.showCharacters ? activeBtn : inactiveBtn}`}
        >
          <Users className="h-3 w-3" />
          <span className="hidden sm:inline">Characters</span>
          {charCount > 0 && (
            <span className="ml-0.5 rounded-full bg-[hsl(var(--ring))] px-1 text-[9px] font-bold text-[hsl(var(--background))]">{charCount}</span>
          )}
        </button>
        {filters.showCharacters && characters.length > 0 && (
          <button
            className={chevronBtn(charOpen)}
            onClick={() => { setCharOpen(v => !v); setTypeOpen(false) }}
            // The chip's other half: choose which characters (UX-3-8).
            aria-label="Choose which characters to show"
            aria-expanded={charOpen}
          >
            <ChevronDown className="h-3 w-3" />
          </button>
        )}
        {!filters.showCharacters && <div className="w-[1px]" />}
        {charOpen && (
          <div className="absolute left-0 top-full z-[1200] mt-1 min-w-[170px] rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--card))] py-1 shadow-lg">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-3 py-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">Filter characters</span>
              {charCount > 0 && (
                <button onClick={() => onChange({ ...filters, characterIds: new Set() })} className="text-[10px] text-[hsl(var(--ring))] hover:underline">All</button>
              )}
            </div>
            {characters.map((c) => {
              const checked = charCount === 0 || filters.characterIds.has(c.id)
              return (
                <button
                  key={c.id}
                  onClick={() => toggleCharId(c.id)}
                  aria-pressed={checked}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-[hsl(var(--muted))]"
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-sm border-2 transition-colors ${checked ? 'border-[hsl(var(--ring))] bg-[hsl(var(--ring))]' : 'border-[hsl(var(--border))]'}`} />
                  <span className="truncate text-xs">{c.name}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Trails */}
      <button
        onClick={() => onChange({ ...filters, showTrails: !filters.showTrails })}
        aria-label="Trails"
        aria-pressed={filters.showTrails}
        title="Show character movement paths within the active scene"
        className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${filters.showTrails ? activeBtn : inactiveBtn}`}
      >
        <Route className="h-3 w-3" />
        <span className="hidden sm:inline">Trails</span>
      </button>

      {/* Labels */}
      <button
        onClick={() => onChange({ ...filters, showLocationLabels: !filters.showLocationLabels })}
        aria-label="Labels"
        aria-pressed={filters.showLocationLabels}
        title="Show location name labels"
        className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${filters.showLocationLabels ? activeBtn : inactiveBtn}`}
      >
        <Tag className="h-3 w-3" />
        <span className="hidden sm:inline">Labels</span>
      </button>

      {/* Journeys */}
      <button
        onClick={() => onChange({ ...filters, showJourneys: !filters.showJourneys })}
        aria-label="Journeys"
        aria-pressed={filters.showJourneys}
        title="Show each character's complete path across all scenes"
        className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${filters.showJourneys ? activeBtn : inactiveBtn}`}
      >
        <History className="h-3 w-3" />
        <span className="hidden sm:inline">Journeys</span>
      </button>

      {/* Locations */}
      <div ref={typeRef} className="relative flex items-center">
        <button
          onClick={() => onChange({ ...filters, showLocations: !filters.showLocations })}
          aria-label="Locations"
          aria-pressed={filters.showLocations}
          title="Show location markers"
          className={`flex items-center gap-1 rounded-l-md border px-2 py-1 text-[10px] font-medium transition-colors ${filters.showLocations ? activeBtn : inactiveBtn}`}
        >
          <MapPin className="h-3 w-3" />
          <span className="hidden sm:inline">Locations</span>
          {typeCount > 0 && (
            <span className="ml-0.5 rounded-full bg-[hsl(var(--ring))] px-1 text-[9px] font-bold text-[hsl(var(--background))]">{typeCount}</span>
          )}
        </button>
        {filters.showLocations && (
          <button
            className={chevronBtn(typeOpen)}
            onClick={() => { setTypeOpen(v => !v); setCharOpen(false) }}
            aria-label="Choose which kinds of place to show"
            aria-expanded={typeOpen}
          >
            <ChevronDown className="h-3 w-3" />
          </button>
        )}
        {!filters.showLocations && <div className="w-[1px]" />}
        {typeOpen && (
          <div className="absolute left-0 top-full z-[1200] mt-1 min-w-[170px] rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--card))] py-1 shadow-lg">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-3 py-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">Filter types</span>
              {typeCount > 0 && (
                <button onClick={() => onChange({ ...filters, locationTypes: new Set() })} className="text-[10px] text-[hsl(var(--ring))] hover:underline">All</button>
              )}
            </div>
            {ALL_LOCATION_TYPES.map((type) => {
              const checked = typeCount === 0 || filters.locationTypes.has(type)
              return (
                <button
                  key={type}
                  onClick={() => toggleLocType(type)}
                  aria-pressed={checked}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-[hsl(var(--muted))]"
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-sm border-2 transition-colors ${checked ? 'border-[hsl(var(--ring))] bg-[hsl(var(--ring))]' : 'border-[hsl(var(--border))]'}`} />
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: ICON_COLORS[type] ?? '#94a3b8' }}
                  />
                  <span className="capitalize text-xs">{type}</span>
                </button>
              )
            })}
            <div className="mt-1 border-t border-[hsl(var(--border))] px-3 py-1.5">
              <button
                onClick={() => onChange({ ...filters, showSubMapLinks: !filters.showSubMapLinks })}
                aria-pressed={filters.showSubMapLinks}
                className="flex w-full items-center gap-2 text-left transition-colors hover:bg-[hsl(var(--muted))]"
              >
                <span className={`h-2.5 w-2.5 shrink-0 rounded-sm border-2 transition-colors ${filters.showSubMapLinks ? 'border-[hsl(var(--ring))] bg-[hsl(var(--ring))]' : 'border-[hsl(var(--border))]'}`} />
                <span className="text-xs">Sub-map indicators</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
