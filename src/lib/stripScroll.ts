/**
 * Bringing the active scene's tick into view in the chapter bar's strip, by
 * scrolling the strip and nothing else (UX-5-2).
 *
 * The bar called `scrollIntoView({ inline: 'nearest' })` on the tick at every
 * cursor change. That scrolls **every** scrollable ancestor, an
 * `overflow: hidden` one included, and the bar's own row is one: on Maps on a
 * phone it is wider than the screen, so the row itself was scrolled sideways and
 * took Pause and Stop off the left edge, where no swipe brings them back.
 *
 * The strip's own scroll offset is the only thing to move, so this works it out
 * from the two boxes. Pure, so it can be tested without a layout engine.
 */

export interface Span { left: number; right: number }

/**
 * The strip's new `scrollLeft` to show `tick` whole, or null where it already
 * shows. A tick wider than the strip is aligned to its start.
 */
export function stripScrollFor(scrollLeft: number, strip: Span, tick: Span): number | null {
  if (tick.left >= strip.left && tick.right <= strip.right) return null
  if (tick.left < strip.left || tick.right - tick.left > strip.right - strip.left) {
    return scrollLeft - (strip.left - tick.left)
  }
  return scrollLeft + (tick.right - strip.right)
}

/** Scroll `strip` so `tick` shows, touching no other element's scroll. */
export function revealInStrip(strip: HTMLElement | null, tick: HTMLElement | null): void {
  if (!strip || !tick || !strip.contains(tick)) return
  const s = strip.getBoundingClientRect()
  const t = tick.getBoundingClientRect()
  const next = stripScrollFor(strip.scrollLeft, s, t)
  if (next !== null) strip.scrollTo({ left: Math.max(0, next), behavior: 'smooth' })
}
