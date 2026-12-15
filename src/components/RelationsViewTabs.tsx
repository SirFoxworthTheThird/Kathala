import { useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { GitFork, Network } from 'lucide-react'
import { cn } from '@/lib/utils'

export type RelationsTab = 'network' | 'family'

const TABS: ReadonlyArray<{ id: RelationsTab; label: string; to: string; icon: typeof Network }> = [
  { id: 'network', label: 'Network', to: 'relationships', icon: Network },
  { id: 'family', label: 'Family tree', to: 'family', icon: GitFork },
]

/**
 * Tab awaiting focus after a switch unmounts the outgoing view and mounts the
 * destination view's tablist. Cleared as soon as the destination tab takes
 * focus.
 *
 * Every switch sets it, a click as well as the arrow keys. It was the arrow
 * keys only, so a tab activated any other way — a click, or a screen reader
 * activating the other tab from browse mode, which the arrow-key path never
 * sees since an unselected tab is out of the Tab order — was unmounted with
 * focus on it, and focus fell to the top of the page. The outgoing view stays
 * on screen for a frame after the address changes, which is also why a test
 * that focused the tab itself right after a click sometimes focused the old one.
 */
const pendingFocus: { tab: RelationsTab | null } = { tab: null }

function setPendingFocusTab(tab: RelationsTab | null) {
  pendingFocus.tab = tab
}

function consumePendingFocusTab(active: RelationsTab): boolean {
  if (pendingFocus.tab !== active) return false
  pendingFocus.tab = null
  return true
}

/**
 * Shared two-tab switcher uniting the social relationship network and the
 * generational family tree under the single Relations navigation destination.
 * Both routes (`/relationships` and `/family`) remain direct URLs so bookmarks,
 * character-page "Show in tree" links, and browser history work seamlessly.
 */
export function RelationsViewTabs({ active }: { active: RelationsTab }) {
  const { worldId } = useParams<{ worldId: string }>()
  const navigate = useNavigate()
  const refs = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    if (!consumePendingFocusTab(active)) return
    const idx = TABS.findIndex((t) => t.id === active)
    if (idx !== -1) refs.current[idx]?.focus({ preventScroll: true })
  }, [active])

  function select(tab: RelationsTab) {
    const target = TABS.find((t) => t.id === tab)
    if (!target || !worldId) return
    setPendingFocusTab(tab !== active ? tab : null)
    if (tab !== active) navigate(`/worlds/${worldId}/${target.to}`)
  }

  return (
    <div
      role="tablist"
      aria-label="Relations views"
      className="inline-flex shrink-0 items-center rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--muted)/0.5)] p-0.5 text-xs"
    >
      {TABS.map((t, idx) => {
        const Icon = t.icon
        const selected = t.id === active
        return (
          <button
            key={t.id}
            ref={(el) => { refs.current[idx] = el }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => select(t.id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault()
                const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length
                select(TABS[nextIdx].id)
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]',
              selected
                ? 'bg-[hsl(var(--card))] text-[hsl(var(--foreground))] shadow-sm'
                : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]',
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.label}</span>
          </button>
        )
      })}
    </div>
  )
}
