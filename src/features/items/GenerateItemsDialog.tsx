import { useMemo } from 'react'
import { GenerateSectionDialog } from '@/features/ai'
import { parseItemsSpec, addItemsToWorld } from '@/lib/sectionImport'
import { fieldsGuidance } from '@/lib/aiFields'
import { useCustomFieldDefs } from '@/db/hooks/useCustomFields'
import { useWorld } from '@/db/hooks/useWorlds'
import type { SpecItem } from '@/lib/worldSpec'
import type { CustomFieldDef } from '@/types'

/** The prompt, with this world's own custom fields for items, if it has any. */
export function buildItemsPrompt(fields: CustomFieldDef[], calendar = false): string {
  const fieldLines = fieldsGuidance(fields, { calendar })
  return `You are helping me populate my story in Kathala, a story-tracking app. Output ONLY a compact JSON list of ITEMS — objects characters carry, use, or lose — no explanation, no markdown fences.

SHAPE:
{
  "format": "kathala-items",
  "items": [
    { "name": "<item>", "description": "<why it matters>", "icon": "weapon", "tags": ["cursed"] },
    { "name": "<a stock, like rations or arrows>", "collective": true },
    { "name": "<a thing whose condition belongs to one era>", "staysInEra": true }${fieldLines ? `,
    { "name": "<item>", "fields": { "<field name>": "<value>" } }` : ''}
  ]
}

GUIDANCE:
- "name" is required and must be unique; everything else is optional.
- "icon" is one of: weapon, armor, potion, scroll, ring, key, treasure, book, artifact, other. Pick the closest; default to "other".
- "tags" is an array of strings.
- Keep each description to a sentence: what the item is and why it matters to the story.
- "collective": true for a stock rather than one object — rations, arrows, coins — that several people can hold some of at once.
- "staysInEra": true, in a story told across eras, for an item whose condition said in one era should not carry into another.
${fieldLines ? `${fieldLines}\n` : ''}- Output ONLY the JSON object, starting with { and ending with }.

MY STORY / ITEMS:
[DESCRIBE YOUR STORY, OR LIST THE ITEMS YOU WANT, HERE]`
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  worldId: string
}

export function GenerateItemsDialog({ open, onOpenChange, worldId }: Props) {
  const fields = useCustomFieldDefs(worldId, 'item')
  const calendar = !!useWorld(worldId)?.calendar
  const prompt = useMemo(() => buildItemsPrompt(fields, calendar), [fields, calendar])
  return (
    <GenerateSectionDialog<SpecItem[]>
      open={open}
      onOpenChange={onOpenChange}
      title="Generate Items with AI"
      intro="Add items to this world with any AI assistant (ChatGPT, Claude, Gemini…). Copy the prompt, describe your story, and paste back the JSON — the items are added to the world you're in now."
      noun={['item', 'items']}
      prompt={prompt}
      parse={(text) => {
        const { items, error } = parseItemsSpec(text)
        return error ? { error } : { data: items }
      }}
      count={(items) => items.length}
      apply={(items) => addItemsToWorld(worldId, items)}
    />
  )
}
