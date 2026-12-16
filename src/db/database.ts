import Dexie, { type EntityTable } from 'dexie'
import { generateId } from '@/lib/id'
import { deriveWorldCustody } from '@/lib/custody'
import { sparseWorld, type PersonRecord } from '@/lib/personState'
import { storyOf } from '@/lib/stateEngine'
import type {
  World,
  MapLayer,
  LocationMarker,
  Character,
  Item,
  CharacterSnapshot,
  CharacterMovement,
  ItemPlacement,
  LocationSnapshot,
  ItemSnapshot,
  ItemCustody,
  Relationship,
  RelationshipSnapshot,
  Timeline,
  Chapter,
  WorldEvent,
  BlobEntry,
  TravelMode,
  TimelineRelationship,
  CrossTimelineArtifact,
  MapRoute,
  MapRegion,
  MapRegionSnapshot,
  MapAnnotation,
  LorePage,
  LoreCategory,
  Faction,
  FactionMembership,
  FactionRelationship,
  KnowledgeFact,
  KnowledgeReveal,
  SceneText,
  PlotThread,
  ContinuitySuppression,
  AuditFinding,
  ProseNote,
  RevisionTask,
  CustomFieldDef,
  FieldValue,
  ResearchItem,
  Succession,
  BookDraftRecord,
  EditSuggestion,
  WritingLog,
  WritingSprint,
  Motif,
  SceneRevision,
  CharacterGoal,
} from '@/types'
import type { Operation, Tombstone } from '@/types/operation'

class KathalaDB extends Dexie {
  worlds!: EntityTable<World, 'id'>
  mapLayers!: EntityTable<MapLayer, 'id'>
  locationMarkers!: EntityTable<LocationMarker, 'id'>
  characters!: EntityTable<Character, 'id'>
  items!: EntityTable<Item, 'id'>
  characterSnapshots!: EntityTable<PersonRecord, 'id'>
  characterMovements!: EntityTable<CharacterMovement, 'id'>
  itemPlacements!: EntityTable<ItemPlacement, 'id'>
  relationships!: EntityTable<Relationship, 'id'>
  relationshipSnapshots!: EntityTable<RelationshipSnapshot, 'id'>
  timelines!: EntityTable<Timeline, 'id'>
  chapters!: EntityTable<Chapter, 'id'>
  events!: EntityTable<WorldEvent, 'id'>
  blobs!: EntityTable<BlobEntry, 'id'>
  locationSnapshots!: EntityTable<LocationSnapshot, 'id'>
  itemSnapshots!: EntityTable<ItemSnapshot, 'id'>
  itemCustody!: EntityTable<ItemCustody, 'id'>
  travelModes!: EntityTable<TravelMode, 'id'>
  timelineRelationships!: EntityTable<TimelineRelationship, 'id'>
  crossTimelineArtifacts!: EntityTable<CrossTimelineArtifact, 'id'>
  mapRoutes!: EntityTable<MapRoute, 'id'>
  mapRegions!: EntityTable<MapRegion, 'id'>
  mapRegionSnapshots!: EntityTable<MapRegionSnapshot, 'id'>
  mapAnnotations!: EntityTable<MapAnnotation, 'id'>
  loreCategories!: EntityTable<LoreCategory, 'id'>
  lorePages!: EntityTable<LorePage, 'id'>
  factions!: EntityTable<Faction, 'id'>
  factionMemberships!: EntityTable<FactionMembership, 'id'>
  factionRelationships!: EntityTable<FactionRelationship, 'id'>
  knowledgeFacts!: EntityTable<KnowledgeFact, 'id'>
  knowledgeReveals!: EntityTable<KnowledgeReveal, 'id'>
  characterGoals!: EntityTable<CharacterGoal, 'id'>
  operations!: EntityTable<Operation, 'id'>
  tombstones!: EntityTable<Tombstone, 'id'>
  sceneTexts!: EntityTable<SceneText, 'id'>
  plotThreads!: EntityTable<PlotThread, 'id'>
  continuitySuppressions!: EntityTable<ContinuitySuppression, 'id'>
  auditFindings!: EntityTable<AuditFinding, 'id'>
  proseNotes!: EntityTable<ProseNote, 'id'>
  revisionTasks!: EntityTable<RevisionTask, 'id'>
  customFieldDefs!: EntityTable<CustomFieldDef, 'id'>
  fieldValues!: EntityTable<FieldValue, 'id'>
  researchItems!: EntityTable<ResearchItem, 'id'>
  successions!: EntityTable<Succession, 'id'>
  bookDrafts!: EntityTable<BookDraftRecord, 'id'>
  editSuggestions!: EntityTable<EditSuggestion, 'id'>
  writingLogs!: EntityTable<WritingLog, 'id'>
  sprints!: EntityTable<WritingSprint, 'id'>
  motifs!: EntityTable<Motif, 'id'>
  sceneRevisions!: EntityTable<SceneRevision, 'id'>

