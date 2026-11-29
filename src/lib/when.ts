/**
 * One way to write a date, everywhere a person reads one (UX-2-27). Drafts showed
 * *23 Nov, 18:10* in a draft's name above *Nov 23, 2026, 6:10 PM* for the same
 * instant, and Beta readers wrote *11/23/2026*, the numeric form X-6 took off the
 * world cards because half the world reads it the other way round.
 *
 * The day first, the month named, the clock 24-hour: the form a draft's name
 * already carries (`sentDraftName`), so a name and the line under it now agree.
 */
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const MOMENT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const CLOCK = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

/** *23 Nov 2026* */
export function daySaid(at: number): string {
  return DAY.format(at)
}

/** *23 Nov 2026, 18:10* */
export function momentSaid(at: number): string {
  return MOMENT.format(at)
}

/** *23 Nov*, for a date in a list that is all this year. */
export function dayMonthSaid(at: number): string {
  return DAY_MONTH.format(at)
}

/** *18:10* */
export function clockSaid(at: number): string {
  return CLOCK.format(at)
}
