import { seenFrom } from '@/lib/seriesAppearances'
import { mendTimelineRelationship } from './timelineRelationshipShape'
import { embeddedOf, planLeave, rewrite as rewriteIds, type Rows } from '@/lib/seriesJoin'
import { db, bibleOf } from '@/db/database'
import { deleteWorld } from '@/db/hooks/useWorlds'
import type { Table } from 'dexie'
import { markJournalDiscontinuity } from '@/db/hooks/useOperations'
import type { Tombstone } from '@/types/operation'
import { applyTombstones, mergeTombstoneSets, pruneStaleTombstones } from '@/lib/mergeTombstones'
import { asBase, changedBy, mergeAgainst, mergeRecords, sameRecord, type ConflictPreference, type FieldConflict, type MergeBase } from '@/lib/mergeFields'
import type {
  CharacterGoal,
  World, MapLayer, LocationMarker, Character, Item,
  CharacterMovement, ItemPlacement, LocationSnapshot, ItemSnapshot, ItemCustody,
  Relationship, RelationshipSnapshot, Timeline, Chapter, WorldEvent, TravelMode,
  TimelineRelationship, CrossTimelineArtifact, MapRoute, MapRegion, MapRegionSnapshot,
  MapAnnotation, LoreCategory, LorePage, Faction, FactionMembership, FactionRelationship,
  KnowledgeFact, KnowledgeReveal,
  SceneText,
  PlotThread,
  ContinuitySuppression,
  WritingLog,
  WritingSprint,
  Motif,
  ProseNote,
  RevisionTask,
  CustomFieldDef,
  FieldValue,
  ResearchItem,
  Succession,
  BookDraftRecord,
  SceneRevision,
} from '@/types'
import { generateId } from '@/lib/id'
import { bookPosition } from '@/lib/bookOrder'
import { deriveWorldCustody } from '@/lib/custody'
import { sparseWorld, type PersonRecord } from '@/lib/personState'
import { canAskWhereToSave, downloadBlob } from '@/lib/download'
import { noteExported } from '@/lib/backupStanding'
import { storyOf } from '@/lib/stateEngine'
import { wordCount } from '@/lib/manuscript'
import { blobToBase64, base64ToBlob, blobManifest, isListed, type BlobFile } from '@/lib/blobSync'

/**
 * 20: notes on the prose (editorial-plan.md, R1). 21: revision tasks (R5). 22:
 * custom fields (issue #699). 23: research (issue #700). 24: successions, and
 * kinship on relationships (issue #702). 25: a synced copy lists its uploaded
 * pictures by hash and keeps them beside it (`sha256`, issue #807). A reader of
 * an earlier version would drop them, so it refuses the file instead.
 */
export const EXPORT_VERSION = 25

export interface BlobExport {
  id: string
  worldId: string
  mimeType: string
  /** Present for uploaded images. Absent for linked images (see `url`). */
  dataBase64?: string
  /** Present for linked (external-URL) images. */
  url?: string
  /**
   * A synced copy's uploaded picture, listed rather than carried: the SHA-256
   * of its bytes, kept under \`blobs/\` beside the file (issue #807,
   * \`src/lib/blobSync.ts\`). Without \`dataBase64\` the picture is not in this
   * file, and an import of the file alone keeps whatever this device has.
   */
  sha256?: string
  createdAt: number
}

type RawBlob = { id: string; worldId: string; mimeType: string; data?: Blob; url?: string; createdAt: number }

/** Serialize a stored blob to its export form — the external URL for a linked
 *  image, or base64 for uploaded binary data. */
async function blobToExport(b: RawBlob): Promise<BlobExport> {
  if (b.url) return { id: b.id, worldId: b.worldId, mimeType: b.mimeType, url: b.url, createdAt: b.createdAt }
  return { id: b.id, worldId: b.worldId, mimeType: b.mimeType, dataBase64: b.data ? await blobToBase64(b.data) : '', createdAt: b.createdAt }
}

/** Rebuild a stored blob record from its export form. */
function blobRecordFromExport(b: BlobExport): RawBlob {
  if (b.url) return { id: b.id, worldId: b.worldId, mimeType: b.mimeType, url: b.url, createdAt: b.createdAt }
  return { id: b.id, worldId: b.worldId, mimeType: b.mimeType, data: base64ToBlob(b.dataBase64 ?? '', b.mimeType), createdAt: b.createdAt }
}

export interface WorldExportFile {
  version: number
  /** 'full' = single file with blobs, 'data' = split data file (no blobs). Absent in legacy exports — treat as 'full'. */
  type?: 'full' | 'data'
  exportedAt: number
  world: World
  mapLayers: MapLayer[]
  locationMarkers: LocationMarker[]
  characters: Character[]
  items: Item[]
  /** A person's records as stored: whole before v19 of the file, each only what its scene says from it (Part B2). */
  characterSnapshots: PersonRecord[]
  characterMovements: CharacterMovement[]
  itemPlacements: ItemPlacement[]
  locationSnapshots: LocationSnapshot[]
  itemSnapshots: ItemSnapshot[]
  /** Item custody as statements (v61, Part B1). Absent in a file from before it: derived on import (`normalizeImport`). */
  itemCustody?: ItemCustody[]
  relationships: Relationship[]
  relationshipSnapshots: RelationshipSnapshot[]
  timelines: Timeline[]
  chapters: Chapter[]
  events: WorldEvent[]
  blobs: BlobExport[]
  travelModes: TravelMode[]
  timelineRelationships: TimelineRelationship[]
  crossTimelineArtifacts: CrossTimelineArtifact[]
  mapRoutes: MapRoute[]
  mapRegions: MapRegion[]
  mapRegionSnapshots: MapRegionSnapshot[]
  mapAnnotations: MapAnnotation[]
  loreCategories: LoreCategory[]
  lorePages: LorePage[]
  factions: Faction[]
  factionMemberships: FactionMembership[]
  factionRelationships: FactionRelationship[]
  knowledgeFacts?: KnowledgeFact[]
  knowledgeReveals?: KnowledgeReveal[]
  characterGoals?: CharacterGoal[]
  sceneTexts?: SceneText[]
  plotThreads?: PlotThread[]
  motifs?: Motif[]
  proseNotes?: ProseNote[]
  revisionTasks?: RevisionTask[]
  /** Custom fields (issue #699): absent from a file before them, which imports as none. */
  customFieldDefs?: CustomFieldDef[]
  fieldValues?: FieldValue[]
  /** Research (issue #700): absent from a file before it, which imports as none. */
  researchItems?: ResearchItem[]
  /** Successions (issue #702): absent from a file before it, which imports as none. */
  successions?: Succession[]
  /**
   * Named drafts of the book (R3), only where the export was asked to carry
   * them: device-local otherwise, like the journal. Each draft's gzipped
   * snapshot is base64.
   */
  bookDrafts?: Array<Omit<BookDraftRecord, 'data'> & { data: string }>
  continuitySuppressions?: ContinuitySuppression[]
  writingLogs?: WritingLog[]
  /** Finished writing sprints (issue #706, D-3): the writer's history, as the log is. */
  sprints?: WritingSprint[]
  sceneRevisions?: SceneRevision[]
  /**
   * Deletions, so a merge on another device removes what this one removed
   * instead of treating the absence as "never existed" and resurrecting it.
   * The operation journal itself stays out of the file — it is device-local
   * history — but a tombstone is world state.
   */
  tombstones?: Tombstone[]
  relationshipPositions?: Record<string, { x: number; y: number }>
  /** @deprecated v6 and earlier stored only IDs via localStorage; superseded by continuitySuppressions */
  suppressedIssueIds?: string[]
}

/** Companion file produced by exportWorldSplit — contains only the binary blobs. */
export interface WorldImagesFile {
  version: number
  type: 'images'
  worldId: string
  worldName: string
  exportedAt: number
  blobs: BlobExport[]
}


// ── Shared data-gathering ─────────────────────────────────────────────────────

interface CollectedWorldData {
  world: World
  mapLayers: MapLayer[]
  locationMarkers: LocationMarker[]
  characters: Character[]
  items: Item[]
  /** A person's records as stored: whole before v19 of the file, each only what its scene says from it (Part B2). */
  characterSnapshots: PersonRecord[]
  characterMovements: CharacterMovement[]
  itemPlacements: ItemPlacement[]
  locationSnapshots: LocationSnapshot[]
  itemSnapshots: ItemSnapshot[]
  itemCustody: ItemCustody[]
  relationships: Relationship[]
  relationshipSnapshots: RelationshipSnapshot[]
  timelines: Timeline[]
  chapters: Chapter[]
  events: WorldEvent[]
  rawBlobs: RawBlob[]
  travelModes: TravelMode[]
  timelineRelationships: TimelineRelationship[]
  crossTimelineArtifacts: CrossTimelineArtifact[]
  mapRoutes: MapRoute[]
  mapRegions: MapRegion[]
  mapRegionSnapshots: MapRegionSnapshot[]
  mapAnnotations: MapAnnotation[]
  loreCategories: LoreCategory[]
  lorePages: LorePage[]
  factions: Faction[]
  factionMemberships: FactionMembership[]
  factionRelationships: FactionRelationship[]
  knowledgeFacts: KnowledgeFact[]
  knowledgeReveals: KnowledgeReveal[]
  characterGoals: CharacterGoal[]
  sceneTexts: SceneText[]
  plotThreads: PlotThread[]
  motifs: Motif[]
  proseNotes: ProseNote[]
  revisionTasks: RevisionTask[]
  customFieldDefs: CustomFieldDef[]
  fieldValues: FieldValue[]
  researchItems: ResearchItem[]
  successions: Succession[]
  continuitySuppressions: ContinuitySuppression[]
  writingLogs: WritingLog[]
  sprints: WritingSprint[]
  sceneRevisions: SceneRevision[]
  tombstones: Tombstone[]
}

export type { CollectedWorldData }

/**
 * A world's rows for a file. A book of a series goes out on its own unless
 * \`asStored\`, as a part of its series' file (\`exportSeries\`): then its rows, its
 * series and its place in it are kept as they are stored.
 */
