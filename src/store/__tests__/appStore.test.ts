import { describe, it, expect, beforeEach } from 'vitest'
import { useAppStore } from '@/store'

 
const INITIAL = {
  activeWorldId: null,
  activeEventId: null,
  eventByWorld: {},
  activeMapLayerId: null,
  mapLayerHistory: [],
  sidebarOpen: true,
  selectedLocationMarkerId: null,
  selectedCharacterId: null,
  theme: 'default',
  isPlayingStory: false,
  heldPlace: null,
  playbackSpeed: 'normal',
  searchOpen: false,
  briefOpen: false,
  diffOpen: false,
  checkerOpen: false,
}

beforeEach(() => {
   
  useAppStore.setState(INITIAL as any)
})

// ── WorldSlice ────────────────────────────────────────────────────────────────

describe('WorldSlice', () => {
  it('sets the active world id', () => {
    useAppStore.getState().setActiveWorldId('world-1')
    expect(useAppStore.getState().activeWorldId).toBe('world-1')
  })

  it('starts a world with no remembered place at "all chapters"', () => {
    useAppStore.setState({ activeEventId: 'ev-1' })
    useAppStore.getState().setActiveWorldId('world-2')
    expect(useAppStore.getState().activeEventId).toBeNull()
  })

  it('resumes each world where its cursor was left', () => {
    // The spoiler case this exists for: leaving a book part-way through and
    // coming back used to reset the cursor to null, which means "all chapters"
    // — the whole plot, handed over without being asked for.
    const store = useAppStore.getState()
    store.setActiveWorldId('book-a')
    useAppStore.getState().setActiveEventId('ev-a5')

    useAppStore.getState().setActiveWorldId('book-b')
    expect(useAppStore.getState().activeEventId).toBeNull()
    useAppStore.getState().setActiveEventId('ev-b2')

    useAppStore.getState().setActiveWorldId('book-a')
    expect(useAppStore.getState().activeEventId).toBe('ev-a5')

    useAppStore.getState().setActiveWorldId('book-b')
    expect(useAppStore.getState().activeEventId).toBe('ev-b2')
  })

  it('remembers a deliberate "all chapters" rather than forgetting the world', () => {
    // Choosing to reveal everything is a decision, and it has to survive the
    // round trip — otherwise the next visit silently re-hides the book, or the
    // first-open rule drags the reader back to chapter one.
    useAppStore.getState().setActiveWorldId('book-a')
    useAppStore.getState().setActiveEventId('ev-a5')
    useAppStore.getState().setActiveEventId(null)

    useAppStore.getState().setActiveWorldId('book-b')
    useAppStore.getState().setActiveWorldId('book-a')

    expect(useAppStore.getState().activeEventId).toBeNull()
    // Key present, so this reads as "asked for everything", not "never opened".
    expect('book-a' in useAppStore.getState().eventByWorld).toBe(true)
  })

  it('does not record a place for an event set with no world active', () => {
    useAppStore.getState().setActiveEventId('ev-orphan')
    expect(useAppStore.getState().activeEventId).toBe('ev-orphan')
    expect(useAppStore.getState().eventByWorld).toEqual({})
  })

  it('accepts null to clear the active world', () => {
    useAppStore.setState({ activeWorldId: 'world-1' })
    useAppStore.getState().setActiveWorldId(null)
    expect(useAppStore.getState().activeWorldId).toBeNull()
  })
})

// ── EventSlice ────────────────────────────────────────────────────────────────

describe('EventSlice', () => {
  it('sets the active event id', () => {
    useAppStore.getState().setActiveEventId('ev-1')
    expect(useAppStore.getState().activeEventId).toBe('ev-1')
  })

  it('accepts null to clear the active event', () => {
    useAppStore.setState({ activeEventId: 'ev-1' })
    useAppStore.getState().setActiveEventId(null)
    expect(useAppStore.getState().activeEventId).toBeNull()
  })
})

// ── MapSlice ──────────────────────────────────────────────────────────────────

