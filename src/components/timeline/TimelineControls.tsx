import { type CSSProperties } from 'react'
import { useMatch } from 'react-router-dom'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { ChevronLeft, ChevronRight, ChevronDown, Play, Pause, Square, GitCompareArrows, X } from 'lucide-react'
import { useAppStore, type PlaybackSpeed } from '@/store'
import { SPEED_LABEL } from '@/features/timeline/useTimelinePlayback'
import { useMediaQuery } from '@/lib/useMediaQuery'
import type { Chapter, WorldEvent } from '@/types'
import { keepFocus } from '@/lib/keepFocus'

// ── Controls bar ──────────────────────────────────────────────────────────────

export interface ControlsProps {
  isPlaying: boolean
  speed: PlaybackSpeed
  showStop: boolean
  showDiff: boolean
  showClear: boolean
  color: string
  onPlayPause: () => void
  onStop: () => void
  onSpeedChange: () => void
  onDiffOpen: () => void
  onClear: () => void
  /** Hide the play/speed controls entirely. */
  showPlay?: boolean
  /** Tooltip for the play button — differs for the merged read-through. */
  playLabel?: string
  /**
   * Show the roll-up control. Off for the frame narrative's outer track, which
   * renders a second copy of this cluster: one bar rolls up as one thing, so a
   * second button for it would be a duplicate rather than a choice.
   */
  showCollapse?: boolean
}