export async function collectWorldData(worldId: string, options: { asStored?: boolean } = {}): Promise<CollectedWorldData> {
  const [
    world,
    mapLayers,
    locationMarkers,
    characters,
    items,
    characterSnapshots,
    characterMovements,
    itemPlacements,
    locationSnapshots,
    itemSnapshots,
    itemCustody,
    relationships,
    relationshipSnapshots,
    timelines,
    chapters,
    events,
    rawBlobs,
    travelModes,
    timelineRelationships,
    crossTimelineArtifacts,
    mapRoutes,
    mapRegions,
    mapRegionSnapshots,
    mapAnnotations,
    loreCategories,
    lorePages,
    factions,
    factionMemberships,
    factionRelationships,
    knowledgeFacts,
    knowledgeReveals,
    characterGoals,
    sceneTexts,
    plotThreads,
    motifs,
    proseNotes,
    revisionTasks,
    customFieldDefs,
    fieldValues,
    researchItems,
    successions,
    continuitySuppressions,
    writingLogs,
    sprints,
    sceneRevisions,
    tombstones,
  ] = await Promise.all([
    db.worlds.get(worldId),
    db.mapLayers.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.locationMarkers.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.characters.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.items.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.characterSnapshots.where('worldId').equals(worldId).toArray(),
    db.characterMovements.where('worldId').equals(worldId).toArray(),
    db.itemPlacements.where('worldId').equals(worldId).toArray(),
    db.locationSnapshots.where('worldId').equals(worldId).toArray(),
    db.itemSnapshots.where('worldId').equals(worldId).toArray(),
    db.itemCustody.where('worldId').equals(worldId).toArray(),
    db.relationships.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.relationshipSnapshots.where('worldId').equals(worldId).toArray(),
    db.timelines.where('worldId').equals(worldId).toArray(),
    db.chapters.where('worldId').equals(worldId).toArray(),
    db.events.where('worldId').equals(worldId).toArray(),
    db.blobs.where('worldId').anyOf([...new Set([worldId, bibleOf(worldId)])]).toArray(),
    db.travelModes.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.timelineRelationships.where('worldId').equals(worldId).toArray(),
    db.crossTimelineArtifacts.where('worldId').equals(worldId).toArray(),
    db.mapRoutes.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.mapRegions.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.mapRegionSnapshots.where('worldId').equals(worldId).toArray(),
    db.mapAnnotations.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.loreCategories.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.lorePages.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.factions.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.factionMemberships.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.factionRelationships.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.knowledgeFacts.where('worldId').equals(worldId).toArray(),
    db.knowledgeReveals.where('worldId').equals(worldId).toArray(),
    db.characterGoals.where('worldId').equals(worldId).toArray(),
    db.sceneTexts.where('worldId').equals(worldId).toArray(),
    db.plotThreads.where('worldId').equals(worldId).toArray(),
    db.motifs.where('worldId').equals(worldId).toArray(),
    db.proseNotes.where('worldId').equals(worldId).toArray(),
    db.revisionTasks.where('worldId').equals(worldId).toArray(),
    db.customFieldDefs.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.fieldValues.where('worldId').equals(worldId).toArray(),
    db.researchItems.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.successions.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.continuitySuppressions.where('worldId').equals(worldId).toArray(),
    db.writingLogs.where('worldId').equals(worldId).toArray(),
    // Finished only (D-3): a sprint never arrives running on another device.
    db.sprints.where('worldId').equals(worldId).filter((s) => s.endedAt !== null).toArray(),
    db.sceneRevisions.where('worldId').equals(worldId).toArray(),
    db.tombstones.where('worldId').anyOf([...new Set([worldId, bibleOf(worldId)])]).toArray(),
  ])

  if (!world) throw new Error('World not found')
  /*
    A book of a series goes out on its own (issue #698): its bible's rows, its
    images and the bible's tombstones carried under the book's own id, and no
    series named. A series goes out whole by its own export, not by one book's.
  */
  const inSeries = bibleOf(worldId) !== worldId && !options.asStored
  /*
    And without what is kept to another book of the series (part 4, *in this
    book only*), or a relationship or membership that reaches one: the file is
    this book, and the mark means nothing outside the series, so it is dropped.
  */
  const kept = new Set([...characters, ...items, ...locationMarkers].filter((r) => seenFrom([r], worldId).length === 0).map((r) => r.id))
  // A row that names one, by any field: the row itself by its \`id\`, a relationship by an end.
  const reaches = (r: object) => Object.values(r).some((v) => typeof v === 'string' && kept.has(v))
  const own = <T extends { worldId: string }>(rows: T[]): T[] => {
    if (!inSeries) return rows
    return rows
      .filter((r) => !reaches(r))
      .map((r) => {
        const { onlyInBook, ...rest } = r as T & { onlyInBook?: string | null }
        void onlyInBook
        return { ...rest, worldId } as T
      })
  }
  const { seriesId: _seriesId, seriesIndex: _seriesIndex, ...standalone } = world
  void _seriesId; void _seriesIndex
  const alone = options.asStored ? world : standalone

  return {
    world: alone,
    mapLayers: own(mapLayers),
    locationMarkers: own(locationMarkers),
    characters: own(characters),
    items: own(items),
    characterSnapshots,
    characterMovements,
    itemPlacements,
    locationSnapshots,
    itemSnapshots,
    itemCustody,
    relationships: own(relationships),
    relationshipSnapshots,
    timelines,
    chapters,
    events,
    rawBlobs: own(rawBlobs as RawBlob[]),
    travelModes: own(travelModes),
    timelineRelationships,
    crossTimelineArtifacts,
    mapRoutes: own(mapRoutes),
    mapRegions: own(mapRegions),
    mapRegionSnapshots,
    mapAnnotations: own(mapAnnotations),
    loreCategories: own(loreCategories),
    lorePages: own(lorePages),
    factions: own(factions),
    factionMemberships: own(factionMemberships),
    factionRelationships: own(factionRelationships),
    knowledgeFacts,
    knowledgeReveals,
    characterGoals,
    sceneTexts,
    plotThreads,
    motifs,
    proseNotes,
    revisionTasks,
    customFieldDefs: own(customFieldDefs),
    // A value on something kept to another book goes with it: the file does not have it.
    fieldValues: inSeries ? fieldValues.filter((v) => !kept.has(v.entityId)) : fieldValues,
    researchItems: own(researchItems),
    successions: own(successions),
    continuitySuppressions,
    writingLogs,
    sprints,
    sceneRevisions,
    tombstones: own(tombstones),
  }
}

function readLocalStorageExtras(worldId: string): {
  relationshipPositions?: Record<string, { x: number; y: number }>
} {
  let relationshipPositions: Record<string, { x: number; y: number }> | undefined
  try {
    const raw = localStorage.getItem(`wb-rel-pos-${worldId}`)
    if (raw) relationshipPositions = JSON.parse(raw)
  } catch { /* ignore */ }

  return { relationshipPositions }
}

// ── Streaming export ──────────────────────────────────────────────────────────

/**
 * Write a JSON file where all blobs are streamed one-at-a-time rather than
 * loaded into memory simultaneously.
 *
 * Uses the File System Access API (showSaveFilePicker) when available
 * (Chrome/Edge/Electron).  Falls back to sequential in-memory accumulation +
 * triggerDownload on Firefox and other browsers.
 *
 * headerObj must NOT include a `blobs` key — blobs are appended via streaming.
 */
async function writeJsonWithBlobs(
  headerObj: Record<string, unknown>,
  rawBlobs: RawBlob[],
  filename: string,
  onProgress?: (done: number, total: number) => void,
): Promise<boolean> {
  // Build a JSON envelope with a string placeholder for the blobs array, then
  // split the string at the placeholder so we can stream blob entries in between.
  const PLACEHOLDER = '"__BLOBS_PLACEHOLDER__"'
  const envelope = JSON.stringify({ ...headerObj, blobs: '__BLOBS_PLACEHOLDER__' })
  const splitIdx = envelope.indexOf(PLACEHOLDER)
  const prefix = envelope.slice(0, splitIdx) + '['
  const suffix = ']' + envelope.slice(splitIdx + PLACEHOLDER.length)

  const total = rawBlobs.length
  onProgress?.(0, total)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const picker = canAskWhereToSave() ? (window as any).showSaveFilePicker as ((...a: any[]) => Promise<any>) : undefined

  if (picker) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let writable: any
    try {
      const handle = await picker({
        suggestedName: filename,
        types: [{ description: 'Kathala Export', accept: { 'application/json': ['.pwk', '.pwb'] } }],
      })
      writable = await handle.createWritable()
      await writable.write(prefix)
      for (let i = 0; i < rawBlobs.length; i++) {
        const b = rawBlobs[i]
        const entry = await blobToExport(b)
        await writable.write((i > 0 ? ',' : '') + JSON.stringify(entry))
        onProgress?.(i + 1, total)
      }
      await writable.write(suffix)
      await writable.close()
      return true
    } catch (err) {
      if (writable) { try { await writable.close() } catch { /* ignore */ } }
      // User cancelled — silent exit, and nothing was saved
      if ((err as { name?: string }).name === 'AbortError') return false
      // Other picker error — fall through to in-memory fallback
    }
  }

  // Fallback: sequential in-memory accumulation (Firefox, Safari, old browsers)
  const parts: string[] = [prefix]
  for (let i = 0; i < rawBlobs.length; i++) {
    const b = rawBlobs[i]
    const entry = await blobToExport(b)
    parts.push((i > 0 ? ',' : '') + JSON.stringify(entry))
    onProgress?.(i + 1, total)
  }
  parts.push(suffix)
  triggerDownload(parts.join(''), filename)
  return true
}

// ── Export functions ──────────────────────────────────────────────────────────

/** A draft's bytes as text, for a JSON file, and back. */
function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
function fromBase64(text: string): Uint8Array {
  const s = atob(text)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

/** A world's drafts as a file carries them (R3). */
export async function draftsForExport(worldId: string): Promise<NonNullable<WorldExportFile['bookDrafts']>> {
  return (await db.bookDrafts.where('worldId').equals(worldId).toArray()).map((d) => ({ ...d, data: toBase64(d.data) }))
}

/** A world's collected rows as the body of its file, without its images (they are streamed after). */
function fileOf(d: CollectedWorldData): Record<string, unknown> {
  return {
    version: EXPORT_VERSION,
    type: 'full',
    exportedAt: Date.now(),
    world: d.world,
    mapLayers: d.mapLayers,
    locationMarkers: d.locationMarkers,
    characters: d.characters,
    items: d.items,
    characterSnapshots: d.characterSnapshots,
    characterMovements: d.characterMovements,
    itemPlacements: d.itemPlacements,
    locationSnapshots: d.locationSnapshots,
    itemSnapshots: d.itemSnapshots,
    itemCustody: d.itemCustody,
    relationships: d.relationships,
    relationshipSnapshots: d.relationshipSnapshots,
    timelines: d.timelines,
    chapters: d.chapters,
    events: d.events,
    travelModes: d.travelModes,
    timelineRelationships: d.timelineRelationships,
    crossTimelineArtifacts: d.crossTimelineArtifacts,
    mapRoutes: d.mapRoutes,
    mapRegions: d.mapRegions,
    mapRegionSnapshots: d.mapRegionSnapshots,
    mapAnnotations: d.mapAnnotations,
    loreCategories: d.loreCategories,
    lorePages: d.lorePages,
    factions: d.factions,
    factionMemberships: d.factionMemberships,
    factionRelationships: d.factionRelationships,
    knowledgeFacts: d.knowledgeFacts,
    knowledgeReveals: d.knowledgeReveals,
    characterGoals: d.characterGoals,
    sceneTexts: d.sceneTexts,
    plotThreads: d.plotThreads,
    motifs: d.motifs,
    proseNotes: d.proseNotes,
    revisionTasks: d.revisionTasks,
    customFieldDefs: d.customFieldDefs,
    fieldValues: d.fieldValues,
    researchItems: d.researchItems,
    successions: d.successions,
    continuitySuppressions: d.continuitySuppressions,
    writingLogs: d.writingLogs,
    sprints: d.sprints,
    sceneRevisions: d.sceneRevisions,
    tombstones: d.tombstones,
  }
}

export async function exportWorld(
  worldId: string,
  onProgress?: (done: number, total: number) => void,
  /**
   * `includeDrafts`: carry the book's named drafts too (R3). They stay on the device otherwise.
   * `withoutResearchFiles`: leave research files out (issue #700, D-3); their items travel without them.
   */
  options: { includeDrafts?: boolean; withoutResearchFiles?: boolean } = {},
): Promise<void> {
  const d = withoutResearchFiles(await collectWorldData(worldId), !!options.withoutResearchFiles)
  const extras = readLocalStorageExtras(worldId)
  const headerObj: Record<string, unknown> = {
    ...(options.includeDrafts ? { bookDrafts: await draftsForExport(worldId) } : {}),
    ...fileOf(d),
    ...extras,
  }
  const filename = `${d.world.name.replace(/[^a-z0-9]/gi, '_')}.pwk`
  // A copy saved is a copy the backup chip can speak of (T13, S3); a save cancelled is not.
  if (await writeJsonWithBlobs(headerObj, d.rawBlobs, filename, onProgress)) noteExported(worldId)
}

function triggerDownload(json: string, filename: string): void {
  downloadBlob(new Blob([json], { type: 'application/json' }), filename)
}

/**
 * Export a world as two separate files:
 *  - `WorldName.pwk`  — all story data, no images (fast to open/share)
 *  - `WorldName.pwb`  — binary blobs only (maps, portraits, etc.)
 *
 * Both files are needed for a complete round-trip import.
 * The images file can also be imported independently to restore images
 * for an already-imported world.
 */
export async function exportWorldSplit(
  worldId: string,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const d = await collectWorldData(worldId)
  const extras = readLocalStorageExtras(worldId)
  const safeName = d.world.name.replace(/[^a-z0-9]/gi, '_')
  const exportedAt = Date.now()

  // ── File 1: data (no blobs) — immediate download ─────────────────────────
  const dataFile: WorldExportFile = {
    version: EXPORT_VERSION,
    type: 'data',
    exportedAt,
    world: d.world,
    mapLayers: d.mapLayers,
    locationMarkers: d.locationMarkers,
    characters: d.characters,
    items: d.items,
    characterSnapshots: d.characterSnapshots,
    characterMovements: d.characterMovements,
    itemPlacements: d.itemPlacements,
    locationSnapshots: d.locationSnapshots,
    itemSnapshots: d.itemSnapshots,
    itemCustody: d.itemCustody,
    relationships: d.relationships,
    relationshipSnapshots: d.relationshipSnapshots,
    timelines: d.timelines,
    chapters: d.chapters,
    events: d.events,
    blobs: [],
    travelModes: d.travelModes,
    timelineRelationships: d.timelineRelationships,
    crossTimelineArtifacts: d.crossTimelineArtifacts,
    mapRoutes: d.mapRoutes,
    mapRegions: d.mapRegions,
    mapRegionSnapshots: d.mapRegionSnapshots,
    mapAnnotations: d.mapAnnotations,
    loreCategories: d.loreCategories,
    lorePages: d.lorePages,
    factions: d.factions,
    factionMemberships: d.factionMemberships,
    factionRelationships: d.factionRelationships,
    knowledgeFacts: d.knowledgeFacts,
    knowledgeReveals: d.knowledgeReveals,
    characterGoals: d.characterGoals,
    sceneTexts: d.sceneTexts,
    plotThreads: d.plotThreads,
    motifs: d.motifs,
    proseNotes: d.proseNotes,
    revisionTasks: d.revisionTasks,
    customFieldDefs: d.customFieldDefs,
    fieldValues: d.fieldValues,
    researchItems: d.researchItems,
    successions: d.successions,
    continuitySuppressions: d.continuitySuppressions,
    writingLogs: d.writingLogs,
    sprints: d.sprints,
    sceneRevisions: d.sceneRevisions,
    tombstones: d.tombstones,
    ...extras,
  }
  triggerDownload(JSON.stringify(dataFile), `${safeName}.pwk`)
  noteExported(worldId)

  // ── File 2: images — streamed via File System Access API when available ───
  const imagesHeader: Record<string, unknown> = {
    version: EXPORT_VERSION,
    type: 'images',
    worldId,
    worldName: d.world.name,
    exportedAt,
  }
  await writeJsonWithBlobs(imagesHeader, d.rawBlobs, `${safeName}.pwb`, onProgress)
}

/**
 * Serialize a world to a JSON string for cloud sync.
 * Blobs are converted in-memory sequentially to keep peak memory bounded.
 */
/**
 * A world's rows with its research files left out, where asked (issue #700,
 * D-3): the items keep naming their files, which stay on the device they are
 * on.
 */
function withoutResearchFiles(d: CollectedWorldData, leave: boolean): CollectedWorldData {
  if (!leave) return d
  const research = new Set(d.researchItems.map((r) => r.blobId).filter((id): id is string => !!id))
  return { ...d, rawBlobs: d.rawBlobs.filter((b) => !research.has(b.id)) }
}

/** The world as one string, as a backup is written; `withoutResearchFiles` as `exportWorld`'s. */
export async function serializeWorldForSync(worldId: string, options: { withoutResearchFiles?: boolean } = {}): Promise<string> {
  const d = withoutResearchFiles(await collectWorldData(worldId), !!options.withoutResearchFiles)
  const extras = readLocalStorageExtras(worldId)
  const blobs: BlobExport[] = []
  for (const b of d.rawBlobs) {
    blobs.push(await blobToExport(b))
  }
  const exportData: WorldExportFile = {
    version: EXPORT_VERSION,
    type: 'full',
    exportedAt: Date.now(),
    world: d.world,
    mapLayers: d.mapLayers,
    locationMarkers: d.locationMarkers,
    characters: d.characters,
    items: d.items,
    characterSnapshots: d.characterSnapshots,
    characterMovements: d.characterMovements,
    itemPlacements: d.itemPlacements,
    locationSnapshots: d.locationSnapshots,
    itemSnapshots: d.itemSnapshots,
    itemCustody: d.itemCustody,
    relationships: d.relationships,
    relationshipSnapshots: d.relationshipSnapshots,
    timelines: d.timelines,
    chapters: d.chapters,
    events: d.events,
    blobs,
    travelModes: d.travelModes,
    timelineRelationships: d.timelineRelationships,
    crossTimelineArtifacts: d.crossTimelineArtifacts,
    mapRoutes: d.mapRoutes,
    mapRegions: d.mapRegions,
    mapRegionSnapshots: d.mapRegionSnapshots,
    mapAnnotations: d.mapAnnotations,
    loreCategories: d.loreCategories,
    lorePages: d.lorePages,
    factions: d.factions,
    factionMemberships: d.factionMemberships,
    factionRelationships: d.factionRelationships,
    knowledgeFacts: d.knowledgeFacts,
    knowledgeReveals: d.knowledgeReveals,
    characterGoals: d.characterGoals,
    sceneTexts: d.sceneTexts,
    plotThreads: d.plotThreads,
    motifs: d.motifs,
    proseNotes: d.proseNotes,
    revisionTasks: d.revisionTasks,
    customFieldDefs: d.customFieldDefs,
    fieldValues: d.fieldValues,
    researchItems: d.researchItems,
    successions: d.successions,
    continuitySuppressions: d.continuitySuppressions,
    writingLogs: d.writingLogs,
    sprints: d.sprints,
    sceneRevisions: d.sceneRevisions,
    tombstones: d.tombstones,
    ...extras,
  }
  return JSON.stringify(exportData)
}

/** A synced copy (issue #807): its text, listing its uploaded pictures, and the pictures to keep beside it by hash. */
export interface SyncFiles {
  json: string
  files: Map<string, BlobFile>
}

/** The world as a synced place keeps it: \`serializeWorldForSync\`'s file, its uploaded pictures listed by hash. */
export async function serializeWorldForRemoteSync(worldId: string): Promise<SyncFiles> {
  const d = await collectWorldData(worldId)
  const { entries, files } = await blobManifest(d.rawBlobs)
  return { json: JSON.stringify({ ...fileOf(d), blobs: entries, ...readLocalStorageExtras(worldId) }), files }
}

/**
 * Import only the images companion file (`.pwb`) for an already-imported world.
 * Safe to run multiple times — uses bulkPut so existing blobs are overwritten.
 */
export async function importWorldImages(file: File): Promise<string> {
  const text = await file.text()
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error('Invalid file: could not parse JSON') }

  if (typeof data !== 'object' || data === null) throw new Error('Invalid images file')
  const d = data as Record<string, unknown>
  if (d.type !== 'images') throw new Error('Not an images export file (.pwb)')
  if (typeof d.worldId !== 'string') throw new Error('Invalid images file: missing worldId')
  if (!Array.isArray(d.blobs)) throw new Error('Invalid images file: missing blobs array')

  const worldId = d.worldId as string
  const world = await db.worlds.get(worldId)
  if (!world) throw new Error('World not found — import the data file (.pwk) first.')

  const blobs = d.blobs as BlobExport[]
  await db.transaction('rw', [db.blobs], async () => {
    for (const b of blobs) {
      await db.blobs.put(blobRecordFromExport(b))
    }
  })

  return worldId
}

