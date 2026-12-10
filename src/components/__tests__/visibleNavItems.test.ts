import { describe, it, expect } from 'vitest'
import { activeNavSegment, navItems, partitionNavItems, visibleNavItems } from '../navItems'

const paths = (readingMode: boolean) => visibleNavItems({ readingMode }).map((n) => n.to)

/**
 * Reading mode takes the writing screens away, and gives the book its reader's
 * name.
 *
 * The book is one screen now — the Manuscript, which was the Timeline and the
 * Manuscript — so a reader has it whether or not the world holds prose: its
 * chapters and scenes are where they set their place, and a structural-only
 * world is nothing but chapters and scenes.
 */
describe('visibleNavItems', () => {
  it('changes nothing for a writer', () => {
    expect(visibleNavItems({ readingMode: false })).toEqual(navItems)
  })

  it('has the book once, as the Manuscript', () => {
    const books = navItems.filter((n) => n.to === 'manuscript')
    expect(books).toHaveLength(1)
    expect(books[0].label).toBe('Manuscript')
    expect(navItems.map((n) => n.to)).not.toContain('timeline')
  })

  it('gives a reader the book, under a reader’s name for it', () => {
    const shown = visibleNavItems({ readingMode: true })
    expect(shown.find((n) => n.to === 'manuscript')?.label).toBe('Book')
    expect(shown.map((n) => n.label)).not.toContain('Manuscript')
  })

  it('takes away the writing screens, and keeps the reading ones', () => {
    const shown = paths(true)
    expect(shown).not.toContain('structure')
    for (const p of ['manuscript', 'characters', 'maps', 'lore']) expect(shown).toContain(p)
    // The pairing: the writer has the ones the reader lost.
    expect(paths(false)).toContain('structure')
  })

  it('does not mutate the shared list while renaming', () => {
    visibleNavItems({ readingMode: true })
    expect(navItems.find((n) => n.to === 'manuscript')?.label).toBe('Manuscript')
  })
  it('merges Family into Relations as one Story tool destination', () => {
    expect(navItems.map((n) => n.to)).toContain('relationships')
    expect(navItems.map((n) => n.to)).not.toContain('family')
  })
})

describe('activeNavSegment', () => {
  it('extracts the top-level world screen segment case-insensitively and maps /family to relationships', () => {
    expect(activeNavSegment('/worlds/w1')).toBe('')
    expect(activeNavSegment('/worlds/w1/')).toBe('')
    expect(activeNavSegment('/worlds/w1/lore/page-3')).toBe('lore')
    expect(activeNavSegment('/worlds/w1/LORE/page-3')).toBe('lore')
    expect(activeNavSegment('/worlds/w1/manuscript/c2')).toBe('manuscript')
    expect(activeNavSegment('/worlds/w1/family')).toBe('relationships')
    expect(activeNavSegment('/worlds/w1/FAMILY')).toBe('relationships')
    expect(activeNavSegment('/worlds/w1/RELATIONSHIPS')).toBe('relationships')
    expect(activeNavSegment('/')).toBeNull()
  })
})

describe('partitionNavItems', () => {
  it('shows only core and footer (Settings) when Story tools is collapsed with nothing pinned', () => {
    const p = partitionNavItems({ readingMode: false, storyToolsOpen: false, pinnedNavTools: [], activeSegment: '' })
    expect(p.core.map((n) => n.to)).toEqual(['', 'manuscript', 'characters', 'maps'])
    expect(p.shownStoryTools).toEqual([])
    expect(p.allStoryTools.map((n) => n.to)).not.toContain('settings')
    expect(p.footer.map((n) => n.to)).toEqual(['settings'])
  })

  it('keeps pinned tools and the currently active tool visible in fixed order when collapsed', () => {
    // Pin in reverse order ('knowledge' then 'items') and activate 'lore': fixed rail order must hold.
    const p = partitionNavItems({
      readingMode: false,
      storyToolsOpen: false,
      pinnedNavTools: ['knowledge', 'items'],
      activeSegment: 'lore',
    })
    expect(p.shownStoryTools.map((n) => n.to)).toEqual(['items', 'lore', 'knowledge'])
  })

  it('shows every Story tool in fixed order when open, and still hides writing-only tools in reading mode even if pinned', () => {
    const open = partitionNavItems({ readingMode: false, storyToolsOpen: true, pinnedNavTools: [], activeSegment: '' })
    expect(open.shownStoryTools.map((n) => n.to)).toEqual(open.allStoryTools.map((n) => n.to))
    expect(open.shownStoryTools.map((n) => n.to)).toContain('structure')
    expect(open.shownStoryTools.map((n) => n.to)).toContain('research')

    const reading = partitionNavItems({
      readingMode: true,
      storyToolsOpen: false,
      pinnedNavTools: ['structure', 'research', 'lore'],
      activeSegment: '',
    })
    expect(reading.shownStoryTools.map((n) => n.to)).toEqual(['lore'])
    expect(reading.footer.map((n) => n.to)).toEqual(['settings'])
  })
})
