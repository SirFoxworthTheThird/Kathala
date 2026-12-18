/**
 * World settings, in groups (docs/records/settings-plan.md, D-1).
 *
 * Settings was one page of up to fifteen sections, 4,400px tall on a laptop
 * and 6,600px on a phone, measured in Part 1. Each group is now its own page,
 * at `/worlds/:id/settings/:group`, and this table is the one place that says
 * which group a section is in: the pages read it to show their sections, and
 * a link that names a section (`state.section`) reads it to find its page.
 *
 * **App settings** (Part 3, D-2) holds what is every book's on this device:
 * the cloud accounts (Part 4, D-7), the app theme and the desktop app's
 * spelling languages. It is listed last in
 * a book's settings, set apart, and is reached from the world list too.
 */

export type SettingsGroupId = 'book' | 'story' | 'backup' | 'look' | 'repair' | 'app'

export interface SettingsGroup {
  id: SettingsGroupId
  label: string
  /** What the group holds, said under its name in the list on a phone. */
  holds: string
  /** What it holds for a reader, where that is less. */
  readerHolds?: string
  /**
   * Whether its sections fold. Measured in Part 1: on a phone, This book runs
   * to 2.4–2.8 screens on a real book and Story tools to 2.1–2.2; no other
   * group passes 1.7. The owner chose folding for those two over splitting
   * off a sixth group.
   */
  folds: boolean
  /** Shown in reading mode, where only a reader's own decisions are offered. */
  reader: boolean
  /** Every book's on this device rather than this book's: listed apart (D-2). */
  device?: boolean
}

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  { id: 'book', label: 'This book', holds: 'Name, word target, when the story begins, calendar, reading mode', readerHolds: 'Reading mode', folds: true, reader: true },
  { id: 'story', label: 'Story tools', holds: 'Custom fields, travel modes, continuity, prose checks', folds: true, reader: false },
  { id: 'backup', label: 'Backup & sharing', holds: 'Cloud Sync, exports, pictures', readerHolds: 'Pictures', folds: false, reader: true },
  { id: 'look', label: 'Look', holds: 'This book’s theme', folds: false, reader: true },
  { id: 'repair', label: 'Repair', holds: 'Records left behind by a deletion', folds: false, reader: false },
  { id: 'app', label: 'App settings', holds: 'For every book on this device', folds: false, reader: true, device: true },
]

/** The group each section is on, in the order its page shows them. */
export const SECTION_GROUP: Readonly<Record<string, SettingsGroupId>> = {
  'settings-world': 'book',
  'settings-manuscript': 'book',
  'settings-timelines': 'book',
  'settings-calendar': 'book',
  'settings-reading-mode': 'book',
  'settings-custom-fields': 'story',
  'settings-travel-modes': 'story',
  'settings-continuity': 'story',
  'settings-prose-checks': 'story',
  'settings-cloud-sync': 'backup',
  'settings-share': 'backup',
  'settings-pictures': 'backup',
  'settings-theme': 'look',
  'settings-db-health': 'repair',
  'settings-accounts': 'app',
  'settings-app-theme': 'app',
  'settings-spelling': 'app',
}

/** A group's sections, in the order its page shows them. */
export function sectionsOf(group: SettingsGroupId): string[] {
  return Object.keys(SECTION_GROUP).filter((id) => SECTION_GROUP[id] === group)
}

/** The groups a person may open: in reading mode, a reader's. */
export function settingsGroups(readingMode: boolean): readonly SettingsGroup[] {
  return readingMode ? SETTINGS_GROUPS.filter((g) => g.reader) : SETTINGS_GROUPS
}

/** A group named in an address, or none where the name is not one. */
export function groupNamed(name: string | undefined): SettingsGroup | undefined {
  return SETTINGS_GROUPS.find((g) => g.id === name)
}

/** The group a section is on; This book for a section not in the table. */
export function groupOfSection(sectionId: string | undefined): SettingsGroupId {
  return (sectionId && SECTION_GROUP[sectionId]) || 'book'
}

/** The address of a section's page. Pass the section id as `state.section` too, to land on it. */
export function settingsPath(worldId: string, sectionId?: string): string {
  return `/worlds/${worldId}/settings/${groupOfSection(sectionId)}`
}

/**
 * What a page's settings apply to, said once under its title (D-3), so a
 * setting's reach is never a surprise and no section has to say it again.
 * In a series, custom fields are the series' and Cloud Sync keeps the series
 * whole, so those two pages say so.
 */
export function scopeOf(group: SettingsGroupId, inSeries: boolean): string {
  if (group === 'app') return 'Applies to every book on this device.'
  if (inSeries && group === 'story') return 'Applies to this book. Custom fields are its series’, shared by every book in it.'
  if (inSeries && group === 'backup') return 'Applies to this book. Cloud Sync keeps its whole series, as one file.'
  return 'Applies to this book only.'
}

/** Whether a section's heading folds it: only in the groups that run past two screens. */
export function sectionFolds(sectionId: string): boolean {
  const group = groupNamed(SECTION_GROUP[sectionId])
  return !!group?.folds
}
