import { Suspense } from 'react'
import { lazyRetry } from '@/lib/lazyRetry'
import { RouteError } from '@/components/RouteError'
import { createHashRouter, Navigate, useLocation, useParams } from 'react-router-dom'
import { AppShell } from '@/components/AppShell'
import { useWorld } from '@/db/hooks/useWorlds'
import { navItems } from '@/components/navItems'

const WorldSelectorView = lazyRetry(() => import('@/features/worlds/WorldSelectorView'))
const WorldDashboardView = lazyRetry(() => import('@/features/worlds/WorldDashboardView'))
const MapExplorerView = lazyRetry(() => import('@/features/maps/MapExplorerView'))
const CharacterRosterView = lazyRetry(() => import('@/features/characters/CharacterRosterView'))
const CharacterDetailView = lazyRetry(() => import('@/features/characters/CharacterDetailView'))
const ItemRosterView = lazyRetry(() => import('@/features/items/ItemRosterView'))
const ItemDetailView = lazyRetry(() => import('@/features/items/ItemDetailView'))
const RelationshipGraphView = lazyRetry(() => import('@/features/relationships/RelationshipGraphView'))
const TimelineView = lazyRetry(() => import('@/features/timeline/TimelineView'))
const TimelineScreen = lazyRetry(() => import('@/features/timeline/TimelineScreen'))
const CharacterArcView = lazyRetry(() => import('@/features/arc/CharacterArcView'))
const WorldSettingsView = lazyRetry(() => import('@/features/worlds/WorldSettingsView'))
const AppSettingsScreen = lazyRetry(() => import('@/features/worlds/AppSettings'))
const LoreView = lazyRetry(() => import('@/features/lore/LoreView'))
const LorePageEditor = lazyRetry(() => import('@/features/lore/LorePageEditor'))
const FactionsView = lazyRetry(() => import('@/features/factions/FactionsView'))
const KnowledgeView = lazyRetry(() => import('@/features/knowledge/KnowledgeView'))
const CalendarView = lazyRetry(() => import('@/features/calendar/CalendarView'))
const StructureView = lazyRetry(() => import('@/features/structure/StructureView'))
const ResearchView = lazyRetry(() => import('@/features/research/ResearchView'))
const FamilyTreeView = lazyRetry(() => import('@/features/family/FamilyTreeView'))

function Loading() {
  return (
    <div className="flex h-full flex-1 items-center justify-center">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-[hsl(var(--border))] border-t-[hsl(var(--ring))]" />
    </div>
  )
}

/**
 * The routes reading mode takes away, taken from the same list the nav filters
 * on rather than repeated here. Marking a nav item `writingOnly` now hides the
 * link *and* closes the route, so the two cannot drift apart — which they had:
 * the links were hidden while /corkboard and /structure stayed
 * reachable by typing the URL, and the corkboard let a reader drag scene cards
 * between chapters.
 */
const WRITING_ONLY = new Set(navItems.filter((n) => n.writingOnly).map((n) => n.to))

/** Send a reader back to the dashboard rather than into a writing screen. */
function WritersOnly({ children }: { children: React.ReactNode }) {
  const { worldId } = useParams<{ worldId: string }>()
  const world = useWorld(worldId ?? null)
  // Undefined while Dexie is still opening. Deciding now would either flash the
  // screen at a reader or bounce a writer out of their own draft, so wait.
  if (world === undefined) return <Loading />
  if (!world.readingMode) return <>{children}</>
  return <Navigate to={`/worlds/${worldId}`} replace />
}

/**
 * The Manuscript was the Timeline, at /timeline, until the two screens became
 * one. Links, bookmarks and a browser's history still say /timeline, with a
 * chapter after it and a query on the end; each lands on the same place in the
 * Manuscript.
 */
function TimelineAddress() {
  const { worldId, '*': rest } = useParams<{ worldId: string; '*': string }>()
  const { search } = useLocation()
  return <Navigate to={`/worlds/${worldId}/manuscript${rest ? `/${rest}` : ''}${search}`} replace />
}

/**
 * The Corkboard is gone — the Manuscript's binder and cards do what it did —
 * and a link or bookmark to it opens the Manuscript instead.
 */
