/**
 * Field-level merge for two copies of the same record that were edited apart.
 *
 * A `.pwk` carries the state each side arrived at, not the steps it took to get
 * there — the operation journal is device-local and deliberately stays out of
 * the file. That asymmetry decides everything here:
 *
 * - **Scalars** cannot be merged. With no common ancestor there is no way to
 *   tell "I changed this" from "I left it alone", so a difference is a genuine
 *   conflict and the later write takes it. Every such choice is reported rather
 *   than made quietly, so a caller can show both versions.
 * - **Set-like fields** can. Adding a character to a scene's cast on one device
 *   and a different one on another are independent facts, and keeping both
 *   loses nothing. This is where the previous whole-record merge did real
 *   damage: retitling a scene on one device silently discarded a cast change
 *   made on the other, because the newer record won entire.
 *
 * Order within a set is preserved as each side had it, with the incoming side's
 * newcomers appended. Cast order carries meaning — it reads as who the scene is
 * about — so a merge must not reshuffle what someone deliberately arranged.
 */

/** Array-valued fields whose contents are a set of ids or labels, not a sequence. */
const SET_FIELDS = new Set([
  'tags',
  'aliases',
  'involvedCharacterIds',
  'mentionedCharacterIds',
  'remoteCharacterIds',
  'involvedItemIds',
  'inventoryItemIds',
  'threadIds',
  'motifIds',
  'linkedEntityIds',
])

export interface FieldConflict {
  field: string
  local: unknown
  incoming: unknown
  /** Which side the merge took, so the other can still be offered. */
  kept: 'local' | 'incoming'
}

export interface MergeResult<T> {
  record: T
  conflicts: FieldConflict[]
}

function isSetField(field: string, value: unknown): value is unknown[] {
  return SET_FIELDS.has(field) && Array.isArray(value)
}

/** Union preserving local order, then incoming's newcomers in their own order. */
function unionPreservingOrder(local: unknown[], incoming: unknown[]): unknown[] {
  const seen = new Set(local)
  return [...local, ...incoming.filter((v) => !seen.has(v))]
}

/**
 * Two values the same, however deep: a JSON round trip makes every object and
 * array a new one, so `===` called a character's unchanged list of name changes
 * "changed in both copies" on every load (UX-6-8). A field set to `undefined`
 * is the same as one absent, as JSON writes it.
 *
 * Arrays are compared in order: one that is not set-like is a sequence, and
 * reordering it is itself the edit.
 */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const other = b as unknown[]
    return a.length === other.length && a.every((v, i) => sameValue(v, other[i]))
  }
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  const kx = Object.keys(x).filter((k) => x[k] !== undefined)
  const ky = Object.keys(y).filter((k) => y[k] !== undefined)
  return kx.length === ky.length && kx.every((k) => k in y && sameValue(x[k], y[k]))
}

/**
 * Fields that say when and how often a record was written, not what it says.
 * The merged record is as new as the newer of its two, and saying so is not a
 * conflict: `version` was offered as one to decide, *Yours 1 / Theirs 2* (UX-6-8).
 */
const BOOKKEEPING = new Set(['updatedAt', 'version'])

/** Two records the same in all they say, whenever each was written. */
export function sameRecord(a: object, b: object): boolean {
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  const keys = new Set([...Object.keys(x), ...Object.keys(y)])
  for (const k of keys) if (!BOOKKEEPING.has(k) && !sameValue(x[k], y[k])) return false
  return true
}

/**
 * Who changed a record since the two copies last agreed.
 *
 * `base` is when they last did: this device's last write to the folder, or
 * a load that left it holding exactly the folder's copy
 * (`FolderBinding.baseAt`). A record this device has not written since then
 * differs because the other copy changed it; one the other copy has not
 * written since then, because this one did. Only a record both wrote is a
 * real conflict.
 *
 * Without a base — a folder never saved to from here, or a merge since — or
 * a record with no time on it, nobody can tell, and the difference is offered
 * as one.
 */
