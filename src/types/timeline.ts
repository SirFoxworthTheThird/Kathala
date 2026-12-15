export interface Timeline {
  id: string
  worldId: string
  name: string
  description: string
  color: string
  /** In-world day this timeline's clock starts at (default 0). Lets a
   *  historically-shifted timeline (frame narrative past, earlier era) line up
   *  with the others in chronological merges and on the calendar. */
  dayOffset?: number
  /**
   * Where the writer put it among the world's timelines: the order of the
   * tabs, the binder and every list of timelines (`timelineOrder.ts`). Absent
   * on a record from before v58 or an older file, which falls in by creation.
   */
  position?: number
  createdAt: number
  /** Operation-journal bookkeeping (#115); absent on pre-v52 records. */
  version?: number
}

export interface Chapter {
  id: string
  worldId: string
  timelineId: string
  number: number
  title: string
  synopsis: string
  notes: string
  /** Optional per-chapter word-count target for the manuscript. null = unset. */
  wordGoal: number | null
  createdAt: number
  updatedAt: number
  /** Operation-journal bookkeeping (#115); absent on pre-v52 records. */
  version?: number
}

export type EventStatus = 'idea' | 'outline' | 'draft' | 'revised' | 'final'

/**
 * A writer's explicit speaker assignment on one spoken stretch of a scene.
 * Anchored to its words (`noteAnchor.ts`) so edits elsewhere in the scene
 * do not shift it. `speakerId: null` marks a quoted span as non-dialogue
 * (e.g. a sign, a title, or an epigraph).
 */
export interface SpeechPin {
  id: string
  quote: string
  prefix: string
  suffix: string
  speakerId: string | null
}

export interface WorldEvent {
  id: string
  worldId: string
  chapterId: string
  timelineId: string
  title: string
  description: string
  locationMarkerId: string | null
  involvedCharacterIds: string[]
  /** Characters referenced in this event but not physically present ("@"-mentions).
   *  Distinct from involvedCharacterIds, which is the on-stage cast. */
  mentionedCharacterIds: string[]
  /**
   * Characters in the scene without being at its place: on the phone, on a
   * radio, a letter read aloud. They hear and speak — what is said reaches
   * them, and a dead or unborn one is a contradiction — but they are not
   * recorded at the scene's place, and are not on stage. Absent on records
   * written before v57; read it as `?? []`.
   */
  remoteCharacterIds?: string[]
  involvedItemIds: string[]
  tags: string[]
  sortOrder: number
  /** Days of travel before this event. Drives continuity distance checks. */
  travelDays: number | null
  /** Explicit absolute in-world day, overriding the travelDays-derived clock.
   *  Lets flashbacks/flash-forwards sit at their true chronological time,
   *  independent of narrative order. null = use the derived clock. */
  inWorldTime: number | null
  /** Dramatic intensity 1–5 for the pacing curve. null = unrated. */
  tension: number | null
  /** Story-structure beat this event fulfils (beat id, e.g. 'midpoint'). null = none. */
  structureBeat: string | null
  /** Plot threads / subplots this event advances (PlotThread ids). */
  threadIds: string[]
  /** Motifs / themes this event carries (Motif ids). Optional; absent = none. */
  motifIds?: string[]
  status: EventStatus
  povCharacterId: string | null
  /** Marks the event as a flashback/retrospective — suppresses present-state continuity checks. */
  isFlashback: boolean
  /** Optional text-anchored manual speaker overrides for Speech & Speech pass. */
  speechPins?: SpeechPin[]
  createdAt: number
  updatedAt: number
  /** Operation-journal bookkeeping (#115); absent on pre-v52 records. */
  version?: number
}
