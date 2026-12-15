import { db, bibleOf } from '@/db/database'
import { journalCreate, journalGroup, journalUpdate } from '@/db/hooks/useOperations'
import { INVALID_JSON_MESSAGE, stripCodeFence } from '@/lib/codeFence'
import { generateId } from '@/lib/id'
import { computeSortKey } from '@/lib/sortKey'
import {
  defaultPlaceholderImage, PLACEHOLDER_W, PLACEHOLDER_H, type PlaceholderImage,
} from '@/lib/placeholderMap'
import type {
  Character, Item, Faction, FactionMembership, Relationship, RelationshipSnapshot,
  RelationshipStrength, RelationshipSentiment, LoreCategory, LorePage,
  KnowledgeFact, KnowledgeReveal, MapLayer, LocationMarker, LocationIconType, BlobEntry,
  CustomFieldKind, CustomValue, FactionRelationship, FactionStance, FieldLinkKind,
} from '@/types'
import type { RowsChange } from '@/types/operation'
import {
  cleanWords, kinshipFor, kinshipLabel,
  type SpecCharacter, type SpecItem, type SpecFaction, type SpecFactionStance, type SpecLore,
  type SpecKnowledge, type SpecReveal, type SpecFamily, type SpecNameChange, type SpecAliasFrom,
} from '@/lib/worldSpec'
import { checkValue } from '@/lib/customFields'
import { fromAiValue } from '@/lib/aiFields'
import { sayFieldValue, setFixedValue } from '@/db/hooks/useCustomFields'

const STRENGTHS: RelationshipStrength[] = ['weak', 'moderate', 'strong', 'bond']
const SENTIMENTS: RelationshipSentiment[] = ['positive', 'neutral', 'negative', 'complex']

/** Palette used to colour factions that don't specify their own colour. */
const FACTION_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e',
  '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899',
  '#64748b', '#a16207',
]

/**
 * Section-scoped AI import: merge one kind of entity (characters, items, …) into
 * an existing world, rather than creating a whole new world the way
 * {@link createWorldFromSpec} does.
 *
 * Each section has a `parse*` (pure, forgiving JSON → typed spec) and an
 * `add*ToWorld`. Entities are referenced by name — no ids. New names are created;
 * a name that already exists in the world is **updated in place**: the fields the
 * AI supplies (non-empty) overwrite the current values, while fields it omits are
 * left untouched, so nothing is silently blanked out. A match whose supplied
 * values change nothing is left alone (counted as skipped). Within a single
 * batch, a repeated name is applied only once.
 */

const key = (s: string) => s.trim().toLowerCase()

function sectionImportLabel(singular: string, plural: string, added: number, updated: number): string {
  const noun = (n: number) => (n === 1 ? singular : plural)
  if (added > 0 && updated > 0) return `Imported ${added} & updated ${updated} ${plural}`
  if (added > 0) return `Imported ${added} ${noun(added)}`
  return `Updated ${updated} ${noun(updated)}`
}

export interface SectionMergeResult {
  /** New entities created. */
  added: number
  /** Existing entities whose fields (or associations) changed. */
  updated: number
  /** Entries that produced no change: unchanged matches, invalid entries,
   *  unresolved references, or in-batch duplicates. */
  skipped: number
  /** Names that were added, in order. */
  addedNames: string[]
  /** Names that were updated, in order. */
  updatedNames: string[]
}

/**
 * Keep only the entries of `patch` that actually differ from `existing` (arrays
 * compared by value), so we never issue a no-op write or bump updatedAt for
 * nothing.
 */
function changedFields<T extends object>(existing: T, patch: Partial<T>): Partial<T> {
  const out: Partial<T> = {}
  for (const k of Object.keys(patch) as (keyof T)[]) {
    const nv = patch[k]
    const ov = existing[k]
    const differs = (nv !== null && typeof nv === 'object') || (ov !== null && typeof ov === 'object')
      ? JSON.stringify(nv) !== JSON.stringify(ov ?? null)
      : nv !== ov
    if (differs) out[k] = nv
  }
  return out
}

/**
 * Pull an array out of pasted JSON that may be a bare array, `{ characters: [] }`,
 * or `{ format, characters: [] }`. Returns the raw array or an error message.
 */
function extractArray(text: string, field: string): { list?: unknown[]; error?: string } {
  let data: unknown
  try {
    data = JSON.parse(stripCodeFence(text))
  } catch {
    return { error: INVALID_JSON_MESSAGE }
  }
  if (Array.isArray(data)) return { list: data }
  if (data && typeof data === 'object') {
    const arr = (data as Record<string, unknown>)[field]
    if (Array.isArray(arr)) return { list: arr }
  }
  return { error: `Expected a JSON array of ${field}, or an object with a "${field}" array.` }
}

/** A string field, or undefined. */
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

/** A list of strings, or undefined. */
const strings = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined

/** `{ "<field name>": value }`, or undefined. */
const fieldsOf = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : undefined

/** `[{ at, name }]`: names a character goes by from a scene on. */
function nameChangesOf(v: unknown): SpecNameChange[] | undefined {
  if (!Array.isArray(v)) return undefined
  return v.flatMap((x) => {
    const r = x as Record<string, unknown> | null
    return r && typeof r.at === 'string' && typeof r.name === 'string' && r.name.trim() ? [{ at: r.at, name: r.name }] : []
  })
}

/** `[{ alias, at }]`: aliases that become known at a scene. */
function aliasesFromOf(v: unknown): SpecAliasFrom[] | undefined {
  if (!Array.isArray(v)) return undefined
  return v.flatMap((x) => {
    const r = x as Record<string, unknown> | null
    return r && typeof r.at === 'string' && typeof r.alias === 'string' && r.alias.trim() ? [{ alias: r.alias, at: r.at }] : []
  })
}

/** Scene titles → ids in this book, first occurrence winning. */
async function eventIdsByTitle(worldId: string): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (const e of await db.events.where('worldId').equals(worldId).toArray()) if (!out.has(key(e.title))) out.set(key(e.title), e.id)
  return out
}

/** Character names, aliases and later names → ids. */
function characterIdsByName(chars: readonly Character[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const c of chars) {
    for (const n of [c.name, ...(c.aliases ?? []), ...(c.nameChanges ?? []).map((x) => x.name)]) {
      if (n?.trim() && !out.has(key(n))) out.set(key(n), c.id)
    }
  }
  return out
}

/**
 * A record's custom field values from an AI, by field name, written through the
 * same checked writes as the field editor: a fixed field's value on the record,
 * an over-time field's values (`[{ "at": "<scene>", "value": … }]`) at their
 * scenes. A name no field has, or a value the field refuses, is skipped.
 * Returns whether anything was said. Called inside the import's transaction.
 */
async function applyAiFields(
  worldId: string,
  kind: CustomFieldKind,
  entityId: string,
  fields: Record<string, unknown> | undefined,
  resolveEvent: (title: string | undefined) => string | null,
): Promise<boolean> {
  if (!fields) return false
  const defs = (await db.customFieldDefs.where('worldId').equals(bibleOf(worldId)).toArray()).filter((d) => d.kind === kind)
  if (defs.length === 0) return false
  const calendar = (await db.worlds.get(worldId))?.calendar ?? null
  const resolveLink = linkResolver(worldId)
  const links = await resolveLink.load()
  let said = false
  for (const [name, raw] of Object.entries(fields)) {
    const def = defs.find((d) => key(d.name) === key(name))
    if (!def) continue
    try {
      if (def.overTime) {
        const entries = Array.isArray(raw) ? raw : [raw]
        for (const entry of entries) {
          const e = entry as { at?: unknown; value?: unknown } | null
          const eventId = resolveEvent(typeof e?.at === 'string' ? e.at : undefined)
          if (!eventId) continue
          await sayFieldValue(worldId, def.id, entityId, eventId, fromAiValue(def, e?.value, links))
          said = true
        }
      } else {
        const value = fromAiValue(def, raw, links)
        const checked = checkValue(def, value, calendar)
        if (!checked.ok) continue
        const table = kind === 'character' ? db.characters : kind === 'item' ? db.items : db.locationMarkers
        const record = await table.get(entityId) as { customValues?: Record<string, CustomValue> } | undefined
        if (JSON.stringify(record?.customValues?.[def.id] ?? null) === JSON.stringify(checked.value)) continue
        await setFixedValue(worldId, def.id, entityId, value)
        said = true
      }
    } catch {
      // A value the field refuses — the wrong type, a choice it does not have — is left out.
    }
  }
  return said
}

/** Record names → ids for a link field, by its kind. */
function linkResolver(worldId: string) {
  return {
    async load(): Promise<(kind: FieldLinkKind, name: string) => string | null> {
      const [chars, items, places, factions] = await Promise.all([
        db.characters.where('worldId').equals(bibleOf(worldId)).toArray(),
        db.items.where('worldId').equals(bibleOf(worldId)).toArray(),
        db.locationMarkers.where('worldId').equals(bibleOf(worldId)).toArray(),
        db.factions.where('worldId').equals(bibleOf(worldId)).toArray(),
      ])
      const byName = {
        character: characterIdsByName(chars),
        item: new Map(items.map((i) => [key(i.name), i.id])),
        place: new Map(places.map((m) => [key(m.name), m.id])),
        faction: new Map(factions.map((f) => [key(f.name), f.id])),
      }
      return (kind, name) => byName[kind].get(key(name)) ?? null
    },
  }
}

// ── Characters ────────────────────────────────────────────────────────────────

