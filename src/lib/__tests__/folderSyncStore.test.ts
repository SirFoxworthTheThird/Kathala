import 'fake-indexeddb/auto'
import { describe, it, expect } from 'vitest'
import { loadAncestor, loadFolderBinding, saveAncestor, clearFolderBinding } from '@/lib/folderSync'

/**
 * The folder-sync store went to version 2 to keep each world's ancestor (#808).
 * A browser that synced before it has a version 1 database holding bindings,
 * and must keep them.
 */

function openV1WithBinding(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('pw-folder-sync', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('bindings', { keyPath: 'worldId' })
    req.onsuccess = () => {
      const tx = req.result.transaction('bindings', 'readwrite')
      tx.objectStore('bindings').put({ worldId: 'w-old', fileName: 'Old.pwk', lastSyncedAt: 5 })
      tx.oncomplete = () => { req.result.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
    req.onerror = () => reject(req.error)
  })
}

describe('the folder-sync store', () => {
  it('keeps a version 1 database’s bindings when it adds the ancestors', async () => {
    await openV1WithBinding()
    expect(await loadFolderBinding('w-old')).toMatchObject({ worldId: 'w-old', fileName: 'Old.pwk' })
    expect(await loadAncestor('w-old')).toBeNull()
  })

  it('keeps an ancestor without its pictures, and forgets it with the binding', async () => {
    await saveAncestor('w', JSON.stringify({ world: { id: 'w' }, blobs: [{ id: 'p', dataBase64: 'AAAA' }] }))
    expect(JSON.parse((await loadAncestor('w'))!)).toEqual({ world: { id: 'w' }, blobs: [] })
    await clearFolderBinding('w')
    expect(await loadAncestor('w')).toBeNull()
  })

  it('forgets an ancestor given null, and keeps none for text that is not a file', async () => {
    await saveAncestor('w', JSON.stringify({ world: { id: 'w' } }))
    await saveAncestor('w', null)
    expect(await loadAncestor('w')).toBeNull()
    await saveAncestor('w', 'not json')
    expect(await loadAncestor('w')).toBeNull()
  })
})
