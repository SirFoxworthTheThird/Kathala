import { CustomFieldsPanel } from '@/features/customFields'
import { ResearchPanel } from '@/features/research'
import { useState } from 'react'
import { bibleOf } from '@/db/database'
import { Link as RouterLink } from 'react-router-dom'
import { X, Map, MapPin, Link, Upload, Users, Plus, UserMinus, Package, BookOpen, ChevronDown, Image as ImageIcon } from 'lucide-react'
import { PanelHeader, PanelDangerFooter } from './PanelChrome'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, FieldName } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useLocationMarker, useAllLocationMarkers, updateLocationMarker, deleteLocationMarker, putMarkerOnMap } from '@/db/hooks/useLocationMarkers'
import { SameNameWarning } from './SameNameWarning'
import { useMapLayers } from '@/db/hooks/useMapLayers'
import { isTreeVisible, layerTitle, placeTargets } from '@/lib/mapLevels'
import { useCharacters } from '@/db/hooks/useCharacters'
import { useBestSnapshots, sayPerson } from '@/db/hooks/useSnapshots'
import { useTimelines, useChapters, useWorldChapters, createTimeline, createChapterAt } from '@/db/hooks/useTimeline'
import { useStory } from '@/db/hooks/useStory'
import { carriedFrom } from '@/lib/stateEngine'
import { nextChapterNumber } from '@/lib/chapterNumbering'
import { useItems } from '@/db/hooks/useItems'
import { useLocationItemPlacements, useWorldItemPlacements, placeItemAtLocation, removeItemPlacement } from '@/db/hooks/useItemPlacements'
import { useLocationSnapshot, upsertLocationSnapshot } from '@/db/hooks/useLocationSnapshots'
import { useItemSnapshot, upsertItemSnapshot } from '@/db/hooks/useItemSnapshots'
import { useAppStore } from '@/store'
import { UploadMapDialog } from './UploadMapDialog'
import { PortraitImage } from '@/components/PortraitImage'
import { LinkImageButton } from '@/components/LinkImageButton'
import { storeBlob } from '@/db/hooks/useBlobs'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { OnlyInThisBook, useDeleteWords } from '@/features/worlds'
import { RelatedLoreSection } from '@/features/lore'
import { useFactions } from '@/db/hooks/useFactions'
import type { Item } from '@/types'
import { ITEM_CONDITIONS, CONDITION_COLORS } from '@/lib/itemCondition'
import { LOCATION_STATUSES } from '@/lib/locationStatus'
import { locationTypeLabel, kindLabel } from '@/lib/locationType'

// The item conditions and their colours are canonical and shared — this file
// used to keep its own list, writing the same field from a different
// vocabulary, so an item marked "broken" here was invisible to every check.

function LocationItemRow({ item, eventId, worldId, onRemove }: {
  item: Item
  eventId: string
  worldId: string
  onRemove: () => void
}) {
  const snap = useItemSnapshot(item.id, worldId, eventId)
  const [expanded, setExpanded] = useState(false)
  const condition = snap?.condition ?? 'intact'
  const gate = useGate()

  return (
    <div className="rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--muted))]">
      <div className="flex items-center gap-2 px-2 py-1.5">
        <PortraitImage
          imageId={item.imageId}
          fallbackIcon={Package}
          className="h-5 w-5 rounded object-cover shrink-0"
          fallbackClassName="h-5 w-5 rounded shrink-0"
        />
        <span className="flex-1 truncate text-xs font-medium">{item.name}</span>
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ background: CONDITION_COLORS[condition] ?? '#94a3b8' }}
          title={condition}
        />
        {!gate.active && (
          <>
            <button
              onClick={() => setExpanded((v) => !v)}
              className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
              title="Edit item state"
            >
              <ChevronDown className={`h-3 w-3 transition-transform ${expanded ? 'rotate-180' : ''}`} />
            </button>
            <button
              onClick={onRemove}
              className="text-[hsl(var(--muted-foreground))] hover:text-red-400 transition-colors"
              title="Remove from location"
            >
              <X className="h-3 w-3" />
            </button>
          </>
        )}
      </div>

      {expanded && (
        <div className="flex flex-col gap-1.5 border-t border-[hsl(var(--border))] px-2 pb-2 pt-1.5">
          <div className="flex items-center gap-1.5">
            <span className="w-16 shrink-0 text-[10px] font-medium text-[hsl(var(--muted-foreground))]">Condition</span>
            <select
              className="flex-1 rounded border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-1.5 py-0.5 text-[10px] text-[hsl(var(--foreground))]"
              value={condition}
              onChange={(e) =>
                upsertItemSnapshot({
                  worldId,
                  itemId: item.id,
                  eventId,
                  condition: e.target.value,
                  notes: snap?.notes ?? '',
                })
              }
            >
              {ITEM_CONDITIONS.map((c) => (
                <option key={c} value={c} className="capitalize">{c}</option>
              ))}
            </select>
          </div>
          <textarea
            className="w-full resize-none rounded border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-1.5 py-1 text-[10px] text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))]"
            rows={2}
            placeholder="Chapter notes..."
            value={snap?.notes ?? ''}
            onChange={(e) =>
              upsertItemSnapshot({
                worldId,
                itemId: item.id,
                eventId,
                condition: snap?.condition ?? 'intact',
                notes: e.target.value,
              })
            }
          />
        </div>
      )}
    </div>
  )
}