function validateImport(data: unknown): asserts data is WorldExportFile {
  if (typeof data !== 'object' || data === null) throw new Error('Invalid file: not an object')
  const d = data as Record<string, unknown>
  if (typeof d.version !== 'number') throw new Error('Invalid file: missing version')
  if (d.version < 1 || d.version > EXPORT_VERSION) throw new Error(`Unsupported export version: ${d.version}`)
  // v3 added sortKey to snapshots; v1/v2 files are backfilled in normalizeImport
  if (typeof d.world !== 'object' || d.world === null) throw new Error('Invalid file: missing world')
  const world = d.world as Record<string, unknown>
  if (typeof world.id !== 'string' || typeof world.name !== 'string') throw new Error('Invalid file: world missing id or name')
  const arrayFields = ['mapLayers', 'locationMarkers', 'characters', 'items', 'characterSnapshots', 'relationships', 'timelines', 'chapters', 'events', 'blobs'] as const
  for (const field of arrayFields) {
    if (!Array.isArray(d[field])) throw new Error(`Invalid file: ${field} is not an array`)
  }
  // characterMovements added in a later version; default to empty array if absent
  if (d.characterMovements !== undefined && !Array.isArray(d.characterMovements)) {
    throw new Error('Invalid file: characterMovements is not an array')
  }
  if (!d.characterMovements) (d as Record<string, unknown>).characterMovements = []
  if (d.itemPlacements !== undefined && !Array.isArray(d.itemPlacements)) {
    throw new Error('Invalid file: itemPlacements is not an array')
  }
  if (!d.itemPlacements) (d as Record<string, unknown>).itemPlacements = []
  if (d.relationshipSnapshots !== undefined && !Array.isArray(d.relationshipSnapshots)) {
    throw new Error('Invalid file: relationshipSnapshots is not an array')
  }
  if (!d.relationshipSnapshots) (d as Record<string, unknown>).relationshipSnapshots = []
  if (d.locationSnapshots !== undefined && !Array.isArray(d.locationSnapshots)) {
    throw new Error('Invalid file: locationSnapshots is not an array')
  }
  if (!d.locationSnapshots) (d as Record<string, unknown>).locationSnapshots = []
  if (d.itemSnapshots !== undefined && !Array.isArray(d.itemSnapshots)) {
    throw new Error('Invalid file: itemSnapshots is not an array')
  }
  if (!d.itemSnapshots) (d as Record<string, unknown>).itemSnapshots = []
  // Absent is a file from before v61, and is derived on import; present, it must be a list.
  if (d.itemCustody !== undefined && !Array.isArray(d.itemCustody)) {
    throw new Error('Invalid file: itemCustody is not an array')
  }
  if (d.travelModes !== undefined && !Array.isArray(d.travelModes)) {
    throw new Error('Invalid file: travelModes is not an array')
  }
  if (!d.travelModes) (d as Record<string, unknown>).travelModes = []
  if (d.timelineRelationships !== undefined && !Array.isArray(d.timelineRelationships)) {
    throw new Error('Invalid file: timelineRelationships is not an array')
  }
  if (!d.timelineRelationships) (d as Record<string, unknown>).timelineRelationships = []
  if (d.crossTimelineArtifacts !== undefined && !Array.isArray(d.crossTimelineArtifacts)) {
    throw new Error('Invalid file: crossTimelineArtifacts is not an array')
  }
  if (!d.crossTimelineArtifacts) (d as Record<string, unknown>).crossTimelineArtifacts = []
  if (d.mapRoutes !== undefined && !Array.isArray(d.mapRoutes)) {
    throw new Error('Invalid file: mapRoutes is not an array')
  }
  if (!d.mapRoutes) (d as Record<string, unknown>).mapRoutes = []
  if (d.mapRegions !== undefined && !Array.isArray(d.mapRegions)) {
    throw new Error('Invalid file: mapRegions is not an array')
  }
  if (!d.mapRegions) (d as Record<string, unknown>).mapRegions = []
  if (d.mapRegionSnapshots !== undefined && !Array.isArray(d.mapRegionSnapshots)) {
    throw new Error('Invalid file: mapRegionSnapshots is not an array')
  }
  if (!d.mapRegionSnapshots) (d as Record<string, unknown>).mapRegionSnapshots = []
  if (d.mapAnnotations !== undefined && !Array.isArray(d.mapAnnotations)) {
    throw new Error('Invalid file: mapAnnotations is not an array')
  }
  if (!d.mapAnnotations) (d as Record<string, unknown>).mapAnnotations = []
  if (d.loreCategories !== undefined && !Array.isArray(d.loreCategories)) {
    throw new Error('Invalid file: loreCategories is not an array')
  }
  if (!d.loreCategories) (d as Record<string, unknown>).loreCategories = []
  if (d.lorePages !== undefined && !Array.isArray(d.lorePages)) {
    throw new Error('Invalid file: lorePages is not an array')
  }
  if (!d.lorePages) (d as Record<string, unknown>).lorePages = []
  if (d.factions !== undefined && !Array.isArray(d.factions)) {
    throw new Error('Invalid file: factions is not an array')
  }
  if (!d.factions) (d as Record<string, unknown>).factions = []
  if (d.factionMemberships !== undefined && !Array.isArray(d.factionMemberships)) {
    throw new Error('Invalid file: factionMemberships is not an array')
  }
  if (!d.factionMemberships) (d as Record<string, unknown>).factionMemberships = []
  if (d.factionRelationships !== undefined && !Array.isArray(d.factionRelationships)) {
    throw new Error('Invalid file: factionRelationships is not an array')
  }
  if (!d.factionRelationships) (d as Record<string, unknown>).factionRelationships = []
  if (d.knowledgeFacts !== undefined && !Array.isArray(d.knowledgeFacts)) {
    throw new Error('Invalid file: knowledgeFacts is not an array')
  }
  if (!d.knowledgeFacts) (d as Record<string, unknown>).knowledgeFacts = []
  if (d.knowledgeReveals !== undefined && !Array.isArray(d.knowledgeReveals)) {
    throw new Error('Invalid file: knowledgeReveals is not an array')
  }
  if (!d.knowledgeReveals) (d as Record<string, unknown>).knowledgeReveals = []
  if (d.characterGoals !== undefined && !Array.isArray(d.characterGoals)) {
    throw new Error('Invalid file: characterGoals is not an array')
  }
  if (!d.characterGoals) (d as Record<string, unknown>).characterGoals = []
  if (d.tombstones !== undefined && !Array.isArray(d.tombstones)) {
    throw new Error('Invalid file: tombstones is not an array')
  }
  if (!d.tombstones) (d as Record<string, unknown>).tombstones = []
  if (d.sceneTexts !== undefined && !Array.isArray(d.sceneTexts)) {
    throw new Error('Invalid file: sceneTexts is not an array')
  }
  if (!d.sceneTexts) (d as Record<string, unknown>).sceneTexts = []
  if (d.plotThreads !== undefined && !Array.isArray(d.plotThreads)) {
    throw new Error('Invalid file: plotThreads is not an array')
  }
  if (!d.plotThreads) (d as Record<string, unknown>).plotThreads = []
  if (d.motifs !== undefined && !Array.isArray(d.motifs)) {
    throw new Error('Invalid file: motifs is not an array')
  }
  if (!d.motifs) (d as Record<string, unknown>).motifs = []
  if (d.proseNotes !== undefined && !Array.isArray(d.proseNotes)) {
    throw new Error('Invalid file: proseNotes is not an array')
  }
  if (!d.proseNotes) (d as Record<string, unknown>).proseNotes = []
  if (d.revisionTasks !== undefined && !Array.isArray(d.revisionTasks)) {
    throw new Error('Invalid file: revisionTasks is not an array')
  }
  if (!d.revisionTasks) (d as Record<string, unknown>).revisionTasks = []
  for (const key of ['customFieldDefs', 'fieldValues', 'researchItems', 'successions'] as const) {
    if (d[key] !== undefined && !Array.isArray(d[key])) throw new Error(`Invalid file: ${key} is not an array`)
    if (!d[key]) (d as Record<string, unknown>)[key] = []
  }
  if (d.bookDrafts !== undefined && !Array.isArray(d.bookDrafts)) {
    throw new Error('Invalid file: bookDrafts is not an array')
  }
  if (d.writingLogs !== undefined && !Array.isArray(d.writingLogs)) {
    throw new Error('Invalid file: writingLogs is not an array')
  }
  if (!d.writingLogs) (d as Record<string, unknown>).writingLogs = []
  if (d.sprints !== undefined && !Array.isArray(d.sprints)) {
    throw new Error('Invalid file: sprints is not an array')
  }
  if (!d.sprints) (d as Record<string, unknown>).sprints = []
  if (d.sceneRevisions !== undefined && !Array.isArray(d.sceneRevisions)) {
    throw new Error('Invalid file: sceneRevisions is not an array')
  }
  if (!d.sceneRevisions) (d as Record<string, unknown>).sceneRevisions = []
}

