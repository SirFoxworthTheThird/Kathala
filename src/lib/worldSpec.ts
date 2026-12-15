import { INVALID_JSON_MESSAGE, stripCodeFence } from '@/lib/codeFence'
import { generateId } from '@/lib/id'
import { EXPORT_VERSION, importWorldFromJson, type WorldExportFile } from '@/lib/exportImport'
import { checkValue } from '@/lib/customFields'
import { fromAiValue } from '@/lib/aiFields'
import { deriveWorldCustody } from '@/lib/custody'
import { sparseWorld, type PersonRecord } from '@/lib/personState'
import type {
  World, Character, Item, Faction, FactionMembership, Relationship, Timeline,
  Chapter, WorldEvent, CharacterSnapshot, LoreCategory, LorePage,
  KnowledgeFact, KnowledgeReveal, RelationshipStrength, RelationshipSentiment,
  FactionStance, FactionRelationship, ParentKind, PartnerKind, Kinship, LocationMarker, LocationIconType,
} from '@/types'
import type { CustomFieldDef, CustomFieldKind, CustomFieldType, CustomValues } from '@/types/customField'

/**
 * Compact "story spec" — a much smaller JSON shape for AI-assisted world import.
 *
 * The full Kathala export is verbose (UUIDs everywhere, a snapshot per
 * character × event, a dozen null fields per record), which makes a large story
 * overflow an LLM's output limit and truncate. The spec fixes that: entities are
 * referenced by **name** (no UUIDs), and character state is given as **deltas**
 * (only when something changes) rather than one snapshot per event. The app
 * expands it back into the full model on import, so nothing is lost.
 *
 * `expandWorldSpec` is pure: it generates the ids, resolves names → ids, and
 * rebuilds the snapshot records, producing a normal WorldExportFile that flows
 * through the existing import path.
 */

/** A reference to a scene: an event `id` slug in a world spec, an event title in a section import. */
export interface SpecAt {
  at: string
}

/** A name a character goes by from a scene on (Gandalf the White, Aragorn). */
export interface SpecNameChange extends SpecAt {
  name: string
}

/** When an alias becomes known (Elessar, in Lothlórien). */
export interface SpecAliasFrom extends SpecAt {
  alias: string
}

/** A custom field's value: a fixed value, or for a field over time the values said at scenes. */
export type SpecFieldValue = unknown

export interface SpecCharacter {
  name: string
  aliases?: string[]
  description?: string
  tags?: string[]
  /** Defaults to true; set false if they die before the story begins. */
  alive?: boolean
  color?: string | null
  /** Never on stage — an ancestor, a legend. Kept in the family tree, left out of scene casts. */
  offStage?: boolean
  /** Revealed to be another character (by name) at a scene: Hyde is Jekyll. */
  revealedAs?: { who: string; at: string }
  /** Names they go by from a scene on. Before the first, `name` applies. */
  nameChanges?: SpecNameChange[]
  /** Aliases that only become known at a scene; an alias not listed is known from the start. */
  aliasesFrom?: SpecAliasFrom[]
  /** Custom field values, by field name. */
  fields?: Record<string, SpecFieldValue>
}

export interface SpecItem {
  name: string
  description?: string
  /** weapon | armor | potion | scroll | ring | key | treasure | book | artifact | other */
  icon?: string
  tags?: string[]
  /** A stock rather than one thing — rations, arrows — held by several people at once. */
  collective?: boolean
  /** In a book told in eras, its condition stays in the era it is said in. */
  staysInEra?: boolean
  /** Custom field values, by field name. */
  fields?: Record<string, SpecFieldValue>
}

export interface SpecFactionMember {
  name: string
  role?: string
  /** Scene they join at; omitted, a member from the start. */
  joins?: string
  /** Scene they leave at; omitted, a member to the end. */
  leaves?: string
  /** Leaves for good: never a member again after `leaves`. */
  leavesForGood?: boolean
}

export interface SpecFaction {
  name: string
  description?: string
  color?: string
  tags?: string[]
  members?: Array<string | SpecFactionMember>
}

