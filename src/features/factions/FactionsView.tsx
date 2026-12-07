import { QUIET_DANGER } from '@/components/quietDanger'
import { colorName } from '@/lib/colorName'
import { useEffect, useState, type ChangeEvent } from 'react'
import { escapeCloses, somethingAbove } from '@/lib/escapeCloses'
import { useParams } from 'react-router-dom'
import { Plus, X, Trash2, Users, ChevronRight, Shield, Map as MapIcon, MapPin, Swords, Handshake, Minus, Sparkles, Upload, Image as ImageIcon } from 'lucide-react'
import { EmptyState } from '@/components/EmptyState'
import { ScreenMiniPreview } from '@/components/ScreenMiniPreview'
import { PageHeader } from '@/components/PageHeader'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, bibleOf } from '@/db/database'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, FieldName } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PortraitImage } from '@/components/PortraitImage'
import { LinkImageButton } from '@/components/LinkImageButton'
import {
  useFactions, useFactionMemberships, useMembershipsForFaction, useFactionReveal,
  useFactionRelationships,
  createFaction, updateFaction, deleteFaction,
  createFactionMembership, updateFactionMembership, deleteFactionMembership,
  createFactionRelationship, updateFactionRelationship, deleteFactionRelationship,
} from '@/db/hooks/useFactions'
import { useCharacters } from '@/db/hooks/useCharacters'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { useWorldEvents } from '@/db/hooks/useTimeline'
import { useMapLayers } from '@/db/hooks/useMapLayers'
import { storeBlob } from '@/db/hooks/useBlobs'
import { RelatedLoreSection } from '@/features/lore'
import { GenerateFactionsDialog } from './GenerateFactionsDialog'
import type { Faction, FactionMembership, FactionRelationship, FactionStance } from '@/types'
import { plural } from '@/lib/plural'

const PRESET_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e',
  '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899',
  '#64748b', '#a16207',
]

// ── Membership row ────────────────────────────────────────────────────────────