function normalizeImport(data: WorldExportFile): void {
  type Rec = Record<string, unknown>

  // ── Common backfills (apply to all versions) ────────────────────────────────

  // Backfill theme on world exported before it was added
  {
    const w = data.world as unknown as Rec
    if (w.theme === undefined) w.theme = null
  }
  // Backfill color and birthDate on characters exported before they were added
  for (const char of data.characters) {
    const c = char as unknown as Rec
    if (c.color === undefined) c.color = null
    if (c.birthDate === undefined) c.birthDate = null
    // Journal versions (#115) start fresh on import: a `.pwk` is a snapshot of
    // a world's current state, and the exporting device's history means nothing
    // in the importing one. The operation journal itself is deliberately not
    // part of the file for the same reason.
    if (c.version === undefined) c.version = 1
  }
  // Backfill scale and level fields on map layers exported before they were added
  for (const layer of data.mapLayers) {
    const l = layer as unknown as Rec
    if (l.scalePixelsPerUnit === undefined) l.scalePixelsPerUnit = null
    if (l.scaleUnit === undefined) l.scaleUnit = null
    if (l.levelGroupId === undefined) l.levelGroupId = null
    if (l.levelIndex === undefined) l.levelIndex = 0
    if (l.levelLabel === undefined) l.levelLabel = ''
  }
  // Backfill linkedMapLayerId and factionId on regions exported before they were added
  for (const region of data.mapRegions) {
    const r = region as unknown as Rec
    if (r.linkedMapLayerId === undefined) r.linkedMapLayerId = null
    if (r.factionId === undefined) r.factionId = null
  }
  // Backfill factionId on locationMarkers exported before it was added
  for (const marker of data.locationMarkers) {
    const m = marker as unknown as Rec
    if (m.factionId === undefined) m.factionId = null
  }
  // A timeline relationship in an older shape — the Odyssey's had no anchors or sync points, and other names — is
  // read in the one the app reads (UX-1-4): Link Timelines took the whole app down on it.
  if (Array.isArray(data.timelineRelationships)) data.timelineRelationships = data.timelineRelationships.map(mendTimelineRelationship)
  // Backfill synopsis, notes and wordGoal on chapters exported before they were added
  for (const ch of data.chapters) {
    const c = ch as unknown as Rec
    if (c.synopsis === undefined) c.synopsis = ''
    if (c.notes === undefined) c.notes = ''
    if (c.wordGoal === undefined) c.wordGoal = null
  }
  // Backfill travelDays, isFlashback, inWorldTime and tension on events (may be absent on older exports)
  for (const ev of data.events) {
    const e = ev as unknown as Rec
    if (e.travelDays === undefined) e.travelDays = null
    if (e.isFlashback === undefined) e.isFlashback = false
    if (e.inWorldTime === undefined) e.inWorldTime = null
    if (e.tension === undefined) e.tension = null
    if (e.structureBeat === undefined) e.structureBeat = null
    if (e.mentionedCharacterIds === undefined) e.mentionedCharacterIds = []
    if (e.threadIds === undefined) e.threadIds = []
    if (e.motifIds === undefined) e.motifIds = []
  }
  // Backfill the reader-clock and origin on knowledge facts (added after knowledge shipped)
  for (const fact of data.knowledgeFacts ?? []) {
    const f = fact as unknown as Rec
    if (f.readerLearnsAtEventId === undefined) f.readerLearnsAtEventId = null
    if (f.originEventId === undefined) f.originEventId = null
  }
  // Backfill travelModeId on character snapshots exported before it was added.
  // Whole records only: from v19 a record without one simply does not say it (Part B2).
  if (data.version < 19) {
    for (const snap of data.characterSnapshots) {
      const s = snap as unknown as Rec
      if (s.travelModeId === undefined) s.travelModeId = null
    }
  }
  // Backfill continuityStaleThreshold and calendar on worlds exported before they were added
  {
    const w = data.world as unknown as Rec
    if (w.continuityStaleThreshold === undefined) w.continuityStaleThreshold = 5
    if (w.calendar === undefined) w.calendar = null
    if (w.wordTarget === undefined) w.wordTarget = null
    if (w.targetDate === undefined) w.targetDate = null
  }

  // ── v1 → v2 migration ───────────────────────────────────────────────────────
  // v1 had snapshots/movements keyed by chapterId; v2 uses eventId.
  // v1 had Relationship.startChapterId; v2 uses startEventId.
  if (data.version === 1) {
    // Backfill pre-Option-A v1 compat: startChapterId may be absent entirely
    for (const rel of data.relationships) {
      const r = rel as unknown as Rec
      if (r.startChapterId === undefined) r.startChapterId = null
    }
    // Backfill travelDays on chapters (was on Chapter in v1, moved to WorldEvent in v2)
    for (const ch of data.chapters) {
      const c = ch as unknown as Rec
      if (c.travelDays === undefined) c.travelDays = null
    }

    // Build chapterId → first-event-id map
    const eventsByChapter = new Map<string, WorldEvent[]>()
    for (const ev of data.events) {
      const arr = eventsByChapter.get(ev.chapterId) ?? []
      arr.push(ev)
      eventsByChapter.set(ev.chapterId, arr)
    }
    const chapterToEventId = new Map<string, string>()
    for (const [chapterId, evs] of eventsByChapter) {
      evs.sort((a, b) => a.sortOrder - b.sortOrder)
      chapterToEventId.set(chapterId, evs[0].id)
    }

    // For chapters that have no events, create a synthetic event
    const now = Date.now()
    for (const ch of data.chapters) {
      if (!chapterToEventId.has(ch.id)) {
        const c = ch as unknown as Rec
        const newId = crypto.randomUUID()
        data.events.push({
          id: newId,
          worldId: data.world.id,
          chapterId: ch.id,
          timelineId: ch.timelineId,
          title: '',
          description: '',
          locationMarkerId: null,
          involvedCharacterIds: [],
          mentionedCharacterIds: [],
          involvedItemIds: [],
          tags: [],
          threadIds: [],
          sortOrder: 0,
          travelDays: (c.travelDays as number | null) ?? null,
          inWorldTime: null,
          tension: null,
          structureBeat: null,
          status: 'draft',
          povCharacterId: null,
          isFlashback: false,
          createdAt: now,
          updatedAt: now,
        })
        chapterToEventId.set(ch.id, newId)
      }
    }

    // Rename chapterId → eventId on each snapshot/movement array
    function remapToEventId(arr: Rec[]): void {
      for (const item of arr) {
        if ('chapterId' in item && !('eventId' in item)) {
          item.eventId = chapterToEventId.get(item.chapterId as string) ?? item.chapterId
          delete item.chapterId
        }
      }
    }
    remapToEventId(data.characterSnapshots as unknown as Rec[])
    remapToEventId(data.characterMovements as unknown as Rec[])
    remapToEventId(data.itemPlacements as unknown as Rec[])
    remapToEventId(data.locationSnapshots as unknown as Rec[])
    remapToEventId(data.itemSnapshots as unknown as Rec[])
    remapToEventId(data.relationshipSnapshots as unknown as Rec[])

    // Rename startChapterId → startEventId on relationships
    for (const rel of data.relationships) {
      const r = rel as unknown as Rec
      if ('startChapterId' in r) {
        const chapId = r.startChapterId as string | null
        r.startEventId = chapId ? (chapterToEventId.get(chapId) ?? null) : null
        delete r.startChapterId
      }
    }
  } else {
    // v2+: backfill startEventId if absent (very early v2 exports)
    for (const rel of data.relationships) {
      const r = rel as unknown as Rec
      if (r.startEventId === undefined) r.startEventId = null
    }
  }

  // ── v3-v6: recompute sortKey to the fractional formula ───────────────────────
  // v3-v6 files have sortKey using the old formula (chapter.number × 10_000 + sortOrder).
  // v7+ files use the fractional formula (chapter.number + sortOrder / 1_000_000).
  // v1/v2 files have no sortKey at all — compute fresh below.
  if (data.version < 7) {
    const eventById = new Map(data.events.map((e) => [e.id, e]))
    const chapterNumberById = new Map(data.chapters.map((c) => [c.id, c.number]))

    const getSortKey = (eventId: string): number => {
      const ev = eventById.get(eventId)
      if (!ev) return 0
      const chapNum = chapterNumberById.get(ev.chapterId) ?? 0
      return bookPosition(chapNum, ev.sortOrder)
    }

    const snapshotArrays: Rec[][] = [
      data.characterSnapshots as unknown as Rec[],
      data.locationSnapshots as unknown as Rec[],
      data.itemSnapshots as unknown as Rec[],
      data.relationshipSnapshots as unknown as Rec[],
    ]
    for (const arr of snapshotArrays) {
      for (const snap of arr) {
        snap.sortKey = getSortKey(snap.eventId as string)
      }
    }
  }

  // Last, once every record is in its current shape — keyed by scene, sorted, backfilled.
  ensureCustody(data)
}

const MADE_SPARSE = new WeakSet<object>()

/**
 * A file from before v19 holds each person's whole state in every record:
 * made sparse as the v62 migration makes a store (`sparseWorld`, Part B2) —
 * after custody is derived from the inventories it takes out. A v19 file's
 * records are as they were said, and are taken so: making them sparse again
 * would drop a repeat said on purpose. Every path into the store calls it, as
 * it calls `ensureCustody`.
 */
function ensureSparse(data: WorldExportFile): void {
  if (data.version >= 19 || MADE_SPARSE.has(data)) return
  MADE_SPARSE.add(data)
  const events = data.events ?? []
  const story = storyOf(events, data.chapters ?? [], data.timelines ?? [], { pinsSetClock: data.world.pinsSetClock })
  data.characterSnapshots = sparseWorld(data.characterSnapshots ?? [], events, story, data.knowledgeFacts ?? [])
}

/**
 * A file from before v61 holds no custody statements: derived from the records
 * it does hold, keeping only the changes, as the v61 migration does for a
 * world already in the store. The rows' ids are the derivation's, so a world
 * imported twice, or merged into its own copy, gets the same rows, not two
 * sets. Every path into the store calls it — a caller handing over a file it
 * did not normalise included.
 */
function ensureCustody(data: WorldExportFile): void {
  if (data.itemCustody !== undefined) return
  data.itemCustody = deriveWorldCustody({
    worldId: data.world.id, pinsSetClock: data.world.pinsSetClock,
    events: data.events ?? [], chapters: data.chapters ?? [], timelines: data.timelines ?? [],
    items: data.items ?? [], snapshots: data.characterSnapshots ?? [], placements: data.itemPlacements ?? [],
    now: Date.now(),
  }).rows
}

/**
 * A world file read as an import reads it — parsed, checked, brought to the
 * current shape, custody derived — but each person's records as the file has
 * them: whole, in a file from before v19. Writes nothing. For the probe that
 * compares the two (`scripts/person-probe.ts`).
 */
export function readWorldFile(json: string): WorldExportFile {
  let data: unknown
  try { data = JSON.parse(json) } catch { throw new Error('Invalid file: could not parse JSON') }
  validateImport(data)
  normalizeImport(data)
  return data
}

/** Import a world from a raw JSON string (used by cloud sync). */
export async function importWorldFromJson(json: string): Promise<string> {
  let data: unknown
  try { data = JSON.parse(json) } catch { throw new Error('Invalid file: could not parse JSON') }
  validateImport(data)
  normalizeImport(data)
  return importWorldData(data)
}

/**
 * A file brought in over a book of a series, or over a series, would put its
 * shared rows by id over the series' (issue #698): a book's file carries its
 * bible under its own id. Refused, until a series comes in whole.
 */
