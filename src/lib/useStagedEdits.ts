import { useEffect, useRef } from 'react'

/**
 * A panel's edits to one record, held as they are typed and written when the
 * field loses focus or a choice is made (UX-5-5).
 *
 * Also written when the panel closes or turns to another record. A field that
 * unmounts with focus in it gets no blur, so a panel that saved only on blur
 * would lose what was typed when Escape, a sidebar row or a playback step took
 * it away. The edits are kept with the record they were typed for, so a panel
 * turned to another record writes them to the one they belong to.
 *
 * `write` must be stable (a module function), since it is what the cleanup
 * calls.
 */
export function useStagedEdits<P extends object>(id: string, write: (id: string, patch: P) => unknown) {
  const pending = useRef<{ id: string; patch: P } | null>(null)

  useEffect(() => () => {
    const p = pending.current
    pending.current = null
    if (p) void write(p.id, p.patch)
  }, [id, write])

  function stage(patch: P) {
    const before = pending.current?.id === id ? pending.current.patch : ({} as P)
    pending.current = { id, patch: { ...before, ...patch } }
  }

  function flush() {
    const p = pending.current
    pending.current = null
    if (p) void write(p.id, p.patch)
  }

  return {
    /** Hold an edit, to be written by `flush`, or when the panel goes. */
    stage,
    /** Write what is held now: on blur. */
    flush,
    /** Hold an edit and write it at once: a choice, which has no blur to wait for. */
    save(patch: P) { stage(patch); flush() },
  }
}