  constructor() {
    super('KathalaDB')

    // IMPORTANT: Never remove old .version(N) blocks. Dexie requires the full
    // migration chain to be present so databases at any prior version can upgrade.

    this.version(1).stores({
      worlds: 'id, name, createdAt',
      preferences: 'id',
      mapLayers: 'id, worldId, parentMapId, createdAt',
      locationMarkers: 'id, worldId, mapLayerId, linkedMapLayerId',
      characters: 'id, worldId, name, createdAt',
      items: 'id, worldId, name',
      characterSnapshots: 'id, worldId, characterId, chapterId, [characterId+chapterId]',
      relationships: 'id, worldId, characterAId, characterBId',
      timelines: 'id, worldId, createdAt',
      chapters: 'id, worldId, timelineId, number',
      events: 'id, worldId, chapterId, timelineId, sortOrder',
      blobs: 'id, worldId, createdAt',
    })

    this.version(2).stores({
      characterMovements: 'id, worldId, characterId, chapterId, [characterId+chapterId]',
    })

    this.version(3).stores({
      itemPlacements: 'id, worldId, itemId, chapterId, locationMarkerId, [itemId+chapterId]',
    })

    this.version(4).stores({
      relationshipSnapshots: 'id, worldId, relationshipId, chapterId, [relationshipId+chapterId]',
    })

    this.version(5).stores({
      relationships: 'id, worldId, characterAId, characterBId, startChapterId',
    }).upgrade((tx) => {
      return tx.table('relationships').toCollection().modify((r) => {
        if (r.startChapterId === undefined) r.startChapterId = null
      })
    })

    this.version(6).stores({}).upgrade((tx) => {
      return tx.table('mapLayers').toCollection().modify((l) => {
        if (l.scalePixelsPerUnit === undefined) l.scalePixelsPerUnit = null
        if (l.scaleUnit === undefined) l.scaleUnit = null
      })
    })

    this.version(7).stores({
      locationSnapshots: 'id, worldId, locationMarkerId, chapterId, [locationMarkerId+chapterId]',
      itemSnapshots: 'id, worldId, itemId, chapterId, [itemId+chapterId]',
    })

    this.version(8).stores({}).upgrade((tx) => {
      return tx.table('chapters').toCollection().modify((ch) => {
        if (ch.notes === undefined) ch.notes = ''
      })
    })

    this.version(9).stores({
      travelModes: 'id, worldId',
    }).upgrade((tx) => {
      tx.table('chapters').toCollection().modify((ch) => {
        if (ch.travelDays === undefined) ch.travelDays = null
      })
      return tx.table('characterSnapshots').toCollection().modify((s) => {
        if (s.travelModeId === undefined) s.travelModeId = null
      })
    })

    // ── v10: Events become the primary time unit ──────────────────────────────
    // All snapshot tables migrate chapterId → eventId.
    // For each chapter with no events, a synthetic event is created so existing
    // snapshots have a valid eventId to point to.
    // Relationship.startChapterId → startEventId.
    // WorldEvent gains travelDays (moved from Chapter).
    this.version(10).stores({
      characterSnapshots: 'id, worldId, characterId, eventId, [characterId+eventId]',
      characterMovements: 'id, worldId, characterId, eventId, [characterId+eventId]',
      itemPlacements: 'id, worldId, itemId, eventId, locationMarkerId, [itemId+eventId]',
      relationshipSnapshots: 'id, worldId, relationshipId, eventId, [relationshipId+eventId]',
      locationSnapshots: 'id, worldId, locationMarkerId, eventId, [locationMarkerId+eventId]',
      itemSnapshots: 'id, worldId, itemId, eventId, [itemId+eventId]',
      relationships: 'id, worldId, characterAId, characterBId, startEventId',
    }).upgrade(async (tx) => {
      // 1. Load chapters and existing events
      const chapters: Array<{
        id: string; worldId: string; timelineId: string; title: string
        travelDays: number | null; createdAt: number; updatedAt: number
      }> = await tx.table('chapters').toArray()

      const existingEvents: Array<{ id: string; chapterId: string; sortOrder: number }> =
        await tx.table('events').toArray()

      // 2. Group events by chapterId, sorted by sortOrder
      const eventsByChapterId = new Map<string, typeof existingEvents>()
      for (const ev of existingEvents) {
        const arr = eventsByChapterId.get(ev.chapterId) ?? []
        arr.push(ev)
        eventsByChapterId.set(ev.chapterId, arr)
      }

      // 3. Build chapterId → representative eventId map
      //    Use first existing event, or create a synthetic placeholder
      const chapToEventId = new Map<string, string>()
      const syntheticEvents: object[] = []
      const firstEventByChapterId = new Map<string, string>() // for travelDays transfer

      for (const ch of chapters) {
        const chEvents = (eventsByChapterId.get(ch.id) ?? [])
          .slice().sort((a, b) => a.sortOrder - b.sortOrder)

        if (chEvents.length > 0) {
          chapToEventId.set(ch.id, chEvents[0].id)
          firstEventByChapterId.set(ch.id, chEvents[0].id)
        } else {
          const syntheticId = generateId()
          syntheticEvents.push({
            id: syntheticId,
            worldId: ch.worldId,
            chapterId: ch.id,
            timelineId: ch.timelineId,
            title: ch.title,
            description: '',
            locationMarkerId: null,
            involvedCharacterIds: [],
            involvedItemIds: [],
            tags: [],
            sortOrder: 0,
            travelDays: ch.travelDays ?? null,
            createdAt: ch.createdAt,
            updatedAt: ch.updatedAt,
          })
          chapToEventId.set(ch.id, syntheticId)
        }
      }

      if (syntheticEvents.length > 0) {
        await tx.table('events').bulkAdd(syntheticEvents)
      }

      // 4. Add travelDays to all existing events
      //    First event in a chapter inherits the chapter's travelDays
      const chapterTravelDays = new Map(chapters.map((c) => [c.id, c.travelDays ?? null]))
      await tx.table('events').toCollection().modify((ev) => {
        if (ev.travelDays === undefined) {
          const isFirst = firstEventByChapterId.get(ev.chapterId) === ev.id
          ev.travelDays = isFirst ? (chapterTravelDays.get(ev.chapterId) ?? null) : null
        }
      })

      // 5. Re-key all snapshot tables: chapterId → eventId
      await tx.table('characterSnapshots').toCollection().modify((s) => {
        s.eventId = chapToEventId.get(s.chapterId) ?? s.chapterId
        delete s.chapterId
      })
      await tx.table('characterMovements').toCollection().modify((s) => {
        s.eventId = chapToEventId.get(s.chapterId) ?? s.chapterId
        delete s.chapterId
      })
      await tx.table('itemPlacements').toCollection().modify((s) => {
        s.eventId = chapToEventId.get(s.chapterId) ?? s.chapterId
        delete s.chapterId
      })
      await tx.table('locationSnapshots').toCollection().modify((s) => {
        s.eventId = chapToEventId.get(s.chapterId) ?? s.chapterId
        delete s.chapterId
      })
      await tx.table('itemSnapshots').toCollection().modify((s) => {
        s.eventId = chapToEventId.get(s.chapterId) ?? s.chapterId
        delete s.chapterId
      })
      await tx.table('relationshipSnapshots').toCollection().modify((s) => {
        s.eventId = chapToEventId.get(s.chapterId) ?? s.chapterId
        delete s.chapterId
      })

      // 6. Migrate Relationship.startChapterId → startEventId
      await tx.table('relationships').toCollection().modify((r) => {
        r.startEventId = r.startChapterId != null
          ? (chapToEventId.get(r.startChapterId) ?? null)
          : null
        delete r.startChapterId
      })

      // 7. Strip travelDays from chapters (now lives on events)
      await tx.table('chapters').toCollection().modify((ch) => {
        delete ch.travelDays
      })
    })

    // v11: add travelModeId and notes to characterMovements (backfill nulls)
    this.version(11).stores({}).upgrade(async (tx) => {
      await tx.table('characterMovements').toCollection().modify((m: Record<string, unknown>) => {
        if (!('travelModeId' in m)) m.travelModeId = null
        if (!('notes' in m)) m.notes = ''
      })
    })

    // v12: add color to characters (backfill null)
    this.version(12).stores({}).upgrade(async (tx) => {
      await tx.table('characters').toCollection().modify((c: Record<string, unknown>) => {
        if (!('color' in c)) c.color = null
      })
    })

    // v13: add sortKey to four snapshot tables using the original formula.
    // v31 will recompute to the fractional formula; v30 adds the missing three tables.
    this.version(13).stores({
      characterSnapshots: 'id, worldId, characterId, eventId, [characterId+eventId], [worldId+characterId+sortKey]',
      locationSnapshots: 'id, worldId, locationMarkerId, eventId, [locationMarkerId+eventId], [worldId+locationMarkerId+sortKey]',
      itemSnapshots: 'id, worldId, itemId, eventId, [itemId+eventId], [worldId+itemId+sortKey]',
      relationshipSnapshots: 'id, worldId, relationshipId, eventId, [relationshipId+eventId], [worldId+relationshipId+sortKey]',
    }).upgrade(async (tx) => {
      // Build lookup maps from events and chapters
      const events: Array<{ id: string; chapterId: string; sortOrder: number }> =
        await tx.table('events').toArray()
      const chapters: Array<{ id: string; number: number }> =
        await tx.table('chapters').toArray()

      const eventById = new Map(events.map((e) => [e.id, e]))
      const chapterNumberById = new Map(chapters.map((c) => [c.id, c.number]))

      const getSortKey = (eventId: string): number => {
        const ev = eventById.get(eventId)
        if (!ev) return 0
        const chapNum = chapterNumberById.get(ev.chapterId) ?? 0
        return chapNum * 10_000 + ev.sortOrder
      }

      const snapshotTables = [
        'characterSnapshots', 'locationSnapshots', 'itemSnapshots', 'relationshipSnapshots',
      ]
      for (const tableName of snapshotTables) {
        await tx.table(tableName).toCollection().modify((s: Record<string, unknown>) => {
          if (s.sortKey === undefined) {
            s.sortKey = getSortKey(s.eventId as string)
          }
        })
      }
    })

    // v14: timeline relationships and cross-timeline artifacts (purely additive)
    this.version(14).stores({
      timelineRelationships: 'id, worldId, sourceTimelineId, targetTimelineId',
      crossTimelineArtifacts: 'id, worldId, itemId, originTimelineId, encounterTimelineId',
    })

    // v15: persistent map routes and region polygons (purely additive)
    this.version(15).stores({
      mapRoutes: 'id, worldId, mapLayerId',
      mapRegions: 'id, worldId, mapLayerId',
      mapRegionSnapshots: 'id, worldId, regionId, eventId, [regionId+eventId]',
    })

    // v16: free-text map annotations (purely additive)
    this.version(16).stores({
      mapAnnotations: 'id, worldId, mapLayerId',
    })

    // v17: add linkedMapLayerId to map regions (backfill null)
    this.version(17).stores({}).upgrade(async (tx) => {
      await tx.table('mapRegions').toCollection().modify((r: Record<string, unknown>) => {
        if (!('linkedMapLayerId' in r)) r.linkedMapLayerId = null
      })
    })

    // v18: add per-world theme (backfill null = inherit global theme)
    this.version(18).stores({}).upgrade(async (tx) => {
      await tx.table('worlds').toCollection().modify((w: Record<string, unknown>) => {
        if (!('theme' in w)) w.theme = null
      })
    })

    // v19: lore pages and categories (purely additive)
    this.version(19).stores({
      loreCategories: 'id, worldId, sortOrder',
      lorePages: 'id, worldId, categoryId, updatedAt',
    })

    // v20: lore page entity links and timeline visibility (backfill)
    this.version(20).stores({}).upgrade(async (tx) => {
      await tx.table('lorePages').toCollection().modify((p: Record<string, unknown>) => {
        if (!('linkedEntityIds' in p)) p.linkedEntityIds = []
        if (!('visibleFromEventId' in p)) p.visibleFromEventId = null
      })
    })

    // v21: factions and faction memberships (purely additive)
    this.version(21).stores({
      factions: 'id, worldId',
      factionMemberships: 'id, worldId, factionId, characterId',
    })

    // v22: add factionId to map regions (backfill null)
    this.version(22).stores({}).upgrade(async (tx) => {
      await tx.table('mapRegions').toCollection().modify((r: Record<string, unknown>) => {
        if (!('factionId' in r)) r.factionId = null
      })
    })

    // v23: index factionId on mapRegions so we can query by owning faction
    this.version(23).stores({
      mapRegions: 'id, worldId, mapLayerId, factionId',
    })

    // v24: add factionId to locationMarkers (backfill null, then index)
    this.version(24).stores({
      locationMarkers: 'id, worldId, mapLayerId, linkedMapLayerId, factionId',
    }).upgrade(async (tx) => {
      await tx.table('locationMarkers').toCollection().modify((m: Record<string, unknown>) => {
        if (!('factionId' in m)) m.factionId = null
      })
    })

    // v25: inter-faction relationships (stance: allied | neutral | hostile)
    this.version(25).stores({
      factionRelationships: 'id, worldId, factionAId, factionBId',
    })

    // v26: event status ('idea' | 'outline' | 'draft' | 'revised' | 'final'); backfill 'draft'
    this.version(26).stores({}).upgrade(async (tx) => {
      await tx.table('events').toCollection().modify((ev: Record<string, unknown>) => {
        if (!('status' in ev)) ev.status = 'draft'
      })
    })

    // v27: event POV character; backfill null
    this.version(27).stores({}).upgrade(async (tx) => {
      await tx.table('events').toCollection().modify((ev: Record<string, unknown>) => {
        if (!('povCharacterId' in ev)) ev.povCharacterId = null
      })
    })

    // v28: flashback flag on events; backfill false
    this.version(28).stores({}).upgrade(async (tx) => {
      await tx.table('events').toCollection().modify((ev: Record<string, unknown>) => {
        if (!('isFlashback' in ev)) ev.isFlashback = false
      })
    })

    // v29: per-world stale snapshot threshold for continuity checker; backfill 5
    this.version(29).stores({}).upgrade(async (tx) => {
      await tx.table('worlds').toCollection().modify((w: Record<string, unknown>) => {
        if (!('continuityStaleThreshold' in w)) w.continuityStaleThreshold = 5
      })
    })

    // v30: add sortKey compound indexes to itemPlacements, characterMovements, and
    // mapRegionSnapshots — the three tables omitted from v13 — and backfill sortKey
    // using the v13 formula so v31 can recompute them uniformly.
    this.version(30).stores({
      itemPlacements: 'id, worldId, itemId, eventId, locationMarkerId, [itemId+eventId], [worldId+itemId+sortKey]',
      characterMovements: 'id, worldId, characterId, eventId, [characterId+eventId], [worldId+characterId+sortKey]',
      mapRegionSnapshots: 'id, worldId, regionId, eventId, [regionId+eventId], [worldId+regionId+sortKey]',
    }).upgrade(async (tx) => {
      const events: Array<{ id: string; chapterId: string; sortOrder: number }> =
        await tx.table('events').toArray()
      const chapters: Array<{ id: string; number: number }> =
        await tx.table('chapters').toArray()

      const eventById = new Map(events.map((e) => [e.id, e]))
      const chapterNumberById = new Map(chapters.map((c) => [c.id, c.number]))

      const getSortKey = (eventId: string): number => {
        const ev = eventById.get(eventId)
        if (!ev) return 0
        const chapNum = chapterNumberById.get(ev.chapterId) ?? 0
        return chapNum * 10_000 + ev.sortOrder
      }

      for (const tableName of ['itemPlacements', 'characterMovements', 'mapRegionSnapshots']) {
        await tx.table(tableName).toCollection().modify((s: Record<string, unknown>) => {
          if (s.sortKey === undefined) {
            s.sortKey = getSortKey(s.eventId as string)
          }
        })
      }
    })

    // v31: switch sortKey to fractional scheme (chapter.number + event.sortOrder / 1_000_000)
    // to eliminate overlap when sortOrder ≥ 10_000. Recomputes all seven snapshot tables.
    this.version(31).stores({}).upgrade(async (tx) => {
      const events: Array<{ id: string; chapterId: string; sortOrder: number }> =
        await tx.table('events').toArray()
      const chapters: Array<{ id: string; number: number }> =
        await tx.table('chapters').toArray()

      const eventById = new Map(events.map((e) => [e.id, e]))
      const chapterNumberById = new Map(chapters.map((c) => [c.id, c.number]))

      const getSortKey = (eventId: string): number => {
        const ev = eventById.get(eventId)
        if (!ev) return 0
        const chapNum = chapterNumberById.get(ev.chapterId) ?? 0
        return chapNum + ev.sortOrder / 1_000_000
      }

      const allTables = [
        'characterSnapshots', 'locationSnapshots', 'itemSnapshots', 'relationshipSnapshots',
        'itemPlacements', 'characterMovements', 'mapRegionSnapshots',
      ]
      for (const tableName of allTables) {
        await tx.table(tableName).toCollection().modify((s: Record<string, unknown>) => {
          s.sortKey = getSortKey(s.eventId as string)
        })
      }
    })

    // v32: continuity suppressions moved from localStorage into IndexedDB so they
    // round-trip with world export/import and are not silently lost on device change.
    this.version(32).stores({
      continuitySuppressions: 'id, worldId, issueId, [worldId+issueId]',
    })

    // v33: explicit in-world time on events (absolute story-day) so flashbacks
    // and flash-forwards can be placed on the chronological timeline
    // independent of narrative order. Non-indexed; backfill null on existing rows.
    this.version(33).stores({}).upgrade(async (tx) => {
      await tx.table('events').toCollection().modify((e: Record<string, unknown>) => {
        if (e.inWorldTime === undefined) e.inWorldTime = null
      })
    })

    // v34: character knowledge — facts and per-character "learned at" reveals,
    // so "who knows what, when" can be read relative to the chapter cursor.
    this.version(34).stores({
      knowledgeFacts: 'id, worldId',
      knowledgeReveals: 'id, worldId, factId, characterId, eventId',
    })

    // v35: a reader-clock on each fact (when the reader learns it), so the
    // reader-vs-character knowledge gap (dramatic irony / withheld info) can be
    // read at the cursor. Non-indexed; backfill null (= derive from POV).
    this.version(35).stores({}).upgrade(async (tx) => {
      await tx.table('knowledgeFacts').toCollection().modify((f: Record<string, unknown>) => {
        if (f.readerLearnsAtEventId === undefined) f.readerLearnsAtEventId = null
      })
    })

    // v36: an origin event on each fact (when it becomes true/knowable), so the
    // continuity checker can flag anachronistic knowledge. Backfill null.
    this.version(36).stores({}).upgrade(async (tx) => {
      await tx.table('knowledgeFacts').toCollection().modify((f: Record<string, unknown>) => {
        if (f.originEventId === undefined) f.originEventId = null
      })
    })

    // v37: dramatic-intensity rating on events for the pacing curve. Backfill null.
    this.version(37).stores({}).upgrade(async (tx) => {
      await tx.table('events').toCollection().modify((e: Record<string, unknown>) => {
        if (e.tension === undefined) e.tension = null
      })
    })

    // v38: story-structure beat marker on events (Inciting Incident, Midpoint, …). Backfill null.
    this.version(38).stores({}).upgrade(async (tx) => {
      await tx.table('events').toCollection().modify((e: Record<string, unknown>) => {
        if (e.structureBeat === undefined) e.structureBeat = null
      })
    })

    // v39: manuscript prose per scene, keyed to its event.
    this.version(39).stores({
      sceneTexts: 'id, worldId, eventId',
    })

    // v40: explicit "@"-mentions on events (referenced but not present). Backfill [].
    this.version(40).stores({}).upgrade(async (tx) => {
      await tx.table('events').toCollection().modify((e: Record<string, unknown>) => {
        if (e.mentionedCharacterIds === undefined) e.mentionedCharacterIds = []
      })
    })

    // v41: plot-thread / subplot tracking. New table + backfill threadIds on events.
    this.version(41).stores({
      plotThreads: 'id, worldId',
    }).upgrade(async (tx) => {
      await tx.table('events').toCollection().modify((e: Record<string, unknown>) => {
        if (e.threadIds === undefined) e.threadIds = []
      })
    })

    // v42: per-chapter word-count goals. Backfill existing chapters to null.
    this.version(42).stores({}).upgrade(async (tx) => {
      await tx.table('chapters').toCollection().modify((c: Record<string, unknown>) => {
        if (c.wordGoal === undefined) c.wordGoal = null
      })
    })

    // v43: normalise map layers that predate the parentMapId field so a missing
    // value reads as a top-level map (null), not an absent/undefined one. Without
    // this, such layers fall outside the root filter and could be mistaken for
    // orphans by the DB-health scan.
    this.version(43).stores({}).upgrade(async (tx) => {
      await tx.table('mapLayers').toCollection().modify((l: Record<string, unknown>) => {
        if (l.parentMapId === undefined) l.parentMapId = null
      })
    })

    // v44: map levels (floors). Existing layers are standalone maps.
    this.version(44).stores({
      mapLayers: 'id, worldId, parentMapId, levelGroupId, createdAt',
    }).upgrade(async (tx) => {
      await tx.table('mapLayers').toCollection().modify((l: Record<string, unknown>) => {
        if (l.levelGroupId === undefined) l.levelGroupId = null
        if (l.levelIndex === undefined) l.levelIndex = 0
        if (l.levelLabel === undefined) l.levelLabel = ''
      })
    })

    // v45: in-world calendar (per world) and character birth dates. Backfill null.
    this.version(45).stores({}).upgrade(async (tx) => {
      await tx.table('worlds').toCollection().modify((w: Record<string, unknown>) => {
        if (w.calendar === undefined) w.calendar = null
      })
      await tx.table('characters').toCollection().modify((c: Record<string, unknown>) => {
        if (c.birthDate === undefined) c.birthDate = null
      })
    })

    // v46: writing-progress log (per world × day) and a book-level word target.
    this.version(46).stores({
      writingLogs: 'id, worldId, [worldId+date]',
    }).upgrade(async (tx) => {
      await tx.table('worlds').toCollection().modify((w: Record<string, unknown>) => {
        if (w.wordTarget === undefined) w.wordTarget = null
      })
    })

    // v47: motif / theme tracking. New table + backfill motifIds on events.
    this.version(47).stores({
      motifs: 'id, worldId',
    }).upgrade(async (tx) => {
      await tx.table('events').toCollection().modify((e: Record<string, unknown>) => {
        if (e.motifIds === undefined) e.motifIds = []
      })
    })

    // v48: scene revision history. New table only; existing scenes have no past
    // versions until their next edit.
    this.version(48).stores({
      sceneRevisions: 'id, worldId, eventId, [eventId+createdAt]',
    })

    // v49: manuscript deadline for the writing-progress projection. Backfill null.
    this.version(49).stores({}).upgrade(async (tx) => {
      await tx.table('worlds').toCollection().modify((w: Record<string, unknown>) => {
        if (w.targetDate === undefined) w.targetDate = null
      })
    })

    // v50: per-timeline day offset so historically-shifted timelines line up in
    // chronological merges and on the calendar. Backfill 0.
    this.version(50).stores({}).upgrade(async (tx) => {
      await tx.table('timelines').toCollection().modify((t: Record<string, unknown>) => {
        if (t.dayOffset === undefined) t.dayOffset = 0
      })
    })

    // v51: character goals & motivations (want / need / fear / flaw), optionally
    // scoped to a stretch of the story. Purely additive — a new table only.
    this.version(51).stores({
      characterGoals: 'id, worldId, characterId, type, startEventId, endEventId',
    })

    // v52: the local-first operation journal (#115). Two new tables plus a
    // `version` field backfilled onto journalled records. Additive — a world
    // that never syncs simply accumulates operations that get pruned.
    this.version(52).stores({
      operations: 'id, worldId, entityType, entityId, seq, [worldId+seq], [entityType+entityId]',
      tombstones: 'id, worldId, entityType, entityId, [entityType+entityId]',
    }).upgrade(async (tx) => {
      // Existing records predate versioning; they all start at 1 so the first
      // journalled write has a coherent baseVersion to build on.
      await tx.table('characters').toCollection().modify((c) => {
        if (typeof c.version !== 'number') c.version = 1
      })
    })

    // v53: a picture for a location. Not indexed — it is only ever read through
    // the marker that owns it, never queried by. Backfilled to null so the
    // field exists everywhere rather than being absent on older records and
    // present on new ones.
    this.version(53).stores({}).upgrade(async (tx) => {
      await tx.table('locationMarkers').toCollection().modify((m) => {
        if (m.imageId === undefined) m.imageId = null
      })
    })

    /*
      Drops `preferences`, which was declared in v1 and never read or written.

      It carried an `AppPreferences` record with `theme: 'dark' | 'light'` — an
      intention that was never built, and one that became actively misleading
      once Paper shipped as a real light theme: a reader of this file would
      reasonably conclude the app has a light/dark mode somewhere.

      `null` is how Dexie deletes a store, and it belongs in a *new* version
      rather than by editing v1, whose declaration stays exactly where it is —
      a database still sitting at any earlier version has to be able to walk
      the whole chain. Nothing is lost: nothing ever wrote a row.
    */
    this.version(54).stores({ preferences: null })

    /*
      v55: a writer's own word for a `custom` location type.

      Not indexed and not backfilled — unlike v53's `imageId`, which was given a
      null everywhere so the field would exist on every record. There is nothing
      to backfill *to* here: absent and empty mean the same thing, and
      `locationTypeLabel` reads both as "no label", so writing a value onto
      every marker in every world would be churn that changes nothing.

      Declared as a version anyway. The store list is unchanged, but the chain
      has to record that this is where the field arrives.
    */
    this.version(55).stores({})

    /*
      v56: a place may exist before it is on a map.

      `mapLayerId` becomes nullable. Nothing is backfilled and nothing needs to
      be — every record written before now has a layer, and that is still
      exactly what it means. The version exists so the chain records where the
      field changed shape.

      A place was a pin, which meant a world with no map could hold no places
      at all: no Setting on a scene, nothing in a character's Current Location,
      and no way to make one. A novel set in a kitchen and an office could
      record none of it, while forty screens outside Maps consume places and
      almost all of them need only which place it is.
    */
    this.version(56).stores({})

    /*
      v57: somebody in a scene from elsewhere — on the phone, on a radio
      (`WorldEvent.remoteCharacterIds`).

      Not indexed and not backfilled, as v55: absent and empty mean the same,
      and every reader takes it as `?? []`. Writer run 8 had a character on the
      phone through a scene, and only two ways to say so — on stage, which put
      him at a place he was not, or mentioned, which said he never appeared.
    */
    this.version(57).stores({})

    /*
      v58: timelines in the order the writer sets (`Timeline.position`).

      Not indexed — a world has a handful, sorted in memory. Backfilled by
      creation time, which is the order the tabs had settled into wherever they
      had one at all: `useTimelines` read them in id order, which is random, so
      writer run 10's three eras sat as The Compact, The Mercy, The Quiet.
    */
    this.version(58).stores({}).upgrade(async (tx) => {
      const all = await tx.table('timelines').toArray() as Array<{ id: string; worldId: string; createdAt: number }>
      const byWorld = new Map<string, typeof all>()
      for (const t of all) byWorld.set(t.worldId, [...(byWorld.get(t.worldId) ?? []), t])
      for (const list of byWorld.values()) {
        list.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
        for (const [position, t] of list.entries()) await tx.table('timelines').update(t.id, { position })
      }
    })

    /*
      v59: the words that would give a fact away (`KnowledgeFact.spoilerWords`).

      Not indexed and not backfilled, as v55: absent and empty mean the same —
      nothing to match but the fact's tags and title.
    */
    this.version(59).stores({})

    /*
      v60 — what an AI audit found (run-10 plan, Part 5): the findings whose
      quotes were all in the book when the reply was pasted back. Device-local,
      like the journal: not in .pwk or .pwb, and not journalled, since an audit
      is a reading of the book rather than an edit to it.
    */
    this.version(60).stores({ auditFindings: 'id, worldId' })

    /*
      v61 — item custody as statements (next-plan.md, Part B1;
      docs/records/part-b1-custody.md): one row per statement about an item at
      a scene — who has it, where it was put — instead of reading custody off
      people's whole-state records, where every later record copied it.

      Backfilled for every world from the records it has, keeping only the
      changes (`deriveWorldCustody`), the walk the probe measured over the
      Library. The records it reads are left exactly as they are.
    */
    this.version(61).stores({ itemCustody: 'id, worldId, itemId, eventId, holderId, [itemId+eventId]' }).upgrade(async (tx) => {
      const rows = (name: string) => tx.table(name).toArray()
      const [worlds, events, chapters, timelines, items, snapshots, placements] = await Promise.all([
        rows('worlds'), rows('events'), rows('chapters'), rows('timelines'), rows('items'), rows('characterSnapshots'), rows('itemPlacements'),
      ])
      const of = <T extends { worldId: string }>(list: T[], worldId: string) => list.filter((r) => r.worldId === worldId)
      const now = Date.now()
      for (const world of worlds as World[]) {
        const { rows: custody } = deriveWorldCustody({
          worldId: world.id, pinsSetClock: world.pinsSetClock,
          events: of(events as WorldEvent[], world.id), chapters: of(chapters as Chapter[], world.id), timelines: of(timelines as Timeline[], world.id),
          items: of(items as Item[], world.id), snapshots: of(snapshots as CharacterSnapshot[], world.id), placements: of(placements as ItemPlacement[], world.id),
          now,
        })
        if (custody.length) await tx.table('itemCustody').bulkAdd(custody)
      }
    })

    /*
      v62 — a person's state as sparse statements (next-plan.md, Part B2): each
      record keeps only the facets that change at its scene (`sparseWorld`),
      and the header's places, and loses its inventory, which v61 made
      custody's. Every scene reads as it did; what goes are the copies that
      stopped a correction at the next record.
    */
    this.version(62).stores({}).upgrade(async (tx) => {
      const rows = (name: string) => tx.table(name).toArray()
      const [worlds, events, chapters, timelines, snapshots] = await Promise.all([
        rows('worlds'), rows('events'), rows('chapters'), rows('timelines'), rows('characterSnapshots'),
      ])
      const of = <T extends { worldId: string }>(list: T[], worldId: string) => list.filter((r) => r.worldId === worldId)
      for (const world of worlds as World[]) {
        const own = of(snapshots as PersonRecord[], world.id)
        if (own.length === 0) continue
        const scenes = of(events as WorldEvent[], world.id)
        const story = storyOf(scenes, of(chapters as Chapter[], world.id), of(timelines as Timeline[], world.id), { pinsSetClock: world.pinsSetClock })
        await tx.table('characterSnapshots').bulkPut(sparseWorld(own, scenes, story))
      }
    })

    /*
      v63 — notes on the prose (editorial-plan.md, R1): each pinned to a
      passage by its words (`noteAnchor.ts`). A new table; nothing to upgrade.
    */
    this.version(63).stores({ proseNotes: 'id, worldId, eventId' })

    /*
      v64 — named drafts of the book (editorial-plan.md, R3): the book's prose
      and structure as it stood when saved, gzipped. A new table.
    */
    this.version(64).stores({ bookDrafts: 'id, worldId, createdAt' })

    /*
      v65 — an editor's changes, brought in from their Word file and waiting
      to be accepted or rejected (editorial-plan.md, R4). A new table.
    */
    this.version(65).stores({ editSuggestions: 'id, worldId, eventId, importId' })

    /*
      v66 — revision tasks (editorial-plan.md, R5): the work a review asks
      for, each linked to what it is about. A new table, journalled.
    */
    this.version(66).stores({ revisionTasks: 'id, worldId' })

    /*
      v67 — a series (issue #698): a world may be a series, holding the bible
      its books share, and a book may belong to one. Indexed so a series' books
      are found by it. No record changes: a world is a book on its own until the
      writer makes a series.
    */
    this.version(67).stores({ worlds: 'id, name, createdAt, seriesId' })
    /*
      Custom fields (issue #699): the fields a writer defines for characters,
      places and items, and the values said over time, one row per entity,
      field and scene (custom-fields-plan.md, D-4). Fixed values are on the
      entity records, which need no index. Nothing to move: a world starts with none.
    */
    this.version(68).stores({
      customFieldDefs: 'id, worldId, kind',
      fieldValues: 'id, worldId, defId, entityId, eventId',
    })
    /*
      Research and reference material (issue #700): the writer's sources, each
      attached to what it informs. Files are in `blobs`, as images are. A
      world starts with none, so nothing moves.
    */
    this.version(69).stores({ researchItems: 'id, worldId, kind' })
    /*
      A family tree (issue #702): what is inherited and by whom. Kinship itself
      is a field of relationships and *never on stage* one of characters, and
      neither needs an index, so only the new table is declared. A world starts
      with none, so nothing moves.
    */
    this.version(70).stores({ successions: 'id, worldId' })
    /*
      Writing sprints (issue #706): one row per sprint. The writing log gains
      `added` and `cut` beside its net, which needs no index; a day logged
      before keeps its net alone and is read by it (sprints-plan.md, D-2).
    */
    this.version(71).stores({ sprints: 'id, worldId' })
  }
}