async function refuseOverSeries(worldId: string): Promise<void> {
  const here = await db.worlds.get(worldId)
  if (here?.seriesId || here?.kind === 'series') {
    throw new Error(`"${here.name}" is ${here.kind === 'series' ? 'a series' : 'a book of a series'}. A file cannot be brought in over it yet: delete it first, or bring the file into another library.`)
  }
}

/**
 * A file's rows given their own ids where another world has rows by those ids
 * (issue #698). A book exported from a series carries the series' cast under
 * the series' own ids; written as they were, they would take those rows out of
 * the series, and every other book would lose its cast. A row of this world
 * by the same id is this world's own, and is written over as before. The
 * pictures' bytes are not searched: only their ids change.
 */
export async function ownIds(data: WorldExportFile): Promise<WorldExportFile> {
  const tables = new Set(db.tables.map((t) => t.name))
  const ids = new Map<string, string>()
  const record = data as unknown as Record<string, unknown>
  for (const [key, value] of Object.entries(record)) {
    if (!tables.has(key) || key === 'worlds' || !Array.isArray(value)) continue
    const rows = value.filter((r): r is { id: string } => !!r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string')
    if (!rows.length) continue
    const here = await db.table(key).bulkGet(rows.map((r) => r.id))
    here.forEach((h, k) => {
      if (h && (h as { worldId?: string }).worldId !== data.world.id) ids.set(rows[k].id, generateId())
    })
  }
  if (!ids.size) return data
  const { blobs, ...rest } = data
  const next = rewriteIds(rest, ids)
  return { ...next, blobs: blobs.map((b) => ({ ...b, id: ids.get(b.id) ?? b.id })) } as WorldExportFile
}

export async function importWorldData(data: WorldExportFile, replaceExisting = true, asPart = false): Promise<string> {
  // A part of a series' file is the one thing that may come in over a series or its book (part 5).
  if (!asPart) await refuseOverSeries(data.world.id)
  if (!asPart) data = await ownIds(data)
  ensureCustody(data)
  ensureSparse(data)
  // Normalise continuitySuppressions: v7+ files carry the DB records directly;
  // v6 and earlier stored only issueIds via localStorage (notes were lost on export).
  // Merge both sources so that upgrading users don't lose their suppressions.
  const suppressionsToImport: ContinuitySuppression[] = []
  if (Array.isArray(data.continuitySuppressions)) {
    suppressionsToImport.push(...data.continuitySuppressions)
  }
  if (Array.isArray(data.suppressedIssueIds)) {
    const existingIds = new Set(suppressionsToImport.map((s) => s.issueId))
    for (const issueId of data.suppressedIssueIds) {
      if (!existingIds.has(issueId)) {
        suppressionsToImport.push({ id: generateId(), worldId: data.world.id, issueId, note: '' })
      }
    }
  }

  await db.transaction('rw', [
    db.worlds, db.mapLayers, db.locationMarkers, db.characters,
    db.items, db.characterSnapshots, db.characterMovements, db.itemPlacements,
    db.locationSnapshots, db.itemSnapshots, db.itemCustody,
    db.relationships, db.relationshipSnapshots, db.timelines,
    db.chapters, db.events, db.blobs, db.travelModes,
    db.timelineRelationships, db.crossTimelineArtifacts,
    db.mapRoutes, db.mapRegions, db.mapRegionSnapshots, db.mapAnnotations,
    db.loreCategories, db.lorePages, db.factions, db.factionMemberships, db.factionRelationships,
    db.knowledgeFacts, db.knowledgeReveals, db.characterGoals, db.sceneTexts, db.plotThreads,
    db.motifs, db.continuitySuppressions, db.writingLogs, db.sprints, db.sceneRevisions, db.proseNotes, db.revisionTasks, db.customFieldDefs, db.fieldValues, db.researchItems, db.successions, db.bookDrafts,
    db.tombstones,
  ], async () => {
    // A normal import and the explicit "Replace all" action must remove records
    // that are no longer present in the incoming file. Previously this path only
    // used bulkPut(), so re-importing an enriched sequel left its generated
    // "Main Story" timeline (and any other local-only records) behind.
    //
    // Merge imports pass replaceExisting=false because their payload has already
    // been combined with the local records above.
    // Research files the backup was made without (D-3): named by its items, and not in it.
    const inFile = new Set(data.blobs.filter((b) => !isListed(b)).map((b) => b.id))
    // A synced copy read without its \`blobs/\` folder (#807) lists pictures it
    // does not carry: those stay here too, as this device has them.
    const leftOut = new Set([
      ...(data.researchItems ?? []).map((r) => r.blobId).filter((id): id is string => !!id && !inFile.has(id)),
      ...data.blobs.filter(isListed).map((b) => b.id),
    ])
    if (replaceExisting) {
      await Promise.all([
        db.mapLayers.where('worldId').equals(data.world.id).delete(),
        db.locationMarkers.where('worldId').equals(data.world.id).delete(),
        db.characters.where('worldId').equals(data.world.id).delete(),
        db.items.where('worldId').equals(data.world.id).delete(),
        db.characterSnapshots.where('worldId').equals(data.world.id).delete(),
        db.characterMovements.where('worldId').equals(data.world.id).delete(),
        db.itemPlacements.where('worldId').equals(data.world.id).delete(),
        db.locationSnapshots.where('worldId').equals(data.world.id).delete(),
        db.itemSnapshots.where('worldId').equals(data.world.id).delete(),
        db.itemCustody.where('worldId').equals(data.world.id).delete(),
        db.relationships.where('worldId').equals(data.world.id).delete(),
        db.relationshipSnapshots.where('worldId').equals(data.world.id).delete(),
        db.timelines.where('worldId').equals(data.world.id).delete(),
        db.chapters.where('worldId').equals(data.world.id).delete(),
        db.events.where('worldId').equals(data.world.id).delete(),
        // A research file the backup left out (D-3) stays here, where its item still names it.
        db.blobs.where('worldId').equals(data.world.id).filter((b) => !leftOut.has(b.id)).delete(),
        db.travelModes.where('worldId').equals(data.world.id).delete(),
        db.timelineRelationships.where('worldId').equals(data.world.id).delete(),
        db.crossTimelineArtifacts.where('worldId').equals(data.world.id).delete(),
        db.mapRoutes.where('worldId').equals(data.world.id).delete(),
        db.mapRegions.where('worldId').equals(data.world.id).delete(),
        db.mapRegionSnapshots.where('worldId').equals(data.world.id).delete(),
        db.mapAnnotations.where('worldId').equals(data.world.id).delete(),
        db.loreCategories.where('worldId').equals(data.world.id).delete(),
        db.lorePages.where('worldId').equals(data.world.id).delete(),
        db.factions.where('worldId').equals(data.world.id).delete(),
        db.factionMemberships.where('worldId').equals(data.world.id).delete(),
        db.factionRelationships.where('worldId').equals(data.world.id).delete(),
        db.knowledgeFacts.where('worldId').equals(data.world.id).delete(),
        db.knowledgeReveals.where('worldId').equals(data.world.id).delete(),
        db.characterGoals.where('worldId').equals(data.world.id).delete(),
        db.sceneTexts.where('worldId').equals(data.world.id).delete(),
        db.plotThreads.where('worldId').equals(data.world.id).delete(),
        db.motifs.where('worldId').equals(data.world.id).delete(),
        db.proseNotes.where('worldId').equals(data.world.id).delete(),
        db.revisionTasks.where('worldId').equals(data.world.id).delete(),
        db.customFieldDefs.where('worldId').equals(data.world.id).delete(),
        db.researchItems.where('worldId').equals(data.world.id).delete(),
        db.successions.where('worldId').equals(data.world.id).delete(),
        db.fieldValues.where('worldId').equals(data.world.id).delete(),
        db.writingLogs.where('worldId').equals(data.world.id).delete(),
        // This device's sprint still open is the writer's now, not the file's: kept.
        db.sprints.where('worldId').equals(data.world.id).filter((s) => s.endedAt !== null).delete(),
        db.sceneRevisions.where('worldId').equals(data.world.id).delete(),
        db.continuitySuppressions.where('worldId').equals(data.world.id).delete(),
      ])
    }

    await db.worlds.put(data.world)
    await db.mapLayers.bulkPut(data.mapLayers)
    await db.locationMarkers.bulkPut(data.locationMarkers)
    await db.characters.bulkPut(data.characters)
    await db.items.bulkPut(data.items)
    await db.characterSnapshots.bulkPut(data.characterSnapshots)
    await db.characterMovements.bulkPut(data.characterMovements)
    await db.itemPlacements.bulkPut(data.itemPlacements)
    await db.locationSnapshots.bulkPut(data.locationSnapshots)
    await db.itemSnapshots.bulkPut(data.itemSnapshots)
    await db.itemCustody.bulkPut(data.itemCustody ?? [])
    await db.relationships.bulkPut(data.relationships)
    await db.relationshipSnapshots.bulkPut(data.relationshipSnapshots)
    await db.timelines.bulkPut(data.timelines)
    await db.chapters.bulkPut(data.chapters)
    await db.events.bulkPut(data.events)
    await db.travelModes.bulkPut(data.travelModes)
    await db.timelineRelationships.bulkPut(data.timelineRelationships)
    await db.crossTimelineArtifacts.bulkPut(data.crossTimelineArtifacts)
    await db.mapRoutes.bulkPut(data.mapRoutes)
    await db.mapRegions.bulkPut(data.mapRegions)
    await db.mapRegionSnapshots.bulkPut(data.mapRegionSnapshots)
    await db.mapAnnotations.bulkPut(data.mapAnnotations)
    await db.loreCategories.bulkPut(data.loreCategories)
    await db.lorePages.bulkPut(data.lorePages)
    await db.factions.bulkPut(data.factions)
    await db.factionMemberships.bulkPut(data.factionMemberships)
    await db.factionRelationships.bulkPut(data.factionRelationships)
    await db.knowledgeFacts.bulkPut(data.knowledgeFacts ?? [])
    await db.knowledgeReveals.bulkPut(data.knowledgeReveals ?? [])
    await db.characterGoals.bulkPut(data.characterGoals ?? [])
    await db.sceneTexts.bulkPut(data.sceneTexts ?? [])
    await db.plotThreads.bulkPut(data.plotThreads ?? [])
    await db.motifs.bulkPut(data.motifs ?? [])
    await db.proseNotes.bulkPut(data.proseNotes ?? [])
    await db.revisionTasks.bulkPut(data.revisionTasks ?? [])
    await db.customFieldDefs.bulkPut(data.customFieldDefs ?? [])
    await db.fieldValues.bulkPut(data.fieldValues ?? [])
    await db.researchItems.bulkPut(data.researchItems ?? [])
    await db.successions.bulkPut(data.successions ?? [])
    // Drafts a file carries are added to this device's, never put in their place: a file without them deletes none.
    await db.bookDrafts.bulkPut((data.bookDrafts ?? []).map((d) => ({ ...d, worldId: data.world.id, data: fromBase64(d.data) })))
    await db.writingLogs.bulkPut(data.writingLogs ?? [])
    await db.sprints.bulkPut((data.sprints ?? []).filter((s) => s.endedAt !== null).map((s) => ({ ...s, worldId: data.world.id })))
    await db.sceneRevisions.bulkPut(data.sceneRevisions ?? [])
    // Deletions travel with the world so the far side removes what this side
    // removed. Written after markJournalDiscontinuity clears the journal (which
    // is device-local history) — a tombstone is world state, not history.
    await db.tombstones.bulkPut(data.tombstones ?? [])
    if (suppressionsToImport.length > 0) {
      await db.continuitySuppressions.bulkPut(suppressionsToImport)
    }

    for (const b of data.blobs) {
      if (!isListed(b)) await db.blobs.put(blobRecordFromExport(b))
    }
  })

  if (data.relationshipPositions && typeof data.relationshipPositions === 'object') {
    localStorage.setItem(`wb-rel-pos-${data.world.id}`, JSON.stringify(data.relationshipPositions))
  } else if (replaceExisting) {
    localStorage.removeItem(`wb-rel-pos-${data.world.id}`)
  }

  // Import writes the whole world wholesale and reuses its ids, so any journal
  // left under that id describes a different history. Reset it rather than
  // leave a partial one — see markJournalDiscontinuity.
  await markJournalDiscontinuity(data.world.id)
  return data.world.id
}

export async function importWorld(file: File): Promise<string> {
  const text = await file.text()
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error('Invalid file: could not parse JSON') }
  validateImport(data)
  normalizeImport(data)
  return importWorldData(data)
}

// ── A series, whole (issue #698, part 5) ─────────────────────────────────────

/**
 * A series' file: the series itself (its bible: the cast, items, places and
 * maps, factions and lore its books share), then each of its books as stored,
 * each with its own story and records and none of the bible, in reading order.
 * The images are streamed after, once; on the way in each goes back to the
 * part whose \`worldId\` it carries. Tombstones travel in each part, so a
 * merge removes here what was deleted there, in the bible and in each book.
 */
