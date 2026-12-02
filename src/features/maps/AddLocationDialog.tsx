import { useState, useRef } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { BlockingReason } from '@/components/BlockingReason'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { createLocationMarker, useAllLocationMarkers } from '@/db/hooks/useLocationMarkers'
import { SameNameWarning } from './SameNameWarning'
import type { LocationIconType, LocationMarker } from '@/types'

const ICON_TYPES: { value: LocationIconType; label: string }[] = [
  { value: 'city', label: 'City' },
  { value: 'town', label: 'Town' },
  { value: 'dungeon', label: 'Dungeon' },
  { value: 'landmark', label: 'Landmark' },
  { value: 'building', label: 'Building' },
  { value: 'region', label: 'Region' },
  { value: 'custom', label: 'Custom' },
]

interface AddLocationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  worldId: string
  /**
   * The map this place goes on, or **null** for a place that is not on one yet.
   *
   * A place used to be a pin and a pin needs a map, so a writer with no picture
   * of their world could not name the kitchen their book happens in. An unmapped
   * place is a place all the same, and can be put on a map the day one is drawn.
   */
  mapLayerId: string | null
  /** Where on that map. Omitted for a place with no map to be anywhere on. */
  position?: { x: number; y: number }
  subtitle?: string
  onCreated?: (marker: LocationMarker) => void
}

export function AddLocationDialog({
  open, onOpenChange, worldId, mapLayerId, position, subtitle, onCreated,
}: AddLocationDialogProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  /*
    City is a map's word: a place with no map yet is often a kitchen or an
    office, and the guide's own book of one opened on *City* (UX-3-23). With
    no map it starts as no type at all, which Custom left empty already means.
  */
  const firstType: LocationIconType = mapLayerId ? 'city' : 'custom'
  const [iconType, setIconType] = useState<LocationIconType>(firstType)
  const [customType, setCustomType] = useState('')
  const [saving, setSaving] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const places = useAllLocationMarkers(worldId)

  async function save(keepOpen: boolean) {
    if (!name.trim()) return
    setSaving(true)
    const marker = await createLocationMarker({
      worldId,
      mapLayerId,
      name: name.trim(),
      description: description.trim(),
      // x and y mean nothing until the place is on a map — see `LocationMarker`.
      ...(position ? { x: position.x, y: position.y } : {}),
      iconType,
      // Only ever stored against the type it labels, so switching away from
      // Custom cannot leave a stale word behind on the record.
      customType: iconType === 'custom' ? customType.trim() || undefined : undefined,
    })
    setSaving(false)
    setName('')
    setDescription('')
    setIconType(firstType)
    setCustomType('')
    if (keepOpen) {
      onCreated?.(marker)
      requestAnimationFrame(() => nameRef.current?.focus())
      return
    }
    onOpenChange(false)
    onCreated?.(marker)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    void save(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mapLayerId ? 'Add Location' : 'Add a place'}</DialogTitle>
          {subtitle && (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">{subtitle}</p>
          )}
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Field label={<>Name <span className="text-[hsl(var(--muted-foreground))]">(required)</span></>} className="flex flex-col gap-1.5">
            {/* OP-6: three fields, one of them required, and nothing said which. */}
            <Input
              ref={nameRef}
              placeholder="e.g. Thornwall City"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-describedby="add-location-same-name"
              autoFocus
            />
            <SameNameWarning id="add-location-same-name" name={name} mapLayerId={mapLayerId} places={places} />
          </Field>
          <Field label="Type" className="flex flex-col gap-1.5">
            <Select value={iconType} onValueChange={(v) => setIconType(v as LocationIconType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ICON_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {/*
            What makes Custom an escape hatch rather than a seventh label.

            The six named types are a fantasy vocabulary; a writer mapping a
            space station had four "Building"s and one pin reading *Marn's
            Office · Custom*. Leaving this empty is fine — the place then shows
            no type at all, which is better than showing the word "Custom".
          */}
          {iconType === 'custom' && (
            <Field label="Call it" className="flex flex-col gap-1.5">
              <Input
                placeholder="Docking bay, chantry, server floor…"
                value={customType}
                onChange={(e) => setCustomType(e.target.value)}
              />
            </Field>
          )}
          <Field label="Description" className="flex flex-col gap-1.5">
            <Textarea
              placeholder="Optional description..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </Field>
          <DialogFooter className="items-center">
            <BlockingReason className="mr-auto" checks={[{ met: !!name.trim(), need: 'a name' }]} />
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            {/* Unmapped places are often entered in a batch (just like characters and items); pinned places belong to one (x, y). */}
            {!mapLayerId && (
              <Button type="button" variant="outline" disabled={!name.trim() || saving} onClick={() => void save(true)}>
                Add another place
              </Button>
            )}
            <Button type="submit" disabled={!name.trim() || saving}>
              {/* Says what the title says: it read *Add Location* under *Add a place* (UX-3-23). */}
              {saving ? 'Saving...' : mapLayerId ? 'Add Location' : 'Add a place'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
