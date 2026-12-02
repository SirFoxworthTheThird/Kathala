import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/*
  UX-5-17: a delete Undo can reverse said "This cannot be undone." — routes and
  regions, from their panels and their rows, and a timeline relationship. Each
  goes through `journalDelete`, so the top bar's Undo brought it back, and the
  confirm frightened the writer for nothing. These confirms say *Undo brings it
  back*, as every other undoable delete does. The browser half, for the map, is
  `e2e/mapBehaviours.spec.ts`.
*/

const ROOT = path.resolve(__dirname, '../../..')
const read = (f: string) => readFileSync(path.join(ROOT, f), 'utf8')

/** Each file, the undoable deletes its confirms are for, and how many confirms in it are for a delete that is not: MapSidebar's map. */
const UNDOABLE: Array<{ file: string; deletes: string[]; notUndoable: number }> = [
  { file: 'src/features/maps/RouteRegionDetailPanel.tsx', deletes: ['deleteMapRoute', 'deleteMapRegion'], notUndoable: 0 },
  { file: 'src/features/maps/MapSidebar.tsx', deletes: ['deleteMapRoute', 'deleteMapRegion'], notUndoable: 1 },
  { file: 'src/features/timeline/TimelineRelationshipPanel.tsx', deletes: ['deleteTimelineRelationship'], notUndoable: 0 },
]

const STORES: Record<string, string> = {
  deleteMapRoute: 'src/db/hooks/useMapRoutes.ts',
  deleteMapRegion: 'src/db/hooks/useMapRegions.ts',
  deleteTimelineRelationship: 'src/db/hooks/useTimelineRelationships.ts',
}

describe('an undoable delete says Undo brings it back (UX-5-17)', () => {
  it('each of these deletes is journalled, so Undo does bring it back', () => {
    for (const fn of Object.keys(STORES)) {
      const src = read(STORES[fn])
      const body = src.slice(src.indexOf(`export async function ${fn}(`))
      expect(body.slice(0, body.indexOf('\n}')), fn).toMatch(/journalDelete\(/)
    }
  })

  it('and its confirm says so, never that it cannot be undone', () => {
    for (const { file, deletes, notUndoable } of UNDOABLE) {
      const src = read(file)
      for (const fn of deletes) expect(src, `${file} calls ${fn}`).toContain(fn)
      expect(src.match(/cannot be undone/gi)?.length ?? 0, file).toBe(notUndoable)
      expect(src.match(/Undo brings it back\./g)?.length ?? 0, file).toBe(deletes.length)
    }
  })

  /*
    The pair: a delete that is not journalled — a map, with its sub-maps and
    every pin on them — still says it cannot be undone, and should, until it is.
  */
  it('a delete that is not journalled still says it cannot be undone', () => {
    const src = read('src/db/hooks/useMapLayers.ts')
    const body = src.slice(src.indexOf('export async function deleteMapLayer('))
    expect(body.slice(0, body.indexOf('\n}'))).not.toMatch(/journalDelete\(/)
    expect(read('src/features/maps/MapTreeNav.tsx')).toMatch(/cannot be undone/)
  })
})
