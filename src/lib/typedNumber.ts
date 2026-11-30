/**
 * What a number field typed into is worth once it is finished: a whole number,
 * or null when it holds nothing a number can be read from — empty, a lone minus.
 *
 * The date picker's Day and Year wrote every keystroke as it landed and could
 * never be empty: Backspace on a day of 5 wrote 1, a year of 1893 went through
 * 189, 18, 1 and 0 to *01893*, each an undo step and, in a book whose pins set
 * the clock, each a move of every scene after it (UX-4-7). Now the field holds
 * what is typed, and this decides what to write when it is left.
 */
export function typedNumber(text: string): number | null {
  const t = text.trim()
  if (t === '' || t === '-' || t === '+') return null
  const n = Number(t)
  return Number.isFinite(n) ? Math.floor(n) : null
}
