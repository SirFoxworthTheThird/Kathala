import { useMemo } from 'react'
import { GenerateSectionDialog } from '@/features/ai'
import { parseCharactersSpec, addCharactersToWorld } from '@/lib/sectionImport'
import { fieldsGuidance } from '@/lib/aiFields'
import { useCustomFieldDefs } from '@/db/hooks/useCustomFields'
import { useWorld } from '@/db/hooks/useWorlds'
import type { SpecCharacter } from '@/lib/worldSpec'
import type { CustomFieldDef } from '@/types'

/** The prompt, with this world's own custom fields for characters, if it has any. */
export function buildCharactersPrompt(fields: CustomFieldDef[], calendar = false): string {
  const fieldLines = fieldsGuidance(fields, { calendar })
  return `You are helping me populate my story in Kathala, a story-tracking app. Output ONLY a compact JSON list of CHARACTERS — no explanation, no markdown fences.

SHAPE:
{
  "format": "kathala-characters",
  "characters": [
    { "name": "<full name>", "aliases": ["<nickname>"], "description": "<role & key traits>", "tags": ["protagonist"], "alive": true },
    {
      "name": "<a character whose name or identity changes>",
      "nameChanges": [ { "at": "<scene title>", "name": "<the name they go by from that scene on>" } ],
      "aliasesFrom": [ { "alias": "<an alias>", "at": "<scene title where it becomes known>" } ],
      "revealedAs": { "who": "<another character's name>", "at": "<scene title where the reader learns it>" }
    },
    { "name": "<an ancestor or legend who never appears in a scene>", "offStage": true }${fieldLines ? `,
    { "name": "<full name>", "fields": { "<field name>": "<value>" } }` : ''}
  ]
}

GUIDANCE:
- "name" is required and must be unique; everything else is optional.
- "aliases" and "tags" are arrays of strings. "alive" defaults to true — set it false for characters who are already dead.
- Keep each description to a sentence or two: their role in the story and a couple of defining traits.
- "at" names a scene that ALREADY EXISTS in this world, by its title. A scene that doesn't match is ignored — nothing is created.
- "nameChanges": names a character goes by FROM a scene on (Strider, then Aragorn). Before the first, "name" applies.
- "aliasesFrom": an alias the reader only learns at a scene. Aliases not listed here are known from the start.
- "revealedAs": this character turns out to be another one (Hyde is Jekyll) — "who" names that other character, who must exist or be in this list.
- "offStage": true for someone who never appears in a scene — an ancestor, a legend. They stay in the family tree but out of scene casts.
${fieldLines ? `${fieldLines}\n` : ''}- Output ONLY the JSON object, starting with { and ending with }.

MY STORY / CAST:
[DESCRIBE YOUR STORY, OR LIST THE CHARACTERS YOU WANT, HERE]`
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  worldId: string
}

export function GenerateCharactersDialog({ open, onOpenChange, worldId }: Props) {
  const fields = useCustomFieldDefs(worldId, 'character')
  const calendar = !!useWorld(worldId)?.calendar
  const prompt = useMemo(() => buildCharactersPrompt(fields, calendar), [fields, calendar])
  return (
    <GenerateSectionDialog<SpecCharacter[]>
      open={open}
      onOpenChange={onOpenChange}
      title="Generate Characters with AI"
      intro="Add a cast to this world with any AI assistant (ChatGPT, Claude, Gemini…). Copy the prompt, describe your story, and paste back the JSON — the characters are added to the world you're in now."
      noun={['character', 'characters']}
      prompt={prompt}
      parse={(text) => {
        const { characters, error } = parseCharactersSpec(text)
        return error ? { error } : { data: characters }
      }}
      count={(chars) => chars.length}
      apply={(chars) => addCharactersToWorld(worldId, chars)}
    />
  )
}
