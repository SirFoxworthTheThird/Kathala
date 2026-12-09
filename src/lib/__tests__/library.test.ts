import { describe, it, expect, vi } from 'vitest'
import {
  downloadBytes, formatBytes, libraryBaseUrl, parseLibraryIndex, fetchLibraryIndex, NOT_THE_LIBRARY, LIBRARY_UNREACHABLE,
  type LibraryEntry,
} from '@/lib/library'

function entry(over: Partial<LibraryEntry> = {}): Record<string, unknown> {
  return {
    id: 'the-name-of-the-wind',
    worldId: 'world-1',
    title: 'The Name of the Wind',
    author: 'Patrick Rothfuss',
    blurb: 'A telling.',
    data: 'the-name-of-the-wind.pwk',
    dataBytes: 1234,
    notice: 'Unofficial, fan-made reference.',
    ...over,
  }
}

function res(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as unknown as Response
}

describe('libraryBaseUrl', () => {
  it('sits under the app base, so it works on a project Pages path', () => {
    expect(libraryBaseUrl('/Kathala/')).toBe('/Kathala/library/')
  })

  it('copes with a base that has no trailing slash', () => {
    expect(libraryBaseUrl('/Kathala')).toBe('/Kathala/library/')
  })

  it('handles the root base used in development', () => {
    expect(libraryBaseUrl('/')).toBe('/library/')
  })
})

describe('a catalogue cover', () => {
  const parseOne = (over: Record<string, unknown>) =>
    parseLibraryIndex({ version: 1, entries: [entry() as never] as never[] }) && parseLibraryIndex({
      version: 1, entries: [{ ...entry(), ...over }],
    }).entries[0]

  it('is kept when it is an absolute http(s) URL', () => {
    expect(parseOne({ cover: 'https://example.com/a.jpg' }).cover).toBe('https://example.com/a.jpg')
    expect(parseOne({ cover: 'http://example.com/a.jpg' }).cover).toBe('http://example.com/a.jpg')
  })

  it('is dropped rather than handed to an <img> when it is not one', () => {
    // The catalogue is a file on disk, but it still ends up as a src
    // attribute, and "the manifest said so" is not a reason to load it.
    for (const bad of [
      'javascript:alert(1)',
      'data:image/svg+xml,<svg onload=alert(1)>',
      '/library/local.png',
      '//example.com/protocol-relative.jpg',
      '',
      42,
      null,
    ]) {
      expect(parseOne({ cover: bad }).cover, String(bad)).toBeUndefined()
    }
  })

  it('is optional — an entry without one still parses', () => {
    expect(parseOne({}).cover).toBeUndefined()
  })
})

describe('parseLibraryIndex', () => {
  it('accepts a well-formed catalogue', () => {
    const index = parseLibraryIndex({ version: 1, entries: [entry()] })
    expect(index.entries).toHaveLength(1)
    expect(index.entries[0].title).toBe('The Name of the Wind')
  })

  it('keeps the optional image bundle when present', () => {
    const index = parseLibraryIndex({
      version: 1,
      entries: [entry({ images: 'x.pwb', imagesBytes: 999 })],
    })
    expect(index.entries[0].images).toBe('x.pwb')
    expect(index.entries[0].imagesBytes).toBe(999)
  })

  it.each(['id', 'worldId', 'title', 'author', 'blurb', 'data', 'notice'])(
    'refuses an entry missing %s rather than half-rendering it',
    (field) => {
      const broken = entry()
      delete broken[field]
      expect(() => parseLibraryIndex({ version: 1, entries: [broken] })).toThrow(field)
    },
  )

  it('requires the attribution notice to be non-empty', () => {
    // Every entry describes someone else's work, so the card must be able to
    // say so — an empty string would render a blank line instead.
    expect(() => parseLibraryIndex({ version: 1, entries: [entry({ notice: '' })] }))
      .toThrow('notice')
  })

  it('refuses a catalogue with no version or no entries', () => {
    expect(() => parseLibraryIndex({ entries: [] })).toThrow('version')
    expect(() => parseLibraryIndex({ version: 1 })).toThrow('entries')
    expect(() => parseLibraryIndex(null)).toThrow()
  })
})