/** Parse and lightly validate a characters-only spec. */
export function parseCharactersSpec(text: string): { characters?: SpecCharacter[]; error?: string } {
  const { list, error } = extractArray(text, 'characters')
  if (error) return { error }
  const characters: SpecCharacter[] = []
  for (const raw of list!) {
    if (!raw || typeof raw !== 'object') continue
    const c = raw as Record<string, unknown>
    if (typeof c.name !== 'string' || !c.name.trim()) continue
    const revealed = c.revealedAs as Record<string, unknown> | undefined
    characters.push({
      name: c.name,
      aliases: Array.isArray(c.aliases) ? c.aliases.filter((a): a is string => typeof a === 'string') : undefined,
      description: typeof c.description === 'string' ? c.description : undefined,
      tags: Array.isArray(c.tags) ? c.tags.filter((t): t is string => typeof t === 'string') : undefined,
      alive: typeof c.alive === 'boolean' ? c.alive : undefined,
      color: typeof c.color === 'string' ? c.color : undefined,
      offStage: typeof c.offStage === 'boolean' ? c.offStage : undefined,
      revealedAs: revealed && typeof revealed.who === 'string' && typeof revealed.at === 'string'
        ? { who: revealed.who, at: revealed.at } : undefined,
      nameChanges: nameChangesOf(c.nameChanges),
      aliasesFrom: aliasesFromOf(c.aliasesFrom),
      fields: fieldsOf(c.fields),
    })
  }
  if (characters.length === 0) return { error: 'No characters with a "name" were found in that JSON.' }
  return { characters }
}

/** Fields the spec explicitly supplies (non-empty), for overwriting a match. */
function characterPatch(sc: SpecCharacter): Partial<Character> {
  const patch: Partial<Character> = {}
  const desc = sc.description?.trim()
  if (desc) patch.description = desc
  const aliases = (sc.aliases ?? []).map((a) => a.trim()).filter(Boolean)
  if (aliases.length) patch.aliases = aliases
  const tags = (sc.tags ?? []).filter(Boolean)
  if (tags.length) patch.tags = tags
  if (typeof sc.alive === 'boolean') patch.isAlive = sc.alive
  if (sc.color) patch.color = sc.color
  if (typeof sc.offStage === 'boolean') patch.offStage = sc.offStage
  return patch
}

/**
 * What a character says over the story: names from a scene on, aliases known
 * from a scene, a reveal as another. Each scene is a title in this book, each
 * person a name; what does not resolve is left out. Merged onto `current`, so a
 * name change or alias already there is kept.
 */
function characterTimePatch(
  sc: SpecCharacter,
  current: Pick<Character, 'id' | 'aliases' | 'nameChanges' | 'aliasesFrom' | 'revealedAs'>,
  resolveEvent: (title: string | undefined) => string | null,
  resolveChar: (name: string | undefined) => string | null,
): Partial<Character> {
  const patch: Partial<Character> = {}
  const changes = [...(current.nameChanges ?? [])]
  for (const n of sc.nameChanges ?? []) {
    const eventId = resolveEvent(n.at)
    const name = n.name.trim()
    if (!eventId || !name) continue
    const i = changes.findIndex((x) => x.eventId === eventId)
    if (i >= 0) changes[i] = { eventId, name }
    else changes.push({ eventId, name })
  }
  if (changes.length) patch.nameChanges = changes
  const from = [...(current.aliasesFrom ?? [])]
  const aliases = [...current.aliases]
  for (const a of sc.aliasesFrom ?? []) {
    const eventId = resolveEvent(a.at)
    const alias = a.alias.trim()
    if (!eventId || !alias) continue
    const i = from.findIndex((x) => key(x.alias) === key(alias))
    if (i >= 0) from[i] = { alias, eventId }
    else from.push({ alias, eventId })
    if (!aliases.some((x) => key(x) === key(alias))) aliases.push(alias)
  }
  if (from.length) { patch.aliasesFrom = from; patch.aliases = aliases }
  const head = resolveChar(sc.revealedAs?.who)
  const at = resolveEvent(sc.revealedAs?.at)
  if (head && at && head !== current.id) patch.revealedAs = { characterId: head, eventId: at }
  return patch
}

/**
 * Add or update characters in a world. A new name is created; an existing name
 * is updated in place (supplied fields overwrite current values). Repeats within
 * the batch are applied once.
 */
export async function addCharactersToWorld(
  worldId: string,
  characters: SpecCharacter[],
): Promise<SectionMergeResult> {
  const existing = await db.characters.where('worldId').equals(bibleOf(worldId)).toArray()
  const byName = new Map(existing.map((c) => [key(c.name), c]))
  const eventIdByTitle = await eventIdsByTitle(worldId)
  const resolveEvent = (title: string | undefined) => (title ? eventIdByTitle.get(key(title)) ?? null : null)
  const seen = new Set<string>()
  const now = Date.now()
  const toAdd: Character[] = []
  const updates: { id: string; patch: Partial<Character> }[] = []
  const addedNames: string[] = []
  const updatedNames: string[] = []
  /** Each entry's record, for what needs every id first: reveals, and the fields. */
  const placed: { sc: SpecCharacter; record: Character; isNew: boolean; name: string }[] = []
  let skipped = 0

  for (const sc of characters) {
    const name = sc.name?.trim()
    if (!name) { skipped++; continue }
    const k = key(name)
    if (seen.has(k)) { skipped++; continue }
    seen.add(k)

    const match = byName.get(k)
    if (match) {
      placed.push({ sc, record: match, isNew: false, name })
      continue
    }
    const record: Character = {
      id: generateId(), worldId, name,
      aliases: (sc.aliases ?? []).map((a) => a.trim()).filter(Boolean),
      description: sc.description?.trim() ?? '',
      portraitImageId: null,
      tags: (sc.tags ?? []).filter(Boolean),
      isAlive: sc.alive ?? true,
      color: sc.color ?? null,
      ...(sc.offStage ? { offStage: true } : {}),
      createdAt: now, updatedAt: now,
    }
    placed.push({ sc, record, isNew: true, name })
  }

  // A reveal may name someone added in this same batch.
  const charIdByName = characterIdsByName([...existing, ...placed.filter((p) => p.isNew).map((p) => p.record)])
  const resolveChar = (name: string | undefined) => (name ? charIdByName.get(key(name)) ?? null : null)
  const withFields: { id: string; fields: Record<string, unknown>; name: string; isNew: boolean }[] = []
  for (const { sc, record, isNew, name } of placed) {
    const timed = characterTimePatch(sc, record, resolveEvent, resolveChar)
    if (isNew) {
      toAdd.push({ ...record, ...timed })
      addedNames.push(name)
    } else {
      const patch = changedFields(record, { ...characterPatch(sc), ...timed })
      if (Object.keys(patch).length) updates.push({ id: record.id, patch })
    }
    if (sc.fields) withFields.push({ id: record.id, fields: sc.fields, name, isNew })
  }

  const fieldsSaid = new Set<string>()
  const pendingUpdated = new Set(updates.map((u) => u.id))
  if (toAdd.length > 0 || updates.length > 0 || withFields.length > 0) {
    await journalGroup(
      () => db.transaction('rw', db.tables, async () => {
        for (const c of toAdd) await journalCreate('character', db.characters, c)
        for (const u of updates) await journalUpdate('character', db.characters, u.id, { ...u.patch, updatedAt: now })
        for (const f of withFields) if (await applyAiFields(worldId, 'character', f.id, f.fields, resolveEvent)) fieldsSaid.add(f.id)
      }),
      { label: sectionImportLabel('character', 'characters', toAdd.length, new Set([...pendingUpdated, ...withFields.filter((f) => !f.isNew).map((f) => f.id)]).size) },
    )
  }
  for (const p of placed) {
    if (p.isNew) continue
    if (pendingUpdated.has(p.record.id) || fieldsSaid.has(p.record.id)) updatedNames.push(p.name)
    else skipped++
  }
  return { added: toAdd.length, updated: updatedNames.length, skipped, addedNames, updatedNames }
}

// ── Items ─────────────────────────────────────────────────────────────────────

/** Parse and lightly validate an items-only spec. */
export function parseItemsSpec(text: string): { items?: SpecItem[]; error?: string } {
  const { list, error } = extractArray(text, 'items')
  if (error) return { error }
  const items: SpecItem[] = []
  for (const raw of list!) {
    if (!raw || typeof raw !== 'object') continue
    const i = raw as Record<string, unknown>
    if (typeof i.name !== 'string' || !i.name.trim()) continue
    items.push({
      name: i.name,
      description: typeof i.description === 'string' ? i.description : undefined,
      icon: typeof i.icon === 'string' ? i.icon : undefined,
      tags: Array.isArray(i.tags) ? i.tags.filter((t): t is string => typeof t === 'string') : undefined,
      collective: typeof i.collective === 'boolean' ? i.collective : undefined,
      staysInEra: typeof i.staysInEra === 'boolean' ? i.staysInEra : undefined,
      fields: fieldsOf(i.fields),
    })
  }
  if (items.length === 0) return { error: 'No items with a "name" were found in that JSON.' }
  return { items }
}

function itemPatch(si: SpecItem): Partial<Item> {
  const patch: Partial<Item> = {}
  const desc = si.description?.trim()
  if (desc) patch.description = desc
  const icon = si.icon?.trim()
  if (icon) patch.iconType = icon
  const tags = (si.tags ?? []).filter(Boolean)
  if (tags.length) patch.tags = tags
  if (typeof si.collective === 'boolean') patch.isCollective = si.collective
  if (typeof si.staysInEra === 'boolean') patch.staysInEra = si.staysInEra
  return patch
}

