import { GenerateSectionDialog } from '@/features/ai'
import { parseFactionsSpec, addFactionsToWorld, type FactionsImport } from '@/lib/sectionImport'

export const PROMPT = `You are helping me populate my story in Kathala, a story-tracking app. Output ONLY a compact JSON list of FACTIONS — organizations characters belong to, like kingdoms, guilds, or cults — and how they stand toward each other. No explanation, no markdown fences.

SHAPE:
{
  "format": "kathala-factions",
  "factions": [
    {
      "name": "<group>",
      "description": "<purpose>",
      "tags": ["religious"],
      "members": [
        "<character name>",
        { "name": "<character name>", "role": "Leader" },
        { "name": "<character name>", "joins": "<scene title>", "leaves": "<later scene title>", "leavesForGood": true }
      ]
    }
  ],
  "stances": [
    { "a": "<faction name>", "b": "<faction name>", "stance": "hostile", "notes": "<why>" }
  ]
}

GUIDANCE:
- "name" is required and must be unique; everything else is optional.
- "members" reference characters BY NAME. Only names that already exist in this world are linked — unknown names are ignored, and no characters are created. Generate characters first if you need them.
- A member is either a plain name string, or { "name": …, "role": … } to give them a role in the faction.
- "joins" and "leaves" name scenes that ALREADY EXIST, by title: the member belongs from "joins" (omit: from the start) until "leaves" (omit: to the end). "leavesForGood": true means they never rejoin.
- "stances" says how two factions stand toward each other: "stance" is one of allied, neutral, hostile. Both names must be factions in this world or in this list. Give each pair at most one stance.
- Output ONLY the JSON object, starting with { and ending with }.

MY STORY / FACTIONS:
[DESCRIBE YOUR STORY, OR LIST THE FACTIONS YOU WANT, HERE]`

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  worldId: string
}

export function GenerateFactionsDialog({ open, onOpenChange, worldId }: Props) {
  return (
    <GenerateSectionDialog<FactionsImport>
      open={open}
      onOpenChange={onOpenChange}
      title="Generate Factions with AI"
      intro="Add factions to this world with any AI assistant (ChatGPT, Claude, Gemini…). Copy the prompt, describe your story, and paste back the JSON — the factions are added to the world you're in now, and members are linked to characters that already exist."
      noun={['faction', 'factions']}
      prompt={PROMPT}
      parse={(text) => {
        const { factions, stances, error } = parseFactionsSpec(text)
        return error ? { error } : { data: { factions: factions ?? [], stances: stances ?? [] } }
      }}
      count={(data) => data.factions.length + data.stances.length}
      apply={(data) => addFactionsToWorld(worldId, data.factions, data.stances)}
    />
  )
}