export function Controls({ isPlaying, speed, showStop, showDiff, showClear, color, onPlayPause, onStop, onSpeedChange, onDiffOpen, onClear, showPlay = true, playLabel = 'Play story on the map', showCollapse = true }: ControlsProps) {
  // Comparing two chapters exists to catch continuity drift in a draft, and it
  // shows the later chapter's contents wholesale — the sharpest way left to
  // read ahead by accident. Gating it here rather than at each of the four
  // tracks that render these controls keeps a fifth one right by default.
  const gate = useGate()

  /*
    The story player belongs to the map, because the map is what it drives: it
    walks the time cursor from scene to scene so the cast moves across the
    picture. On the Timeline, on a character page, on the Read screen it was a
    transport control for something not on screen — and pressing it navigated
    you to the map to find out what it had done.

    That last part is why it was filed as a reading fault before it was
    understood as a placement one: a blind reader run met play and a speed
    control in the bar while reading, on a screen where the only thing they
    could do was take the reader out of the book.

    Route rather than gate: this is the wrong place for the control whoever is
    looking at it.
  */
  const player = !!useMatch('/worlds/:worldId/maps')
  /*
    On a phone on the map, the player takes Compare's place (UX-6-11). Six
    44px buttons and the scene's panel are wider than a 390px screen, and the
    chapter strip's arrow sat over the scene steppers; at 320 neither stepper
    was on screen. Compare is in the bar on every other screen.
  */
  const narrow = useMediaQuery('(max-width: 480px)')
  // MT-3: rolling the bar up is read from the store here rather than passed
  // down, for the same reason the gate is — all four tracks render this cluster,
  // and the control should not have to be wired through each of them.
  const setBarCollapsed = useAppStore((s) => s.setBarCollapsed)
  /*
    24px minimum, in px rather than rem.

    Every control in this bar was an icon of 10 or 11px in 0.2rem of padding —
    16 and 17px square, measured by a blind reader run, which put two of them
    18px apart at the bottom-left of every screen. One of the two drops the
    reader's place in the book. WCAG 2.5.8 asks for 24.

    px because that is the unit the rule is written in, and because the reading
    type controls move the root font size: a target specified in rem would
    shrink below the minimum for a reader who picked the smallest type.
  */
  const btn = (clr: string): CSSProperties => ({
    background: 'none', border: 'none', cursor: 'pointer', color: clr,
    padding: '0.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center',
    minWidth: '24px', minHeight: '24px',
    borderRadius: '3px', flexShrink: 0,
  })
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '0.05rem',
      padding: '0 0.4rem', height: '100%', flexShrink: 0,
      borderRight: '1px solid var(--tl-border)',
    }}>
      {showPlay && player && (
      <button data-tl-play onClick={onPlayPause} title={isPlaying ? 'Pause' : playLabel} className="tl-hit" style={btn(color)}>
        {isPlaying ? <Pause size={12} /> : <Play size={12} />}
      </button>
      )}
      {showStop && player && (
        <button
          // Stop goes when playing does: focus goes to Play beside it, not to <body> (UX-5-11).
          onClick={(e) => { const from = e.currentTarget; const play = from.parentElement?.querySelector('[data-tl-play]'); onStop(); keepFocus(from, () => play) }}
          title="Stop" className="tl-hit" style={btn('var(--tl-text-muted)')}>
          <Square size={9} />
        </button>
      )}
      {/*
        The speed button is named by both its purpose and its value, because its
        content *is* the answer: an `aria-label` of "Playback speed" alone would
        replace the visible "1×" with text that does not contain it, which is a
        WCAG 2.5.3 failure and leaves voice control unable to ask for what is on
        screen. The `title` alone was no better — a button with content does not
        fall back to it, so this control's only name was "1×", and nothing could
        find it by purpose. A spec looking for "Playback speed" matched nothing
        in either mode and passed as an absence.
      */}
      {showPlay && player && (
      <button className="tl-hit" onClick={onSpeedChange} title="Playback speed" aria-label={`Playback speed: ${SPEED_LABEL[speed]}`} style={{
        background: 'none', border: 'none', cursor: 'pointer', borderRadius: '3px', flexShrink: 0,
        color: isPlaying ? color : 'var(--tl-text-muted)',
        fontSize: '0.55rem', fontWeight: 700, fontFamily: 'var(--font-body)',
        minWidth: '1.75rem', minHeight: '24px', padding: '0.2rem 0', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {SPEED_LABEL[speed]}
      </button>
      )}
      {showDiff && !gate.active && !(player && showPlay && narrow) && (
        <button onClick={onDiffOpen} title="Compare chapters" className="tl-hit" style={btn('var(--tl-text-muted)')}>
          <GitCompareArrows size={11} />
        </button>
      )}
      {/*
        Named for what it costs, not for what it does to a variable. "Clear
        selection" says nothing to somebody whose selection *is* how far they
        have read — and clearing it means all chapters, which is the full
        reveal the confirm behind this warns about.
      */}
      {showClear && (
        <button
          onClick={onClear}
          title={gate.active ? 'Clear where you have read to' : 'Clear the selected moment'}
          className="tl-hit" style={btn('var(--tl-text-muted)')}
        >
          <X size={10} />
        </button>
      )}
      {showCollapse && (
      <button
        onClick={() => setBarCollapsed(true)}
        aria-label="Hide the chapter bar"
        title="Hide the chapter bar"
        className="tl-hit" style={btn('var(--tl-text-muted)')}
      >
        <ChevronDown size={11} />
      </button>
      )}
    </div>
  )
}

// ── Event panel ───────────────────────────────────────────────────────────────

export interface EventPanelProps {
  chapterNum: number
  chapterTitle: string
  eventTitle: string
  hasPrev: boolean
  hasNext: boolean
  color: string
  onPrev: () => void
  onNext: () => void
  /** Optional timeline name shown before the chapter, for the combined view. */
  timelineLabel?: string
}