export interface SeriesExportFile {
  version: number
  type: 'series'
  exportedAt: number
  series: WorldExportFile
  books: WorldExportFile[]
  blobs: BlobExport[]
}

export function isSeriesFile(data: unknown): data is SeriesExportFile {
  return !!data && typeof data === 'object' && (data as { type?: unknown }).type === 'series'
}

/** Rows that are a series', in a book's part: none, since they travel in the series'. */
const BIBLE_ARRAYS = [
  'mapLayers', 'locationMarkers', 'characters', 'items', 'relationships', 'travelModes', 'mapRoutes', 'mapRegions',
  'mapAnnotations', 'loreCategories', 'lorePages', 'factions', 'factionMemberships', 'factionRelationships',
  'customFieldDefs', 'researchItems', 'successions',
] as const

/** A series, its books and their images, as the file \`exportSeries\` writes (without the images streamed). */
export async function collectSeriesData(seriesId: string): Promise<{ header: Omit<SeriesExportFile, 'blobs'>; rawBlobs: RawBlob[]; name: string }> {
  const series = await db.worlds.get(seriesId)
  if (series?.kind !== 'series') throw new Error('That is not a series.')
  const books = (await db.worlds.where('seriesId').equals(seriesId).toArray())
    .sort((a, b) => (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0) || a.createdAt - b.createdAt)
  const bible = await collectWorldData(seriesId, { asStored: true })
  const rawBlobs = new Map(bible.rawBlobs.map((b) => [b.id, b]))
  const parts: WorldExportFile[] = []
  for (const book of books) {
    const d = await collectWorldData(book.id, { asStored: true })
    for (const b of d.rawBlobs) if (b.worldId === book.id) rawBlobs.set(b.id, b)
    const own: CollectedWorldData = { ...d, rawBlobs: [], tombstones: d.tombstones.filter((t) => t.worldId === book.id) }
    for (const key of BIBLE_ARRAYS) (own as unknown as Record<string, unknown[]>)[key] = []
    parts.push({ ...fileOf(own), ...readLocalStorageExtras(book.id), blobs: [] } as unknown as WorldExportFile)
  }
  const seriesPart = { ...fileOf({ ...bible, rawBlobs: [], tombstones: bible.tombstones.filter((t) => t.worldId === seriesId) }), blobs: [] } as unknown as WorldExportFile
  return {
    header: { version: EXPORT_VERSION, type: 'series', exportedAt: Date.now(), series: seriesPart, books: parts },
    rawBlobs: [...rawBlobs.values()],
    name: series.name,
  }
}

/** Export a series whole: one file with the series' bible, every book and every image. */
export async function exportSeries(seriesId: string, onProgress?: (done: number, total: number) => void): Promise<void> {
  const { header, rawBlobs, name } = await collectSeriesData(seriesId)
  const filename = `${name.replace(/[^a-z0-9]/gi, '_')}.pwk`
  if (await writeJsonWithBlobs(header as unknown as Record<string, unknown>, rawBlobs, filename, onProgress)) {
    for (const book of header.books) noteExported(book.world.id)
  }
}

/** A series' file as one string, its images inline: what \`exportSeries\` saves, for a caller that keeps it itself. */
export async function serializeSeries(seriesId: string): Promise<string> {
  const { header, rawBlobs } = await collectSeriesData(seriesId)
  const blobs = await Promise.all(rawBlobs.map(blobToExport))
  return JSON.stringify({ ...header, blobs })
}

/** A series as a synced place keeps it: \`serializeSeries\`'s file, its uploaded pictures listed by hash. */
export async function serializeSeriesForRemoteSync(seriesId: string): Promise<SyncFiles> {
  const { header, rawBlobs } = await collectSeriesData(seriesId)
  const { entries, files } = await blobManifest(rawBlobs)
  return { json: JSON.stringify({ ...header, blobs: entries }), files }
}

/** A series' file read and checked, each part as a world's file is, with its images given back to it. */
export function readSeriesFile(data: unknown): SeriesExportFile {
  if (!isSeriesFile(data)) throw new Error('Invalid file: not a series.')
  const file = data as SeriesExportFile
  if (!file.series || file.series.world?.kind !== 'series' || !Array.isArray(file.books)) throw new Error('Invalid file: a series file needs its series and its books.')
  const blobs = Array.isArray(file.blobs) ? file.blobs : []
  const seriesId = file.series.world.id
  const partOf = (worldId: string) => blobs.filter((b) => b.worldId === worldId)
  const series = { ...file.series, blobs: partOf(seriesId) }
  validateImport(series)
  normalizeImport(series)
  const books = file.books.map((b) => {
    if (b.world?.seriesId !== seriesId) throw new Error(`Invalid file: "${b.world?.name ?? 'a book'}" is not a book of this series.`)
    const part = { ...b, blobs: partOf(b.world.id) }
    validateImport(part)
    normalizeImport(part)
    return part
  })
  return { ...file, series, books, blobs }
}

export function extractBookFromSeriesFile(
  file: SeriesExportFile,
  bookId: string,
  extraBlobs: readonly BlobExport[] = [],
  mint: () => string = generateId,
): WorldExportFile {
  const bookPart = file.books.find((b) => b.world.id === bookId)
  if (!bookPart) throw new Error(`Book "${bookId}" was not found in "${file.series.world.name}".`)

  const seriesId = file.series.world.id
  const bible: Rows = {}
  for (const key of BIBLE_ARRAYS) {
    bible[key] = ((file.series as unknown as Record<string, unknown[]>)[key] ?? []) as Rows[string]
  }
  const plan = planLeave(bible, bookId, mint)

  // Collect every string ID referenced by kept bible rows so shared portraits, maps, and covers travel with the book.
  const shown = new Set<string>()
  for (const key of BIBLE_ARRAYS) {
    for (const row of bible[key] ?? []) {
      if (plan.leftBehind.has(row.id)) continue
      for (const v of Object.values(row)) {
        if (typeof v === 'string') shown.add(v)
        else if (Array.isArray(v)) for (const x of v) if (typeof x === 'string') shown.add(x)
      }
    }
  }

  const seenBlobIds = new Set<string>()
  const uniqueBlobs: BlobExport[] = []
  for (const b of [...(file.blobs ?? []), ...(file.series.blobs ?? []), ...(bookPart.blobs ?? []), ...extraBlobs]) {
    if (seenBlobIds.has(b.id)) continue
    seenBlobIds.add(b.id)
    uniqueBlobs.push(b)
  }

  const seriesBlobs = uniqueBlobs.filter((b) => b.worldId === seriesId && shown.has(b.id))
  for (const b of seriesBlobs) plan.ids.set(b.id, mint())
  const embedded = embeddedOf(plan.ids)

  const rewrittenBook = rewriteIds(bookPart, plan.ids, embedded)
  const { seriesId: _sid, seriesIndex: _sidx, readEarlierBooks: _reb, ...standaloneWorld } = rewrittenBook.world
  void _sid; void _sidx; void _reb

  const out: WorldExportFile = {
    ...rewrittenBook,
    type: 'full',
    world: {
      ...standaloneWorld,
      readingMode: standaloneWorld.readingMode ?? file.series.world.readingMode,
    },
    blobs: [
      ...uniqueBlobs
        .filter((b) => b.worldId === bookId)
        .map((b) => ({ ...rewriteIds(b, plan.ids, embedded), worldId: bookId })),
      ...seriesBlobs.map((b) => ({
        ...b,
        id: plan.ids.get(b.id)!,
        worldId: bookId,
      })),
    ],
  }

  for (const key of BIBLE_ARRAYS) {
    const kept = (bible[key] ?? [])
      .filter((r) => !plan.leftBehind.has(r.id))
      .map((r) => {
        const { onlyInBook: _oib, ...rest } = rewriteIds(r, plan.ids, embedded) as typeof r & { onlyInBook?: string | null }
        void _oib
        return { ...rest, worldId: bookId }
      })
    ;(out as unknown as Record<string, unknown[]>)[key] = kept
  }

  return out
}

/**
 * Bring a series' file in, in one transaction: the series and its bible
 * first, then each book. With \`replace\`, the series here becomes the file's:
 * its bible and each book are replaced, and a book of it here that the file
 * has not got is deleted. With \`merge\`, each part is merged as a world's
 * file is: newer edits win, what only one side has is kept, and what the file's
 * tombstones say was deleted is deleted here. A book of the file that is here as
 * a book on its own, or of another series, is refused rather than taken unless
 * \`replaceStandaloneBooks\` is explicitly opted in (e.g. upgrading a standalone
 * Library book to its full series after user confirmation).
 */
export async function importSeriesData(
  file: SeriesExportFile,
  mode: 'replace' | 'merge' = 'replace',
  prefer: ConflictPreference = 'newer',
  /** When the copies last agreed, and what both held then, for a merge (\`SyncBase\`). */
  base?: BaseArg,
  /** Replace existing standalone copies of books included in this series (Library upgrade path). */
  replaceStandaloneBooks = false,
): Promise<string> {
  const seriesId = file.series.world.id
  const standaloneToReplace: string[] = []
  for (const book of file.books) {
    const here = await db.worlds.get(book.world.id)
    if (here && here.seriesId !== seriesId) {
      if (replaceStandaloneBooks && !here.seriesId && here.kind !== 'series') {
        standaloneToReplace.push(here.id)
        continue
      }
      throw new Error(`"${here.name}" is here already, ${here.kind === 'series' ? 'as a series' : here.seriesId ? 'as a book of another series' : 'as a book on its own'}. Delete it, or bring the file into another library.`)
    }
  }
  const here = await db.worlds.get(seriesId)
  if (here && here.kind !== 'series') throw new Error(`"${here.name}" is here already as a book, not a series.`)
  const inFile = new Set(file.books.map((b) => b.world.id))
  await db.transaction('rw', db.tables, async () => {
    for (const id of standaloneToReplace) await deleteWorld(id)
    if (mode === 'replace') {
      for (const book of await db.worlds.where('seriesId').equals(seriesId).toArray()) {
        if (!inFile.has(book.id)) await deleteWorld(book.id)
      }
    }
    await applyWorldImport(file.series, mode, prefer, true, base)
    for (const book of file.books) await applyWorldImport(book, mode, prefer, true, base)
  })
  return seriesId
}

// ── Merge / collaboration helpers ─────────────────────────────────────────────

/** Fields of one record that both copies changed, with what each side had. */
export interface RecordConflict {
  id: string
  /** What to call the record on screen — its name or title. */
  label: string
  fields: FieldConflict[]
}

export interface MergePreview {
  exportedAt: number
  /**
   * Whether it is known which copy changed what (`changedBy`): there is a time
   * the two last agreed. Without one, a difference cannot be called one-sided,
   * and the preview says the copies differ rather than that both changed.
   */
  known: boolean
  characters:  { added: number; updated: number }
  events:      { added: number; updated: number }
  chapters:    { added: number; updated: number }
  locations:   { added: number; updated: number }
  items:       { added: number; updated: number }
  /**
   * Fields both copies changed, so the merge had to pick one. Surfaced so the
   * choice can be shown and, if the user disagrees with it, reversed.
   */
  conflicts:   PreviewConflict[]
}

export interface PreviewConflict extends RecordConflict {
  /** Human-facing group name, for reading rather than for logic. */
  entity: string
}

/**
 * When two copies last agreed, for a merge: a time by this device's clock, and
 * (#808) the last copy both held — the folder's file as this device last wrote
 * or read it, read as an import reads a file (\`readAncestor\`). A world's or a
 * series' file; a series' parts are found by their world's id.
 */
export interface SyncBase {
  at?: number
  ancestor?: WorldExportFile | SeriesExportFile
}

type BaseArg = number | SyncBase | undefined

/**
 * The last copy both held, as the folder held it; undefined where it cannot
 * be read, which merges as if there were none.
 *
 * Not filled in as an import fills a file in (#808 review): a field the
 * ancestor did not have is then told apart from one taken out since, which a
 * merge needs in a sparse record, where an absent field says nothing.
 */
export function readAncestor(text: string | null | undefined): WorldExportFile | SeriesExportFile | undefined {
  if (!text) return undefined
  try {
    const raw = JSON.parse(text) as Record<string, unknown> | null
    if (!raw || typeof raw !== 'object') return undefined
    if (isSeriesFile(raw)) {
      const file = raw as unknown as SeriesExportFile
      return file.series?.world?.id && Array.isArray(file.books) ? file : undefined
    }
    const file = raw as unknown as WorldExportFile
    return typeof file.world?.id === 'string' ? file : undefined
  } catch {
    return undefined
  }
}

/** One world's part of a base: its time, and its part of the ancestor file. */
interface PartBase { at?: number; file?: WorldExportFile }

function partBase(base: BaseArg, worldId: string): PartBase {
  if (base === undefined || typeof base === 'number') return { at: base }
  const a = base.ancestor
  const file = !a ? undefined
    : isSeriesFile(a) ? [a.series, ...a.books].find((p) => p.world?.id === worldId)
    : a.world?.id === worldId ? a : undefined
  return { at: base.at, file }
}