function MembershipRow({
  membership, characters, allEvents, onDelete,
}: {
  membership: FactionMembership
  characters: ReturnType<typeof useCharacters>
  allEvents: ReturnType<typeof useWorldEvents>
  onDelete: () => void
}) {
  const char = characters.find((c) => c.id === membership.characterId)
  const startEv = allEvents.find((e) => e.id === membership.startEventId)
  const endEv = allEvents.find((e) => e.id === membership.endEventId)
  const [expanded, setExpanded] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const gate = useGate()

  if (!char) return null

  const summary = (
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-medium">{char.name}</div>
      {!expanded && (membership.role || startEv || endEv) && (
        <div className="truncate text-[10px] text-[hsl(var(--muted-foreground))]">
          {membership.role && <span>{membership.role}</span>}
          {(startEv || endEv) && (
            <span>{membership.role ? ' · ' : ''}{startEv ? startEv.title : '…'} → {endEv ? endEv.title : 'ongoing'}</span>
          )}
        </div>
      )}
    </div>
  )

  return (
    <div className="rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))]">
      {/*
        The name over its role and dates, each cut short on its own line. Side by
        side, the role and dates never shrank, so at 1280 five of six members'
        names were 0px wide and the buttons were pushed out of the panel (UX-3-2).
      */}
      <div className="flex items-center gap-2 px-3 py-2">
        {gate.active ? (
          summary
        ) : (
          <>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              aria-label={`${char.name}’s membership`}
              className="flex min-w-0 flex-1 items-center gap-2 text-left pointer-coarse:min-h-11 text-[hsl(var(--foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
            >
              {summary}
              <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-[hsl(var(--muted-foreground))] transition-transform ${expanded ? 'rotate-90' : ''}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Remove ${char.name} from the faction`}
              className="inline-flex shrink-0 items-center justify-center pointer-coarse:h-11 pointer-coarse:w-11 text-[hsl(var(--muted-foreground))] hover:text-red-400 transition-colors"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(v) => { if (!v) setConfirmDelete(false) }}
        title="Remove member"
        description={`Remove ${char?.name ?? 'this character'} from the faction?`}
        onConfirm={onDelete}
      />

      {expanded && (
        <div className="border-t border-[hsl(var(--border))] px-3 pb-3 pt-2 flex flex-col gap-2">
          <div className="flex gap-2">
            <Field label="Role" className="flex-1" labelClassName="text-xs">
              <Input
                className="mt-1 h-7 text-xs"
                value={membership.role ?? ''}
                placeholder="e.g. Leader, Spy…"
                onChange={(e) => updateFactionMembership(membership.id, { role: e.target.value || null })}
              />
            </Field>
          </div>
          <div className="flex gap-2">
            <Field label="From scene" className="flex-1" labelClassName="text-xs">
              <Select
                value={membership.startEventId ?? 'none'}
                onValueChange={(v) => updateFactionMembership(membership.id, { startEventId: v === 'none' ? null : v })}
              >
                <SelectTrigger className="mt-1 h-7 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Beginning</SelectItem>
                  {allEvents.map((e) => (
                    <SelectItem key={e.id} value={e.id}>{e.title || e.id.slice(0, 8)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Until scene" className="flex-1" labelClassName="text-xs">
              <Select
                value={membership.endEventId ?? 'none'}
                onValueChange={(v) => updateFactionMembership(membership.id, { endEventId: v === 'none' ? null : v })}
              >
                <SelectTrigger className="mt-1 h-7 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Ongoing</SelectItem>
                  {allEvents.map((e) => (
                    <SelectItem key={e.id} value={e.id}>{e.title || e.id.slice(0, 8)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {(startEv || endEv) && (
            <p className="text-[10px] text-[hsl(var(--muted-foreground))]">
              {startEv ? `From: ${startEv.title}` : 'From: beginning'}
              {' · '}
              {endEv ? `Until: ${endEv.title}` : 'Ongoing'}
            </p>
          )}
          <Field label="Notes" labelClassName="text-xs">
            <Textarea
              className="mt-1 text-xs resize-none"
              rows={2}
              value={membership.notes}
              placeholder="Notes about this membership…"
              onChange={(e) => updateFactionMembership(membership.id, { notes: e.target.value })}
            />
          </Field>
        </div>
      )}
    </div>
  )
}

// ── Stance helpers ────────────────────────────────────────────────────────────

const STANCE_LABELS: Record<FactionStance, string> = {
  allied: 'Allied',
  neutral: 'Neutral',
  hostile: 'Hostile',
}

const STANCE_COLORS: Record<FactionStance, string> = {
  allied: 'text-emerald-400',
  neutral: 'text-[hsl(var(--muted-foreground))]',
  hostile: 'text-red-400',
}

function StanceIcon({ stance }: { stance: FactionStance }) {
  if (stance === 'allied') return <Handshake className="h-3.5 w-3.5" />
  if (stance === 'hostile') return <Swords className="h-3.5 w-3.5" />
  return <Minus className="h-3.5 w-3.5" />
}

// ── Relation row ──────────────────────────────────────────────────────────────

function RelationRow({
  rel, otherFaction, onDelete,
}: {
  rel: FactionRelationship
  otherFaction: Faction
  onDelete: () => void
}) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const gate = useGate()

  // The stance still shows — it is world state a reader wants — but as a label
  // rather than a picker that would rewrite it.
  if (gate.active) {
    return (
      <div className="flex items-center gap-2 rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-2">
        <div className="h-3 w-3 rounded-full shrink-0" style={{ background: otherFaction.color }} />
        <span className="flex-1 text-sm truncate">{otherFaction.name}</span>
        <span className={`flex shrink-0 items-center gap-1 text-[11px] ${STANCE_COLORS[rel.stance]}`}>
          <StanceIcon stance={rel.stance} />
          {STANCE_LABELS[rel.stance]}
        </span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-2">
      <div className="h-3 w-3 rounded-full shrink-0" style={{ background: otherFaction.color }} />
      <span className="flex-1 text-sm truncate">{otherFaction.name}</span>
      <Select
        value={rel.stance}
        onValueChange={(v) => updateFactionRelationship(rel.id, { stance: v as FactionStance })}
      >
        <SelectTrigger className={`h-6 w-24 text-[11px] gap-1 ${STANCE_COLORS[rel.stance]}`}>
          <span className="flex items-center gap-1">
            <StanceIcon stance={rel.stance} />
            {STANCE_LABELS[rel.stance]}
          </span>
        </SelectTrigger>
        <SelectContent>
          {(['allied', 'neutral', 'hostile'] as FactionStance[]).map((s) => (
            <SelectItem key={s} value={s} className={STANCE_COLORS[s]}>
              <span className="flex items-center gap-1.5">
                <StanceIcon stance={s} />
                {STANCE_LABELS[s]}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <button
        onClick={() => setConfirmDelete(true)}
        aria-label={`Remove the relation with ${otherFaction.name}`}
        className="text-[hsl(var(--muted-foreground))] hover:text-red-400 transition-colors"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(v) => { if (!v) setConfirmDelete(false) }}
        title="Remove relation"
        description={`Remove the relationship with "${otherFaction.name}"?`}
        onConfirm={onDelete}
      />
    </div>
  )
}

// ── Faction detail panel ──────────────────────────────────────────────────────

function FactionDetailPanel({
  faction, worldId, onClose,
}: {
  faction: Faction
  worldId: string
  onClose: () => void
}) {
  const [name, setName] = useState(faction.name)
  const [description, setDescription] = useState(faction.description)
  const [color, setColor] = useState(faction.color)
  const [tags, setTags] = useState<string[]>(faction.tags ?? [])
  const [tagInput, setTagInput] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)

  // Escape closes the panel, as Help says it does (UX-3-7), except in a field, which keeps its words (`escapeCloses`).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!escapeCloses(e) || somethingAbove()) return
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  const [addingMember, setAddingMember] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)

  const [addingRelation, setAddingRelation] = useState(false)
  const gate = useGate()

  const memberships = useMembershipsForFaction(faction.id)
  const allFactions = useFactions(worldId)
  const allRelations = useFactionRelationships(worldId)
  const myRelations = allRelations.filter(
    (r) => r.factionAId === faction.id || r.factionBId === faction.id
  )
  const relatedFactionIds = new Set(myRelations.map((r) =>
    r.factionAId === faction.id ? r.factionBId : r.factionAId
  ))
  const unrelatedFactions = allFactions.filter(
    (f) => f.id !== faction.id && !relatedFactionIds.has(f.id)
  )
  // Territories name places, so they go through the reveal gate like any other
  // place: a faction's holdings would otherwise list somewhere the reader has
  // not reached, which is how "Hogwarts School of Witchcraft and Wizardry"
  // reached this panel at chapter one.
  const allTerritories = useLiveQuery(
    () => db.mapRegions.where('factionId').equals(faction.id).toArray(),
    [faction.id],
    []
  )
  const allTerritoryLocations = useLiveQuery(
    () => db.locationMarkers.where('factionId').equals(faction.id).toArray(),
    [faction.id],
    []
  )
  const territories = gate.filter(allTerritories)
  const territoryLocations = gate.filter(allTerritoryLocations)
  const allLayers = useMapLayers(worldId)
  const layerById = new Map(allLayers.map((l) => [l.id, l]))
  const characters = useCharacters(worldId)
  const allEvents = useWorldEvents(worldId)

  const memberIds = new Set(memberships.map((m) => m.characterId))
  const nonMembers = characters.filter((c) => !memberIds.has(c.id))

  async function save() {
    await updateFaction(faction.id, { name: name.trim(), description: description.trim(), color })
    setSavedFlash(true)
    setTimeout(() => setSavedFlash(false), 1500)
  }

  function addTag() {
    const t = tagInput.trim().toLowerCase()
    if (!t || tags.includes(t)) { setTagInput(''); return }
    const next = [...tags, t]
    setTags(next)
    setTagInput('')
    updateFaction(faction.id, { tags: next })
  }

  function removeTag(t: string) {
    const next = tags.filter((x) => x !== t)
    setTags(next)
    updateFaction(faction.id, { tags: next })
  }

  async function handleDelete() {
    await deleteFaction(faction.id)
    onClose()
  }

  async function handleCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const blob = await storeBlob(bibleOf(worldId), file)
    await updateFaction(faction.id, { coverImageId: blob.id })
    e.target.value = '' // so the same file can be picked again
  }

  async function removeCover() {
    await updateFaction(faction.id, { coverImageId: null })
  }

  async function addRelation(otherFactionId: string) {
    await createFactionRelationship({
      worldId,
      factionAId: faction.id,
      factionBId: otherFactionId,
      stance: 'neutral',
      notes: '',
    })
    setAddingRelation(false)
  }

  async function addMember(characterId: string) {
    await createFactionMembership({
      worldId,
      factionId: faction.id,
      characterId,
      role: null,
      startEventId: null,
      endEventId: null,
      notes: '',
    })
    setAddingMember(false)
  }

  return (
    <div className="absolute inset-0 z-30 flex h-full flex-col bg-[hsl(var(--card))] shadow-xl lg:static lg:z-auto lg:w-80 lg:shrink-0 lg:border-l lg:border-[hsl(var(--border))]">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-[hsl(var(--border))] px-4 py-3">
        <div className="h-3 w-3 rounded-full shrink-0" style={{ background: faction.color }} />
        <span className="flex-1 text-sm font-semibold truncate">{faction.name}</span>
        {savedFlash && (
          <span className="text-[10px] text-emerald-400 shrink-0">Saved</span>
        )}
        <button
          onClick={onClose}
          aria-label="Close faction panel"
          className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-auto p-4 flex flex-col gap-4">
        {/*
          ── Cover ──
          `Faction.coverImageId` has been on the record since factions landed,
          and until now nothing wrote it and nothing drew it: the create path
          set it to null and that was the whole of its life. Two of the shipped
          Library worlds carry one anyway, because the generator could set what
          the app could not — the plate of the three kings of Lion Camel Ridge
          is a single composition rather than three panels, so it belongs to the
          faction rather than to any one of them.

          Drawn the way a location's picture is, and for the same reason: a
          banner, because these are wide plates rather than avatars, with the
          controls tucked into the corner once there is something to tuck them
          against — and a labelled invitation while the slot is empty, because
          on a 128px box the corner pill is a speck nobody finds. That lesson
          was learned on the location panel; there is no reason to learn it
          again here.

          A reader with no cover is shown nothing rather than a slot they
          cannot fill.
        */}
        {faction.coverImageId ? (
          <div className="relative">
            <PortraitImage
              imageId={faction.coverImageId}
              alt={`${faction.name} cover`}
              className="h-32 w-full rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--muted))] object-cover"
              zoomable
            />
            {!gate.active && (
              <div className="absolute bottom-1 right-1 flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-1">
                <label className="cursor-pointer rounded-sm text-white/90 hover:text-white focus-within:ring-2 focus-within:ring-white">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <input type="file" accept="image/*" className="sr-only" onChange={handleCoverUpload} aria-label="Upload faction cover image" />
                </label>
                <LinkImageButton
                  worldId={bibleOf(worldId)}
                  onLinked={(blobId) => updateFaction(faction.id, { coverImageId: blobId })}
                  triggerClassName="text-white/90 hover:text-white"
                  triggerAriaLabel="Link faction cover image by URL"
                />
                <button
                  type="button"
                  aria-label="Remove faction cover image"
                  onClick={removeCover}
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
            <p className="text-xs text-[hsl(var(--muted-foreground))]">No cover image for this faction yet</p>
            <div className="flex items-center gap-2">
              <label
                aria-label="Upload faction cover image"
                className="pw-tap flex cursor-pointer items-center gap-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1 text-xs font-medium text-[hsl(var(--foreground))] hover:border-[hsl(var(--ring))] focus-within:ring-2 focus-within:ring-[hsl(var(--ring))]"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload
                <input type="file" accept="image/*" className="sr-only" onChange={handleCoverUpload} />
              </label>
              <LinkImageButton
                worldId={bibleOf(worldId)}
                onLinked={(blobId) => updateFaction(faction.id, { coverImageId: blobId })}
                triggerClassName="pw-tap rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1 text-xs font-medium text-[hsl(var(--foreground))] hover:border-[hsl(var(--ring))]"
                triggerAriaLabel="Link faction cover image by URL"
                triggerLabel="Link"
              />
            </div>
          </div>
        )}

        {/* Edit fields */}
        {gate.active ? (
          faction.description ? (
            <p className="whitespace-pre-wrap text-sm text-[hsl(var(--muted-foreground))]">
              {faction.description}
            </p>
          ) : null
        ) : (
          <div className="flex flex-col gap-3">
            <Field label="Name">
              <Input className="mt-1" value={name} onChange={(e) => setName(e.target.value)} onBlur={save} />
            </Field>
            <Field label="Description">
              <Textarea className="mt-1 resize-none text-sm" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} onBlur={save} />
            </Field>
            {/* A row of swatches is no one control, so a group named "Colour" rather than a label that names nothing. */}
            <div role="group" aria-labelledby={`${faction.id}-colour`}>
              <FieldName id={`${faction.id}-colour`}>Colour</FieldName>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${color === c ? 'border-white scale-110' : 'border-transparent'}`}
                    style={{ background: c }}
                    // Ten swatches with no name at all (UX-3-8).
                    aria-label={`Colour: ${colorName(c)}`}
                    aria-pressed={color === c}
                    onClick={() => { setColor(c); updateFaction(faction.id, { color: c }); setSavedFlash(true); setTimeout(() => setSavedFlash(false), 1500) }}
                  />
                ))}
                <input
                  type="color"
                  className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  onBlur={() => save()}
                  title="Custom colour"
                  aria-label="Custom colour"
                />
              </div>
            </div>
          </div>
        )}

        {/* Tags */}
        {(gate.active ? tags.length > 0 : true) && (
          <Field label="Tags">
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {tags.map((t) => (
                <span key={t} className="flex items-center gap-1 rounded bg-[hsl(var(--border))] px-2 py-0.5 text-xs text-[hsl(var(--foreground))]">
                  {t}
                  {!gate.active && (
                    <button onClick={() => removeTag(t)} aria-label={`Remove tag ${t}`} className="text-[hsl(var(--muted-foreground))] hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
              {!gate.active && (
                <Input
                  className="h-6 w-24 text-xs"
                  placeholder="Add tag…"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag() }
                    if (e.key === 'Backspace' && !tagInput && tags.length) removeTag(tags[tags.length - 1])
                  }}
                  onBlur={addTag}
                />
              )}
            </div>
          </Field>
        )}

        {/* Members */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-[hsl(var(--muted-foreground))]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
              Members ({memberships.length})
            </span>
          </div>

          {memberships.length === 0 && (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">No members yet.</p>
          )}

          <div className="flex flex-col gap-1.5">
            {memberships.map((m) => (
              <MembershipRow
                key={m.id}
                membership={m}
                characters={characters}
                allEvents={allEvents ?? []}
                onDelete={() => deleteFactionMembership(m.id)}
              />
            ))}
          </div>

          {gate.active ? null : addingMember ? (
            <Select onValueChange={addMember} value="">
              <SelectTrigger className="text-xs h-8">
                <SelectValue placeholder="Choose character…" />
              </SelectTrigger>
              <SelectContent>
                {nonMembers.length === 0 ? (
                  <SelectItem value="__none__" disabled>All characters are members</SelectItem>
                ) : (
                  nonMembers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs"
              onClick={() => setAddingMember(true)}
              disabled={nonMembers.length === 0}
            >
              <Plus className="h-3.5 w-3.5" /> Add member
            </Button>
          )}
        </div>

        {/* Relations */}
        {allFactions.length > 1 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5">
              <Swords className="h-3.5 w-3.5 text-[hsl(var(--muted-foreground))]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                Relations ({myRelations.length})
              </span>
            </div>

            {myRelations.length === 0 && (
              <p className="text-xs text-[hsl(var(--muted-foreground))]">No inter-faction relations defined.</p>
            )}

            <div className="flex flex-col gap-1.5">
              {myRelations.map((rel) => {
                const otherId = rel.factionAId === faction.id ? rel.factionBId : rel.factionAId
                const other = allFactions.find((f) => f.id === otherId)
                if (!other) return null
                return (
                  <RelationRow
                    key={rel.id}
                    rel={rel}
                    otherFaction={other}
                    onDelete={() => deleteFactionRelationship(rel.id)}
                  />
                )
              })}
            </div>

            {gate.active ? null : addingRelation ? (
              <Select onValueChange={addRelation} value="">
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Choose faction…" />
                </SelectTrigger>
                <SelectContent>
                  {unrelatedFactions.length === 0 ? (
                    <SelectItem value="__none__" disabled>All factions have a relation</SelectItem>
                  ) : (
                    unrelatedFactions.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        <span className="flex items-center gap-2">
                          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: f.color }} />
                          {f.name}
                        </span>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                onClick={() => setAddingRelation(true)}
                disabled={unrelatedFactions.length === 0}
              >
                <Plus className="h-3.5 w-3.5" /> Add relation
              </Button>
            )}
          </div>
        )}

        {/* Territories */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <MapIcon className="h-3.5 w-3.5 text-[hsl(var(--muted-foreground))]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
              Territories ({territories.length + territoryLocations.length})
            </span>
          </div>

          {territories.length === 0 && territoryLocations.length === 0 ? (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              {gate.active ? 'No known territories.' : 'No regions or locations assigned — open a region or location on the map and set its owning faction.'}
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              {territories.map((r) => {
                const layer = layerById.get(r.mapLayerId)
                return (
                  <div key={r.id} className="flex items-center gap-2 rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-2">
                    <span className="h-3 w-3 rounded-full shrink-0" style={{ background: r.fillColor }} />
                    <span className="flex-1 text-sm truncate">{r.name}</span>
                    {layer && (
                      <span className="text-[10px] text-[hsl(var(--muted-foreground))] shrink-0">{layer.name}</span>
                    )}
                  </div>
                )
              })}
              {territoryLocations.map((m) => {
                const layer = m.mapLayerId ? layerById.get(m.mapLayerId) : undefined
                return (
                  <div key={m.id} className="flex items-center gap-2 rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-2">
                    <MapPin className="h-3 w-3 shrink-0 text-[hsl(var(--muted-foreground))]" />
                    <span className="flex-1 text-sm truncate">{m.name}</span>
                    {layer && (
                      <span className="text-[10px] text-[hsl(var(--muted-foreground))] shrink-0">{layer.name}</span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Related Lore */}
        <RelatedLoreSection worldId={worldId} entityId={faction.id} entityName={faction.name} />
      </div>

      {/* Footer */}
      {!gate.active && (
        <div className="border-t border-[hsl(var(--border))] p-3">
          <Button
            variant="ghost"
            size="sm"
            className={QUIET_DANGER}
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete faction
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${faction.name}"?`}
        description="Its memberships go with it. Undo brings them back."
        onConfirm={handleDelete}
      />
    </div>
  )
}

// ── Factions View ─────────────────────────────────────────────────────────────

export default function FactionsView() {
  const { worldId } = useParams<{ worldId: string }>()
  const gate = useGate()
  const allWorldFactions = useFactions(worldId ?? null)
  // A faction the reader has not met anybody in gives its existence away — the
  // roster used to list every one of them while search hid the same faction at
  // the same cursor.
  const factionReveal = useFactionReveal(worldId ?? null, gate)
  const factions = allWorldFactions.filter((f) => factionReveal.has(f.id))
  const allMemberships = useFactionMemberships(worldId ?? null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [aiOpen, setAiOpen] = useState(false)
  const [search, setSearch] = useState('')

  const selectedFaction = factions.find((f) => f.id === selectedId) ?? null
  const allStances = useFactionRelationships(worldId ?? null)

  const shown = search.trim()
    ? factions.filter((f) => f.name.toLowerCase().includes(search.trim().toLowerCase()))
    : factions

  // Count members per faction
  const memberCountById = new Map<string, number>()
  for (const m of allMemberships) {
    memberCountById.set(m.factionId, (memberCountById.get(m.factionId) ?? 0) + 1)
  }

  // Allies and enemies per faction. A stance is stored once for the pair, so
  // both sides are counted from the one record.
  const stanceCountById = new Map<string, { allied: number; hostile: number }>()
  for (const rel of allStances) {
    if (rel.stance !== 'allied' && rel.stance !== 'hostile') continue
    for (const id of [rel.factionAId, rel.factionBId]) {
      const cur = stanceCountById.get(id) ?? { allied: 0, hostile: 0 }
      cur[rel.stance] += 1
      stanceCountById.set(id, cur)
    }
  }

  async function handleCreate() {
    if (!newName.trim() || !worldId) return
    const f = await createFaction({
      worldId,
      name: newName.trim(),
      description: '',
      color: PRESET_COLORS[factions.length % PRESET_COLORS.length],
      coverImageId: null,
      tags: [],
    })
    setNewName('')
    setCreating(false)
    setSelectedId(f.id)
  }

  return (
    <div className="relative flex h-full">
      {/* Main list */}
      <div className="flex flex-1 flex-col min-w-0">
        <PageHeader
          icon={Shield}
          title="Factions"
          count={factions.length}
          description="Organizations characters belong to — kingdoms, guilds, cults."
          actions={
            creating ? (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  className="h-8 w-48 text-sm"
                  placeholder="Faction name…"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreate()
                    if (e.key === 'Escape') { setCreating(false); setNewName('') }
                  }}
                  autoFocus
                />
                <Button size="sm" onClick={handleCreate} disabled={!newName.trim()}>Create</Button>
                <Button size="sm" variant="ghost" aria-label="Cancel the new faction" onClick={() => { setCreating(false); setNewName('') }}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setAiOpen(true)}>
                  <Sparkles className="h-3.5 w-3.5" /> Generate with AI
                </Button>
                <Button size="sm" className="gap-1.5" onClick={() => setCreating(true)}>
                  <Plus className="h-3.5 w-3.5" /> New Faction
                </Button>
              </div>
            )
          }
        >
          {/* FAC-2: Items, Knowledge, Lore and Characters all carry one here,
              in this position. Ten factions do not need searching; the
              inconsistency across four sibling rosters was the finding. */}
          <Input
            placeholder="Search factions…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 max-w-xs text-sm"
          />
        </PageHeader>

        {/* Grid */}
        <div className="flex-1 overflow-auto p-4">
          {factions.length === 0 ? (
            <EmptyState
              icon={Shield}
              preview={<ScreenMiniPreview kind="factions" />}
              title="No factions yet"
              description="Factions are organizations characters can belong to — kingdoms, guilds, cults. Optional, but powerful for political stories."
              action={
                <Button onClick={() => setCreating(true)}>
                  <Plus className="h-4 w-4" /> Add Faction
                </Button>
              }
              className="h-full"
            />
          ) : shown.length === 0 ? (
            // Matching the sibling rosters: an empty grid with no word for it
            // reads as a loading failure rather than as a search with no hits.
            <EmptyState icon={Shield} title="No matches" description="Try a different search." />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
              {shown.map((faction) => {
                const count = memberCountById.get(faction.id) ?? 0
                const isSelected = faction.id === selectedId
                return (
                  <button
                    key={faction.id}
                    onClick={() => setSelectedId(isSelected ? null : faction.id)}
                    // A column from the top: a button centres what it holds, so in a row of cards of
                    // different heights the titles sat at y=188 and y=198 (UX-3-27).
                    className={`flex flex-col justify-start rounded-lg border p-4 text-left transition-colors hover:border-[hsl(var(--ring)/0.4)] ${
                      isSelected
                        ? 'border-[hsl(var(--ring))] bg-[hsl(var(--accent)/0.15)]'
                        : 'border-[hsl(var(--border))] bg-[hsl(var(--card))]'
                    }`}
                  >
                    {/*
                      FAC-3: the name was `truncate` — one line, ellipsis — set
                      directly above a description allowed two full lines, so
                      "The Fellowship of the R…" was cut while the body text it
                      titles wrapped freely. The name gets the same two lines.
                      Aligned to the top rather than the centre, so the colour
                      dot sits with the first line when the name does wrap.
                    */}
                    <div className="flex items-start gap-2 mb-2">
                      {/*
                        The cover stands in for the colour dot when there is
                        one, ringed in the faction's colour so the identity mark
                        survives rather than being replaced by the picture.

                        Only when there is one: most worlds set no faction
                        covers, and a grid of identical grey placeholders would
                        be a worse card than the dot it displaced. `alt=""`
                        because the name is the next thing in this button — a
                        repeat of it would be read out twice.
                      */}
                      {faction.coverImageId ? (
                        <div
                          className="mt-0.5 shrink-0 rounded-md border-2 p-px shadow-sm"
                          style={{ borderColor: faction.color }}
                        >
                          <PortraitImage
                            imageId={faction.coverImageId}
                            alt=""
                            className="h-8 w-8 rounded object-cover"
                            fallbackClassName="h-8 w-8 rounded"
                            fallbackIcon={Shield}
                          />
                        </div>
                      ) : (
                        <div
                          className="mt-0.5 h-4 w-4 rounded-full shrink-0 shadow-sm"
                          style={{ background: faction.color }}
                        />
                      )}
                      <span data-faction-name className="font-semibold text-sm line-clamp-2">{faction.name}</span>
                    </div>
                    {faction.description && (
                      <p className="text-xs text-[hsl(var(--muted-foreground))] line-clamp-2 mb-2">
                        {faction.description}
                      </p>
                    )}
                    <div className="flex items-center gap-1 text-[10px] text-[hsl(var(--muted-foreground))]">
                      <Users className="h-3 w-3" />
                      <span>{plural(count, 'member')}</span>
                    </div>
                    {/*
                      FAC-1: the card carried a member count and nothing else,
                      while who is hostile to whom is the point of having
                      factions at all. Allies and enemies are counted here;
                      neutral is the default and says nothing, so it is left off.
                    */}
                    {(() => {
                      const stance = stanceCountById.get(faction.id)
                      if (!stance || (stance.allied === 0 && stance.hostile === 0)) return null
                      return (
                        <div className="mt-1 flex items-center gap-2 text-[10px]">
                          {stance.allied > 0 && (
                            <span className="flex items-center gap-1 text-green-400">
                              <Handshake className="h-3 w-3" aria-hidden="true" />
                              {stance.allied} allied
                            </span>
                          )}
                          {stance.hostile > 0 && (
                            <span className="flex items-center gap-1 text-red-400">
                              <Swords className="h-3 w-3" aria-hidden="true" />
                              {stance.hostile} hostile
                            </span>
                          )}
                        </div>
                      )
                    })()}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Detail panel — only once a faction is selected, so the grid gets the
          full width the rest of the app's list views use. */}
      {selectedFaction && (
        <FactionDetailPanel
          key={selectedFaction.id}
          faction={selectedFaction}
          worldId={worldId ?? ''}
          onClose={() => setSelectedId(null)}
        />
      )}

      {worldId && (
        <GenerateFactionsDialog open={aiOpen} onOpenChange={setAiOpen} worldId={worldId} />
      )}
    </div>
  )
}