/** How two factions stand toward each other. */
export interface SpecFactionStance {
  a: string
  b: string
  stance?: FactionStance
  notes?: string
}

/**
 * Family (the family tree). `parent` names which of the pair is the parent;
 * `partner` makes the pair partners.
 */
export interface SpecFamily {
  parent?: string
  /** birth (default) | adoptive | step */
  kind?: ParentKind
  partner?: PartnerKind
}

export interface SpecRelationship {
  a: string
  b: string
  label?: string
  strength?: RelationshipStrength
  sentiment?: RelationshipSentiment
  description?: string
  family?: SpecFamily
}

/** A change to a character's state at an event. Only emit when something changes. */
export interface SpecChange {
  who: string
  /** Shorthand for alive:false from this event on. */
  dies?: boolean
  /** Explicit alive flag (e.g. a resurrection). */
  alive?: boolean
  /** Item names added to inventory. */
  gains?: string[]
  /** Item names removed from inventory. */
  loses?: string[]
  /** What the character is doing/experiencing (becomes statusNotes). */
  note?: string
  /** Where they are, by place name: a place of that name is made if there is none. */
  location?: string
}

export interface SpecEvent {
  /** Optional short slug (e.g. "e1") so other entries can point at this event. */
  id?: string
  title: string
  description?: string
  /** Where the scene happens, by place name. */
  place?: string
  /** Cast present in the scene, by character name. */
  characters?: string[]
  /** POV character name. */
  pov?: string
  /** Characters referenced but not present, by name. */
  mentioned?: string[]
  /** Involved items, by name. */
  items?: string[]
  tags?: string[]
  /** Dramatic intensity 1–5. */
  tension?: number
  /** hook | inciting-incident | plot-point-1 | midpoint | plot-point-2 | climax | resolution */
  beat?: string
  flashback?: boolean
  changes?: SpecChange[]
}

export interface SpecChapter {
  title?: string
  synopsis?: string
  events: SpecEvent[]
}

export interface SpecLore {
  category?: string
  title: string
  body?: string
  tags?: string[]
  /** Characters, items, places and factions the page is about, by name. */
  links?: string[]
  /** The scene the reader may see the page from; omitted, from the start. */
  visibleFrom?: string
}

export interface SpecReveal {
  who: string
  /** Event slug or title where this character learns the fact. */
  at: string
}

export interface SpecKnowledge {
  title: string
  description?: string
  tags?: string[]
  /** Event slug/title where the fact becomes true in-world. */
  origin?: string
  /** Event slug/title where the reader learns it. */
  readerLearnsAt?: string
  revealedTo?: Array<SpecReveal>
  /** Words that give the fact away, flagged in prose written before the reader learns it. */
  spoilerWords?: string[]
}

/** A place, described: a scene's place and a character's location name places too, and make any not listed. */
export interface SpecPlace {
  name: string
  description?: string
  /** city | town | dungeon | landmark | building | region */
  type?: string
  /** Custom field values, by field name. */
  fields?: Record<string, SpecFieldValue>
}

/** A custom field a world spec defines, for its characters, items or places. */
export interface SpecFieldDef {
  for: CustomFieldKind
  name: string
  /** text (default) | longText | number | yesNo | choice | choices */
  type?: CustomFieldType
  /** The choices of a choice or choices field. */
  options?: string[]
}

export interface WorldSpec {
  format?: string
  version?: number
  world: { name: string; description?: string }
  fields?: SpecFieldDef[]
  characters?: SpecCharacter[]
  items?: SpecItem[]
  places?: SpecPlace[]
  factions?: SpecFaction[]
  factionStances?: SpecFactionStance[]
  relationships?: SpecRelationship[]
  chapters: SpecChapter[]
  lore?: SpecLore[]
  knowledge?: SpecKnowledge[]
}

