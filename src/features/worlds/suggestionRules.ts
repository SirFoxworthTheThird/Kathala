import type { Story } from '@/lib/stateEngine'

export interface DeadInLaterCastSummary {
  count: number
  first?: {
    characterName: string
    sceneTitle: string
  }
}

export interface WorldSummaryData {
  characterCount: number
  eventCount: number
  hasCharacterAtAnyEvent: boolean
  relationshipCount: number
  mapLayerCount: number
  lorePageCount: number
  factionCount: number
  /** This browser can hold a folder handle at all — Safari and Firefox cannot. */
  canBackUp: boolean
  /** A folder has been chosen for this world. */
  hasBackupFolder: boolean
  /**
   * A copy has been exported by hand on this device (`lastExported`). The
   * export nudge asked for exactly that and stayed up after it was done
   * (UX-6-19); from then the backup chip says how old the copy is.
   */
  hasExportedCopy?: boolean
  /**
   * High-confidence continuity check: a character recorded dead at a strictly
   * earlier scene in the same era appears in a later non-flashback scene's
   * cast (header/cast list, remote, or POV — never prose mentions).
   */
  deadInLaterCast?: DeadInLaterCastSummary
  chapterCount?: number
  snapshotCount?: number
  hasCalendar?: boolean
  /** Scenes carrying an explicit `travelDays` or `inWorldTime` count. */
  datedSceneCount?: number
  hasStructureBeat?: boolean
  knowledgeFactCount?: number
  hasVisitedArc?: boolean
}

export interface SuggestionRule {
  id: string
  title: string
  /** Optional dynamic title formatter when the nudge names a concrete finding. */
  formatTitle?: (d: WorldSummaryData) => string
  dismissible: boolean
  condition: (d: WorldSummaryData) => boolean
  /** Special dashboard action (e.g. opening the Continuity Checker drawer) instead of route navigation. */
  action?: 'continuity'
  navigateTo: string
  /**
   * A section within `navigateTo` to arrive pointed at, where the screen is
   * long enough that the top of it is not an answer. World settings has eleven
   * sections and the backup panel is the last of them.
   */
  navigateSection?: string
  navLabel: string
}

/** localStorage key recording that the writer has visited the Arc screen for `worldId`. */
export const arcVisitedKey = (worldId: string) => `kathala-visited-arc-${worldId}`

/** Resolved display title for a suggestion rule against the current world summary. */
export function suggestionTitle(rule: SuggestionRule, data: WorldSummaryData): string {
  return rule.formatTitle ? rule.formatTitle(data) : rule.title
}

/**
 * Which nudges a writer is allowed to say no to.
 *
 * The first three are not choices: a world with no character, no scene, or no
 * character *in* a scene is a world the app cannot do anything with, and each
 * banner disappears the moment the thing exists.
 *
 * Relationships and maps are choices, and used not to be. A memoir with two
 * named people does not need a relationship graph, and a writer who does not
 * think spatially may never want a map — the banner then sits on the dashboard
 * permanently, telling them to do something they have decided against, with no
 * way to answer it. That is the shape a blind run kept finding elsewhere in the
 * app: a warning with no reply except compliance.
 *
 * Secondary Story tools (collapsed in the rail by default) surface here only
 * once the draft reaches a milestone where the tool pays off — and continuity
 * surfaces only high-confidence assertions (dead character in a later scene's
 * cast), never sparse-bible gaps or prose mentions.
 */