/** Add or update items in a world (see {@link addCharactersToWorld}). */
export async function addItemsToWorld(
  worldId: string,
  items: SpecItem[],
): Promise<SectionMergeResult> {
  const existing = await db.items.where('worldId').equals(bibleOf(worldId)).toArray()
  const byName = new Map(existing.map((i) => [key(i.name), i]))
  const eventIdByTitle = await eventIdsByTitle(worldId)
  const resolveEvent = (title: string | undefined) => (title ? eventIdByTitle.get(key(title)) ?? null : null)
  const seen = new Set<string>()
  const toAdd: Item[] = []
  const updates: { id: string; patch: Partial<Item> }[] = []
  const addedNames: string[] = []
  const updatedNames: string[] = []
  const matched: { id: string; name: string }[] = []
  const withFields: { id: string; fields: Record<string, unknown>; isNew: boolean }[] = []
  let skipped = 0

  for (const si of items) {
    const name = si.name?.trim()
    if (!name) { skipped++; continue }
    const k = key(name)
    if (seen.has(k)) { skipped++; continue }
    seen.add(k)

    const match = byName.get(k)
    if (match) {
      const patch = changedFields(match, itemPatch(si))
      if (Object.keys(patch).length) updates.push({ id: match.id, patch })
      matched.push({ id: match.id, name })
      if (si.fields) withFields.push({ id: match.id, fields: si.fields, isNew: false })
      continue
    }
    addedNames.push(name)
    const id = generateId()
    toAdd.push({
      id, worldId, name,
      description: si.description?.trim() ?? '',
      iconType: si.icon?.trim() || 'other',
      imageId: null,
      tags: (si.tags ?? []).filter(Boolean),
      ...(si.collective ? { isCollective: true } : {}),
      ...(si.staysInEra ? { staysInEra: true } : {}),
    })
    if (si.fields) withFields.push({ id, fields: si.fields, isNew: true })
  }

  const fieldsSaid = new Set<string>()
  const patched = new Set(updates.map((u) => u.id))
  if (toAdd.length > 0 || updates.length > 0 || withFields.length > 0) {
    const label = sectionImportLabel('item', 'items', toAdd.length, new Set([...patched, ...withFields.filter((f) => !f.isNew).map((f) => f.id)]).size)
    await journalGroup(
      () => db.transaction('rw', db.tables, async () => {
        for (const item of toAdd) await journalCreate('item', db.items, item)
        for (const u of updates) await journalUpdate('item', db.items, u.id, u.patch)
        for (const f of withFields) if (await applyAiFields(worldId, 'item', f.id, f.fields, resolveEvent)) fieldsSaid.add(f.id)
      }),
      { label },
    )
  }
  for (const m of matched) {
    if (patched.has(m.id) || fieldsSaid.has(m.id)) updatedNames.push(m.name)
    else skipped++
  }
  return { added: toAdd.length, updated: updatedNames.length, skipped, addedNames, updatedNames }
}

// ── Factions ──────────────────────────────────────────────────────────────────

/** What a factions import holds: the factions, and how factions stand toward each other. */
export interface FactionsImport {
  factions: SpecFaction[]
  stances: SpecFactionStance[]
}

const STANCES: FactionStance[] = ['allied', 'neutral', 'hostile']

/** `[{ a, b, stance, notes }]` between factions, by name. */
function stancesOf(v: unknown): SpecFactionStance[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x) => {
    const r = x as Record<string, unknown> | null
    if (!r || typeof r.a !== 'string' || !r.a.trim() || typeof r.b !== 'string' || !r.b.trim()) return []
    return [{
      a: r.a, b: r.b,
      stance: STANCES.includes(r.stance as FactionStance) ? r.stance as FactionStance : undefined,
      notes: str(r.notes),
    }]
  })
}

/**
 * Parse and lightly validate a factions-only spec: `factions`, and, in the same
 * object, `stances` between factions. Either may come alone.
 */
export function parseFactionsSpec(text: string): { factions?: SpecFaction[]; stances?: SpecFactionStance[]; error?: string } {
  let stances: SpecFactionStance[] = []
  try {
    const data = JSON.parse(stripCodeFence(text)) as unknown
    if (data && typeof data === 'object' && !Array.isArray(data)) stances = stancesOf((data as Record<string, unknown>).stances)
  } catch { /* extractArray reports it */ }
  const { list, error } = extractArray(text, 'factions')
  if (error && !(stances.length && error !== INVALID_JSON_MESSAGE)) return { error }
  const factions: SpecFaction[] = []
  for (const raw of list ?? []) {
    if (!raw || typeof raw !== 'object') continue
    const f = raw as Record<string, unknown>
    if (typeof f.name !== 'string' || !f.name.trim()) continue
    const members: SpecFaction['members'] = []
    if (Array.isArray(f.members)) {
      for (const m of f.members) {
        if (typeof m === 'string') { if (m.trim()) members!.push(m) }
        else if (m && typeof m === 'object') {
          const mm = m as Record<string, unknown>
          if (typeof mm.name === 'string' && mm.name.trim()) {
            members!.push({
              name: mm.name,
              role: str(mm.role),
              joins: str(mm.joins),
              leaves: str(mm.leaves),
              leavesForGood: typeof mm.leavesForGood === 'boolean' ? mm.leavesForGood : undefined,
            })
          }
        }
      }
    }
    factions.push({
      name: f.name,
      description: typeof f.description === 'string' ? f.description : undefined,
      color: typeof f.color === 'string' ? f.color : undefined,
      tags: Array.isArray(f.tags) ? f.tags.filter((t): t is string => typeof t === 'string') : undefined,
      members,
    })
  }
  if (factions.length === 0 && stances.length === 0) return { error: 'No factions with a "name" were found in that JSON.' }
  return { factions, stances }
}

function factionPatch(sf: SpecFaction): Partial<Faction> {
  const patch: Partial<Faction> = {}
  const desc = sf.description?.trim()
  if (desc) patch.description = desc
  const color = sf.color?.trim()
  if (color) patch.color = color
  const tags = (sf.tags ?? []).filter(Boolean)
  if (tags.length) patch.tags = tags
  return patch
}

/**
 * Add or update factions in a world. Existing factions are updated in place;
 * their members are **unioned** (missing memberships added, none removed).
 * Members reference existing characters by name/alias; unknown names are ignored.
 */
