import { describe, it, expect } from 'vitest'
import { expandWorldSpec, parseWorldSpec, worldSpecStats, type WorldSpec } from '@/lib/worldSpec'

const NOW = 1_700_000_000_000

const SPEC: WorldSpec = {
  world: { name: 'Middle Earth', description: 'A high-fantasy setting.' },
  characters: [
    { name: 'Frodo', aliases: ['Mr. Underhill'], description: 'The ring-bearer.', tags: ['protagonist'] },
    { name: 'Sam' },
    { name: 'Boromir' },
  ],
  items: [{ name: 'The One Ring', icon: 'ring' }],
  factions: [{ name: 'The Fellowship', members: ['Frodo', { name: 'Sam', role: 'Companion' }] }],
  relationships: [{ a: 'Frodo', b: 'Sam', label: 'friends', strength: 'bond', sentiment: 'positive' }],
  chapters: [
    {
      title: 'A Long-expected Party', synopsis: 'Bilbo departs.',
      events: [
        {
          id: 'e1', title: 'Frodo inherits the Ring', pov: 'Frodo',
          characters: ['Frodo'], tension: 2, beat: 'inciting-incident',
          changes: [{ who: 'Frodo', location: 'Bag End', gains: ['The One Ring'], note: 'Takes up the burden.' }],
        },
      ],
    },
    {
      title: 'The Breaking', synopsis: 'The fellowship splinters.',
      events: [
        {
          id: 'e2', title: 'Boromir falls', characters: ['Frodo', 'Sam', 'Boromir'],
          changes: [{ who: 'Boromir', dies: true, note: 'Slain by orcs.' }],
        },
      ],
    },
  ],
  lore: [{ category: 'Geography', title: 'The Shire', body: 'A green land.' }],
  knowledge: [
    { title: 'The Ring is the One Ring', origin: 'e1', revealedTo: [{ who: 'Frodo', at: 'e1' }] },
  ],
}