export const db = new KathalaDB()

/*
  A series' bible (issue #698, D-1). A book in a series keeps its cast, items,
  places and maps, factions and lore in its series, the rows' `worldId` the
  series' id, so an edit made in one book is in all of them. These are the
  tables it holds; every other table is a book's own. Images go with whatever
  shows them: a shared character's portrait is the series'.
*/
export const SHARED = [
  'characters', 'relationships', 'items',
  'mapLayers', 'locationMarkers', 'mapRoutes', 'mapRegions', 'mapAnnotations', 'travelModes',
  'factions', 'factionMemberships', 'factionRelationships',
  'loreCategories', 'lorePages',
  'customFieldDefs', 'researchItems', 'successions',
] as const satisfies ReadonlyArray<keyof KathalaDB>
export type SharedTable = (typeof SHARED)[number]

/*
  Each book's series, known without a read. A book's shared rows are read by
  `bibleOf(worldId)` in hundreds of places, many inside transactions that name
  their tables, where a read of \`worlds\` would be refused. So the map is loaded
  when the database opens, kept by the worlds table's own hooks as each write
  happens, and read again whenever the worlds change, which another tab's write
  also announces.
*/
const seriesOf = new Map<string, string>()
const remember = (w: Pick<World, 'id' | 'seriesId'> | undefined) => {
  if (!w) return
  if (w.seriesId) seriesOf.set(w.id, w.seriesId)
  else seriesOf.delete(w.id)
}

