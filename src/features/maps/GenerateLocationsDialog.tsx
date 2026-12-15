import { useMemo } from 'react'
import { GenerateSectionDialog } from '@/features/ai'
import { useMapLayers } from '@/db/hooks/useMapLayers'
import { useAllLocationMarkers } from '@/db/hooks/useLocationMarkers'
import { parseLocationsSpec, addLocationsToWorld, countLocations, formatLocationTree } from '@/lib/sectionImport'
import type { SpecLocation } from '@/lib/sectionImport'
import { fieldsGuidance } from '@/lib/aiFields'
import { useCustomFieldDefs } from '@/db/hooks/useCustomFields'
import { useWorld } from '@/db/hooks/useWorlds'
import type { CustomFieldDef } from '@/types'

export function buildLocationsPrompt(existingTree: string, fields: CustomFieldDef[] = [], calendar = false): string {
  const fieldLines = fieldsGuidance(fields, { calendar })
  const existingBlock = existingTree
    ? `
PLACES ALREADY IN THIS WORLD (indentation shows nesting) — do NOT recreate these; only ADD new places or nest new children under one of them. To add under an existing place, reuse its EXACT name as a parent and put the new place in its "children" (a matching name is updated in place, never duplicated). A line in [square brackets] is a FLOOR/LEVEL of the place above it (e.g. "[Ground floor]"); the places indented under it live on that floor — reuse those exact names, and treat the floor as part of that place:
${existingTree}
`
    : ''

  return `You are helping me populate my story in Kathala, a story-tracking app. Output ONLY a compact JSON list of the PLACES in your world (each place may nest others via "children") — no explanation, no markdown fences.
${existingBlock}
SHAPE:
{
  "format": "kathala-locations",
  "locations": [
    {
      "name": "<place>",
      "description": "<what it is>",
      "type": "region",
      "children": [
        { "name": "<sub-place>", "type": "city", "children": [ { "name": "<district or building>", "type": "building" } ] }
      ]
    },
    {
      "name": "<a multi-storey place, e.g. a castle>",
      "type": "building",
      "levels": [
        { "name": "Ground floor", "children": [ { "name": "<room on that floor>" } ] },
        { "name": "First floor", "children": [ { "name": "<room on that floor>" } ] }
      ]
    }
  ]
}

GUIDANCE:
- The "locations" array holds the highest-level places. If the story has ONE overarching place — a world, realm, or continent that contains everything (e.g. a named setting) — you MAY make it the single top-level entry and nest everything else under it; otherwise list several top-level places. Follow the story and any instruction below. The only forbidden name is a generic container literally called "Locations" — that name is reserved, so never use it.
- A "location" is any PLACE — a world, a continent, a kingdom, a city, a tavern, a forest, a single room. It is NOT a map. Don't limit yourself to big, map-worthy places; include small and specific ones too.
- "children" means "places contained within this place" (a city inside a kingdom, a room inside an inn). Nest as deep as makes sense; a place with no sub-places just omits "children".
- "levels" is ONLY for a place that is one footprint stacked into FLOORS you switch between — a castle, tower, keep, ship, or multi-storey building. Each level has a "name" (e.g. "Dungeons", "Ground floor", "First floor") and its own "children" (the rooms/locations on that floor), ordered bottom to top. Use "levels" OR "children" on a place, not both. Most outdoor/geographic places use "children", not "levels".
- "name" is required; "description" and "type" are optional. "type" is one of: city, town, dungeon, landmark, building, region, custom — pick the closest.
${fieldLines ? `${fieldLines.replace('- "fields" fills', '- "fields" (on any place) fills')}\n` : ''}- If a place from "PLACES ALREADY IN THIS WORLD" above should gain sub-places, include it by its exact name with the new sub-places under "children"; otherwise don't repeat it.
- Output ONLY the JSON object, starting with { and ending with }.

MY STORY / WORLD:
[DESCRIBE YOUR WORLD, OR LIST THE PLACES YOU WANT, HERE]`
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  worldId: string
}

export function GenerateLocationsDialog({ open, onOpenChange, worldId }: Props) {
  const layers = useMapLayers(worldId)
  const markers = useAllLocationMarkers(worldId)
  const fields = useCustomFieldDefs(worldId, 'place')
  const calendar = !!useWorld(worldId)?.calendar
  const prompt = useMemo(
    () => buildLocationsPrompt(formatLocationTree(layers ?? [], markers ?? []), fields, calendar),
    [layers, markers, fields, calendar],
  )

  return (
    <GenerateSectionDialog<SpecLocation[]>
      open={open}
      onOpenChange={onOpenChange}
      title="Generate Locations with AI"
      intro="Map out your world's places with any AI assistant (ChatGPT, Claude, Gemini…). Copy the prompt, describe your world, and paste back the JSON — the places are created as pins on an auto-generated Locations map, nested into sub-maps. The prompt lists any places you already have so the AI extends them instead of repeating."
      noun={['location', 'locations']}
      prompt={prompt}
      parse={(text) => {
        const { locations, error, warning } = parseLocationsSpec(text)
        return error ? { error } : { data: locations, warning }
      }}
      count={(nodes) => countLocations(nodes)}
      apply={(nodes) => addLocationsToWorld(worldId, nodes)}
    />
  )
}