describe('MapSlice — setActiveMapLayerId', () => {
  it('sets the active layer and resets history to a single entry', () => {
    useAppStore.setState({ mapLayerHistory: ['old-1', 'old-2'] })
    useAppStore.getState().setActiveMapLayerId('layer-root')
    expect(useAppStore.getState().activeMapLayerId).toBe('layer-root')
    expect(useAppStore.getState().mapLayerHistory).toEqual(['layer-root'])
  })
})

describe('MapSlice — pushMapLayer', () => {
  it('appends to history and updates the active layer', () => {
    useAppStore.getState().setActiveMapLayerId('root')
    useAppStore.getState().pushMapLayer('child-1')
    expect(useAppStore.getState().activeMapLayerId).toBe('child-1')
    expect(useAppStore.getState().mapLayerHistory).toEqual(['root', 'child-1'])
  })

  it('supports multiple levels of depth', () => {
    useAppStore.getState().setActiveMapLayerId('root')
    useAppStore.getState().pushMapLayer('child-1')
    useAppStore.getState().pushMapLayer('child-2')
    expect(useAppStore.getState().activeMapLayerId).toBe('child-2')
    expect(useAppStore.getState().mapLayerHistory).toEqual(['root', 'child-1', 'child-2'])
  })
})

describe('MapSlice — popMapLayer', () => {
  it('navigates back to the previous layer', () => {
    useAppStore.getState().setActiveMapLayerId('root')
    useAppStore.getState().pushMapLayer('child-1')
    useAppStore.getState().popMapLayer()
    expect(useAppStore.getState().activeMapLayerId).toBe('root')
    expect(useAppStore.getState().mapLayerHistory).toEqual(['root'])
  })

  it('sets activeMapLayerId to null when popping the last entry', () => {
    useAppStore.getState().setActiveMapLayerId('root')
    useAppStore.getState().popMapLayer()
    expect(useAppStore.getState().activeMapLayerId).toBeNull()
    expect(useAppStore.getState().mapLayerHistory).toEqual([])
  })

  it('is a no-op (null) when history is already empty', () => {
    useAppStore.getState().popMapLayer()
    expect(useAppStore.getState().activeMapLayerId).toBeNull()
  })

  it('correctly unwinds multiple levels', () => {
    useAppStore.getState().setActiveMapLayerId('root')
    useAppStore.getState().pushMapLayer('child-1')
    useAppStore.getState().pushMapLayer('child-2')
    useAppStore.getState().popMapLayer()
    useAppStore.getState().popMapLayer()
    expect(useAppStore.getState().activeMapLayerId).toBe('root')
    expect(useAppStore.getState().mapLayerHistory).toEqual(['root'])
  })
})

describe('MapSlice — resetMapHistory', () => {
  it('discards deep history and resets to the given root', () => {
    useAppStore.getState().setActiveMapLayerId('root')
    useAppStore.getState().pushMapLayer('child-1')
    useAppStore.getState().pushMapLayer('child-2')
    useAppStore.getState().resetMapHistory('new-root')
    expect(useAppStore.getState().activeMapLayerId).toBe('new-root')
    expect(useAppStore.getState().mapLayerHistory).toEqual(['new-root'])
  })
})

// ── PlaybackSlice ─────────────────────────────────────────────────────────────

describe('PlaybackSlice', () => {
  it('starts with playback off and normal speed', () => {
    const { isPlayingStory, playbackSpeed } = useAppStore.getState()
    expect(isPlayingStory).toBe(false)
    expect(playbackSpeed).toBe('normal')
  })

  it('sets isPlayingStory to true', () => {
    useAppStore.getState().setIsPlayingStory(true)
    expect(useAppStore.getState().isPlayingStory).toBe(true)
  })

  it('sets isPlayingStory back to false', () => {
    useAppStore.setState({ isPlayingStory: true })
    useAppStore.getState().setIsPlayingStory(false)
    expect(useAppStore.getState().isPlayingStory).toBe(false)
  })

  it('sets playback speed to slow', () => {
    useAppStore.getState().setPlaybackSpeed('slow')
    expect(useAppStore.getState().playbackSpeed).toBe('slow')
  })

  it('sets playback speed to fast', () => {
    useAppStore.getState().setPlaybackSpeed('fast')
    expect(useAppStore.getState().playbackSpeed).toBe('fast')
  })

  it('cycles through all three speeds independently', () => {
    useAppStore.getState().setPlaybackSpeed('slow')
    expect(useAppStore.getState().playbackSpeed).toBe('slow')
    useAppStore.getState().setPlaybackSpeed('normal')
    expect(useAppStore.getState().playbackSpeed).toBe('normal')
    useAppStore.getState().setPlaybackSpeed('fast')
    expect(useAppStore.getState().playbackSpeed).toBe('fast')
  })

  it('changing playback speed does not affect isPlayingStory', () => {
    useAppStore.setState({ isPlayingStory: true })
    useAppStore.getState().setPlaybackSpeed('slow')
    expect(useAppStore.getState().isPlayingStory).toBe(true)
  })

  it('stopping playback does not reset playback speed', () => {
    useAppStore.getState().setPlaybackSpeed('fast')
    useAppStore.getState().setIsPlayingStory(false)
    expect(useAppStore.getState().playbackSpeed).toBe('fast')
  })
})

