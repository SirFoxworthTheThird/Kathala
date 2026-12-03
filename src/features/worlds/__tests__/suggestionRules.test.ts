import { describe, it, expect } from 'vitest'
import {
  SUGGESTION_RULES,
  MAX_SUGGESTIONS,
  evaluateSuggestions,
  findDeadInLaterCast,
  suggestionTitle,
  type WorldSummaryData,
} from '../suggestionRules'
import type { Story } from '@/lib/stateEngine'

// ── Helpers ───────────────────────────────────────────────────────────────────

function world(overrides: Partial<WorldSummaryData> = {}): WorldSummaryData {
  return {
    characterCount:         0,
    eventCount:             0,
    hasCharacterAtAnyEvent: false,
    relationshipCount:      0,
    mapLayerCount:          0,
    lorePageCount:          0,
    factionCount:           0,
    // The default world is already backed up, so every existing case keeps
    // asking about the thing it was written to ask about.
    canBackUp:              true,
    hasBackupFolder:        true,
    ...overrides,
  }
}

function ids(suggestions: ReturnType<typeof evaluateSuggestions>) {
  return suggestions.map((r) => r.id)
}

// ── SUGG-01/02: add-character ─────────────────────────────────────────────────

describe('SUGG-01/02 — add-character rule', () => {
  it('fires when characterCount === 0', () => {
    const results = evaluateSuggestions(world({ characterCount: 0 }), [])
    expect(ids(results)).toContain('add-character')
  })

  it('does NOT fire when characterCount > 0', () => {
    const results = evaluateSuggestions(world({ characterCount: 1 }), [])
    expect(ids(results)).not.toContain('add-character')
  })
})

// ── SUGG-03: add-first-event ──────────────────────────────────────────────────

describe('SUGG-03 — add-first-event rule', () => {
  it('fires when chars > 0 AND events === 0', () => {
    const results = evaluateSuggestions(world({ characterCount: 1, eventCount: 0 }), [])
    expect(ids(results)).toContain('add-first-event')
  })

  it('does NOT fire when chars === 0', () => {
    const results = evaluateSuggestions(world({ characterCount: 0, eventCount: 0 }), [])
    expect(ids(results)).not.toContain('add-first-event')
  })

  it('does NOT fire when events > 0', () => {
    const results = evaluateSuggestions(world({ characterCount: 1, eventCount: 1 }), [])
    expect(ids(results)).not.toContain('add-first-event')
  })
})

// ── SUGG-04: place-character ──────────────────────────────────────────────────

describe('SUGG-04 — place-character rule', () => {
  it('fires when events > 0 AND no snapshots', () => {
    const results = evaluateSuggestions(
      world({ characterCount: 1, eventCount: 1, hasCharacterAtAnyEvent: false }),
      []
    )
    expect(ids(results)).toContain('place-character')
  })

  it('does NOT fire when hasCharacterAtAnyEvent is true', () => {
    const results = evaluateSuggestions(
      world({ eventCount: 1, hasCharacterAtAnyEvent: true }),
      []
    )
    expect(ids(results)).not.toContain('place-character')
  })

  it('does NOT fire when events === 0', () => {
    const results = evaluateSuggestions(
      world({ eventCount: 0, hasCharacterAtAnyEvent: false }),
      []
    )
    expect(ids(results)).not.toContain('place-character')
  })
})

// ── SUGG-05: add-relationships ────────────────────────────────────────────────

describe('SUGG-05 — add-relationships rule', () => {
  it('fires when chars >= 2 AND rels === 0', () => {
    const results = evaluateSuggestions(
      world({ characterCount: 2, relationshipCount: 0 }),
      []
    )
    expect(ids(results)).toContain('add-relationships')
  })

  it('does NOT fire when chars < 2', () => {
    const results = evaluateSuggestions(
      world({ characterCount: 1, relationshipCount: 0 }),
      []
    )
    expect(ids(results)).not.toContain('add-relationships')
  })

  it('does NOT fire when rels > 0', () => {
    const results = evaluateSuggestions(
      world({ characterCount: 3, relationshipCount: 1 }),
      []
    )
    expect(ids(results)).not.toContain('add-relationships')
  })
})

// ── SUGG-06: add-map ──────────────────────────────────────────────────────────

