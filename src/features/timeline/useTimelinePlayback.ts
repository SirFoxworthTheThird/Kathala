import { useEffect, useMemo, useRef } from 'react'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { useActiveEventId, useAppStore, type PlaybackSpeed } from '@/store'
import { readingHoldMs } from '@/lib/playbackTiming'
import { startOfPlay, stepOfPlay } from '@/lib/playbackPlace'
import { outerEventAt } from '@/lib/syncPoints'
import type { WorldEvent, TimelineRelationship } from '@/types'

export const SPEED_NEXT: Record<PlaybackSpeed, PlaybackSpeed> = { slow: 'normal', normal: 'fast', fast: 'slow' }
export const SPEED_LABEL: Record<PlaybackSpeed, string> = { slow: '0.5×', normal: '1×', fast: '2×' }

/** Keep map playback on the scene's own location, matching a scrubber click. */
function activatePlaybackEvent(event: WorldEvent, setActiveEventId: (id: string) => void) {
  setActiveEventId(event.id)
  if (event.locationMarkerId) {
    window.dispatchEvent(new CustomEvent('wb:map:focusMarker', { detail: { markerId: event.locationMarkerId } }))
  }
}

/** Manages the playback timer and exposes play/pause/stop/speed handlers.
 *  Call this once at the top of ChapterTimelineBar so the effect lifecycle is
 *  tied to the bar's mount rather than each render branch. */
export function useTimelinePlayback(
  orderedEvents: WorldEvent[],
  frameRel: TimelineRelationship | null,
  activeDepthTimelineId: string | null,
  innerTimelineId: string | null,
) {
  const activeEventId = useActiveEventId()
  const {
    isPlayingStory, setIsPlayingStory,
    playbackSpeed, setPlaybackSpeed,
    isAnimating,
    setActiveEventId,
    setActiveOuterEventId,
    heldPlace, setHeldPlace,
  } = useAppStore()
  const gate = useGate()
  const order = useMemo(() => orderedEvents.map((e) => e.id), [orderedEvents])
  /** The scene playback itself last moved to, to tell its moves from the reader's own. */
  const playedTo = useRef<string | null>(null)
  const play = (event: WorldEvent) => {
    playedTo.current = event.id
    activatePlaybackEvent(event, setActiveEventId)
  }

  // Advance to the next event on a timer while playing
  useEffect(() => {
    if (!isPlayingStory || !orderedEvents.length || isAnimating) return
    if (!activeEventId) { play(orderedEvents[0]); return }
    const idx = orderedEvents.findIndex((e) => e.id === activeEventId)
    if (idx === -1) return
    const ev = orderedEvents[idx]
    const holdMs = readingHoldMs([ev.title, ev.description ?? ''].join(' '), playbackSpeed)
    const t = setTimeout(() => {
      // The end of the book, or for a reader their place (D-4): never past it.
      const next = stepOfPlay({ order, cursor: activeEventId, held: heldPlace, reading: gate.active })
      if (!next) {
        setIsPlayingStory(false)
        if (heldPlace) { setActiveEventId(heldPlace.eventId); setHeldPlace(null) }
        return
      }
      // The sync used to be applied here, so it only ever fired when the timer
      // moved the cursor (MT-6). It follows the cursor now — see the effect
      // below — which covers this move and every scrub as one rule.
      const event = orderedEvents.find((e) => e.id === next)
      if (event) play(event)
    }, holdMs)
    return () => clearTimeout(t)
  }, [ // eslint-disable-line react-hooks/exhaustive-deps -- `play` is a closure over setActiveEventId, listed
    isPlayingStory, isAnimating, activeEventId, orderedEvents, playbackSpeed,
    setActiveEventId, setIsPlayingStory, order, heldPlace, gate.active, setHeldPlace,
  ])

  /*
    A reader who moves their place themselves while playback is paused has
    chosen it: the held place gives way, and Stop or leaving the map does not
    take them back over their own choice.
  */
  useEffect(() => {
    if (!heldPlace || isPlayingStory) return
    if (activeEventId !== playedTo.current && activeEventId !== heldPlace.eventId) setHeldPlace(null)
  }, [activeEventId, heldPlace, isPlayingStory, setHeldPlace])

  /*
    MT-6: which moment of the frame story is in force, kept in step with the
    cursor however the cursor got there — the timer above, a click on the
    scrubber, the previous/next arrows, or the search palette. It used to be
    applied only by the timer, so a writer who paired nine moments and scrubbed
    between them saw nothing happen at all.

    Only while the inner track is active: the outer cursor exists to draw the
    frame's cast as ghost pins beside the inner story, which is a thing you want
    while you are in the tale.
  */
  useEffect(() => {
    if (!frameRel || activeDepthTimelineId !== innerTimelineId) return
    setActiveOuterEventId(outerEventAt(
      orderedEvents.map((e) => e.id),
      frameRel.syncPoints,
      activeEventId,
    ))
  }, [
    frameRel, activeDepthTimelineId, innerTimelineId,
    orderedEvents, activeEventId, setActiveOuterEventId,
  ])

  function handlePlayPause() {
    if (isPlayingStory) {
      setIsPlayingStory(false)
    } else {
      // A writer resumes from the cursor; a reader plays from the first scene up to their place (D-4).
      const { from, held } = startOfPlay({ order, cursor: activeEventId, held: heldPlace, reading: gate.active })
      if (held !== heldPlace) setHeldPlace(held)
      const first = from ? orderedEvents.find((e) => e.id === from) : undefined
      if (first && first.id !== activeEventId) play(first)
      else if (first) playedTo.current = first.id
      setIsPlayingStory(true)
      // The jump to the map that used to be here is gone with the reason for
      // it: the play button only exists on the map now, so by the time it can
      // be pressed you are already there.
    }
  }

  function handleStop() {
    setIsPlayingStory(false)
    /*
      Clearing the cursor is the writer's reset — back to "all chapters", which
      is where a viewfinder belongs when you put it down. To a reader that same
      null is the full-reveal state, and it arrived from a nine-pixel square
      with no confirmation: the fault the chapter rows had, in a smaller target.

      So stopping puts a reader's place back where it was when they pressed
      Play (D-4). It used to leave it where playback had carried it, which was
      past where they had read.
    */
    if (gate.active) {
      if (heldPlace) { setActiveEventId(heldPlace.eventId); setHeldPlace(null) }
    } else {
      setActiveEventId(null)
    }
  }

  function cycleSpeed() {
    setPlaybackSpeed(SPEED_NEXT[playbackSpeed])
  }

  return { handlePlayPause, handleStop, cycleSpeed, isPlayingStory, playbackSpeed }
}