function CorkboardAddress() {
  const { worldId } = useParams<{ worldId: string }>()
  return <Navigate to={`/worlds/${worldId}/manuscript`} replace />
}

function Wrap({ children, path }: { children: React.ReactNode; path?: string }) {
  const guarded = path !== undefined && WRITING_ONLY.has(path)
  return (
    <Suspense fallback={<Loading />}>
      {guarded && path !== undefined ? <WritersOnly>{children}</WritersOnly> : children}
    </Suspense>
  )
}

/** Fails as it renders: the e2e seam for the error screen (see `__throw` below). */
function Throws(): never {
  throw new Error('A screen failed on purpose, to show the error screen')
}

export const router = createHashRouter([
  {
    path: '/',
    element: <Wrap><WorldSelectorView /></Wrap>,
    // Also what an address naming no screen reaches: the router hands its 404 to the first route's boundary.
    errorElement: <RouteError />,
  },
  // App settings from the world list, where there is no book (settings-plan.md, D-2).
  { path: '/settings', element: <Wrap><AppSettingsScreen /></Wrap>, errorElement: <RouteError /> },
  {
    path: '/worlds/:worldId',
    element: <AppShell />,
    // The shell's own failure: nothing of the frame is left to keep.
    errorElement: <RouteError />,
    children: [
      /*
        A screen's failure is shown in the screen's place, inside the frame, so
        the top bar and the navigation are still there to leave it by (UX-1-4).
        Pathless, so it adds nothing to an address.
      */
      { errorElement: <RouteError />, children: [
      { index: true, element: <Wrap><WorldDashboardView /></Wrap> },
      { path: 'maps', element: <Wrap path="maps"><MapExplorerView /></Wrap> },
      { path: 'characters', element: <Wrap path="characters"><CharacterRosterView /></Wrap> },
      { path: 'characters/:characterId', element: <Wrap><CharacterDetailView /></Wrap> },
      { path: 'items', element: <Wrap path="items"><ItemRosterView /></Wrap> },
      { path: 'items/:itemId', element: <Wrap><ItemDetailView /></Wrap> },
      { path: 'relationships', element: <Wrap path="relationships"><RelationshipGraphView /></Wrap> },
      { path: 'family', element: <Wrap path="family"><FamilyTreeView /></Wrap> },
      /*
        One page. The binder is the frame and the book is the page; a chapter in
        the address is the chapter the page is open at — see `TimelineView`. It
        was two screens that looked nothing alike, and then one frame around
        those two, and one route keeps it from becoming two again: the page is
        not remounted when a chapter is opened or closed.
      */
      {
        path: 'manuscript',
        element: <Wrap path="manuscript"><TimelineScreen /></Wrap>,
        children: [
          { path: ':chapterId?', element: <Wrap><TimelineView /></Wrap> },
        ],
      },
      { path: 'corkboard', element: <CorkboardAddress /> },
      { path: 'calendar', element: <Wrap path="calendar"><CalendarView /></Wrap> },
      { path: 'structure', element: <Wrap path="structure"><StructureView /></Wrap> },
      { path: 'arc', element: <Wrap path="arc"><CharacterArcView /></Wrap> },
      { path: 'settings/:group?', element: <Wrap path="settings"><WorldSettingsView /></Wrap> },
      { path: 'lore', element: <Wrap path="lore"><LoreView /></Wrap> },
      { path: 'lore/:pageId', element: <Wrap><LorePageEditor /></Wrap> },
      { path: 'factions', element: <Wrap path="factions"><FactionsView /></Wrap> },
      { path: 'knowledge', element: <Wrap path="knowledge"><KnowledgeView /></Wrap> },
      { path: 'research', element: <Wrap path="research"><ResearchView /></Wrap> },
      { path: 'timeline/*', element: <TimelineAddress /> },
      // A screen that fails, for the e2e suite to see the error screen. Only where `__pwdb` is: dev and e2e builds.
      ...(import.meta.env.DEV || import.meta.env.VITE_E2E ? [{ path: '__throw', element: <Throws /> }] : []),
      ] },
    ],
  },
])
