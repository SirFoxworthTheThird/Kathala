/**
 * Where keyboard focus goes when the control that has it is taken away
 * (ux-expert-fixes-plan-2.md, Part 6: UX-4-11, UX-5-11).
 *
 * A control that unmounts or becomes disabled while it has focus leaves it on
 * `<body>`, and a keyboard or screen-reader user starts again from the top of
 * the page. That happened after *Take off*, after deleting research, after an
 * order arrow reached the end of its list, after Stop, and after a rename. The
 * act is often asynchronous — a write, then a live query, then a render — so
 * this waits for the control to go, and only then moves focus, and only if
 * nothing else has taken it in the meantime.
 */
export function keepFocus(
  from: Element | null | undefined,
  next: () => Element | null | undefined,
  { frames = 90 }: { frames?: number } = {},
): void {
  if (typeof window === 'undefined') return
  let n = 0
  const tick = () => {
    const active = document.activeElement
    const fromGone = !from || !from.isConnected || (from as HTMLButtonElement).disabled === true || active !== from
    if (fromGone) {
      // Someone else has focus on purpose: a dialog that opened, a field that took it.
      if (active && active !== document.body && active !== from && active.isConnected) return
      const target = next()
      if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: false })
      return
    }
    if (++n < frames) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/**
 * The control matching `control` in the row after `from`'s, else the row
 * before; for a ✕ in a list, the next ✕ along. Read before the row goes, while
 * the rows around it are still where they were.
 */
export function rowSuccessor(from: Element, row: string, control: string): HTMLElement | null {
  const here = from.closest(row)
  if (!here) return null
  for (const sibling of [here.nextElementSibling, here.previousElementSibling]) {
    const c = sibling?.matches(row) ? sibling.querySelector<HTMLElement>(control) : null
    if (c && !(c as HTMLButtonElement).disabled) return c
  }
  return null
}
