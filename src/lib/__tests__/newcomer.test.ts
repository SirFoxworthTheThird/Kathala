import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { DEMO_CHARACTER, DEMO_STOPS, FIRST_BOOK, bookCountsLine, orList, stopPlace, syncLine } from '../newcomer'

describe('syncLine', () => {
  const none = { folder: false, dropbox: false, onedrive: false, webdav: false }

  it('names only the places this copy offers', () => {
    expect(syncLine({ ...none, dropbox: true, onedrive: true, webdav: true }))
      .toBe('Keep a book in Dropbox, OneDrive or a server of your own, and open it on another device.')
    expect(syncLine({ ...none, folder: true }))
      .toBe('Keep a book in a folder you choose, and open it on another device.')
  })

  it('promises nothing where nothing is offered', () => {
    expect(syncLine(none)).toBeNull()
  })
})

describe('bookCountsLine', () => {
  it('says the counts the Library gives, and only those', () => {
    expect(bookCountsLine({ chapters: 27, characters: 25, events: 84, locations: 60 } as never))
      .toBe('27 chapters, 25 characters, 60 places')
    expect(bookCountsLine({ chapters: 1, characters: 1 })).toBe('1 chapter, 1 character')
    expect(bookCountsLine({})).toBeNull()
    expect(bookCountsLine(undefined)).toBeNull()
  })
})

describe('orList', () => {
  it('joins with commas and a last "or"', () => {
    expect(orList([])).toBe('')
    expect(orList(['a'])).toBe('a')
    expect(orList(['a', 'b'])).toBe('a or b')
    expect(orList(['a', 'b', 'c'])).toBe('a, b or c')
  })
})

describe('stopPlace', () => {
  it('adds where a place is only when its name does not say', () => {
    expect(DEMO_STOPS.map(stopPlace)).toEqual([
      'Bistritz', 'Jonathan’s Locked Room, Castle Dracula', 'Battlements, Castle Dracula', 'Budapest',
    ])
  })
})

/*
  The demonstration shows a newcomer what the book they are offered says, so
  each line is held to the book. Only where the Library is to hand
  (KATHALA_LIBRARY), since it is not part of this repository.
*/
const LIBRARY = process.env.KATHALA_LIBRARY ? path.join(process.env.KATHALA_LIBRARY, 'library') : ''
describe.skipIf(!LIBRARY || !existsSync(LIBRARY))('the demonstration, against the Library', () => {
  it('offers a book the Library has', () => {
    const index = JSON.parse(readFileSync(path.join(LIBRARY, 'index.json'), 'utf8')) as { entries: { id: string; title: string }[] }
    expect(index.entries.find((e) => e.id === FIRST_BOOK.id)?.title).toBe(FIRST_BOOK.title)
  })

  it('says, at each chapter, what the book says', () => {
    type Named = { id: string; name: string }
    const data = JSON.parse(readFileSync(path.join(LIBRARY, `${FIRST_BOOK.id}.pwk`), 'utf8')) as {
      characters: Named[]
      chapters: { id: string; number: number }[]
      events: { id: string; chapterId: string; title: string }[]
      locationMarkers: Named[]
      characterSnapshots: { characterId: string; eventId: string; currentLocationMarkerId?: string | null; statusNotes?: string }[]
    }
    const who = data.characters.find((c) => c.name === DEMO_CHARACTER)
    expect(who).toBeDefined()
    for (const stop of DEMO_STOPS) {
      const chapter = data.chapters.find((c) => c.number === stop.chapter)
      const scene = data.events.find((e) => e.chapterId === chapter?.id && e.title === stop.scene)
      expect(scene, `chapter ${stop.chapter} has “${stop.scene}”`).toBeDefined()
      const record = data.characterSnapshots.find((s) => s.characterId === who!.id && s.eventId === scene!.id)
      expect(record, `${DEMO_CHARACTER} is said at “${stop.scene}”`).toBeDefined()
      expect(data.locationMarkers.find((m) => m.id === record!.currentLocationMarkerId)?.name).toBe(stop.place)
      expect(record!.statusNotes).toBe(stop.state)
    }
  })
})