const ancestorIndexes = new WeakMap<object, Map<string, Map<string, object>>>()

/** A table's merge base: the time, and the ancestor's records of that table by id. */
function tableBase(part: PartBase, table: string): MergeBase {
  if (!part.file) return { at: part.at }
  let byTable = ancestorIndexes.get(part.file)
  if (!byTable) ancestorIndexes.set(part.file, byTable = new Map())
  let index = byTable.get(table)
  if (!index) {
    const rows = table === 'world' ? [part.file.world] : (part.file as unknown as Record<string, unknown>)[table]
    index = new Map((Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.id === 'string').map((r) => [r.id as string, r as object]))
    byTable.set(table, index)
  }
  return { at: part.at, ancestor: index }
}

/** One record merged: against the ancestor's copy where it has one (#808), else by who wrote it since the time. */
function mergeOne<T extends { id: string }>(loc: T, inc: T, prefer: ConflictPreference, b: MergeBase) {
  const anc = b.ancestor?.get(loc.id)
  return anc ? mergeAgainst(loc, inc, anc, prefer) : mergeRecords(loc, inc, prefer, changedBy(loc, inc, b.at))
}

/**
 * Merge two arrays by ID.
 *
 * Records only in `incoming` are added. Records in both are merged field by
 * field (see `mergeRecords`) rather than one whole record replacing the other:
 * taking the newer record entire meant that retitling a scene on one device
 * silently discarded a cast change made on another, which is data loss that
 * looked like a successful merge.
 */
function mergeTable<T extends { id: string }>(
  incoming: T[],
  local: T[],
  prefer: ConflictPreference = 'newer',
  label: (r: T) => string = () => '',
  /** When the copies last agreed, and what both held then (\`MergeBase\`); empty where neither is known. */
  base?: number | MergeBase,
): { result: T[]; added: number; updated: number; conflicts: RecordConflict[] } {
  const b = asBase(base)
  const localById    = new Map(local.map((r) => [r.id, r]))
  const incomingById = new Map(incoming.map((r) => [r.id, r]))
  const result: T[]  = []
  const conflicts: RecordConflict[] = []
  let added = 0, updated = 0

  for (const loc of local) {
    const inc = incomingById.get(loc.id)
    if (!inc) {
      result.push(loc) // local-only — keep
      continue
    }
    if (sameRecord(loc, inc)) {
      result.push(loc)
      continue
    }
    const merged = mergeOne(loc, inc, prefer, b)
    result.push(merged.record)
    if (merged.conflicts.length > 0) {
      updated++
      conflicts.push({ id: loc.id, label: label(loc), fields: merged.conflicts })
    } else if (!sameRecord(merged.record, loc)) {
      updated++
    }
  }
  for (const inc of incoming) {
    if (!localById.has(inc.id)) {
      result.push(inc)
      added++
    }
  }
  return { result, added, updated, conflicts }
}

/**
 * A world's prose merged (#814 review), as \`mergeTable\` merges a table, with
 * three differences a scene's text needs:
 *
 * - **By scene, not by row.** Each copy's first save of a scene mints its own
 *   row id, so two first drafts of one scene were two rows, both kept, and
 *   never asked about. Rows are matched by \`eventId\`, and the row takes the
 *   other copy's id, so both copies come to hold one id per scene: kept apart,
 *   each copy's own id made the two differ for ever, and each load wrote the
 *   folder again (#814 review). The row here under its old id is deleted.
 * - **Two first drafts are both changes,** whatever the clocks say. Where the
 *   last copy both held is known and has no prose for the scene, each copy
 *   added its own, and drafts that differ are asked about (#814 review).
 * - **A missing row is a clear.** Clearing a scene deletes its row, and prose is
 *   outside the journal, so no tombstone says so. Against the ancestor, a row
 *   one copy lacks that the other has unchanged was cleared, and goes; one the
 *   other copy edited meanwhile is a conflict. \`removed\` lists the rows here
 *   to delete.
 * - **The word count follows the text chosen,** never merged on its own.
 */
function mergeProse(
  incoming: SceneText[],
  local: SceneText[],
  prefer: ConflictPreference,
  label: (r: SceneText) => string,
  base: MergeBase,
): { result: SceneText[]; added: number; updated: number; conflicts: RecordConflict[]; removed: string[] } {
  const ancestors = [...(base.ancestor?.values() ?? [])] as SceneText[]
  const ancestorByEvent = new Map(ancestors.map((r) => [r.eventId, r]))
  const ancestorOf = (r: SceneText) => (base.ancestor?.get(r.id) as SceneText | undefined) ?? ancestorByEvent.get(r.eventId)
  const localByEvent = new Map(local.map((r) => [r.eventId, r]))
  const incomingByEvent = new Map(incoming.map((r) => [r.eventId, r]))
  const counted = (r: SceneText): SceneText => ({ ...r, wordCount: r.text.trim() ? wordCount(r.text) : 0 })
  const result: SceneText[] = []
  const conflicts: RecordConflict[] = []
  const removed: string[] = []
  let added = 0, updated = 0

  for (const loc of local) {
    const inc = incomingByEvent.get(loc.eventId)
    const anc = ancestorOf(loc)
    if (!inc) {
      if (!anc) { result.push(loc); continue } // written here only
      updated++
      if (loc.text === anc.text) { removed.push(loc.id); continue } // cleared there, unchanged here
      // Written here, cleared there: both changed it.
      const clear = prefer === 'incoming'
      conflicts.push({ id: loc.id, label: label(loc), fields: [{ field: 'text', local: loc.text, incoming: undefined, kept: clear ? 'incoming' : 'local' }] })
      if (clear) removed.push(loc.id)
      else result.push(loc)
      continue
    }
    // One id per scene on both copies: the other copy's.
    const mine = inc.id === loc.id ? loc : { ...loc, id: inc.id }
    if (mine !== loc) removed.push(loc.id)
    if (sameRecord(mine, inc)) { result.push(mine); continue }
    // No prose for the scene in the copy both last held: both added theirs.
    const before = anc ? { ...anc, id: inc.id } : base.ancestor ? { id: inc.id, worldId: inc.worldId, eventId: inc.eventId } : undefined
    const merged = before
      ? mergeAgainst(mine, inc, before, prefer)
      : mergeRecords(mine, inc, prefer, changedBy(mine, inc, base.at))
    result.push(counted(merged.record))
    const asked = merged.conflicts.filter((f) => f.field === 'text')
    if (asked.length > 0) conflicts.push({ id: loc.id, label: label(loc), fields: asked })
    if (asked.length > 0 || merged.record.text !== loc.text) updated++
  }
  for (const inc of incoming) {
    if (localByEvent.has(inc.eventId)) continue
    const anc = ancestorOf(inc)
    if (!anc) { result.push(counted(inc)); added++; continue }
    if (inc.text === anc.text) continue // cleared here, unchanged there
    // Cleared here, written there: both changed it.
    updated++
    const keepClear = prefer === 'local'
    conflicts.push({ id: inc.id, label: label(inc), fields: [{ field: 'text', local: undefined, incoming: inc.text, kept: keepClear ? 'local' : 'incoming' }] })
    if (!keepClear) result.push(counted(inc))
  }
  return { result, added, updated, conflicts, removed }
}

/**
 * Parse and validate a .pwk JSON string, diff it against the current world in
 * the DB, and return a human-readable preview plus the parsed data object so
 * the caller can execute without re-parsing.
 */
export async function previewWorldMerge(
  json: string,
  /** When the copies last agreed, and what both held then (\`SyncBase\`); undefined where neither is known. */
  base?: BaseArg,
): Promise<{ preview: MergePreview; parsed: WorldExportFile }> {
  let raw: unknown
  try { raw = JSON.parse(json) } catch { throw new Error('Invalid file: could not parse JSON') }
  validateImport(raw)
  normalizeImport(raw)
  const parsed = raw as WorldExportFile
  return { parsed, preview: await previewOf(parsed, base) }
}

/** What bringing a world's file in would add and change here, read and checked already. */
async function previewOf(parsed: WorldExportFile, base?: BaseArg): Promise<MergePreview> {
  const worldId = parsed.world.id
  const part = partBase(base, worldId)

  const [localWorld, localChars, localEvents, localChapters, localLocations, localItems, localProse] = await Promise.all([
    db.worlds.get(worldId),
    db.characters.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.events.where('worldId').equals(worldId).toArray(),
    db.chapters.where('worldId').equals(worldId).toArray(),
    db.locationMarkers.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.items.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.sceneTexts.where('worldId').equals(worldId).toArray(),
  ])

  const named = <T extends { name?: string; title?: string }>(r: T) => r.name ?? r.title ?? ''
  // A scene's prose, named by its scene, either copy's title (#808 review): both
  // copies' texts changed is the conflict most worth showing before a merge.
  const sceneTitle = new Map([...localEvents, ...parsed.events].map((e) => [e.id, e.title]))
  const prose = mergeProse(parsed.sceneTexts ?? [], localProse, 'newer', (t) => sceneTitle.get(t.eventId) ?? '', tableBase(part, 'sceneTexts'))
  const chars = mergeTable(parsed.characters, localChars, 'newer', named, tableBase(part, 'characters'))
  const evts  = mergeTable(parsed.events, localEvents, 'newer', named, tableBase(part, 'events'))
  const chaps = mergeTable(parsed.chapters, localChapters, 'newer', named, tableBase(part, 'chapters'))
  const locs  = mergeTable(parsed.locationMarkers, localLocations, 'newer', named, tableBase(part, 'locationMarkers'))
  const itms  = mergeTable(parsed.items, localItems, 'newer', named, tableBase(part, 'items'))
  // The world's own record: its name, description, calendar and settings are merged as any record's are.
  const wrld  = mergeTable([parsed.world], localWorld ? [localWorld] : [], 'newer', named, tableBase(part, 'world'))

  return {
    exportedAt: parsed.exportedAt,
    known: part.at !== undefined || part.file !== undefined,
    characters: { added: chars.added, updated: chars.updated },
    events:     { added: evts.added,  updated: evts.updated  },
    chapters:   { added: chaps.added, updated: chaps.updated },
    locations:  { added: locs.added,  updated: locs.updated  },
    items:      { added: itms.added,  updated: itms.updated  },
    conflicts: [
      ...wrld.conflicts.map((c) => ({ ...c, entity: 'World' })),
      ...chars.conflicts.map((c) => ({ ...c, entity: 'Character' })),
      ...evts.conflicts.map((c) => ({ ...c, entity: 'Scene' })),
      ...chaps.conflicts.map((c) => ({ ...c, entity: 'Chapter' })),
      ...locs.conflicts.map((c) => ({ ...c, entity: 'Location' })),
      ...itms.conflicts.map((c) => ({ ...c, entity: 'Item' })),
      ...prose.conflicts.map((c) => ({ ...c, entity: 'Prose' })),
    ],
  }
}

/**
 * A series' file read and checked, and what bringing it in would add and
 * change here (#698): each part's preview, the series' and every book's, added
 * together, since a series is kept in a folder as one file.
 */
export async function previewSeriesMerge(
  json: string,
  /** When the copies last agreed, and what both held then (\`SyncBase\`); undefined where neither is known. */
  base?: BaseArg,
): Promise<{ preview: MergePreview; parsed: SeriesExportFile }> {
  let raw: unknown
  try { raw = JSON.parse(json) } catch { throw new Error('Invalid file: could not parse JSON') }
  const parsed = readSeriesFile(raw)
  const parts = await Promise.all([parsed.series, ...parsed.books].map((part) => previewOf(part, base)))
  const sum = (key: 'characters' | 'events' | 'chapters' | 'locations' | 'items') => ({
    added: parts.reduce((n, p) => n + p[key].added, 0),
    updated: parts.reduce((n, p) => n + p[key].updated, 0),
  })
  return {
    parsed,
    preview: {
      exportedAt: parsed.exportedAt,
      known: base !== undefined && (typeof base === 'number' || base.at !== undefined || base.ancestor !== undefined),
      characters: sum('characters'),
      events: sum('events'),
      chapters: sum('chapters'),
      locations: sum('locations'),
      items: sum('items'),
      conflicts: parts.flatMap((p) => p.conflicts),
    },
  }
}

/**
 * Apply a previously parsed WorldExportFile to the DB.
 * - 'replace': identical to a normal import (overwrites everything).
 * - 'merge': per-table smart merge — keeps locally-newer records and
 *   local-only records; pulls in incoming additions and newer remote edits.
 */
