import { useState } from 'react'
import { BlockingReason } from '@/components/BlockingReason'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { cn } from '@/lib/utils'
import { Check, Undo2, X } from 'lucide-react'
import { createMapRoute } from '@/db/hooks/useMapRoutes'
import { createMapRegion } from '@/db/hooks/useMapRegions'
import type { LocationMarker, RouteType } from '@/types'
import { colorName } from '@/lib/colorName'

// ─── Route draw HUD ───────────────────────────────────────────────────────────

/**
 * The HUDs' ✕ and Undo, a finger's size on touch (UX-5-14): the ✕ was 14px, Undo 21 tall. In px, not rem: the
 * reading type moves the root font size, and 2.75rem measured 41px here.
 */
const CANCEL = 'inline-flex shrink-0 items-center justify-center text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] pointer-coarse:-my-2 pointer-coarse:h-[44px] pointer-coarse:w-[44px]'
const UNDO = 'flex items-center gap-1 rounded border border-[hsl(var(--border))] px-2 py-0.5 text-[10px] text-[hsl(var(--muted-foreground))] disabled:opacity-40 hover:text-[hsl(var(--foreground))] pointer-coarse:min-h-[44px] pointer-coarse:px-3'

const ROUTE_TYPES: RouteType[] = ['road', 'river', 'trail', 'sea_route', 'border', 'custom']
const ROUTE_LABELS: Record<RouteType, string> = {
  road: 'Road', river: 'River', trail: 'Trail',
  sea_route: 'Sea route', border: 'Border', custom: 'Custom',
}

