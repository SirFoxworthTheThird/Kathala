import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import {
  SETTINGS_COLLAPSED_KEY, parseCollapsed, serialiseCollapsed,
  isSectionOpen, toggleSection, revealSection,
} from '@/lib/settingsSections'
import { sectionFolds } from '@/lib/settingsGroups'

interface SettingsFoldState {
  collapsed: string[]
  setCollapsed: (next: string[]) => void
  toggle: (id: string) => void
  /** Open a section without closing anything — what a jump link needs. */
  reveal: (id: string) => void
}

const FoldContext = createContext<SettingsFoldState | null>(null)

/**
 * The open/closed state of the World settings sections that fold, shared so
 * that a jump to a section can open it before scrolling there.
 *
 * Kept in `localStorage` rather than in the Zustand store: it is a per-device
 * view preference with no bearing on the world, and the store's persisted slice
 * is a deliberately short list.
 */
export function SettingsFoldProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsedState] = useState<string[]>(
    () => parseCollapsed(typeof localStorage === 'undefined' ? null : localStorage.getItem(SETTINGS_COLLAPSED_KEY)),
  )

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_COLLAPSED_KEY, serialiseCollapsed(collapsed))
    } catch {
      // A full or blocked store must not take the settings screen down with it.
    }
  }, [collapsed])

  const value = useMemo<SettingsFoldState>(() => ({
    collapsed,
    setCollapsed: setCollapsedState,
    toggle: (id) => setCollapsedState((c) => toggleSection(c, id)),
    // Same array back when the section is open already — see `revealSection`.
    reveal: (id) => setCollapsedState((c) => revealSection(c, id) as string[]),
  }), [collapsed])

  return <FoldContext.Provider value={value}>{children}</FoldContext.Provider>
}

export function useSettingsFold(): SettingsFoldState {
  const ctx = useContext(FoldContext)
  if (!ctx) throw new Error('useSettingsFold must be used inside SettingsFoldProvider')
  return ctx
}

/**
 * One section of World settings.
 *
 * In the groups that run past two screens on a phone (This book, Story tools:
 * `SettingsGroup.folds`), its heading is the control that folds it; elsewhere
 * the heading is only a heading, and the section is always open. A fold
 * remembered for a section of another group is ignored rather than obeyed,
 * since there is no control there to open it again.
 *
 * The `<section>` always renders, carrying `id` and `data-settings-section`
 * whether it is open or shut, so a jump to it has somewhere to land.
 *
 * The blurb folds with the body. It is the section's explanation of itself
 * (**X-5**), which is exactly the prose someone folding a section is trying to
 * get out of the way.
 */
export function SettingsSection({
  id, label, blurb, children,
}: {
  id: string
  label: string
  blurb?: ReactNode
  children: ReactNode
}) {
  const { collapsed, toggle } = useSettingsFold()
  const folds = sectionFolds(id)
  const open = !folds || isSectionOpen(collapsed, id)
  const heading = (
    <h2 className="text-sm font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))] transition-colors group-hover:text-[hsl(var(--foreground))]">
      {label}
    </h2>
  )

  return (
    <section id={id} data-settings-section={label} className="scroll-mt-4 space-y-4">
      <div>
        {folds ? (
          <button
            type="button"
            onClick={() => toggle(id)}
            aria-expanded={open}
            className="group flex w-full items-center gap-1.5 text-left"
          >
            <ChevronRight
              className={`h-3.5 w-3.5 shrink-0 text-[hsl(var(--muted-foreground))] transition-transform ${open ? 'rotate-90' : ''}`}
              aria-hidden="true"
            />
            {heading}
          </button>
        ) : heading}
        {open && blurb && (
          <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">{blurb}</p>
        )}
      </div>
      {open && children}
    </section>
  )
}
