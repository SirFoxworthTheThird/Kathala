import { describe, it, expect } from 'vitest'
import {
  parseCollapsed, serialiseCollapsed, isSectionOpen, toggleSection,
  revealSection,
} from '@/lib/settingsSections'

/**
 * HB-9's remaining part. The one decision worth guarding is which set is
 * stored: the **collapsed** ids, so a section nobody has heard of is open. The
 * opposite choice looks identical on the day it ships and folds every future
 * section shut for everyone who ever used the control.
 */

const PAGE = ['settings-world', 'settings-theme', 'settings-calendar']

describe('parseCollapsed', () => {
  it('reads a stored list', () => {
    expect(parseCollapsed('["settings-theme"]')).toEqual(['settings-theme'])
  })

  it('treats nothing stored as nothing collapsed', () => {
    expect(parseCollapsed(null)).toEqual([])
  })

  it('survives junk rather than throwing on a settings screen', () => {
    // localStorage is shared with other tabs, other versions and the user.
    expect(parseCollapsed('not json')).toEqual([])
    expect(parseCollapsed('{"a":1}')).toEqual([])
    expect(parseCollapsed('[1, "settings-theme", null]')).toEqual(['settings-theme'])
  })

  it('round-trips what it writes', () => {
    expect(parseCollapsed(serialiseCollapsed(PAGE))).toEqual(PAGE)
  })
})

describe('isSectionOpen', () => {
  it('opens a section nobody has collapsed', () => {
    expect(isSectionOpen([], 'settings-theme')).toBe(true)
  })

  it('and a section this store has never heard of', () => {
    // The whole reason the collapsed set is the one stored: a section added
    // next year must not arrive shut for everyone who used this before it.
    expect(isSectionOpen(['settings-theme'], 'settings-invented-later')).toBe(true)
  })

  it('closes one that is collapsed', () => {
    expect(isSectionOpen(['settings-theme'], 'settings-theme')).toBe(false)
  })
})

describe('toggleSection', () => {
  it('closes an open section and opens a closed one', () => {
    expect(toggleSection([], 'settings-theme')).toEqual(['settings-theme'])
    expect(toggleSection(['settings-theme'], 'settings-theme')).toEqual([])
  })

  it('leaves the others alone', () => {
    expect(toggleSection(['settings-world'], 'settings-theme'))
      .toEqual(['settings-world', 'settings-theme'])
  })

  it('does not mutate what it was given', () => {
    const before = ['settings-world']
    toggleSection(before, 'settings-theme')
    expect(before).toEqual(['settings-world'])
  })
})

/**
 * Identity, not contents — which is the whole reason this is a function.
 *
 * `filter` always allocates, so revealing an already-open section looked like a
 * state change: the settings screen re-rendered, the provider handed out a new
 * `reveal`, and any effect depending on it re-ran and revealed again. The jump
 * link added for the backup chip scrolled on a timer and never fired, because
 * each render cleared the timer the one before it had set.
 */
describe('revealSection', () => {
  it('hands back the same list when the section is already open', () => {
    const collapsed = ['settings-theme']
    // `toBe`, deliberately: an equal-but-new array is the bug.
    expect(revealSection(collapsed, 'settings-cloud-sync')).toBe(collapsed)
  })

  it('and a new one, without it, when the section is shut', () => {
    // The pair — a rule that returned the input unconditionally would satisfy
    // the half above and do nothing at all.
    const collapsed = ['settings-theme', 'settings-cloud-sync']
    const next = revealSection(collapsed, 'settings-cloud-sync')
    expect(next).not.toBe(collapsed)
    expect(next).toEqual(['settings-theme'])
  })
})