export type ChangedBy = 'local' | 'incoming' | 'both' | 'unknown'

export function changedBy(local: object, incoming: object, base?: number): ChangedBy {
  if (base === undefined) return 'unknown'
  const l = (local as { updatedAt?: unknown }).updatedAt
  const i = (incoming as { updatedAt?: unknown }).updatedAt
  if (typeof l !== 'number' || typeof i !== 'number') return 'unknown'
  if (l <= base) return 'incoming'
  if (i <= base) return 'local'
  return 'both'
}

/** Which copy wins a field both sides changed. */
export type ConflictPreference = 'newer' | 'local' | 'incoming'

/**
 * Merge `incoming` into `local`, field by field.
 *
 * `updatedAt` decides scalar conflicts unless `prefer` overrides it. A record
 * without one is treated as older than any record with one, which matches the
 * import path's existing habit of trusting incoming when it cannot tell.
 *
 * Set-like fields ignore `prefer` entirely — a union is not a choice between
 * two versions, so there is nothing for a preference to settle.
 */
export function mergeRecords<T extends { id: string }>(
  local: T,
  incoming: T,
  prefer: ConflictPreference = 'newer',
  /** Who changed it since the copies last agreed (`changedBy`): one side's change is taken whole, and is no conflict. */
  by: ChangedBy = 'unknown',
): MergeResult<T> {
  const l = local as unknown as Record<string, unknown>
  const i = incoming as unknown as Record<string, unknown>

  const localAt = typeof l.updatedAt === 'number' ? l.updatedAt : -Infinity
  const incomingAt = typeof i.updatedAt === 'number' ? i.updatedAt : -Infinity

  /*
    One side changed it, so the other still holds what both last agreed on.
    The changed side is taken whole, set fields too: a union would put back a
    tag the changed side took off, since the unchanged side still has it. No
    preference applies, because there is nothing to choose between: *Keep
    mine* over a record only the folder's copy changed would throw that change
    away and keep nothing of this device's.
  */
  if (by === 'local' || by === 'incoming') {
    const taken = by === 'local' ? l : i
    const record: Record<string, unknown> = { ...taken }
    for (const k of BOOKKEEPING) {
      const a = l[k], b = i[k]
      if (typeof a === 'number' && typeof b === 'number') record[k] = Math.max(a, b)
    }
    return { record: record as unknown as T, conflicts: [] }
  }
  // 'newer' is the default because it is the only rule available without being
  // asked. Once someone has been shown the conflicts they can say which copy
  // they trust, and that answer beats a timestamp.
  const incomingWins = prefer === 'newer' ? incomingAt >= localAt : prefer === 'incoming'

  const merged: Record<string, unknown> = { ...l }
  const conflicts: FieldConflict[] = []

  for (const field of new Set([...Object.keys(l), ...Object.keys(i)])) {
    const lv = l[field]
    const iv = i[field]

    if (!(field in i)) continue
    if (!(field in l)) { merged[field] = iv; continue }

    if (isSetField(field, lv) && isSetField(field, iv)) {
      merged[field] = unionPreservingOrder(lv, iv)
      continue
    }

    if (sameValue(lv, iv)) continue

    // Bookkeeping rather than content: the merged record is as new, and as
    // often written, as the newer of its parents, and saying so is not a conflict.
    if (BOOKKEEPING.has(field)) {
      merged[field] = typeof lv === 'number' && typeof iv === 'number' ? Math.max(lv, iv) : (iv ?? lv)
      continue
    }

    merged[field] = incomingWins ? iv : lv
    conflicts.push({
      field,
      local: lv,
      incoming: iv,
      kept: incomingWins ? 'incoming' : 'local',
    })
  }

  return { record: merged as unknown as T, conflicts }
}

