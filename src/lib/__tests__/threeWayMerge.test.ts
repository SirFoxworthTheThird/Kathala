import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { db } from '@/db/database'
import { applyWorldImport, previewWorldMerge, readAncestor, serializeWorldForSync } from '@/lib/exportImport'
import { mergeAgainst } from '@/lib/mergeFields'
import { updateCharacter } from '@/db/hooks/useCharacters'

/**
 * A merge against the last copy both held (#808), rather than against a time.
 *
 * Measured before: with device B's clock 60 s slow, B's change to a character
 * was dropped without a word when A, which had changed the same character's
 * name, loaded B's copy — the preview said nothing changed. And with clocks in
 * step, the same two edits were offered as *both* fields changed on both. Each
 * field is now compared with the ancestor, so neither clock nor record decides.
 */

const W = 'w-3way'
let now = 1_000_000

beforeEach(async () => {
  now = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  await Promise.all(db.tables.map((t) => t.clear()))
  await db.worlds.put({ id: W, name: 'Thaw', description: '', coverImageId: null, theme: null, continuityStaleThreshold: 5, createdAt: 1, updatedAt: 1 } as never)
  await db.characters.put({ id: 'c', worldId: W, name: 'Ana', description: 'a ferrywoman', aliases: [], tags: ['river'], color: null, portraitImageId: null, isAlive: true, birthDate: null, createdAt: 1, updatedAt: 1 } as never)
  await db.events.put({ id: 'e', worldId: W, chapterId: 'ch', title: 'The ferry', description: '', sortOrder: 1, involvedCharacterIds: ['c'], mentionedCharacterIds: [], involvedItemIds: [], tags: [], threadIds: [], povCharacterId: null, locationMarkerId: null, status: 'draft', createdAt: 1, updatedAt: 1 } as never)
})

afterEach(() => { vi.restoreAllMocks() })

/** The world as both copies last held it, and a copy of it for the other device to change. */
async function agreed() {
  const text = await serializeWorldForSync(W)
  return { ancestor: readAncestor(text)!, theirs: JSON.parse(text) }
}

const character = async () => (await db.characters.get('c'))!

describe('a merge against the last copy both held', () => {
  it('keeps the other device’s change though its clock runs a minute slow', async () => {
    const base = now
    const { ancestor, theirs } = await agreed()
    // B changes the description 10 s later, stamped by a clock 60 s slow.
    Object.assign(theirs.characters[0], { description: 'B: a smuggler', updatedAt: base + 10_000 - 60_000 })
    now = base + 20_000
    await updateCharacter('c', { name: 'Ana Ferreira' })

    // The time alone, as before: B's change is lost, and nothing says so.
    const byTime = await previewWorldMerge(JSON.stringify(theirs), base)
    expect(byTime.preview.conflicts).toEqual([])
    expect(byTime.preview.characters.updated).toBe(0)

    // Against the ancestor: both changes kept, and nothing to choose.
    const { preview, parsed } = await previewWorldMerge(JSON.stringify(theirs), { at: base, ancestor })
    expect(preview.conflicts).toEqual([])
    expect(preview.characters.updated).toBe(1)
    await applyWorldImport(parsed, 'merge', 'newer', false, { at: base, ancestor })
    expect(await character()).toMatchObject({ name: 'Ana Ferreira', description: 'B: a smuggler' })
  })

  it('offers only a field both changed, with each side’s value', async () => {
    const { ancestor, theirs } = await agreed()
    Object.assign(theirs.characters[0], { name: 'Ana of the River', description: 'B: a smuggler', updatedAt: now + 5_000 })
    now += 10_000
    await updateCharacter('c', { name: 'Ana Ferreira' })
    const { preview } = await previewWorldMerge(JSON.stringify(theirs), { ancestor })
    expect(preview.conflicts.map((c) => c.fields.map((f) => [f.field, f.local, f.incoming]))).toEqual([
      [['name', 'Ana Ferreira', 'Ana of the River']],
    ])
  })

  it('takes a change only the other copy made, even with “keep mine”, and keeps one only this copy made, even with “use theirs”', async () => {
    const { ancestor, theirs } = await agreed()
    theirs.events[0].title = 'The ferry, at dusk'
    now += 10_000
    await updateCharacter('c', { description: 'here: a ferrywoman, still' })
    const { parsed } = await previewWorldMerge(JSON.stringify(theirs), { ancestor })
    await applyWorldImport(parsed, 'merge', 'local', false, { ancestor })
    expect((await db.events.get('e'))!.title).toBe('The ferry, at dusk')
    await applyWorldImport(parsed, 'merge', 'incoming', false, { ancestor })
    expect((await character()).description).toBe('here: a ferrywoman, still')
  })

  it('merges a set as a set: what either side added is in, what either took out is out', async () => {
    const { ancestor, theirs } = await agreed()
    theirs.characters[0].tags = ['river', 'smuggler']
    theirs.events[0].involvedCharacterIds = []
    now += 10_000
    await updateCharacter('c', { tags: ['ferry'] })
    const { parsed } = await previewWorldMerge(JSON.stringify(theirs), { ancestor })
    await applyWorldImport(parsed, 'merge', 'newer', false, { ancestor })
    // Here took "river" off and put "ferry" on; there put "smuggler" on.
    expect((await character()).tags).toEqual(['ferry', 'smuggler'])
    // There took Ana out of the scene's cast; nothing here put her back.
    expect((await db.events.get('e'))!.involvedCharacterIds).toEqual([])
  })

  it('falls back to the time for a record the ancestor does not hold', async () => {
    const { ancestor, theirs } = await agreed()
    await db.events.put({ id: 'e2', worldId: W, chapterId: 'ch', title: 'Mine', description: '', sortOrder: 2, involvedCharacterIds: [], mentionedCharacterIds: [], involvedItemIds: [], tags: [], threadIds: [], povCharacterId: null, locationMarkerId: null, status: 'draft', createdAt: 5, updatedAt: 5 } as never)
    theirs.events.push({ ...theirs.events[0], id: 'e2', title: 'Theirs', sortOrder: 2, updatedAt: 6 })
    const { preview } = await previewWorldMerge(JSON.stringify(theirs), { ancestor })
    // Made on both sides under one id, with no copy both held: a difference nobody can call one-sided.
    expect(preview.conflicts.map((c) => c.id)).toEqual(['e2'])
  })
})

