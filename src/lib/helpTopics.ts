export type HelpGroupId =
  | 'basics'
  | 'writing'
  | 'worldbuilding'
  | 'maps-time'
  | 'ai-checks'
  | 'settings-shortcuts'

export interface HelpGroupMeta {
  id: HelpGroupId
  label: string
}

export const HELP_GROUPS: readonly HelpGroupMeta[] = [
  { id: 'basics',             label: 'Basics' },
  { id: 'writing',            label: 'Writing & revision' },
  { id: 'worldbuilding',      label: 'Worldbuilding' },
  { id: 'maps-time',          label: 'Maps & time' },
  { id: 'ai-checks',          label: 'Checking & AI' },
  { id: 'settings-shortcuts', label: 'Search, data & shortcuts' },
]

export type HelpTopicId =
  | 'reading-a-book'
  | 'getting-started'
  | 'navigation'
  | 'dashboard'
  | 'time-cursor'
  | 'snapshots'
  | 'manuscript'
  | 'prose-speech'
  | 'notes-revisions'
  | 'find-export'
  | 'structure'
  | 'characters'
  | 'relationships'
  | 'items'
  | 'custom-fields'
  | 'maps'
  | 'map-scale'
  | 'map-levels'
  | 'map-ai'
  | 'film-strip'
  | 'playback'
  | 'chapter-ai'
  | 'arc-view'
  | 'research'
  | 'world-settings'
  | 'timeline-links'
  | 'continuity'
  | 'writers-brief'
  | 'undo-recent'
  | 'factions'
  | 'lore'
  | 'knowledge'
  | 'calendar'
  | 'search'
  | 'db-health'
  | 'folder-sync'
  | 'shortcuts'

export interface HelpTopicMeta {
  id: HelpTopicId
  title: string
  /** Reader-facing title when a screen is named differently in reading mode (e.g. Book vs Manuscript). */
  readerTitle?: string
  group: HelpGroupId
  /** Reader-facing group when the writer group does not exist in reading mode. */
  readerGroup?: HelpGroupId
  writerOnly?: boolean
  readerOnly?: boolean
  /** Optional navItems destination segment (`''` for Dashboard, `'maps'`, etc.). */
  route?: string
  routeLabel?: string
  readerRouteLabel?: string
  /** Plain-text search keywords always visible whenever this topic is visible. */
  keywords: string
  /** Extra keywords visible only in writing mode (for shared topics with WriterOnly blocks). */
  writerKeywords?: string
  /** Extra keywords visible only in reading mode (for shared topics with ReaderOnly blocks). */
  readerKeywords?: string
}