export async function applyWorldImport(
  parsed: WorldExportFile,
  mode: 'replace' | 'merge',
  prefer: ConflictPreference = 'newer',
  /** A part of a series' file (\`importSeriesData\`), which may come in over a series or its book. */
  asPart = false,
  /**
   * When the two copies last agreed, for a merge, and what both held then
   * (\`SyncBase\`): a field only one copy has changed since is that copy's,
   * whatever \`prefer\` says.
   */
  base?: BaseArg,
): Promise<string> {
  if (mode === 'replace') return importWorldData(parsed, true, asPart)
  const part = partBase(base, parsed.world.id)
  if (!asPart) await refuseOverSeries(parsed.world.id)

  ensureCustody(parsed)
  ensureSparse(parsed)
  const worldId = parsed.world.id

  const [
    localWorld,
    localChars, localItems, localLocs, localLayers,
    localEvents, localChapters, localTimelines,
    localRels, localRelSnaps,
    localCharSnaps, localMovements, localItemPlacements,
    localLocSnaps, localItemSnaps, localItemCustody,
    localTravelModes, localTlRels, localCta,
    localRoutes, localRegions, localRegSnaps, localAnnotations,
    localLoreCats, localLorePages,
    localFactions, localFactionMemberships, localFactionRelationships,
    localKnowledgeFacts, localKnowledgeReveals, localCharacterGoals,
    localSceneTexts, localPlotThreads,
    localMotifs, localWritingLogs, localSprints, localSceneRevisions, localTombstones, localProseNotes, localRevisionTasks,
    localFieldDefs, localFieldValues, localResearch, localSuccessions,
  ] = await Promise.all([
    db.worlds.get(worldId),
    db.characters.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.items.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.locationMarkers.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.mapLayers.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.events.where('worldId').equals(worldId).toArray(),
    db.chapters.where('worldId').equals(worldId).toArray(),
    db.timelines.where('worldId').equals(worldId).toArray(),
    db.relationships.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.relationshipSnapshots.where('worldId').equals(worldId).toArray(),
    db.characterSnapshots.where('worldId').equals(worldId).toArray(),
    db.characterMovements.where('worldId').equals(worldId).toArray(),
    db.itemPlacements.where('worldId').equals(worldId).toArray(),
    db.locationSnapshots.where('worldId').equals(worldId).toArray(),
    db.itemSnapshots.where('worldId').equals(worldId).toArray(),
    db.itemCustody.where('worldId').equals(worldId).toArray(),
    db.travelModes.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.timelineRelationships.where('worldId').equals(worldId).toArray(),
    db.crossTimelineArtifacts.where('worldId').equals(worldId).toArray(),
    db.mapRoutes.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.mapRegions.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.mapRegionSnapshots.where('worldId').equals(worldId).toArray(),
    db.mapAnnotations.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.loreCategories.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.lorePages.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.factions.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.factionMemberships.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.factionRelationships.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.knowledgeFacts.where('worldId').equals(worldId).toArray(),
    db.knowledgeReveals.where('worldId').equals(worldId).toArray(),
    db.characterGoals.where('worldId').equals(worldId).toArray(),
    db.sceneTexts.where('worldId').equals(worldId).toArray(),
    db.plotThreads.where('worldId').equals(worldId).toArray(),
    db.motifs.where('worldId').equals(worldId).toArray(),
    db.writingLogs.where('worldId').equals(worldId).toArray(),
    db.sprints.where('worldId').equals(worldId).toArray(),
    db.sceneRevisions.where('worldId').equals(worldId).toArray(),
    db.tombstones.where('worldId').equals(worldId).toArray(),
    db.proseNotes.where('worldId').equals(worldId).toArray(),
    db.revisionTasks.where('worldId').equals(worldId).toArray(),
    db.customFieldDefs.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.fieldValues.where('worldId').equals(worldId).toArray(),
    db.researchItems.where('worldId').equals(bibleOf(worldId)).toArray(),
    db.successions.where('worldId').equals(bibleOf(worldId)).toArray(),
  ])

  const prose = mergeProse(parsed.sceneTexts ?? [], localSceneTexts, prefer, () => '', tableBase(part, 'sceneTexts'))

  const merged = {
    // The world's own record, merged as any record is: it is on the journal (second plan, Part 1),
    // so a name or a calendar changed here is as much this device's work as a scene.
    world:                localWorld ? mergeOne(localWorld, parsed.world, prefer, tableBase(part, 'world')).record : parsed.world,
    mapLayers:            mergeTable(parsed.mapLayers, localLayers, prefer, undefined, tableBase(part, 'mapLayers')).result,
    locationMarkers:      mergeTable(parsed.locationMarkers, localLocs, prefer, undefined, tableBase(part, 'locationMarkers')).result,
    characters:           mergeTable(parsed.characters, localChars, prefer, undefined, tableBase(part, 'characters')).result,
    items:                mergeTable(parsed.items, localItems, prefer, undefined, tableBase(part, 'items')).result,
    characterSnapshots:   mergeTable(parsed.characterSnapshots, localCharSnaps, prefer, undefined, tableBase(part, 'characterSnapshots')).result,
    characterMovements:   mergeTable(parsed.characterMovements, localMovements, prefer, undefined, tableBase(part, 'characterMovements')).result,
    itemPlacements:       mergeTable(parsed.itemPlacements, localItemPlacements, prefer, undefined, tableBase(part, 'itemPlacements')).result,
    locationSnapshots:    mergeTable(parsed.locationSnapshots, localLocSnaps, prefer, undefined, tableBase(part, 'locationSnapshots')).result,
    itemSnapshots:        mergeTable(parsed.itemSnapshots, localItemSnaps, prefer, undefined, tableBase(part, 'itemSnapshots')).result,
    itemCustody:          mergeTable(parsed.itemCustody ?? [], localItemCustody, prefer, undefined, tableBase(part, 'itemCustody')).result,
    relationships:        mergeTable(parsed.relationships, localRels, prefer, undefined, tableBase(part, 'relationships')).result,
    relationshipSnapshots:mergeTable(parsed.relationshipSnapshots, localRelSnaps, prefer, undefined, tableBase(part, 'relationshipSnapshots')).result,
    timelines:            mergeTable(parsed.timelines, localTimelines, prefer, undefined, tableBase(part, 'timelines')).result,
    chapters:             mergeTable(parsed.chapters, localChapters, prefer, undefined, tableBase(part, 'chapters')).result,
    events:               mergeTable(parsed.events, localEvents, prefer, undefined, tableBase(part, 'events')).result,
    travelModes:          mergeTable(parsed.travelModes, localTravelModes, prefer, undefined, tableBase(part, 'travelModes')).result,
    timelineRelationships:mergeTable(parsed.timelineRelationships, localTlRels, prefer, undefined, tableBase(part, 'timelineRelationships')).result,
    crossTimelineArtifacts:mergeTable(parsed.crossTimelineArtifacts, localCta, prefer, undefined, tableBase(part, 'crossTimelineArtifacts')).result,
    mapRoutes:            mergeTable(parsed.mapRoutes, localRoutes, prefer, undefined, tableBase(part, 'mapRoutes')).result,
    mapRegions:           mergeTable(parsed.mapRegions, localRegions, prefer, undefined, tableBase(part, 'mapRegions')).result,
    mapRegionSnapshots:   mergeTable(parsed.mapRegionSnapshots, localRegSnaps, prefer, undefined, tableBase(part, 'mapRegionSnapshots')).result,
    mapAnnotations:       mergeTable(parsed.mapAnnotations, localAnnotations, prefer, undefined, tableBase(part, 'mapAnnotations')).result,
    loreCategories:       mergeTable(parsed.loreCategories, localLoreCats, prefer, undefined, tableBase(part, 'loreCategories')).result,
    lorePages:            mergeTable(parsed.lorePages, localLorePages, prefer, undefined, tableBase(part, 'lorePages')).result,
    factions:             mergeTable(parsed.factions, localFactions, prefer, undefined, tableBase(part, 'factions')).result,
    factionMemberships:   mergeTable(parsed.factionMemberships, localFactionMemberships, prefer, undefined, tableBase(part, 'factionMemberships')).result,
    factionRelationships: mergeTable(parsed.factionRelationships, localFactionRelationships, prefer, undefined, tableBase(part, 'factionRelationships')).result,
    knowledgeFacts:       mergeTable(parsed.knowledgeFacts ?? [], localKnowledgeFacts, 'newer', undefined, tableBase(part, 'knowledgeFacts')).result,
    knowledgeReveals:     mergeTable(parsed.knowledgeReveals ?? [], localKnowledgeReveals, 'newer', undefined, tableBase(part, 'knowledgeReveals')).result,
    characterGoals:       mergeTable(parsed.characterGoals ?? [], localCharacterGoals, 'newer', undefined, tableBase(part, 'characterGoals')).result,
    // As the reader chose in Load (#808 review): prose both copies changed is listed there, so the choice is theirs.
    sceneTexts:           prose.result,
    plotThreads:          mergeTable(parsed.plotThreads ?? [], localPlotThreads, 'newer', undefined, tableBase(part, 'plotThreads')).result,
    motifs:               mergeTable(parsed.motifs ?? [], localMotifs, 'newer', undefined, tableBase(part, 'motifs')).result,
    proseNotes:           mergeTable(parsed.proseNotes ?? [], localProseNotes, 'newer', undefined, tableBase(part, 'proseNotes')).result,
    revisionTasks:        mergeTable(parsed.revisionTasks ?? [], localRevisionTasks, 'newer', undefined, tableBase(part, 'revisionTasks')).result,
    customFieldDefs:      mergeTable(parsed.customFieldDefs ?? [], localFieldDefs, prefer, undefined, tableBase(part, 'customFieldDefs')).result,
    fieldValues:          mergeTable(parsed.fieldValues ?? [], localFieldValues, prefer, undefined, tableBase(part, 'fieldValues')).result,
    researchItems:        mergeTable(parsed.researchItems ?? [], localResearch, prefer, undefined, tableBase(part, 'researchItems')).result,
    successions:          mergeTable(parsed.successions ?? [], localSuccessions, prefer, undefined, tableBase(part, 'successions')).result,
    bookDrafts:           parsed.bookDrafts, // added to this device's by id, as on import
    writingLogs:          mergeTable(parsed.writingLogs ?? [], localWritingLogs, 'newer', undefined, tableBase(part, 'writingLogs')).result,
    sprints:              mergeTable(parsed.sprints ?? [], localSprints, 'newer', undefined, tableBase(part, 'sprints')).result,
    sceneRevisions:       mergeTable(parsed.sceneRevisions ?? [], localSceneRevisions, 'newer', undefined, tableBase(part, 'sceneRevisions')).result,
    blobs:                parsed.blobs, // blobs: always use incoming (binary, no updatedAt)
    relationshipPositions: parsed.relationshipPositions,
    suppressedIssueIds:   parsed.suppressedIssueIds,
  }

  // ── Deletions ──────────────────────────────────────────────────────────────
  // mergeTable unions by id, so a record the *other* device deleted looks
  // local-only here and would come straight back. Tombstones are what turn "not
  // in the incoming file" into "deliberately removed", so they are applied
  // after the union rather than left to inference.
  const allTombstones = mergeTombstoneSets(localTombstones, parsed.tombstones ?? [])
  const record = merged as unknown as Record<string, Array<{ id: string; updatedAt?: number }>>
  const revived = new Set<string>()
  const removedByTable = new Map<string, string[]>()
  for (const table of Object.keys(record)) {
    const rows = record[table]
    if (!Array.isArray(rows)) continue
    const out = applyTombstones(rows, allTombstones, table)
    record[table] = out.kept
    if (out.removed.length > 0) removedByTable.set(table, out.removed)
    for (const id of out.revived) revived.add(id)
  }

  // Dropping a record from the merged set is not the same as deleting it here.
  // A merge import writes with bulkPut and never deletes (replaceExisting is
  // false, because the payload is already the union), so a record *this* device
  // still holds and the other device deleted is simply left untouched — it
  // survives, and the next push carries it back. Deletions that arrived by
  // tombstone therefore have to be applied to the store explicitly.
  //
  // The other direction — deleted here, still present in the incoming file —
  // needs none of this, since the record is not in the store to begin with.
  // That asymmetry is why only one half of it was covered for so long.
  for (const [table, ids] of removedByTable) {
    const dexieTable = (db as unknown as Record<string, Table<unknown, string> | undefined>)[table]
    if (dexieTable?.bulkDelete) await dexieTable.bulkDelete(ids)
  }
  // Prose cleared on the other copy (#814 review): no tombstone says so, the merge does.
  if (prose.removed.length > 0) await db.sceneTexts.bulkDelete(prose.removed)

  // A record edited after its deletion was kept (see applyTombstones), so its
  // headstone is stale — leaving it would delete the record on the next merge.
  // Merge writes with bulkPut and never deletes, so stale rows have to go
  // explicitly rather than by omission from the merged set.
  const pruned = pruneStaleTombstones(allTombstones, revived)
  const keptIds = new Set(pruned.map((t) => t.id))
  const staleIds = allTombstones.filter((t) => !keptIds.has(t.id)).map((t) => t.id)
  if (staleIds.length > 0) await db.tombstones.bulkDelete(staleIds)
  ;(merged as unknown as Record<string, unknown>).tombstones = pruned

  return importWorldData(merged as WorldExportFile, false, asPart)
}