export async function addFactionsToWorld(
  worldId: string,
  factions: SpecFaction[],
  stances: SpecFactionStance[] = [],
): Promise<SectionMergeResult> {
  const existingFactions = await db.factions.where('worldId').equals(bibleOf(worldId)).toArray()
  const byName = new Map(existingFactions.map((f) => [key(f.name), f]))

  const chars = await db.characters.where('worldId').equals(bibleOf(worldId)).toArray()
  const charIdByName = characterIdsByName(chars)
  const eventIdByTitle = await eventIdsByTitle(worldId)
  const resolveEvent = (title: string | undefined) => (title ? eventIdByTitle.get(key(title)) ?? null : null)

  // Existing memberships per faction, so updates only add what's missing.
  const allMemberships = await db.factionMemberships.where('worldId').equals(bibleOf(worldId)).toArray()
  const membershipByFaction = new Map<string, Map<string, FactionMembership>>()
  for (const m of allMemberships) {
    if (!membershipByFaction.has(m.factionId)) membershipByFaction.set(m.factionId, new Map())
    if (!membershipByFaction.get(m.factionId)!.has(m.characterId)) membershipByFaction.get(m.factionId)!.set(m.characterId, m)
  }

  const now = Date.now()
  const factionsToAdd: Faction[] = []
  const membershipsToAdd: FactionMembership[] = []
  const membershipUpdates: { id: string; patch: Partial<FactionMembership> }[] = []
  const updates: { id: string; patch: Partial<Faction> }[] = []
  const seen = new Set<string>()
  const addedNames: string[] = []
  const updatedNames: string[] = []
  let skipped = 0
  let colorIx = existingFactions.length

  interface ResolvedMember { charId: string; role: string | null; startEventId: string | null; endEventId: string | null; leavesForGood?: boolean }
  /** Resolve the spec's members to their character, role, and the scenes they join and leave at; de-duped. */
  function resolveMembers(sf: SpecFaction): ResolvedMember[] {
    const out: ResolvedMember[] = []
    const used = new Set<string>()
    for (const m of sf.members ?? []) {
      const memberName = typeof m === 'string' ? m : m?.name
      const spec = typeof m === 'string' ? undefined : m
      const charId = memberName ? charIdByName.get(key(memberName)) : undefined
      if (!charId || used.has(charId)) continue
      used.add(charId)
      const endEventId = resolveEvent(spec?.leaves)
      out.push({
        charId,
        role: spec?.role?.trim() || null,
        startEventId: resolveEvent(spec?.joins),
        endEventId,
        ...(spec?.leavesForGood && endEventId ? { leavesForGood: true } : {}),
      })
    }
    return out
  }
  const membership = (factionId: string, m: ResolvedMember): FactionMembership => ({
    id: generateId(), worldId, factionId, characterId: m.charId,
    role: m.role, startEventId: m.startEventId, endEventId: m.endEventId,
    ...(m.leavesForGood ? { leavesForGood: true } : {}),
    notes: '', createdAt: now, updatedAt: now,
  })

  for (const sf of factions) {
    const name = sf.name?.trim()
    if (!name) { skipped++; continue }
    const k = key(name)
    if (seen.has(k)) { skipped++; continue }
    seen.add(k)

    const match = byName.get(k)
    if (match) {
      const patch = changedFields(match, factionPatch(sf))
      const existingMembers = membershipByFaction.get(match.id) ?? new Map<string, FactionMembership>()
      let addedMember = false
      for (const m of resolveMembers(sf)) {
        const current = existingMembers.get(m.charId)
        if (current) {
          // A member already there: what the AI now says about their role and scenes.
          const said: Partial<FactionMembership> = {}
          if (m.role) said.role = m.role
          if (m.startEventId) said.startEventId = m.startEventId
          if (m.endEventId) said.endEventId = m.endEventId
          if (m.leavesForGood) said.leavesForGood = true
          const memberPatch = changedFields(current, said)
          if (Object.keys(memberPatch).length) { membershipUpdates.push({ id: current.id, patch: memberPatch }); addedMember = true }
          continue
        }
        const row = membership(match.id, m)
        existingMembers.set(m.charId, row)
        addedMember = true
        membershipsToAdd.push(row)
      }
      const changed = Object.keys(patch).length > 0 || addedMember
      if (Object.keys(patch).length) updates.push({ id: match.id, patch })
      if (changed) updatedNames.push(name)
      else skipped++
      continue
    }

    addedNames.push(name)
    const factionId = generateId()
    factionsToAdd.push({
      id: factionId, worldId, name,
      description: sf.description?.trim() ?? '',
      color: sf.color?.trim() || FACTION_COLORS[colorIx++ % FACTION_COLORS.length],
      coverImageId: null,
      tags: (sf.tags ?? []).filter(Boolean),
      createdAt: now, updatedAt: now,
    })
    for (const m of resolveMembers(sf)) membershipsToAdd.push(membership(factionId, m))
  }

  // Stances between factions, existing or added above, by name.
  const factionIdByName = new Map([...existingFactions, ...factionsToAdd].map((f) => [key(f.name), f.id]))
  const existingStances = await db.factionRelationships.where('worldId').equals(bibleOf(worldId)).toArray()
  const stancesToAdd: FactionRelationship[] = []
  const stanceUpdates: { id: string; patch: Partial<FactionRelationship> }[] = []
  const stancePairs = new Set<string>()
  for (const st of stances) {
    const aId = factionIdByName.get(key(st.a))
    const bId = factionIdByName.get(key(st.b))
    if (!aId || !bId || aId === bId) { skipped++; continue }
    const pk = [aId, bId].sort().join('::')
    if (stancePairs.has(pk)) { skipped++; continue }
    stancePairs.add(pk)
    const label = `${st.a.trim()} ↔ ${st.b.trim()}`
    const current = existingStances.find((r) => [r.factionAId, r.factionBId].sort().join('::') === pk)
    if (current) {
      const said: Partial<FactionRelationship> = {}
      if (st.stance) said.stance = st.stance
      if (st.notes?.trim()) said.notes = st.notes.trim()
      const patch = changedFields(current, said)
      if (Object.keys(patch).length) { stanceUpdates.push({ id: current.id, patch }); updatedNames.push(label) }
      else skipped++
      continue
    }
    stancesToAdd.push({
      id: generateId(), worldId, factionAId: aId, factionBId: bId,
      stance: st.stance ?? 'neutral', notes: st.notes?.trim() ?? '',
      createdAt: now, updatedAt: now,
    })
    addedNames.push(label)
  }

  if (factionsToAdd.length > 0 || membershipsToAdd.length > 0 || updates.length > 0 || membershipUpdates.length > 0 || stancesToAdd.length > 0 || stanceUpdates.length > 0) {
    const label = sectionImportLabel('faction', 'factions', factionsToAdd.length + stancesToAdd.length, updatedNames.length)
    await journalGroup(
      () => db.transaction('rw', db.tables, async () => {
        for (const f of factionsToAdd) await journalCreate('faction', db.factions, f)
        for (const m of membershipsToAdd) await journalCreate('factionMembership', db.factionMemberships, m)
        for (const u of updates) await journalUpdate('faction', db.factions, u.id, { ...u.patch, updatedAt: now })
        for (const u of membershipUpdates) await journalUpdate('factionMembership', db.factionMemberships, u.id, { ...u.patch, updatedAt: now })
        for (const r of stancesToAdd) await journalCreate('factionRelationship', db.factionRelationships, r)
        for (const u of stanceUpdates) await journalUpdate('factionRelationship', db.factionRelationships, u.id, { ...u.patch, updatedAt: now })
      }),
      { label },
    )
  }
  return { added: factionsToAdd.length + stancesToAdd.length, updated: updatedNames.length, skipped, addedNames, updatedNames }
}

// ── Relationships ─────────────────────────────────────────────────────────────

/**
 * How a relationship stands at one event. Relationships are snapshot-aware — they
 * evolve over the story (allies → rivals → reconciled) — so a change records the
 * state from a given event onward. Fields omitted here inherit the base
 * relationship's values.
 */
export interface SpecRelationshipChange {
  /** Event title (must already exist) where this state takes effect. */
  at: string
  label?: string
  strength?: RelationshipStrength
  sentiment?: RelationshipSentiment
  description?: string
  /** true = the relationship has ended (or not yet formed) at this event. */
  ended?: boolean
}

export interface SpecRelationship {
  a: string
  b: string
  label?: string
  strength?: RelationshipStrength
  sentiment?: RelationshipSentiment
  description?: string
  /** Per-event snapshots capturing how the relationship changes over time. */
  changes?: SpecRelationshipChange[]
  /** Family, for the family tree: which of the pair is the parent, or that they are partners. */
  family?: SpecFamily
}

/** `{ parent, kind }` or `{ partner }`, or undefined. */
function familyOf(v: unknown): SpecFamily | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const f = v as Record<string, unknown>
  const family: SpecFamily = {}
  if (typeof f.parent === 'string') family.parent = f.parent
  if (typeof f.kind === 'string') family.kind = f.kind as SpecFamily['kind']
  if (typeof f.partner === 'string') family.partner = f.partner as SpecFamily['partner']
  return Object.keys(family).length ? family : undefined
}

/** Parse and lightly validate a relationships-only spec. */
export function parseRelationshipsSpec(text: string): { relationships?: SpecRelationship[]; error?: string } {
  const { list, error } = extractArray(text, 'relationships')
  if (error) return { error }
  const relationships: SpecRelationship[] = []
  for (const raw of list!) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    if (typeof r.a !== 'string' || !r.a.trim() || typeof r.b !== 'string' || !r.b.trim()) continue
    const changes: SpecRelationshipChange[] = []
    if (Array.isArray(r.changes)) {
      for (const rc of r.changes) {
        if (!rc || typeof rc !== 'object') continue
        const c = rc as Record<string, unknown>
        if (typeof c.at !== 'string' || !c.at.trim()) continue
        changes.push({
          at: c.at,
          label: typeof c.label === 'string' ? c.label : undefined,
          strength: STRENGTHS.includes(c.strength as RelationshipStrength) ? c.strength as RelationshipStrength : undefined,
          sentiment: SENTIMENTS.includes(c.sentiment as RelationshipSentiment) ? c.sentiment as RelationshipSentiment : undefined,
          description: typeof c.description === 'string' ? c.description : undefined,
          ended: typeof c.ended === 'boolean' ? c.ended : undefined,
        })
      }
    }
    relationships.push({
      a: r.a,
      b: r.b,
      label: typeof r.label === 'string' ? r.label : undefined,
      strength: STRENGTHS.includes(r.strength as RelationshipStrength) ? r.strength as RelationshipStrength : undefined,
      sentiment: SENTIMENTS.includes(r.sentiment as RelationshipSentiment) ? r.sentiment as RelationshipSentiment : undefined,
      description: typeof r.description === 'string' ? r.description : undefined,
      changes,
      family: familyOf(r.family),
    })
  }
  if (relationships.length === 0) return { error: 'No relationships with both an "a" and "b" character were found in that JSON.' }
  return { relationships }
}

/** Unordered key for a character pair, so A–B and B–A count as the same edge. */
const pairKey = (x: string, y: string) => [x, y].sort().join('::')

function relationshipPatch(sr: SpecRelationship): Partial<Relationship> {
  const patch: Partial<Relationship> = {}
  const label = sr.label?.trim()
  if (label) patch.label = label
  if (sr.strength) patch.strength = sr.strength
  if (sr.sentiment) patch.sentiment = sr.sentiment
  const desc = sr.description?.trim()
  if (desc) patch.description = desc
  return patch
}

/** The default (base-relationship) fields a snapshot inherits when unspecified. */
interface RelBase { label: string; strength: RelationshipStrength; sentiment: RelationshipSentiment; description: string }

/**
 * Write the per-event snapshots for one relationship. Each change's `at` resolves
 * to an existing event by title; unresolved changes are dropped. Returns whether
 * any snapshot was written. Reuses (relationshipId, eventId) so re-running is
 * idempotent.
 */
async function applyRelationshipChanges(
  worldId: string,
  relationshipId: string,
  base: RelBase,
  changes: SpecRelationshipChange[] | undefined,
  eventIdByTitle: Map<string, string>,
): Promise<boolean> {
  let wrote = false
  const now = Date.now()
  for (const ch of changes ?? []) {
    const eventId = ch.at ? eventIdByTitle.get(key(ch.at)) : undefined
    if (!eventId) continue
    const data = {
      worldId, relationshipId, eventId,
      label: ch.label?.trim() || base.label,
      strength: ch.strength ?? base.strength,
      sentiment: ch.sentiment ?? base.sentiment,
      description: ch.description?.trim() ?? base.description,
      isActive: !ch.ended,
    }
    const sortKey = await computeSortKey(eventId)
    const existing = await db.relationshipSnapshots
      .where('[relationshipId+eventId]').equals([relationshipId, eventId]).first()
    if (existing) {
      await journalUpdate('relationshipSnapshot', db.relationshipSnapshots, existing.id, { ...data, sortKey, updatedAt: now })
    } else {
      const snap: RelationshipSnapshot = { id: generateId(), ...data, sortKey, createdAt: now, updatedAt: now }
      await journalCreate('relationshipSnapshot', db.relationshipSnapshots, snap)
    }
    wrote = true
  }
  return wrote
}

