import { colorName } from '@/lib/colorName'
import { useState, useRef, useEffect, useMemo } from 'react'
import L from 'leaflet'
import { useParams } from 'react-router-dom'
import { Upload, Grid3x3, Map as MapIcon, X, Route, Sparkles, Type, Trash2, Crosshair, ImageUp, ImageOff, MapPin, MapPinOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { escapeCloses, somethingAbove } from '@/lib/escapeCloses'
import { useAppStore, useActiveMapLayerId } from '@/store'
import { useRootMapLayerState, updateMapLayer, deleteMapLevel, createBlankMapLayer, clearMapScale } from '@/db/hooks/useMapLayers'
import { useUndoAction } from '@/features/history'
import { EmptyMapHeader } from './EmptyMapHeader'
import { levelsInGroup } from '@/lib/mapLevels'
import { FloorSwitcher } from './FloorSwitcher'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/EmptyState'
import { LeafletMapCanvas } from './LeafletMapCanvas'
import { LocationDetailPanel } from './LocationDetailPanel'
import { CharacterSnapshotPanel } from './CharacterSnapshotPanel'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { UploadMapDialog } from './UploadMapDialog'
import { GenerateLocationsDialog } from './GenerateLocationsDialog'
import { AddLocationDialog } from './AddLocationDialog'
import { StoryNotesOverlay } from './StoryNotesOverlay'
import type { ScaleCalibrationPoint, MeasureLine, JourneyLine } from './LeafletMapCanvas'
import { pixelDist, formatDistance } from '@/lib/mapScale'
import { characterColor, resolvedSnapshotLayerId } from './mapUtils'
import { MapFilterBar, DEFAULT_MAP_FILTERS } from './MapFilterBar'
import type { MapFilters } from './MapFilterBar'
import { SetScaleDialog } from './SetScaleDialog'
import { LayersSection, CharactersSection, LocationsSection, UnmappedPlacesSection, UnmappedPlaceRows, ItemsSection, RoutesSection, RegionsSection } from './MapSidebar'
import { CharacterFilmStrip } from './CharacterFilmStrip'
import { RouteDrawHud, RegionDrawHud } from './DrawHuds'
import { RouteDetailPanel, RegionDetailPanel } from './RouteRegionDetailPanel'
import { MapAIDialog } from './MapAIDialog'
import { MapToolbar, MapInfoChip } from './MapToolbar'
import { useMapViewState } from './useMapViewState'
import { usePlaybackQueue } from './usePlaybackQueue'
import { sayPerson, fetchSnapshot, useWorldSnapshots } from '@/db/hooks/useSnapshots'
import { appendWaypoint } from '@/db/hooks/useMovements'
import { journalGroup } from '@/db/hooks/useOperations'
import { draftFromSnapshot, quickStateSays } from '@/lib/quickState'
import { useMapAnnotations, createMapAnnotation, updateMapAnnotation, deleteMapAnnotation } from '@/db/hooks/useMapAnnotations'
import { useAllLocationMarkers } from '@/db/hooks/useLocationMarkers'
import { useEvent, useChapter } from '@/db/hooks/useTimeline'
import type { LocationMarker } from '@/types'

// ─── MapView ──────────────────────────────────────────────────────────────────

function MapView({ worldId, layerId }: { worldId: string; layerId: string }) {
  const {
    layer, imageUrl, imageState, markers, allLayers, allMarkers, characters,
    activeEventId, orderedEvents,
    activeEvent, activeChapter, activeMomentLabel,
    snapshots, prevSnapshots,
    chapterPlacements, chapters,
    mapRoutes, mapRegions, regionStatusMap, routeMarkerPositions,
    locationStatusMap, charPins, ghostPins, echoMarkers, echoLocations,
    movementLines,
  } = useMapViewState(worldId, layerId)

  const {
    setSelectedLocationMarkerId, selectedLocationMarkerId, pushMapLayer,
    setActiveMapLayerId, swapActiveMapLayer, setIsAnimating, isPlayingStory, playbackSpeed,
    pendingFocusRouteId, setPendingFocusRouteId,
    pendingFocusRegionId, setPendingFocusRegionId,
    pendingFocusMarkerId, setPendingFocusMarkerId,
  } = useAppStore()

  // ── Local UI state ────────────────────────────────────────────────────────
  // Reading mode: the map is direct manipulation, so the canvas has to know.
  const gate = useGate()
  const [isDraggingCharacter, setIsDraggingCharacter] = useState(false)
  // On phones the side panels are a slide-in drawer so the map can use the full
  // width; on `lg`+ they're a static column (see the sidebar classes below).
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const crossLayerPanTargetRef = useRef<[number, number] | null>(null)
  // Live map view + a pending zoom to restore when switching floors (keeps the camera).
  const viewRef = useRef<{ center: [number, number]; zoom: number } | null>(null)
  const floorZoomRef = useRef<number | null>(null)
  const [addLevelOpen, setAddLevelOpen] = useState(false)
  const pinAnimationKeyRef = useRef(0)
  const [addLocationOpen, setAddLocationOpen] = useState(false)
  const [pendingPos, setPendingPos] = useState<{ x: number; y: number } | null>(null)
  const [pendingDropCharacterId, setPendingDropCharacterId] = useState<string | null>(null)
  // Touch-friendly placement: tap a character's crosshair, then tap a location.
  const [placingCharacterId, setPlacingCharacterId] = useState<string | null>(null)
  const [aiDialogOpen, setAiDialogOpen] = useState(false)
  const [genLocOpen, setGenLocOpen] = useState(false)
  const [replaceImageOpen, setReplaceImageOpen] = useState(false)
  const pushToast = useAppStore((st) => st.pushToast)
  // The same Undo the top bar's button and Ctrl+Z run, so it says what it undid.
  const undo = useUndoAction(worldId)
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null)
  /*
    PAN-2: selecting a character opened the right panel and the film strip
    together, costing the panel's width and a band of map height in one click,
    with no way to keep one without the other — the strip's own X cleared the
    selection, which closed the panel too.

    The strip can be put away on its own now, and stays away until it is asked
    for again: someone who dismissed it once was not asking to be shown it again
    by the next character they click.
  */
  const [journeyHidden, setJourneyHidden] = useState(false)
  const [scaleMode, setScaleMode] = useState(false)
  const [scaleDialog, setScaleDialog] = useState<{ pixelDist: number } | null>(null)
  const [measureMode, setMeasureMode] = useState(false)
  const [measureResult, setMeasureResult] = useState<{ distPx: number; p1: ScaleCalibrationPoint; p2: ScaleCalibrationPoint } | null>(null)

  /*
    Leaving the map pauses playback where it reached (D-4, UX-5-1). It used to
    keep walking the cursor on every other screen, where nothing showed it or
    could stop it and the top bar's steppers were off; for a reader it walked
    their place through the book.
  */
  useEffect(() => () => useAppStore.getState().leaveMapPlayback(), [])

  /*
    Said as it happens (UX-5-18). The scene playback reaches is the moment the
    whole app is now set to, and nothing announced it.
  */
  const [playbackSaid, setPlaybackSaid] = useState('')
  const wasPlaying = useRef(false)
  useEffect(() => {
    const scene = activeEvent && activeChapter ? `Ch. ${activeChapter.number}: ${activeEvent.title}` : null
    if (isPlayingStory && scene) setPlaybackSaid(`Playing ${scene}`)
    else if (wasPlaying.current && !isPlayingStory) setPlaybackSaid(scene ? `Playback stopped at ${scene}` : 'Playback stopped')
    wasPlaying.current = isPlayingStory
  }, [isPlayingStory, activeEvent?.id, activeChapter?.number]) // eslint-disable-line react-hooks/exhaustive-deps -- said once per scene, not per render of the records
  const [mapFilters, setMapFilters] = useState<MapFilters>(DEFAULT_MAP_FILTERS)
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null)
  const [drawingRoute, setDrawingRoute] = useState(false)
  const [routeWaypoints, setRouteWaypoints] = useState<Array<string | { x: number; y: number }>>([])
  const [drawingRegion, setDrawingRegion] = useState(false)
  const [regionVertices, setRegionVertices] = useState<Array<{ x: number; y: number }>>([])
  const [echoPopoverMarkerId, setEchoPopoverMarkerId] = useState<string | null>(null)
  const [annotateMode, setAnnotateMode] = useState(false)
  // Any of the right-hand detail panels being open narrows the room available
  // to the floating toolbar (see the controls band below).
  const rightPanelOpen = !!(selectedLocationMarkerId || selectedCharacterId || selectedRouteId || selectedRegionId)
  // "Click the canvas to do something" modes. The floating controls overlay the
  // top of the map, so while one of these is running they must let clicks
  // through — otherwise a location, label, or route/region vertex simply can't
  // be placed up there.
  const [addMarkerMode, setAddMarkerMode] = useState(false)
  const canvasClickMode =
    addMarkerMode || scaleMode || measureMode || annotateMode ||
    drawingRoute || drawingRegion || placingCharacterId != null
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null)
  const mapRef = useRef<L.Map | null>(null)

  // Escape backs out of any canvas-click mode. Until the controls started
  // floating over the map these modes were always cancellable by clicking their
  // toolbar button; now that the controls go click-through mid-mode, the
  // keyboard is the reliable way out.
  useEffect(() => {
    if (!canvasClickMode) return
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      setAddMarkerMode(false)
      window.dispatchEvent(new CustomEvent('wb:map:cancelAddMarker'))
      setScaleMode(false)
      setMeasureMode(false)
      setMeasureResult(null)
      setAnnotateMode(false)
      setPlacingCharacterId(null)
      setDrawingRoute(false)
      setRouteWaypoints([])
      setDrawingRegion(false)
      setRegionVertices([])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canvasClickMode])

  /*
    Escape closes the open panel, as Help says it does (UX-3-7): a location's,
    a route's, a region's or a character's stayed open. Not while a canvas mode
    runs, which Escape backs out of first (above), and not under a modal, whose
    own Escape is the one meant (`somethingAbove`): this listens first, in the capture phase, while it is still there.
  */
  const panelOpen = selectedLocationMarkerId !== null || selectedRouteId !== null || selectedRegionId !== null || selectedCharacterId !== null
  useEffect(() => {
    if (!panelOpen || canvasClickMode) return
    function onKey(e: KeyboardEvent) {
      if (!escapeCloses(e) || somethingAbove()) return
      // A measurement's result goes first (below): one Escape, one thing.
      if (measureResult) return
      setSelectedLocationMarkerId(null)
      setSelectedRouteId(null)
      setSelectedRegionId(null)
      setSelectedCharacterId(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [panelOpen, canvasClickMode, measureResult]) // eslint-disable-line react-hooks/exhaustive-deps

  /*
    A finished measurement's result goes with Escape too (UX-5-12). It has left
    Measure's mode by then, so the mode's Escape above was not listening, and
    only its ✕ took it away. Starting a route or a region takes it away as well:
    both sit bottom-centre, and the result covered the drawing's Undo and Save.
  */
  useEffect(() => {
    if (!measureResult || canvasClickMode) return
    function onKey(e: KeyboardEvent) {
      if (!escapeCloses(e) || somethingAbove()) return
      setMeasureResult(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [measureResult, canvasClickMode])
  useEffect(() => {
    if (drawingRoute || drawingRegion) setMeasureResult(null)
  }, [drawingRoute, drawingRegion])

  // ── Layer-switch transition (zoom-out → switch → zoom-in) ──────────────────
  type TransitionPhase = 'idle' | 'zooming-out' | 'zoomed-out' | 'zooming-in'
  const [transitionPhase, setTransitionPhase] = useState<TransitionPhase>('idle')
  const pendingLayerSwitchRef = useRef<string | null>(null)

  function requestLayerSwitch(targetId: string) {
    if (!isPlayingStory) { setActiveMapLayerId(targetId); return }
    setIsAnimating(true)
    pendingLayerSwitchRef.current = targetId
    setTransitionPhase('zooming-out')
  }

  // Once zoomed out: switch the layer, then trigger zoom-in on the new canvas
  useEffect(() => {
    if (transitionPhase !== 'zoomed-out') return
    const targetId = pendingLayerSwitchRef.current
    if (!targetId) return
    pendingLayerSwitchRef.current = null
    setActiveMapLayerId(targetId)
    // Double-rAF: new LeafletMapCanvas renders at zoomed-out styles first, then animate in
    requestAnimationFrame(() => requestAnimationFrame(() => setTransitionPhase('zooming-in')))
  }, [transitionPhase]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleCanvasTransitionEnd(e: React.TransitionEvent<HTMLDivElement>) {
    // Filter: only handle transitions on this div, only the opacity property
    if (e.target !== e.currentTarget || e.propertyName !== 'opacity') return
    if (transitionPhase === 'zooming-out') {
      setTransitionPhase('zoomed-out')
    } else if (transitionPhase === 'zooming-in') {
      setTransitionPhase('idle')
      setIsAnimating(false)
    }
  }

  /*
    Browsers do not guarantee a transitionend event when a transitioning tree
    is replaced. Cross-layer playback replaces LeafletMapCanvas between the
    fade-out and fade-in, so a missed event used to leave the new map at
    opacity zero and keep playback paused forever. The event remains the fast
    path; these timers are a bounded fallback that restores the same states.
  */
  useEffect(() => {
    if (transitionPhase !== 'zooming-out' && transitionPhase !== 'zooming-in') return
    const timer = window.setTimeout(() => {
      if (transitionPhase === 'zooming-out') {
        setTransitionPhase('zoomed-out')
      } else {
        setTransitionPhase('idle')
        setIsAnimating(false)
      }
    }, transitionPhase === 'zooming-out' ? 450 : 500)
    return () => window.clearTimeout(timer)
  }, [transitionPhase, setIsAnimating])

  const canvasTransitionStyle: React.CSSProperties = (() => {
    switch (transitionPhase) {
      case 'zooming-out':
        return { transform: 'scale(0.88)', opacity: 0, transition: 'transform 0.3s ease-in, opacity 0.3s ease-in' }
      case 'zoomed-out':
        return { transform: 'scale(0.88)', opacity: 0, transition: 'none' }
      case 'zooming-in':
        return { transform: 'scale(1)', opacity: 1, transition: 'transform 0.35s ease-out, opacity 0.35s ease-out' }
      default:
        return {}
    }
  })()

  const mapAnnotations = useMapAnnotations(layerId)

  // ── Playback queue ─────────────────────────────────────────────────────────
  const sceneMarkerId = orderedEvents.find((item) => item.id === activeEventId)?.locationMarkerId
  const sceneLayerId = allMarkers.find((item) => item.id === sceneMarkerId)?.mapLayerId
  const { pinAnimation, handlePlaybackAnimationEnd } = usePlaybackQueue({
    worldId, layerId, isPlayingStory, playbackSpeed, activeEventId,
    prevSnapshots, snapshots, allMarkers, mapRoutes, allLayers,
    pinAnimationKeyRef,
    requestLayerSwitch: (targetId) => {
      if (!sceneLayerId || targetId === sceneLayerId) requestLayerSwitch(targetId)
    },
  })

  // Follow the scene's actual place as playback advances. Some scenes begin
  // inside a submap without a character movement to drive the pin queue.
  useEffect(() => {
    if (!isPlayingStory || !activeEventId) return
    const event = orderedEvents.find((item) => item.id === activeEventId)
    const marker = allMarkers.find((item) => item.id === event?.locationMarkerId)
    if (marker?.mapLayerId && marker.mapLayerId !== layerId) setActiveMapLayerId(marker.mapLayerId)
  }, [activeEventId, isPlayingStory, layerId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Clear cross-layer pan target and floor-switch zoom once the new layer has mounted
  useEffect(() => {
    crossLayerPanTargetRef.current = null
    floorZoomRef.current = null
  }, [layerId])

  // ── Floors / levels ────────────────────────────────────────────────────────
  const groupFloors = layer?.levelGroupId ? levelsInGroup(allLayers, layer.levelGroupId) : []

  function switchFloor(floorId: string) {
    if (floorId === layerId) return
    // Hold the camera: restore the current center + zoom on the new floor.
    if (viewRef.current) {
      crossLayerPanTargetRef.current = viewRef.current.center
      floorZoomRef.current = viewRef.current.zoom
    }
    swapActiveMapLayer(floorId)
  }

  async function deleteFloor(floorId: string) {
    // If deleting the floor we're on, move to another floor first.
    if (floorId === layerId) {
      const other = groupFloors.find((f) => f.id !== floorId)
      if (other) swapActiveMapLayer(other.id)
    }
    // Re-points the building's drill-in link if the representative floor goes.
    await deleteMapLevel(floorId)
  }

  function renameFloor(floorId: string, label: string) {
    updateMapLayer(floorId, { levelLabel: label.trim() || 'Level' })
  }

  // ── Consume pending route/region focus from search palette ────────────────
  useEffect(() => {
    if (pendingFocusRouteId && mapRoutes.length > 0) {
      setSelectedRouteId(pendingFocusRouteId)
      focusOnRoute(pendingFocusRouteId)
      setPendingFocusRouteId(null)
    }
  }, [pendingFocusRouteId, mapRoutes]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (pendingFocusRegionId && mapRegions.length > 0) {
      setSelectedRegionId(pendingFocusRegionId)
      focusOnRegion(pendingFocusRegionId)
      setPendingFocusRegionId(null)
    }
  }, [pendingFocusRegionId, mapRegions]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (pendingFocusMarkerId && allMarkers.length > 0) {
      const marker = allMarkers.find((m) => m.id === pendingFocusMarkerId)
      if (marker) focusOnLocation(marker)
      setPendingFocusMarkerId(null)
    }
  }, [pendingFocusMarkerId, allMarkers]) // eslint-disable-line react-hooks/exhaustive-deps

  /*
    Arriving at the map puts you where the story is.

    A reader changes chapter as they read and then opens the map to see where
    everyone is — and landed on whichever layer the map was left on, which for
    *Moby-Dick* means the Atlantic while the scene is on the Pequod's deck.
    Every scene in all 41 shipped books carries a location, and every one of
    those books spreads them across more than one layer, so this is a layer
    switch more often than a pan. `focusOnLocation` already does both, and its
    own comment was written for exactly this case: a scene set inside a sub-map.

    Reading only. A writer arranging markers has a reason for the layer they
    left the map on, and moving it under them is the same rudeness in reverse;
    a reader has nothing in progress to lose.

    Once per visit, and guarded by a ref rather than by the layer: `MapView` is
    not keyed on `layerId`, so it survives the very switch this causes, and a
    reader who then drills into a sub-map is not dragged back out of it.
  */
  const arrivedRef = useRef(false)
  useEffect(() => {
    if (arrivedRef.current || !gate.active) return
    if (!activeEventId || allMarkers.length === 0) return
    const markerId = orderedEvents.find((e) => e.id === activeEventId)?.locationMarkerId
    if (!markerId) return
    /*
      A marker the gate is still holding back cannot arrive here — `allMarkers`
      is filtered — and a scene the reader has reached has had its own location
      revealed with it. Not found means a world whose markers have not loaded,
      so this waits for the next run rather than claiming a place it cannot find.
    */
    const marker = allMarkers.find((m) => m.id === markerId)
    if (!marker) return
    arrivedRef.current = true
    // Centred, not selected: selecting opens the location panel across the map,
    // and what was asked for was the map.
    focusOnLocation(marker, { select: false })
  }, [gate.active, activeEventId, allMarkers, orderedEvents]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Focus helpers ─────────────────────────────────────────────────────────
  /**
   * Bring a location into view. `select` also opens its detail panel, which is
   * right when the user asked for that location by name and wrong when they
   * only moved the time cursor: on a phone the panel is 85vw, so a scene change
   * would bury the map it was meant to show.
   */
  function focusOnLocation(marker: LocationMarker, { select = true }: { select?: boolean } = {}) {
    if (select) {
      setSelectedCharacterId(null)
      setSelectedLocationMarkerId(marker.id)
    }
    /*
      A place on another map means going there, not panning to its coordinates.
      This used to `panTo` unconditionally, so a scene set inside a sub-map slid
      the *current* map to a point that means nothing on it — the pin never came
      into view, because it is not on this image at all. `focusOnCharacter`
      below already crosses layers; this is the same move for a location.

      No reading-gate check here, and none is reachable: every caller finds its
      marker in `allMarkers`, which the gate filters, so a marker the reader has
      not met never arrives. A revealed marker's own map is revealed with it.
    */
    // A place that is not on a map has nowhere to be jumped to. It is listed
    // under "Not on a map", where the control is *put it on one* instead.
    if (!marker.mapLayerId) return
    if (marker.mapLayerId !== layerId) {
      crossLayerPanTargetRef.current = [marker.y, marker.x]
      pushMapLayer(marker.mapLayerId)
      return
    }
    // A gateway can replace the map immediately after this focus. Avoid a
    // pending Leaflet pan completing against panes that have been removed.
    mapRef.current?.panTo([marker.y, marker.x], { animate: false })
  }

  function focusOnRoute(routeId: string) {
    const route = mapRoutes.find((r) => r.id === routeId)
    if (!route) return
    const pts = route.waypoints
      .map((wp) => typeof wp === 'string' ? routeMarkerPositions.get(wp) : [wp.y, wp.x] as [number, number])
      .filter((pt): pt is [number, number] => pt != null && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
    if (pts.length === 0) return
    if (pts.length === 1) { mapRef.current?.panTo(pts[0]); return }
    const lats = pts.map((p) => p[0])
    const lngs = pts.map((p) => p[1])
    mapRef.current?.fitBounds(
      [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]],
      { padding: [48, 48], maxZoom: mapRef.current.getZoom() }
    )
  }

  function focusOnRegion(regionId: string) {
    const region = mapRegions.find((r) => r.id === regionId)
    if (!region || region.vertices.length === 0) return
    const lats = region.vertices.map((v) => v.y)
    const lngs = region.vertices.map((v) => v.x)
    mapRef.current?.fitBounds(
      [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]],
      { padding: [48, 48], maxZoom: mapRef.current.getZoom() }
    )
  }

  function focusOnCharacter(characterId: string) {
    const pin = charPins.find((p) => p.character.id === characterId)
    setSelectedLocationMarkerId(null)
    setSelectedCharacterId(characterId)
    if (pin && !pin.inSubMap) {
      mapRef.current?.panTo([pin.y, pin.x])
      return
    }
    const snap = snapshots.find((s) => s.characterId === characterId)
    if (!snap) return
    const targetMarker = allMarkers.find((m) => m.id === snap.currentLocationMarkerId)
    const targetLayerId = resolvedSnapshotLayerId(snap, allMarkers)
    if (!targetLayerId) return
    if (targetMarker) crossLayerPanTargetRef.current = [targetMarker.y, targetMarker.x]
    pushMapLayer(targetLayerId)
  }

  function focusOnItem(itemId: string) {
    const snap = snapshots.find((s) => s.inventoryItemIds.includes(itemId))
    if (snap) { focusOnCharacter(snap.characterId); return }
    const placement = chapterPlacements.find((p) => p.itemId === itemId)
    if (placement) {
      const marker = allMarkers.find((m) => m.id === placement.locationMarkerId)
      if (marker) focusOnLocation(marker)
    }
  }

  /*
    Listen for map-focus requests dispatched from the chapter timeline bar.
    Moving the time cursor pans to where the scene happens; it does not count
    as picking that location, so the detail panel stays shut.

    `layerId` is a dependency because the handler decides between panning and
    changing map by comparing against it, and `allMarkers` alone does not
    change when the map does — it is a live query on the world. So after any
    layer change the registered handler went on believing the old map was open,
    and a request for a place on *that* map panned the new one to coordinates
    belonging to the old. It took the arrival focus below, which switches layers
    without touching the marker table, to make that reliably reachable.
  */
  useEffect(() => {
    function handler(e: Event) {
      const markerId = (e as CustomEvent<{ markerId: string }>).detail.markerId
      const marker = allMarkers.find((m) => m.id === markerId)
      if (marker) focusOnLocation(marker, { select: false })
    }
    window.addEventListener('wb:map:focusMarker', handler)
    return () => window.removeEventListener('wb:map:focusMarker', handler)
  }, [allMarkers, layerId]) // eslint-disable-line react-hooks/exhaustive-deps

  /*
    A cursor move can reveal its own location. The focus event is dispatched in
    the same tick as the cursor update, while `allMarkers` still contains the
    previous reading gate; at a first visit to a new map the handler above
    therefore cannot find the marker and silently drops the move. Re-run the
    same focus once the gated marker list catches up. This also covers cursor
    changes from any future control without giving each one its own map code.

    Once per cursor move, though, not once per marker write. `allMarkers` is a
    live query, so it changes whenever any pin is placed or dragged — and a
    writer run placing pins on a sub-map was thrown back to the cursor scene's
    map within 100ms of every drop (T-1). A move is spent once it has been
    shown; only one still waiting for its marker to arrive is tried again.
    The cursor the map opened at counts as shown: arriving is the arrival
    effect's business, which leaves a writer's map where they left it.
  */
  const focusedFor = useRef<string | null>(activeEventId)
  useEffect(() => {
    if (!activeEventId || focusedFor.current === activeEventId) return
    const scene = orderedEvents.find((event) => event.id === activeEventId)
    const markerId = scene?.locationMarkerId
    const marker = markerId ? allMarkers.find((candidate) => candidate.id === markerId) : undefined
    // Not loaded yet, either of them: tried again when they are.
    if (!scene || (markerId && !marker)) return
    focusedFor.current = activeEventId
    if (marker) focusOnLocation(marker, { select: false })
  }, [activeEventId, allMarkers, orderedEvents]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Map export ────────────────────────────────────────────────────────────
  async function handleExportMap() {
    const mapEl = document.querySelector('.leaflet-container') as HTMLElement | null
    if (!mapEl) return

    const html2canvas = (await import('html2canvas')).default
    const canvas = await html2canvas(mapEl, {
      useCORS: true,
      allowTaint: true,
      logging: false,
    })

    const link = document.createElement('a')
    link.download = `${layer?.name ?? 'map'}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
  }

  // ── Scale & measure ───────────────────────────────────────────────────────
  function handleScalePoints(p1: ScaleCalibrationPoint, p2: ScaleCalibrationPoint) {
    const dist = pixelDist(p1.x, p1.y, p2.x, p2.y)
    setScaleMode(false)
    setScaleDialog({ pixelDist: dist })
  }

  function handleMeasurePoints(p1: ScaleCalibrationPoint, p2: ScaleCalibrationPoint) {
    const dist = pixelDist(p1.x, p1.y, p2.x, p2.y)
    setMeasureMode(false)
    setMeasureResult({ distPx: dist, p1, p2 })
  }

  // ── Map click handlers ────────────────────────────────────────────────────
  function handleMarkerClick(markerId: string) {
    if (drawingRoute) {
      setRouteWaypoints((prev) => {
        const last = prev[prev.length - 1]
        if (last === markerId) return prev
        return [...prev, markerId]
      })
      return
    }
    // Tap-to-place: if a character is armed for placement, drop it here.
    if (placingCharacterId) {
      const targetMarker = markers.find((m) => m.id === markerId)
      const charId = placingCharacterId
      setPlacingCharacterId(null)
      if (targetMarker) void placeCharacterAtMarker(charId, targetMarker)
      return
    }
    setSelectedCharacterId(null)
    setSelectedLocationMarkerId(markerId)
  }

  function handleCharacterClick(characterId: string) {
    /*
      While the crosshair is armed the map is a target, not a browser. A tap
      that lands on a character pin instead of the location under it must leave
      the crosshair armed rather than swap to somebody's panel — which is what
      it used to do, over a hint still asking for a location, with nothing
      placed and nothing said. The pins no longer cover the markers (see
      `markersAreTargets` in LeafletMapCanvas), so this is the case that should
      not arise; it costs nothing here and it fails visibly instead of quietly.
    */
    if (placingCharacterId || drawingRoute || drawingRegion) return
    setSelectedLocationMarkerId(null)
    setSelectedCharacterId((prev) => prev === characterId ? null : characterId)
  }

  // ── Character placement ───────────────────────────────────────────────────
  async function placeCharacterAtMarker(characterId: string, marker: LocationMarker) {
    if (!activeEventId) return
    /*
      The gate lives here rather than on the callers, because there are two of
      them and only one had it: dragging a character onto a marker checked, and
      tap-to-place — arm the crosshair in the sidebar, tap a location — did not,
      so a reader could move a character through the story and leave a trail
      behind them. A choke point means the next caller is safe by default, which
      is the argument `ReadingGateContext` already makes for the entity hooks.

      **Kept even though no test can kill it.** Both ways in are closed upstream
      now — the sidebar's crosshair is not rendered while reading, and the canvas
      is passed `readOnly`, which is what makes a character pin `draggable` or
      not — so removing this line leaves every test green. That usually argues
      for deleting a branch, and two were deleted elsewhere today on exactly
      that evidence. The asymmetry is what it guards: those shaped output, and
      this is the last thing between a reader and a silent rewrite of somebody
      else's book. A third caller arriving unguarded is a likelier mistake than
      this line being wrong.
    */
    if (gate.active) return
    // Where a record at this scene had them, for the trail — read whole (Part B2): a record here need not say the place.
    const existingInDb = await fetchSnapshot(characterId, activeEventId)
    const fromMarkerId = existingInDb ? snapshots.find((s) => s.characterId === characterId)?.currentLocationMarkerId : undefined
    // Moving a character writes two records — where they now are, and the trail
    // showing how they got there. Grouped so undo takes back both; otherwise
    // the character returns to the old location with the new route still drawn.
    await journalGroup(async () => {
      await sayPerson(worldId, characterId, activeEventId, { currentLocationMarkerId: marker.id, currentMapLayerId: marker.mapLayerId })
      await appendWaypoint(worldId, characterId, activeEventId, marker.id, fromMarkerId ?? undefined)
    })
  }

  async function handleCharacterDrop(characterId: string, markerId: string) {
    const targetMarker = markers.find((m) => m.id === markerId)
    if (!targetMarker) return
    await placeCharacterAtMarker(characterId, targetMarker)
  }

  // ── Display filtering ─────────────────────────────────────────────────────
  const visibleCharIds = mapFilters.characterIds.size > 0 ? mapFilters.characterIds : null

  // World snapshots for journey trails — only loaded when the filter is enabled
  const allWorldSnaps = useWorldSnapshots(mapFilters.showJourneys ? worldId : null)

  const journeyLines = useMemo<JourneyLine[]>(() => {
    if (!mapFilters.showJourneys || allWorldSnaps.length === 0) return []
    const eventOrderMap = new Map<string, number>()
    for (let i = 0; i < orderedEvents.length; i++) eventOrderMap.set(orderedEvents[i].id, i)
    const byChar = new Map<string, typeof allWorldSnaps>()
    for (const snap of allWorldSnaps) {
      if (!snap.currentLocationMarkerId || resolvedSnapshotLayerId(snap, allMarkers) !== layerId) continue
      if (!eventOrderMap.has(snap.eventId)) continue
      const arr = byChar.get(snap.characterId) ?? []
      arr.push(snap)
      byChar.set(snap.characterId, arr)
    }
    const lines: JourneyLine[] = []
    for (const [charId, snaps] of byChar) {
      const char = characters.find((c) => c.id === charId)
      if (!char) continue
      if (visibleCharIds && !visibleCharIds.has(charId)) continue
      const sorted = [...snaps].sort((a, b) => (eventOrderMap.get(a.eventId) ?? 0) - (eventOrderMap.get(b.eventId) ?? 0))
      const points: [number, number][] = []
      let lastMarkerId: string | null = null
      for (const snap of sorted) {
        if (!snap.currentLocationMarkerId || snap.currentLocationMarkerId === lastMarkerId) continue
        const m = allMarkers.find((mk) => mk.id === snap.currentLocationMarkerId)
        if (!m) continue
        points.push([m.y, m.x])
        lastMarkerId = snap.currentLocationMarkerId
      }
      if (points.length >= 2) lines.push({ characterId: charId, color: characterColor(charId), points })
    }
    return lines
  }, [mapFilters.showJourneys, allWorldSnaps, orderedEvents, layerId, characters, allMarkers, visibleCharIds])  

  // Keep the pin array stable while playback updates animation state. Creating
  // a fresh [] on every render makes LeafletMapCanvas tear down and restart its
  // animation effect indefinitely when character pins are hidden.
  const displayedCharPins = useMemo(() => !mapFilters.showCharacters ? []
    : visibleCharIds ? charPins.filter((p) => visibleCharIds.has(p.character.id))
    : charPins, [mapFilters.showCharacters, visibleCharIds, charPins])
  const displayedMovementLines = !mapFilters.showTrails ? []
    : visibleCharIds ? movementLines.filter((l) => visibleCharIds.has(l.characterId) || visibleCharIds.has(l.characterId.replace(/^travel-/, '')))
    : movementLines
  const displayedMarkers = !mapFilters.showLocations ? []
    : mapFilters.locationTypes.size > 0 ? markers.filter((m) => mapFilters.locationTypes.has(m.iconType))
    : markers

  const echoPopoverInfo   = echoPopoverMarkerId ? echoLocations.get(echoPopoverMarkerId) ?? null : null
  const echoPopoverMarker = echoPopoverMarkerId ? allMarkers.find((m) => m.id === echoPopoverMarkerId) ?? null : null

  if (!layer) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[hsl(var(--border))] border-t-[hsl(var(--ring))]" />
      </div>
    )
  }

  /*
    Why the picture is not drawn, said once above the map: one never set, one
    never downloaded, one that would not load. `null` when it is drawn.
  */
  const pictureNote = imageState === 'no-image'
    ? (gate.active
      ? 'No picture was ever drawn for this map. Nothing is being held back from you.'
      : 'This map has no picture yet. Add one, and its places stay with it, rescaled to the picture if needed.')
    : imageState === 'not-downloaded'
      ? (gate.active
        ? "This map's picture is not here: a book's pictures are kept in a separate bundle from its text. Everything marked on the map is still here, and nothing is being held back from you."
        : "This map's picture is not here. Worlds from the Library keep their pictures in a separate file, and this world was downloaded without it. Download the world again from the Library, or add a picture of your own. Everything marked on the map is still here.")
      : imageState === 'unreachable'
        ? (gate.active
          ? "This map's picture could not be loaded — it is kept on the web rather than in the book, so it needs a connection. Everything marked on the map is still here."
          : "This map's picture could not be loaded. It is linked from the web rather than stored here, and that address did not answer. Everything marked on the map is still here.")
        : null
  // A size to draw its places in. One with neither picture nor size has nothing to draw them on.
  const drawable = layer.imageWidth > 0 && layer.imageHeight > 0

  if (imageState === 'loading') {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[hsl(var(--border))] border-t-[hsl(var(--ring))]" />
      </div>
    )
  }

  return (
    <div className="relative flex h-full overflow-hidden">
      {/*
        UX-5-7: the map's own controls — the Show chips, Map tools, the levels —
        were about 220 Tab presses in on Dracula, after every row of the sidebar.
        The first stop in the screen, after *Skip to main content*, skips there.
        A button, not a link: the app's address is its hash, and a #fragment
        would be a route.
      */}
      {drawable && (
        <button
          type="button"
          onClick={() => document.getElementById('map-controls')?.focus()}
          className="sr-only z-[1300] rounded-md bg-[hsl(var(--card))] px-3 py-1.5 text-xs font-medium text-[hsl(var(--foreground))] shadow-lg ring-2 ring-[hsl(var(--ring))] focus:not-sr-only focus:absolute focus:left-2 focus:top-2"
        >
          Skip to the map’s controls
        </button>
      )}
      {/* Read out, not shown: the scene playback reaches, and a distance measured (UX-5-18). */}
      <div role="status" aria-live="polite" className="sr-only" data-map-said="playback">{playbackSaid}</div>
      <div role="status" aria-live="polite" className="sr-only" data-map-said="measure">
        {measureResult && layer?.scalePixelsPerUnit && layer.scaleUnit
          ? `Distance ${formatDistance(measureResult.distPx, layer.scalePixelsPerUnit, layer.scaleUnit)}`
          : ''}
      </div>
      {/* Backdrop for the mobile sidebar drawer */}
      {sidebarOpen && (
        <div
          className="pw-anim-fade-in absolute inset-0 z-[1150] bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      {/* ── Left sidebar (static column on lg+, slide-in drawer on mobile) ── */}
      <div
        role="complementary"
        aria-label="Map panels"
        className={cn(
          // No outer scroll: each section scrolls inside itself, so every
          // section header stays reachable however much is open (SB-1).
          'flex w-64 shrink-0 flex-col overflow-hidden border-r border-[hsl(var(--border))] bg-[hsl(var(--card))] transition-transform',
          // SB-2: at lg:w-52 a row's name got 101px once the place-on-map
          // control appeared, which cut *Samwise Gamgee* and left *The
          // Witch-king of Angmar* and *…of the North* identical. One width for
          // both breakpoints; the map gives up 48px of a screen it has most of.
          'absolute inset-y-0 left-0 z-[1200] lg:static lg:z-auto lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Mobile-only drawer header with a close control */}
        <div className="flex shrink-0 items-center justify-between border-b border-[hsl(var(--border))] px-3 py-2 lg:hidden">
          <span className="text-xs font-semibold uppercase tracking-wide text-[hsl(var(--muted-foreground))]">Map panels</span>
          <button
            onClick={() => setSidebarOpen(false)}
            aria-label="Close map panels"
            className="pw-tap flex h-7 w-7 items-center justify-center rounded-md text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <LayersSection worldId={worldId} />
        <CharactersSection
          characters={characters}
          snapshots={snapshots}
          allMarkers={allMarkers}
          activeEventId={activeEventId}
          worldId={worldId}
          scalePixelsPerUnit={layer.scalePixelsPerUnit ?? null}
          scaleUnit={layer.scaleUnit ?? null}
          onDragStart={() => setIsDraggingCharacter(true)}
          onDragEnd={() => setIsDraggingCharacter(false)}
          onFocus={focusOnCharacter}
          placingCharacterId={placingCharacterId}
          onPlace={(characterId) => {
            setPlacingCharacterId((prev) => (prev === characterId ? null : characterId))
            setSidebarOpen(false)
          }}
          sceneCast={activeEvent?.involvedCharacterIds ?? []}
          scenePlace={allMarkers.find((m) => m.id === activeEvent?.locationMarkerId) ?? null}
          onPlaceCast={(ids, place) => {
            if (!activeEventId) return
            // At this scene, as the quick form says it (`quickStateSays`): the rest is read from each one's records before.
            void journalGroup(() => Promise.all(ids.map((characterId) => {
              const prev = snapshots.find((s) => s.characterId === characterId)
              return sayPerson(worldId, characterId, activeEventId, quickStateSays(draftFromSnapshot(prev, activeEventId, place.id), allMarkers))
            })), { label: `Placed ${ids.length === 1 ? 'a character' : `${ids.length} characters`} at “${place.name}”` })
          }}
        />
        <LocationsSection
          markers={markers}
          selectedId={selectedLocationMarkerId}
          onSelect={setSelectedLocationMarkerId}
          onFocus={focusOnLocation}
        />
        {/*
          Places with no map, in a section of their own beside the ones on this map.

          They have to be reachable from somewhere or the control that puts
          them on a map can never be opened — a place created while writing
          would exist, be usable as a setting, and be permanently unmappable.
          The map screen is where a writer goes to think about where things
          are, so this is where they wait.
        */}
        <UnmappedPlacesSection
          places={allMarkers.filter((m) => !m.mapLayerId)}
          selectedId={selectedLocationMarkerId}
          onSelect={setSelectedLocationMarkerId}
        />
        <ItemsSection
          worldId={worldId}
          activeEventId={activeEventId}
          allMarkers={allMarkers}
          snapshots={snapshots}
          onFocus={focusOnItem}
          characters={characters}
        />
        <RoutesSection
          mapLayerId={layerId}
          worldId={worldId}
          selectedRouteId={selectedRouteId}
          onSelectRoute={(id) => {
            setSelectedRouteId((prev) => (prev === id ? null : id))
            if (id) focusOnRoute(id)
          }}
          drawingRoute={drawingRoute}
          // The drawer is put away: on a phone it covered the map the points go on (UX-5-15).
          onStartDraw={() => { setDrawingRoute(true); setRouteWaypoints([]); setSidebarOpen(false) }}
          onCancelDraw={() => { setDrawingRoute(false); setRouteWaypoints([]) }}
        />
        <RegionsSection
          mapLayerId={layerId}
          worldId={worldId}
          activeEventId={activeEventId}
          selectedRegionId={selectedRegionId}
          onSelectRegion={(id) => {
            setSelectedRegionId((prev) => (prev === id ? null : id))
            if (id) focusOnRegion(id)
          }}
          drawingRegion={drawingRegion}
          onStartDraw={() => { setDrawingRegion(true); setRegionVertices([]); setSidebarOpen(false) }}
          onCancelDraw={() => { setDrawingRegion(false); setRegionVertices([]) }}
        />
      </div>

      {/* ── Center: map ── */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Story playback notes overlay */}
        {isPlayingStory && activeEventId && activeChapter && worldId && (
          <StoryNotesOverlay
            key={activeEventId}
            eventId={activeEventId}
            worldId={worldId}
            playbackSpeed={playbackSpeed}
            chapterNumber={activeChapter.number}
            chapterTitle={activeChapter.title}
            synopsis={activeChapter.synopsis}
          />
        )}

        {/*
          The picture's record is here and it points at the web, which did not
          answer. Every image in the Library is stored that way — 1,573 of them
          across the 25 books, on twenty-odd hosts — so this is not an edge case
          for a companion someone reads on a train.

          A banner, not a replacement, and it took two goes to learn why. The
          canvas was silent about this, which left a reader three explanations
          for a blank rectangle and made two of them ours. But replacing the
          canvas with an empty state lost the sidebar; replacing only the canvas
          lost the markers, routes and regions, which Leaflet still draws in
          pixel space with no picture behind them — an unlabelled diagram of the
          place, which is worth more than a paragraph about its absence. Each
          attempt was caught by a spec written for something else.

          So the map keeps everything it can still do, and the banner says why
          it looks the way it does. A reader is offered nothing to act on:
          supplying a picture is an author's action, and unlike `EmptyState`
          this is our own markup, so the gate here is load-bearing.
        */}
        {/*
          The same banner for a picture that was never downloaded and one that
          was never set (UX-3-1). Both used to replace the whole screen with an
          empty state: no Map Layers, no sections, no canvas, and from a
          sub-map no way back — Back left Maps, coming back reopened it, and the
          cursor stepped on to the next sub-map without a picture. What F-7
          learned for a picture that would not load holds for these too.
        */}
        {pictureNote && (
          <div role="note" aria-label="About this map's picture" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[hsl(var(--border))] bg-[hsl(var(--muted)/0.4)] px-4 py-2">
            <ImageOff className="h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
            <p className="min-w-[13rem] flex-1 text-xs text-[hsl(var(--muted-foreground))]">{pictureNote}</p>
            {!gate.active && (
              <Button size="sm" variant="outline" className="shrink-0 gap-1.5 text-xs" onClick={() => setReplaceImageOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                Add map image
              </Button>
            )}
          </div>
        )}

        {/* A map with no picture and no size to draw its places in: the empty
            state goes where the picture would, and everything around it stays. */}
        {!drawable ? (
          <EmptyState
            icon={ImageUp}
            title={imageState === 'no-image' ? 'This map needs a picture' : "This map's picture isn't here"}
            description="Its places, routes and regions are kept with it, and are drawn once it has a picture."
            className="flex-1"
            action={
              <Button className="gap-1.5" onClick={() => setReplaceImageOpen(true)}>
                <Upload className="h-4 w-4" />
                Add map image
              </Button>
            }
          />
        ) : (
        /* Map canvas. data-film-strip lifts Leaflet's bottom controls clear of
            the character film strip, which shares the canvas's bottom edge. */
        <div
          className="relative flex-1 overflow-hidden"
          data-film-strip={selectedCharacterId && !journeyHidden ? '' : undefined}
          style={canvasTransitionStyle}
          onTransitionEnd={handleCanvasTransitionEnd}
        >
          {/* Desktop detail panels reserve their width in the real viewport.
              Otherwise Leaflet clamps an edge pin against the full canvas and
              leaves it underneath the panel even after the reader focuses it. */}
          <div data-map-viewport className={cn('absolute inset-0', rightPanelOpen && 'sm:right-72')}>
          <LeafletMapCanvas
            key={layerId}
            layer={layer}
            // Only a picture that loaded: a failed one drew the browser's broken-image mark in the corner (UX-3-25).
            imageUrl={imageState === 'ready' && imageUrl ? imageUrl : ''}
            initialCenter={crossLayerPanTargetRef.current}
            initialZoom={floorZoomRef.current}
            onViewChange={(center, zoom) => { viewRef.current = { center, zoom } }}
            markers={displayedMarkers}
            charPins={displayedCharPins}
            movementLines={displayedMovementLines}
            showSubMapLinks={mapFilters.showSubMapLinks}
            showLocationLabels={mapFilters.showLocationLabels}
            journeyLines={journeyLines}
            mapRoutes={mapRoutes}
            routeMarkerPositions={routeMarkerPositions}
            mapRegions={mapRegions}
            regionStatuses={regionStatusMap}
            drawRegionVertices={drawingRegion ? regionVertices : undefined}
            drawRoutePoints={drawingRoute && routeWaypoints.length >= 2
              ? routeWaypoints.map((wp) =>
                  typeof wp === 'string'
                    ? routeMarkerPositions.get(wp)
                    : [wp.y, wp.x] as [number, number]
                ).filter((pt): pt is [number, number] => pt != null && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
              : undefined}
            locationStatuses={locationStatusMap}
            isDraggingCharacter={isDraggingCharacter}
            placingCharacter={placingCharacterId != null}
            pinAnimation={pinAnimation}
            onAnimationEnd={handlePlaybackAnimationEnd}
            onMarkerClick={handleMarkerClick}
            onMapClick={async (x, y) => {
              // The canvas clears its own one-shot add-marker mode on click;
              // mirror that here so the controls come back.
              setAddMarkerMode(false)
              // Tap-to-place onto empty ground: create a location there, then drop.
              if (placingCharacterId) {
                setPendingDropCharacterId(placingCharacterId)
                setPlacingCharacterId(null)
                setPendingPos({ x, y })
                setAddLocationOpen(true)
                return
              }
              if (annotateMode) {
                const ann = await createMapAnnotation({ worldId, mapLayerId: layerId, x, y, text: 'Label' })
                setSelectedAnnotationId(ann.id)
                setAnnotateMode(false)
                return
              }
              if (drawingRegion) { setRegionVertices((prev) => [...prev, { x, y }]); return }
              if (drawingRoute) {
                const SNAP_PX = 30
                let nearest: LocationMarker | null = null
                let nearestDist = Infinity
                for (const m of markers) {
                  const d = Math.hypot(m.x - x, m.y - y)
                  if (d < nearestDist) { nearestDist = d; nearest = m }
                }
                const point: string | { x: number; y: number } =
                  nearest && nearestDist <= SNAP_PX ? nearest.id : { x, y }
                setRouteWaypoints((prev) => {
                  const last = prev[prev.length - 1]
                  if (typeof last === 'string' && last === point) return prev
                  return [...prev, point]
                })
                return
              }
              setPendingPos({ x, y })
              setAddLocationOpen(true)
            }}
            onDrillDown={pushMapLayer}
            readOnly={gate.active}
            onCharacterDrop={handleCharacterDrop}
            onCharacterDropOnEmpty={(characterId, x, y) => {
              if (gate.active) return
              setPendingDropCharacterId(characterId)
              setPendingPos({ x, y })
              setAddLocationOpen(true)
            }}
            ghostPins={ghostPins}
            echoMarkers={echoMarkers}
            onEchoRingClick={setEchoPopoverMarkerId}
            onCharacterClick={handleCharacterClick}
            mapRef={mapRef}
            scaleMode={scaleMode || measureMode}
            directMapClick={drawingRegion || drawingRoute || annotateMode || placingCharacterId != null}
            drawingRoute={drawingRoute}
            drawingRegion={drawingRegion}
            onScalePoints={measureMode ? handleMeasurePoints : handleScalePoints}
            selectedRouteId={selectedRouteId}
            selectedRegionId={selectedRegionId}
            onRouteClick={(id) => {
              if (drawingRoute || drawingRegion) return
              setSelectedRouteId((prev) => (prev === id ? null : id))
              if (id) focusOnRoute(id)
            }}
            onRegionClick={(id) => {
              if (drawingRoute || drawingRegion) return
              setSelectedRegionId((prev) => (prev === id ? null : id))
              if (id) focusOnRegion(id)
            }}
            onRegionDrillDown={pushMapLayer}
            onContextAddLabel={async (x, y) => {
              const ann = await createMapAnnotation({ worldId, mapLayerId: layerId, x, y, text: 'Label' })
              setSelectedAnnotationId(ann.id)
            }}
            onContextStartRoute={(x, y) => {
              setDrawingRoute(true)
              setRouteWaypoints([{ x, y }])
            }}
            onContextStartRegion={(x, y) => {
              setDrawingRegion(true)
              setRegionVertices([{ x, y }])
            }}
            mapAnnotations={mapAnnotations}
            selectedAnnotationId={selectedAnnotationId}
            onAnnotationClick={(id) => {
              if (drawingRoute || drawingRegion) return
              setSelectedAnnotationId((prev) => prev === id ? null : id)
            }}
            measureLine={
              measureResult && layer.scalePixelsPerUnit && layer.scaleUnit
                ? { p1: measureResult.p1, p2: measureResult.p2, label: formatDistance(measureResult.distPx, layer.scalePixelsPerUnit, layer.scaleUnit) } satisfies MeasureLine
                : null
            }
          />
          </div>

          {/* Floating map controls — the map runs edge to edge underneath them.
              pointer-events-none on the band lets drags pass through the gap.
              The band sits above the right-hand detail panels, so when one is
              open it insets by the panel's width (w-72 on sm+) to keep the
              toolbar reachable beside it. On phones the panel takes 85vw and
              there is no room left, so the band steps aside entirely. */}
          <div
            /* MAP-2: the fit insets by this band's measured height so the map
               opens with nothing underneath it. Marked rather than measured by
               a constant — the band wraps, and its height depends on the filter
               bar and the info chip inside it. */
            data-map-overlay="top"
            id="map-controls"
            role="region"
            aria-label="Map controls"
            tabIndex={-1}
            className={cn(
              'pointer-events-none absolute inset-x-0 top-0 z-[1100] flex flex-wrap items-start justify-between gap-2 p-2',
              rightPanelOpen && 'max-sm:hidden sm:pr-[19rem]',
              // Click-through while placing/drawing, so the whole canvas is
              // reachable. Escape (below) is the way out of these modes.
              canvasClickMode && 'opacity-40 [&_*]:pointer-events-none',
            )}
          >
            <div className="flex min-w-0 max-w-full flex-col items-start gap-2">
              <MapInfoChip onOpenPanels={() => setSidebarOpen(true)} />
              <MapFilterBar filters={mapFilters} characters={characters} onChange={setMapFilters} />
            </div>
            <MapToolbar
              layer={layer}
              scaleMode={scaleMode}
              measureMode={measureMode}
              annotateMode={annotateMode}
              onToggleScale={() => { setScaleMode((v) => !v); setMeasureMode(false); setMeasureResult(null) }}
              onToggleMeasure={() => { setMeasureMode((v) => !v); setScaleMode(false); setMeasureResult(null) }}
              onToggleAnnotate={() => { setAnnotateMode((v) => !v); setSelectedAnnotationId(null) }}
              onClearScale={() => {
                void clearMapScale(layer.id).then(() => pushToast({
                  message: `Scale cleared from ${layer.name}.`,
                  actionLabel: 'Undo',
                  onAction: () => { void undo() },
                }))
              }}
              onAddLocation={() => {
                setAddMarkerMode(true)
                window.dispatchEvent(new CustomEvent('wb:map:startAddMarker'))
              }}
              onGenerateLocations={() => setGenLocOpen(true)}
              onAIMoves={() => setAiDialogOpen(true)}
              onReplaceImage={() => setReplaceImageOpen(true)}
              onAddLevel={() => setAddLevelOpen(true)}
              onExport={handleExportMap}
            />
          </div>

          {/* Floor / level switcher */}
          {groupFloors.length >= 2 && (
            <FloorSwitcher
              readOnly={gate.active}
              rightPanelOpen={rightPanelOpen}
              floors={groupFloors}
              activeId={layerId}
              onSwitch={switchFloor}
              onAddLevel={() => setAddLevelOpen(true)}
              onDeleteFloor={deleteFloor}
              onRenameFloor={renameFloor}
            />
          )}

          {/* Route draw HUD */}
          {drawingRoute && (
            <RouteDrawHud
              worldId={worldId}
              mapLayerId={layerId}
              waypoints={routeWaypoints}
              allMarkers={allMarkers}
              rightPanelOpen={rightPanelOpen}
              journeyBarOpen={!!selectedCharacterId && !journeyHidden && characters.some((c) => c.id === selectedCharacterId)}
              onUndo={() => setRouteWaypoints((prev) => prev.slice(0, -1))}
              onCancel={() => { setDrawingRoute(false); setRouteWaypoints([]) }}
              onSave={() => { setDrawingRoute(false); setRouteWaypoints([]) }}
            />
          )}

          {/* Region draw HUD */}
          {drawingRegion && (
            <RegionDrawHud
              worldId={worldId}
              mapLayerId={layerId}
              vertices={regionVertices}
              rightPanelOpen={rightPanelOpen}
              journeyBarOpen={!!selectedCharacterId && !journeyHidden && characters.some((c) => c.id === selectedCharacterId)}
              onUndo={() => setRegionVertices((prev) => prev.slice(0, -1))}
              onCancel={() => { setDrawingRegion(false); setRegionVertices([]) }}
              onSave={() => { setDrawingRegion(false); setRegionVertices([]) }}
            />
          )}

          {/* Character placement HUD (tap-to-place) */}
          {placingCharacterId && (
            <div className="absolute bottom-4 left-1/2 z-[610] -translate-x-1/2 w-[calc(100%-2rem)] max-w-md">
              <div className="flex items-center gap-2 rounded-full border border-[hsl(var(--ring)/0.5)] bg-[hsl(var(--card))] px-4 py-2 shadow-lg text-sm">
                <Crosshair className="h-4 w-4 shrink-0 text-[hsl(var(--ring))]" />
                <span className="min-w-0 flex-1 truncate">
                  Tap a location to place{' '}
                  <span className="font-semibold">
                    {characters.find((c) => c.id === placingCharacterId)?.name ?? 'character'}
                  </span>
                </span>
                <button
                  onClick={() => setPlacingCharacterId(null)}
                  aria-label="Cancel placing character"
                  className="ml-1 shrink-0 rounded p-1 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Annotate placement HUD */}
          {annotateMode && (
            <div className="absolute bottom-4 left-1/2 z-[610] -translate-x-1/2">
              <div className="flex items-center gap-2 rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-2 shadow-lg text-sm">
                <Type className="h-4 w-4 text-[hsl(var(--muted-foreground))]" />
                <span>Click on the map to place a text label</span>
                <button
                  onClick={() => setAnnotateMode(false)}
                  className="ml-2 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Annotation edit popover */}
          {selectedAnnotationId && (() => {
            const ann = mapAnnotations.find((a) => a.id === selectedAnnotationId)
            if (!ann) return null
            return (
              <div className="absolute right-4 top-4 z-[610] w-56">
                <div className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-xl">
                  <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-3 py-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[hsl(var(--muted-foreground))]">Label</span>
                    <button
                      onClick={() => setSelectedAnnotationId(null)}
                      className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-3 p-3">
                    <textarea
                      className="w-full resize-none rounded border border-[hsl(var(--input))] bg-[hsl(var(--input))] px-2 py-1.5 text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--ring))]"
                      rows={3}
                      value={ann.text}
                      onChange={(e) => updateMapAnnotation(ann.id, { text: e.target.value })}
                    />
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[hsl(var(--muted-foreground))] w-16 shrink-0">Size</span>
                      <input
                        type="range"
                        min={10}
                        max={40}
                        value={ann.fontSize}
                        onChange={(e) => updateMapAnnotation(ann.id, { fontSize: Number(e.target.value) })}
                        className="flex-1"
                      />
                      <span className="text-xs w-6 text-right">{ann.fontSize}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[hsl(var(--muted-foreground))] w-16 shrink-0">Color</span>
                      <div className="flex gap-1.5 flex-wrap">
                        {['#ffffff', '#fbbf24', '#34d399', '#60a5fa', '#f87171', '#a78bfa', '#fb923c'].map((c) => (
                          <button
                            key={c}
                            title={colorName(c)}
                            aria-label={`Colour: ${colorName(c)}`}
                            aria-pressed={ann.color === c}
                            onClick={() => updateMapAnnotation(ann.id, { color: c })}
                            className="h-5 w-5 rounded-full border-2 transition-transform hover:scale-110"
                            style={{
                              background: c,
                              borderColor: ann.color === c ? '#fff' : 'transparent',
                            }}
                          />
                        ))}
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        await deleteMapAnnotation(ann.id)
                        setSelectedAnnotationId(null)
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-[hsl(var(--destructive)/0.4)] px-2 py-1 text-xs text-[hsl(var(--danger-ink))] hover:bg-[hsl(var(--danger-ink)/0.1)] transition-colors"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete label
                    </button>
                  </div>
                </div>
              </div>
            )
          })()}

          {/* Echo ring popover */}
          {echoPopoverMarkerId && echoPopoverInfo && (
            <div className="absolute left-1/2 top-4 z-[610] -translate-x-1/2">
              <div className="w-72 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-xl">
                <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-4 py-2.5">
                  <div>
                    <div className="text-xs font-semibold text-[hsl(var(--warning))] uppercase tracking-wide">Historical Echo</div>
                    <div className="text-sm font-medium text-[hsl(var(--foreground))]">
                      {echoPopoverMarker?.name ?? 'Location'}
                    </div>
                    <div className="text-xs text-[hsl(var(--muted-foreground))]">
                      {echoPopoverInfo.counterpartTimelineName}
                    </div>
                  </div>
                  <button
                    onClick={() => setEchoPopoverMarkerId(null)}
                    className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <ul className="max-h-52 overflow-y-auto divide-y divide-[hsl(var(--border))]">
                  {echoPopoverInfo.events.map((ev) => (
                    <li key={ev.id} className="px-4 py-2 text-sm text-[hsl(var(--foreground))]">
                      {ev.title}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Measure result overlay */}
          {measureResult && layer.scalePixelsPerUnit && layer.scaleUnit && (
            <div className="absolute bottom-4 left-1/2 z-[600] -translate-x-1/2">
              <div className="flex items-center gap-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-2.5 shadow-xl text-sm">
                <Route className="h-4 w-4 text-[hsl(var(--muted-foreground))] shrink-0" />
                <span className="font-semibold">
                  {formatDistance(measureResult.distPx, layer.scalePixelsPerUnit, layer.scaleUnit)}
                </span>
                <span className="text-xs text-[hsl(var(--muted-foreground))]">
                  ({Math.round(measureResult.distPx)} px)
                </span>
                <button
                  onClick={() => setMeasureResult(null)}
                  className="ml-1 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                  title="Clear the measurement (Escape)"
                  aria-label="Clear the measurement"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Detail panels stay at z-500, below Leaflet's controls (1000), the
              film strip (1050) and the mobile drawer — the ordering everything
              else on the canvas was built against. The floating controls band
              keeps clear of them by inset, not by z (see above). */}
          {selectedLocationMarkerId && (
            <div className="absolute inset-y-0 right-0 z-[500] flex">
              <LocationDetailPanel
                markerId={selectedLocationMarkerId}
                worldId={worldId}
                activeMomentLabel={activeMomentLabel}
                onClose={() => setSelectedLocationMarkerId(null)}
                onDrillDown={pushMapLayer}
              />
            </div>
          )}
          {selectedRouteId && !selectedLocationMarkerId && !selectedCharacterId && (
            <div className="absolute inset-y-0 right-0 z-[500] flex">
              <RouteDetailPanel routeId={selectedRouteId} onClose={() => setSelectedRouteId(null)} />
            </div>
          )}
          {selectedRegionId && !selectedLocationMarkerId && !selectedCharacterId && (
            <div className="absolute inset-y-0 right-0 z-[500] flex">
              <RegionDetailPanel
                regionId={selectedRegionId}
                worldId={worldId}
                activeEventId={activeEventId}
                activeMomentLabel={activeMomentLabel}
                onClose={() => setSelectedRegionId(null)}
                onDrillDown={pushMapLayer}
              />
            </div>
          )}
          {selectedCharacterId && (() => {
            const char = characters.find((c) => c.id === selectedCharacterId)
            const snap = snapshots.find((s) => s.characterId === selectedCharacterId)
            if (!char) return null
            return (
              <div className="absolute inset-y-0 right-0 z-[500] flex">
                <CharacterSnapshotPanel
                  character={char}
                  snapshot={snap}
                  allMarkers={allMarkers}
                  allLayers={allLayers}
                  allCharacters={characters}
                  activeMomentLabel={activeMomentLabel}
                  worldId={worldId}
                  onClose={() => setSelectedCharacterId(null)}
                  journeyShown={!journeyHidden}
                  onToggleJourney={() => setJourneyHidden((v) => !v)}
                />
              </div>
            )
          })()}

          {/* Character film strip */}
          {selectedCharacterId && !journeyHidden && (() => {
            const char = characters.find((c) => c.id === selectedCharacterId)
            if (!char) return null
            return (
              <CharacterFilmStrip
                character={char}
                allMarkers={allMarkers}
                orderedEvents={orderedEvents}
                chapters={chapters}
                activeEventId={activeEventId}
                onClose={() => setJourneyHidden(true)}
              />
            )
          })()}
        </div>
        )}

        {scaleDialog && (
          <SetScaleDialog
            open
            onOpenChange={(v) => { if (!v) setScaleDialog(null) }}
            pixelDistance={scaleDialog.pixelDist}
            imageWidth={layer.imageWidth}
            layerId={layer.id}
          />
        )}
      </div>

      {/* Dialogs */}
      {pendingPos && (
        <AddLocationDialog
          open={addLocationOpen}
          onOpenChange={(o) => {
            setAddLocationOpen(o)
            if (!o) { setPendingPos(null); setPendingDropCharacterId(null) }
          }}
          worldId={worldId}
          mapLayerId={layerId}
          position={pendingPos}
          subtitle={pendingDropCharacterId
            ? `${characters.find(c => c.id === pendingDropCharacterId)?.name ?? 'Character'} will be placed at this location.`
            : undefined}
          onCreated={async (marker) => {
            if (pendingDropCharacterId) {
              await placeCharacterAtMarker(pendingDropCharacterId, marker)
              setPendingDropCharacterId(null)
            }
          }}
        />
      )}
      <MapAIDialog
        worldId={worldId}
        open={aiDialogOpen}
        onOpenChange={setAiDialogOpen}
      />
      <GenerateLocationsDialog worldId={worldId} open={genLocOpen} onOpenChange={setGenLocOpen} />
      <UploadMapDialog
        open={replaceImageOpen}
        onOpenChange={setReplaceImageOpen}
        worldId={worldId}
        replaceLayerId={layer.id}
      />
      <UploadMapDialog
        open={addLevelOpen}
        onOpenChange={setAddLevelOpen}
        worldId={worldId}
        addLevelToLayerId={layer.id}
        onLevelAdded={(newId) => swapActiveMapLayer(newId)}
      />
    </div>
  )
}

// ─── A world with no map ──────────────────────────────────────────────────────

/*
  The places of a world that has no map yet, under the screen that says so.

  "Add a place" sat here with nothing beside it: the place was made, the dialog
  closed, and the screen looked exactly as it had — no sign the place existed,
  and no way to open it. A place named from a scene header or the `@` picker in
  such a world was no easier to find. They are listed here under the same
  heading as the sidebar's section on a map, and each opens its panel.

  Every place in a world without a map is one that is not on a map, so this is
  the whole roster rather than a filter of it.
*/
function PlacesWithoutAMap({ worldId }: { worldId: string }) {
  const places = useAllLocationMarkers(worldId)
  const { selectedLocationMarkerId, setSelectedLocationMarkerId } = useAppStore()
  if (places.length === 0) return null
  return (
    <section aria-labelledby="no-map-places" className="mx-auto w-full max-w-sm px-4 pb-10">
      <h2 id="no-map-places" className="flex items-center gap-2 px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
        <MapPinOff className="h-3.5 w-3.5" aria-hidden="true" />
        Not on a map
        <span className="rounded-full bg-[hsl(var(--muted))] px-1.5 font-normal">{places.length}</span>
      </h2>
      <UnmappedPlaceRows places={places} selectedId={selectedLocationMarkerId} onSelect={setSelectedLocationMarkerId} />
    </section>
  )
}

/** The panel of the place chosen from that list, beside it as it is beside a map. */
function NoMapPlacePanel({ worldId }: { worldId: string }) {
  const { selectedLocationMarkerId, setSelectedLocationMarkerId, activeEventId, setActiveMapLayerId } = useAppStore()
  const event = useEvent(activeEventId)
  const chapter = useChapter(event?.chapterId ?? null)
  const places = useAllLocationMarkers(worldId)
  // Only a place of this world: the selection is global, and can outlive a world switch.
  if (!selectedLocationMarkerId || !places.some((p) => p.id === selectedLocationMarkerId)) return null
  // Read the way the map's own panel reads it — see `useMapViewState`.
  const label = event && chapter ? `Ch.${chapter.number} · ${event.title || 'Untitled scene'}` : null
  return (
    <div className="absolute inset-y-0 right-0 z-[500] flex">
      <LocationDetailPanel
        markerId={selectedLocationMarkerId}
        worldId={worldId}
        activeMomentLabel={label}
        onClose={() => setSelectedLocationMarkerId(null)}
        onDrillDown={setActiveMapLayerId}
      />
    </div>
  )
}

// ─── MapExplorerView ──────────────────────────────────────────────────────────

export default function MapExplorerView() {
  const { worldId } = useParams<{ worldId: string }>()
  const activeLayerId = useActiveMapLayerId()
  const {layers:rootLayers,ready:mapsReady} = useRootMapLayerState(worldId ?? null)
  const gate = useGate()
  const { setActiveMapLayerId } = useAppStore()
  const [uploadOpen, setUploadOpen] = useState(false)
  const [genLocOpen, setGenLocOpen] = useState(false)
  const [blankPending, setBlankPending] = useState(false)
  const [placeOpen, setPlaceOpen] = useState(false)

  /*
    BUG-1: opening Maps with no layer chosen used to call `setActiveMapLayerId`
    **in the render body**, which React reports as *"Cannot update a component
    (TopBar) while rendering a different component (MapExplorerView)"* — the top
    bar reads the same store, so rendering one component was writing state
    another was already rendering from.

    The choice is now *derived* for this render and *persisted* afterwards. An
    effect alone would have been the obvious fix and is worse: it lands after
    paint, so the screen would show a blank map for one frame before the first
    layer appeared. Deriving means the very first render already draws the right
    map, and the store catches up in the effect with nothing depending on when.
  */
  const layerId = activeLayerId ?? rootLayers[0]?.id ?? null

  useEffect(() => {
    if (!activeLayerId && rootLayers.length > 0) setActiveMapLayerId(rootLayers[0].id)
  }, [activeLayerId, rootLayers, setActiveMapLayerId])

  if (!worldId) return null

  if(!mapsReady)return <div role="status" aria-label="Loading maps" className="flex h-full items-center justify-center text-sm text-[hsl(var(--muted-foreground))]">Loading maps…</div>

  async function startBlankMap() {
    if (!worldId || blankPending) return
    setBlankPending(true)
    try {
      const layer = await createBlankMapLayer(worldId, 'Places')
      setActiveMapLayerId(layer.id)
    } finally {
      setBlankPending(false)
    }
  }

  if (rootLayers.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <EmptyMapHeader />
        {/*
          Three doors, and the middle one is new.

          A place in Kathala used to be a pin, and a pin needs a map. But a
          writer who has no picture of their world had only two ways in: upload
          an image, whose button stays disabled until you supply one, or a button
          labelled AI. The blank map is the same grid the AI import has always
          drawn for itself, offered plainly.

          **And a place no longer needs a map at all.** This screen went on
          saying it did for two commits after that stopped being true, which
          sent a writer off to find a route that was right here: the only way
          left to name the kitchen their book happens in was to type it into the
          prose, where the create rows are ordered character-first and the
          documented Tab made a character out of a place name.
        */}
        <div className="relative flex min-h-0 flex-1">
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <EmptyState
              icon={MapIcon}
              title="No maps yet"
              description={gate.active?'No map is available at this point in the story.':'A place does not need a map — name one here and put it on a map the day you draw one. Or upload a picture of your world, start a blank map and drop pins on it, or describe your locations to an AI assistant and have them laid out for you.'}
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button onClick={() => setPlaceOpen(true)}>
                    <MapPin className="h-4 w-4" />
                    Add a place
                  </Button>
                  <Button variant="outline" className="gap-1.5" onClick={() => setUploadOpen(true)}>
                    <Upload className="h-4 w-4" />
                    Upload Map
                  </Button>
                  <Button variant="outline" className="gap-1.5" disabled={blankPending} onClick={() => { void startBlankMap() }}>
                    <Grid3x3 className="h-4 w-4" />
                    {blankPending ? 'Starting…' : 'Start a blank map'}
                  </Button>
                  <Button variant="outline" className="gap-1.5" onClick={() => setGenLocOpen(true)}>
                    <Sparkles className="h-4 w-4" />
                    Generate locations with AI
                  </Button>
                </div>
              }
            />
            <PlacesWithoutAMap worldId={worldId} />
          </div>
          <NoMapPlacePanel worldId={worldId} />
        </div>
        <UploadMapDialog
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          worldId={worldId}
          onCreated={setActiveMapLayerId}
        />
        <GenerateLocationsDialog open={genLocOpen} onOpenChange={setGenLocOpen} worldId={worldId} />
        {worldId && (
          <AddLocationDialog
            open={placeOpen}
            onOpenChange={setPlaceOpen}
            worldId={worldId}
            mapLayerId={null}
            subtitle="Somewhere your story happens. It does not need to be on a map — you can put it on one later."
          />
        )}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex-1 overflow-hidden">
        {layerId ? <MapView worldId={worldId} layerId={layerId} /> : null}
      </div>
    </div>
  )
}