// ── OverlaySlice (search / brief / diff) ─────────────────────────────────────

describe('OverlaySlice', () => {
  it('opens and closes search', () => {
    useAppStore.getState().setSearchOpen(true)
    expect(useAppStore.getState().searchOpen).toBe(true)
    useAppStore.getState().setSearchOpen(false)
    expect(useAppStore.getState().searchOpen).toBe(false)
  })

  it('opens and closes brief', () => {
    useAppStore.getState().setBriefOpen(true)
    expect(useAppStore.getState().briefOpen).toBe(true)
    useAppStore.getState().setBriefOpen(false)
    expect(useAppStore.getState().briefOpen).toBe(false)
  })

  it('opens and closes diff', () => {
    useAppStore.getState().setDiffOpen(true)
    expect(useAppStore.getState().diffOpen).toBe(true)
    useAppStore.getState().setDiffOpen(false)
    expect(useAppStore.getState().diffOpen).toBe(false)
  })

  it('opens and closes checker', () => {
    useAppStore.getState().setCheckerOpen(true)
    expect(useAppStore.getState().checkerOpen).toBe(true)
    useAppStore.getState().setCheckerOpen(false)
    expect(useAppStore.getState().checkerOpen).toBe(false)
  })

  it('overlays are independent of each other', () => {
    useAppStore.getState().setSearchOpen(true)
    useAppStore.getState().setBriefOpen(true)
    expect(useAppStore.getState().diffOpen).toBe(false)
    useAppStore.getState().setDiffOpen(true)
    useAppStore.getState().setCheckerOpen(true)
    expect(useAppStore.getState().searchOpen).toBe(true)
    expect(useAppStore.getState().briefOpen).toBe(true)
    expect(useAppStore.getState().checkerOpen).toBe(true)
  })
})

// ── UISlice ───────────────────────────────────────────────────────────────────

