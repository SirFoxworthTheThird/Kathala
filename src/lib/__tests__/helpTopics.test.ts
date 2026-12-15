import { describe, expect, it } from 'vitest'
import { navItems } from '@/components/navItems'
import {
  HELP_GROUPS,
  HELP_TOPICS,
  contextTopicIdsForSegment,
  filterHelpTopics,
  isTopicVisible,
  partitionHelpTopics,
  visibleHelpTopics,
} from '@/lib/helpTopics'

describe('helpTopics', () => {
  it('has unique topic ids, valid groups, and valid navigation routes', () => {
    const ids = new Set(HELP_TOPICS.map((t) => t.id))
    expect(ids.size).toBe(HELP_TOPICS.length)

    const groupIds = new Set(HELP_GROUPS.map((g) => g.id))
    const navByTo = new Map(navItems.map((n) => [n.to, n]))

    for (const topic of HELP_TOPICS) {
      expect(groupIds.has(topic.group), `unknown group ${topic.group} on ${topic.id}`).toBe(true)
      if (topic.route !== undefined) {
        const nav = navByTo.get(topic.route)
        expect(nav, `unknown route "${topic.route}" on ${topic.id}`).toBeDefined()
        // A topic visible to a reader must never link to a writing-only screen.
        if (isTopicVisible(topic, true)) {
          expect(nav?.writingOnly, `reader-visible topic ${topic.id} links to writingOnly route ${topic.route}`).not.toBe(true)
        }
      }
    }
  })

  it('partitions every visible topic exactly once with no empty groups across all routes', () => {
    const segments: Array<string | null> = [null, ...navItems.map((n) => n.to)]

    for (const readingMode of [false, true]) {
      const expectedIds = new Set(visibleHelpTopics(readingMode).map((t) => t.id))
      for (const seg of segments) {
        const { context, groups } = partitionHelpTopics(seg, readingMode)
        const seen: string[] = []
        for (const t of context) {
          expect(isTopicVisible(t, readingMode)).toBe(true)
          seen.push(t.id)
        }
        for (const g of groups) {
          expect(g.topics.length).toBeGreaterThan(0)
          for (const t of g.topics) {
            expect(isTopicVisible(t, readingMode)).toBe(true)
            seen.push(t.id)
          }
        }
        expect(new Set(seen).size, `duplicate topic on segment=${seg} reading=${readingMode}`).toBe(seen.length)
        expect(new Set(seen), `topic mismatch on segment=${seg} reading=${readingMode}`).toEqual(expectedIds)
      }
    }
  })

  it('omits the Checking & AI group in reading mode and includes it in writing mode', () => {
    const readerGroups = partitionHelpTopics('', true).groups.map((g) => g.id)
    const writerGroups = partitionHelpTopics('', false).groups.map((g) => g.id)
    expect(readerGroups).not.toContain('ai-checks')
    expect(writerGroups).toContain('ai-checks')
  })

  it('picks relevant contextual topics for each screen and respects reading mode', () => {
    expect(contextTopicIdsForSegment('maps', false)).toEqual(['maps', 'map-scale'])
    expect(contextTopicIdsForSegment('maps', true)).toEqual(['maps', 'map-scale'])
    expect(contextTopicIdsForSegment('manuscript', false)).toEqual(['manuscript', 'prose-speech'])
    expect(contextTopicIdsForSegment('manuscript', true)).toEqual(['reading-a-book', 'manuscript'])
    expect(contextTopicIdsForSegment('settings', false)).toEqual(['world-settings', 'folder-sync'])
    expect(contextTopicIdsForSegment('settings', true)).toEqual(['reading-a-book'])
    expect(contextTopicIdsForSegment('relationships', false)).toEqual(['relationships'])
    expect(contextTopicIdsForSegment('structure', false)).toEqual(['structure'])
    // Even if passed a writing-only segment while reading, no writer-only topic leaks.
    expect(contextTopicIdsForSegment('structure', true)).toEqual([])
  })

  it('filters across titles and keywords while hiding writer-only terms in reading mode', () => {
    // Shared query works in both modes.
    expect(filterHelpTopics('family tree', false).map((t) => t.id)).toContain('relationships')
    expect(filterHelpTopics('family tree', true).map((t) => t.id)).toContain('relationships')

    // Curly apostrophe normalisation.
    expect(filterHelpTopics('Writer’s Brief', false).map((t) => t.id)).toEqual(['writers-brief'])

    // Writer-only topics & writer-only phrases inside shared topics are invisible in reading mode.
    for (const writerQuery of ['guillemets', 'save state', 'generate with ai', 'undo']) {
      expect(filterHelpTopics(writerQuery, false).length, `"${writerQuery}" should match for a writer`).toBeGreaterThan(0)
      expect(filterHelpTopics(writerQuery, true), `"${writerQuery}" must not match for a reader`).toEqual([])
    }

    // Reader-only phrase matches in reading mode and not in writing mode.
    expect(filterHelpTopics('in this scene', true).map((t) => t.id)).toEqual(['reading-a-book'])
    expect(filterHelpTopics('in this scene', false)).toEqual([])

    // Multi-word AND matching narrows results accurately.
    expect(filterHelpTopics('speech pass guillemets', false).map((t) => t.id)).toEqual(['prose-speech'])
    expect(filterHelpTopics('nonexistent xyzzy', false)).toEqual([])
  })
})