interface LocationDetailPanelProps {
  markerId: string
  worldId: string
  /** The moment the panel is showing, for the header (PAN-1). */
  activeMomentLabel: string | null
  onClose: () => void
  onDrillDown: (mapLayerId: string) => void
}

export function LocationDetailPanel({ markerId, worldId, activeMomentLabel, onClose, onDrillDown }: LocationDetailPanelProps) {
  const marker = useLocationMarker(markerId)
  const places = useAllLocationMarkers(worldId)
  const allLayers = useMapLayers(worldId)
  const characters = useCharacters(worldId)
  const { setSelectedLocationMarkerId, activeEventId, setActiveEventId } = useAppStore()
  const allSnapshots = useBestSnapshots(worldId, activeEventId)
  const timelines = useTimelines(worldId)
  const firstTimelineId = timelines[0]?.id ?? null
  const chapters = useChapters(firstTimelineId)
  // The book's chapters, every timeline's: a new chapter is numbered in the book (chapter-numbering-plan.md).
  const bookChapters = useWorldChapters(worldId)
  const allItems = useItems(worldId)
  const itemsHere = useLocationItemPlacements(markerId, activeEventId)
  const allPlacements = useWorldItemPlacements(worldId)
  const locationSnap = useLocationSnapshot(markerId, worldId, activeEventId)
  const story = useStory(worldId)
  // A place's state can come from an earlier era (`stateEngine`); say so rather than present it as this scene's.
  const stateFromId = locationSnap ? carriedFrom(locationSnap, activeEventId, story) : null
  const stateFrom = stateFromId ? timelines.find((t) => t.id === stateFromId)?.name ?? null : null
  const factions = useFactions(worldId)
  const gate = useGate()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [uploadSubMapOpen, setUploadSubMapOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  // In a series, the delete says which books it takes the place from (issue #698, part 4).
  const deleteWords = useDeleteWords(worldId, marker, 'place', 'This removes the place from the map. Undo brings it back.')
  const [addingChar, setAddingChar] = useState(false)
  const [creatingChapter, setCreatingChapter] = useState(false)
  const [newChapterTitle, setNewChapterTitle] = useState('')

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const blob = await storeBlob(bibleOf(worldId), file)
    await updateLocationMarker(markerId, { imageId: blob.id })
    e.target.value = '' // allow re-selecting the same file
  }

  if (!marker) return null

  // Characters currently at this location (last-known snapshot at the active event)
  const snapByChar = new globalThis.Map(allSnapshots.map((s): [string, typeof s] => [s.characterId, s]))
  const charsHere = characters.filter(
    (c) => snapByChar.get(c.id)?.currentLocationMarkerId === markerId
  )

  const charsElsewhere = characters.filter((c) => !charsHere.find((h) => h.id === c.id))

  async function assignCharacter(characterId: string) {
    if (!activeEventId) return
    // Here from this scene, and nothing else said: the rest is read from the records before (Part B2).
    await sayPerson(worldId, characterId, activeEventId, { currentLocationMarkerId: markerId, currentMapLayerId: marker!.mapLayerId })
    setAddingChar(false)
  }

  async function removeCharacter(characterId: string) {
    if (!activeEventId) return
    if (!snapByChar.get(characterId)) return
    await sayPerson(worldId, characterId, activeEventId, { currentLocationMarkerId: null, currentMapLayerId: null })
  }

  async function handleCreateChapter() {
    if (!newChapterTitle.trim()) return
    let timelineId = firstTimelineId
    if (!timelineId) {
      const tl = await createTimeline({ worldId, name: 'Main Timeline', description: '', color: '#60a5fa' })
      timelineId = tl.id
    }
    // One past the highest, not one past the count — which after a deletion
    // is a number still in use. A quick add from the map goes at the end; the
    // Timeline's dialog and the binder are where a number is chosen.
    const ch = await createChapterAt({
      worldId,
      timelineId,
      number: nextChapterNumber(bookChapters),
      title: newChapterTitle.trim(),
      synopsis: '',
    })
    setActiveEventId(ch.id)
    setCreatingChapter(false)
    setNewChapterTitle('')
  }

  function startEdit() {
    setName(marker!.name)
    setDescription(marker!.description)
    setEditing(true)
  }

  async function saveEdit() {
    await updateLocationMarker(markerId, { name: name.trim(), description: description.trim() })
    setEditing(false)
  }

  async function handleDelete() {
    await deleteLocationMarker(markerId)
    setSelectedLocationMarkerId(null)
    onClose()
  }

  /**
   * Put a place onto a map, or take it off one.
   *
   * The missing half of unmapped places, and it did not exist for mapped ones
   * either: nothing anywhere wrote `mapLayerId` after a place was created, so
   * a pin dropped on the wrong map stayed there. "Make it now, draw the map
   * later" needs this to be true, and so does every writer who put the inn on
   * the continent when they meant the village.
   *
   * The pin lands at the centre of the map it arrives on, or the nearest spot
   * no other pin holds (`freeSpot`) — findable, to be dragged where it
   * belongs — which is the same rule as naming a place from the scene prose.
   */
  async function handlePlaceOnMap(layerId: string) {
    if (layerId === 'none') {
      await updateLocationMarker(markerId, { mapLayerId: null })
      return
    }
    const layer = allLayers.find((l) => l.id === layerId)
    if (!layer) return
    await putMarkerOnMap(markerId, layer)
  }

  async function handleLinkSubMap(layerId: string) {
    await updateLocationMarker(markerId, { linkedMapLayerId: layerId === 'none' ? null : layerId })
  }

  // Offer only standalone maps and each building's representative floor as
  // linkable sub-maps — never the individual floors of a level group.
  const otherLayers = allLayers.filter((l) => l.id !== marker.mapLayerId && isTreeVisible(allLayers, l))

  return (
    <div data-location-detail-panel className="flex h-full w-[85vw] max-w-sm shrink-0 flex-col border-l border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-xl sm:w-72 sm:max-w-none">
      <PanelHeader
        icon={MapPin}
        name={marker.name}
        kind={kindLabel(locationTypeLabel(marker) || 'Location')}
        kindAsWritten
        moment={activeMomentLabel}
        closeLabel="Close location panel"
        onClose={onClose}
      />

      <div className="flex-1 overflow-auto p-4 flex flex-col gap-4">
        {!gate.active && <OnlyInThisBook bookId={worldId} entity={marker} kind="place" />}

        {/*
          ── Picture ──
          A banner rather than an avatar: places are drawn wide, and a square
          crop of a skyline or a coastline throws away what makes it that place.

          The two states are drawn differently on purpose. Once there is a
          picture, the controls tuck into its corner and stay out of the way —
          the pattern characters and items use, where the pill sits on a 48px
          avatar and reads fine. Empty, that same pill is a speck in the corner
          of a 128px box with nothing to anchor it, and nobody finds it. So the
          empty state is a labelled invitation instead.

          Hidden entirely while reading if there is none, so a reader is not
          shown a slot they cannot fill.
        */}
        {marker.imageId ? (
          <div className="relative">
            <PortraitImage
              imageId={marker.imageId}
              alt={marker.name}
              className="h-32 w-full rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--muted))] object-cover"
              zoomable
            />
            {!gate.active && (
              <div className="absolute bottom-1 right-1 flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-1">
                <label className="cursor-pointer rounded-sm text-white/90 hover:text-white focus-within:ring-2 focus-within:ring-white">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <input type="file" accept="image/*" className="sr-only" onChange={handleImageUpload} aria-label="Upload location image" />
                </label>
                <LinkImageButton
                  worldId={bibleOf(worldId)}
                  onLinked={(blobId) => updateLocationMarker(markerId, { imageId: blobId })}
                  triggerClassName="text-white/90 hover:text-white"
                  triggerAriaLabel="Link location image by URL"
                />
                <button
                  type="button"
                  aria-label="Remove location image"
                  onClick={() => updateLocationMarker(markerId, { imageId: null })}
                  className="text-white/90 hover:text-red-400"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        ) : !gate.active && (
          <div className="flex h-32 w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--muted))]">
            <ImageIcon className="h-6 w-6 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
            <p className="text-xs text-[hsl(var(--muted-foreground))]">No picture of this place yet</p>
            <div className="flex items-center gap-2">
              <label
                aria-label="Upload location image"
                className="pw-tap flex cursor-pointer items-center gap-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1 text-xs font-medium text-[hsl(var(--foreground))] hover:border-[hsl(var(--ring))] focus-within:ring-2 focus-within:ring-[hsl(var(--ring))]"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload
                <input type="file" accept="image/*" className="sr-only" onChange={handleImageUpload} />
              </label>
              <LinkImageButton
                worldId={bibleOf(worldId)}
                onLinked={(blobId) => updateLocationMarker(markerId, { imageId: blobId })}
                triggerClassName="pw-tap rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1 text-xs font-medium text-[hsl(var(--foreground))] hover:border-[hsl(var(--ring))]"
                triggerAriaLabel="Link location image by URL"
                triggerLabel="Link"
              />
            </div>
          </div>
        )}

        {/* Name / edit */}
        {editing ? (
          <>
            <Field label="Name" className="flex flex-col gap-1.5">
              <Input value={name} onChange={(e) => setName(e.target.value)} aria-describedby="rename-place-same-name" />
              <SameNameWarning id="rename-place-same-name" name={name} mapLayerId={marker.mapLayerId} places={places} except={marker.id} />
            </Field>
            <Field label="Description" className="flex flex-col gap-1.5">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
            </Field>
            <div className="flex gap-2">
              <Button size="sm" onClick={saveEdit} disabled={!name.trim()}>Save</Button>
              <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </>
        ) : (
          <>
            {/* Name and kind live in the header (LP-4) — the body carries what
                the header cannot hold. */}
            {marker.description && (
              <p className="text-sm text-[hsl(var(--muted-foreground))]">{marker.description}</p>
            )}
            {!gate.active && (
              <Button size="sm" variant="outline" className="self-start" onClick={startEdit}>Edit</Button>
            )}
            <CustomFieldsPanel kind="place" entity={marker} bookId={worldId} />
            <ResearchPanel bookId={worldId} here={{ kind: 'place', id: marker.id }} hereLabel={marker.name} />
          </>
        )}

        {/* ── Characters ── */}
        <div className="flex flex-col gap-2">
          <FieldName className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> Characters here</FieldName>

          {/* No chapter selected → prompt */}
          {!activeEventId && !gate.active && (
            <div className="rounded-md border border-dashed border-[hsl(var(--border))] p-3 flex flex-col gap-2">
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                Select a scene to place characters, or create one now:
              </p>
              {chapters.length > 0 && (
                <Select onValueChange={setActiveEventId} value="">
                  <SelectTrigger className="text-xs h-8">
                    <SelectValue placeholder="Select chapter..." />
                  </SelectTrigger>
                  <SelectContent>
                    {chapters.map((ch) => (
                      <SelectItem key={ch.id} value={ch.id}>Ch. {ch.number} — {ch.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {creatingChapter ? (
                <div className="flex gap-1.5">
                  <Input
                    className="h-7 text-xs"
                    placeholder="Chapter title..."
                    value={newChapterTitle}
                    onChange={(e) => setNewChapterTitle(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleCreateChapter()}
                    autoFocus
                  />
                  <Button size="sm" className="h-7 px-2 text-xs" onClick={handleCreateChapter} disabled={!newChapterTitle.trim()}>
                    Add
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setCreatingChapter(true)}>
                  <Plus className="h-3 w-3" /> New chapter
                </Button>
              )}
            </div>
          )}

          {/* Characters already here */}
          {charsHere.length > 0 && (
            <div className="flex flex-col gap-1">
              {charsHere.map((c) => (
                <div key={c.id} className="flex items-center gap-2 rounded-md bg-[hsl(var(--muted))] px-2 py-1.5">
                  <PortraitImage
                    imageId={c.portraitImageId}
                    className="h-6 w-6 rounded-full object-cover"
                    fallbackClassName="h-6 w-6 rounded-full"
                  />
                  <span className="flex-1 text-xs font-medium truncate">{c.name}</span>
                  {activeEventId && !gate.active && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5 hover:text-red-400"
                      aria-label="Remove character from location"
                      onClick={() => removeCharacter(c.id)}
                    >
                      <UserMinus className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Add a character */}
          {activeEventId && !gate.active && charsElsewhere.length > 0 && (
            addingChar ? (
              <Select onValueChange={assignCharacter} value="">
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Choose character..." />
                </SelectTrigger>
                <SelectContent>
                  {charsElsewhere.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => setAddingChar(true)}>
                <Plus className="h-3.5 w-3.5" /> Add character here
              </Button>
            )
          )}

          {activeEventId && !gate.active && characters.length === 0 && (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">No characters in this world yet.</p>
          )}
        </div>

        {/* ── Items ── */}
        {activeEventId && (
          <Field label={<><Package className="h-3.5 w-3.5" /> Items here</>} className="flex flex-col gap-2" labelClassName="flex items-center gap-1.5">

            {itemsHere.length > 0 && (
              <div className="flex flex-col gap-1">
                {itemsHere.map((placement) => {
                  const item = allItems.find((i) => i.id === placement.itemId)
                  if (!item) return null
                  return (
                    <LocationItemRow
                      key={placement.id}
                      item={item}
                      eventId={activeEventId!}
                      worldId={worldId}
                      onRemove={() => removeItemPlacement(placement.itemId, activeEventId)}
                    />
                  )
                })}
              </div>
            )}

            {!gate.active && (() => {
              // Items not in any character's inventory AND not already here
              const hereIds = new Set(itemsHere.map((p) => p.itemId))
              const inInventory = new Set(
                allSnapshots.flatMap((s) => s.inventoryItemIds)
              )
              const elsewhereIds = new Set(
                allPlacements
                  .filter((p) => p.eventId === activeEventId && p.locationMarkerId !== markerId)
                  .map((p) => p.itemId)
              )
              const free = allItems.filter((i) => !hereIds.has(i.id) && !inInventory.has(i.id) && !elsewhereIds.has(i.id))
              const elsewhere = allItems.filter((i) => !hereIds.has(i.id) && (inInventory.has(i.id) || elsewhereIds.has(i.id)))
              if (allItems.length === 0) return <p className="text-xs italic text-[hsl(var(--muted-foreground))]">No items in this world yet.</p>
              return (
                <Select onValueChange={(v) => placeItemAtLocation(worldId, v, activeEventId, markerId)} value="">
                  <SelectTrigger className="text-xs h-8">
                    <SelectValue placeholder="Place item here..." />
                  </SelectTrigger>
                  <SelectContent>
                    {free.map((i) => (
                      <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>
                    ))}
                    {elsewhere.map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.name} <span className="opacity-50">(move from elsewhere)</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )
            })()}
          </Field>
        )}

        {/* ── State at this scene: recorded per scene, so said as one (writer run 6, F5) ── */}
        {activeEventId && (
          <div className="flex flex-col gap-2">
            <FieldName className="flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" /> State at this scene</FieldName>
            {stateFrom && (
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                Last known in {stateFrom}: nothing is recorded for it in this era yet.
              </p>
            )}
            {gate.active ? (
              <>
                <p className="text-xs capitalize text-[hsl(var(--muted-foreground))]">
                  {locationSnap?.status ?? 'active'}
                </p>
                {locationSnap?.notes && (
                  <p className="whitespace-pre-wrap text-xs text-[hsl(var(--muted-foreground))]">
                    {locationSnap.notes}
                  </p>
                )}
              </>
            ) : (
              <>
                <Select
                  value={locationSnap?.status ?? 'active'}
                  onValueChange={(v) =>
                    upsertLocationSnapshot({
                      worldId,
                      locationMarkerId: markerId,
                      eventId: activeEventId,
                      status: v,
                      notes: locationSnap?.notes ?? '',
                    })
                  }
                >
                  <SelectTrigger className="text-xs h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LOCATION_STATUSES.map((s) => (
                      <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Textarea
                  className="text-xs resize-none"
                  rows={3}
                  placeholder="Notes for this scene..."
                  value={locationSnap?.notes ?? ''}
                  onChange={(e) =>
                    upsertLocationSnapshot({
                      worldId,
                      locationMarkerId: markerId,
                      eventId: activeEventId,
                      status: locationSnap?.status ?? 'active',
                      notes: e.target.value,
                    })
                  }
                />
              </>
            )}
          </div>
        )}

        {/* ── Controlling Faction ── */}
        {gate.active ? (
          (() => {
            const owner = factions.find((f) => f.id === marker.factionId)
            if (!owner) return null
            return (
              <div className="flex flex-col gap-1.5">
                <FieldName className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> Controlling Faction</FieldName>
                <span className="flex items-center gap-1.5 text-xs text-[hsl(var(--muted-foreground))]">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: owner.color }} />
                  {owner.name}
                </span>
              </div>
            )
          })()
        ) : (
          <Field label={<><Users className="h-3.5 w-3.5" /> Controlling Faction</>} className="flex flex-col gap-1.5" labelClassName="flex items-center gap-1.5">
            {factions.length === 0 ? (
              /* LP-3: the copy named the screen and then left you to find it. */
              <div className="flex flex-col items-start gap-1.5">
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  No factions yet — create one to say who holds this place.
                </p>
                <RouterLink
                  to={`/worlds/${worldId}/factions`}
                  className="pw-tap inline-flex items-center gap-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1 text-xs font-medium text-[hsl(var(--foreground))] hover:border-[hsl(var(--ring))]"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Factions
                </RouterLink>
              </div>
            ) : (
              <Select
                value={marker.factionId ?? 'none'}
                onValueChange={(v) => updateLocationMarker(markerId, { factionId: v === 'none' ? null : v })}
              >
                <SelectTrigger className="text-xs gap-1.5">
                  {marker.factionId && (() => {
                    const sel = factions.find((f) => f.id === marker.factionId)
                    return sel ? <span className="h-3 w-3 rounded-full shrink-0" style={{ background: sel.color }} /> : null
                  })()}
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {factions.map((f) => (
                    <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        )}

        {/* ── Related Lore ── */}
        <RelatedLoreSection worldId={worldId} entityId={markerId} entityName={marker.name} />

        {/*
          ── On a map, or not yet ──

          A place may exist in the story before it exists on a map. This is
          where it joins one, and the only place in the app that can move a pin
          between maps at all.
        */}
        {!gate.active && (
          <Field
            label={<><MapPin className="h-3.5 w-3.5" /> On the map</>}
            className="flex flex-col gap-1.5"
            labelClassName="flex items-center gap-1.5"
          >
            <Select value={marker.mapLayerId ?? 'none'} onValueChange={handlePlaceOnMap}>
              <SelectTrigger className="text-xs">
                <SelectValue placeholder="Not on a map yet" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not on a map yet</SelectItem>
                {/* Every floor, not only the building's ground floor (UX-5-6). */}
                {placeTargets(allLayers).map((l) => (
                  <SelectItem key={l.id} value={l.id}>{layerTitle(allLayers, l)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!marker.mapLayerId && (
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                Scenes can happen here and characters can be here without it being drawn anywhere.
              </p>
            )}
          </Field>
        )}

        {/* ── Sub-map ── */}
        {(!gate.active || marker.linkedMapLayerId) && (
          <Field label={<><Link className="h-3.5 w-3.5" /> Sub-map</>} className="flex flex-col gap-1.5" labelClassName="flex items-center gap-1.5">
            {!gate.active && (
              <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => setUploadSubMapOpen(true)}>
                <Upload className="h-3.5 w-3.5" /> Upload Sub-map
              </Button>
            )}
            {!gate.active && otherLayers.length > 0 && (
              <Select value={marker.linkedMapLayerId ?? 'none'} onValueChange={handleLinkSubMap}>
                <SelectTrigger className="text-xs">
                  <SelectValue placeholder="Or link existing map..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {otherLayers.map((l) => (
                    <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {marker.linkedMapLayerId && (
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => onDrillDown(marker.linkedMapLayerId!)}>
                <Map className="h-3.5 w-3.5" /> Open Sub-map
              </Button>
            )}
          </Field>
        )}
      </div>

      <UploadMapDialog
        open={uploadSubMapOpen}
        onOpenChange={setUploadSubMapOpen}
        worldId={worldId}
        parentMapId={marker.mapLayerId}
        onCreated={async (newLayerId) => {
          await handleLinkSubMap(newLayerId)
          onDrillDown(newLayerId)
        }}
      />

      {!gate.active && (
        <PanelDangerFooter label="Delete location" onClick={() => setConfirmOpen(true)} />
      )}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${marker.name}"?`}
        description={deleteWords}
        onConfirm={handleDelete}
      />
    </div>
  )
}