/**
 * What a merge knows of when the two copies last agreed (#808).
 *
 * - `ancestor`: the last copy both held, by record id — the folder's file as
 *   this device last wrote or read it. Each field is compared with it, so who
 *   changed what is read from the records themselves, with no clock in it.
 * - `at`: when they last agreed, by this device's clock (`FolderBinding.baseAt`),
 *   for a record the ancestor does not hold, or where there is no ancestor:
 *   the older way, which compares two devices' clocks (`changedBy`).
 */
export interface MergeBase {
  at?: number
  ancestor?: ReadonlyMap<string, object>
}

/** A merge base for one table, from a time or a whole base. */
export function asBase(base: number | MergeBase | undefined): MergeBase {
  return typeof base === 'number' ? { at: base } : base ?? {}
}

/**
 * A set field merged against what both copies last held: what either side
 * added is in, what either side took out is out, in local order with the
 * incoming side's newcomers after.
 */
function mergeSetAgainst(local: unknown[], incoming: unknown[], ancestor: unknown[]): unknown[] {
  const a = new Set(ancestor), l = new Set(local), i = new Set(incoming)
  const kept = local.filter((v) => !(a.has(v) && !i.has(v)))
  const seen = new Set(kept)
  return [...kept, ...incoming.filter((v) => !seen.has(v) && !(a.has(v) && !l.has(v)))]
}

/**
 * Merge `incoming` into `local` field by field, against `ancestor`, the record
 * as both copies last held it (#808).
 *
 * A field only one copy changed is that copy's, whoever's clock says what. A
 * field both changed to the same is no conflict. Only a field both changed,
 * differently, is one, and `prefer` settles it as `mergeRecords` does. Set
 * fields are merged as sets: what either added is in, what either took out is
 * out.
 */
export function mergeAgainst<T extends { id: string }>(
  local: T,
  incoming: T,
  ancestor: object,
  prefer: ConflictPreference = 'newer',
): MergeResult<T> {
  const l = local as unknown as Record<string, unknown>
  const i = incoming as unknown as Record<string, unknown>
  const a = ancestor as Record<string, unknown>
  const localAt = typeof l.updatedAt === 'number' ? l.updatedAt : -Infinity
  const incomingAt = typeof i.updatedAt === 'number' ? i.updatedAt : -Infinity
  const incomingWins = prefer === 'newer' ? incomingAt >= localAt : prefer === 'incoming'

  const merged: Record<string, unknown> = { ...l }
  const conflicts: FieldConflict[] = []
  for (const field of new Set([...Object.keys(l), ...Object.keys(i)])) {
    const lv = l[field], iv = i[field], av = a[field]
    if (BOOKKEEPING.has(field)) {
      if (typeof lv === 'number' && typeof iv === 'number') merged[field] = Math.max(lv, iv)
      else if (lv === undefined) merged[field] = iv
      continue
    }
    if (sameValue(lv, iv)) continue
    if (!(field in l)) {
      // A field neither this record nor the ancestor has had — a default an
      // import fills in, such as a world's \`wordTarget: null\` — is taken as
      // the other copy has it: its absence here is no change.
      if (!(field in a)) { take(field, iv); continue }
      // Taken out here (#808 review): in a sparse record an absent field says
      // nothing, so putting the ancestor's value back would say it again. The
      // removal stands unless the other copy changed that field too.
      if (sameValue(iv, av)) continue
    }
    if (!(field in i) && field in l && !(field in a)) continue
    if (isSetField(field, lv) && isSetField(field, iv)) {
      merged[field] = mergeSetAgainst(lv, iv, Array.isArray(av) ? av : [])
      continue
    }
    if (field in l && sameValue(lv, av)) { take(field, iv); continue }
    if (field in i && sameValue(iv, av)) continue
    // Both changed it: an edit on each, or taken out on one and changed on the other.
    take(field, incomingWins ? iv : lv)
    conflicts.push({ field, local: lv, incoming: iv, kept: incomingWins ? 'incoming' : 'local' })
  }
  return { record: merged as unknown as T, conflicts }

  function take(field: string, value: unknown) {
    if (value === undefined) delete merged[field]
    else merged[field] = value
  }
}
