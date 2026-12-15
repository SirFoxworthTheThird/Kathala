import { describe, it, expect } from 'vitest'
import {
  parseCharactersSpec, parseItemsSpec, parseFactionsSpec, parseRelationshipsSpec,
  parseLoreSpec, parseKnowledgeSpec, parseLocationsSpec,
} from '@/lib/sectionImport'
import { expandWorldSpec, parseWorldSpec } from '@/lib/worldSpec'
import { fieldsGuidance } from '@/lib/aiFields'
import { buildCharactersPrompt } from '@/features/characters/GenerateCharactersDialog'
import { buildItemsPrompt } from '@/features/items/GenerateItemsDialog'
import { buildLocationsPrompt } from '@/features/maps/GenerateLocationsDialog'
import { PROMPT as FACTIONS } from '@/features/factions/GenerateFactionsDialog'
import { PROMPT as LORE } from '@/features/lore/GenerateLoreDialog'
import { PROMPT as KNOWLEDGE } from '@/features/knowledge/GenerateKnowledgeDialog'
import { PROMPT as RELATIONSHIPS } from '@/features/relationships/GenerateRelationshipsDialog'
import { PROMPT as WORLD } from '@/features/worlds/LLMPromptDialog'
import type { CustomFieldDef } from '@/types'

/*
  A prompt promises an AI that a key does something; the parser decides whether
  it does. They drifted: the app learnt family links, reveals, stances and more,
  and no prompt could say any of them — and the whole-world import kept writing
  records in a shape the store had stopped using. Each prompt's own example is
  parsed here by its own parser, and every key it shows must survive.
*/

/** The example JSON a prompt shows the AI, between SHAPE: and the guidance. */
function shapeOf(prompt: string): string {
  const m = /SHAPE:\n([\s\S]*?)\n\n(?:GUIDANCE|RULES|Rules)/.exec(prompt)
  if (!m) throw new Error('No SHAPE block in the prompt')
  return m[1]
}

/** Every object key in a JSON value, at any depth. */
function keysIn(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) keysIn(v, out)
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) { out.add(k); keysIn(v, out) }
  }
  return out
}

/** Keys the prompt shows that its parser dropped. `format` labels the payload and is not data. */
function dropped(shape: string, parsed: unknown, renamed: Record<string, string> = {}): string[] {
  const shown = keysIn(JSON.parse(shape))
  shown.delete('format')
  const kept = keysIn(parsed)
  return [...shown].filter((k) => !kept.has(renamed[k] ?? k))
}

const FIELD: CustomFieldDef = {
  id: 'f1', worldId: 'w', kind: 'character', name: 'School', type: 'choice', overTime: false, order: 0,
  options: [{ id: 'o1', label: 'Fire' }], createdAt: 0, updatedAt: 0,
}

describe('every section prompt’s example survives its parser', () => {
  const cases: Array<[string, string, (t: string) => unknown]> = [
    ['characters', buildCharactersPrompt([FIELD]), parseCharactersSpec],
    ['items', buildItemsPrompt([{ ...FIELD, kind: 'item' }]), parseItemsSpec],
    ['factions', FACTIONS, parseFactionsSpec],
    ['relationships', RELATIONSHIPS, parseRelationshipsSpec],
    ['lore', LORE, parseLoreSpec],
    ['knowledge', KNOWLEDGE, parseKnowledgeSpec],
    ['locations', buildLocationsPrompt('', [{ ...FIELD, kind: 'place' }]), parseLocationsSpec],
  ]
  for (const [name, prompt, parse] of cases) {
    it(name, () => {
      const shape = shapeOf(prompt)
      const parsed = parse(shape) as { error?: string }
      expect(parsed.error).toBeUndefined()
      expect(dropped(shape, parsed)).toEqual([])
    })
  }

  it('the characters prompt shows fields only where the world has them, and lists them', () => {
    expect(buildCharactersPrompt([])).not.toContain('"fields"')
    expect(buildCharactersPrompt([FIELD])).toContain('"School": one of: Fire')
  })
})

describe('the whole-world prompt’s example', () => {
  const { spec, error } = parseWorldSpec(shapeOf(WORLD))
  const out = expandWorldSpec(spec!, { now: 1 })

  it('parses', () => expect(error).toBeUndefined())

  it('reaches every part of the model it shows', () => {
    // The example's placeholder names resolve where they point at each other.
    expect(out.locationMarkers.map((m) => m.name)).toEqual(['<place>', '<where it happens>'])
    // ("fields" shows its choices as "character|item|place", so defines none here: worldSpec.test.ts fills them.)
    expect(out.characters.find((c) => c.offStage)).toBeDefined()
    expect(out.characters.every((c) => !('inventoryItemIds' in c))).toBe(true)
    expect(out.characterSnapshots.every((r) => !('inventoryItemIds' in r))).toBe(true)
    expect(out.knowledgeFacts![0].spoilerWords).toEqual(['<words that give it away>'])
  })
})

describe('fieldsGuidance', () => {
  it('says nothing for a world with no fields, and leaves dates to a world with a calendar', () => {
    expect(fieldsGuidance([])).toBe('')
    const date = { ...FIELD, name: 'Born', type: 'date' as const, options: undefined }
    expect(fieldsGuidance([date])).toContain('"Born": a date, as YYYY-MM-DD')
    expect(fieldsGuidance([date], { calendar: true })).toBe('')
    expect(fieldsGuidance([{ ...FIELD, overTime: true }])).toContain('OVER TIME')
  })
})
