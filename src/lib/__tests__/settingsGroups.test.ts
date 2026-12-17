import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  SECTION_GROUP, SETTINGS_GROUPS, settingsGroups, groupOfSection, groupNamed,
  settingsPath, sectionsOf, sectionFolds,
} from '@/lib/settingsGroups'

/*
  World settings as a page per group (docs/records/settings-plan.md, D-1). The
  table decides which page shows a section, so a section left out of it is on
  no page at all: these tests hold the table to the sections that exist.
*/

const WORLDS = join(__dirname, '../../features/worlds')

/** Every `<SettingsSection id="settings-…">` in the settings screen's files. */
function sectionIdsInSource(): string[] {
  const ids = new Set<string>()
  for (const file of readdirSync(WORLDS).filter((f) => f.endsWith('.tsx'))) {
    const text = readFileSync(join(WORLDS, file), 'utf8')
    for (const m of text.matchAll(/<SettingsSection\s+id="(settings-[a-z-]+)"/g)) ids.add(m[1])
  }
  return [...ids].sort()
}

describe('the section table', () => {
  it('puts every section the settings screen renders on a page, and names none it does not', () => {
    const inSource = sectionIdsInSource()
    // A scan that found nothing would pass the comparison below vacuously.
    expect(inSource.length).toBeGreaterThanOrEqual(15)
    expect(Object.keys(SECTION_GROUP).sort()).toEqual(inSource)
  })

  it('puts each section on a group that exists', () => {
    const groups = new Set(SETTINGS_GROUPS.map((g) => g.id))
    for (const group of Object.values(SECTION_GROUP)) expect(groups.has(group)).toBe(true)
  })

  it('shows a page its sections in the order the plan gives', () => {
    expect(sectionsOf('book')).toEqual(['settings-world', 'settings-manuscript', 'settings-timelines', 'settings-calendar', 'settings-reading-mode'])
    expect(sectionsOf('story')).toEqual(['settings-custom-fields', 'settings-travel-modes', 'settings-continuity', 'settings-prose-checks'])
    // Backup first where the backup chip lands.
    expect(sectionsOf('backup')[0]).toBe('settings-cloud-sync')
  })
})

describe('the groups offered', () => {
  it('offers a writer all five, and a reader This book, Backup & sharing and Look', () => {
    expect(settingsGroups(false).map((g) => g.id)).toEqual(['book', 'story', 'backup', 'look', 'repair'])
    // Measured in Part 1: Pictures is a reader's too, so Backup & sharing stays in reading mode.
    expect(settingsGroups(true).map((g) => g.id)).toEqual(['book', 'backup', 'look'])
  })
})

describe('finding a section', () => {
  it('goes to the group a section is on, and to This book for one it does not know', () => {
    expect(groupOfSection('settings-cloud-sync')).toBe('backup')
    expect(groupOfSection('settings-prose-checks')).toBe('story')
    expect(groupOfSection('settings-nowhere')).toBe('book')
    expect(groupOfSection(undefined)).toBe('book')
    expect(settingsPath('w1', 'settings-cloud-sync')).toBe('/worlds/w1/settings/backup')
    expect(settingsPath('w1')).toBe('/worlds/w1/settings/book')
  })

  it('reads a group only from its own name', () => {
    expect(groupNamed('story')?.label).toBe('Story tools')
    expect(groupNamed('settings')).toBeUndefined()
    expect(groupNamed(undefined)).toBeUndefined()
  })
})

describe('folding', () => {
  it('folds the sections of This book and Story tools, which pass two screens on a phone, and no others', () => {
    expect(sectionFolds('settings-calendar')).toBe(true)
    expect(sectionFolds('settings-prose-checks')).toBe(true)
    expect(sectionFolds('settings-cloud-sync')).toBe(false)
    expect(sectionFolds('settings-theme')).toBe(false)
    expect(sectionFolds('settings-nowhere')).toBe(false)
  })
})
