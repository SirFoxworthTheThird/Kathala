import { describe, it, expect } from 'vitest'

/**
 * `locator.isVisible()` and `isHidden()` do not wait. Playwright accepts a
 * `timeout` option on them and ignores it, so `isVisible({ timeout: 10_000 })`
 * reads like a ten-second wait and answers at once.
 *
 * `oneVoice.spec.ts` used one to ask which kind of page an item had opened on,
 * right after a change of hash. The previous item's page was still drawn, the
 * loop stopped on the wrong item, and the test failed 3 runs in 16 under load.
 * `readerReviewPolish.spec.ts` used another to look for a confirmation that no
 * longer exists, which passed only because it answered at once either way.
 *
 * Wait with `expect(locator).toBeVisible()`, or with `locator.or(…)` when
 * either of two states will do, then ask `isVisible()` which one arrived.
 */

const specs = import.meta.glob('../../../e2e/**/*.ts', {
  eager: true, query: '?raw', import: 'default',
}) as Record<string, string>

/** An `isVisible`/`isHidden` call given an options object that names a timeout. */
const IGNORED_TIMEOUT = /\.(?:isVisible|isHidden)\(\s*\{[^}]*\btimeout\b/

describe('e2e waits that do not wait', () => {
  it('reads the specs it is checking', () => {
    // A glob that matched nothing would pass the check below without reading a line.
    expect(Object.keys(specs).filter((f) => f.endsWith('.spec.ts')).length).toBeGreaterThan(100)
  })

  it('recognises the pattern it forbids, and not the waits that work', () => {
    expect(IGNORED_TIMEOUT.test('if (await heading.isVisible({ timeout: 10_000 }).catch(() => false))')).toBe(true)
    expect(IGNORED_TIMEOUT.test('await confirm.isHidden({ timeout: 2_000 })')).toBe(true)
    expect(IGNORED_TIMEOUT.test('await expect(heading).toBeVisible({ timeout: 10_000 })')).toBe(false)
    expect(IGNORED_TIMEOUT.test('if (await notReached.isVisible()) break')).toBe(false)
  })

  it('no spec passes a timeout to isVisible or isHidden', () => {
    const offenders: string[] = []
    for (const [file, src] of Object.entries(specs)) {
      src.split('\n').forEach((line, i) => {
        if (IGNORED_TIMEOUT.test(line)) offenders.push(`${file.replace('../../../', '')}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
