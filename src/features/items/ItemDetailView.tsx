import { CustomFieldsPanel } from '@/features/customFields'
import { ResearchPanel } from '@/features/research'
import { useMemo, useState } from 'react'
import { bibleOf } from '@/db/database'
import { useWorldCustody } from '@/db/hooks/useCustody'
import { BlockingReason } from '@/components/BlockingReason'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { OnlyInThisBook, useDeleteWords } from '@/features/worlds'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Upload, Trash2, Check, X, Plus, Layers, History, MapPin } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useItem, updateItem, deleteItem } from '@/db/hooks/useItems'
import { useItemAllSnapshots } from '@/db/hooks/useItemSnapshots'
import { storeBlob } from '@/db/hooks/useBlobs'
import { LinkImageButton } from '@/components/LinkImageButton'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { NotReachedYet } from '@/components/NotReachedYet'
import { useCrossTimelineArtifactsForItem, createCrossTimelineArtifact, deleteCrossTimelineArtifact } from '@/db/hooks/useTimelineRelationships'
import { useTimelines, useWorldChapters, useWorldEvents } from '@/db/hooks/useTimeline'
import { useStory } from '@/db/hooks/useStory'
import { inEras } from '@/lib/stateEngine'
import { useWorldSnapshots } from '@/db/hooks/useSnapshots'
import { useKnowledgeFacts } from '@/db/hooks/useKnowledge'
import { useWorldItemPlacements, useItemPlacement, placeItemAtLocation, removeItemPlacement } from '@/db/hooks/useItemPlacements'
import { useAllLocationMarkers } from '@/db/hooks/useLocationMarkers'
import { useCharacters } from '@/db/hooks/useCharacters'
import { itemCustodyChain, describeCustodyStep } from '@/lib/itemCustody'
import { PortraitImage } from '@/components/PortraitImage'
import { useAppStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { RelatedLoreSection } from '@/features/lore'
import { Package } from 'lucide-react'

export default function ItemDetailView() {
  const { worldId, itemId } = useParams<{ worldId: string; itemId: string }>()
  const navigate = useNavigate()
  const item = useItem(itemId ?? null)
  const artifacts = useCrossTimelineArtifactsForItem(itemId ?? null)
  const timelines = useTimelines(worldId ?? null)

  const gate = useGate()

  /*
    F11: the Items roster answered "where is it now" and the item's own page
    answered nothing — no custody, no location, no history — while the sequence
    is the thing you open an item's page to check. The data was there the whole
    time, split across ItemPlacement and CharacterSnapshot.inventoryItemIds.
  */
  const chapters = useWorldChapters(worldId ?? null)
  const events = useWorldEvents(worldId ?? null)
  const snapshots = useWorldSnapshots(worldId ?? null)
  const placements = useWorldItemPlacements(worldId ?? null)
  const markers = useAllLocationMarkers(worldId ?? null)
  const activeEventId = useAppStore((st) => st.activeEventId)
  const placedHere = useItemPlacement(itemId ?? null, activeEventId)
  const characters = useCharacters(worldId ?? null)
  const conditions = useItemAllSnapshots(itemId ?? null)
  const facts = useKnowledgeFacts(worldId ?? null)
  const statements = useWorldCustody(worldId ?? null)

  /*
    While reading, this stops where the reader has. Not by filtering here —
    `useWorldEvents` and `useWorldSnapshots` are already gated, and the chain
    only ever emits a step at an event in the list it was given, so a scene the
    reader has not reached cannot produce one. `useWorldItemPlacements` is not
    gated, but a placement at an unreached event has no event to attach to and
    is passed over for the same reason. A filter here looked prudent and was
    dead code; the mutation that should have killed it did not.
  */
  const custody = useMemo(() => {
    if (!itemId) return []
    return itemCustodyChain({
      itemId, placements, snapshots, markers, characters, events, chapters, conditions, custody: statements, facts,
      identityOf: gate.active ? gate.identityOf : undefined,
      collective: !!item?.isCollective,
    })
  }, [itemId, placements, snapshots, markers, characters, events, chapters, conditions, statements, facts, gate, item?.isCollective])

  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [iconType, setIconType] = useState('')
  const [isCollective, setIsCollective] = useState(false)
  const [staysInEra, setStaysInEra] = useState(false)
  // Only a book in eras carries anything from one to another to keep.
  const story = useStory(worldId ?? null)
  const bookInEras = inEras(story, timelines.map((t) => t.id))

  // Cross-timeline artifact form state
  const [confirmOpen, setConfirmOpen] = useState(false)
  // In a series, the delete says which books it takes the item from (issue #698, part 4).
  const deleteWords = useDeleteWords(worldId, item, 'item', 'This removes the item and all its snapshots. Undo brings it back.')
  const [addingArtifact, setAddingArtifact] = useState(false)
  const [artifactOriginId, setArtifactOriginId] = useState('')
  const [artifactEncounterId, setArtifactEncounterId] = useState('')
  const [artifactNotes, setArtifactNotes] = useState('')

  if (!item) {
    return (
      <div className="flex h-full items-center justify-center text-[hsl(var(--muted-foreground))]">
        Item not found.
      </div>
    )
  }

  // As for characters: filtered out of the roster, rendered in full by URL.
  if (gate.active && !gate.isRevealed(item.id)) {
    return <NotReachedYet what="item" />
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !worldId) return
    const blob = await storeBlob(bibleOf(worldId), file)
    await updateItem(item!.id, { imageId: blob.id })
  }

  async function handleDelete() {
    await deleteItem(item!.id)
    navigate(`/worlds/${worldId}/items`)
  }

  async function save() {
    await updateItem(item!.id, {
      name: name.trim(),
      description: description.trim(),
      iconType: iconType.trim(),
      isCollective,
      staysInEra,
    })
    setEditing(false)
  }

  async function saveArtifact() {
    if (!worldId || !itemId || !artifactOriginId || !artifactEncounterId) return
    await createCrossTimelineArtifact({
      worldId,
      itemId,
      originTimelineId: artifactOriginId,
      encounterTimelineId: artifactEncounterId,
      encounterNotes: artifactNotes.trim(),
    })
    setAddingArtifact(false)
    setArtifactOriginId('')
    setArtifactEncounterId('')
    setArtifactNotes('')
  }

  function startEditing() {
    setName(item!.name)
    setDescription(item!.description)
    setIconType(item!.iconType)
    setIsCollective(!!item!.isCollective)
    setStaysInEra(!!item!.staysInEra)
    setEditing(true)
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate(-1)} aria-label="Back">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Button>

        {/* Image */}
        <div className="relative">
          <PortraitImage
            imageId={item.imageId}
            alt={item.name}
            className="h-12 w-12 rounded-md object-cover"
            fallbackClassName="h-12 w-12 rounded-md"
            fallbackIcon={Package}
            zoomable
          />
          {!gate.active && (
            <div className="absolute -bottom-1 -right-1 flex items-center gap-0.5 rounded-full bg-[hsl(var(--accent))] px-1 py-0.5">
              <label className="cursor-pointer rounded-sm text-[hsl(var(--foreground))] hover:text-[hsl(var(--ring))] focus-within:ring-2 focus-within:ring-[hsl(var(--ring))]">
                <Upload className="h-3 w-3" aria-hidden="true" />
                <input type="file" accept="image/*" className="sr-only" onChange={handleImageUpload} aria-label="Upload item image" />
              </label>
              {worldId && (
                <LinkImageButton
                  worldId={bibleOf(worldId)}
                  onLinked={(blobId) => updateItem(item!.id, { imageId: blobId })}
                  triggerClassName="text-[hsl(var(--foreground))] hover:text-[hsl(var(--ring))] pointer-coarse:h-11 pointer-coarse:w-11"
                  triggerAriaLabel="Link item image by URL"
                />
              )}
            </div>
          )}
        </div>

        <div>
          <h2 className="text-base font-semibold text-[hsl(var(--foreground))]">{item.name}</h2>
          {!gate.active && <div className="mt-1"><OnlyInThisBook bookId={worldId} entity={item} kind="item" /></div>}
          {item.iconType && (
            <p className="text-xs capitalize text-[hsl(var(--muted-foreground))]">{item.iconType}</p>
          )}
        </div>

        {!gate.active && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete item"
            className="ml-auto h-8 w-8 hover:text-red-400"
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${item.name}"?`}
        description={deleteWords}
        onConfirm={handleDelete}
      />

      {/* Body */}
      <div className="flex-1 overflow-auto p-4 flex flex-col gap-6">
        {!editing ? (
          <div className="flex flex-col gap-4">
            {/*
              The name and type were printed again here, directly under the
              header that already says them — the item page's copy of CH-2,
              which was fixed for characters only.
            */}
            {!gate.active && (
              <div className="flex justify-end">
                <Button size="sm" variant="outline" onClick={startEditing}>
                  Edit
                </Button>
              </div>
            )}
            {item.description ? (
              <p className="text-sm text-[hsl(var(--muted-foreground))] whitespace-pre-wrap">{item.description}</p>
            ) : (
              <p className="text-sm italic text-[hsl(var(--muted-foreground))]">No description.</p>
            )}
            {worldId && <CustomFieldsPanel kind="item" entity={item} bookId={worldId} />}
            {worldId && <ResearchPanel bookId={worldId} here={{ kind: 'item', id: item.id }} hereLabel={item.name} />}
          </div>
        ) : (
          // Escape cancels the edit, as its Cancel does and as Help says inline edits do (UX-3-7). Taken here, inside
          // the form, so a list or a menu open in it closes first: those mark the key handled.
          <div
            className="flex flex-col gap-4"
            onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); setEditing(false) } }}
          >
            <Field label="Name" className="flex flex-col gap-1.5">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Type / Category" className="flex flex-col gap-1.5">
              <Input
                value={iconType}
                onChange={(e) => setIconType(e.target.value)}
                placeholder="e.g. weapon, artifact, key item"
              />
            </Field>
            <Field label="Description" className="flex flex-col gap-1.5">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={6} />
            </Field>
            <div className="flex flex-col gap-1.5">
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[hsl(var(--ring))]"
                  checked={isCollective}
                  onChange={(e) => setIsCollective(e.target.checked)}
                />
                <span>
                  There is more than one of these
                  <span className="block text-xs text-[hsl(var(--muted-foreground))]">
                    For a kind of thing rather than one object — lembas, a uniform, arrows.
                    Continuity stops asking how it can be in two places at once.
                  </span>
                </span>
              </label>
              {bookInEras && (
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[hsl(var(--ring))]"
                    checked={staysInEra}
                    onChange={(e) => setStaysInEra(e.target.checked)}
                  />
                  <span>
                    Its condition stays in its era
                    <span className="block text-xs text-[hsl(var(--muted-foreground))]">
                      A later era does not see the condition recorded in an earlier one — for
                      rations or a uniform, which are not the same object centuries on.
                    </span>
                  </span>
                </label>
              )}
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={save} disabled={!name.trim()}>
                <Check className="h-3.5 w-3.5" /> Save
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEditing(false)}>
                <X className="h-3.5 w-3.5" /> Cancel
              </Button>
            </div>
          </div>
        )}

        {/*
          W-3: the Items section could not say where an item was.

          The roster had three controls and this page four, and none of them
          touched a placement. A writer with six props spent the run going
          Maps → the pin → its Location panel, or Characters → Current State, to
          put something down — and neither of those is where you are when you
          are thinking about the object.

          It writes at the **time cursor**, like every other state edit in the
          app: putting the lighter on the table is a fact about a scene, not
          about the item for all time, and the row below then shows it as one
          more step in the chain.
        */}
        {!gate.active && markers.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-[hsl(var(--warning))]" />
              <span className="text-xs font-semibold uppercase tracking-wide text-[hsl(var(--muted-foreground))]">
                Where it is
              </span>
            </div>
            {activeEventId ? (
              <div className="flex flex-wrap items-center gap-2">
                {/*
                  A `Field`, not a bare `aria-label`: the trigger shows the
                  place once one is chosen, and a label that does not contain
                  the visible text would replace the answer with the question.
                  `SelectTrigger` splices its own content back in, so this reads
                  "Where it is · Ferrow Crossing".
                */}
                <Field label="Where it is" className="contents" labelClassName="sr-only">
                <Select
                  value={placedHere?.locationMarkerId ?? ''}
                  onValueChange={(v) => { void placeItemAtLocation(worldId ?? '', item.id, activeEventId, v) }}
                >
                  <SelectTrigger className="h-8 w-[16rem] text-xs">
                    <SelectValue placeholder="Put it somewhere…" />
                  </SelectTrigger>
                  <SelectContent>
                    {markers.map((m) => (
                      <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                </Field>
                {placedHere && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs"
                    onClick={() => { void removeItemPlacement(item.id, activeEventId) }}
                  >
                    <X className="h-3 w-3" /> Not here after all
                  </Button>
                )}
                <span className="text-[10px] text-[hsl(var(--muted-foreground))]">
                  Recorded at the scene the cursor is on.
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                Choose a scene on the chapter bar first — where a thing is, is something
                that is true at a moment.
              </p>
            )}
          </div>
        )}

        {/* Whereabouts over time */}
        {custody.length > 0 && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <History className="h-3.5 w-3.5 text-[hsl(var(--warning))]" />
              <span className="text-xs font-semibold uppercase tracking-wide text-[hsl(var(--muted-foreground))]">
                Whereabouts
              </span>
            </div>
            <ol className="flex flex-col gap-1.5">
              {/*
                An inferred row does not look like an asserted one.

                `kind` used to reach the screen only through the sentence, and
                every step rendered through this identical `<li>` — same border,
                same background, same colour. A writer measured them and filed
                it again: four of six items showed a row that reads as an event
                and is only an absence in the record. The wording alone was not
                enough, because the row's *presence* in a list of events is
                itself a claim.

                So the two are told apart without reading: a dashed border, no
                card fill, and the word "gap" in front of the sentence.
              */}
              {custody.map((step) => (
                <li
                  key={`${step.eventId}-${step.kind}`}
                  className={cn(
                    'flex items-baseline gap-2 rounded border px-3 py-2 text-xs',
                    step.kind === 'unlisted'
                      ? 'border-dashed border-[hsl(var(--border))] bg-transparent text-[hsl(var(--muted-foreground))]'
                      : 'border-[hsl(var(--border))] bg-[hsl(var(--card))]',
                  )}
                >
                  <span className="shrink-0 tabular-nums text-[hsl(var(--muted-foreground))]">
                    Ch. {step.chapterNumber}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{step.sceneTitle || 'Untitled scene'}</span>
                  <span className={cn('text-[hsl(var(--muted-foreground))]', step.kind === 'reported' ? 'min-w-0 flex-1' : 'shrink-0')}>
                    {step.kind === 'reported' && <span className="mr-1.5 rounded-sm border border-[hsl(var(--border))] px-1 py-px text-[10px] uppercase tracking-wide">report</span>}
                    {step.kind === 'unlisted' && (
                      <span
                        className="mr-1.5 rounded-sm border border-[hsl(var(--border))] px-1 py-px text-[10px] uppercase tracking-wide"
                        title="Nobody recorded a hand-off here — the state written at this scene simply does not mention the item."
                      >
                        gap
                      </span>
                    )}
                    {describeCustodyStep(step)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Related lore */}
        <RelatedLoreSection worldId={worldId ?? ''} entityId={item.id} entityName={item.name} />

        {/* Cross-timeline appearances */}
        {timelines.length >= 2 && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-[hsl(var(--warning))]" />
              <span className="text-xs font-semibold uppercase tracking-wide text-[hsl(var(--muted-foreground))]">
                Cross-Timeline Appearances
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto h-6 px-2 text-xs"
                onClick={() => setAddingArtifact((v) => !v)}
              >
                <Plus className="h-3 w-3" />
                Add
              </Button>
            </div>

            {addingArtifact && (
              <div className="flex flex-col gap-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
                <Field label="Originates in" className="flex flex-col gap-1" labelClassName="text-xs">
                  <Select value={artifactOriginId} onValueChange={setArtifactOriginId}>
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue placeholder="Timeline…" />
                    </SelectTrigger>
                    <SelectContent>
                      {timelines.map((t) => (
                        <SelectItem key={t.id} value={t.id} className="text-xs">{t.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Found / encountered in" className="flex flex-col gap-1" labelClassName="text-xs">
                  <Select value={artifactEncounterId} onValueChange={setArtifactEncounterId}>
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue placeholder="Timeline…" />
                    </SelectTrigger>
                    <SelectContent>
                      {timelines.filter((t) => t.id !== artifactOriginId).map((t) => (
                        <SelectItem key={t.id} value={t.id} className="text-xs">{t.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Encounter notes" className="flex flex-col gap-1" labelClassName="text-xs">
                  <Input
                    className="h-7 text-xs"
                    placeholder='e.g. "found in archive box 14"'
                    value={artifactNotes}
                    onChange={(e) => setArtifactNotes(e.target.value)}
                  />
                </Field>
                {/* X-9 */}
                <BlockingReason
                  className="text-[10px]"
                  checks={[
                    { met: !!artifactOriginId, need: 'an origin era' },
                    { met: !!artifactEncounterId, need: 'an encounter era' },
                    { met: !artifactOriginId || !artifactEncounterId || artifactOriginId !== artifactEncounterId, need: 'two different eras' },
                  ]}
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="h-6 px-2 text-xs"
                    onClick={saveArtifact}
                    disabled={!artifactOriginId || !artifactEncounterId || artifactOriginId === artifactEncounterId}
                  >
                    <Check className="h-3 w-3" /> Save
                  </Button>
                  <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => setAddingArtifact(false)}>
                    <X className="h-3 w-3" /> Cancel
                  </Button>
                </div>
              </div>
            )}

            {artifacts.length === 0 && !addingArtifact && (
              <p className="text-xs italic text-[hsl(var(--muted-foreground))]">
                No cross-timeline appearances recorded.
              </p>
            )}

            {artifacts.map((artifact) => {
              const origin = timelines.find((t) => t.id === artifact.originTimelineId)
              const encounter = timelines.find((t) => t.id === artifact.encounterTimelineId)
              return (
                <div
                  key={artifact.id}
                  className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[hsl(var(--foreground))]">
                      {origin?.name ?? '?'} → {encounter?.name ?? '?'}
                    </p>
                    {artifact.encounterNotes && (
                      <p className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))] italic">{artifact.encounterNotes}</p>
                    )}
                  </div>
                  <button
                    onClick={() => deleteCrossTimelineArtifact(artifact.id)}
                    className="shrink-0 text-[hsl(var(--muted-foreground))] hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
