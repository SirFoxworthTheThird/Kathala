/**
 * The operation journal — the local-first foundation (see issue #115).
 *
 * Every journalled mutation writes two things in one IndexedDB transaction: the
 * record itself, and an `Operation` describing the change. The journal is what
 * makes the store replayable rather than just current, which is the
 * prerequisite for undo, for durable backup, and eventually for sync.
 *
 * Nothing here talks to a network. The journal is purely local; a world with no
 * cloud features simply accumulates operations that are pruned on a schedule.
 */

export type OperationType = 'create' | 'update' | 'delete'

/**
 * Entity groups that carry a journal — the things a writer creates, edits and
 * deletes directly, and would therefore expect to be able to undo.
 *
 * Per-event snapshot records are included: state changes at an event are as
 * much a writer's edit as anything else, and snapshots are only ever written by
 * a direct user action — the "inherit from the previous chapter" behaviour is
 * resolved at read time, so there is no bulk snapshot write to drown the
 * journal in.
 */
export type OperationEntity =
  | 'character'
  | 'characterGoal'
  | 'item'
  | 'location'
  | 'timeline'
  | 'chapter'
  | 'event'
  | 'relationship'
  | 'lorePage'
  | 'faction'
  | 'plotThread'
  | 'motif'
  | 'knowledgeFact'
  | 'characterMovement'
  | 'mapRoute'
  | 'mapRegion'
  | 'mapAnnotation'
  | 'factionMembership'
  | 'factionRelationship'
  | 'knowledgeReveal'
  | 'timelineRelationship'
  | 'crossTimelineArtifact'
  | 'characterSnapshot'
  | 'itemPlacement'
  | 'locationSnapshot'
  | 'itemSnapshot'
  | 'itemCustody'
  | 'relationshipSnapshot'
  | 'mapRegionSnapshot'
  | 'proseNote'
  | 'revisionTask'
  | 'customFieldDef'
  | 'fieldValue'
  | 'researchItem'
  | 'succession'
  | 'mapLayer'
  /** The world's own record: its name, cover, theme, calendar and settings (second plan, Part 1). */
  | 'world'

/**
 * A scene's prose before and after an act that changed it — null for none.
 *
 * Prose is not on the journal: it has its own History of revisions, and every
 * pause in typing would otherwise be an undo step. But an act that restructures
 * scenes — splitting one, joining two — moves prose between them, and undoing
 * the structure without the prose would lose text: undo a split and the second
 * half is left on a scene that no longer exists. So those acts carry the prose
 * they changed, and undo and redo put it back.
 */
export interface ProseChange {
  eventId: string
  before: string | null
  after: string | null
}

/**
 * Rows of a table outside the journal that an act took away (`before`) or put
 * in (`after`), for undo to put back and redo to take away again. An editor's
 * change accepted is the case: the prose is the act, and the change leaving
 * the list is part of it, so undoing the Accept brings both back
 * (round-trip-plan-2.md, T7.4).
 */
export interface RowsChange {
  table: string
  before: Array<{ id: string }>
  after: Array<{ id: string }>
}

export interface Operation {
  /** Stable, client-generated. Replaying the same id twice is a no-op. */
  id: string
  /**
   * Which burst this operation is, where its writer names one: a coalescing
   * write extends only an operation with the same key. The world's calendar is
   * one field, so typing a month's name and removing a month change the same
   * thing; without a key, typing straight after *Disable calendar* folded into
   * it, and one undo took both (second plan, Part 1). Absent for every writer
   * that does not name one, which coalesce as before.
   */
  coalesceKey?: string
  worldId: string
  entityType: OperationEntity
  entityId: string
  type: OperationType
  /**
   * Monotonic per world, assigned at write time. Gives a deterministic replay
   * order without depending on wall-clock timestamps, which can go backwards.
   */
  seq: number
  /** Which device produced this. Stable per browser profile. */
  deviceId: string
  /**
   * The record's `version` before this operation applied — 0 for a create.
   * Conflict *detection* is out of scope here (that's #118); this is recorded
   * now so the journal doesn't need a migration later.
   */
  baseVersion: number
  /**
   * For `create`, the whole record. For `update`, only the changed fields. For
   * `delete`, the record as it was, so the operation can be inverted.
   */
  payload: Record<string, unknown>
  /**
   * The fields an `update` touched. Kept separately from `payload` so a
   * field-level merge (#118) doesn't have to infer intent from key presence.
   */
  changedFields: string[]
  /**
   * For an `update`, the prior values of exactly `changedFields`.
   *
   * Undo needs to know what a field held *before* the edit, and the journal is
   * the only place that can still answer once the record has been overwritten.
   * Storing just the touched fields keeps this far smaller than a full
   * before-image, and makes `invertOperation` self-sufficient rather than
   * dependent on replaying from the start of a journal that may have been
   * pruned or reset by a bulk import.
   */
  previous?: Record<string, unknown>
  /**
   * Rows a `delete` removed *besides* the record itself, keyed by table name.
   *
   * Deleting a character also clears its snapshots, movements, goals, faction
   * memberships and relationships. Without these, undo would hand back a
   * hollow character and quietly drop the rest — so the cascade is recorded
   * with the deletion that caused it.
   */
  cascade?: Record<string, unknown[]>
  /**
   * Prose this act moved between scenes, restored by undo and reapplied by
   * redo. See `ProseChange`. Absent on nearly every operation.
   */
  prose?: ProseChange[]
  /** Rows outside the journal the act took away or put in: see `RowsChange`. */
  rows?: RowsChange[]
  /**
   * Operations that form one user act. A chapter reorder writes two records;
   * undo has to take back both or the ordering is left half-applied, which is
   * worse than not undoing at all.
   */
  groupId?: string
  /**
   * What a group of operations was, in words — "Joined “Rain” into “Opening”" —
   * when one act writes several records. Undo names an act by its newest
   * operation, which for a join is the update to the scene that survived: the
   * toolbar said "Edited scene “Opening” — description, date and 12 more" for
   * taking a scene away. Carried onto the undo and the redo of the act.
   */
  groupLabel?: string
  /** Set on an operation produced by undoing another — excluded from the undo stack. */
  undoOf?: string
  /** Set on an operation that has been undone — excluded from the undo stack. */
  undoneBy?: string
  /**
   * Set on an operation produced by redoing an undo.
   *
   * Unlike an undo, a redo *is* undoable: it puts a change back into the world
   * with nothing else accounting for it, so the next Ctrl+Z should take it away
   * again. That asymmetry is why this is a separate mark rather than `undoOf`.
   */
  redoOf?: string
  /** Set on an undo that has since been redone. */
  redoneBy?: string
  createdAt: number
}

/**
 * A deleted record's headstone. Unlike dropping the row, this lets a later
 * replay know the deletion happened rather than treating the absence as
 * "never existed" — which is what makes a stale device unable to resurrect it.
 */
export interface Tombstone {
  id: string
  worldId: string
  entityType: OperationEntity
  entityId: string
  /** Version the record held when deleted. */
  version: number
  deviceId: string
  deletedAt: number
}

/**
 * Fields every journalled record carries. `version` increments on each write,
 * so an operation can name the state it was based on.
 */
export interface Versioned {
  version: number
}