/**
 * Add or update relationships in a world. Endpoints match existing characters by
 * name/alias; an entry is skipped when either endpoint is unknown or both are the
 * same character. An existing pair (either order) is updated in place; a new pair
 * is created. Relationships are snapshot-aware: a change's per-event state is
 * written as a RelationshipSnapshot (its `at` references an existing event by
 * title), so the graph reflects how the bond evolves as the time cursor moves.
 */
export async function addRelationshipsToWorld(
  worldId: string,
  relationships: SpecRelationship[],
): Promise<SectionMergeResult> {
  const chars = await db.characters.where('worldId').equals(bibleOf(worldId)).toArray()
  const charIdByName = characterIdsByName(chars)
  const resolveChar = (name: string | undefined) => (name ? charIdByName.get(key(name)) ?? null : null)

  // Event title → id (first occurrence wins), for resolving change `at` refs.
  const eventIdByTitle = await eventIdsByTitle(worldId)

  const existing = await db.relationships.where('worldId').equals(bibleOf(worldId)).toArray()
  const byPair = new Map(existing.map((r) => [pairKey(r.characterAId, r.characterBId), r]))

  const now = Date.now()
  const toAdd: Relationship[] = []
  const updates: { id: string; patch: Partial<Relationship> }[] = []
  const pendingChanges: { relationshipId: string; base: RelBase; changes?: SpecRelationshipChange[] }[] = []
  const seen = new Set<string>()
  const addedNames: string[] = []
  const updatedNames: string[] = []
  let skipped = 0

  for (const sr of relationships) {
    const aId = sr.a ? charIdByName.get(key(sr.a)) : undefined
    const bId = sr.b ? charIdByName.get(key(sr.b)) : undefined
    if (!aId || !bId || aId === bId) { skipped++; continue }
    const pk = pairKey(aId, bId)
    if (seen.has(pk)) { skipped++; continue }
    seen.add(pk)
    const label = `${sr.a.trim()} ↔ ${sr.b.trim()}`

    const kinship = kinshipFor(sr.family, aId, bId, resolveChar)
    const match = byPair.get(pk)
    if (match) {
      const said = relationshipPatch(sr)
      // A family link the AI gives keeps a birth order the family tree already set.
      if (kinship) said.kinship = kinship.kind === 'parent' && match.kinship?.kind === 'parent' && match.kinship.order !== undefined
        ? { ...kinship, order: match.kinship.order } : kinship
      const patch = changedFields(match, said)
      const base: RelBase = {
        label: (patch.label ?? match.label),
        strength: (patch.strength ?? match.strength),
        sentiment: (patch.sentiment ?? match.sentiment),
        description: (patch.description ?? match.description),
      }
      const hasResolvableChange = (sr.changes ?? []).some((ch) => !!(ch.at && eventIdByTitle.has(key(ch.at))))
      if (hasResolvableChange) pendingChanges.push({ relationshipId: match.id, base, changes: sr.changes })
      if (Object.keys(patch).length) updates.push({ id: match.id, patch })
      if (Object.keys(patch).length > 0 || hasResolvableChange) updatedNames.push(label)
      else skipped++
      continue
    }

    addedNames.push(label)
    const rel: Relationship = {
      id: generateId(), worldId, characterAId: aId, characterBId: bId,
      label: sr.label?.trim() || kinshipLabel(kinship) || 'connected',
      strength: sr.strength ?? 'moderate',
      sentiment: sr.sentiment ?? 'neutral',
      description: sr.description?.trim() ?? '',
      isBidirectional: true,
      startEventId: null,
      ...(kinship ? { kinship } : {}),
      createdAt: now, updatedAt: now,
    }
    toAdd.push(rel)
    if (sr.changes && sr.changes.length > 0) {
      pendingChanges.push({
        relationshipId: rel.id,
        base: { label: rel.label, strength: rel.strength, sentiment: rel.sentiment, description: rel.description },
        changes: sr.changes,
      })
    }
  }

  if (toAdd.length > 0 || updates.length > 0 || pendingChanges.length > 0) {
    const label = sectionImportLabel('relationship', 'relationships', toAdd.length, updatedNames.length)
    await journalGroup(
      () => db.transaction('rw', db.tables, async () => {
        for (const rel of toAdd) await journalCreate('relationship', db.relationships, rel)
        for (const u of updates) await journalUpdate('relationship', db.relationships, u.id, { ...u.patch, updatedAt: now })
        for (const p of pendingChanges) await applyRelationshipChanges(worldId, p.relationshipId, p.base, p.changes, eventIdByTitle)
      }),
      { label },
    )
  }
  return { added: toAdd.length, updated: updatedNames.length, skipped, addedNames, updatedNames }
}

// ── Lore ──────────────────────────────────────────────────────────────────────

/** Parse and lightly validate a lore-only spec (categorised wiki pages). */
export function parseLoreSpec(text: string): { lore?: SpecLore[]; error?: string } {
  const { list, error } = extractArray(text, 'lore')
  if (error) return { error }
  const lore: SpecLore[] = []
  for (const raw of list!) {
    if (!raw || typeof raw !== 'object') continue
    const l = raw as Record<string, unknown>
    if (typeof l.title !== 'string' || !l.title.trim()) continue
    lore.push({
      title: l.title,
      category: typeof l.category === 'string' ? l.category : undefined,
      body: typeof l.body === 'string' ? l.body : undefined,
      tags: Array.isArray(l.tags) ? l.tags.filter((t): t is string => typeof t === 'string') : undefined,
      links: strings(l.links),
      visibleFrom: str(l.visibleFrom),
    })
  }
  if (lore.length === 0) return { error: 'No lore pages with a "title" were found in that JSON.' }
  return { lore }
}

/**
 * Add or update lore pages in a world (matched by title). Categories are matched
 * to existing ones by name and created on demand.
 */
export async function addLoreToWorld(
  worldId: string,
  lore: SpecLore[],
): Promise<SectionMergeResult> {
  const existingPages = await db.lorePages.where('worldId').equals(bibleOf(worldId)).toArray()
  const byTitle = new Map(existingPages.map((p) => [key(p.title), p]))

  const existingCats = await db.loreCategories.where('worldId').equals(bibleOf(worldId)).toArray()
  const categoryIdByName = new Map<string, string>()
  for (const c of existingCats) categoryIdByName.set(key(c.name), c.id)
  let categoryOrder = existingCats.length

  // What a page links to, by name: characters, items, places, factions.
  const link = await linkResolver(worldId).load()
  const entityFor = (name: string): string | null =>
    link('character', name) ?? link('item', name) ?? link('place', name) ?? link('faction', name)
  const linksFor = (names: string[] | undefined): string[] =>
    [...new Set((names ?? []).map(entityFor).filter((x): x is string => !!x))]
  const eventIdByTitle = await eventIdsByTitle(worldId)
  const resolveEvent = (title: string | undefined) => (title ? eventIdByTitle.get(key(title)) ?? null : null)

  const now = Date.now()
  const categoriesToAdd: LoreCategory[] = []
  const pagesToAdd: LorePage[] = []
  const updates: { id: string; patch: Partial<LorePage> }[] = []
  const seen = new Set<string>()
  const addedNames: string[] = []
  const updatedNames: string[] = []
  let skipped = 0

  /** Resolve a category name to an id, creating the category if new. */
  function categoryFor(name: string | undefined): string | null {
    if (!name?.trim()) return null
    const ck = key(name)
    let id = categoryIdByName.get(ck) ?? null
    if (!id) {
      id = generateId()
      categoryIdByName.set(ck, id)
      categoriesToAdd.push({ id, worldId, name: name.trim(), color: null, sortOrder: categoryOrder++ })
    }
    return id
  }

  for (const sl of lore) {
    const title = sl.title?.trim()
    if (!title) { skipped++; continue }
    const k = key(title)
    if (seen.has(k)) { skipped++; continue }
    seen.add(k)

    const match = byTitle.get(k)
    if (match) {
      const patch: Partial<LorePage> = {}
      const body = sl.body?.trim()
      if (body) patch.body = body
      const tags = (sl.tags ?? []).filter(Boolean)
      if (tags.length) patch.tags = tags
      if (sl.category?.trim()) patch.categoryId = categoryFor(sl.category)
      const links = linksFor(sl.links)
      if (links.some((id) => !match.linkedEntityIds.includes(id))) patch.linkedEntityIds = [...new Set([...match.linkedEntityIds, ...links])]
      const visibleFrom = resolveEvent(sl.visibleFrom)
      if (visibleFrom) patch.visibleFromEventId = visibleFrom
      const pruned = changedFields(match, patch)
      if (Object.keys(pruned).length) { updates.push({ id: match.id, patch: pruned }); updatedNames.push(title) }
      else skipped++
      continue
    }

    addedNames.push(title)
    pagesToAdd.push({
      id: generateId(), worldId, categoryId: categoryFor(sl.category),
      title,
      body: sl.body?.trim() ?? '',
      tags: (sl.tags ?? []).filter(Boolean),
      coverImageId: null,
      linkedEntityIds: linksFor(sl.links),
      visibleFromEventId: resolveEvent(sl.visibleFrom),
      createdAt: now, updatedAt: now,
    })
  }

  if (pagesToAdd.length > 0 || updates.length > 0) {
    const label = sectionImportLabel('lore page', 'lore pages', pagesToAdd.length, updatedNames.length)
    await journalGroup(
      () => db.transaction('rw', db.tables, async () => {
        if (categoriesToAdd.length > 0) await db.loreCategories.bulkAdd(categoriesToAdd)
        let pendingCatRows: RowsChange[] | undefined = categoriesToAdd.length > 0
          ? [{ table: 'loreCategories', before: [], after: categoriesToAdd as unknown as Array<{ id: string }> }]
          : undefined
        for (const page of pagesToAdd) {
          const opts = pendingCatRows ? { rows: pendingCatRows } : {}
          pendingCatRows = undefined
          await journalCreate('lorePage', db.lorePages, page, [], opts)
        }
        for (const u of updates) {
          const opts = pendingCatRows ? { rows: pendingCatRows } : {}
          pendingCatRows = undefined
          await journalUpdate('lorePage', db.lorePages, u.id, { ...u.patch, updatedAt: now }, [], opts)
        }
      }),
      { label },
    )
  }
  return { added: pagesToAdd.length, updated: updatedNames.length, skipped, addedNames, updatedNames }
}

