import { describe, it, expect } from 'vitest'
import { resolveLibraryRailOpen } from '../libraryRail'

describe('resolveLibraryRailOpen', () => {
  it('opens automatically on desktop when the page has no worlds and the user has not chosen yet', () => {
    expect(resolveLibraryRailOpen({
      wide: true,
      worldsLoaded: true,
      worldCount: 0,
      preference: null,
    })).toBe(true)
  })

  it('stays closed by default on desktop when worlds already exist and the user has not chosen yet', () => {
    expect(resolveLibraryRailOpen({
      wide: true,
      worldsLoaded: true,
      worldCount: 2,
      preference: null,
    })).toBe(false)
  })

  it('remembers the user choice once set, whether worlds exist or not', () => {
    expect(resolveLibraryRailOpen({
      wide: true,
      worldsLoaded: true,
      worldCount: 0,
      preference: false,
    })).toBe(false)

    expect(resolveLibraryRailOpen({
      wide: true,
      worldsLoaded: true,
      worldCount: 3,
      preference: true,
    })).toBe(true)

    expect(resolveLibraryRailOpen({
      wide: true,
      worldsLoaded: true,
      worldCount: 3,
      preference: false,
    })).toBe(false)
  })

  it('never opens below desktop width, leaving narrow viewports to the modal dialog', () => {
    expect(resolveLibraryRailOpen({
      wide: false,
      worldsLoaded: true,
      worldCount: 0,
      preference: null,
    })).toBe(false)

    expect(resolveLibraryRailOpen({
      wide: false,
      worldsLoaded: true,
      worldCount: 1,
      preference: true,
    })).toBe(false)
  })

  it('waits until IndexedDB worlds have loaded before opening to prevent a startup flash', () => {
    expect(resolveLibraryRailOpen({
      wide: true,
      worldsLoaded: false,
      worldCount: 0,
      preference: null,
    })).toBe(false)

    expect(resolveLibraryRailOpen({
      wide: true,
      worldsLoaded: false,
      worldCount: 0,
      preference: true,
    })).toBe(false)
  })
})