const STRENGTHS: RelationshipStrength[] = ['weak', 'moderate', 'strong', 'bond']
const SENTIMENTS: RelationshipSentiment[] = ['positive', 'neutral', 'negative', 'complex']
const STANCES: FactionStance[] = ['allied', 'neutral', 'hostile']
const PLACE_TYPES: LocationIconType[] = ['city', 'town', 'dungeon', 'landmark', 'building', 'region']
const PARENT_KINDS: ParentKind[] = ['birth', 'adoptive', 'step']
const PARTNER_KINDS: PartnerKind[] = ['married', 'partnered', 'betrothed']
const FIELD_KINDS: CustomFieldKind[] = ['character', 'item', 'place']
/** The field types a spec can define: the ones an AI can fill without the world's records or calendar. */
const SPEC_FIELD_TYPES: CustomFieldType[] = ['text', 'longText', 'number', 'yesNo', 'choice', 'choices']

/**
 * A relationship's family link from an AI's `family`, or undefined: a parent
 * must be one of the pair, and a partnership must be one of the kinds the
 * family tree draws.
 */
export function kinshipFor(
  family: SpecFamily | undefined,
  aId: string,
  bId: string,
  resolveChar: (name: string | undefined) => string | null,
): Kinship | undefined {
  if (!family || typeof family !== 'object') return undefined
  if (family.parent !== undefined) {
    const parentId = resolveChar(family.parent)
    if (parentId !== aId && parentId !== bId) return undefined
    const parent = PARENT_KINDS.includes(family.kind as ParentKind) ? family.kind as ParentKind : 'birth'
    return { kind: 'parent', parentId, parent }
  }
  if (PARTNER_KINDS.includes(family.partner as PartnerKind)) return { kind: 'partner', partner: family.partner as PartnerKind }
  return undefined
}

/** A label for a family link the AI gave no label for. */
export function kinshipLabel(kinship: Kinship | undefined): string | null {
  if (!kinship) return null
  if (kinship.kind === 'partner') return kinship.partner === 'married' ? 'spouses' : kinship.partner
  return kinship.parent === 'birth' ? 'parent' : `${kinship.parent} parent`
}

/** Trimmed, distinct, non-empty words. */
export function cleanWords(words: unknown): string[] {
  if (!Array.isArray(words)) return []
  return [...new Set(words.filter((w): w is string => typeof w === 'string').map((w) => w.trim()).filter(Boolean))]
}

/** Parse and lightly validate a spec from pasted/loaded JSON. */
export function parseWorldSpec(text: string): { spec?: WorldSpec; error?: string } {
  let data: unknown
  try {
    data = JSON.parse(stripCodeFence(text))
  } catch {
    return { error: INVALID_JSON_MESSAGE }
  }
  if (typeof data !== 'object' || data === null) return { error: 'Expected a JSON object.' }
  const d = data as Record<string, unknown>
  const world = d.world as Record<string, unknown> | undefined
  if (!world || typeof world.name !== 'string' || !world.name.trim()) {
    return { error: 'Missing "world.name".' }
  }
  if (!Array.isArray(d.chapters)) return { error: 'Missing a "chapters" array.' }
  return { spec: data as WorldSpec }
}

/** Preview totals for a spec. */
export function worldSpecStats(spec: WorldSpec): {
  characters: number; chapters: number; events: number; factions: number
} {
  const chapters = Array.isArray(spec.chapters) ? spec.chapters : []
  let events = 0
  for (const c of chapters) events += Array.isArray(c.events) ? c.events.length : 0
  return {
    characters: spec.characters?.length ?? 0,
    chapters: chapters.length,
    events,
    factions: spec.factions?.length ?? 0,
  }
}

/** Case-insensitive, trimmed key for name resolution. */
const key = (s: string) => s.trim().toLowerCase()

/**
 * Expand a compact spec into a full WorldExportFile: mint ids, resolve name and
 * slug references, and rebuild per-character snapshots from the change deltas
 * (a snapshot at each character's first appearance and wherever their state
 * changes — the reader resolves everything in between via the last-known model).
 */
