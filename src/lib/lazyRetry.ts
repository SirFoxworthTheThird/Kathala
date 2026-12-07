import { lazy, type ComponentType } from 'react'

/**
 * Retries a failed dynamic route chunk import before giving up to the error
 * boundary. A single transient fetch hiccup otherwise poisons `React.lazy`
 * permanently for the rest of the session until a full reload.
 */
export async function importWithRetry<T>(
  load: () => Promise<T>,
  retries = 2,
  delayMs = 150,
): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await load()
    } catch (err) {
      lastError = err
      if (attempt < retries && delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs))
      }
    }
  }
  throw lastError
}

export function lazyRetry<P>(
  load: () => Promise<{ default: ComponentType<P> }>,
) {
  return lazy(() => importWithRetry(load))
}
