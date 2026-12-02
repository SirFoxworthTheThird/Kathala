import { describe, it, expect, beforeEach } from 'vitest'
import { keepFocus, rowSuccessor } from '@/lib/keepFocus'

/**
 * Where focus goes when the control that has it is taken away (UX-4-11,
 * UX-5-11). The browser behaviour each case stands in for is in the specs that
 * use it (`e2e/keyboardFocus.spec.ts`); these hold the rules themselves.
 */

const frames = (n = 3) => new Promise<void>((resolve) => {
  let i = 0
  const tick = () => (++i >= n ? resolve() : requestAnimationFrame(tick))
  requestAnimationFrame(tick)
})

function list(...names: string[]) {
  document.body.innerHTML = `<ul>${names.map((n) => `<li><span>${n}</span><button data-x aria-label="x ${n}">x</button></li>`).join('')}</ul><button id="fallback">Add</button><button id="elsewhere">Elsewhere</button>`
  return (n: string) => document.querySelector<HTMLButtonElement>(`[aria-label="x ${n}"]`)!
}

describe('keepFocus', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it('moves focus on once the control is gone and focus has fallen to <body>', async () => {
    const x = list('a', 'b')
    const from = x('a')
    from.focus()
    keepFocus(from, () => x('b'))
    from.closest('li')!.remove()
    expect(document.activeElement).toBe(document.body)
    await frames()
    expect(document.activeElement).toBe(x('b'))
  })

  it('moves focus on when the control is disabled rather than removed', async () => {
    const x = list('a', 'b')
    const from = x('a')
    from.focus()
    keepFocus(from, () => x('b'))
    from.disabled = true
    from.blur()
    await frames()
    expect(document.activeElement).toBe(x('b'))
  })

  it('waits while the control is still there with focus, and moves only when it goes', async () => {
    const x = list('a', 'b')
    const from = x('a')
    from.focus()
    keepFocus(from, () => x('b'))
    await frames(4)
    expect(document.activeElement).toBe(from)
    from.closest('li')!.remove()
    await frames()
    expect(document.activeElement).toBe(x('b'))
  })

  it('leaves focus alone where something else has taken it on purpose', async () => {
    const x = list('a', 'b')
    const from = x('a')
    from.focus()
    keepFocus(from, () => x('b'))
    document.getElementById('elsewhere')!.focus()
    from.closest('li')!.remove()
    await frames()
    expect(document.activeElement?.id).toBe('elsewhere')
  })
})

describe('rowSuccessor', () => {
  it('is the same control in the next row', () => {
    const x = list('a', 'b', 'c')
    expect(rowSuccessor(x('b'), 'li', '[data-x]')).toBe(x('c'))
  })

  it('is the previous row’s when there is no next', () => {
    const x = list('a', 'b', 'c')
    expect(rowSuccessor(x('c'), 'li', '[data-x]')).toBe(x('b'))
  })

  it('passes over a disabled one, and is nothing in a list of one', () => {
    const x = list('a', 'b')
    x('b').disabled = true
    expect(rowSuccessor(x('a'), 'li', '[data-x]')).toBeNull()
    const only = list('a')
    expect(rowSuccessor(only('a'), 'li', '[data-x]')).toBeNull()
  })
})
