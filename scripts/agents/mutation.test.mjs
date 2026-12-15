import { describe, it, expect } from 'vitest'
import { applyEdits, dirtyTargets, landed, readMutants, verdict } from './mutation.mjs'

/*
  The mutation runner's pure half (`mutation.mjs`). Each rule here is one that
  once let a mutation run report success without testing anything — see
  CLAUDE.md, "A mutation run that fails to build proves nothing".
*/

describe('applyEdits', () => {
  it('replaces a target that occurs once, and applies edits in order', () => {
    const r = applyEdits('a === b\nc', [{ old: 'a === b', new: 'a !== b' }, { old: 'a !== b\nc', new: 'x' }])
    expect(r).toEqual({ ok: true, out: 'x' })
  })

  it('refuses a target that has drifted, rather than changing nothing', () => {
    const r = applyEdits('const x = 1', [{ old: 'const y = 1', new: 'const y = 2' }])
    expect(r.ok).toBe(false)
  })

  it('refuses an ambiguous target unless every occurrence is meant', () => {
    expect(applyEdits('w-44 w-44', [{ old: 'w-44', new: 'w-36' }]).ok).toBe(false)
    expect(applyEdits('w-44 w-44', [{ old: 'w-44', new: 'w-36', all: true }])).toEqual({ ok: true, out: 'w-36 w-36' })
  })

  it('refuses edits that leave the text as it was', () => {
    expect(applyEdits('same', [{ old: 'same', new: 'same' }]).ok).toBe(false)
  })

  it('puts a replacement in literally, even one with $ patterns', () => {
    expect(applyEdits('a', [{ old: 'a', new: '`${x}` $& $1' }])).toEqual({ ok: true, out: '`${x}` $& $1' })
  })
})

describe('landed', () => {
  it('finds the first non-blank line of each replacement, and asks nothing of a deletion', () => {
    expect(landed('if (x && false) {', [{ old: 'if (x) {', new: '\n  if (x && false) {' }])).toBe(true)
    expect(landed('if (x) {', [{ old: 'if (x) {', new: 'if (x && false) {' }])).toBe(false)
    expect(landed('anything', [{ old: 'gone\n', new: '' }])).toBe(true)
  })
})

describe('verdict', () => {
  const base = { kind: 'e2e', applied: true, gateOk: true, landed: true, testExit: 1, testOutput: '' }
  it('reads failing tests as killed and passing ones as survived', () => {
    expect(verdict(base)).toBe('KILLED')
    expect(verdict({ ...base, testExit: 0 })).toBe('SURVIVED')
  })
  it('never reads a run that did not test the mutant as killed', () => {
    expect(verdict({ ...base, applied: false })).toBe('NO-TARGET')
    expect(verdict({ ...base, landed: false })).toBe('NO-TARGET')
    expect(verdict({ ...base, gateOk: false })).toBe('BUILD-FAIL')
    // "2 failed" from a web server that never started is not two kills.
    expect(verdict({ ...base, testOutput: 'Error: Process from config.webServer was not able to start. Exit code: 1' })).toBe('BUILD-FAIL')
  })
  it('reads a failing test that only quotes those words as a kill', () => {
    // A unit test failing on CLAUDE.md printed the paragraph that warns about the phrase.
    const quoted = 'may be `Process from config.webServer was not able to start`, because the mutant'
    expect(verdict({ ...base, kind: 'unit', testOutput: `Error: Process from config.webServer was not able to start` })).toBe('KILLED')
    expect(verdict({ ...base, testOutput: quoted })).toBe('KILLED')
  })
})

describe('readMutants', () => {
  const one = { name: 'm', file: 'src/a.ts', edits: [{ old: 'a', new: 'b' }], kind: 'unit', tests: ['src/a.test.ts'] }
  it('takes a well-formed list', () => {
    expect(readMutants([one])).toEqual([one])
  })
  it('refuses a list that cannot be run as meant', () => {
    expect(() => readMutants({})).toThrow()
    expect(() => readMutants([one, one])).toThrow(/used twice/)
    expect(() => readMutants([{ ...one, kind: 'desktop' }])).toThrow(/kind/)
    expect(() => readMutants([{ ...one, tests: [] }])).toThrow(/tests/)
    expect(() => readMutants([{ ...one, edits: [{ old: 'a' }] }])).toThrow(/edit/)
  })
})

describe('dirtyTargets', () => {
  it('names the files git reports as changed, and none when the tree is clean', () => {
    expect(dirtyTargets('')).toEqual([])
    expect(dirtyTargets(' M src/lib/speech.ts\n?? src/lib/new.ts\n')).toEqual(['src/lib/speech.ts', 'src/lib/new.ts'])
  })
})