describe('SUGG-06 — add-map rule', () => {
  it('fires when events > 0 AND maps === 0', () => {
    const results = evaluateSuggestions(
      world({ characterCount: 1, eventCount: 1, mapLayerCount: 0 }),
      []
    )
    expect(ids(results)).toContain('add-map')
  })

  it('does NOT fire when maps > 0', () => {
    const results = evaluateSuggestions(
      world({ eventCount: 1, mapLayerCount: 1 }),
      []
    )
    expect(ids(results)).not.toContain('add-map')
  })

  it('does NOT fire when events === 0', () => {
    const results = evaluateSuggestions(
      world({ eventCount: 0, mapLayerCount: 0 }),
      []
    )
    expect(ids(results)).not.toContain('add-map')
  })
})

// ── SUGG-07: document-lore boundary ──────────────────────────────────────────

describe('SUGG-07 — document-lore boundary', () => {
  it('does NOT fire at exactly 4 events', () => {
    const results = evaluateSuggestions(
      world({ eventCount: 4, lorePageCount: 0 }),
      []
    )
    expect(ids(results)).not.toContain('document-lore')
  })

  it('fires at exactly 5 events (boundary)', () => {
    // Use a world where other higher-priority rules do NOT match so document-lore reaches the cap
    const results = evaluateSuggestions(
      world({
        characterCount: 1,            // avoids add-character
        eventCount: 5,
        hasCharacterAtAnyEvent: true, // avoids place-character
        mapLayerCount: 1,             // avoids add-map
        lorePageCount: 0,
      }),
      []
    )
    expect(ids(results)).toContain('document-lore')
  })

  it('does NOT fire when lore pages exist', () => {
    const results = evaluateSuggestions(
      world({ eventCount: 10, lorePageCount: 1 }),
      []
    )
    expect(ids(results)).not.toContain('document-lore')
  })
})

// ── SUGG-08: add-factions boundary ───────────────────────────────────────────

describe('SUGG-08 — add-factions boundary', () => {
  it('does NOT fire at 2 characters', () => {
    const results = evaluateSuggestions(
      world({ characterCount: 2, factionCount: 0 }),
      []
    )
    expect(ids(results)).not.toContain('add-factions')
  })

  it('fires at exactly 3 characters (boundary)', () => {
    // Need to dismiss other rules that would take the cap first
    const results = evaluateSuggestions(
      world({ characterCount: 3, eventCount: 1, hasCharacterAtAnyEvent: true, factionCount: 0 }),
      []
    )
    expect(ids(results)).toContain('add-factions')
  })

  it('does NOT fire when factions exist', () => {
    const results = evaluateSuggestions(
      world({ characterCount: 5, factionCount: 1 }),
      []
    )
    expect(ids(results)).not.toContain('add-factions')
  })
})

// ── SUGG-09: cap at MAX_SUGGESTIONS ──────────────────────────────────────────

describe('SUGG-09 — cap at MAX_SUGGESTIONS (3)', () => {
  it('MAX_SUGGESTIONS is 3', () => {
    expect(MAX_SUGGESTIONS).toBe(3)
  })

  it('never returns more than 3 suggestions', () => {
    // Empty world — add-character fires (1 rule).
    // With chars=2, events=0: add-first-event (char>0, events=0) fires, add-relationships fires
    // With chars=2, events=0, maps=0: add-map does NOT fire (events=0)
    // Simulate a world where many rules could fire: chars=3, events=5, hasSnap=false, rels=0, maps=0, lore=0, factions=0
    const results = evaluateSuggestions(
      world({ characterCount: 3, eventCount: 5, hasCharacterAtAnyEvent: false, relationshipCount: 0, mapLayerCount: 0, lorePageCount: 0, factionCount: 0 }),
      []
    )
    expect(results.length).toBeLessThanOrEqual(MAX_SUGGESTIONS)
  })

  it('returns exactly 3 when 4+ rules match', () => {
    // place-character (events>0, noSnap), add-relationships (chars>=2, rels=0), add-map (events>0, maps=0), document-lore (events>=5, lore=0)
    const results = evaluateSuggestions(
      world({ characterCount: 3, eventCount: 5, hasCharacterAtAnyEvent: false, relationshipCount: 0, mapLayerCount: 0, lorePageCount: 0, factionCount: 0 }),
      []
    )
    expect(results.length).toBe(3)
  })
})

// ── SUGG-10/11: Dismissal ─────────────────────────────────────────────────────