describe('UISlice', () => {
  it('toggles sidebar open/closed', () => {
    useAppStore.setState({ sidebarOpen: true })
    useAppStore.getState().toggleSidebar()
    expect(useAppStore.getState().sidebarOpen).toBe(false)
    useAppStore.getState().toggleSidebar()
    expect(useAppStore.getState().sidebarOpen).toBe(true)
  })

  it('sets sidebar explicitly', () => {
    useAppStore.getState().setSidebarOpen(false)
    expect(useAppStore.getState().sidebarOpen).toBe(false)
    useAppStore.getState().setSidebarOpen(true)
    expect(useAppStore.getState().sidebarOpen).toBe(true)
  })

  it('pins and unpins the nav rail', () => {
    expect(useAppStore.getState().navPinned).toBe(false)
    useAppStore.getState().setNavPinned(true)
    expect(useAppStore.getState().navPinned).toBe(true)
    useAppStore.getState().setNavPinned(false)
    expect(useAppStore.getState().navPinned).toBe(false)
  })

  it('toggles Story tools and pins/unpins individual nav tools', () => {
    expect(useAppStore.getState().storyToolsOpen).toBe(false)
    useAppStore.getState().setStoryToolsOpen(true)
    expect(useAppStore.getState().storyToolsOpen).toBe(true)
    useAppStore.getState().setStoryToolsOpen(false)
    expect(useAppStore.getState().storyToolsOpen).toBe(false)

    expect(useAppStore.getState().pinnedNavTools).toEqual([])
    useAppStore.getState().togglePinnedNavTool('lore')
    useAppStore.getState().togglePinnedNavTool('items')
    expect(useAppStore.getState().pinnedNavTools).toEqual(['lore', 'items'])
    useAppStore.getState().togglePinnedNavTool('lore')
    expect(useAppStore.getState().pinnedNavTools).toEqual(['items'])
  })

  it('sets the active theme', () => {
    useAppStore.getState().setTheme('fantasy')
    expect(useAppStore.getState().theme).toBe('fantasy')
    useAppStore.getState().setTheme('cyberpunk')
    expect(useAppStore.getState().theme).toBe('cyberpunk')
  })

  it('sets the selected location marker', () => {
    useAppStore.getState().setSelectedLocationMarkerId('loc-1')
    expect(useAppStore.getState().selectedLocationMarkerId).toBe('loc-1')
    useAppStore.getState().setSelectedLocationMarkerId(null)
    expect(useAppStore.getState().selectedLocationMarkerId).toBeNull()
  })

  it('sets the selected character', () => {
    useAppStore.getState().setSelectedCharacterId('char-1')
    expect(useAppStore.getState().selectedCharacterId).toBe('char-1')
    useAppStore.getState().setSelectedCharacterId(null)
    expect(useAppStore.getState().selectedCharacterId).toBeNull()
  })

  it('sets activeWorldTheme', () => {
    useAppStore.getState().setActiveWorldTheme('dark-forest')
    expect(useAppStore.getState().activeWorldTheme).toBe('dark-forest')
    useAppStore.getState().setActiveWorldTheme(null)
    expect(useAppStore.getState().activeWorldTheme).toBeNull()
  })

  it('sets isAnimating', () => {
    useAppStore.getState().setIsAnimating(true)
    expect(useAppStore.getState().isAnimating).toBe(true)
    useAppStore.getState().setIsAnimating(false)
    expect(useAppStore.getState().isAnimating).toBe(false)
  })

  it('sets pendingFocusRouteId', () => {
    useAppStore.getState().setPendingFocusRouteId('route-1')
    expect(useAppStore.getState().pendingFocusRouteId).toBe('route-1')
    useAppStore.getState().setPendingFocusRouteId(null)
    expect(useAppStore.getState().pendingFocusRouteId).toBeNull()
  })

  it('sets pendingFocusRegionId', () => {
    useAppStore.getState().setPendingFocusRegionId('region-1')
    expect(useAppStore.getState().pendingFocusRegionId).toBe('region-1')
    useAppStore.getState().setPendingFocusRegionId(null)
    expect(useAppStore.getState().pendingFocusRegionId).toBeNull()
  })

  it('sets pendingFocusMarkerId', () => {
    useAppStore.getState().setPendingFocusMarkerId('marker-1')
    expect(useAppStore.getState().pendingFocusMarkerId).toBe('marker-1')
    useAppStore.getState().setPendingFocusMarkerId(null)
    expect(useAppStore.getState().pendingFocusMarkerId).toBeNull()
  })
})

// ── SelectionSlice ────────────────────────────────────────────────────────────

