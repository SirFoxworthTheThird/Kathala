import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useStagedEdits } from '../useStagedEdits'

/*
  UX-5-5: the route panel kept what was typed in local state and wrote it only
  on Save, so its ✕, its sidebar row and Escape each lost it. The hook holds
  an edit, writes it on blur or a choice, and writes what it still holds when
  the panel closes or turns to another record.
*/

type Patch = { name?: string; notes?: string }
const writes: Array<[string, Patch]> = []
function write(id: string, patch: Patch) { writes.push([id, patch]) }

// The hook's handle, kept where the test can reach it: in an object, which a component may write to.
const held: { edits?: ReturnType<typeof useStagedEdits<Patch>> } = {}
function Panel({ id }: { id: string }) {
  const edits = useStagedEdits<Patch>(id, write)
  useEffect(() => { held.edits = edits })
  return null
}

describe('useStagedEdits', () => {
  // React's act() wants this flag in a test environment it does not recognise.
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    writes.length = 0
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root.render(<Panel id="salt-road" />))
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('holds what is typed, and writes it all at once on flush', () => {
    act(() => { held.edits!.stage({ notes: 'Fog' }); held.edits!.stage({ notes: 'Fog on the pass' }); held.edits!.stage({ name: 'The Salt Road' }) })
    expect(writes).toEqual([])
    act(() => held.edits!.flush())
    expect(writes).toEqual([['salt-road', { notes: 'Fog on the pass', name: 'The Salt Road' }]])
    // Nothing held, nothing written.
    act(() => held.edits!.flush())
    expect(writes).toHaveLength(1)
  })

  it('writes a choice at once', () => {
    act(() => held.edits!.save({ name: 'River' }))
    expect(writes).toEqual([['salt-road', { name: 'River' }]])
  })

  it('writes what is still held when the panel closes', () => {
    act(() => held.edits!.stage({ notes: 'Wolves' }))
    act(() => root.render(<></>))
    expect(writes).toEqual([['salt-road', { notes: 'Wolves' }]])
  })

  it('writes what was typed for one record to that record, when the panel turns to another', () => {
    act(() => held.edits!.stage({ notes: 'Wolves' }))
    act(() => root.render(<Panel id="borgo-pass" />))
    expect(writes).toEqual([['salt-road', { notes: 'Wolves' }]])
    act(() => held.edits!.stage({ notes: 'Snow' }))
    act(() => held.edits!.flush())
    expect(writes).toEqual([['salt-road', { notes: 'Wolves' }], ['borgo-pass', { notes: 'Snow' }]])
  })

  it('writes nothing on close when nothing is held', () => {
    act(() => held.edits!.save({ notes: 'Fog' }))
    act(() => root.render(<></>))
    expect(writes).toEqual([['salt-road', { notes: 'Fog' }]])
  })
})