describe('SUGG-10/11 — dismissal', () => {
  it('SUGG-10: dismissed rule is excluded', () => {
    const results = evaluateSuggestions(
      world({ eventCount: 5, lorePageCount: 0 }),
      ['document-lore']
    )
    expect(ids(results)).not.toContain('document-lore')
  })

  it('SUGG-11: multiple dismissed rules are all excluded', () => {
    const results = evaluateSuggestions(
      world({ characterCount: 3, eventCount: 5, lorePageCount: 0, factionCount: 0 }),
      ['document-lore', 'add-factions']
    )
    expect(ids(results)).not.toContain('document-lore')
    expect(ids(results)).not.toContain('add-factions')
  })

  it('dismissed rules that do not match are harmless', () => {
    const results = evaluateSuggestions(world({ characterCount: 0 }), ['ghost-id'])
    expect(ids(results)).toContain('add-character')
  })
})

// ── SUGG-12: Priority order ───────────────────────────────────────────────────

describe('SUGG-12 — priority order preserved', () => {
  it('rules appear in array-definition order', () => {
    /*
      `back-up` sits fourth deliberately: after the three a world cannot work
      without, and ahead of the ones that make it richer. Keeping a copy of the
      book matters more than a relationship graph does.
    */
    const ruleOrder = SUGGESTION_RULES.map((r) => r.id)
    expect(ruleOrder).toEqual([
      'add-character', 'add-first-event', 'place-character',
      'back-up', 'export-copy', 'dead-in-cast',
      'add-relationships', 'add-map', 'document-lore', 'add-factions',
      'set-up-calendar', 'track-structure', 'explore-arc', 'track-knowledge',
    ])
  })

  it('add-character appears before add-first-event when both could apply (impossible, but order contract holds)', () => {
    const idx = (id: string) => SUGGESTION_RULES.findIndex((r) => r.id === id)
    expect(idx('add-character')).toBeLessThan(idx('add-first-event'))
    expect(idx('add-first-event')).toBeLessThan(idx('place-character'))
    expect(idx('place-character')).toBeLessThan(idx('add-relationships'))
  })

  it('high-priority rules take the cap slots over low-priority ones', () => {
    // chars=2, events=1, noSnap, rels=0, maps=0, lore=0 → 4 matching rules:
    // place-character, add-relationships, add-map, (document-lore needs 5 events)
    // Top 3 by priority should be: place-character, add-relationships, add-map
    const results = evaluateSuggestions(
      world({ characterCount: 2, eventCount: 1, hasCharacterAtAnyEvent: false, relationshipCount: 0, mapLayerCount: 0 }),
      []
    )
    expect(ids(results)).toEqual(['place-character', 'add-relationships', 'add-map'])
  })
})

// ── SUGG-13: Non-dismissible rules do not have dismissible: true ──────────────

describe('SUGG-13 — dismissible contract', () => {
  it('add-character is not dismissible', () => {
    const rule = SUGGESTION_RULES.find((r) => r.id === 'add-character')!
    expect(rule.dismissible).toBe(false)
  })

  it('add-first-event is not dismissible', () => {
    const rule = SUGGESTION_RULES.find((r) => r.id === 'add-first-event')!
    expect(rule.dismissible).toBe(false)
  })

  it('place-character is not dismissible', () => {
    const rule = SUGGESTION_RULES.find((r) => r.id === 'place-character')!
    expect(rule.dismissible).toBe(false)
  })

  /*
    Relationships and maps became dismissible: they are choices, not the three
    structural things above. A memoir with two named people needs no
    relationship graph, and a writer who does not think spatially may never
    want a map — the banner used to sit there permanently with no way to
    answer it.
  */
  it('add-relationships is dismissible', () => {
    const rule = SUGGESTION_RULES.find((r) => r.id === 'add-relationships')!
    expect(rule.dismissible).toBe(true)
  })

  it('add-map is dismissible', () => {
    const rule = SUGGESTION_RULES.find((r) => r.id === 'add-map')!
    expect(rule.dismissible).toBe(true)
  })

  /*
    And the pair, so this cannot drift into "everything is dismissible": the
    three the app genuinely cannot work without stay put.
  */
  it('leaves exactly the three structural nudges non-dismissible', () => {
    const stuck = SUGGESTION_RULES.filter((r) => !r.dismissible).map((r) => r.id)
    expect(stuck).toEqual(['add-character', 'add-first-event', 'place-character'])
  })

  it('document-lore is dismissible', () => {
    const rule = SUGGESTION_RULES.find((r) => r.id === 'document-lore')!
    expect(rule.dismissible).toBe(true)
  })

  it('add-factions is dismissible', () => {
    const rule = SUGGESTION_RULES.find((r) => r.id === 'add-factions')!
    expect(rule.dismissible).toBe(true)
  })
})