describe('SelectionSlice', () => {
  beforeEach(() => {
    useAppStore.setState({ selectedEventIds: new Set(), lastSelectedEventId: null } as any)
  })

  it('starts with an empty selection', () => {
    expect(useAppStore.getState().selectedEventIds.size).toBe(0)
    expect(useAppStore.getState().lastSelectedEventId).toBeNull()
  })

  it('toggleEventSelected adds an event to the selection', () => {
    useAppStore.getState().toggleEventSelected('ev-1')
    expect(useAppStore.getState().selectedEventIds.has('ev-1')).toBe(true)
  })

  it('toggleEventSelected removes an already-selected event', () => {
    useAppStore.setState({ selectedEventIds: new Set(['ev-1']) } as any)
    useAppStore.getState().toggleEventSelected('ev-1')
    expect(useAppStore.getState().selectedEventIds.has('ev-1')).toBe(false)
  })

  it('toggleEventSelected preserves other selected events', () => {
    useAppStore.setState({ selectedEventIds: new Set(['ev-1', 'ev-2']) } as any)
    useAppStore.getState().toggleEventSelected('ev-2')
    expect(useAppStore.getState().selectedEventIds.has('ev-1')).toBe(true)
    expect(useAppStore.getState().selectedEventIds.has('ev-2')).toBe(false)
  })

  it('selectEventRange adds all ids to the existing selection', () => {
    useAppStore.setState({ selectedEventIds: new Set(['ev-1']) } as any)
    useAppStore.getState().selectEventRange(['ev-2', 'ev-3'])
    const ids = useAppStore.getState().selectedEventIds
    expect(ids.has('ev-1')).toBe(true)
    expect(ids.has('ev-2')).toBe(true)
    expect(ids.has('ev-3')).toBe(true)
  })

  it('selectEventRange with duplicate ids does not double-count', () => {
    useAppStore.setState({ selectedEventIds: new Set(['ev-1']) } as any)
    useAppStore.getState().selectEventRange(['ev-1', 'ev-2'])
    expect(useAppStore.getState().selectedEventIds.size).toBe(2)
  })

  it('clearSelection empties the set and resets lastSelectedEventId', () => {
    useAppStore.setState({ selectedEventIds: new Set(['ev-1', 'ev-2']), lastSelectedEventId: 'ev-2' } as any)
    useAppStore.getState().clearSelection()
    expect(useAppStore.getState().selectedEventIds.size).toBe(0)
    expect(useAppStore.getState().lastSelectedEventId).toBeNull()
  })

  it('setLastSelectedEventId stores the id', () => {
    useAppStore.getState().setLastSelectedEventId('ev-5')
    expect(useAppStore.getState().lastSelectedEventId).toBe('ev-5')
  })

  it('setLastSelectedEventId can be cleared to null', () => {
    useAppStore.setState({ lastSelectedEventId: 'ev-5' } as any)
    useAppStore.getState().setLastSelectedEventId(null)
    expect(useAppStore.getState().lastSelectedEventId).toBeNull()
  })
})

// ── PlaybackSlice — frame narrative fields ────────────────────────────────────

describe('PlaybackSlice — frame narrative', () => {
  it('setPlaybackTimelineId stores the id', () => {
    useAppStore.getState().setPlaybackTimelineId('tl-1')
    expect(useAppStore.getState().playbackTimelineId).toBe('tl-1')
  })

  it('setPlaybackTimelineId can be cleared to null', () => {
    useAppStore.setState({ playbackTimelineId: 'tl-1' } as any)
    useAppStore.getState().setPlaybackTimelineId(null)
    expect(useAppStore.getState().playbackTimelineId).toBeNull()
  })

  it('setActiveOuterEventId stores the id', () => {
    useAppStore.getState().setActiveOuterEventId('ev-outer')
    expect(useAppStore.getState().activeOuterEventId).toBe('ev-outer')
  })

  it('setActiveOuterEventId can be cleared to null', () => {
    useAppStore.setState({ activeOuterEventId: 'ev-outer' } as any)
    useAppStore.getState().setActiveOuterEventId(null)
    expect(useAppStore.getState().activeOuterEventId).toBeNull()
  })

  it('setActiveDepthTimelineId stores the id', () => {
    useAppStore.getState().setActiveDepthTimelineId('tl-depth')
    expect(useAppStore.getState().activeDepthTimelineId).toBe('tl-depth')
  })

  it('setActiveDepthTimelineId can be cleared to null', () => {
    useAppStore.setState({ activeDepthTimelineId: 'tl-depth' } as any)
    useAppStore.getState().setActiveDepthTimelineId(null)
    expect(useAppStore.getState().activeDepthTimelineId).toBeNull()
  })

  it('frame narrative fields are independent of isPlayingStory', () => {
    useAppStore.getState().setIsPlayingStory(true)
    useAppStore.getState().setPlaybackTimelineId('tl-1')
    useAppStore.getState().setActiveOuterEventId('ev-outer')
    useAppStore.getState().setActiveDepthTimelineId('tl-depth')
    expect(useAppStore.getState().isPlayingStory).toBe(true)
    useAppStore.getState().setIsPlayingStory(false)
    expect(useAppStore.getState().playbackTimelineId).toBe('tl-1')
    expect(useAppStore.getState().activeOuterEventId).toBe('ev-outer')
    expect(useAppStore.getState().activeDepthTimelineId).toBe('tl-depth')
  })
})

