import { describe, it, expect, vi } from 'vitest'
import { importWithRetry } from '@/lib/lazyRetry'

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