// ── SUGG-14: Empty world shows only add-character ────────────────────────────

describe('SUGG-14 — empty world', () => {
  it('shows only add-character for a brand-new world', () => {
    const results = evaluateSuggestions(world(), [])
    expect(ids(results)).toEqual(['add-character'])
  })
})

// ── SUGG-15: Fully built world shows 0 suggestions ───────────────────────────

describe('SUGG-15 — fully built world', () => {
  it('shows no suggestions when all conditions are satisfied', () => {
    const results = evaluateSuggestions(
      world({
        characterCount:         5,
        eventCount:             10,
        hasCharacterAtAnyEvent: true,
        relationshipCount:      3,
        mapLayerCount:          2,
        lorePageCount:          1,
        factionCount:           1,
      }),
      []
    )
    expect(results).toHaveLength(0)
  })
})

// ── Dismissal does not affect non-matching rules ──────────────────────────────

describe('cap-after-dismiss behaviour', () => {
  it('dismissing a rule frees a slot for the next matching rule', () => {
    // With chars=2, events=1, noSnap, rels=0, maps=0:
    // Matching (in order): place-character, add-relationships, add-map
    // Cap = 3, so all three appear. Dismiss place-character:
    // Now: add-relationships, add-map, … (no 4th rule matches)
    const results = evaluateSuggestions(
      world({ characterCount: 2, eventCount: 1, hasCharacterAtAnyEvent: false, relationshipCount: 0, mapLayerCount: 0 }),
      ['place-character']
    )
    expect(ids(results)).not.toContain('place-character')
    expect(ids(results)).toContain('add-relationships')
    expect(ids(results)).toContain('add-map')
  })
})

/**
 * The nudge that is not about making the world richer.
 *
 * A world lives in one browser's IndexedDB and clearing site data takes it. The
 * folder-copy machinery had existed for a long while with nothing anywhere
 * mentioning it, so the only writers using it were the ones who had gone
 * looking through World Settings.
 */
