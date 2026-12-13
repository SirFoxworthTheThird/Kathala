import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ChevronDown, PanelLeftClose, PanelLeftOpen, Pin } from 'lucide-react'
import { useAppStore } from '@/store'
import { cn } from '@/lib/utils'
import { activeNavSegment, partitionNavItems, type NavItem } from './navItems'
import { useReadingMode } from '@/db/hooks/useReading'

function RailLink({ item, worldId, expanded, active, pinned, showPin, onTogglePin, onNavigate }: {
  item: NavItem
  worldId: string
  expanded: boolean
  active: boolean
  pinned?: boolean
  showPin?: boolean
  onTogglePin?: () => void
  onNavigate?: () => void
}) {
  const { to, label, icon: Icon } = item
  const link = (
    <Link
      to={`/worlds/${worldId}/${to}`}
      onClick={onNavigate}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      title={expanded ? undefined : label}
      className={cn(
        'flex h-9 items-center gap-3 rounded-md px-2.5 transition-colors',
        onTogglePin ? 'min-w-0 flex-1' : 'mx-1.5',
        active
          ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
          : cn(
              'hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))]',
              // The second tier was 0.7 of the muted ink, under AA; the divider above it is what groups it.
              'text-[hsl(var(--muted-foreground))]'
            )
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className={cn('truncate text-sm transition-opacity duration-150', expanded ? 'opacity-100' : 'opacity-0')}>
        {label}
      </span>
    </Link>
  )

  if (!onTogglePin) return link

  return (
    <div className="group relative mx-1.5 flex items-center">
      {link}
      {expanded && showPin && (
        <button
          type="button"
          onClick={onTogglePin}
          aria-label={pinned ? `Unpin ${label}` : `Pin ${label}`}
          aria-pressed={!!pinned}
          title={pinned ? `Unpin ${label}` : `Pin ${label} so it stays visible when Story tools is collapsed`}
          className={cn(
            'absolute right-1 flex h-6 w-6 items-center justify-center rounded transition-opacity hover:bg-[hsl(var(--background))/0.6] hover:text-[hsl(var(--foreground))] focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[hsl(var(--ring))]',
            pinned
              ? 'text-[hsl(var(--foreground))] opacity-90'
              : 'pointer-events-none text-[hsl(var(--muted-foreground))] opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100'
          )}
        >
          <Pin className={cn('h-3 w-3', pinned && 'fill-current')} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

/**
 * Desktop left navigation rail. Collapsed to an icon-only rail by default; it
 * expands to show labels on hover, or stays expanded when pinned (persisted via
 * `navPinned`). Hidden below `lg`, where the top-bar hamburger drawer is used
 * instead. The reserved width is driven by the `data-nav-rail` CSS variable on
 * the AppShell root, so hover-expansion overlays the content rather than
 * reflowing it.
 */
export function NavRail() {
  const { worldId } = useParams<{ worldId: string }>()
  const { pathname } = useLocation()
  const navPinned = useAppStore((s) => s.navPinned)
  const setNavPinned = useAppStore((s) => s.setNavPinned)
  const storyToolsOpen = useAppStore((s) => s.storyToolsOpen)
  const setStoryToolsOpen = useAppStore((s) => s.setStoryToolsOpen)
  const pinnedNavTools = useAppStore((s) => s.pinnedNavTools)
  const togglePinnedNavTool = useAppStore((s) => s.togglePinnedNavTool)
  const [hovered, setHovered] = useState(false)
  const readingMode = useReadingMode(worldId ?? null)

  if (!worldId) return null
  const expanded = navPinned || hovered
  const collapseHover = () => setHovered(false)
  const pinnedSet = new Set(pinnedNavTools.map((t) => (t === 'family' ? 'relationships' : t)))
  const activeSegment = activeNavSegment(pathname)
  const { core, allStoryTools, shownStoryTools, footer } = partitionNavItems({
    readingMode,
    storyToolsOpen,
    pinnedNavTools,
    activeSegment,
  })

  return (
    <nav
      // Distinct from AppShell's `data-nav-rail`, which carries the width
      // variable ("pinned"/"collapsed") and would match a bare selector here.
      data-rail-chrome
      aria-label="Main navigation"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        // z above the fixed chapter-timeline bar (z-1000) so the expanded rail
        // overlays it, but below modals/panels (z-3000+).
        'fixed left-0 top-12 bottom-0 z-[1100] hidden flex-col border-r border-[hsl(var(--border))] bg-[hsl(var(--card))] transition-[width] duration-150 lg:flex',
        expanded ? 'w-52 shadow-xl' : 'w-[3.25rem]'
      )}
    >
      <div className="flex-1 overflow-y-auto overflow-x-hidden py-2">
        {core.map((item) => (
          <RailLink key={item.to} item={item} worldId={worldId} expanded={expanded} active={activeSegment === item.to} onNavigate={collapseHover} />
        ))}

        {/* Collapsible Story tools tier: keeps day-1 rail calm while preserving
            each tool's fixed position when expanded or pinned. */}
        {allStoryTools.length > 0 && (
          <>
            <div className="my-2 px-2.5">
              <div className="h-px bg-[hsl(var(--border))]" />
            </div>
            <button
              type="button"
              onClick={() => setStoryToolsOpen(!storyToolsOpen)}
              aria-expanded={storyToolsOpen}
              aria-controls="nav-story-tools"
              title={expanded ? undefined : 'Story tools'}
              className="mx-1.5 flex h-9 w-[calc(100%-0.75rem)] items-center gap-3 rounded-md px-2.5 text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))]"
            >
              <ChevronDown
                className={cn('h-4 w-4 shrink-0 transition-transform duration-150', !storyToolsOpen && '-rotate-90')}
                aria-hidden="true"
              />
              <span className={cn('truncate text-xs font-medium uppercase tracking-wider transition-opacity duration-150', expanded ? 'opacity-100' : 'opacity-0')}>
                Story tools
              </span>
            </button>
            <div id="nav-story-tools">
              {shownStoryTools.map((item) => {
                const pinned = pinnedSet.has(item.to)
                return (
                  <RailLink
                    key={item.to}
                    item={item}
                    worldId={worldId}
                    expanded={expanded}
                    active={activeSegment === item.to}
                    pinned={pinned}
                    showPin={storyToolsOpen || pinned}
                    onTogglePin={() => togglePinnedNavTool(item.to)}
                    onNavigate={collapseHover}
                  />
                )
              })}
            </div>
          </>
        )}
      </div>

      {/* Footer: Settings stays always reachable above the rail pin toggle. */}
      <div className="border-t border-[hsl(var(--border))] py-1.5">
        {footer.map((item) => (
          <RailLink key={item.to} item={item} worldId={worldId} expanded={expanded} active={activeSegment === item.to} onNavigate={collapseHover} />
        ))}
        <button
          onClick={() => setNavPinned(!navPinned)}
          aria-label={navPinned ? 'Collapse navigation' : 'Pin navigation open'}
          aria-pressed={navPinned}
          title={navPinned ? 'Collapse navigation' : 'Pin navigation open'}
          className="mx-1.5 flex h-9 w-[calc(100%-0.75rem)] items-center gap-3 rounded-md px-2.5 text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))]"
        >
          {navPinned
            ? <PanelLeftClose className="h-4 w-4 shrink-0" aria-hidden="true" />
            : <PanelLeftOpen className="h-4 w-4 shrink-0" aria-hidden="true" />}
          <span className={cn('truncate text-sm transition-opacity duration-150', expanded ? 'opacity-100' : 'opacity-0')}>
            {navPinned ? 'Collapse' : 'Pin open'}
          </span>
        </button>
      </div>
    </nav>
  )
}