describe('expandWorldSpec', () => {
  const out = expandWorldSpec(SPEC, { now: NOW })

  it('creates the world, a Main Story timeline, characters and items', () => {
    expect(out.world.name).toBe('Middle Earth')
    expect(out.version).toBeGreaterThanOrEqual(17)
    expect(out.timelines).toHaveLength(1)
    expect(out.characters.map((c) => c.name).sort()).toEqual(['Boromir', 'Frodo', 'Sam'])
    expect(out.items[0].iconType).toBe('ring')
  })

  it('numbers chapters and orders events with resolved cast and POV', () => {
    expect(out.chapters.map((c) => c.number)).toEqual([1, 2])
    const e1 = out.events.find((e) => e.title === 'Frodo inherits the Ring')!
    const frodo = out.characters.find((c) => c.name === 'Frodo')!
    expect(e1.povCharacterId).toBe(frodo.id)
    expect(e1.involvedCharacterIds).toContain(frodo.id)
    expect(e1.tension).toBe(2)
    expect(e1.structureBeat).toBe('inciting-incident')
  })

  it('builds delta snapshots: first appearance + on change, the place a place and the item custody', () => {
    const frodo = out.characters.find((c) => c.name === 'Frodo')!
    const ring = out.items[0]
    const e1 = out.events.find((e) => e.title === 'Frodo inherits the Ring')!
    const frodoSnaps = out.characterSnapshots.filter((s) => s.characterId === frodo.id)
    // Frodo: one snapshot (first appearance + the ring change at the same event).
    expect(frodoSnaps).toHaveLength(1)
    expect(frodoSnaps[0].statusNotes).toBe('Takes up the burden.')
    // Where he is is a place, not words in his notes.
    const bagEnd = out.locationMarkers.find((m) => m.name === 'Bag End')!
    expect(bagEnd.mapLayerId).toBeNull()
    expect(frodoSnaps[0].currentLocationMarkerId).toBe(bagEnd.id)
    // Who holds the Ring is custody's (Part B1), not a copied inventory.
    expect(frodoSnaps[0]).not.toHaveProperty('inventoryItemIds')
    expect(out.itemCustody).toEqual([expect.objectContaining({ itemId: ring.id, holderId: frodo.id, eventId: e1.id })])
  })

  it('makes each record say only what its scene changes (Part B2)', () => {
    const o = expandWorldSpec({
      world: { name: 'W' },
      characters: [{ name: 'Aria' }],
      chapters: [
        { events: [{ title: 'e1', characters: ['Aria'], changes: [{ who: 'Aria', note: 'Brave.', location: 'Gate' }] }] },
        { events: [{ title: 'e2', characters: ['Aria'], changes: [{ who: 'Aria', note: 'Tired.' }] }] },
        { events: [{ title: 'e3', characters: ['Aria'], changes: [{ who: 'Aria', location: 'Keep' }] }] },
      ],
    }, { now: NOW })
    const at = (title: string) => o.characterSnapshots.find((s) => s.eventId === o.events.find((e) => e.title === title)!.id)!
    const place = (name: string) => o.locationMarkers.find((m) => m.name === name)!.id
    // e2 changes only the note: no place, no life, no copy of the note before.
    expect(at('e2').statusNotes).toBe('Tired.')
    expect(at('e2').currentLocationMarkerId).toBeUndefined()
    expect(at('e2').isAlive).toBeUndefined()
    // e3 changes only the place.
    expect(at('e3').currentLocationMarkerId).toBe(place('Keep'))
    expect(at('e3').statusNotes).toBeUndefined()
    // ...and e1 says both, as the first.
    expect(at('e1').currentLocationMarkerId).toBe(place('Gate'))
    expect(at('e1').statusNotes).toBe('Brave.')
    expect(o.locationMarkers.map((m) => m.name)).toEqual(['Gate', 'Keep'])
  })

  it('does not emit a snapshot for a present character whose state is unchanged', () => {
    const sam = out.characters.find((c) => c.name === 'Sam')!
    // Sam only appears in e2 (first appearance → exactly one anchor snapshot).
    expect(out.characterSnapshots.filter((s) => s.characterId === sam.id)).toHaveLength(1)
  })

  it('records a death as isAlive:false from the change event', () => {
    const boromir = out.characters.find((c) => c.name === 'Boromir')!
    const snap = out.characterSnapshots.find((s) => s.characterId === boromir.id)!
    expect(snap.isAlive).toBe(false)
  })

  it('resolves faction members and relationships by name', () => {
    expect(out.factions[0].name).toBe('The Fellowship')
    expect(out.factionMemberships).toHaveLength(2)
    const rel = out.relationships[0]
    const frodo = out.characters.find((c) => c.name === 'Frodo')!
    const sam = out.characters.find((c) => c.name === 'Sam')!
    expect([rel.characterAId, rel.characterBId].sort()).toEqual([frodo.id, sam.id].sort())
    expect(rel.strength).toBe('bond')
  })

  it('resolves knowledge origin and reveals to real event/character ids', () => {
    const e1 = out.events.find((e) => e.title === 'Frodo inherits the Ring')!
    const fact = out.knowledgeFacts![0]
    expect(fact.originEventId).toBe(e1.id)
    expect(out.knowledgeReveals).toHaveLength(1)
    expect(out.knowledgeReveals![0].eventId).toBe(e1.id)
  })

  it('groups lore pages under created categories', () => {
    expect(out.loreCategories.map((c) => c.name)).toEqual(['Geography'])
    expect(out.lorePages[0].categoryId).toBe(out.loreCategories[0].id)
  })

  it('drops references it cannot resolve instead of throwing', () => {
    const spec: WorldSpec = {
      world: { name: 'W' },
      characters: [{ name: 'A' }],
      chapters: [{ events: [{ title: 'x', characters: ['A', 'Ghost'], changes: [{ who: 'Nobody', note: 'n' }] }] }],
      relationships: [{ a: 'A', b: 'Ghost' }],
    }
    const o = expandWorldSpec(spec, { now: NOW })
    expect(o.events[0].involvedCharacterIds).toHaveLength(1) // Ghost dropped
    expect(o.relationships).toHaveLength(0) // unresolved pair dropped
    // Only A's first-appearance snapshot; the "Nobody" change is ignored.
    expect(o.characterSnapshots).toHaveLength(1)
  })

  it('uses the same timestamp everywhere', () => {
    expect(out.exportedAt).toBe(NOW)
    expect(out.world.createdAt).toBe(NOW)
    expect(out.events[0].createdAt).toBe(NOW)
  })
})