/** Where a world's shared rows are: its series' id for a book in a series, and its own id otherwise. */
export function bibleOf(worldId: string): string
export function bibleOf(worldId: string | null | undefined): string | null
export function bibleOf(worldId: string | null | undefined): string | null {
  if (!worldId) return null
  return seriesOf.get(worldId) ?? worldId
}

// Sticky: on every open, not the first only, so a database deleted and opened again is read afresh.
db.on('ready', async () => {
  seriesOf.clear()
  for (const w of await db.worlds.toArray()) remember(w)
}, true)
db.worlds.hook('creating', (_key, obj) => { remember(obj) })
db.worlds.hook('updating', (mods, key, obj) => {
  const seriesId = 'seriesId' in mods ? (mods as Partial<World>).seriesId : obj.seriesId
  remember({ id: String(key), seriesId })
})
db.worlds.hook('deleting', (key) => { seriesOf.delete(String(key)) })
/**
 * A book's own records of a shared entity (issue #698). A shared character has
 * records in each book of its series, and a read by the character finds them
 * all; what is true in a book is read from that book's. A world on its own, or
 * none named, has nothing to keep apart, and its rows come back as they are.
 */
export function inBook<T extends { worldId: string }>(rows: T[], worldId: string | null | undefined): T[] {
  if (!worldId || bibleOf(worldId) === worldId) return rows
  return rows.filter((r) => r.worldId === worldId)
}