export const SUGGESTION_RULES: SuggestionRule[] = [
  { id: 'add-character',     title: 'Add your first character',               dismissible: false, condition: (d) => d.characterCount === 0,                                        navigateTo: 'characters',    navLabel: 'Go to Characters' },
  { id: 'add-first-event',   title: 'Add your first scene',                   dismissible: false, condition: (d) => d.characterCount > 0 && d.eventCount === 0,                   navigateTo: 'manuscript',    navLabel: 'Go to Manuscript' },
  { id: 'place-character',   title: 'Put a character in a scene',             dismissible: false, condition: (d) => d.eventCount > 0 && !d.hasCharacterAtAnyEvent,                 navigateTo: 'manuscript',    navLabel: 'Go to Manuscript' },
  /*
    The one nudge that is not about making the world richer.

    A world lives in one browser's IndexedDB; clearing site data takes it. The
    folder-copy machinery has existed for a long while and nothing ever
    mentioned it, so the only writers using it were the ones who went looking
    through World Settings. It waits for a scene to exist — there is no point
    asking somebody to protect an empty world — and it is dismissible, because
    a writer who keeps their own backups has already answered it.
  */
  { id: 'back-up',           title: 'Keep a copy of this world in a folder',  dismissible: true,  condition: (d) => d.canBackUp && !d.hasBackupFolder && d.eventCount > 0,          navigateTo: 'settings',      navLabel: 'Choose a folder', navigateSection: 'settings-cloud-sync' },
  /*
    And its twin, for the browsers that have no folder to offer. Brave blocks
    the File System Access API with no flag to re-enable it, and no Chromium on
    Android exposes it — so gating the nudge above on `canBackUp` alone left the
    writers with the *fewest* routes to a second copy the only ones never asked
    about it. They are not out of options; a `.pwk` export works everywhere.

    The two conditions are each other's negation, so exactly one can ever fire.
  */
  { id: 'export-copy',       title: 'Keep a copy of this world somewhere safe', dismissible: true, condition: (d) => !d.canBackUp && !d.hasExportedCopy && d.eventCount > 0,       navigateTo: 'settings',      navLabel: 'Export a copy',   navigateSection: 'settings-cloud-sync' },
  {
    id: 'dead-in-cast',
    title: 'A deceased character is in a later scene’s cast',
    formatTitle: (d) => {
      const hit = d.deadInLaterCast
      if (!hit?.first) return 'A deceased character is in a later scene’s cast'
      const extra = hit.count > 1 ? ` (+${hit.count - 1} more)` : ''
      return `${hit.first.characterName} is in the cast of “${hit.first.sceneTitle}” after dying${extra}`
    },
    dismissible: true,
    condition: (d) => (d.deadInLaterCast?.count ?? 0) > 0,
    action: 'continuity',
    navigateTo: '',
    navLabel: 'Review in Continuity',
  },
  { id: 'add-relationships', title: 'Define how your characters relate',      dismissible: true,  condition: (d) => d.characterCount >= 2 && d.relationshipCount === 0,            navigateTo: 'relationships', navLabel: 'Go to Relations'  },
  { id: 'add-map',           title: 'Add a map to track where things happen', dismissible: true,  condition: (d) => d.eventCount > 0 && d.mapLayerCount === 0,                    navigateTo: 'maps',          navLabel: 'Go to Maps'       },
  { id: 'document-lore',     title: "Document your world's lore",             dismissible: true,  condition: (d) => d.eventCount >= 5 && d.lorePageCount === 0,                   navigateTo: 'lore',          navLabel: 'Go to Lore'       },
  { id: 'add-factions',      title: 'Are there organizations in your world?', dismissible: true,  condition: (d) => d.characterCount >= 3 && d.factionCount === 0,                navigateTo: 'factions',      navLabel: 'Go to Factions'   },
  { id: 'set-up-calendar',   title: 'Turn your scene day counts into in-world dates', dismissible: true, condition: (d) => (d.datedSceneCount ?? 0) >= 2 && d.hasCalendar === false, navigateTo: 'calendar', navLabel: 'Open Calendar' },
  { id: 'track-structure',   title: 'Map your chapters onto a story structure', dismissible: true, condition: (d) => (d.chapterCount ?? 0) >= 3 && d.hasStructureBeat === false,   navigateTo: 'structure',     navLabel: 'Open Structure'   },
  { id: 'explore-arc',       title: 'See how your cast changes chapter by chapter', dismissible: true, condition: (d) => (d.chapterCount ?? 0) >= 2 && d.characterCount >= 2 && (d.snapshotCount ?? 0) >= 4 && d.hasVisitedArc === false, navigateTo: 'arc', navLabel: 'Open Arc' },
  { id: 'track-knowledge',   title: 'Track who knows which secrets',          dismissible: true,  condition: (d) => d.characterCount >= 3 && d.eventCount >= 4 && d.knowledgeFactCount === 0, navigateTo: 'knowledge', navLabel: 'Open Knowledge' },
]