describe('the backup suggestion', () => {
  it('is offered once there is a scene to lose', () => {
    expect(ids(evaluateSuggestions(world({
      characterCount: 2, eventCount: 1, hasCharacterAtAnyEvent: true, hasBackupFolder: false,
    }), []))).toContain('back-up')
  })

  it('is not offered for an empty world', () => {
    // Nothing to protect yet, and the first three nudges are the ones that
    // matter while a world has no scenes in it.
    expect(ids(evaluateSuggestions(world({ hasBackupFolder: false }), []))).not.toContain('back-up')
  })

  it('stops once a folder is chosen', () => {
    expect(ids(evaluateSuggestions(world({
      characterCount: 2, eventCount: 1, hasCharacterAtAnyEvent: true, hasBackupFolder: true,
    }), []))).not.toContain('back-up')
  })

  /*
    A browser that cannot hold a folder handle is not offered a folder — a
    banner proposing something the browser will not do is the "warning with no
    reply except compliance" shape this file's docblock already names.

    But it is not offered *nothing*, which is where this landed first. Brave
    blocks the File System Access API with no flag to re-enable it, and no
    Chromium on Android exposes it, so gating on `canBackUp` alone left the
    writers with the fewest routes to a second copy the only ones never asked
    about it. A `.pwk` export works everywhere, so they are asked about that.
  */
  it('is not offered where the browser cannot do it', () => {
    const cannot = world({
      characterCount: 2, eventCount: 1, hasCharacterAtAnyEvent: true,
      hasBackupFolder: false, canBackUp: false,
    })
    expect(ids(evaluateSuggestions(cannot, []))).not.toContain('back-up')
    // The presence half, in the same test: something is offered instead.
    expect(ids(evaluateSuggestions(cannot, []))).toContain('export-copy')
  })

  it('goes once a copy has been exported, as it asked (UX-6-19)', () => {
    const cannot = { characterCount: 2, eventCount: 1, hasCharacterAtAnyEvent: true, hasBackupFolder: false, canBackUp: false }
    expect(ids(evaluateSuggestions(world({ ...cannot, hasExportedCopy: false }), []))).toContain('export-copy')
    expect(ids(evaluateSuggestions(world({ ...cannot, hasExportedCopy: true }), []))).not.toContain('export-copy')
  })

  it('and the export offer stays out of the way where a folder is possible', () => {
    expect(ids(evaluateSuggestions(world({
      characterCount: 2, eventCount: 1, hasCharacterAtAnyEvent: true,
      hasBackupFolder: false, canBackUp: true,
    }), []))).not.toContain('export-copy')
  })

  it('never offers both, whatever the world looks like', () => {
    /*
      The two conditions are each other's negation, so this cannot fail while
      that stays true — which is the point of asserting it. A later edit that
      loosens either one turns a pair of alternatives into two banners saying
      almost the same thing.
    */
    for (const canBackUp of [true, false]) {
      for (const hasBackupFolder of [true, false]) {
        for (const eventCount of [0, 1, 9]) {
          const got = ids(evaluateSuggestions(world({
            characterCount: 2, hasCharacterAtAnyEvent: true, eventCount, canBackUp, hasBackupFolder,
          }), []))
          expect(got.filter((id) => id === 'back-up' || id === 'export-copy').length)
            .toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('does not ask an empty world to export either', () => {
    expect(ids(evaluateSuggestions(world({ canBackUp: false }), []))).not.toContain('export-copy')
  })

  it('can also be answered with no', () => {
    expect(SUGGESTION_RULES.find((r) => r.id === 'export-copy')!.dismissible).toBe(true)
  })

  it('can be answered with no, like the other optional ones', () => {
    const rule = SUGGESTION_RULES.find((r) => r.id === 'back-up')
    expect(rule?.dismissible).toBe(true)
    expect(ids(evaluateSuggestions(world({
      characterCount: 2, eventCount: 1, hasCharacterAtAnyEvent: true, hasBackupFolder: false,
    }), ['back-up']))).not.toContain('back-up')
  })
})

describe('anyCharacterInAScene (P-6)', () => {
  it('is a cast in any scene, with no state recorded', async () => {
    const { anyCharacterInAScene } = await import('../suggestionRules')
    expect(anyCharacterInAScene([{ involvedCharacterIds: [] }, { involvedCharacterIds: ['c1'] }], 0)).toBe(true)
  })
  it('or a recorded state, and is false with neither', async () => {
    const { anyCharacterInAScene } = await import('../suggestionRules')
    expect(anyCharacterInAScene([{ involvedCharacterIds: [] }], 3)).toBe(true)
    expect(anyCharacterInAScene([{ involvedCharacterIds: [] }], 0)).toBe(false)
  })
})

function makeStory(order: string[], timelineOf: Record<string, string> = {}, sameEraFn = (a: string, b: string) => a === b): Story {
  const pos = new Map(order.map((id, i) => [id, i]))
  return {
    position: (id: string) => pos.get(id) ?? -1,
    timelineOf: (id: string) => timelineOf[id] ?? 'tl1',
    sameEra: (a: string, b: string) => sameEraFn(a, b),
    // Unused by findDeadInLaterCast; satisfies Story interface shape.
    chapterOf: () => undefined,
  } as unknown as Story
}

describe('findDeadInLaterCast — high-confidence dead-character continuity nudge', () => {
  const chars = [{ id: 'lucy', name: 'Lucy Westenra' }, { id: 'mina', name: 'Mina Murray' }]

  it('flags a deceased character appearing in a later non-flashback scene cast (present, remote, or POV)', () => {
    const story = makeStory(['e1', 'e2', 'e3'])
    const events = [
      { id: 'e1', title: 'The Deathbed', involvedCharacterIds: ['lucy', 'mina'] },
      { id: 'e2', title: 'The Tomb', involvedCharacterIds: ['lucy'] },
      { id: 'e3', title: 'The Call', involvedCharacterIds: ['mina'], remoteCharacterIds: ['lucy'] },
    ]
    const snaps = [{ characterId: 'lucy', eventId: 'e1', isAlive: false }]
    const res = findDeadInLaterCast(events, snaps, chars, story)
    expect(res).toEqual({
      count: 2,
      first: { characterName: 'Lucy Westenra', sceneTitle: 'The Tomb' },
    })
    const rule = SUGGESTION_RULES.find((r) => r.id === 'dead-in-cast')!
    expect(suggestionTitle(rule, world({ deadInLaterCast: res })))
      .toBe('Lucy Westenra is in the cast of “The Tomb” after dying (+1 more)')
  })

  it('ignores the death scene itself, mentions-only scenes, flashbacks, revivals, other eras, and suppressed findings', () => {
    const story = makeStory(['e1', 'e2', 'e3', 'e4', 'e5', 'e6'], { e5: 'tl2' })
    const events = [
      // e1: death scene itself — never flagged
      { id: 'e1', title: 'Death', involvedCharacterIds: ['lucy'] },
      // e2: mentioned only (e.g. "the late Miss Westenra" / reading a will) — never flagged
      { id: 'e2', title: 'The Will', involvedCharacterIds: ['mina'] },
      // e3: flashback — never flagged
      { id: 'e3', title: 'Memory', isFlashback: true, involvedCharacterIds: ['lucy'] },
      // e4: suppressed finding — skipped
      { id: 'e4', title: 'Ghost Visit', involvedCharacterIds: ['lucy'] },
      // e5: different era — skipped
      { id: 'e5', title: 'Earlier Era', involvedCharacterIds: ['lucy'] },
      // e6: after revival snapshot at e4 — alive again, not flagged
      { id: 'e6', title: 'After Revival', involvedCharacterIds: ['lucy'] },
    ]
    const snaps = [
      { characterId: 'lucy', eventId: 'e1', isAlive: false },
      { characterId: 'lucy', eventId: 'e4', isAlive: true },
    ]
    expect(findDeadInLaterCast(events, snaps, chars, story, new Set(['dead-in-event-lucy-e4']))).toEqual({ count: 0 })
  })
})

describe('moment-of-need Story tools nudges', () => {
  const mature = (overrides: Partial<WorldSummaryData> = {}) => world({
    characterCount: 3,
    eventCount: 5,
    hasCharacterAtAnyEvent: true,
    relationshipCount: 1,
    mapLayerCount: 1,
    lorePageCount: 1,
    factionCount: 1,
    ...overrides,
  })

  it('dead-in-cast fires ahead of richness rules and is dismissible', () => {
    const res = evaluateSuggestions(mature({
      deadInLaterCast: { count: 1, first: { characterName: 'Lucy', sceneTitle: 'The Tomb' } },
      datedSceneCount: 2,
      hasCalendar: false,
    }), [])
    expect(ids(res)[0]).toBe('dead-in-cast')
    expect(res[0].action).toBe('continuity')
    expect(res[0].dismissible).toBe(true)
  })

  it('set-up-calendar fires only when 2+ scenes have day counts and no calendar is set', () => {
    expect(ids(evaluateSuggestions(mature({ datedSceneCount: 1, hasCalendar: false }), []))).not.toContain('set-up-calendar')
    expect(ids(evaluateSuggestions(mature({ datedSceneCount: 2, hasCalendar: true }), []))).not.toContain('set-up-calendar')
    expect(ids(evaluateSuggestions(mature({ datedSceneCount: 2, hasCalendar: false }), []))).toContain('set-up-calendar')
  })

  it('track-structure fires at 3+ chapters with no structural beats', () => {
    expect(ids(evaluateSuggestions(mature({ chapterCount: 2, hasStructureBeat: false }), []))).not.toContain('track-structure')
    expect(ids(evaluateSuggestions(mature({ chapterCount: 3, hasStructureBeat: true }), []))).not.toContain('track-structure')
    expect(ids(evaluateSuggestions(mature({ chapterCount: 3, hasStructureBeat: false }), []))).toContain('track-structure')
  })

  it('explore-arc fires once multi-chapter snapshots exist and clears after visiting Arc', () => {
    expect(ids(evaluateSuggestions(mature({ chapterCount: 2, snapshotCount: 3, hasVisitedArc: false }), []))).not.toContain('explore-arc')
    expect(ids(evaluateSuggestions(mature({ chapterCount: 2, snapshotCount: 4, hasVisitedArc: true }), []))).not.toContain('explore-arc')
    expect(ids(evaluateSuggestions(mature({ chapterCount: 2, snapshotCount: 4, hasVisitedArc: false }), []))).toContain('explore-arc')
  })

  it('track-knowledge fires at 3+ characters and 4+ scenes with 0 knowledge facts', () => {
    expect(ids(evaluateSuggestions(mature({ characterCount: 2, eventCount: 4, knowledgeFactCount: 0 }), []))).not.toContain('track-knowledge')
    expect(ids(evaluateSuggestions(mature({ characterCount: 3, eventCount: 4, knowledgeFactCount: 1 }), []))).not.toContain('track-knowledge')
    expect(ids(evaluateSuggestions(mature({ characterCount: 3, eventCount: 4, knowledgeFactCount: 0 }), []))).toContain('track-knowledge')
  })
})