// Suppression logic has moved to the DB (continuitySuppressions table) and is
// covered by the useContinuitySuppressions hook. Store no longer owns this state.

// ── barScope (bottom-bar timeline scope) ─────────────────────────────────────

describe('barScope', () => {
  it('defaults to null (the bar falls back to the chapter-order merge)', () => {
    useAppStore.setState({ barScope: null })
    expect(useAppStore.getState().barScope).toBeNull()
  })

  it('stores a timeline id or a merge sentinel', () => {
    useAppStore.getState().setBarScope('tl-1')
    expect(useAppStore.getState().barScope).toBe('tl-1')
    useAppStore.getState().setBarScope('all-chrono')
    expect(useAppStore.getState().barScope).toBe('all-chrono')
  })

  it('is persisted so the chosen scope survives a reload', () => {
    useAppStore.getState().setBarScope('all-chrono')
    const persisted = JSON.parse(localStorage.getItem('kathala-ui') ?? '{}')
    expect(persisted.state?.barScope).toBe('all-chrono')
  })
})

describe('theme persistence', () => {
  it('persists the app theme so it survives a reload', () => {
    useAppStore.getState().setTheme('parchment' as never)
    const persisted = JSON.parse(localStorage.getItem('kathala-ui') ?? '{}')
    expect(persisted.state?.theme).toBe('parchment')
  })
})

describe('seedReadingPosition — what a newly arrived world may overrule', () => {
  /*
    Only arrival reaches this: a Library download and a `.pwk` import, never
    opening a world already in hand. The three cases below are the whole rule,
    and the middle one is the bug a reader found — Alice's Adventures in
    Wonderland and The Turn of the Screw arriving permanently unreadable,
    because the catalogue gives each Library world a fixed id and a reveal-all
    recorded against that id outlives the world it was chosen on.
  */
  beforeEach(() => {
    useAppStore.setState({ eventByWorld: {}, openingByWorld: {}, activeWorldId: null } as never)
  })

  it('seeds a world nobody has positioned', () => {
    useAppStore.getState().seedReadingPosition('w1', 'ev-1')
    expect(useAppStore.getState().eventByWorld.w1).toBe('ev-1')
    expect(useAppStore.getState().openingByWorld.w1).toBe('ev-1')
  })

  it('overrules a stored null, which is a reveal-all left by a copy now gone', () => {
    useAppStore.setState({ eventByWorld: { w1: null } } as never)
    useAppStore.getState().seedReadingPosition('w1', 'ev-1')
    expect(useAppStore.getState().eventByWorld.w1).toBe('ev-1')
  })

  it('never overrules a stored place, so a re-import leaves the reader where they were', () => {
    // The presence beside the absence: if seeding simply always wrote, the test
    // above would pass while a reader midway through a book was sent back to
    // chapter one by re-importing it.
    useAppStore.setState({ eventByWorld: { w1: 'ev-40' } } as never)
    useAppStore.getState().seedReadingPosition('w1', 'ev-1')
    expect(useAppStore.getState().eventByWorld.w1).toBe('ev-40')
  })
})

describe('the Timeline layout, per world', () => {
  it('is remembered for each world on its own', () => {
    useAppStore.setState({ layoutByWorld: {} })
    useAppStore.getState().setTimelineLayout('dracula', 'read')
    useAppStore.getState().setTimelineLayout('my-novel', 'page')
    expect(useAppStore.getState().layoutByWorld).toEqual({ dracula: 'read', 'my-novel': 'page' })
    useAppStore.getState().setTimelineLayout('dracula', 'cards')
    expect(useAppStore.getState().layoutByWorld.dracula).toBe('cards')
    expect(useAppStore.getState().layoutByWorld['my-novel']).toBe('page')
  })

  it('is persisted, and a stored value this build does not know is dropped rather than trusted', async () => {
    const { coerceLayouts } = await import('@/store')
    expect(coerceLayouts({ a: 'read', b: 'draft', c: 42, d: 'page' })).toEqual({ a: 'read', d: 'page' })
    expect(coerceLayouts(undefined)).toEqual({})
    expect(coerceLayouts('read')).toEqual({})
    useAppStore.getState().setTimelineLayout('dracula', 'read')
    const stored = JSON.parse(localStorage.getItem('kathala-ui') ?? '{}')
    expect(stored.state.layoutByWorld.dracula).toBe('read')
  })
})