export const HELP_TOPICS: readonly HelpTopicMeta[] = [
  // Basics
  {
    id: 'reading-a-book',
    title: 'Reading a book',
    group: 'basics',
    readerOnly: true,
    route: 'manuscript',
    routeLabel: 'Open Book',
    keywords: 'companion spoiler reading mode your place read to here book cards contents typography font size read aloud notes for the author beta reading in this scene speech underline speaker colour portrait ring clear whole world hidden chapters revealed identities knowledge world settings',
  },
  {
    id: 'getting-started',
    title: 'Getting started',
    group: 'basics',
    keywords: 'world selector shelf library blank world import manuscript markdown plain text word docx generate world ai synopsis pwk pwb backup local browser offline install pwa desktop mobile app',
    writerKeywords: 'setup guide timeline opening scene sequel series world bible covers reading order',
  },
  {
    id: 'navigation',
    title: 'Navigation & Story tools',
    group: 'basics',
    keywords: 'desktop left rail navigation hover pin labels phone narrow menu story tools collapse',
    writerKeywords: 'manuscript',
    readerKeywords: 'book',
  },
  {
    id: 'time-cursor',
    title: 'Core concept: the time cursor',
    group: 'basics',
    keywords: 'entity state over time scenes chapters selector timeline bar bottom locations item custody placements relationships active scene moment',
  },
  {
    id: 'snapshots',
    title: 'Snapshots',
    group: 'basics',
    writerOnly: true,
    keywords: 'snapshot records state changes character item location relationship scene last known state delta model save state history inherited chapter',
  },
  {
    id: 'dashboard',
    title: 'Dashboard & story planning',
    group: 'basics',
    writerOnly: true,
    route: '',
    routeLabel: 'Open Dashboard',
    keywords: 'dashboard summary cast balance plot threads motifs themes writing progress daily word counts sprints focus mode word target deadline revisions coverage continuity',
  },

  // Writing & revision
  {
    id: 'manuscript',
    title: 'Manuscript: chapters & scenes',
    readerTitle: 'Book: chapters & scenes',
    group: 'writing',
    readerGroup: 'basics',
    route: 'manuscript',
    routeLabel: 'Open Manuscript',
    readerRouteLabel: 'Open Book',
    keywords: 'chapter scene time unit timeline bar narrative chronological order flashbacks flash-forwards compare chapters',
    writerKeywords: 'multi-select bulk move delete tag drag binder reorder cards page heading split join ctrl+z focus mode sprint read export find replace notes drafts prose pass speech pass read aloud word goals multiple timelines frame narratives alternate histories stacked tracks',
  },
  {
    id: 'prose-speech',
    title: 'Prose pass & Speech pass',
    group: 'writing',
    writerOnly: true,
    route: 'manuscript',
    routeLabel: 'Open Manuscript',
    keywords: 'prose pass speech pass craft spoiler echoes passive voice weak verbs filter words adverbs cliches mentions dismiss prose note sensitivity dialogue quotation marks quotation dashes em dash guillemets corner brackets attribution speaker cast pin not dialogue epigraph sign multilingual punctuation',
  },
  {
    id: 'notes-revisions',
    title: 'Notes, edits, revisions & drafts',
    group: 'writing',
    writerOnly: true,
    route: 'manuscript',
    routeLabel: 'Open Manuscript',
    keywords: 'notes on the prose anchored reply beta-reader reader notes bring in edits word docx tracked changes untracked edits comments accept reject revisions checklist tasks drafts snapshots first draft compare scene by scene',
  },
  {
    id: 'find-export',
    title: 'Find, replace & export',
    group: 'writing',
    writerOnly: true,
    route: 'manuscript',
    routeLabel: 'Open Manuscript',
    keywords: 'find and replace search manuscript export markdown html plain text word docx epub pdf reading copy print interior submission layouts scene revision history card',
  },
  {
    id: 'structure',
    title: 'Structure board',
    group: 'writing',
    writerOnly: true,
    route: 'structure',
    routeLabel: 'Open Structure',
    keywords: 'structure board story beats templates acts three-act how the book divides 25 50 25 pacing turns',
  },
  {
    id: 'writers-brief',
    title: "Writer's Brief",
    group: 'writing',
    writerOnly: true,
    keywords: 'writers brief scroll icon live summary active scene chapter in-world date nearby scenes present characters carried-forward age birth date relationships item custody placements lore revealed at new',
  },
  {
    id: 'undo-recent',
    title: 'Undo, redo & Recent changes',
    group: 'writing',
    writerOnly: true,
    keywords: 'undo redo ctrl+z ctrl+shift+z ctrl+y recent changes clock icon history edits revert jump back',
  },

  // Worldbuilding
  {
    id: 'characters',
    title: 'Characters',
    group: 'worldbuilding',
    route: 'characters',
    routeLabel: 'Open Characters',
    keywords: 'character nine tabs overview current state history appearances speech goals relationships lore factions location alive carried items travel mode pov spoken lines motivations arc view',
    writerKeywords: 'save state verbal patterns distinctive words portrait upload link url colour color birth date age revealed identities alias generate with ai batch',
    readerKeywords: 'hidden empty tabs scenes reached',
  },
  {
    id: 'relationships',
    title: 'Relationships',
    group: 'worldbuilding',
    route: 'relationships',
    routeLabel: 'Open Relations',
    keywords: 'relations network family tree allies rivals sentiment strength snapshot interactive graph drag nodes focus on one character depth factions overlay parent partner lineages generations',
    writerKeywords: 'bidirectional directed generate with ai bulk',
  },
  {
    id: 'items',
    title: 'Items',
    group: 'worldbuilding',
    route: 'items',
    routeLabel: 'Open Items',
    keywords: 'items description tags image custody holder carried hand-offs collective items map placements history condition delta model related lore',
    writerKeywords: 'cross-timeline artifacts timeline relationships generate with ai',
  },
  {
    id: 'factions',
    title: 'Factions',
    group: 'worldbuilding',
    route: 'factions',
    routeLabel: 'Open Factions',
    keywords: 'factions allegiance organisation affiliation members roles start end scenes stances allied hostile territories map regions locations overlay relationship graph arc view',
    writerKeywords: 'owning faction generate with ai shifting allegiances',
  },
  {
    id: 'lore',
    title: 'Lore',
    group: 'worldbuilding',
    route: 'lore',
    routeLabel: 'Open Lore',
    keywords: 'lore wiki reference magic systems history languages background categories linked characters items locations',
    writerKeywords: 'writers brief markdown editor preview tags revealed at clock icon filter link entities generate with ai',
  },
  {
    id: 'knowledge',
    title: 'Knowledge',
    group: 'worldbuilding',
    route: 'knowledge',
    routeLabel: 'Open Knowledge',
    keywords: 'knowledge tracker facts reader learns characters discover mysteries secrets dramatic irony',
    writerKeywords: 'might also know suggests shared scene generate with ai bulk',
  },
  {
    id: 'custom-fields',
    title: 'Custom fields',
    group: 'worldbuilding',
    writerOnly: true,
    route: 'settings',
    routeLabel: 'Open Settings',
    keywords: 'custom fields typed characters places items text long text numbers units single multiple choice yes no links dates fixed over time snapshots',
  },
  {
    id: 'research',
    title: 'Research',
    group: 'worldbuilding',
    writerOnly: true,
    route: 'research',
    routeLabel: 'Open Research',
    keywords: 'research reference material files images pdfs local web links clippings source notes attach scenes places characters items',
  },

  // Maps & time
  {
    id: 'maps',
    title: 'Maps',
    group: 'maps-time',
    route: 'maps',
    routeLabel: 'Open Maps',
    keywords: 'maps location markers character pins routes roads rivers trails sea borders regions polygons annotations sub-map layer drill in filter bar journey trails labels density character filter',
    writerKeywords: 'upload image place markers drag characters text replace image scale coordinates right-click',
  },
  {
    id: 'map-scale',
    title: 'Map scale & measurement',
    group: 'maps-time',
    route: 'maps',
    routeLabel: 'Open Maps',
    keywords: 'map scale measure tool ruler distance km miles leagues calibrated',
    writerKeywords: 'calibrate two points travel-time continuity checker travel modes world settings',
  },
  {
    id: 'map-levels',
    title: 'Map levels',
    group: 'maps-time',
    route: 'maps',
    routeLabel: 'Open Maps',
    keywords: 'map levels floors dungeon ground upper tower floor switcher pan zoom aligned rooms sub-maps building marker',
  },
  {
    id: 'film-strip',
    title: 'Character film strip',
    group: 'maps-time',
    route: 'maps',
    routeLabel: 'Open Maps',
    keywords: 'character pin film strip horizontal bar visited locations stops jump scene journey map',
  },
  {
    id: 'playback',
    title: 'Playback',
    group: 'maps-time',
    route: 'maps',
    routeLabel: 'Open Maps',
    keywords: 'play playback animate character movement route geometry straight line sub-map zoom camera story notes overlay speed slow normal fast maps',
  },
  {
    id: 'arc-view',
    title: 'Arc view',
    group: 'maps-time',
    route: 'arc',
    routeLabel: 'Open Arc',
    keywords: 'arc view grid story time characters factions chapters scenes status location inherited inventory sparkline search timeline filters goals pov overlays export png image',
  },
  {
    id: 'calendar',
    title: 'Calendar & character ages',
    group: 'maps-time',
    route: 'calendar',
    routeLabel: 'Open Calendar',
    keywords: 'calendar in-world day numbers named months dates years era suffix month grids',
    writerKeywords: 'world settings drag pin date flashbacks flash-forwards birth date age writers brief',
  },
  {
    id: 'timeline-links',
    title: 'Timeline relationships',
    group: 'maps-time',
    writerOnly: true,
    keywords: 'multiple timelines linked frame narrative historical echo embedded fiction alternate timeline character location document anchors sync points playback ghost pins echo rings cross-timeline artifacts',
  },

  // Checking & AI
  {
    id: 'continuity',
    title: 'Continuity checker',
    group: 'ai-checks',
    writerOnly: true,
    keywords: 'continuity checker shield icon alive after dying dead revived first snapshot impossible travel destroyed locations regions item custody handoff relationship faction timing pov suppress restore audit with ai prose continuity',
  },
  {
    id: 'chapter-ai',
    title: 'Chapter AI',
    group: 'ai-checks',
    writerOnly: true,
    route: 'manuscript',
    routeLabel: 'Open Manuscript',
    keywords: 'chapter ai generate with ai paste prose scenes snapshots relationship updates dramatic tension review step accept adjust discard',
  },
  {
    id: 'map-ai',
    title: 'Map AI tools',
    group: 'ai-checks',
    writerOnly: true,
    route: 'maps',
    routeLabel: 'Open Maps',
    keywords: 'map ai locations nested tree places sub-maps floor levels moves travel narrative character-to-location assignments preview',
  },

  // Search, data & shortcuts
  {
    id: 'search',
    title: 'Search',
    group: 'settings-shortcuts',
    keywords: 'search ctrl+k cmd+k characters factions items locations chapters scenes timelines relationships routes regions lore navigate cursor map marker',
  },
  {
    id: 'world-settings',
    title: 'World settings',
    group: 'settings-shortcuts',
    writerOnly: true,
    route: 'settings',
    routeLabel: 'Open Settings',
    keywords: 'world settings themes fantasy sci-fi horror cyberpunk travel modes speed scale-units name cover reading mode word target deadline prose checks dialogue punctuation custom fields continuity sensitivity calendar export database health folder sync',
  },
  {
    id: 'folder-sync',
    title: 'Folder sync & export',
    group: 'settings-shortcuts',
    writerOnly: true,
    route: 'settings',
    routeLabel: 'Open Settings',
    keywords: 'cloud sync folder pwk auto-save load smart merge replace export html shareable pwb split backup images restore',
  },
  {
    id: 'db-health',
    title: 'Repair: broken records',
    group: 'settings-shortcuts',
    writerOnly: true,
    route: 'settings',
    routeLabel: 'Open Settings',
    keywords: 'repair broken records database health scan for orphans snapshots memberships map references deleted clean up',
  },
  {
    id: 'shortcuts',
    title: 'Keyboard shortcuts',
    group: 'settings-shortcuts',
    keywords: 'keyboard shortcuts hotkeys ctrl+k cmd+k esc close panel dialog arrow keys enter search results',
    writerKeywords: 'ctrl+z cmd+z undo ctrl+shift+z ctrl+y redo shift+click range-select ctrl+alt next previous scene ctrl+enter new scene ctrl+shift+enter split scene ctrl+f find book alt move chapter binder save cancel inline edits',
  },
]

