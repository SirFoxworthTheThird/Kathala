import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2, Pencil } from 'lucide-react'
import type { MapLayer } from '@/types'
import { ConfirmDialog } from '@/components/ConfirmDialog'

/**
 * Vertical floor selector pinned to the map's right edge. Floors are stacked
 * bottom-to-top like a real building (top floor first), the current one is
 * highlighted, and a "+" adds another level. Each floor can be renamed inline
 * (double-click or the pencil) or removed.
 */
export function FloorSwitcher({
  floors,
  activeId,
  onSwitch,
  onAddLevel,
  onDeleteFloor,
  onRenameFloor,
  readOnly = false,
  rightPanelOpen = false,
}: {
  /** Floors in the group, ordered bottom → top (lowest levelIndex first). */
  readOnly?: boolean
  rightPanelOpen?: boolean
  floors: MapLayer[]
  activeId: string
  onSwitch: (id: string) => void
  onAddLevel: () => void
  onDeleteFloor: (id: string) => void
  onRenameFloor: (id: string, label: string) => void
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const confirmFloor = confirmId ? floors.find((f) => f.id === confirmId) : null

  function startEdit(f: MapLayer) {
    if (readOnly) return
    setEditingId(f.id)
    setDraft(f.levelLabel || '')
  }
  function commitEdit() {
    if (!readOnly && editingId) onRenameFloor(editingId, draft)
    setEditingId(null)
  }

  /*
    Enter or Escape in the rename gives focus back to the level's own button:
    the field it was in is replaced by it, and focus fell to <body> (UX-5-11).
    Not after a click elsewhere, which has put focus where it was meant to go.
  */
  const switcherRef = useRef<HTMLDivElement>(null)
  const refocus = useRef<string | null>(null)
  useEffect(() => {
    if (editingId || !refocus.current) return
    switcherRef.current?.querySelector<HTMLElement>(`[data-floor="${CSS.escape(refocus.current)}"]`)?.focus()
    refocus.current = null
  }, [editingId])

  return (
    <div data-map-floor-switcher className={`pointer-events-none absolute top-1/2 z-[1000] -translate-y-1/2 ${rightPanelOpen ? 'max-sm:hidden right-[18.5rem]' : 'right-2'}`}>
      {/* Named as a group, so its buttons are heard as the map's levels (UX-5-13). */}
      <div ref={switcherRef} role="group" aria-label="Levels" className="pointer-events-auto flex flex-col items-stretch gap-1 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))]/95 p-1 shadow-lg backdrop-blur-sm">
        {!readOnly && <button
          onClick={onAddLevel}
          title="Add a level above"
          aria-label="Add a level above"
          className="flex items-center justify-center rounded-md px-2 py-1 text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))] pointer-coarse:min-h-11"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>}
        {/* Top floor first. */}
        {[...floors].reverse().map((f) => {
          const active = f.id === activeId
          if (!readOnly && editingId === f.id) {
            return (
              <input
                key={f.id}
                autoFocus
                aria-label="Rename level"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); refocus.current = f.id; commitEdit() }
                  else if (e.key === 'Escape') { refocus.current = f.id; setEditingId(null) }
                }}
                className="w-[9rem] rounded-md border border-[hsl(var(--ring))] bg-[hsl(var(--background))] px-1.5 py-1 text-[11px] text-[hsl(var(--foreground))] focus:outline-none"
              />
            )
          }
          return (
            <div key={f.id} className="group/floor relative">
              <button
                data-floor={f.id}
                onClick={() => onSwitch(f.id)}
                onDoubleClick={readOnly ? undefined : () => startEdit(f)}
                title={readOnly ? (f.levelLabel || 'Level') : `${f.levelLabel || 'Level'} — double-click to rename`}
                aria-current={active ? 'true' : undefined}
                className={`flex w-full min-w-[4rem] max-w-[9rem] items-center rounded-md py-1 pl-2 ${readOnly ? 'pr-2' : 'pr-10 pointer-coarse:pr-[4.5rem]'} text-left text-[11px] transition-colors pointer-coarse:min-h-11 pointer-coarse:max-w-[11rem] ${
                  active
                    ? 'bg-[hsl(var(--ring))] font-medium text-[hsl(var(--background))]'
                    : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))]'
                }`}
              >
                <span className="flex-1 truncate">{f.levelLabel || 'Level'}</span>
              </button>
              {/*
                Shown on hover, and to the keyboard as soon as either button has
                focus: they were two stops per floor that Tab reached unseen
                (UX-5-4). On touch the named-group rule in `index.css` shows
                them, and here they are a finger's size, the row tall enough to
                hold them, so a tap on the name does not land on Delete.
              */}
              {!readOnly && <div className="absolute right-0.5 top-1/2 flex -translate-y-1/2 items-center opacity-0 transition-opacity group-hover/floor:opacity-100 focus-within:opacity-100">
                <button
                  onClick={(e) => { e.stopPropagation(); startEdit(f) }}
                  title="Rename this level"
                  // Every pencil was *Rename this level*: it names its level (UX-5-13).
                  aria-label={`Rename ${f.levelLabel || 'level'}`}
                  className={`rounded p-0.5 pointer-coarse:p-2.5 ${active ? 'text-[hsl(var(--background))]' : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'}`}
                >
                  <Pencil className="h-3 w-3" />
                </button>
                {floors.length > 1 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setConfirmId(f.id) }}
                    title="Delete this level"
                    aria-label={`Delete ${f.levelLabel || 'level'}`}
                    className={`rounded p-0.5 pointer-coarse:p-2.5 ${active ? 'text-[hsl(var(--background))]' : 'text-[hsl(var(--muted-foreground))] hover:text-red-400'}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>}
            </div>
          )
        })}
      </div>

      <ConfirmDialog
        open={!readOnly && !!confirmId}
        onOpenChange={(v) => { if (!v) setConfirmId(null) }}
        title={`Delete "${confirmFloor?.levelLabel || 'this level'}"?`}
        description="This removes the level's image and all locations on it. This cannot be undone."
        onConfirm={() => { if (confirmId) onDeleteFloor(confirmId); setConfirmId(null) }}
      />
    </div>
  )
}