describe('expandWorldSpec: what the app models since the spec began', () => {
  const o = expandWorldSpec({
    world: { name: 'Fog' },
    fields: [
      { for: 'character', name: 'School', type: 'choice', options: ['Fire', 'Water'] },
      { for: 'character', name: 'Age', type: 'number' },
      { for: 'item', name: 'Forged', type: 'yesNo' },
      { for: 'place', name: 'Population', type: 'number' },
    ],
    places: [{ name: 'soho', description: 'A district.', type: 'region', fields: { Population: 900 } }],
    characters: [
      { name: 'Henry Jekyll', fields: { School: 'water', Age: '50', Unknown: 'x' } },
      { name: 'Edward Hyde', revealedAs: { who: 'Henry Jekyll', at: 'e2' }, aliasesFrom: [{ alias: 'the Beast', at: 'e2' }] },
      { name: 'Strider', nameChanges: [{ at: 'e2', name: 'Aragorn' }] },
      { name: 'Old King', offStage: true },
      { name: 'Prince' },
    ],
    items: [
      { name: 'Rations', collective: true, fields: { Forged: 'no' } },
      { name: 'Letter', staysInEra: true },
    ],
    factions: [
      { name: 'Guild', members: [{ name: 'Henry Jekyll', joins: 'e1', leaves: 'e2', leavesForGood: true }] },
      { name: 'Crown', members: ['Prince'] },
    ],
    factionStances: [{ a: 'Guild', b: 'Crown', stance: 'hostile', notes: 'Old feud.' }, { a: 'Guild', b: 'Nobody' }],
    relationships: [
      { a: 'Prince', b: 'Old King', family: { parent: 'Old King' } },
      { a: 'Henry Jekyll', b: 'Strider', family: { partner: 'betrothed' }, label: 'promised' },
      { a: 'Prince', b: 'Strider', family: { parent: 'Henry Jekyll' } },
    ],
    chapters: [{ events: [
      { id: 'e1', title: 'Fog', place: 'Soho', characters: ['Henry Jekyll'] },
      { id: 'e2', title: 'Door', place: 'Soho', characters: ['Edward Hyde'] },
    ] }],
    lore: [{ title: 'Soho', links: ['Soho', 'Henry Jekyll', 'Guild', 'Rations', 'Nobody'], visibleFrom: 'e2' }],
    knowledge: [{ title: 'Hyde is Jekyll', spoilerWords: [' Jekyll ', 'Jekyll', '', 3 as unknown as string] }],
  }, { now: NOW })
  const char = (n: string) => o.characters.find((c) => c.name === n)!
  const ev = (slugTitle: string) => o.events.find((e) => e.title === slugTitle)!.id

  it('a reveal, a name change, an alias known from a scene, and off stage', () => {
    expect(char('Edward Hyde').revealedAs).toEqual({ characterId: char('Henry Jekyll').id, eventId: ev('Door') })
    expect(char('Edward Hyde').aliasesFrom).toEqual([{ alias: 'the Beast', eventId: ev('Door') }])
    expect(char('Edward Hyde').aliases).toContain('the Beast')
    expect(char('Strider').nameChanges).toEqual([{ eventId: ev('Door'), name: 'Aragorn' }])
    expect(char('Old King').offStage).toBe(true)
    expect(char('Prince')).not.toHaveProperty('offStage')
  })

  it('collective items and items that stay in their era', () => {
    expect(o.items.find((i) => i.name === 'Rations')!.isCollective).toBe(true)
    expect(o.items.find((i) => i.name === 'Letter')!.staysInEra).toBe(true)
    expect(o.items.find((i) => i.name === 'Letter')).not.toHaveProperty('isCollective')
  })

  it('when a member joins and leaves, and how factions stand', () => {
    const m = o.factionMemberships.find((x) => x.characterId === char('Henry Jekyll').id)!
    expect(m).toMatchObject({ startEventId: ev('Fog'), endEventId: ev('Door'), leavesForGood: true })
    expect(o.factionMemberships.find((x) => x.characterId === char('Prince').id)).toMatchObject({ startEventId: null, endEventId: null })
    expect(o.factionRelationships).toHaveLength(1)
    expect(o.factionRelationships[0]).toMatchObject({ stance: 'hostile', notes: 'Old feud.' })
  })

  it('family links: a parent must be one of the pair', () => {
    const rel = (a: string, b: string) => o.relationships.find((r) => r.characterAId === char(a).id && r.characterBId === char(b).id)!
    expect(rel('Prince', 'Old King').kinship).toEqual({ kind: 'parent', parentId: char('Old King').id, parent: 'birth' })
    expect(rel('Prince', 'Old King').label).toBe('parent')
    expect(rel('Henry Jekyll', 'Strider').kinship).toEqual({ kind: 'partner', partner: 'betrothed' })
    expect(rel('Henry Jekyll', 'Strider').label).toBe('promised')
    expect(rel('Prince', 'Strider')).not.toHaveProperty('kinship')
  })

  it('scene places, lore links and visibility, spoiler words', () => {
    const soho = o.locationMarkers.find((m) => m.name === 'soho')!
    expect(o.locationMarkers).toHaveLength(1)
    // Described in "places", and the same place the scenes name, whatever its case.
    const population = o.customFieldDefs!.find((d) => d.name === 'Population')!
    expect(soho).toMatchObject({ description: 'A district.', iconType: 'region', customValues: { [population.id]: 900 } })
    expect(o.events.map((e) => e.locationMarkerId)).toEqual([soho.id, soho.id])
    const page = o.lorePages[0]
    expect(page.linkedEntityIds.sort()).toEqual([soho.id, char('Henry Jekyll').id, o.factions[0].id, o.items[0].id].sort())
    expect(page.visibleFromEventId).toBe(ev('Door'))
    expect(o.knowledgeFacts![0].spoilerWords).toEqual(['Jekyll'])
  })

  it('custom fields: defined by the spec, filled by name, a choice by its label', () => {
    const school = o.customFieldDefs!.find((d) => d.name === 'School')!
    const age = o.customFieldDefs!.find((d) => d.name === 'Age')!
    const forged = o.customFieldDefs!.find((d) => d.name === 'Forged')!
    expect(school).toMatchObject({ kind: 'character', type: 'choice', overTime: false })
    const water = school.options!.find((x) => x.label === 'Water')!
    expect(char('Henry Jekyll').customValues).toEqual({ [school.id]: water.id, [age.id]: 50 })
    expect(o.items[0].customValues).toEqual({ [forged.id]: false })
    expect(char('Prince')).not.toHaveProperty('customValues')
  })
})