const TOPIC_BY_ID = new Map<HelpTopicId, HelpTopicMeta>(HELP_TOPICS.map((t) => [t.id, t]))

export function isTopicVisible(topic: HelpTopicMeta, readingMode: boolean): boolean {
  if (topic.writerOnly && readingMode) return false
  if (topic.readerOnly && !readingMode) return false
  return true
}

export function visibleHelpTopics(readingMode: boolean): HelpTopicMeta[] {
  return HELP_TOPICS.filter((t) => isTopicVisible(t, readingMode))
}

/**
 * The 1–2 Help topics most relevant to the screen the user is currently on.
 * Always filtered by `readingMode` so a writer-only topic can never surface
 * while reading, nor a reader-only topic while writing.
 */
export function contextTopicIdsForSegment(segment: string | null, readingMode: boolean): HelpTopicId[] {
  let candidates: HelpTopicId[]
  switch (segment) {
    case '':
      candidates = readingMode ? ['reading-a-book', 'time-cursor'] : ['dashboard', 'getting-started']
      break
    case 'manuscript':
    case 'timeline':
      candidates = readingMode ? ['reading-a-book', 'manuscript'] : ['manuscript', 'prose-speech']
      break
    case 'maps':
      candidates = ['maps', 'map-scale']
      break
    case 'characters':
      candidates = ['characters']
      break
    case 'items':
      candidates = ['items']
      break
    case 'relationships':
      candidates = ['relationships']
      break
    case 'arc':
      candidates = ['arc-view']
      break
    case 'factions':
      candidates = ['factions']
      break
    case 'lore':
      candidates = ['lore']
      break
    case 'knowledge':
      candidates = ['knowledge']
      break
    case 'calendar':
      candidates = ['calendar']
      break
    case 'structure':
      candidates = ['structure']
      break
    case 'research':
      candidates = ['research']
      break
    case 'settings':
      candidates = readingMode ? ['reading-a-book'] : ['world-settings', 'folder-sync']
      break
    default:
      candidates = readingMode ? ['reading-a-book'] : ['getting-started']
      break
  }
  return candidates.filter((id) => {
    const topic = TOPIC_BY_ID.get(id)
    return topic !== undefined && isTopicVisible(topic, readingMode)
  })
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'")
}

