import { useMemo, useState } from 'react'
import { settingsPath } from '@/lib/settingsGroups'
import { useNavigate, useParams } from 'react-router-dom'
import { CalendarDays, History, CircleDashed } from 'lucide-react'
import { useWorld, updateWorld } from '@/db/hooks/useWorlds'
import { useWorldEvents, useWorldChapters, useTimelines, updateEvent } from '@/db/hooks/useTimeline'
import { buildCalendarMonths, type CalendarEvent } from '@/lib/calendarView'
import { dateToDayNumber, defaultCalendar, formatYear } from '@/lib/calendar'
import { useAppStore } from '@/store'
import { useShowMoment } from '@/db/hooks/useShowMoment'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { EmptyState } from '@/components/EmptyState'
import { ScreenMiniPreview } from '@/components/ScreenMiniPreview'
import { Button } from '@/components/ui/button'
import { plural } from '@/lib/plural'

export default function CalendarView() {
  const { worldId } = useParams<{ worldId: string }>()
  const navigate = useNavigate()
  const { activeEventId } = useAppStore()
  const showMoment = useShowMoment()

  const world    = useWorld(worldId ?? null)
  const events   = useWorldEvents(worldId ?? null)
  const chapters = useWorldChapters(worldId ?? null)
  const timelines = useTimelines(worldId ?? null)
  const calendar = world?.calendar ?? null

  /*
    RM-2 a third time: the events on this screen are gated — `useWorldEvents`
    keeps back anything past the reader's position — but the *chronology* was
    not. Every chip carried `draggable`, the header told the reader to use it,
    and dropping one wrote `inWorldTime` to the author's event. Reproduced by
    driving a real drag on a freshly downloaded book, which the reader run said
    it had not managed; the write lands.
  */
  const readOnly = useGate().active

  const [dragId, setDragId] = useState<string | null>(null)
  const [overCell, setOverCell] = useState<string | null>(null)

  const months = useMemo(
    () => (calendar ? buildCalendarMonths({ events, chapters, calendar, timelines, rules: { pinsSetClock: world?.pinsSetClock } }) : []),
    [calendar, events, chapters, timelines, world?.pinsSetClock]
  )

  // HB-5: the page read authoritative while mostly reflecting missing data —
  // every scene with nothing said about its timing stacks on the day the last
  // one landed on, which for a fresh world is the first day of the year. The
  // count is of scenes actually drawn here, so it matches what is on screen.
  const provisionalCount = useMemo(
    () => months.reduce(
      (n, m) => n + [...m.eventsByDay.values()].flat().filter((e) => e.provisional).length,
      0,
    ),
    [months]
  )

  function openEvent(ev: CalendarEvent) {
    const full = events.find((e) => e.id === ev.id)
    // Looking at a scene is not the same as having read up to it.
    showMoment(ev.id)
    navigate(`/worlds/${worldId}/manuscript${full ? `/${full.chapterId}` : ''}`)
  }

  async function dropOnDay(year: number, month: number, day: number) {
    setOverCell(null)
    const id = dragId
    setDragId(null)
    // The chip is not draggable while reading, so `dragId` is already null and
    // this cannot be reached from the UI. Said here as well because a drop is a
    // gesture the platform can deliver without the drag having started here.
    if (readOnly) return
    if (!id || !calendar) return
    // The calendar shows the global clock; an inWorldTime pin is a day on the
    // event's own timeline, so subtract that timeline's offset.
    const ev = events.find((e) => e.id === id)
    const offset = timelines.find((t) => t.id === ev?.timelineId)?.dayOffset ?? 0
    await updateEvent(id, { inWorldTime: dateToDayNumber(calendar, { year, month, day }) - offset })
  }

  if (!calendar) {
    return (
      <div className="p-6">
        {/*
          CAL-2 filed this as "the nav item is present when the feature cannot
          work" and asked for the item to be hidden. Hiding it hides the
          feature — nothing else in the app mentions that a calendar exists.
          What made the visit a dead end was the way out: *enable a calendar in
          world settings*, and a button landing at the top of an eleven-section
          page with the calendar somewhere down it. The screen does the thing
          instead, and settings remains one click away for tuning it.
        */}
        <EmptyState
          icon={CalendarDays}
          preview={<ScreenMiniPreview kind="calendar" />}
          title="No calendar yet"
          description="The calendar view lays your scenes out by in-world date, and turns day counts into dates across the app. Start from a standard twelve-month year — you can rename the months, change their lengths and set the starting year afterwards."
          action={(
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                size="sm"
                className="gap-2"
                onClick={() => worldId && updateWorld(worldId, { calendar: defaultCalendar() })}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Enable calendar
              </Button>
              <Button size="sm" variant="outline" onClick={() => navigate(settingsPath(worldId ?? '', 'settings-calendar'), { state: { section: 'settings-calendar' } })}>
                Set it up in World settings
              </Button>
            </div>
          )}
        />
      </div>
    )
  }

  // "2025", or "19 BBY" where the calendar has eras.
  const yearOf = (year: number) => formatYear(calendar, year)
  const weekdays = calendar.week?.days.length ? calendar.week.days : null

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-[hsl(var(--border))] px-6 py-3">
        <h1 className="text-lg font-semibold text-[hsl(var(--foreground))]">Calendar</h1>
        <p className="text-xs text-[hsl(var(--muted-foreground))]">
          Scenes by in-world date.{readOnly ? '' : ' Drag a scene to a day to pin it there.'}
        </p>
        {provisionalCount > 0 && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[hsl(var(--warning))]">
            <CircleDashed className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {plural(provisionalCount, 'scene has', 'scenes have')} no timing yet — shown dashed,
              on the day the scene before {provisionalCount === 1 ? 'it' : 'them'} landed on. Set <em>Elapsed Time</em> on a scene,
              or drag it onto a day here.
            </span>
          </p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {months.length === 0 ? (
          <p className="py-10 text-center text-sm text-[hsl(var(--muted-foreground))]">
            No dated scenes yet. Add scenes (with travel days or an in-world date) to see them here.
          </p>
        ) : (
          <div className="mx-auto flex max-w-4xl flex-col gap-6">
            {months.map((m) => (
              <div key={m.key} className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
                <h2 className="mb-2 text-sm font-semibold text-[hsl(var(--foreground))]">
                  {m.monthName} <span className="text-[hsl(var(--muted-foreground))]">{yearOf(m.year)}</span>
                </h2>
                {/*
                  A stretch of days outside the months is not a month, and a
                  seven-column grid holding one cell reads as a broken one. It
                  gets a column per day instead, and a lone day drops its number
                  entirely — "Midyear's Day" is the whole of that date, which is
                  what `formatInWorldDate` prints for it too.
                */}
                {/*
                  With a week, the columns are its days, headed, and the 1st
                  sits under its own weekday. The grid was seven columns
                  starting every month in the first, so it looked like a week
                  and was not one: writer run 9's 1 October 2025, a Wednesday,
                  was drawn as the first day of a week.
                */}
                {weekdays && m.firstWeekday !== null && (
                  <div className="mb-1 grid gap-1" style={{ gridTemplateColumns: `repeat(${weekdays.length}, minmax(0, 1fr))` }} aria-hidden="true">
                    {weekdays.map((d, i) => (
                      <div key={i} className="truncate text-center text-[10px] font-medium uppercase tracking-wide text-[hsl(var(--muted-foreground))]">{d.slice(0, 3)}</div>
                    ))}
                  </div>
                )}
                <div
                  className="grid gap-1"
                  data-week-start={weekdays && m.firstWeekday !== null ? m.firstWeekday : undefined}
                  style={{ gridTemplateColumns: `repeat(${weekdays && m.firstWeekday !== null ? weekdays.length : m.intercalary ? Math.min(m.days, 7) : 7}, minmax(0, 1fr))` }}
                >
                  {weekdays && m.firstWeekday !== null && Array.from({ length: m.firstWeekday }, (_, i) => <div key={`lead-${i}`} aria-hidden="true" />)}
                  {Array.from({ length: m.days }, (_, i) => i + 1).map((day) => {
                    const cellKey = `${m.key}-${day}`
                    const dayEvents = m.eventsByDay.get(day) ?? []
                    const isOver = overCell === cellKey
                    const bare = m.intercalary && m.days === 1
                    return (
                      <div
                        key={day}
                        aria-label={bare
                          ? `${m.monthName}, ${yearOf(m.year)}`
                          : `${m.monthName} ${day}, ${yearOf(m.year)}`}
                        onDragOver={(e) => { if (dragId) { e.preventDefault(); setOverCell(cellKey) } }}
                        onDragLeave={() => setOverCell((c) => (c === cellKey ? null : c))}
                        onDrop={(e) => { e.preventDefault(); void dropOnDay(m.year, m.month, day) }}
                        className={`flex min-h-[3.5rem] flex-col rounded border p-1 transition-colors ${
                          isOver
                            ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent)/0.4)]'
                            : dayEvents.length
                              ? 'border-[hsl(var(--border))] bg-[hsl(var(--background))]'
                              : 'border-transparent bg-[hsl(var(--muted)/0.25)]'
                        }`}
                      >
                        {!bare && (
                          <span className={`text-[10px] tabular-nums ${dayEvents.length ? 'text-[hsl(var(--foreground))]' : 'text-[hsl(var(--muted-foreground))]'}`}>
                            {day}
                          </span>
                        )}
                        <div className="mt-0.5 flex flex-col gap-0.5">
                          {dayEvents.map((ev) => {
                            const isActive = ev.id === activeEventId
                            return (
                              <button
                                key={ev.id}
                                draggable={!readOnly}
                                onDragStart={() => { if (!readOnly) setDragId(ev.id) }}
                                onDragEnd={() => { setDragId(null); setOverCell(null) }}
                                onClick={() => openEvent(ev)}
                                title={[
                                  ev.title,
                                  ev.isFlashback ? '(flashback)' : null,
                                  ev.provisional ? '— no timing set; this date is derived, not chosen' : null,
                                ].filter(Boolean).join(' ')}
                                className={`flex items-center gap-0.5 truncate rounded px-1 py-0.5 text-left text-[10px] transition-colors pointer-coarse:min-h-8 ${
                                  isActive
                                    ? 'pw-ink-on bg-[hsl(var(--ring))] [--on:hsl(var(--ring))]'
                                    : 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent)/0.7)]'
                                } ${ev.provisional && !isActive ? 'border border-dashed border-amber-500/60' : ''} ${dragId === ev.id ? 'opacity-40' : ''}`}
                              >
                                {ev.isFlashback && <History className="h-2.5 w-2.5 shrink-0 opacity-70" aria-hidden="true" />}
                                {ev.provisional && (
                                  <CircleDashed className="h-2.5 w-2.5 shrink-0 opacity-70" aria-hidden="true" />
                                )}
                                <span className="truncate">{ev.title || 'Untitled'}</span>
                                {/* The dash and the glyph are both visual; a
                                    screen reader gets the distinction here. */}
                                {ev.provisional && <span className="sr-only">, no timing set</span>}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
