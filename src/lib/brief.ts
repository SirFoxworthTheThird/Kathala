/**
 * The start of a long text, for a control's name: whole words up to `max`
 * characters, and "…" where it was cut. A revision task from an editor's
 * letter named its group, its checkbox and its delete with the whole point,
 * 470 characters each (UX-2-20); the text itself is read once, as the task.
 */
export function brief(text: string, max = 60): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max).replace(/\s+\S*$/, '')
  return `${cut || t.slice(0, max)}…`
}