export function EventPanel({ chapterNum, chapterTitle, eventTitle, hasPrev, hasNext, color, onPrev, onNext, timelineLabel }: EventPanelProps) {
  /*
    24px here too, and these were the smaller pair.

    The reader run reported the 16px buttons at the other end of the bar; these
    steppers measured **14×14**, and they are the control a reader uses most —
    the one thing in this bar that moves you through the book a scene at a time.
    Found by measuring every button on the screen rather than only the two that
    were reported.

    The moment pips beside them stay at 22px wide. They are a scrubber, adjacent
    segments in a strip, and widening them would change how much of a chapter
    fits on screen; WCAG 2.5.8 allows an undersized target where an equivalent
    control meets the minimum, and these steppers are that control.
  */
  const navBtn = (enabled: boolean): CSSProperties => ({
    background: 'none', border: 'none', cursor: enabled ? 'pointer' : 'default',
    color: enabled ? 'var(--tl-accent)' : 'var(--tl-border)', padding: '0.1rem',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    minWidth: '24px', minHeight: '24px',
    opacity: enabled ? 1 : 0.25,
    transition: 'opacity 0.15s', flexShrink: 0,
  })
  return (
    /*
      It gives up width before the bar overflows (UX-6-11): down to its two
      steppers and a word of the scene's name, which truncates already. It was
      a fixed 13rem, and the row past the screen took the steppers with it.
    */
    <div className="tl-panel" style={{
      display: 'flex', alignItems: 'center',
      flex: '0 1 13rem', minWidth: '4.5rem', height: '100%',
      borderRight: '1px solid var(--tl-border)', overflow: 'hidden',
    }}>
      <div style={{ flex: 1, minWidth: 0, padding: '0 0.4rem 0 0.6rem' }}>
        <div style={{
          fontSize: '0.54rem', color: 'var(--tl-text-muted)', fontFamily: 'var(--font-body)',
          letterSpacing: '0.03em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}>
          {/*
            W19-10: a timeline's stored colour is an **identity mark, not ink**.
            It was painted straight onto this label at 0.54rem and onto the
            scene title below at 0.76rem — two runs of small bold text in a
            colour the writer picked, on a ground the theme picked, with nothing
            checking the pair. On the Paper theme the shipped default `#6366f1`
            measures **3.89:1** against the card, where 4.5 is the bar for text
            this size; it was the only sub-AA text on four screens. And it is
            not a Paper problem — any colour can fail on any ground, so no
            per-theme value would have fixed it.

            The colour stays, as a dot: 3:1 is the bar for a non-text mark and
            it clears that comfortably. Same shape the Writer's Brief already
            uses for a POV character — a dot in their colour, their name in the
            readable ink.
          */}
          {timelineLabel && (
            <>
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-block', width: '0.4rem', height: '0.4rem',
                  borderRadius: '9999px', background: color, marginRight: '0.25rem',
                  verticalAlign: 'baseline', flexShrink: 0,
                }}
              />
              <span style={{ fontWeight: 700 }}>{timelineLabel} · </span>
            </>
          )}
          Ch.{chapterNum} · {chapterTitle}
        </div>
        <div style={{
          fontSize: '0.76rem', fontWeight: 700, color: 'var(--tl-text)', fontFamily: 'var(--font-body)',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          lineHeight: 1.25, marginTop: '2px', transition: 'color 0.2s',
        }}>
          {eventTitle}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingRight: '0.3rem', gap: '1px' }}>
        <button onClick={onPrev} disabled={!hasPrev} aria-label="Previous scene in this chapter" className="tl-step" style={navBtn(hasPrev)}><ChevronLeft size={11} aria-hidden="true" /></button>
        <button onClick={onNext} disabled={!hasNext} aria-label="Next scene in this chapter" className="tl-step" style={navBtn(hasNext)}><ChevronRight size={11} aria-hidden="true" /></button>
      </div>
    </div>
  )
}

// ── Shared nav helpers ────────────────────────────────────────────────────────

/** Select the first event in a chapter from a flat sorted list. */
export function selectFirstEvent(chapterId: string, events: WorldEvent[], setActiveEventId: (id: string) => void) {
  const first = events
    .filter((e) => e.chapterId === chapterId)
    .sort((a, b) => a.sortOrder - b.sortOrder)[0]
  if (first) setActiveEventId(first.id)
}

/** Dispatch a map focus event and set the active event. */
export function activateEvent(
  eventId: string,
  locationMarkerId: string | null | undefined,
  setActiveEventId: (id: string) => void
) {
  setActiveEventId(eventId)
  if (locationMarkerId) {
    window.dispatchEvent(new CustomEvent('wb:map:focusMarker', { detail: { markerId: locationMarkerId } }))
  }
}

export type { Chapter, WorldEvent }