// ── Knowledge ─────────────────────────────────────────────────────────────────

/** Parse and lightly validate a knowledge-only spec (facts + reveals). */
export function parseKnowledgeSpec(text: string): { knowledge?: SpecKnowledge[]; error?: string } {
  const { list, error } = extractArray(text, 'knowledge')
  if (error) return { error }
  const knowledge: SpecKnowledge[] = []
  for (const raw of list!) {
    if (!raw || typeof raw !== 'object') continue
    const k = raw as Record<string, unknown>
    if (typeof k.title !== 'string' || !k.title.trim()) continue
    const revealedTo: SpecReveal[] = []
    if (Array.isArray(k.revealedTo)) {
      for (const rv of k.revealedTo) {
        if (rv && typeof rv === 'object') {
          const r = rv as Record<string, unknown>
          if (typeof r.who === 'string' && r.who.trim() && typeof r.at === 'string' && r.at.trim()) {
            revealedTo.push({ who: r.who, at: r.at })
          }
        }
      }
    }
    knowledge.push({
      title: k.title,
      description: typeof k.description === 'string' ? k.description : undefined,
      tags: Array.isArray(k.tags) ? k.tags.filter((t): t is string => typeof t === 'string') : undefined,
      origin: typeof k.origin === 'string' ? k.origin : undefined,
      readerLearnsAt: typeof k.readerLearnsAt === 'string' ? k.readerLearnsAt : undefined,
      revealedTo,
      spoilerWords: strings(k.spoilerWords),
    })
  }
  if (knowledge.length === 0) return { error: 'No knowledge facts with a "title" were found in that JSON.' }
  return { knowledge }
}

/**
 * Add or update knowledge facts in a world (matched by title). `origin` /
 * `readerLearnsAt` and each reveal's `at` reference existing events BY TITLE;
 * `who` references existing characters by name/alias. Unresolved references are
 * dropped. On an existing fact, reveals are **unioned** (missing ones added).
 */
export async function addKnowledgeToWorld(
  worldId: string,
  knowledge: SpecKnowledge[],
): Promise<SectionMergeResult> {
  const existingFacts = await db.knowledgeFacts.where('worldId').equals(worldId).toArray()
  const byTitle = new Map(existingFacts.map((f) => [key(f.title), f]))

  const events = await db.events.where('worldId').equals(worldId).toArray()
  const eventIdByTitle = new Map<string, string>()
  for (const e of events) if (!eventIdByTitle.has(key(e.title))) eventIdByTitle.set(key(e.title), e.id)
  const resolveEvent = (ref: string | undefined): string | null =>
    ref ? eventIdByTitle.get(key(ref)) ?? null : null

  const chars = await db.characters.where('worldId').equals(bibleOf(worldId)).toArray()
  const charIdByName = characterIdsByName(chars)

  const allReveals = await db.knowledgeReveals.where('worldId').equals(worldId).toArray()
  const revealKeysByFact = new Map<string, Set<string>>()
  for (const r of allReveals) {
    if (!revealKeysByFact.has(r.factId)) revealKeysByFact.set(r.factId, new Set())
    revealKeysByFact.get(r.factId)!.add(`${r.characterId}::${r.eventId}`)
  }

  const now = Date.now()
  const factsToAdd: KnowledgeFact[] = []
  const revealsToAdd: KnowledgeReveal[] = []
  const updates: { id: string; patch: Partial<KnowledgeFact> }[] = []
  const seen = new Set<string>()
  const addedNames: string[] = []
  const updatedNames: string[] = []
  let skipped = 0

  /** Resolve the spec's reveals to (characterId, eventId), both required. */
  function resolveReveals(sk: SpecKnowledge): { characterId: string; eventId: string }[] {
    const out: { characterId: string; eventId: string }[] = []
    for (const rv of sk.revealedTo ?? []) {
      const characterId = rv?.who ? charIdByName.get(key(rv.who)) : undefined
      const eventId = resolveEvent(rv?.at)
      if (characterId && eventId) out.push({ characterId, eventId })
    }
    return out
  }

  for (const sk of knowledge) {
    const title = sk.title?.trim()
    if (!title) { skipped++; continue }
    const k = key(title)
    if (seen.has(k)) { skipped++; continue }
    seen.add(k)

    const match = byTitle.get(k)
    if (match) {
      const patch: Partial<KnowledgeFact> = {}
      const desc = sk.description?.trim()
      if (desc) patch.description = desc
      const tags = (sk.tags ?? []).filter(Boolean)
      if (tags.length) patch.tags = tags
      const origin = resolveEvent(sk.origin)
      if (origin) patch.originEventId = origin
      const reader = resolveEvent(sk.readerLearnsAt)
      if (reader) patch.readerLearnsAtEventId = reader
      const words = cleanWords(sk.spoilerWords)
      if (words.length) patch.spoilerWords = cleanWords([...(match.spoilerWords ?? []), ...words])
      const pruned = changedFields(match, patch)

      const existingKeys = revealKeysByFact.get(match.id) ?? new Set<string>()
      let addedReveal = false
      for (const { characterId, eventId } of resolveReveals(sk)) {
        const rk = `${characterId}::${eventId}`
        if (existingKeys.has(rk)) continue
        existingKeys.add(rk)
        addedReveal = true
        revealsToAdd.push({ id: generateId(), worldId, factId: match.id, characterId, eventId, note: '', createdAt: now, updatedAt: now })
      }
      const changed = Object.keys(pruned).length > 0 || addedReveal
      if (Object.keys(pruned).length) updates.push({ id: match.id, patch: pruned })
      if (changed) updatedNames.push(title)
      else skipped++
      continue
    }

    addedNames.push(title)
    const factId = generateId()
    const spoilerWords = cleanWords(sk.spoilerWords)
    factsToAdd.push({
      id: factId, worldId, title,
      description: sk.description?.trim() ?? '',
      tags: (sk.tags ?? []).filter(Boolean),
      readerLearnsAtEventId: resolveEvent(sk.readerLearnsAt),
      originEventId: resolveEvent(sk.origin),
      ...(spoilerWords.length ? { spoilerWords } : {}),
      createdAt: now, updatedAt: now,
    })
    for (const { characterId, eventId } of resolveReveals(sk)) {
      revealsToAdd.push({ id: generateId(), worldId, factId, characterId, eventId, note: '', createdAt: now, updatedAt: now })
    }
  }

  if (factsToAdd.length > 0 || revealsToAdd.length > 0 || updates.length > 0) {
    const label = sectionImportLabel('knowledge fact', 'knowledge facts', factsToAdd.length, updatedNames.length)
    await journalGroup(
      () => db.transaction('rw', db.tables, async () => {
        for (const fact of factsToAdd) await journalCreate('knowledgeFact', db.knowledgeFacts, fact)
        for (const reveal of revealsToAdd) await journalCreate('knowledgeReveal', db.knowledgeReveals, reveal)
        for (const u of updates) await journalUpdate('knowledgeFact', db.knowledgeFacts, u.id, { ...u.patch, updatedAt: now })
      }),
      { label },
    )
  }
  return { added: factsToAdd.length, updated: updatedNames.length, skipped, addedNames, updatedNames }
}

// ── Locations ─────────────────────────────────────────────────────────────────

/** A node in a location tree. Children nest into a sub-map of their parent. */
/** One floor/level of a place, holding the locations on that floor. */
export interface SpecLevel {
  name: string
  children?: SpecLocation[]
}

export interface SpecLocation {
  name: string
  description?: string
  /** city | town | dungeon | landmark | building | region | custom */
  type?: string
  children?: SpecLocation[]
  /** Floors of this place (a castle's dungeons, ground floor, upper floors…). */
  levels?: SpecLevel[]
  /** Custom field values, by field name. */
  fields?: Record<string, unknown>
}

const LOCATION_ICON_TYPES: LocationIconType[] = ['city', 'town', 'dungeon', 'landmark', 'building', 'region', 'custom']

/** Dimensions of the auto-created placeholder map(s), in pixels. */
/** Reused name for the auto-created root map, so re-runs extend it. */
export const LOCATIONS_MAP_NAME = 'Locations'

/**
 * Note any keys we do not understand, so the dialog can say so.
 *
 * A tree that put a floor's rooms under `levels[].locations` instead of the
 * documented `levels[].children` imported "successfully": the floors were
 * created empty, the rooms vanished, and the count line was honest about what
 * it was importing, so the only signal was noticing later that rooms were
 * missing. Assistants drift a key from a long spec often enough that silently
 * dropping one is the wrong default.
 */
function noteUnknownKeys(o: Record<string, unknown>, known: readonly string[], into: Set<string>) {
  for (const k of Object.keys(o)) if (!known.includes(k)) into.add(k)
}

const LOCATION_KEYS = ['name', 'description', 'type', 'children', 'levels', 'fields'] as const
const LEVEL_KEYS = ['name', 'children'] as const