export function topicTitle(topic: HelpTopicMeta, readingMode: boolean): string {
  return readingMode && topic.readerTitle ? topic.readerTitle : topic.title
}

export function topicGroup(topic: HelpTopicMeta, readingMode: boolean): HelpGroupId {
  return readingMode && topic.readerGroup ? topic.readerGroup : topic.group
}

/**
 * Filters visible topics by a whitespace-separated query against mode-appropriate
 * titles and keywords (so writer-only copy inside shared sections cannot be
 * matched while in reading mode).
 */
export function filterHelpTopics(query: string, readingMode: boolean): HelpTopicMeta[] {
  const visible = visibleHelpTopics(readingMode)
  const tokens = normalize(query).trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return visible
  return visible.filter((topic) => {
    const modeKeywords = readingMode ? (topic.readerKeywords ?? '') : (topic.writerKeywords ?? '')
    const haystack = normalize(`${topicTitle(topic, readingMode)} ${topic.keywords} ${modeKeywords}`)
    return tokens.every((tok) => haystack.includes(tok))
  })
}

export interface PartitionedHelp {
  context: HelpTopicMeta[]
  groups: { id: HelpGroupId; label: string; topics: HelpTopicMeta[] }[]
}

/**
 * Splits visible topics into the 1–2 "On this screen" topics and the remaining
 * grouped topics without duplicating any topic across the two sections.
 */
export function partitionHelpTopics(segment: string | null, readingMode: boolean): PartitionedHelp {
  const contextIds = contextTopicIdsForSegment(segment, readingMode)
  const contextSet = new Set<HelpTopicId>(contextIds)
  const context = contextIds
    .map((id) => TOPIC_BY_ID.get(id))
    .filter((t): t is HelpTopicMeta => t !== undefined)

  const remaining = visibleHelpTopics(readingMode).filter((t) => !contextSet.has(t.id))
  const groups = HELP_GROUPS
    .map((g) => ({
      ...g,
      topics: remaining.filter((t) => topicGroup(t, readingMode) === g.id),
    }))
    .filter((g) => g.topics.length > 0)

  return { context, groups }
}