export const MAX_SUGGESTIONS = 3

export function evaluateSuggestions(
  data: WorldSummaryData,
  dismissedIds: string[]
): SuggestionRule[] {
  return SUGGESTION_RULES
    .filter((r) => r.condition(data) && !dismissedIds.includes(r.id))
    .slice(0, MAX_SUGGESTIONS)
}

/**
 * Whether any character is in any scene — the question `place-character` asks.
 *
 * It was answered by "has any state been recorded", which is a later and
 * larger step: a writer run had all 80 scenes cast and was told, with no way
 * to dismiss it, to "place a character on the timeline" until it had recorded
 * states as well. Being in a scene's cast is being in the story; a recorded
 * state says so too.
 */
export function anyCharacterInAScene(
  events: ReadonlyArray<{ involvedCharacterIds: readonly string[] }>,
  snapshotCount: number,
): boolean {
  return snapshotCount > 0 || events.some((e) => e.involvedCharacterIds.length > 0)
}

/**
 * High-confidence continuity check for the Dashboard: flags only a character
 * recorded dead (`isAlive === false`) at a strictly earlier scene in the same
 * era who later appears in a non-flashback scene's **cast** (present, remote,
 * or POV). Mentions (`mentionedCharacterIds`) and prose references are never
 * flagged — naming a dead character in dialogue or memory is ordinary prose.
 */
export function findDeadInLaterCast(
  events: ReadonlyArray<{
    id: string
    title: string
    isFlashback?: boolean
    involvedCharacterIds: readonly string[]
    remoteCharacterIds?: readonly string[]
    povCharacterId?: string | null
  }>,
  snapshots: ReadonlyArray<{ characterId: string; eventId: string; isAlive: boolean }>,
  characters: ReadonlyArray<{ id: string; name: string }>,
  story: Story,
  suppressedIds?: ReadonlySet<string>,
): DeadInLaterCastSummary {
  const snapsByChar = new Map<string, Array<{ order: number; isAlive: boolean; eventId: string }>>()
  for (const snap of snapshots) {
    const order = story.position(snap.eventId)
    if (order < 0) continue
    const list = snapsByChar.get(snap.characterId)
    const entry = { order, isAlive: snap.isAlive, eventId: snap.eventId }
    if (list) list.push(entry)
    else snapsByChar.set(snap.characterId, [entry])
  }
  if (snapsByChar.size === 0) return { count: 0 }
  for (const list of snapsByChar.values()) list.sort((a, b) => a.order - b.order)

  const charById = new Map(characters.map((c) => [c.id, c.name]))

  function isDeadBefore(charId: string, evOrder: number, evId: string): boolean {
    const hist = snapsByChar.get(charId)
    if (!hist) return false
    const evTimeline = story.timelineOf(evId)
    let lastAlive: boolean | null = null
    for (const entry of hist) {
      if (entry.order >= evOrder) break
      if (story.sameEra(story.timelineOf(entry.eventId), evTimeline)) {
        lastAlive = entry.isAlive
      }
    }
    return lastAlive === false
  }

  const orderedEvents = events
    .map((ev) => ({ ev, order: story.position(ev.id) }))
    .filter(({ ev, order }) => order >= 0 && !ev.isFlashback)
    .sort((a, b) => a.order - b.order)

  let count = 0
  let first: DeadInLaterCastSummary['first']
  for (const { ev, order } of orderedEvents) {
    const castIds = new Set<string>([
      ...ev.involvedCharacterIds,
      ...(ev.remoteCharacterIds ?? []),
      ...(ev.povCharacterId ? [ev.povCharacterId] : []),
    ])
    for (const charId of castIds) {
      if (suppressedIds?.has(`dead-in-event-${charId}-${ev.id}`)) continue
      if (!isDeadBefore(charId, order, ev.id)) continue
      count++
      if (!first) {
        first = {
          characterName: charById.get(charId) ?? 'A character',
          sceneTitle: ev.title || 'Untitled scene',
        }
      }
    }
  }
  return count > 0 ? { count, first } : { count: 0 }
}
