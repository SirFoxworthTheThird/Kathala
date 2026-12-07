import { useEffect, useMemo, useRef, useState } from 'react'
import { dropBrokenPortrait } from '@/lib/brokenPortrait'
import { MapContainer, ImageOverlay, Marker, Popup, Polyline, Polygon, CircleMarker, Tooltip, ZoomControl, useMapEvents, useMap } from 'react-leaflet'
import L from 'leaflet'
import { groupLabel, pinName } from '@/lib/mapCast'
import type { MapLayer, LocationMarker, Character, MapRoute, MapRegion, MapRegionStatus, MapAnnotation } from '@/types'
import { updateLocationMarker } from '@/db/hooks/useLocationMarkers'
import { useAppStore } from '@/store'
import { type GhostPin, makeGhostIcon } from '@/lib/ghostMarkerIcon'
import { playbackFocusTarget, playbackFocusZoom } from './mapUtils'
import { CHARACTER_LABEL_WIDTH, characterPillSize, labelledMarkers, PILL_HEIGHT } from './labelDeclutter'
import { kindLabel, locationTypeLabel } from '@/lib/locationType'

export type { GhostPin }

// Resolve CSS custom properties at call time so divIcon inline HTML contains
// real colour values. Using hsl(var(--...)) strings directly works in the live
// browser but html2canvas captures a cloned iframe where var() can't resolve.
function resolveV() {
  const s = getComputedStyle(document.documentElement)
  const r = (n: string) => s.getPropertyValue(n).trim()
  return {
    bg:     `hsl(${r('--leaflet-card')})`,
    border: `hsl(${r('--ring')})`,
    frame:  `hsl(${r('--leaflet-border')})`,
    fg:     `hsl(${r('--leaflet-fg')})`,
    muted:  `hsl(${r('--leaflet-muted')})`,
    // Quoted multiword font names must not terminate the HTML style attribute.
    font:   escapeHtml(r('--font-body') || 'sans-serif'),
  }
}

