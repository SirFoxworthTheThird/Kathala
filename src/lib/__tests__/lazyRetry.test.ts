import { describe, it, expect, vi } from 'vitest'
import { act, createElement, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { importWithRetry, lazyRetry } from '@/lib/lazyRetry'

describe('importWithRetry', () => {
  it('recovers when a dynamic import fails transiently and succeeds on retry', async () => {
    const load = vi.fn<() => Promise<{ default: string }>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValueOnce({ default: 'TimelineView' })

    await expect(importWithRetry(load, 2, 0)).resolves.toEqual({ default: 'TimelineView' })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('rethrows the final error once retries are exhausted', async () => {
    const boom = new TypeError('Failed to fetch dynamically imported module')
    const load = vi.fn<() => Promise<{ default: string }>>().mockRejectedValue(boom)

    await expect(importWithRetry(load, 2, 0)).rejects.toBe(boom)
    expect(load).toHaveBeenCalledTimes(3)
  })
})

describe('lazyRetry', () => {
  it('recovers from a transient rejection and renders the loaded component', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const load = vi.fn<() => Promise<{ default: () => ReturnType<typeof createElement> }>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValueOnce({ default: () => createElement('div', null, 'Recovered screen') })

    const Screen = lazyRetry(load)
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(createElement(Suspense, { fallback: createElement('span', null, 'loading') }, createElement(Screen)))
      })
      await vi.waitFor(() => {
        expect(container.textContent).toBe('Recovered screen')
      }, { timeout: 2000 })
      expect(load).toHaveBeenCalledTimes(2)
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
    }
  })
})