describe('mergeAgainst on its own', () => {
  const anc = { id: 'r', name: 'A', note: 'n', wordTarget: null as number | null, updatedAt: 1, version: 2 }

  it('takes the field from the side that changed it, and the newer bookkeeping', () => {
    const { record, conflicts } = mergeAgainst({ ...anc, name: 'L', updatedAt: 5, version: 3 }, { ...anc, note: 'I', updatedAt: 4, version: 4 }, anc)
    expect(record).toEqual({ id: 'r', name: 'L', note: 'I', wordTarget: null, updatedAt: 5, version: 4 })
    expect(conflicts).toEqual([])
  })

  it('takes a field the other side removed, and keeps one this side removed', () => {
    const { record: theirsRemoved } = mergeAgainst({ ...anc }, { id: 'r', name: 'A', wordTarget: null, updatedAt: 2, version: 2 }, anc)
    expect(theirsRemoved).not.toHaveProperty('note')
  })

  it('takes a field neither this record nor the ancestor has had as the other side has it, as a default an import fills in', () => {
    const { wordTarget: _unused, ...before } = anc
    void _unused
    const local = { ...before } as typeof anc
    expect(mergeAgainst(local, { ...anc }, before).record.wordTarget).toBeNull()
  })

  describe('a field taken out (#808 review)', () => {
    // A sparse person record: a facet not said is absent, and saying it again changes the scene.
    const said = { id: 'p', isAlive: false, status: 'wounded', updatedAt: 1, version: 2 }
    const unsaid = { id: 'p', status: 'wounded', updatedAt: 3, version: 3 }

    it('here, with the other side changing something else: stays out', () => {
      const { record, conflicts } = mergeAgainst({ ...unsaid }, { ...said, status: 'recovering', updatedAt: 2 }, said)
      expect(record).not.toHaveProperty('isAlive')
      expect(record.status).toBe('recovering')
      expect(conflicts).toEqual([])
    })

    it('there, with this side changing nothing of it: goes', () => {
      const { record, conflicts } = mergeAgainst({ ...said }, { ...unsaid }, said)
      expect(record).not.toHaveProperty('isAlive')
      expect(conflicts).toEqual([])
    })

    it('on one side and changed on the other: a conflict, either way round', () => {
      const editedThere = mergeAgainst({ ...unsaid } as typeof said, { ...said, isAlive: true, updatedAt: 2 }, said)
      expect(editedThere.conflicts).toEqual([{ field: 'isAlive', local: undefined, incoming: true, kept: 'local' }])
      expect(editedThere.record).not.toHaveProperty('isAlive')
      const editedHere = mergeAgainst({ ...said, isAlive: true, updatedAt: 9 }, { ...unsaid } as typeof said, said)
      expect(editedHere.conflicts).toEqual([{ field: 'isAlive', local: true, incoming: undefined, kept: 'local' }])
      expect(editedHere.record.isAlive).toBe(true)
    })

    it('a field added here that neither the ancestor nor the other side has: kept', () => {
      const { record, conflicts } = mergeAgainst({ ...unsaid, travel: 'horse' } as unknown as typeof said, { ...unsaid } as typeof said, { ...unsaid })
      expect(record).toMatchObject({ travel: 'horse' })
      expect(conflicts).toEqual([])
    })
  })

  it('settles a field both changed by `prefer`, and reports it', () => {
    const l = { ...anc, name: 'L', updatedAt: 9 }, i = { ...anc, name: 'I', updatedAt: 3 }
    expect(mergeAgainst(l, i, anc).record.name).toBe('L')
    expect(mergeAgainst(l, i, anc, 'incoming').record.name).toBe('I')
    expect(mergeAgainst(l, i, anc).conflicts).toEqual([{ field: 'name', local: 'L', incoming: 'I', kept: 'local' }])
  })

  it('is no conflict where both made the same change', () => {
    expect(mergeAgainst({ ...anc, name: 'X' }, { ...anc, name: 'X' }, anc).conflicts).toEqual([])
  })
})