/**
 * A world's family: a book in a series, its series, and the series' other books; for a world on its own, itself.
 * What a delete of a shared row may reach, since a shared character's snapshots are in each book.
 */
export function familyOf(worldId: string): string[] {
  const series = seriesOf.get(worldId) ?? worldId
  const books = [...seriesOf].filter(([, s]) => s === series).map(([book]) => book)
  return books.length ? [series, ...books] : [worldId]
}

/*
  Every write of a shared row lands in the bible, whatever path made it: a
  journalled create, a bulk import, an AI import, a section import. The hook
  moves the row's worldId (and the caller's object with it) from the book to
  its series; for a world on its own, \`bibleOf\` is the world, and nothing moves.
*/
for (const name of SHARED) {
  const table = db.table(name)
  table.hook('creating', (_key, obj: { worldId?: string }) => {
    if (obj.worldId) obj.worldId = bibleOf(obj.worldId)
  })
  table.hook('updating', (mods: { worldId?: unknown }) => {
    if (typeof mods.worldId === 'string' && bibleOf(mods.worldId) !== mods.worldId) return { worldId: bibleOf(mods.worldId) }
    return undefined
  })
}

/*
  How far a world's prose has moved on this device (#814 review). A scene's
  text is saved outside the journal (\`setSceneText\`), so folder sync could not
  see a prose-only edit; a count of rows and the latest time it was written
  missed an edit stamped by a clock running behind, and a clear. Every write to
  the table moves this on, whatever path made it — a save, a clear, a split, an
  import — kept in \`localStorage\` so a hook can move it without waiting, and
  device-local, as the journal is.
*/
const PROSE_REVISION = 'kathala-prose-revision:'