export function expandWorldSpec(spec: WorldSpec, opts: { now?: number } = {}): WorldExportFile {
  const now = opts.now ?? Date.now()
  const worldId = generateId()

  const world: World = {
    id: worldId,
    name: spec.world.name.trim(),
    description: spec.world.description?.trim() ?? '',
    coverImageId: null,
    theme: null,
    continuityStaleThreshold: 5,
    createdAt: now,
    updatedAt: now,
  }

  const timeline: Timeline = {
    id: generateId(),
    worldId,
    name: 'Main Story',
    description: '',
    color: '#6366f1',
    createdAt: now,
  }

  // ── Custom fields the spec defines ──────────────────────────────────────────
  const customFieldDefs: CustomFieldDef[] = []
  const defByName = new Map<string, CustomFieldDef>()
  const defKey = (kind: CustomFieldKind, name: string) => `${kind}\0${key(name)}`
  for (const sf of spec.fields ?? []) {
    if (!sf?.name?.trim() || !FIELD_KINDS.includes(sf.for)) continue
    if (defByName.has(defKey(sf.for, sf.name))) continue
    const type: CustomFieldType = sf.type && SPEC_FIELD_TYPES.includes(sf.type) ? sf.type : 'text'
    const options = type === 'choice' || type === 'choices'
      ? [...new Set((sf.options ?? []).filter((o) => typeof o === 'string' && o.trim()).map((o) => o.trim()))]
          .map((label) => ({ id: generateId(), label }))
      : undefined
    const def: CustomFieldDef = {
      id: generateId(), worldId, kind: sf.for, name: sf.name.trim(), type, overTime: false,
      order: customFieldDefs.filter((d) => d.kind === sf.for).length,
      ...(options ? { options } : {}),
      createdAt: now, updatedAt: now,
    }
    customFieldDefs.push(def)
    defByName.set(defKey(sf.for, sf.name), def)
  }
  /** Fixed values by field name, checked as the field editor checks them; a value that fails is left out. */
  const valuesFor = (kind: CustomFieldKind, fields: Record<string, unknown> | undefined): CustomValues | undefined => {
    if (!fields || typeof fields !== 'object') return undefined
    const out: CustomValues = {}
    for (const [name, raw] of Object.entries(fields)) {
      const def = defByName.get(defKey(kind, name))
      if (!def) continue
      const c = checkValue(def, fromAiValue(def, raw))
      if (c.ok && c.value !== null) out[def.id] = c.value
    }
    return Object.keys(out).length ? out : undefined
  }

  // ── Characters ──────────────────────────────────────────────────────────────
  const charIdByName = new Map<string, string>()
  const characters: Character[] = []
  const initialAlive = new Map<string, boolean>()
  for (const sc of spec.characters ?? []) {
    if (!sc?.name?.trim()) continue
    const id = generateId()
    charIdByName.set(key(sc.name), id)
    for (const a of sc.aliases ?? []) if (typeof a === 'string' && a.trim()) charIdByName.set(key(a), id)
    for (const n of sc.nameChanges ?? []) if (typeof n?.name === 'string' && n.name.trim()) charIdByName.set(key(n.name), id)
    const alive = sc.alive ?? true
    initialAlive.set(id, alive)
    const customValues = valuesFor('character', sc.fields)
    characters.push({
      id, worldId, name: sc.name.trim(),
      aliases: (sc.aliases ?? []).filter((a) => typeof a === 'string' && a.trim()),
      description: sc.description?.trim() ?? '',
      portraitImageId: null,
      tags: sc.tags ?? [],
      isAlive: alive,
      color: sc.color ?? null,
      ...(sc.offStage ? { offStage: true } : {}),
      ...(customValues ? { customValues } : {}),
      createdAt: now, updatedAt: now,
    })
  }
  const resolveChar = (name: string | undefined): string | null =>
    typeof name === 'string' ? charIdByName.get(key(name)) ?? null : null

  // ── Items ───────────────────────────────────────────────────────────────────
  const itemIdByName = new Map<string, string>()
  const items: Item[] = []
  for (const si of spec.items ?? []) {
    if (!si?.name?.trim()) continue
    const id = generateId()
    itemIdByName.set(key(si.name), id)
    const customValues = valuesFor('item', si.fields)
    items.push({
      id, worldId, name: si.name.trim(),
      description: si.description?.trim() ?? '',
      iconType: si.icon?.trim() || 'other',
      imageId: null,
      tags: si.tags ?? [],
      ...(si.collective ? { isCollective: true } : {}),
      ...(si.staysInEra ? { staysInEra: true } : {}),
      ...(customValues ? { customValues } : {}),
    })
  }
  const resolveItem = (name: string): string | null => itemIdByName.get(key(name)) ?? null

  // ── Places (made on first mention: a scene's place, or a character's location) ──
  const locationMarkers: LocationMarker[] = []
  const placeIdByName = new Map<string, string>()
  const placeFor = (name: string | undefined, described?: SpecPlace): string | null => {
    if (typeof name !== 'string' || !name.trim()) return null
    const found = placeIdByName.get(key(name))
    if (found) return found
    const id = generateId()
    placeIdByName.set(key(name), id)
    const customValues = valuesFor('place', described?.fields)
    locationMarkers.push({
      id, worldId, mapLayerId: null, linkedMapLayerId: null,
      name: name.trim(), description: described?.description?.trim() ?? '', x: 0, y: 0, imageId: null,
      iconType: PLACE_TYPES.includes(described?.type as LocationIconType) ? described!.type as LocationIconType : 'landmark',
      tags: [], factionId: null,
      ...(customValues ? { customValues } : {}),
      createdAt: now, updatedAt: now,
    })
    return id
  }
  for (const sp of spec.places ?? []) if (sp?.name?.trim()) placeFor(sp.name, sp)

  // ── Chapters & events (also builds event reference maps) ────────────────────
  const chapters: Chapter[] = []
  const events: WorldEvent[] = []
  const eventIdBySlug = new Map<string, string>()
  const eventIdByTitle = new Map<string, string>()
  /** Ordered event ids, so snapshots can be built in narrative order. */
  const orderedEventIds: string[] = []
  /** Per event id: the parsed spec change list. */
  const changesByEvent = new Map<string, SpecChange[]>()
  /** Per event id: the cast (resolved char ids) for first-appearance detection. */
  const castByEvent = new Map<string, string[]>()

  let chapterNumber = 1
  for (const sch of spec.chapters ?? []) {
    if (!sch) continue
    const chapterId = generateId()
    chapters.push({
      id: chapterId, worldId, timelineId: timeline.id,
      number: chapterNumber++,
      title: sch.title?.trim() ?? '',
      synopsis: sch.synopsis?.trim() ?? '',
      notes: '', wordGoal: null,
      createdAt: now, updatedAt: now,
    })

    let sortOrder = 0
    for (const se of sch.events ?? []) {
      if (!se?.title?.trim()) continue
      const eventId = generateId()
      if (se.id?.trim()) eventIdBySlug.set(key(se.id), eventId)
      if (!eventIdByTitle.has(key(se.title))) eventIdByTitle.set(key(se.title), eventId)
      orderedEventIds.push(eventId)

      const cast = (se.characters ?? []).map(resolveChar).filter((x): x is string => !!x)
      const povId = resolveChar(se.pov)
      if (povId && !cast.includes(povId)) cast.push(povId)
      castByEvent.set(eventId, cast)
      changesByEvent.set(eventId, se.changes ?? [])

      events.push({
        id: eventId, worldId, chapterId, timelineId: timeline.id,
        title: se.title.trim(),
        description: se.description?.trim() ?? '',
        locationMarkerId: placeFor(se.place),
        involvedCharacterIds: cast,
        mentionedCharacterIds: (se.mentioned ?? []).map(resolveChar).filter((x): x is string => !!x),
        threadIds: [],
        motifIds: [],
        involvedItemIds: (se.items ?? []).map(resolveItem).filter((x): x is string => !!x),
        tags: se.tags ?? [],
        sortOrder: sortOrder++,
        travelDays: null,
        inWorldTime: null,
        tension: typeof se.tension === 'number' ? Math.max(1, Math.min(5, Math.round(se.tension))) : null,
        structureBeat: se.beat?.trim() || null,
        status: 'draft',
        povCharacterId: povId,
        isFlashback: !!se.flashback,
        createdAt: now, updatedAt: now,
      })
    }
  }
  const resolveEvent = (ref: string | undefined): string | null =>
    typeof ref === 'string' ? eventIdBySlug.get(key(ref)) ?? eventIdByTitle.get(key(ref)) ?? null : null

  // ── Name changes, aliases known from a scene, and reveals (need the events) ──
  const specByCharId = new Map<string, SpecCharacter>()
  for (const sc of spec.characters ?? []) {
    const id = sc?.name?.trim() ? charIdByName.get(key(sc.name)) : undefined
    if (id && !specByCharId.has(id)) specByCharId.set(id, sc)
  }
  for (const c of characters) {
    const sc = specByCharId.get(c.id)
    if (!sc) continue
    const nameChanges = (sc.nameChanges ?? [])
      .map((n) => ({ eventId: resolveEvent(n?.at), name: typeof n?.name === 'string' ? n.name.trim() : '' }))
      .filter((n): n is { eventId: string; name: string } => !!n.eventId && !!n.name)
    if (nameChanges.length) c.nameChanges = nameChanges
    const aliasesFrom = (sc.aliasesFrom ?? [])
      .map((a) => ({ alias: typeof a?.alias === 'string' ? a.alias.trim() : '', eventId: resolveEvent(a?.at) }))
      .filter((a): a is { alias: string; eventId: string } => !!a.alias && !!a.eventId)
    if (aliasesFrom.length) {
      c.aliasesFrom = aliasesFrom
      for (const a of aliasesFrom) if (!c.aliases.includes(a.alias)) c.aliases.push(a.alias)
    }
    const head = resolveChar(sc.revealedAs?.who)
    const at = resolveEvent(sc.revealedAs?.at)
    if (head && at && head !== c.id) c.revealedAs = { characterId: head, eventId: at }
  }

  // ── Character records from deltas ───────────────────────────────────────────
  /*
    Built whole (each record holding the person's state there) so custody can be
    derived from the inventories, then made sparse: a record says only what its
    scene changes (Part B2). Written whole, a record repeated every facet — a
    place of "nowhere", the last note — and a place or note set earlier by the
    writer stopped at the next one.
  */
  interface RunState { alive: boolean; inventory: string[]; note: string; place: string | null }
  const state = new Map<string, RunState>()
  const seen = new Set<string>()
  const wholeRecords: CharacterSnapshot[] = []

  for (const eventId of orderedEventIds) {
    const changes = changesByEvent.get(eventId) ?? []
    const cast = castByEvent.get(eventId) ?? []
    const touched = new Set<string>()

    // First appearances anchor a snapshot even without an explicit change.
    for (const charId of cast) {
      if (!seen.has(charId)) {
        seen.add(charId)
        touched.add(charId)
        if (!state.has(charId)) {
          state.set(charId, { alive: initialAlive.get(charId) ?? true, inventory: [], note: '', place: null })
        }
      }
    }

    // Apply each change to running state.
    for (const ch of changes) {
      const charId = resolveChar(ch.who)
      if (!charId) continue
      seen.add(charId)
      touched.add(charId)
      const st = state.get(charId) ?? { alive: initialAlive.get(charId) ?? true, inventory: [], note: '', place: null }
      if (ch.dies) st.alive = false
      if (typeof ch.alive === 'boolean') st.alive = ch.alive
      if (ch.gains) for (const n of ch.gains) { const id = resolveItem(n); if (id && !st.inventory.includes(id)) st.inventory.push(id) }
      if (ch.loses) for (const n of ch.loses) { const id = resolveItem(n); if (id) st.inventory = st.inventory.filter((x) => x !== id) }
      if (typeof ch.location === 'string' && ch.location.trim()) st.place = placeFor(ch.location)
      if (typeof ch.note === 'string') st.note = ch.note.trim()
      state.set(charId, st)
    }

    for (const charId of touched) {
      const st = state.get(charId)!
      wholeRecords.push({
        id: generateId(), worldId, characterId: charId, eventId,
        isAlive: st.alive,
        currentLocationMarkerId: st.place,
        currentMapLayerId: null,
        inventoryItemIds: [...st.inventory],
        inventoryNotes: '',
        statusNotes: st.note,
        travelModeId: null,
        sortKey: undefined,
        createdAt: now, updatedAt: now,
      })
    }
  }

  // ── Factions & memberships ──────────────────────────────────────────────────
  const factions: Faction[] = []
  const factionMemberships: FactionMembership[] = []
  const factionIdByName = new Map<string, string>()
  for (const sf of spec.factions ?? []) {
    if (!sf?.name?.trim()) continue
    const factionId = generateId()
    factionIdByName.set(key(sf.name), factionId)
    factions.push({
      id: factionId, worldId, name: sf.name.trim(),
      description: sf.description?.trim() ?? '',
      color: sf.color?.trim() || '#6366f1',
      coverImageId: null,
      tags: sf.tags ?? [],
      createdAt: now, updatedAt: now,
    })
    for (const m of sf.members ?? []) {
      const memberName = typeof m === 'string' ? m : m?.name
      const member = typeof m === 'string' ? undefined : m
      const charId = resolveChar(memberName)
      if (!charId) continue
      factionMemberships.push({
        id: generateId(), worldId, factionId, characterId: charId,
        role: member?.role?.trim() || null,
        startEventId: resolveEvent(member?.joins),
        endEventId: resolveEvent(member?.leaves),
        ...(member?.leavesForGood && member.leaves ? { leavesForGood: true } : {}),
        notes: '',
        createdAt: now, updatedAt: now,
      })
    }
  }
  const factionRelationships: FactionRelationship[] = []
  for (const st of spec.factionStances ?? []) {
    const aId = typeof st?.a === 'string' ? factionIdByName.get(key(st.a)) : undefined
    const bId = typeof st?.b === 'string' ? factionIdByName.get(key(st.b)) : undefined
    if (!aId || !bId || aId === bId) continue
    if (factionRelationships.some((r) => (r.factionAId === aId && r.factionBId === bId) || (r.factionAId === bId && r.factionBId === aId))) continue
    factionRelationships.push({
      id: generateId(), worldId, factionAId: aId, factionBId: bId,
      stance: STANCES.includes(st.stance as FactionStance) ? st.stance as FactionStance : 'neutral',
      notes: st.notes?.trim() ?? '',
      createdAt: now, updatedAt: now,
    })
  }

  // ── Relationships ───────────────────────────────────────────────────────────
  const relationships: Relationship[] = []
  for (const sr of spec.relationships ?? []) {
    const aId = resolveChar(sr?.a)
    const bId = resolveChar(sr?.b)
    if (!aId || !bId || aId === bId) continue
    const kinship = kinshipFor(sr.family, aId, bId, resolveChar)
    relationships.push({
      id: generateId(), worldId, characterAId: aId, characterBId: bId,
      label: sr.label?.trim() || kinshipLabel(kinship) || 'connected',
      strength: STRENGTHS.includes(sr.strength as RelationshipStrength) ? sr.strength as RelationshipStrength : 'moderate',
      sentiment: SENTIMENTS.includes(sr.sentiment as RelationshipSentiment) ? sr.sentiment as RelationshipSentiment : 'neutral',
      description: sr.description?.trim() ?? '',
      isBidirectional: true,
      startEventId: null,
      ...(kinship ? { kinship } : {}),
      createdAt: now, updatedAt: now,
    })
  }

  // ── Lore ────────────────────────────────────────────────────────────────────
  const resolveEntity = (name: string): string | null =>
    resolveChar(name) ?? itemIdByName.get(key(name)) ?? placeIdByName.get(key(name)) ?? factionIdByName.get(key(name)) ?? null
  const loreCategories: LoreCategory[] = []
  const lorePages: LorePage[] = []
  const categoryIdByName = new Map<string, string>()
  let categoryOrder = 0
  for (const sl of spec.lore ?? []) {
    if (!sl?.title?.trim()) continue
    let categoryId: string | null = null
    if (sl.category?.trim()) {
      const ck = key(sl.category)
      categoryId = categoryIdByName.get(ck) ?? null
      if (!categoryId) {
        categoryId = generateId()
        categoryIdByName.set(ck, categoryId)
        loreCategories.push({ id: categoryId, worldId, name: sl.category.trim(), color: null, sortOrder: categoryOrder++ })
      }
    }
    lorePages.push({
      id: generateId(), worldId, categoryId,
      title: sl.title.trim(),
      body: sl.body?.trim() ?? '',
      tags: sl.tags ?? [],
      coverImageId: null,
      linkedEntityIds: [...new Set((sl.links ?? []).filter((n): n is string => typeof n === 'string').map(resolveEntity).filter((x): x is string => !!x))],
      visibleFromEventId: resolveEvent(sl.visibleFrom),
      createdAt: now, updatedAt: now,
    })
  }

  // ── Knowledge ───────────────────────────────────────────────────────────────
  const knowledgeFacts: KnowledgeFact[] = []
  const knowledgeReveals: KnowledgeReveal[] = []
  for (const sk of spec.knowledge ?? []) {
    if (!sk?.title?.trim()) continue
    const factId = generateId()
    const spoilerWords = cleanWords(sk.spoilerWords)
    knowledgeFacts.push({
      id: factId, worldId, title: sk.title.trim(),
      description: sk.description?.trim() ?? '',
      tags: sk.tags ?? [],
      readerLearnsAtEventId: resolveEvent(sk.readerLearnsAt),
      originEventId: resolveEvent(sk.origin),
      ...(spoilerWords.length ? { spoilerWords } : {}),
      createdAt: now, updatedAt: now,
    })
    for (const rv of sk.revealedTo ?? []) {
      const charId = resolveChar(rv?.who)
      const eventId = resolveEvent(rv?.at)
      if (!charId || !eventId) continue
      knowledgeReveals.push({
        id: generateId(), worldId, factId, characterId: charId, eventId, note: '',
        createdAt: now, updatedAt: now,
      })
    }
  }

  // ── Custody from the inventories, then the records made sparse ──────────────
  const timelines = [timeline]
  const { rows: itemCustody, story } = deriveWorldCustody({
    worldId, events, chapters, timelines, items,
    snapshots: wholeRecords as unknown as PersonRecord[], placements: [], now,
  })
  const characterSnapshots = sparseWorld(wholeRecords as unknown as PersonRecord[], events, story, knowledgeFacts) as unknown as CharacterSnapshot[]

  return {
    version: EXPORT_VERSION,
    type: 'full',
    exportedAt: now,
    world,
    mapLayers: [],
    locationMarkers,
    characters,
    items,
    characterSnapshots,
    itemCustody,
    characterMovements: [],
    itemPlacements: [],
    locationSnapshots: [],
    itemSnapshots: [],
    relationships,
    relationshipSnapshots: [],
    timelines,
    chapters,
    events,
    blobs: [],
    travelModes: [],
    timelineRelationships: [],
    crossTimelineArtifacts: [],
    mapRoutes: [],
    mapRegions: [],
    mapRegionSnapshots: [],
    mapAnnotations: [],
    loreCategories,
    lorePages,
    factions,
    factionMemberships,
    factionRelationships,
    knowledgeFacts,
    knowledgeReveals,
    sceneTexts: [],
    plotThreads: [],
    customFieldDefs,
    fieldValues: [],
  }
}

/** Expand a spec and import it as a new world; returns the new world id. */
export async function createWorldFromSpec(spec: WorldSpec): Promise<string> {
  const full = expandWorldSpec(spec)
  return importWorldFromJson(JSON.stringify(full))
}