function parseLocationNodes(list: unknown[], unknown?: Set<string>): SpecLocation[] {
  const out: SpecLocation[] = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const l = raw as Record<string, unknown>
    if (typeof l.name !== 'string' || !l.name.trim()) continue
    if (unknown) noteUnknownKeys(l, LOCATION_KEYS, unknown)
    out.push({
      name: l.name,
      description: typeof l.description === 'string' ? l.description : undefined,
      type: typeof l.type === 'string' ? l.type : undefined,
      children: Array.isArray(l.children) ? parseLocationNodes(l.children, unknown) : undefined,
      levels: Array.isArray(l.levels) ? parseLevelNodes(l.levels, unknown) : undefined,
      fields: fieldsOf(l.fields),
    })
  }
  return out
}

function parseLevelNodes(list: unknown[], unknown?: Set<string>): SpecLevel[] {
  const out: SpecLevel[] = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const l = raw as Record<string, unknown>
    if (typeof l.name !== 'string' || !l.name.trim()) continue
    if (unknown) noteUnknownKeys(l, LEVEL_KEYS, unknown)
    out.push({
      name: l.name,
      children: Array.isArray(l.children) ? parseLocationNodes(l.children, unknown) : undefined,
    })
  }
  return out
}

/**
 * Strip a stray wrapper node named after the reserved map (e.g. an AI that
 * puts every place under a single "Locations" root): promote such a node's
 * children to the top level so we never create a "Locations" location that then
 * perpetuates itself in the next prompt.
 */
function unwrapReservedRoots(nodes: SpecLocation[]): SpecLocation[] {
  const out: SpecLocation[] = []
  for (const n of nodes) {
    if (key(n.name) === key(LOCATIONS_MAP_NAME)) {
      if (n.children && n.children.length) out.push(...unwrapReservedRoots(n.children))
      // A bare "Locations" node with no children is dropped entirely.
    } else {
      out.push(n)
    }
  }
  return out
}

/** Parse and lightly validate a locations tree. */
export function parseLocationsSpec(
  text: string,
): { locations?: SpecLocation[]; error?: string; warning?: string } {
  const { list, error } = extractArray(text, 'locations')
  if (error) return { error }
  const unknown = new Set<string>()
  const locations = unwrapReservedRoots(parseLocationNodes(list!, unknown))
  if (locations.length === 0) return { error: 'No locations with a "name" were found in that JSON.' }
  return { locations, warning: unknownKeysWarning(unknown) }
}

/** Human-readable note about keys that were dropped, or undefined if none were. */
export function unknownKeysWarning(unknown: ReadonlySet<string>): string | undefined {
  if (unknown.size === 0) return undefined
  const names = [...unknown].sort().map((k) => `“${k}”`).join(', ')
  return unknown.size === 1
    ? `Ignored one field this app doesn’t recognise: ${names}. Anything under it was not imported.`
    : `Ignored ${unknown.size} fields this app doesn’t recognise: ${names}. Anything under them was not imported.`
}

/** Total number of place nodes in a location tree (children and floor locations). */
export function countLocations(nodes: SpecLocation[]): number {
  let n = 0
  for (const node of nodes) {
    n += 1 + (node.children ? countLocations(node.children) : 0)
    for (const lvl of node.levels ?? []) n += lvl.children ? countLocations(lvl.children) : 0
  }
  return n
}

/**
 * Render a world's existing location markers as an indented tree (following
 * sub-map links), so a generation prompt can tell the AI what's already there
 * and it can extend rather than repeat. Returns '' when there are none.
 */
export function formatLocationTree(
  layers: (Pick<MapLayer, 'id' | 'parentMapId'> & Partial<Pick<MapLayer, 'levelGroupId' | 'levelIndex' | 'levelLabel'>>)[],
  markers: Pick<LocationMarker, 'name' | 'mapLayerId' | 'linkedMapLayerId'>[],
): string {
  type M = Pick<LocationMarker, 'name' | 'mapLayerId' | 'linkedMapLayerId'>
  const byLayer = new Map<string, M[]>()
  for (const m of markers) {
    // Grouped by map to describe the world to an assistant; a place not on a
    // map has no group and is described without one.
    if (!m.mapLayerId) continue
    if (!byLayer.has(m.mapLayerId)) byLayer.set(m.mapLayerId, [])
    byLayer.get(m.mapLayerId)!.push(m)
  }
  const byId = new Map(layers.map((l) => [l.id, l]))
  const lines: string[] = []
  const visited = new Set<string>()
  const pad = (d: number) => '  '.repeat(d)

  function listMarkers(layerId: string, depth: number) {
    for (const m of byLayer.get(layerId) ?? []) {
      lines.push(`${pad(depth)}- ${m.name}`)
      if (m.linkedMapLayerId) walk(m.linkedMapLayerId, depth + 1)
    }
  }

  function walk(layerId: string, depth: number) {
    if (visited.has(layerId)) return
    const layer = byId.get(layerId)
    // A leveled place: show each floor as a header with its own locations nested.
    if (layer?.levelGroupId) {
      const floors = layers
        .filter((l) => l.levelGroupId === layer.levelGroupId)
        .sort((a, b) => (a.levelIndex ?? 0) - (b.levelIndex ?? 0) || a.id.localeCompare(b.id))
      for (const f of floors) visited.add(f.id)
      if (floors.length > 1) {
        for (const f of floors) {
          lines.push(`${pad(depth)}[${f.levelLabel || 'Level'}]`)
          listMarkers(f.id, depth + 1)
        }
        return
      }
      // A degenerate one-floor group reads like a normal map.
    }
    visited.add(layerId)
    listMarkers(layerId, depth)
  }

  for (const root of layers.filter((l) => l.parentMapId === null)) walk(root.id, 0)
  // List any markers on layers not reached from a root, so nothing is missed.
  for (const l of layers) if (!visited.has(l.id) && byLayer.has(l.id)) walk(l.id, 0)
  return lines.join('\n')
}

function iconTypeFor(node: SpecLocation): LocationIconType {
  const t = node.type?.trim().toLowerCase()
  if (t && LOCATION_ICON_TYPES.includes(t as LocationIconType)) return t as LocationIconType
  if (node.levels && node.levels.length > 0) return 'building' // a floored place
  return node.children && node.children.length > 0 ? 'region' : 'landmark'
}

/**
 * Grid position for the i-th of `n` markers on a `w`×`h` map, within margins.
 *
 * W19-8: the grid was a fixed 6 columns and 8 rows whatever `n` was, so three
 * places on an empty 1600×1000 canvas were dealt into the first three cells of
 * a layout built for fifty-four — 256 map px apart, which at the default fit
 * zoom is about 176 screen px. A label pill is `max(88, len × 8 + 16) + 47`
 * wide, so any name of 15 characters or more overran its column and the
 * declutterer — correctly — dropped it. On a three-marker sub-map that is one
 * name in three missing, and *The Ledger Room* rendered as a nameless 14px dot
 * on an otherwise empty canvas. The declutter was right; the spacing was not.
 *
 * The grid is shaped to the count now and markers sit at cell centres, so a
 * handful of places spread across the canvas and a single one lands in the
 * middle. Six columns is still the cap — beyond about three dozen pins a map
 * *is* crowded, and decluttering is the right answer rather than more spreading.
 *
 * `i` may run past `n` when a later import adds to a layer that was laid out
 * for fewer, so the row is clamped rather than trusted.
 */
function positionForIndex(i: number, n: number, w: number, h: number): { x: number; y: number } {
  const cols = Math.max(1, Math.min(6, Math.ceil(Math.sqrt(Math.max(1, n)))))
  const rows = Math.max(1, Math.ceil(Math.max(1, n) / cols))
  const mx = w * 0.1, my = h * 0.1
  const cw = (w - 2 * mx) / cols
  const rh = (h - 2 * my) / rows
  const col = i % cols, row = Math.floor(i / cols)
  return {
    x: Math.round(mx + (col + 0.5) * cw),
    y: Math.round(Math.min(h - my, my + (Math.min(row, rows - 1) + 0.5) * rh)),
  }
}

/** Whether `addLocationsToWorld` will need to create at least one new map layer. */
function willNeedNewLayer(
  nodes: SpecLocation[],
  rootMap: MapLayer | null,
  markerByName: ReadonlyMap<string, LocationMarker>,
  allLayers: ReadonlyArray<MapLayer>,
): boolean {
  if (!rootMap) return true
  const layerById = new Map(allLayers.map((l) => [l.id, l]))
  const floorsByGroup = new Map<string, Set<string>>()
  for (const l of allLayers) {
    if (!l.levelGroupId) continue
    if (!floorsByGroup.has(l.levelGroupId)) floorsByGroup.set(l.levelGroupId, new Set())
    floorsByGroup.get(l.levelGroupId)!.add(key(l.levelLabel))
  }
  function walk(list: SpecLocation[]): boolean {
    for (const node of list) {
      const name = node.name.trim()
      if (!name) continue
      const existing = markerByName.get(key(name))
      const hasLevels = !!(node.levels && node.levels.length > 0)
      const hasChildren = !!(node.children && node.children.length > 0)
      if (existing) {
        if (hasLevels) {
          if (!existing.linkedMapLayerId) return true
          const ground = layerById.get(existing.linkedMapLayerId)
          if (!ground?.levelGroupId) {
            if (node.levels!.length > 1) return true
          } else {
            const existingFloors = floorsByGroup.get(ground.levelGroupId) ?? new Set()
            for (let i = 1; i < node.levels!.length; i++) {
              if (!existingFloors.has(key(node.levels![i].name))) return true
            }
          }
          for (const lvl of node.levels!) {
            if (lvl.children && walk(lvl.children)) return true
          }
        } else if (hasChildren) {
          if (!existing.linkedMapLayerId) return true
          if (walk(node.children!)) return true
        }
      } else {
        if (hasLevels || hasChildren) return true
      }
    }
    return false
  }
  return walk(nodes)
}

