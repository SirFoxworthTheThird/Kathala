import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { SettingsGroup } from '@/lib/settingsGroups'

/*
  World settings as pages, one per group (docs/records/settings-plan.md, D-1).

  On a laptop the list of pages stays beside the one open; on a phone the list
  is a screen of its own (`SettingsList`), and a page has a way back to it.
  Each is rendered only where it is shown, with `useMediaQuery`, rather than
  hidden with CSS: a hidden copy of the list would still be the first match for
  a lookup of one of its links.
*/

const pagePath = (worldId: string, group: SettingsGroup) => `/worlds/${worldId}/settings/${group.id}`

/** A page in the list beside a page, on a laptop; `note` is said under its name. */
function PageLink({ worldId, group, note }: { worldId: string; group: SettingsGroup; note?: string }) {
  return (
    <NavLink
      to={pagePath(worldId, group)}
      aria-labelledby={note ? `settings-page-${group.id}` : undefined}
      aria-describedby={note ? `settings-note-${group.id}` : undefined}
      className={({ isActive }) => `block rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] ${
        isActive
          ? 'bg-[hsl(var(--accent))] font-medium text-[hsl(var(--foreground))]'
          : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent)/0.5)] hover:text-[hsl(var(--foreground))]'
      }`}
    >
      <span id={`settings-page-${group.id}`} className="block">{group.label}</span>
      {note && <span id={`settings-note-${group.id}`} className="mt-0.5 block text-xs font-normal text-[hsl(var(--muted-foreground))]">{note}</span>}
    </NavLink>
  )
}

/** What a group holds, as said under its name: a reader's groups hold less. */
const holdsFor = (group: SettingsGroup, readingMode: boolean) => (readingMode && group.readerHolds) || group.holds

export function SettingsPage({ worldId, group, groups, wide, scope, children }: {
  worldId: string
  group: SettingsGroup
  groups: readonly SettingsGroup[]
  wide: boolean
  /** What the page's settings apply to, said once under its title (D-3). */
  scope: string
  children: ReactNode
}) {
  const book = groups.filter((g) => !g.device)
  const device = groups.filter((g) => g.device)
  return (
    <div className="flex min-h-full">
      {wide && (
        <div className="w-52 shrink-0 border-r border-[hsl(var(--border))]">
        <nav aria-label="Settings pages" className="sticky top-0 p-4 pr-2">
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">Settings</p>
          <ul className="space-y-0.5">
            {book.map((g) => <li key={g.id}><PageLink worldId={worldId} group={g} /></li>)}
          </ul>
          {/* Every book's, not this one's: apart from the book's own pages (D-2). */}
          {device.length > 0 && (
            <ul className="mt-4 space-y-0.5 border-t border-[hsl(var(--border))] pt-4">
              {device.map((g) => <li key={g.id}><PageLink worldId={worldId} group={g} note={g.holds} /></li>)}
            </ul>
          )}
        </nav>
        </div>
      )}
      <div className={`min-w-0 flex-1 ${wide ? 'p-6' : 'p-4'}`}>
        <div className="max-w-2xl">
          {!wide && (
            <Link
              to={`/worlds/${worldId}/settings`}
              className="-ml-1 mb-3 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              All settings
            </Link>
          )}
          <h1 className="text-xl font-semibold text-[hsl(var(--foreground))]">{group.label}</h1>
          <p className="mt-1 text-sm text-[hsl(var(--muted-foreground))]">{scope}</p>
          <div className="mt-6 space-y-10">{children}</div>
        </div>
      </div>
    </div>
  )
}

/** The list of a book's settings pages, as a phone shows it at Settings. */
export function SettingsList({ worldId, groups, readingMode }: {
  worldId: string
  groups: readonly SettingsGroup[]
  readingMode: boolean
}) {
  return (
    <div className="max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold text-[hsl(var(--foreground))]">Settings</h1>
      <nav aria-label="Settings pages" className="space-y-4">
        {[groups.filter((g) => !g.device), groups.filter((g) => g.device)].filter((list) => list.length > 0).map((list) => (
        <ul key={list[0].id} className="divide-y divide-[hsl(var(--border))] overflow-hidden rounded-lg border border-[hsl(var(--border))]">
          {list.map((g) => (
            <li key={g.id}>
              {/* The link is named by the group alone; what it holds describes it, inside the link so a tap on it opens the page too. */}
              <Link
                to={pagePath(worldId, g)}
                aria-labelledby={`settings-group-${g.id}`}
                aria-describedby={`settings-holds-${g.id}`}
                className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-[hsl(var(--accent)/0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--ring))]"
              >
                <span className="min-w-0 flex-1">
                  <span id={`settings-group-${g.id}`} className="block text-sm font-medium text-[hsl(var(--foreground))]">{g.label}</span>
                  <span id={`settings-holds-${g.id}`} className="block text-xs text-[hsl(var(--muted-foreground))]">{holdsFor(g, readingMode)}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        ))}
      </nav>
    </div>
  )
}