describe('fetchLibraryIndex', () => {
  it('reads index.json from the library folder', async () => {
    const fetcher = vi.fn(async () => res({ version: 1, entries: [entry()] }))
    const index = await fetchLibraryIndex('/Kathala/library/', fetcher)
    expect(fetcher).toHaveBeenCalledWith('/Kathala/library/index.json')
    expect(index.entries).toHaveLength(1)
  })

  it('reports the status when the catalogue is missing', async () => {
    const fetcher = vi.fn(async () => res(null, false, 404))
    await expect(fetchLibraryIndex('/library/', fetcher)).rejects.toThrow('404')
  })

  it('says the library cannot be reached, not what the browser said', async () => {
    const fetcher = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    const failed = await fetchLibraryIndex('/library/', fetcher).catch((e: Error) => e.message)
    expect(failed).toBe(LIBRARY_UNREACHABLE)
    expect(failed).not.toMatch(/Failed to fetch/)
  })

  it('says what an HTML page in its place means, not what the parser said (S-2)', async () => {
    const page = new Response('<!doctype html><title>Sign in to the wifi</title>', { status: 200, headers: { 'Content-Type': 'text/html' } })
    const fetcher = vi.fn(async () => page)
    const failed = await fetchLibraryIndex('/library/', fetcher).catch((e: Error) => e.message)
    expect(failed).toBe(NOT_THE_LIBRARY)
    expect(failed).not.toMatch(/Unexpected token/)
  })
})

describe('formatBytes', () => {
  it('reads sensibly across the range a download spans', () => {
    // The point is that nobody starts a 15 MB fetch on cellular unaware.
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2 KB')
    expect(formatBytes(540_611)).toBe('528 KB')
    expect(formatBytes(15_352_825)).toBe('14.6 MB')
  })
})

describe('downloadBytes', () => {
  const of = (over: Partial<LibraryEntry>) =>
    parseLibraryIndex({ version: 1, entries: [entry(over)] }).entries[0]

  /*
    The Library used to offer the image bundle as a second button and quote
    only the `.pwk` on the first. The bundle now comes with the book, so the one
    number on the one button has to be the whole download — the Fellowship is
    587 KB of story against 15 MB of pictures, and a card still saying 587 KB
    would be the old promise with the old button taken away.
  */
  it('counts the image bundle when a world ships one', () => {
    expect(downloadBytes(of({ dataBytes: 587_307, images: 'f.pwb', imagesBytes: 15_352_825 })))
      .toBe(587_307 + 15_352_825)
  })

  // The pair: 26 of the 30 ship no bundle, and must not be inflated by one.
  it('is just the data where there is no bundle', () => {
    expect(downloadBytes(of({ dataBytes: 331_203 }))).toBe(331_203)
  })

  it('does not turn a label into NaN when the size was never recorded', () => {
    // `imagesBytes` is optional in the index; `images` is the field that says
    // whether there is a bundle at all.
    expect(downloadBytes(of({ dataBytes: 1000, images: 'f.pwb' }))).toBe(1000)
  })
})

describe('series entries in parseLibraryIndex', () => {
  const seriesEntry = (over: Record<string, unknown> = {}) =>
    entry({
      id: 'salt-chronicles',
      worldId: 'series-1',
      title: 'The Salt Chronicles',
      kind: 'series',
      books: [
        { worldId: 'book-1', title: 'The Salt Road', cover: 'library/salt/book1.webp', counts: { chapters: 5 } },
        { worldId: 'book-2', title: 'The Second Road', cover: 'javascript:alert(1)' },
      ],
      ...over,
    })

  it('parses valid series entries and sanitizes per-book covers', () => {
    const parsed = parseLibraryIndex({ version: 1, entries: [seriesEntry()] })
    const item = parsed.entries[0]
    expect(item.kind).toBe('series')
    expect(item.books).toHaveLength(2)
    expect(item.books?.[0].cover).toBe('library/salt/book1.webp')
    expect(item.books?.[1].cover).toBeUndefined()
  })

  it('rejects a series entry with missing/empty books or invalid book fields', () => {
    expect(() => parseLibraryIndex({ version: 1, entries: [seriesEntry({ books: [] })] })).toThrow('books')
    expect(() => parseLibraryIndex({ version: 1, entries: [seriesEntry({ books: undefined })] })).toThrow('books')
    expect(() =>
      parseLibraryIndex({ version: 1, entries: [seriesEntry({ books: [{ worldId: '', title: 'Book 1' }] })] }),
    ).toThrow('worldId')
    expect(() =>
      parseLibraryIndex({ version: 1, entries: [seriesEntry({ books: [{ worldId: 'b1', title: '' }] })] }),
    ).toThrow('title')
  })
})