/**
 * Add a location tree to a world. Locations are markers on an auto-created
 * "Locations" placeholder map (reused across runs); a location with children
 * gets a linked sub-map holding them, recursively.
 *
 * Markers are matched by name **globally across the whole world**, not per map:
 * a place that already exists anywhere is updated in place and its new children
 * are added under it — so re-running (or an AI that re-nests an existing place
 * under a different parent) never creates a duplicate. A place's position in the
 * tree is fixed when it's first created. `makeImage` is injectable for testing.
 */
export async function addLocationsToWorld(
  worldId: string,
  locations: SpecLocation[],
  makeImage: () => Promise<PlaceholderImage> = defaultPlaceholderImage,
): Promise<SectionMergeResult> {
  const now = Date.now()
  let added = 0, updated = 0, skipped = 0
  const addedNames: string[] = []
  const updatedNames: string[] = []
  const eventIdByTitle = await eventIdsByTitle(worldId)
  const resolveEvent = (title: string | undefined) => (title ? eventIdByTitle.get(key(title)) ?? null : null)

  // Global, world-wide index: place name → its (single) marker. First occurrence
  // wins, so a name that somehow already repeats collapses to one canonical place.
  const allMarkers = await db.locationMarkers.where('worldId').equals(bibleOf(worldId)).toArray()
  const markerByName = new Map<string, LocationMarker>()
  for (const m of allMarkers) if (!markerByName.has(key(m.name))) markerByName.set(key(m.name), m)
  const countByLayer = new Map<string, number>()
  // How full each map is, for laying new pins out. Unmapped places occupy no map.
  for (const m of allMarkers) {
    if (!m.mapLayerId) continue
    countByLayer.set(m.mapLayerId, (countByLayer.get(m.mapLayerId) ?? 0) + 1)
  }

  // Reuse an existing root "Locations" map if one is already there.
  const rootLayers = await db.mapLayers.where('worldId').equals(bibleOf(worldId)).toArray()
  let rootMap = rootLayers.find((l) => l.parentMapId === null && key(l.name) === key(LOCATIONS_MAP_NAME)) ?? null

  // Prepare the shared placeholder image before opening the Dexie write
  // transaction so canvas rendering (a non-IDB promise) never runs inside an
  // active IndexedDB transaction. Still lazy: an all-unchanged re-run never
  // renders anything.
  const preparedImage = willNeedNewLayer(locations, rootMap, markerByName, rootLayers)
    ? await makeImage()
    : null

  let sharedImageId: string | null = null
  let imageDims: { width: number; height: number } = { width: PLACEHOLDER_W, height: PLACEHOLDER_H }
  async function imageId(): Promise<string> {
    if (sharedImageId) return sharedImageId
    const img = preparedImage!
    const entry: BlobEntry = { id: generateId(), worldId: bibleOf(worldId), mimeType: img.blob.type || 'image/png', data: img.blob, createdAt: now }
    await db.blobs.add(entry)
    sharedImageId = entry.id
    imageDims = { width: img.width, height: img.height }
    return entry.id
  }

  async function createLayer(
    parentMapId: string | null,
    name: string,
    level?: { levelGroupId: string; levelIndex: number; levelLabel: string },
  ): Promise<MapLayer> {
    const id = await imageId()
    const layer: MapLayer = {
      id: generateId(), worldId, parentMapId, name,
      description: '', imageId: id,
      imageWidth: imageDims.width, imageHeight: imageDims.height,
      scalePixelsPerUnit: null, scaleUnit: null,
      levelGroupId: level?.levelGroupId ?? null,
      levelIndex: level?.levelIndex ?? 0,
      levelLabel: level?.levelLabel ?? '',
      createdAt: now, updatedAt: now,
    }
    return journalCreate('mapLayer', db.mapLayers, layer)
  }

  /** Ensure a marker has a sub-map to hold children; returns its id. */
  async function ensureSubMap(marker: LocationMarker): Promise<string> {
    if (marker.linkedMapLayerId) return marker.linkedMapLayerId
    const sub = await createLayer(marker.mapLayerId, marker.name)
    await journalUpdate('location', db.locationMarkers, marker.id, { linkedMapLayerId: sub.id, updatedAt: now })
    marker.linkedMapLayerId = sub.id
    return sub.id
  }

  /**
   * Turn a marker's sub-map into a level group and place each floor's locations.
   * The marker's sub-map is the ground floor (representative); further levels are
   * stacked above. Re-runs reuse a floor by its label instead of duplicating it.
   * Returns true if it created or changed any floor structure.
   */
  async function placeLevels(marker: LocationMarker, levels: SpecLevel[]): Promise<boolean> {
    if (levels.length === 0) return false
    let structural = false

    // Ground floor = the marker's sub-map.
    const groundId = await ensureSubMap(marker) // may create it (structural, but tracked by caller)
    const ground = (await db.mapLayers.get(groundId))!
    let groupId = ground.levelGroupId
    if (!groupId) {
      groupId = generateId()
      await journalUpdate('mapLayer', db.mapLayers, groundId, {
        levelGroupId: groupId,
        levelIndex: 0,
        levelLabel: levels[0].name.trim() || ground.levelLabel || 'Ground floor',
        updatedAt: now,
      })
      structural = true
    }

    // Existing floors, indexed by label, plus the next free index above the top.
    const groupLayers = await db.mapLayers.where('levelGroupId').equals(groupId).toArray()
    const floorByLabel = new Map<string, MapLayer>()
    for (const l of groupLayers) floorByLabel.set(key(l.levelLabel), l)
    let nextIndex = groupLayers.length ? Math.max(...groupLayers.map((l) => l.levelIndex)) + 1 : 1

    for (let i = 0; i < levels.length; i++) {
      const lvl = levels[i]
      const label = lvl.name.trim()
      let floorId: string
      if (i === 0) {
        floorId = groundId // the representative is always the first level
      } else {
        const existingFloor = floorByLabel.get(key(label))
        if (existingFloor) {
          floorId = existingFloor.id
        } else {
          const floor = await createLayer(marker.mapLayerId, marker.name, {
            levelGroupId: groupId, levelIndex: nextIndex++, levelLabel: label || `Level ${i}`,
          })
          floorByLabel.set(key(label), floor)
          floorId = floor.id
          structural = true
        }
      }
      if (lvl.children && lvl.children.length > 0) await placeNodes(lvl.children, floorId)
    }
    return structural
  }

  async function placeNodes(nodes: SpecLocation[], mapLayerId: string): Promise<void> {
    // How many pins this layer is expected to hold once these siblings land —
    // what the grid is shaped to. An over-estimate (some of `nodes` may already
    // exist elsewhere and only be updated) costs a little spread and nothing
    // else, which is the safe direction.
    const expected = (countByLayer.get(mapLayerId) ?? 0) + nodes.length
    for (const node of nodes) {
      const name = node.name.trim()
      if (!name) { skipped++; continue }
      const k = key(name)
      const existing = markerByName.get(k)

      if (existing) {
        // Update the canonical place in place, wherever it lives — never re-parent
        // or duplicate it. New children still attach under it.
        const patch: Partial<LocationMarker> = {}
        const desc = node.description?.trim()
        if (desc) patch.description = desc
        patch.iconType = iconTypeFor(node)
        const pruned = changedFields(existing, patch)
        let structural = false
        let subId = existing.linkedMapLayerId
        if (node.levels && node.levels.length > 0) {
          // Floors take over the sub-map; build/extend the level group.
          if (await placeLevels(existing, node.levels)) structural = true
          subId = existing.linkedMapLayerId
        } else if (node.children && node.children.length > 0 && !subId) {
          subId = await ensureSubMap(existing) // counts as a structural change
          structural = true
        }
        if (Object.keys(pruned).length) await journalUpdate('location', db.locationMarkers, existing.id, { ...pruned, updatedAt: now })
        const fieldsSaid = await applyAiFields(worldId, 'place', existing.id, node.fields, resolveEvent)
        if (Object.keys(pruned).length > 0 || structural || fieldsSaid) { updated++; updatedNames.push(name) }
        else skipped++
        if (!node.levels?.length && node.children && node.children.length > 0 && subId) await placeNodes(node.children, subId)
        continue
      }

      // New place — create it on the current map layer.
      const idx = countByLayer.get(mapLayerId) ?? 0
      countByLayer.set(mapLayerId, idx + 1)
      const pos = positionForIndex(idx, expected, imageDims.width, imageDims.height)
      const hasLevels = !!(node.levels && node.levels.length > 0)
      let subId: string | null = null
      if (!hasLevels && node.children && node.children.length > 0) subId = (await createLayer(mapLayerId, name)).id
      const marker: LocationMarker = {
        id: generateId(), worldId, mapLayerId,
        linkedMapLayerId: subId,
        name,
        description: node.description?.trim() ?? '',
        x: pos.x, y: pos.y,
        imageId: null,
        iconType: iconTypeFor(node),
        tags: [], factionId: null,
        createdAt: now, updatedAt: now,
      }
      await journalCreate('location', db.locationMarkers, marker)
      await applyAiFields(worldId, 'place', marker.id, node.fields, resolveEvent)
      markerByName.set(k, marker)
      added++; addedNames.push(name)
      if (hasLevels) await placeLevels(marker, node.levels!)
      else if (subId) await placeNodes(node.children!, subId)
    }
  }

  await journalGroup(
    () => db.transaction('rw', db.tables, async () => {
      if (!rootMap) rootMap = await createLayer(null, LOCATIONS_MAP_NAME)
      await placeNodes(locations, rootMap.id)
    }),
    { label: 'Imported locations' },
  )

  return { added, updated, skipped, addedNames, updatedNames }
}