/** How many times this world's prose has been written on this device. */
export function proseRevision(worldId: string): number {
  try { return Number(localStorage.getItem(PROSE_REVISION + worldId)) || 0 } catch { return 0 }
}

/** Set it, for a test playing several devices in one browser. */
export function setProseRevision(worldId: string, revision: number): void {
  try { localStorage.setItem(PROSE_REVISION + worldId, String(revision)) } catch { /* no storage: nothing to keep */ }
}

function proseWritten(worldId: unknown) {
  if (typeof worldId === 'string') setProseRevision(worldId, proseRevision(worldId) + 1)
}
db.sceneTexts.hook('creating', (_key, obj) => { proseWritten(obj.worldId) })
db.sceneTexts.hook('updating', (_mods, _key, obj) => { proseWritten(obj.worldId) })
db.sceneTexts.hook('deleting', (_key, obj) => { proseWritten(obj?.worldId) })

// Another tab's write to the worlds reaches this one as a mutation event, not through the hooks above.
Dexie.on('storagemutated', (parts) => {
  if (!Object.keys(parts).some((k) => k.startsWith(`idb://${db.name}/worlds/`)) || !db.isOpen()) return
  void db.worlds.toArray().then((worlds) => { seriesOf.clear(); for (const w of worlds) remember(w) }, () => {})
})

db.on('blocked', () => {
  db.close()
  window.location.reload()
})

// Seam so e2e tests can seed records through Dexie (which updates live queries
// in place, unlike a raw IndexedDB write).
//
// Present in dev, and in a build made with VITE_E2E=1 — the suite runs against a
// production bundle for speed, and without this those specs have no way to seed.
// A normal `npm run build` sets neither flag, so released bundles are unchanged.
if (import.meta.env.DEV || import.meta.env.VITE_E2E) {
  ;(window as unknown as { __pwdb?: typeof db }).__pwdb = db
}

db.on('versionchange', () => {
  db.close()
  window.location.reload()
})