describe('leaving the map pauses playback (D-4, UX-5-1)', () => {
  it('a writer’s cursor stays where playback reached', () => {
    useAppStore.setState({ activeWorldId: 'w', activeEventId: 'e3', isPlayingStory: true })
    useAppStore.getState().leaveMapPlayback()
    expect(useAppStore.getState().isPlayingStory).toBe(false)
    expect(useAppStore.getState().activeEventId).toBe('e3')
  })

  it('a reader’s place is put back where it was when they pressed Play', () => {
    useAppStore.setState({ activeWorldId: 'w', activeEventId: 'e2', isPlayingStory: true, heldPlace: { eventId: 'e5' } })
    useAppStore.getState().leaveMapPlayback()
    expect(useAppStore.getState()).toMatchObject({ isPlayingStory: false, activeEventId: 'e5', heldPlace: null })
  })

  it('a pause left on the map is put back too', () => {
    useAppStore.setState({ activeWorldId: 'w', activeEventId: 'e2', isPlayingStory: false, heldPlace: { eventId: null } })
    useAppStore.getState().leaveMapPlayback()
    expect(useAppStore.getState()).toMatchObject({ activeEventId: null, heldPlace: null })
  })

  it('playback stepping while holding a reader’s place never overwrites eventByWorld and restores on reload', async () => {
    useAppStore.setState({ activeWorldId: 'dracula', activeEventId: null, eventByWorld: {}, heldPlace: null })
    useAppStore.getState().setActiveEventId('ch3')
    useAppStore.getState().setHeldPlace({ eventId: 'ch3' })
    useAppStore.getState().setIsPlayingStory(true)
    useAppStore.getState().setActiveEventId('ch1')

    expect(useAppStore.getState().activeEventId).toBe('ch1')
    expect(useAppStore.getState().eventByWorld.dracula).toBe('ch3')
    const stored = JSON.parse(localStorage.getItem('kathala-ui') ?? '{}')
    expect(stored.state.eventByWorld.dracula).toBe('ch3')

    // Simulating a page reload while paused on ch1 restores the saved reading place (ch3).
    useAppStore.setState({ heldPlace: null, isPlayingStory: false })
    await useAppStore.persist.rehydrate()
    expect(useAppStore.getState().activeEventId).toBe('ch3')

    // Releasing the held place (e.g. reader manually scrubs while paused) commits the live cursor.
    useAppStore.getState().setHeldPlace({ eventId: 'ch3' })
    useAppStore.getState().setActiveEventId('ch2')
    useAppStore.getState().setHeldPlace(null)
    expect(useAppStore.getState().eventByWorld.dracula).toBe('ch2')
    const afterRelease = JSON.parse(localStorage.getItem('kathala-ui') ?? '{}')
    expect(afterRelease.state.eventByWorld.dracula).toBe('ch2')
  })
})

describe('desktop Library rail preference', () => {
  it('persists explicit boolean choices and coerces corrupt values back to null on rehydrate', async () => {
    useAppStore.getState().setLibraryRailOpen(false)
    expect(useAppStore.getState().libraryRailOpen).toBe(false)
    let stored = JSON.parse(localStorage.getItem('kathala-ui') ?? '{}')
    expect(stored.state.libraryRailOpen).toBe(false)

    useAppStore.getState().setLibraryRailOpen(true)
    stored = JSON.parse(localStorage.getItem('kathala-ui') ?? '{}')
    expect(stored.state.libraryRailOpen).toBe(true)

    localStorage.setItem('kathala-ui', JSON.stringify({ state: { libraryRailOpen: 'open' }, version: 0 }))
    await useAppStore.persist.rehydrate()
    expect(useAppStore.getState().libraryRailOpen).toBeNull()
  })
})