function escapeHtml(s: string | null | undefined): string {
  if (!s) return ''
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function polygonCentroid(vertices: Array<{ x: number; y: number }>): { x: number; y: number } {
  const n = vertices.length
  if (n === 0) return { x: 0, y: 0 }
  let x = 0, y = 0
  for (const v of vertices) { x += v.x; y += v.y }
  return { x: x / n, y: y / n }
}

function makeSubMapBadgeIcon() {
  const html = `<div style="width:22px;height:22px;border-radius:50%;background:rgba(0,0,0,0.65);border:1.5px solid rgba(255,255,255,0.5);display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:12px;line-height:1;user-select:none;" title="Open sub-map">⤵</div>`
  return L.divIcon({ html, className: '', iconSize: [22, 22], iconAnchor: [11, 11] })
}

// ── Annotation marker ─────────────────────────────────────────────────────────
function makeAnnotationIcon(text: string, fontSize: number, color: string, selected: boolean) {
  const escaped = escapeHtml(text)
  const outline = selected ? `0 0 0 2px ${color}` : 'none'
  const html = `<div style="display:inline-block;padding:3px 6px;background:rgba(0,0,0,0.55);border-radius:4px;box-shadow:${outline};cursor:pointer;user-select:none;text-align:center;">` +
    `<span style="color:${color};font-size:${fontSize}px;font-weight:600;line-height:1.3;white-space:pre;">${escaped}</span>` +
    `</div>`
  return L.divIcon({ html, className: '' })
}

// ── Location marker: pill badge  [◇ | Name · type] ───────────────────────────
const TYPE_COLORS: Record<string, string> = {
  city: '#60a5fa', town: '#34d399', dungeon: '#f87171',
  landmark: '#fbbf24', building: '#a78bfa', region: '#fb923c', custom: '#94a3b8',
}
const STATUS_COLORS: Record<string, string> = {
  active:    '',          // falls back to type color
  occupied:  '#fb923c',
  sieged:    '#ef4444',
  abandoned: '#94a3b8',
  ruined:    '#d97706',
  destroyed: '#dc2626',
  unknown:   '#a78bfa',
}

function makeLocationIcon(
  iconType: string,
  /*
    What the pin *says* its type is, which is not always `iconType`: a custom
    place carries the writer's own word, and an unlabelled custom place says
    nothing rather than printing the word "Custom". `iconType` still picks the
    colour, because that is what the enum is for.
  */
  typeLabel: string | null,
  isLinked: boolean,
  name: string | undefined,
  highlighted = false,
  status = 'active',
  showLabel = true,
) {
  const V = resolveV()
  const typeColor   = TYPE_COLORS[iconType] ?? '#94a3b8'
  const statusColor = STATUS_COLORS[status] || typeColor
  const color       = statusColor

  const glowFilter = highlighted
    ? `drop-shadow(0 4px 8px rgba(0,0,0,0.9)) drop-shadow(0 0 6px ${color})`
    : status !== 'active'
      ? `drop-shadow(0 4px 8px rgba(0,0,0,0.9)) drop-shadow(0 0 4px ${color}88)`
      : 'drop-shadow(0 4px 8px rgba(0,0,0,0.9))'

  // ── Dot-only mode (labels hidden) ──────────────────────────────────────────
  if (!showLabel) {
    const r = 7
    const innerBg = isLinked
      ? `radial-gradient(circle at center,#fff 20%,${color} 55%)`
      : color
    const dot = `<div style="width:${r * 2}px;height:${r * 2}px;border-radius:50%;background:${innerBg};border:1.5px solid ${V.frame};"></div>`
    const html = `<div style="display:inline-block;filter:${glowFilter};">${dot}</div>`
    return L.divIcon({
      html, className: 'pw-location-marker',
      iconSize:    [r * 2, r * 2],
      iconAnchor:  [r, r],
      popupAnchor: [0, -r],
    })
  }

  // ── Full pill mode ─────────────────────────────────────────────────────────
  const safeName = name ?? ''
  const pillH  = 32
  const iconW  = 28
  const side   = 10
  const labelW = Math.max(88, safeName.length * 8 + 16)

  const innerBg = isLinked
    ? `radial-gradient(circle at center,#fff 20%,${color} 55%)`
    : color

  const statusBadge = status !== 'active'
    ? `<span style="margin-left:4px;padding:0 4px;border-radius:2px;background:${color}22;border:1px solid ${color}88;color:${color};font-size:8px;font-family:${V.font};font-weight:600;text-transform:uppercase;letter-spacing:0.05em;white-space:nowrap;">${escapeHtml(status)}</span>`
    : ''

  const diamond  = `<div style="width:${side}px;height:${side}px;background:${innerBg};border:1.5px solid ${V.frame};transform:rotate(45deg);flex-shrink:0;"></div>`
  const iconArea = `<div style="width:${iconW}px;height:${pillH}px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${diamond}</div>`
  const divider  = `<div style="width:1px;height:${Math.round(pillH * 0.65)}px;align-self:center;background:${V.frame};opacity:0.6;flex-shrink:0;"></div>`
  const label    = `<div style="display:flex;flex-direction:column;justify-content:center;padding:0 8px;min-width:${labelW}px;height:${pillH}px;overflow:hidden;">
    <div style="color:${V.fg};font-size:11px;font-family:${V.font};line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(safeName)}</div>
    <div style="display:flex;align-items:center;gap:0;font-size:9px;font-family:${V.font};line-height:1.3;white-space:nowrap;">
      <span style="color:${V.muted};">${typeLabel ? escapeHtml(kindLabel(typeLabel)) : ''}</span>${statusBadge}
    </div>
  </div>`

  const borderColor = status !== 'active' ? color : V.border
  const pill = `<div style="display:inline-flex;align-items:stretch;border:1px solid ${borderColor};border-radius:4px;background:${V.bg};overflow:hidden;">${iconArea}${divider}${label}</div>`
  const html = `<div style="display:inline-block;filter:${glowFilter};">${pill}</div>`

  const totalW = iconW + 1 + labelW + 2
  const totalH = pillH + 2

  return L.divIcon({
    html, className: 'pw-location-marker',
    iconSize:    [totalW, totalH],
    iconAnchor:  [1 + Math.round(iconW / 2), Math.round(totalH / 2)],
    popupAnchor: [totalW / 2 - Math.round(iconW / 2), -Math.round(totalH / 2)],
  })
}

// ── Character marker: pill badge  [○portrait | Name · sub] ───────────────────
export interface CharacterPin {
  character: Character
  x: number
  y: number
  inSubMap: boolean
  /** Name of the map the character is really on, when `inSubMap` (MW-7). */
  subMapName?: string | null
  portraitUrl?: string | null
  locationName?: string | null
  /** Dead by this moment: drawn greyed and marked, and counted apart (writer run 9). */
  dead?: boolean
}

function makeCharacterGroupIcon(pins: CharacterPin[], zoom: number): L.DivIcon {
  const V = resolveV()
  const size  = characterPillSize(zoom)
  const first = pins[0]
  const n     = pins.length
  const extra = n - 1

  const fontSize = Math.round(size * 0.36)
  const opacity  = first.inSubMap ? '0.65' : '1'
  const greyed   = n === 1 && first.dead ? 'filter:grayscale(1);' : ''

  /*
    The initials always, and a portrait over them where there is one (UX-3-25).
    A portrait that cannot load — offline, a dead link — drew the browser's
    broken-image mark in the pill; `dropBrokenPortrait` takes it out and the
    initials underneath show. Not an `onerror` attribute: the page's CSP has
    no 'unsafe-inline' for scripts, so an inline handler would never run.
  */
  // In the pill's ink: in the ring colour they were 2.6:1 on Dark Slate and 2.8:1 on Paper (UX-6-3's sweep).
  const initials = `<span style="color:${V.fg};font-size:${fontSize}px;font-weight:bold;font-family:${V.font};line-height:1;user-select:none;">${escapeHtml(first.character.name.slice(0, 2).toUpperCase())}</span>`
  const portrait = first.portraitUrl
    ? `<img data-pin-portrait alt="" src="${escapeHtml(first.portraitUrl)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;">`
    : ''

  const avatarInner = `<div style="position:relative;width:${size}px;height:${size}px;overflow:hidden;display:flex;align-items:center;justify-content:center;background:${V.bg};opacity:${opacity};${greyed}flex-shrink:0;">${initials}${portrait}</div>`

  // "+N" overflow badge: the card's colour on the ink, which reads in every theme; on the ring colour it was 4.1:1.
  const bs    = Math.round(size * 0.38)
  const badge = extra > 0
    ? `<div style="position:absolute;right:-${Math.round(bs * 0.2)}px;bottom:-${Math.round(bs * 0.2)}px;width:${bs}px;height:${bs}px;border-radius:50%;background:${V.fg};border:1px solid ${V.border};display:flex;align-items:center;justify-content:center;font-size:${Math.max(7, Math.round(bs * 0.55))}px;font-weight:bold;font-family:${V.font};color:${V.bg};z-index:10;">+${extra}</div>`
    : ''

  const avatarWrap = `<div style="position:relative;flex-shrink:0;width:${size}px;height:${size}px;">${avatarInner}${badge}</div>`

  const divider = `<div style="width:1px;height:${Math.round(size * 0.65)}px;align-self:center;background:${V.frame};opacity:0.6;flex-shrink:0;"></div>`

  /*
    W23-3: the place name is on the pill whether one character stands there or
    six.

    It used to be dropped the moment a second arrived — `subText` was computed
    only for `n === 1` — so a pin reading `YS · Ysolde Vane / Wenmere Weir`
    became `YS +1 / 2 characters` and the name of the place vanished. The pill
    is painted over the location marker it stands on (measured: 145×34 against
    143×34, same anchor), so with the subtitle gone the map stopped answering
    *where* exactly when the answer to *who* got interesting. On the shipped
    Alice map the effect is visible to the eye: `Riverbank above Wonderland`
    reduced to `…lerland`.

    A group is grouped *by position*, so they are all at one place and one name
    describes them all.
  */
  const labelText = n === 1 ? escapeHtml(pinName(first)) : groupLabel(pins)
  const subText   = first.inSubMap
    ? `${first.locationName ? escapeHtml(first.locationName) + ' · ' : ''}Sub-map`
    : (first.locationName ? escapeHtml(first.locationName) : '')
  const fsPrimary = Math.max(10, Math.round(size * 0.3))
  const fsSub     = Math.max(8,  Math.round(size * 0.24))
  const labelW    = CHARACTER_LABEL_WIDTH

  const labelBox = `<div style="display:flex;flex-direction:column;justify-content:center;padding:0 8px;min-width:${labelW}px;height:${size}px;overflow:hidden;">
    <div style="color:${V.fg};font-size:${fsPrimary}px;font-family:${V.font};line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${labelText}</div>
    ${subText ? `<div style="color:${V.muted};font-size:${fsSub}px;font-family:${V.font};line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${subText}</div>` : ''}
  </div>`

  // Left border-radius matches avatar circle curvature so the pill "is" the avatar on the left
  const r    = Math.round(size / 2) + 1
  const pill = `<div style="display:inline-flex;align-items:stretch;border:1px solid ${V.border};border-radius:${r}px 4px 4px ${r}px;background:${V.bg};overflow:hidden;">${avatarWrap}${divider}${labelBox}</div>`
  const html = `<div style="display:inline-block;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.9));">${pill}</div>`

  const totalW = size + 1 + labelW + 2
  const totalH = size + 2

  return L.divIcon({
    html, className: '',
    iconSize:    [totalW, totalH],
    iconAnchor:  [1 + Math.round(size / 2), Math.round(totalH / 2)],
    popupAnchor: [totalW / 2 - Math.round(size / 2), -Math.round(totalH / 2)],
  })
}

// ── Inner map-event components ────────────────────────────────────────────────

/** Detects when the Leaflet map context is ready (react-leaflet creates it
 *  asynchronously via setContext) and notifies the parent via callback. */
function MapInstanceTracker({ onReady }: { onReady: (map: L.Map) => void }) {
  const map = useMap()
  useEffect(() => { onReady(map) }, [map]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // A desktop detail panel changes the canvas width without a window resize.
    // Leaflet's window listener cannot observe that layout change itself.
    let raf = 0
    let activePopup: L.Popup | null = null
    const keepPopupInView = () => {
      const popupEl = activePopup?.getElement()
      if (!popupEl) return
      // Settle any pre-resize autoPan animation so getBoundingClientRect reads
      // the final position and no PosAnimation overwrites our adjustment later.
      map.panTo(map.getCenter(), { animate: false })
      const c = map.getContainer().getBoundingClientRect()
      const p = popupEl.getBoundingClientRect()
      const pad = Math.min(8, Math.max(0, Math.floor((c.width - p.width) / 2)))
      const dx = p.left < c.left + pad
        ? Math.floor(p.left - (c.left + pad))
        : p.right > c.right - pad
          ? Math.ceil(p.right - (c.right - pad))
          : 0
      if (dx !== 0) {
        map.panTo(map.unproject(map.project(map.getCenter()).add([dx, 0])), { animate: false })
      }
    }
    const onPopupOpen = (e: L.PopupEvent) => { activePopup = e.popup }
    const onPopupClose = (e: L.PopupEvent) => { if (activePopup === e.popup) activePopup = null }
    map.on('popupopen', onPopupOpen)
    map.on('popupclose', onPopupClose)
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false })
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(keepPopupInView)
    })
    observer.observe(map.getContainer())
    return () => {
      cancelAnimationFrame(raf)
      map.off('popupopen', onPopupOpen)
      map.off('popupclose', onPopupClose)
      observer.disconnect()
    }
  }, [map])
  return null
}

function ClickHandler({ onMapClickRef }: { onMapClickRef: React.RefObject<(latlng: L.LatLng) => void> }) {
  useMapEvents({ click: (e) => onMapClickRef.current?.(e.latlng) })
  return null
}

interface ContextMenuState { screenX: number; screenY: number; mapX: number; mapY: number }

function ContextMenuHandler({ onContextMenu, disabled }: { onContextMenu: (s: ContextMenuState) => void; disabled?: boolean }) {
  useMapEvents({
    contextmenu: (e) => {
      L.DomEvent.preventDefault(e.originalEvent)
      if (!disabled) onContextMenu({ screenX: e.containerPoint.x, screenY: e.containerPoint.y, mapX: e.latlng.lng, mapY: e.latlng.lat })
    },
  })
  return null
}

function ZoomTracker({ onZoomChange }: { onZoomChange: (zoom: number) => void }) {
  const map = useMapEvents({ zoomend: () => onZoomChange(map.getZoom()) })
  useEffect(() => { onZoomChange(map.getZoom()) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/**
 * A floor low enough that fitting is never clamped by it. Each zoom step halves
 * the scale, so -10 accommodates an image about a thousand times wider than its
 * container — far past anything a map layer will hold — while staying a finite
 * number Leaflet is happy to compute against.
 */
const MIN_FIT_ZOOM = -10

function FitBounds({ bounds, initialCenter, initialZoom, playbackFocus, onReady }: {
  bounds: L.LatLngBoundsExpression
  initialCenter?: [number, number] | null
  initialZoom?: number | null
  playbackFocus?: { position: { x: number; y: number } } | null
  onReady?: () => void
}) {
  const map = useMapEvents({})
  const playbackFocusRef = useRef(playbackFocus)
  // Keep the ref current for the deferred setTimeout below (which reads it
  // asynchronously). Assigned in an effect, not during render.
  useEffect(() => { playbackFocusRef.current = playbackFocus })
  useEffect(() => {
    // Defer to a macro-task so react-leaflet's ResizeObserver callback (which fires
    // asynchronously and calls invalidateSize) runs first. Without this, the observer
    // fires after our effect and resets the map's center back to [0,0].
    const center = initialCenter // capture before async gap
    const zoom = initialZoom
    const id = setTimeout(() => {
      map.invalidateSize()
      const prevSnap = map.options.zoomSnap
      map.options.zoomSnap = 0
      // Both `fitBounds` and `getBoundsZoom` clamp their result to the map's
      // current minZoom, and Leaflet's default is 0 — the zoom at which a
      // CRS.Simple image draws 1:1. So an image bigger than its container could
      // never be fitted: the fit silently clamped to 0 and the map opened
      // showing the middle of the image with everything else off-screen. It
      // looked survivable on a desktop, where only the vertical overflow was
      // cut; on a 390px phone it left three of five markers outside the
      // viewport. Open the floor first, fit, and only then adopt the fitted
      // zoom as the new floor so the reader still cannot zoom out past the map.
      map.setMinZoom(MIN_FIT_ZOOM)
      /*
        MAP-2: the floating toolbar band sits over the top of the canvas, so a
        fit that used the whole height put markers underneath it — the finding
        names a marker and its label in the top-right corner. Insetting the fit
        by the band's height opens the map with everything below it.

        Measured rather than assumed: the band wraps, and its height depends on
        the filter bar and the info chip it holds. Zero when it is not there,
        which is the phone case where a detail panel takes the whole width and
        the band steps aside.
      */
      const overlay = document.querySelector('[data-map-overlay="top"]')
      const band = overlay ? Math.round(overlay.getBoundingClientRect().height) : 0
      // Plus half a pill. A marker is anchored at its point with the label
      // centred on it, so clearing the band with the image's edge still leaves
      // a marker at that edge poking up into it by half its own height.
      const inset = band > 0 ? band + PILL_HEIGHT / 2 : 0
      const pad = L.point(0, inset)
      map.fitBounds(bounds, { paddingTopLeft: pad, paddingBottomRight: [0, 0], animate: false })
      // The floor has to agree with the fit, or the reader can zoom out past
      // the view they were just given.
      const minZoom = map.getBoundsZoom(bounds, false, pad)
      map.setMinZoom(minZoom)
      /*
        The bounds have to allow the room the padding asked for, or the padded
        fit is pulled straight back: `setMaxBounds(bounds)` forbids showing
        anything above the image, which is exactly the space the inset needs.
        Extended upward by the inset converted into image pixels at the fitted
        scale, so the allowance is the band and not a fraction of it.
      */
      const scale = map.getZoomScale(minZoom, 0)
      const headroom = scale > 0 ? inset / scale : 0
      // Horizontal room for a centred location popup (maxWidth 200 + chrome ≈ 240px)
      // on a pin sitting near the left or right edge of the map image.
      const sideroom = scale > 0 ? 120 / scale : 0
      const box = L.latLngBounds(bounds as L.LatLngTuple[])
      map.setMaxBounds(headroom > 0 || sideroom > 0
        ? L.latLngBounds(
            L.latLng(box.getSouth(), box.getWest() - sideroom),
            L.latLng(box.getNorth() + headroom, box.getEast() + sideroom),
          )
        : box)
      map.options.zoomSnap = prevSnap ?? 0.25
      const focus = playbackFocusRef.current
      if (focus) {
        // Image dimensions can settle after playback has already focused the new
        // layer, causing this fit to run a second time. Preserve playback focus
        // so that late fit never leaves a cross-map arrival fully zoomed out.
        map.setView(
          [focus.position.y, focus.position.x],
          playbackFocusZoom(map.getZoom(), map.getMinZoom(), map.getMaxZoom()),
          { animate: false },
        )
      } else if (center && typeof center[0] === 'number' && typeof center[1] === 'number') {
        // Restoring center + zoom (a floor switch) holds the camera; otherwise
        // just pan (a cross-layer focus keeps the fitted zoom).
        if (typeof zoom === 'number') map.setView(center, zoom, { animate: false })
        else map.panTo(center, { animate: false })
      }
      onReady?.()
    }, 0)
    return () => clearTimeout(id)
  }, [map, bounds]) // eslint-disable-line react-hooks/exhaustive-deps -- initialCenter/initialZoom intentionally read only at mount
  return null
}

/** Reports the map's center + zoom as the user pans and zooms. */
function ViewTracker({ onViewChange }: { onViewChange: (center: [number, number], zoom: number) => void }) {
  const map = useMapEvents({
    moveend: () => { const c = map.getCenter(); onViewChange([c.lat, c.lng], map.getZoom()) },
  })
  return null
}

// ── Public types ──────────────────────────────────────────────────────────────
export interface PinAnimation {
  key: number
  from: Record<string, { x: number; y: number }>
  to: Record<string, { x: number; y: number }>
  /** Full pixel-coord paths per character (includes from and to). When present, marker follows path instead of linear interpolation. */
  waypoints?: Record<string, Array<{ x: number; y: number }>>
  duration: number
  /** Character IDs with no known from-position: fade in at their destination instead of popping */
  fadeIn?: string[]
  /** When true, the map camera pans to follow the animated character each frame */
  cameraFollow?: boolean
}

// ── Path interpolation helper ─────────────────────────────────────────────────

function interpolateAlongPath(
  path: Array<{ x: number; y: number }>,
  t: number,
): { x: number; y: number } {
  if (path.length === 0) return { x: 0, y: 0 }
  if (path.length === 1 || t <= 0) return path[0]
  if (t >= 1) return path[path.length - 1]

  let totalLen = 0
  const segLens: number[] = []
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
    segLens.push(d)
    totalLen += d
  }
  if (totalLen === 0) return path[0]

  const target = t * totalLen
  let accumulated = 0
  for (let i = 0; i < segLens.length; i++) {
    if (accumulated + segLens[i] >= target) {
      const segT = segLens[i] === 0 ? 0 : (target - accumulated) / segLens[i]
      return {
        x: path[i].x + (path[i + 1].x - path[i].x) * segT,
        y: path[i].y + (path[i + 1].y - path[i].y) * segT,
      }
    }
    accumulated += segLens[i]
  }
  return path[path.length - 1]
}

export interface MovementLine {
  /** Unique key for React rendering; falls back to `characterId-style` if omitted */
  id?: string
  characterId: string
  color: string
  points: [number, number][]
  distanceLabel?: string
  /** 'waypoint' = in-chapter path (dashed), 'travel' = inter-chapter travel (solid) */
  style?: 'waypoint' | 'travel'
}

export interface ScaleCalibrationPoint { x: number; y: number }

export interface MeasureLine {
  p1: ScaleCalibrationPoint
  p2: ScaleCalibrationPoint
  label: string
}

export interface EchoMarker {
  markerId: string
  x: number
  y: number
  counterpartTimelineName: string
  eventCount: number
}

/** Full-journey polyline for a single character across all chapters */
export interface JourneyLine {
  characterId: string
  color: string
  points: [number, number][]
}

interface LeafletMapCanvasProps {
  /**
   * Reading mode. The toolbar buttons are already hidden by the gate, but the
   * canvas is direct manipulation — dragging a pin writes just as surely as a
   * button does, and a reader editing a downloaded book loses the edit anyway
   * the next time they re-download it.
   */
  readOnly?: boolean
  layer: MapLayer
  imageUrl: string
  markers: LocationMarker[]
  charPins: CharacterPin[]
  movementLines: MovementLine[]
  isDraggingCharacter: boolean
  /** True while the sidebar's crosshair is armed and waiting for a tap. */
  placingCharacter?: boolean
  onMarkerClick: (markerId: string) => void
  onMapClick: (x: number, y: number) => void
  onDrillDown: (mapLayerId: string) => void
  onCharacterDrop: (characterId: string, markerId: string) => void
  onCharacterDropOnEmpty?: (characterId: string, x: number, y: number) => void
  onCharacterClick?: (characterId: string) => void
  pinAnimation?: PinAnimation | null
  onAnimationEnd?: () => void
  mapRef?: React.RefObject<L.Map | null>
  scaleMode?: boolean
  onScalePoints?: (p1: ScaleCalibrationPoint, p2: ScaleCalibrationPoint) => void
  showSubMapLinks?: boolean
  locationStatuses?: Record<string, string>
  /** When set, pan to this [y, x] position after FitBounds on mount (used for cross-layer character focus) */
  initialCenter?: [number, number] | null
  /** When set with initialCenter, restore this zoom on mount instead of fitting (used to hold the view across floor switches) */
  initialZoom?: number | null
  /** Reports the current view (center [y, x] + zoom) as the user pans/zooms */
  onViewChange?: (center: [number, number], zoom: number) => void
  /** When set, draws a measurement line between two points with a distance label */
  measureLine?: MeasureLine | null
  /** Ghost pins — outer-timeline characters shown as a dimmed overlay when the inner depth track is active */
  ghostPins?: GhostPin[]
  /** Echo rings — amber dashed circles marking locations that exist in a historical-echo counterpart timeline */
  echoMarkers?: EchoMarker[]
  /** Called when the user clicks an echo ring */
  onEchoRingClick?: (markerId: string) => void
  /** When false, location markers render as dots instead of full pill labels */
  showLocationLabels?: boolean
  /** Full-journey polylines — one per character, spanning all chapters */
  journeyLines?: JourneyLine[]
  /** Persistent route polylines (roads, rivers, etc.) — always visible */
  mapRoutes?: MapRoute[]
  /** Route marker positions: markerId → [lat, lng] */
  routeMarkerPositions?: Map<string, [number, number]>
  /** Region polygons with optional per-event fill tint */
  mapRegions?: MapRegion[]
  /** regionId → status at the active event */
  regionStatuses?: Map<string, MapRegionStatus>
  /** In-progress region draw vertices — shown as a preview polygon */
  drawRegionVertices?: Array<{ x: number; y: number }>
  /** When true, every canvas click calls onMapClick directly (no addMode gate) */
  directMapClick?: boolean
  /** In-progress route draw points — shown as a preview polyline */
  drawRoutePoints?: [number, number][]
  /** Called when the user clicks a persistent route polyline */
  onRouteClick?: (routeId: string) => void
  /** Called when the user clicks a persistent region polygon */
  onRegionClick?: (regionId: string) => void
  /** Called when the user clicks the sub-map badge on a linked region */
  onRegionDrillDown?: (mapLayerId: string) => void
  /** Context menu extra actions */
  onContextAddLabel?: (x: number, y: number) => void
  onContextStartRoute?: (x: number, y: number) => void
  onContextStartRegion?: (x: number, y: number) => void
  /** ID of the currently selected route (highlighted on canvas) */
  selectedRouteId?: string | null
  /** ID of the currently selected region (highlighted on canvas) */
  selectedRegionId?: string | null
  /** Free-text annotation labels placed on the canvas */
  mapAnnotations?: MapAnnotation[]
  /** Called when the user clicks an annotation */
  onAnnotationClick?: (annotationId: string) => void
  /** ID of the currently selected annotation */
  selectedAnnotationId?: string | null
  /** True while drawing a route — character pins, regions, routes, and annotations let clicks pass through while location markers stay clickable for named stops. */
  drawingRoute?: boolean
  /** True while drawing a region — all overlays and pins let clicks pass straight to the map. */
  drawingRegion?: boolean
}

// ── Component ─────────────────────────────────────────────────────────────────
export function LeafletMapCanvas({
  readOnly,
  layer, imageUrl, markers, charPins, movementLines,
  isDraggingCharacter, placingCharacter = false, onMarkerClick, onMapClick, onDrillDown,
  onCharacterDrop, onCharacterDropOnEmpty, onCharacterClick, mapRef: externalMapRef,
  scaleMode, onScalePoints, showSubMapLinks = true, locationStatuses = {},
  pinAnimation, onAnimationEnd, initialCenter, initialZoom, onViewChange, measureLine, ghostPins,
  echoMarkers, onEchoRingClick, showLocationLabels = true, journeyLines = [],
  mapRoutes = [], routeMarkerPositions, mapRegions = [], regionStatuses, drawRegionVertices,
  directMapClick = false, drawingRoute = false, drawingRegion = false, drawRoutePoints,
  onRouteClick, onRegionClick, selectedRouteId, selectedRegionId,
  onRegionDrillDown,
  onContextAddLabel, onContextStartRoute, onContextStartRegion,
  mapAnnotations = [], onAnnotationClick, selectedAnnotationId,
}: LeafletMapCanvasProps) {
  useEffect(() => {
    document.addEventListener('error', dropBrokenPortrait, true)
    return () => document.removeEventListener('error', dropBrokenPortrait, true)
  }, [])
  /*
    Both ways of putting a character somewhere aim at a location marker — the
    drag from the sidebar and the armed crosshair — so both have to lift the
    markers above the character pins that otherwise cover them. One flag, so the
    next gesture that aims at a marker cannot be added to only half of it.
  */
  const markersAreTargets = isDraggingCharacter || placingCharacter
  const { setIsAnimating } = useAppStore()
  // The marker the reader has open keeps its name even in a crowd.
  const selectedMarkerId = useAppStore((st) => st.selectedLocationMarkerId)
  const internalMapRef = useRef<L.Map | null>(null)
  const mapRef         = externalMapRef ?? internalMapRef
  // Imperative character marker management — bypasses react-leaflet's position-prop mechanism
  const charMarkersRef  = useRef<Map<string, L.Marker>>(new Map()) // per-char, during animation
  const groupMarkersRef = useRef<Map<string, L.Marker>>(new Map()) // per-pos-group, when idle
  const ghostMarkersRef = useRef<Map<string, L.Marker>>(new Map())        // ghost pins — never animated
  const echoMarkersRef  = useRef<Map<string, L.CircleMarker>>(new Map()) // echo rings — historical echo
  const animFrameRef    = useRef<number | null>(null)
  const runningAnimKeyRef = useRef<number | null>(null) // guard: skip re-init for same animation key
  const [leafletMap, setLeafletMap] = useState<L.Map | null>(null)
  const [isViewportReady, setIsViewportReady] = useState(false)
  const [mapZoom, setMapZoom]         = useState(0)
  const charPinsRef     = useRef(charPins)   // always-fresh snapshot for RAF callbacks
  const mapZoomRef      = useRef(mapZoom)
  const [addMode, setAddMode]         = useState(false)
  const addModeRef                    = useRef(false)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [scalePoint1, setScalePoint1] = useState<ScaleCalibrationPoint | null>(null)
  const onMapClickRef      = useRef<(latlng: L.LatLng) => void>(() => {})
  const onMarkerClickRef   = useRef(onMarkerClick)
  const onCharacterDropRef = useRef(onCharacterDrop)
  const markersRef         = useRef(markers)

  const onCharacterDropOnEmptyRef = useRef(onCharacterDropOnEmpty)
  const onCharacterClickRef       = useRef(onCharacterClick)
  onMarkerClickRef.current          = onMarkerClick
  onCharacterDropRef.current        = onCharacterDrop
  onCharacterDropOnEmptyRef.current = onCharacterDropOnEmpty
  onCharacterClickRef.current       = onCharacterClick
  charPinsRef.current               = charPins
  mapZoomRef.current                = mapZoom
  markersRef.current                = markers

  // Which markers can show their name without burying a neighbour's. Recomputed
  // on zoom, so names come back as the map spreads out; the highlighted marker
  // keeps its label regardless, because that is the one being asked about.
  // MW-4: region polygons on this layer write their own name across what they
  // cover, so a pin of the same name standing inside one is the second copy.
  const namedAreas = useMemo(
    () => mapRegions.filter((r) => r.vertices.length >= 3).map((r) => ({ name: r.name, vertices: r.vertices })),
    [mapRegions],
  )
  const people = useMemo(
    () => charPins.filter((p) => typeof p.x === 'number' && typeof p.y === 'number').map((p) => ({ x: p.x, y: p.y })),
    [charPins],
  )
  /*
    While a character is being placed the places rise above the pins, so a tap
    on an occupied place reaches it: its pill is its target then, and a place
    reduced to a dot under a character pill could not be tapped through it.
  */
  const labelledIds = useMemo(
    () => labelledMarkers(markers, mapZoom, selectedMarkerId ? [selectedMarkerId] : [], namedAreas, markersAreTargets ? [] : people),
    [markers, mapZoom, selectedMarkerId, namedAreas, people, markersAreTargets],
  )

  const w      = layer.imageWidth
  const h      = layer.imageHeight
  const bounds = useMemo<L.LatLngBoundsExpression>(() => [[0, 0], [h, w]], [h, w])

  onMapClickRef.current = (latlng: L.LatLng) => {
    if (scaleMode) {
      const pt = { x: latlng.lng, y: latlng.lat }
      if (!scalePoint1) {
        setScalePoint1(pt)
      } else {
        onScalePoints?.(scalePoint1, pt)
        setScalePoint1(null)
      }
      return
    }
    if (directMapClick) {
      onMapClick(latlng.lng, latlng.lat)
      return
    }
    if (!addModeRef.current) return
    onMapClick(latlng.lng, latlng.lat)
    addModeRef.current = false
    setAddMode(false)
  }

  useEffect(() => {
    const handler = () => { addModeRef.current = true; setAddMode(true) }
    const cancel = () => { addModeRef.current = false; setAddMode(false) }
    window.addEventListener('wb:map:startAddMarker', handler)
    window.addEventListener('wb:map:cancelAddMarker', cancel)
    return () => {
      window.removeEventListener('wb:map:startAddMarker', handler)
      window.removeEventListener('wb:map:cancelAddMarker', cancel)
    }
  }, [])

  useEffect(() => {
    if (!scaleMode) setScalePoint1(null)
  }, [scaleMode])

  /**
   * While Measure (or Set scale) is armed, the canvas belongs to it.
   *
   * Every overlay used to take its own clicks, so the first click of a
   * measurement both placed the point *and* selected whatever region polygon
   * was underneath — opening its detail panel over the right of the map. On a
   * wide map that panel covered the spot meant for the second point and
   * swallowed the click, so the measurement could not be finished at all. A
   * mode that says "click two points on the map" has to own those two clicks.
   *
   * Done at the pane rather than per layer: Leaflet reads `interactive` when it
   * creates a layer, so flipping that prop on overlays that are already on the
   * map does nothing. Turning off pointer events for the panes that hold them
   * works however and whenever they were mounted, and lets the click through to
   * the map underneath — which is the half that makes the measurement land.
   */

  // ── Imperative character marker helpers ──────────────────────────────────────

  // (Re)build group markers from scratch. Called when not animating or when an
  // animation finishes. Always removes all existing group markers first so each
  // call produces a fully up-to-date set with the correct icons and drag state.
  function buildGroupMarkers(map: L.Map, pins: CharacterPin[], zoom: number) {
    for (const [, m] of groupMarkersRef.current) m.remove()
    groupMarkersRef.current.clear()

    const groups = new Map<string, CharacterPin[]>()
    for (const pin of pins) {
      if (typeof pin.x !== 'number' || typeof pin.y !== 'number') continue
      const key = `${Math.round(pin.x)},${Math.round(pin.y)}`
      const g = groups.get(key) ?? []
      g.push(pin)
      groups.set(key, g)
    }

    for (const [key, group] of groups) {
      const first = group[0]
      const isSingle = group.length === 1
      const marker = L.marker([first.y, first.x], {
        icon: makeCharacterGroupIcon(group, zoom),
        // Named by who is there (UX-3-8).
        title: group.map((g) => g.character.name).join(', '),
        zIndexOffset: 1000,
        draggable: isSingle && !first.inSubMap && !readOnly,
      }).addTo(map)

      if (isSingle) {
        marker.on('click', () => onCharacterClickRef.current?.(first.character.id))
        marker.on('dragend', (e) => {
          const lm = e.target as L.Marker
          const latlng = lm.getLatLng()
          const m2 = mapRef.current
          if (!m2) { lm.setLatLng([first.y, first.x]); return }
          const dropPt = m2.latLngToContainerPoint(latlng)
          let nearest: LocationMarker | null = null
          let minDist = Infinity
          for (const loc of markersRef.current) {
            const pt = m2.latLngToContainerPoint([loc.y, loc.x])
            const dist = Math.hypot(dropPt.x - pt.x, dropPt.y - pt.y)
            if (dist < minDist) { minDist = dist; nearest = loc }
          }
          if (nearest && minDist < 60) {
            onCharacterDropRef.current(first.character.id, nearest.id)
            lm.setLatLng([nearest.y, nearest.x])
          } else {
            lm.setLatLng([first.y, first.x])
            onCharacterDropOnEmptyRef.current?.(first.character.id, latlng.lng, latlng.lat)
          }
        })
      } else {
        const content = document.createElement('div')
        content.style.minWidth = '110px'
        /*
          MW-8: a single pin opens a character's panel and their journey strip;
          a cluster opened this list, and nothing said the two were related. The
          rows *are* the route — each one calls the same handler a single pin
          does — so the heading says so rather than leaving it to be discovered.
        */
        const title = document.createElement('p')
        title.style.cssText = `font-size:11px;font-weight:bold;margin-bottom:4px;color:hsl(var(--ring));font-family:var(--font-body);`
        title.textContent = 'At this location — pick one to open their journey:'
        content.appendChild(title)
        for (const pin of group) {
          const btn = document.createElement('button')
          btn.style.cssText = `display:block;width:100%;text-align:left;padding:2px 4px;font-size:12px;cursor:pointer;border-radius:3px;background:none;border:none;font-family:var(--font-body);`
          // MW-7: this read "(sub-map)" — the same word on fourteen of sixteen
          // rows, saying only that the character is elsewhere and never where.
          btn.textContent = pin.inSubMap
            ? `${pinName(pin)} · in ${pin.subMapName ?? 'a sub-map'}`
            : pinName(pin)
          btn.addEventListener('click', () => onCharacterClickRef.current?.(pin.character.id))
          btn.addEventListener('mouseenter', () => { btn.style.background = 'hsl(var(--accent))' })
          btn.addEventListener('mouseleave', () => { btn.style.background = 'none' })
          content.appendChild(btn)
        }
        /*
          MW-6: a pin holding sixteen characters opened a list taller than the
          space above it, and its first rows rendered off the top of the canvas
          behind the floating toolbar — not scrolled into view and unreachable.

          `maxHeight` makes the list scroll inside the popup instead of growing
          past the viewport, and the auto-pan padding keeps the whole popup clear
          of the toolbar rather than merely inside the map.
        */
        marker.bindPopup(content, {
          maxHeight: 220,
          autoPanPaddingTopLeft: L.point(16, 72),
          autoPanPaddingBottomRight: L.point(16, 16),
        })
      }

      groupMarkersRef.current.set(key, marker)
    }
  }

  // Main imperative marker effect — manages all character markers without JSX.
  // leafletMap is in deps so the effect re-runs once MapContainer has finished
  // its async initialisation (react-leaflet v5 creates the map via setContext).
  useEffect(() => {
    const map = leafletMap ?? mapRef.current
    if (!map || !isViewportReady) return

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current)
      animFrameRef.current = null
    }

    if (pinAnimation) {
      // Guard: skip re-init if this exact animation key is already running
      if (pinAnimation.key === runningAnimKeyRef.current) return
      runningAnimKeyRef.current = pinAnimation.key

      const { from, to, duration, fadeIn, waypoints, cameraFollow } = pinAnimation

      // Switch from group markers to per-character animation markers
      for (const [, m] of groupMarkersRef.current) m.remove()
      groupMarkersRef.current.clear()

      // Remove markers for characters that are no longer on this layer
      const pinIds = new Set(charPins.map(p => p.character.id))
      for (const [id, m] of charMarkersRef.current) {
        if (!pinIds.has(id)) { m.remove(); charMarkersRef.current.delete(id) }
      }

      // First appearances and cross-map arrivals may only have a destination.
      // They still need a mover and focus point for camera follow.
      const focusTarget = playbackFocusTarget(pinAnimation)
      const movingCharId = focusTarget?.characterId ?? null

      // Create / reposition per-character markers at their FROM positions
      for (const pin of charPins) {
        const id = pin.character.id
        const fromPos = from[id] ?? to[id]
        if (!fromPos || !Number.isFinite(fromPos.x) || !Number.isFinite(fromPos.y)) continue

        const icon = makeCharacterGroupIcon([pin], mapZoomRef.current)
        let marker = charMarkersRef.current.get(id)
        if (!marker) {
          marker = L.marker([fromPos.y, fromPos.x], {
            icon, zIndexOffset: 1000, interactive: true, title: pin.character.name,
          }).addTo(map)
          marker.on('click', () => onCharacterClickRef.current?.(id))
          charMarkersRef.current.set(id, marker)
        } else {
          marker.setIcon(icon)
          marker.setLatLng([fromPos.y, fromPos.x])
        }

        if (fadeIn?.includes(id)) {
          const el = marker.getElement()
          if (el) el.style.opacity = '0'
        }
      }

      // Frame the moving character more closely than the fitted full-map view.
      // Subsequent animation frames keep this zoom while following the pin.
      if (cameraFollow && focusTarget) {
        map.setView(
          [focusTarget.position.y, focusTarget.position.x],
          playbackFocusZoom(map.getZoom(), map.getMinZoom(), map.getMaxZoom()),
          { animate: false },
        )
      }

      setIsAnimating(true)

      // RAF loop
      const start = performance.now()
      function tick() {
        const t = Math.min((performance.now() - start) / duration, 1)
        const eased = -(Math.cos(Math.PI * t) - 1) / 2 // ease-in-out sine

        for (const [id, marker] of charMarkersRef.current) {
          const toPos = to[id]
          if (!toPos) continue

          let pos: { x: number; y: number }
          const path = waypoints?.[id]
          if (path && path.length >= 2) {
            pos = interpolateAlongPath(path, eased)
          } else {
            const fromPos = from[id] ?? toPos
            pos = {
              x: fromPos.x + (toPos.x - fromPos.x) * eased,
              y: fromPos.y + (toPos.y - fromPos.y) * eased,
            }
          }

          if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) continue
          marker.setLatLng([pos.y, pos.x])

          if (fadeIn?.includes(id)) {
            const el = marker.getElement()
            if (el) el.style.opacity = String(eased)
          }

          // Camera follow: pan to keep the active mover centered
          if (cameraFollow && id === movingCharId) {
            mapRef.current?.panTo([pos.y, pos.x], { animate: false })
          }
        }

        if (t < 1) {
          animFrameRef.current = requestAnimationFrame(tick)
        } else {
          for (const id of (fadeIn ?? [])) {
            const el = charMarkersRef.current.get(id)?.getElement()
            if (el) el.style.opacity = ''
          }
          animFrameRef.current = null
          setIsAnimating(false)
          // Animation complete — switch back to group markers
          for (const [, m] of charMarkersRef.current) m.remove()
          charMarkersRef.current.clear()
          const currentMap = mapRef.current
          if (currentMap) buildGroupMarkers(currentMap, charPinsRef.current, mapZoomRef.current)
          onAnimationEnd?.()
        }
      }

      tick()

    } else {
      // Not animating — use stable group markers
      runningAnimKeyRef.current = null
      for (const [, m] of charMarkersRef.current) m.remove()
      charMarkersRef.current.clear()
      buildGroupMarkers(map, charPins, mapZoom)
    }

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current)
        animFrameRef.current = null
        runningAnimKeyRef.current = null
        setIsAnimating(false)
      }
    }
  }, [pinAnimation, charPins, leafletMap, isViewportReady, readOnly]) // eslint-disable-line react-hooks/exhaustive-deps

  // Update icon sizes when zoom changes, without interrupting any running animation
  useEffect(() => {
    const zoom = mapZoom
    for (const [id, marker] of charMarkersRef.current) {
      const pin = charPinsRef.current.find(p => p.character.id === id)
      if (pin) marker.setIcon(makeCharacterGroupIcon([pin], zoom))
    }
    for (const [key, marker] of groupMarkersRef.current) {
      const [xs, ys] = key.split(',')
      const rx = parseInt(xs), ry = parseInt(ys)
      const group = charPinsRef.current.filter(p => Math.round(p.x) === rx && Math.round(p.y) === ry)
      if (group.length > 0) marker.setIcon(makeCharacterGroupIcon(group, zoom))
    }
  }, [mapZoom])  

  // Ghost marker effect — fully decoupled from the animation system.
  // Ghost pins never animate; they just snap to updated positions when outerEventId changes.
  useEffect(() => {
    const map = leafletMap ?? mapRef.current
    if (!map) return
    const ghosts = ghostMarkersRef.current
    for (const [, m] of ghosts) { try { m.remove() } catch { /* ok */ } }
    ghosts.clear()
    for (const pin of ghostPins ?? []) {
      if (!Number.isFinite(pin.x) || !Number.isFinite(pin.y)) continue
      const marker = L.marker([pin.y, pin.x], {
        icon: makeGhostIcon(pin, mapZoom),
        title: `${pin.name} — ${pin.outerTimelineName}`,
        zIndexOffset: 900, // below regular character pins (1000)
        interactive: true,
        draggable: false,
      })
      .bindTooltip(
        `${pin.name} — ${pin.outerTimelineName}${pin.outerEventTitle ? '\n' + pin.outerEventTitle : ''}`,
        { permanent: false, direction: 'top' }
      )
      .addTo(map)
      ghosts.set(pin.characterId, marker)
    }
    return () => {
      for (const [, m] of ghosts) { try { m.remove() } catch { /* ok */ } }
      ghosts.clear()
    }
  }, [leafletMap, ghostPins, mapZoom]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Echo rings (historical echo) ──────────────────────────────────────────
  // Dashed amber circles drawn beneath location markers; always-on, not animated.
  useEffect(() => {
    const map = leafletMap ?? mapRef.current
    if (!map) return
    const echoes = echoMarkersRef.current
    for (const [, c] of echoes) { try { c.remove() } catch { /* ok */ } }
    echoes.clear()
    for (const em of echoMarkers ?? []) {
      if (!Number.isFinite(em.x) || !Number.isFinite(em.y)) continue
      const circle = L.circleMarker([em.y, em.x], {
        radius: 18,
        fill: false,
        color: 'hsl(38 92% 50%)',
        weight: 2,
        dashArray: '5 4',
        interactive: true,
      })
        .bindTooltip(
          `${escapeHtml(em.counterpartTimelineName)} — ${em.eventCount} scene${em.eventCount !== 1 ? 's' : ''}`,
          { permanent: false, direction: 'top' },
        )
        .on('click', (e) => { L.DomEvent.stopPropagation(e); onEchoRingClick?.(em.markerId) })
        .addTo(map)
      echoes.set(em.markerId, circle)
    }
    return () => {
      for (const [, c] of echoes) { try { c.remove() } catch { /* ok */ } }
      echoes.clear()
    }
  }, [leafletMap, echoMarkers]) // eslint-disable-line react-hooks/exhaustive-deps

  // Remove all character markers when the component unmounts
  useEffect(() => {
    // Capture the (stable) ref Maps at mount so the unmount cleanup reads them
    // without tripping the "ref may have changed" lint (they never reassign).
    const chars = charMarkersRef.current, groups = groupMarkersRef.current
    const ghosts = ghostMarkersRef.current, echoes = echoMarkersRef.current
    return () => {
      if (animFrameRef.current) { cancelAnimationFrame(animFrameRef.current); animFrameRef.current = null }
      chars.forEach(m => { try { m.remove() } catch { /* map may be gone */ } })
      groups.forEach(m => { try { m.remove() } catch { /* map may be gone */ } })
      ghosts.forEach(m => { try { m.remove() } catch { /* map may be gone */ } })
      echoes.forEach(c => { try { c.remove() } catch { /* map may be gone */ } })
    }
  }, [])

  function findNearestMarker(clientX: number, clientY: number, el: HTMLElement): LocationMarker | null {
    const map = mapRef.current
    if (!map) return null
    const rect   = el.getBoundingClientRect()
    const dropPt = L.point(clientX - rect.left, clientY - rect.top)
    let nearest: LocationMarker | null = null
    let minDist = Infinity
    for (const m of markersRef.current) {
      const pt   = map.latLngToContainerPoint([m.y, m.x])
      const dist = Math.hypot(dropPt.x - pt.x, dropPt.y - pt.y)
      if (dist < minDist) { minDist = dist; nearest = m }
    }
    return minDist < 60 ? nearest : null
  }

  return (
    <div
      // On the wrapper, not on MapContainer: react-leaflet hands `className` to
      // the container div when it creates the map and never again, so a class
      // that has to come and go cannot live there.
      className={`relative h-full w-full${scaleMode || drawingRegion ? ' pw-measuring' : drawingRoute ? ' pw-drawing-route' : ''}`}
      onDragOver={(e) => { if (isDraggingCharacter) e.preventDefault() }}
      onDrop={(e) => {
        e.preventDefault()
        const characterId = e.dataTransfer.getData('characterId')
        if (!characterId) return
        const nearest = findNearestMarker(e.clientX, e.clientY, e.currentTarget)
        if (nearest) onCharacterDropRef.current(characterId, nearest.id)
      }}
      onClick={() => setContextMenu(null)}
    >
      {addMode && (
        <div className="pointer-events-none absolute inset-0 z-[1000] flex items-start justify-center pt-4">
          <div className="rounded-md bg-blue-600 px-3 py-1.5 text-xs text-white shadow-lg">
            Click on the map to place the location
          </div>
        </div>
      )}
      {scaleMode && (
        <div className="pointer-events-none absolute inset-0 z-[1000] flex items-start justify-center pt-4">
          <div className="rounded-md bg-amber-600 px-3 py-1.5 text-xs text-white shadow-lg">
            {scalePoint1 ? 'Now click the second point' : 'Click the first point on the map'}
          </div>
        </div>
      )}
      {isDraggingCharacter && (
        <div className="pointer-events-none absolute inset-0 z-[1000] flex items-start justify-center pt-4">
          <div className="rounded-md bg-blue-600 px-3 py-1.5 text-xs text-white shadow-lg">
            Drop on a location marker to place the character there
          </div>
        </div>
      )}

      <MapContainer
        ref={mapRef}
        crs={L.CRS.Simple}
        center={[h / 2, w / 2]}
        zoom={0}
        style={{ height: '100%', width: '100%' }}
        maxZoom={4} zoomSnap={0.25}
        // Each floor and sub-map mounts a new Leaflet instance. A pending CSS
        // zoom transition can finish after its old map pane is removed and then
        // crash in Leaflet's _onZoomTransitionEnd while a reader drills between
        // gateways. The app's own layer transition still animates the change.
        zoomAnimation={false}
        // The top band belongs to the floating map controls (MapToolbar /
        // MapFilterBar), so zoom moves to the bottom-right corner.
        zoomControl={false}
      >
        <ZoomControl position="bottomright" />
        <MapInstanceTracker onReady={(m) => { mapRef.current = m; setLeafletMap(m) }} />
        <FitBounds
          bounds={bounds}
          initialCenter={initialCenter}
          initialZoom={initialZoom}
          playbackFocus={pinAnimation?.cameraFollow ? playbackFocusTarget(pinAnimation) : null}
          onReady={() => setIsViewportReady(true)}
        />
        <ZoomTracker onZoomChange={setMapZoom} />
        {onViewChange && <ViewTracker onViewChange={onViewChange} />}
        {/* No address, no overlay: a map whose picture is missing draws its places on the bare canvas (UX-3-1, UX-3-25). */}
        {/* The picture says what it is: it was an image with no alt (UX-3-8). */}
        {imageUrl && <ImageOverlay url={imageUrl} bounds={bounds} alt={`Map: ${layer.name}`} />}
        <ClickHandler onMapClickRef={onMapClickRef} />
        <ContextMenuHandler onContextMenu={setContextMenu} disabled={directMapClick || readOnly} />

        {/* In-progress region draw preview */}
        {drawRegionVertices && drawRegionVertices.length >= 2 && (
          <Polygon
            positions={drawRegionVertices.map((v) => [v.y, v.x] as [number, number])}
            pathOptions={{ color: '#22d3ee', fillColor: '#22d3ee', weight: 1.5, opacity: 0.8, fillOpacity: 0.15, dashArray: '4 4' }}
          />
        )}

        {/* Region polygons */}
        {mapRegions.map((region) => {
          const verts = region.vertices.map((v) => [v.y, v.x] as [number, number])
          if (verts.length < 3) return null
          const status = regionStatuses?.get(region.id) ?? 'active'
          const isRegionSelected = selectedRegionId === region.id
          const fillOpacity = status === 'destroyed' ? 0.08 : status === 'abandoned' ? 0.12 : region.opacity * 0.45
          const color = region.fillColor
          return (
            <Polygon
              key={region.id}
              positions={verts}
              pathOptions={{
                color,
                fillColor: color,
                weight: isRegionSelected ? 2.5 : 1.5,
                opacity: isRegionSelected ? 1 : 0.7,
                fillOpacity: isRegionSelected ? Math.min(fillOpacity + 0.1, 0.7) : fillOpacity,
                dashArray: isRegionSelected ? '5 4' : undefined,
              }}
              eventHandlers={{ click: () => onRegionClick?.(region.id) }}
            >
              <Tooltip direction="center" permanent className="region-label-tooltip">
                <span style={{ fontSize: '10px', fontWeight: 600 }}>{region.name}</span>
              </Tooltip>
            </Polygon>
          )
        })}

        {/* Sub-map badge markers for linked regions */}
        {mapRegions.filter((r) => r.linkedMapLayerId && r.vertices.length >= 3).map((region) => {
          const c = polygonCentroid(region.vertices)
          return (
            <Marker
              key={`region-badge-${region.id}`}
              position={[c.y, c.x]}
              icon={makeSubMapBadgeIcon()}
              // A marker's button is named by its title (UX-3-8).
              title={`Open the map inside ${region.name}`}
              zIndexOffset={600}
              eventHandlers={{ click: (e) => { e.originalEvent.stopPropagation(); onRegionDrillDown?.(region.linkedMapLayerId!) } }}
            />
          )
        })}

        {/* In-progress route draw preview */}
        {drawRoutePoints && drawRoutePoints.length >= 2 && (
          <Polyline
            positions={drawRoutePoints}
            pathOptions={{ color: '#a78bfa', weight: 2, opacity: 0.8, dashArray: '6 4' }}
          />
        )}

        {/* Persistent map routes */}
        {mapRoutes.map((route) => {
          const pts = route.waypoints
            .map((wp) =>
              typeof wp === 'string'
                ? routeMarkerPositions?.get(wp)
                : [wp.y, wp.x] as [number, number]
            )
            .filter((pt): pt is [number, number] => pt != null && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
          if (pts.length < 2) return null
          const isDashed = route.routeType === 'border' || route.routeType === 'trail'
          const isRouteSelected = selectedRouteId === route.id
          return (
            <Polyline
              key={route.id}
              positions={pts}
              pathOptions={{
                color: route.color ?? '#94a3b8',
                weight: isRouteSelected
                  ? (route.routeType === 'river' || route.routeType === 'sea_route' ? 5 : 4)
                  : (route.routeType === 'river' || route.routeType === 'sea_route' ? 3 : 2),
                opacity: isRouteSelected ? 1 : 0.75,
                dashArray: isDashed ? '4 6' : undefined,
              }}
              eventHandlers={{ click: () => onRouteClick?.(route.id) }}
            >
              <Tooltip sticky>{route.name}</Tooltip>
            </Polyline>
          )
        })}

        {/* Full journey trails (all-chapter paths) */}
        {journeyLines.map((line) =>
          line.points.length >= 2 && (
            <Polyline
              key={`journey-${line.characterId}`}
              positions={line.points}
              pathOptions={{ color: line.color, weight: 2, opacity: 0.35, dashArray: '4 6' }}
            />
          )
        )}

        {/* Movement lines */}
        {movementLines.map((line) =>
          line.points.length >= 2 && (
            <Polyline
              key={line.id ?? `${line.characterId}-${line.style ?? 'waypoint'}`}
              positions={line.points}
              pathOptions={
                line.style === 'travel'
                  ? { color: line.color, weight: 2, opacity: 0.55, dashArray: '2 8' }
                  : { color: line.color, weight: 2.5, opacity: 0.75, dashArray: '6 4' }
              }
            >
              {line.distanceLabel && (
                <Tooltip permanent direction="center" className="movement-distance-tooltip">
                  {line.distanceLabel}
                </Tooltip>
              )}
            </Polyline>
          )
        )}

        {/* Scale calibration markers */}
        {scalePoint1 && (
          <CircleMarker
            center={[scalePoint1.y, scalePoint1.x]}
            radius={6}
            pathOptions={{ color: '#f59e0b', fillColor: '#f59e0b', fillOpacity: 1, weight: 2 }}
          />
        )}

        {/* Distance measurement line */}
        {measureLine && (
          <>
            <Polyline
              positions={[[measureLine.p1.y, measureLine.p1.x], [measureLine.p2.y, measureLine.p2.x]]}
              pathOptions={{ color: '#22d3ee', weight: 2, opacity: 0.9, dashArray: '6 4' }}
            >
              <Tooltip permanent direction="center" className="movement-distance-tooltip">
                {measureLine.label}
              </Tooltip>
            </Polyline>
            <CircleMarker
              center={[measureLine.p1.y, measureLine.p1.x]}
              radius={5}
              pathOptions={{ color: '#22d3ee', fillColor: '#22d3ee', fillOpacity: 1, weight: 2 }}
            />
            <CircleMarker
              center={[measureLine.p2.y, measureLine.p2.x]}
              radius={5}
              pathOptions={{ color: '#22d3ee', fillColor: '#22d3ee', fillOpacity: 1, weight: 2 }}
            />
          </>
        )}

        {/*
          Location markers — guard against markers with missing coordinates
          (data integrity).

          W19-1: the markers rise above the character pins whenever they are the
          thing being aimed at, which is both gestures and not just the drag.
          Raising them for `isDraggingCharacter` alone left tap-to-place aiming
          at a target underneath the pins: a character pin covers its own
          location pin to within about three pixels, so tapping the middle of an
          occupied place selected the character standing there and opened their
          panel — over a hint still reading "Tap a location to place …" — while
          the placement quietly did not happen. Two people in one room is the
          ordinary case, and on touch the drag does not exist to fall back on.
        */}
        {markers.filter((m) => typeof m.x === 'number' && typeof m.y === 'number').map((marker) => (
          <Marker
            key={marker.id}
            position={[marker.y, marker.x]}
            icon={makeLocationIcon(marker.iconType, locationTypeLabel(marker), !!marker.linkedMapLayerId && showSubMapLinks, marker.name, markersAreTargets, locationStatuses[marker.id] ?? 'active', showLocationLabels && labelledIds.has(marker.id))}
            // The dot is a button; its title names it. Twenty-one on Fellowship's map had no name (UX-3-8).
            title={marker.name}
            zIndexOffset={markersAreTargets ? 2000 : -100}
            // A marker under the measuring point or route/region draw must not be
            // shoved aside by a drag while placing points.
            draggable={!readOnly && !scaleMode && !drawingRoute && !drawingRegion}
            eventHandlers={{
              click: () => onMarkerClickRef.current(marker.id),
              dragend: (e) => {
                // Belt and braces: `draggable` already prevents this, but the
                // write is the thing that matters and it should refuse on its
                // own rather than rely on a prop somebody may flip later.
                if (readOnly) return
                const { lat, lng } = (e.target as L.Marker).getLatLng()
                updateLocationMarker(marker.id, { x: lng, y: lat })
              },
            }}
          >
            {!drawingRoute && !drawingRegion && (
              <Popup maxWidth={200} autoPanPaddingTopLeft={L.point(8, 72)} autoPanPaddingBottomRight={L.point(8, 16)}>
                <div className="min-w-32">
                  <p className="font-semibold">{marker.name}</p>
                  {locationTypeLabel(marker) && (
                    <p className="text-xs opacity-70 mb-1">{kindLabel(locationTypeLabel(marker)!)}</p>
                  )}
                  {marker.description && <p className="text-xs mb-2">{marker.description}</p>}
                  {marker.linkedMapLayerId && (
                    <button onClick={() => onDrillDown(marker.linkedMapLayerId!)} className="text-xs text-blue-400 hover:underline">
                      Open sub-map →
                    </button>
                  )}
                </div>
              </Popup>
            )}
          </Marker>
        ))}

        {/* Free-text annotation labels */}
        {mapAnnotations.map((ann) => (
          <Marker
            key={ann.id}
            position={[ann.y, ann.x]}
            icon={makeAnnotationIcon(ann.text, ann.fontSize, ann.color, selectedAnnotationId === ann.id)}
            zIndexOffset={500}
            eventHandlers={{ click: (e) => { e.originalEvent.stopPropagation(); onAnnotationClick?.(ann.id) } }}
          />
        ))}

        {/* Character markers are managed imperatively by the useEffect above — no JSX here */}
      </MapContainer>

      {/* Right-click context menu */}
      {contextMenu && (
        <div
          className="absolute z-[2000] min-w-[160px] overflow-hidden rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--card))] py-1 shadow-lg"
          style={{ left: contextMenu.screenX, top: contextMenu.screenY }}
          onClick={(e) => e.stopPropagation()}
        >
          {[
            { glyph: '＋', label: 'Add Location', action: () => { onMapClick(contextMenu.mapX, contextMenu.mapY); setContextMenu(null) } },
            { glyph: '✎', label: 'Add Label', action: () => { onContextAddLabel?.(contextMenu.mapX, contextMenu.mapY); setContextMenu(null) } },
            { glyph: '╌', label: 'Start Route here', action: () => { onContextStartRoute?.(contextMenu.mapX, contextMenu.mapY); setContextMenu(null) } },
            { glyph: '⬡', label: 'Start Region here', action: () => { onContextStartRegion?.(contextMenu.mapX, contextMenu.mapY); setContextMenu(null) } },
          ].map(({ glyph, label, action }) => (
            <button
              key={label}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-[hsl(var(--accent))] transition-colors"
              onClick={action}
            >
              <span className="w-4 text-center text-[hsl(var(--muted-foreground))] text-xs">{glyph}</span>
              {label}
            </button>
          ))}
          <div className="my-1 border-t border-[hsl(var(--border))]" />
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-[hsl(var(--accent))] transition-colors"
            onClick={() => {
              navigator.clipboard.writeText(`${Math.round(contextMenu.mapX)}, ${Math.round(contextMenu.mapY)}`)
              setContextMenu(null)
            }}
          >
            <span className="w-4 text-center text-[hsl(var(--muted-foreground))] text-xs">⎘</span>
            Copy coordinates
          </button>
        </div>
      )}
    </div>
  )
}