describe('parseWorldSpec', () => {
  it('accepts a minimal valid spec', () => {
    const { spec, error } = parseWorldSpec('{"world":{"name":"W"},"chapters":[]}')
    expect(error).toBeUndefined()
    expect(spec?.world.name).toBe('W')
  })

  it('reports invalid JSON', () => {
    expect(parseWorldSpec('{not json').error).toMatch(/valid JSON/i)
  })

  it('requires world.name and chapters', () => {
    expect(parseWorldSpec('{"chapters":[]}').error).toMatch(/world\.name/)
    expect(parseWorldSpec('{"world":{"name":"W"}}').error).toMatch(/chapters/)
  })

  it('accepts a spec the assistant wrapped in a markdown fence', () => {
    const body = '{"world":{"name":"Fenced"},"chapters":[]}'
    for (const text of [
      '```json\n' + body + '\n```',
      '```\n' + body + '\n```',
      '\n  ```json\n' + body + '\n```  \n',
    ]) {
      const { spec, error } = parseWorldSpec(text)
      expect(error).toBeUndefined()
      expect(spec?.world.name).toBe('Fenced')
    }
  })

  it('still rejects genuinely broken JSON, fenced or not', () => {
    expect(parseWorldSpec('```json\n{"world": \n```').error).toMatch(/valid JSON/i)
    expect(parseWorldSpec('here is your world!').error).toMatch(/valid JSON/i)
  })
})

describe('worldSpecStats', () => {
  it('counts characters, chapters, events and factions', () => {
    expect(worldSpecStats(SPEC)).toEqual({ characters: 3, chapters: 2, events: 2, factions: 1 })
  })
})