export function RouteDrawHud({
  worldId,
  mapLayerId,
  waypoints,
  allMarkers,
  rightPanelOpen = false,
  journeyBarOpen = false,
  onUndo,
  onCancel,
  onSave,
}: {
  worldId: string
  mapLayerId: string
  waypoints: Array<string | { x: number; y: number }>
  allMarkers: LocationMarker[]
  rightPanelOpen?: boolean
  journeyBarOpen?: boolean
  onUndo: () => void
  onCancel: () => void
  onSave: () => void
}) {
  const [name, setName] = useState('')
  const [routeType, setRouteType] = useState<RouteType>('road')
  const [saving, setSaving] = useState(false)
  /*
    On a phone (UX-5-15) the HUD was 225px of a 550px canvas, where the points
    are being placed, and one tap in three landed on it. There the name and the
    kind share a row, the kind a select rather than six pills, and the list of
    points placed so far is left out: the count says how many. Its controls are
    a finger's size, and it says tap, not click.
  */
  const compact = useMediaQuery('(max-width: 640px)')
  const touch = useMediaQuery('(pointer: coarse)')

  async function handleSave() {
    if (waypoints.length < 2 || !name.trim()) return
    setSaving(true)
    await createMapRoute({ worldId, mapLayerId, name: name.trim(), routeType, waypoints })
    setSaving(false)
    onSave()
  }

  const waypointLabels = waypoints.map((wp) =>
    typeof wp === 'string'
      ? (allMarkers.find((m) => m.id === wp)?.name ?? 'Location')
      : 'Point'
  )

  return (
    <div className={cn('pointer-events-none absolute inset-x-0 z-[1100] flex justify-center px-2', journeyBarOpen ? 'bottom-16' : 'bottom-4', rightPanelOpen && 'sm:right-72')}>
      <div className="pointer-events-auto w-80 max-w-full rounded-lg border border-[hsl(var(--ring)/0.5)] bg-[hsl(var(--card))] shadow-xl">
        <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-3 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--ring))]">
            {touch ? 'Drawing route — tap the map to add points' : 'Drawing route — click anywhere to add points'}
          </span>
          <button onClick={onCancel} aria-label="Stop drawing the route" title="Stop drawing the route" className={CANCEL}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="px-3 py-2 space-y-2">
          <div className={compact ? 'flex gap-2' : undefined}>
          <input
            type="text"
            placeholder="Route name…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full min-w-0 rounded border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-2 py-1 text-xs text-[hsl(var(--foreground))] focus:outline-none focus:border-[hsl(var(--ring))] pointer-coarse:h-[44px]"
          />
          {compact && (
            <select
              aria-label="Kind of route"
              value={routeType}
              onChange={(e) => setRouteType(e.target.value as RouteType)}
              className="shrink-0 rounded border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-1 text-xs text-[hsl(var(--foreground))] pointer-coarse:h-[44px]"
            >
              {ROUTE_TYPES.map((t) => <option key={t} value={t}>{ROUTE_LABELS[t]}</option>)}
            </select>
          )}
          </div>
          {/* Named as a group, and each says whether it is the one chosen (UX-5-13). */}
          {!compact && <div role="group" aria-label="Kind of route" className="flex flex-wrap gap-1">
            {ROUTE_TYPES.map((t) => (
              <button
                key={t}
                aria-pressed={routeType === t}
                onClick={() => setRouteType(t)}
                className={`rounded px-2 py-0.5 text-[10px] transition-colors ${
                  routeType === t
                    ? 'bg-[hsl(var(--ring))] text-[hsl(var(--background))]'
                    : 'border border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
                }`}
              >
                {ROUTE_LABELS[t]}
              </button>
            ))}
          </div>}
          {!compact && waypoints.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {waypointLabels.map((label, i) => (
                <span
                  key={i}
                  className={`rounded px-1.5 py-0.5 text-[10px] ${
                    label === 'Point'
                      ? 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'
                      : 'bg-[hsl(var(--ring)/0.15)] text-[hsl(var(--foreground))]'
                  }`}
                >
                  {label}
                </span>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-[hsl(var(--muted-foreground))]">{waypoints.length} point{waypoints.length !== 1 ? 's' : ''}</span>
            <button
              onClick={onUndo}
              disabled={waypoints.length === 0}
              // Not the top bar's Undo: this takes back the last point drawn (UX-5-13).
              aria-label="Undo the last point"
              className={UNDO}
            >
              <Undo2 className="h-3 w-3" /> Undo
            </button>
            <button
              onClick={handleSave}
              disabled={waypoints.length < 2 || !name.trim() || saving}
              className="ml-auto flex items-center gap-1 rounded bg-[hsl(var(--ring))] px-3 py-1 text-[10px] font-medium text-[hsl(var(--background))] disabled:opacity-40 pointer-coarse:min-h-[44px]"
            >
              <Check className="h-3 w-3" /> Save route
            </button>
          </div>
          {/* RT-1: the point counter hinted at half the condition and nothing
              hinted at the other, so a named-less route with three points met a
              dead button in silence. */}
          <BlockingReason
            className="text-[10px]"
            checks={[
              { met: !!name.trim(), need: 'a name' },
              { met: waypoints.length >= 2, need: 'two points' },
            ]}
          />
        </div>
      </div>
    </div>
  )
}

// ─── Region draw HUD ──────────────────────────────────────────────────────────

const PRESET_COLORS = [
  '#60a5fa', '#34d399', '#f87171', '#fbbf24', '#a78bfa', '#fb923c', '#22d3ee', '#e879f9',
]

export function RegionDrawHud({
  worldId,
  mapLayerId,
  vertices,
  rightPanelOpen = false,
  journeyBarOpen = false,
  onUndo,
  onCancel,
  onSave,
}: {
  worldId: string
  mapLayerId: string
  vertices: Array<{ x: number; y: number }>
  rightPanelOpen?: boolean
  journeyBarOpen?: boolean
  onUndo: () => void
  onCancel: () => void
  onSave: () => void
}) {
  const [name, setName] = useState('')
  const [fillColor, setFillColor] = useState(PRESET_COLORS[0])
  const [opacity, setOpacity] = useState(0.35)
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    if (vertices.length < 3 || !name.trim()) return
    setSaving(true)
    await createMapRegion({ worldId, mapLayerId, name: name.trim(), vertices, fillColor, opacity })
    setSaving(false)
    onSave()
  }

  return (
    <div className={cn('pointer-events-none absolute inset-x-0 z-[1100] flex justify-center px-2', journeyBarOpen ? 'bottom-16' : 'bottom-4', rightPanelOpen && 'sm:right-72')}>
      <div className="pointer-events-auto w-72 max-w-full rounded-lg border border-[hsl(var(--ring)/0.5)] bg-[hsl(var(--card))] shadow-xl">
        <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-3 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--ring))]">
            Drawing region — click map to place vertices
          </span>
          <button onClick={onCancel} aria-label="Stop drawing the region" title="Stop drawing the region" className={CANCEL}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="px-3 py-2 space-y-2">
          <input
            type="text"
            placeholder="Region name…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-2 py-1 text-xs text-[hsl(var(--foreground))] focus:outline-none focus:border-[hsl(var(--ring))]"
          />
          <div role="group" aria-labelledby="region-hud-colour" className="flex items-center gap-1.5">
            <span id="region-hud-colour" className="text-[10px] text-[hsl(var(--muted-foreground))]">Color:</span>
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                // The eight swatches had no names (UX-5-13).
                aria-label={`Colour: ${colorName(c)}`}
                title={colorName(c)}
                aria-pressed={fillColor === c}
                onClick={() => setFillColor(c)}
                className={`h-4 w-4 rounded-full transition-all ${fillColor === c ? 'ring-2 ring-offset-1 ring-[hsl(var(--ring))]' : ''}`}
                style={{ background: c }}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-[hsl(var(--muted-foreground))]">Opacity:</span>
            <input
              type="range"
              min={0.1} max={0.8} step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="flex-1 h-1"
            />
            <span className="text-[10px] text-[hsl(var(--muted-foreground))]">{Math.round(opacity * 100)}%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-[hsl(var(--muted-foreground))]">{vertices.length} point{vertices.length !== 1 ? 's' : ''}</span>
            <button
              onClick={onUndo}
              disabled={vertices.length === 0}
              aria-label="Undo the last point"
              className={UNDO}
            >
              <Undo2 className="h-3 w-3" /> Undo
            </button>
            <button
              onClick={handleSave}
              disabled={vertices.length < 3 || !name.trim() || saving}
              className="ml-auto flex items-center gap-1 rounded bg-[hsl(var(--ring))] px-3 py-1 text-[10px] font-medium text-[hsl(var(--background))] disabled:opacity-40"
            >
              <Check className="h-3 w-3" /> Save region
            </button>
          </div>
          {/* The third instance X-9 said it had not gone looking for: the region
              HUD disabled its save on exactly the same silent pair. */}
          <BlockingReason
            className="text-[10px]"
            checks={[
              { met: !!name.trim(), need: 'a name' },
              { met: vertices.length >= 3, need: 'three points' },
            ]}
          />
        </div>
      </div>
    </div>
  )
}
