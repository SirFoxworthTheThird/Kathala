import { describe, it, expect } from 'vitest'
import { booksKeptIn, booksLine, type WorldKind } from '@/lib/accountBooks'
import type { FolderBinding } from '@/lib/folderSync'

const bind = (worldId: string, place: FolderBinding['place']) => ({ worldId, place, fileName: `${worldId}.pwk` }) as FolderBinding
const inDropbox = (b: FolderBinding) => b.place === 'dropbox'

describe('the books an account keeps', () => {
  const worlds: WorldKind[] = [
    { id: 'thaw' },
    { id: 'road' },
    { id: 'salt', kind: 'series' },
    { id: 'salt-1', seriesId: 'salt' },
    { id: 'salt-2', seriesId: 'salt' },
    { id: 'salt-3', seriesId: 'salt' },
  ]

  it('counts a book kept there once, and none kept elsewhere', () => {
    expect(booksKeptIn([bind('thaw', 'dropbox'), bind('road', 'onedrive')], worlds, inDropbox)).toBe(1)
  })

  it('counts every book of a series kept there, since its one file is all of them', () => {
    expect(booksKeptIn([bind('salt', 'dropbox'), bind('thaw', 'dropbox')], worlds, inDropbox)).toBe(4)
  })

  it('counts nothing for a binding whose world is no longer on this device', () => {
    expect(booksKeptIn([bind('gone', 'dropbox')], worlds, inDropbox)).toBe(0)
    expect(booksKeptIn([], worlds, inDropbox)).toBe(0)
  })

  it('says one book, and several books', () => {
    expect(booksLine(1)).toBe('1 book')
    expect(booksLine(0)).toBe('0 books')
    expect(booksLine(4)).toBe('4 books')
  })
})
