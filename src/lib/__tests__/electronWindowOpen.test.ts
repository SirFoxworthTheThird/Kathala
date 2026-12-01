import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'

/*
  UX-P0-1: the desktop app handed every window the page opened to the system,
  and a research PDF opens as a `blob:` address, which only the app can open:
  nothing appeared. `e2e/desktop/researchPdf.desktop.ts` drives the app; these
  hold the rule.
*/

type Answer = { action: 'allow' | 'deny'; external?: boolean; overrideBrowserWindowOptions?: { webPreferences?: Record<string, unknown> } }
const require = createRequire(import.meta.url)
const { windowOpenFor, attachWindowOpen } = require('../../../electron/windowOpen.cjs') as {
  windowOpenFor: (url: string) => Answer
  attachWindowOpen: (win: unknown, openExternal: (url: string) => unknown) => void
}

describe('windowOpenFor', () => {
  it('opens a blob: address in a window of the app, with no bridge to the main process', () => {
    const a = windowOpenFor('blob:http://localhost:5173/08db499a')
    expect(a.action).toBe('allow')
    expect(a.external).toBeFalsy()
    expect(a.overrideBrowserWindowOptions?.webPreferences).toMatchObject({ nodeIntegration: false, contextIsolation: true, sandbox: true, preload: undefined })
    expect(windowOpenFor('blob:file:///4f1c').action).toBe('allow')
  })

  it('sends a web link, and anything else, to the system', () => {
    for (const url of ['https://example.org/tides', 'http://example.org', 'mailto:someone@example.org']) {
      expect(windowOpenFor(url)).toEqual({ action: 'deny', external: true })
    }
  })
})

describe('attachWindowOpen', () => {
  function attach() {
    let handler: (d: { url: string }) => unknown = () => undefined
    const opened: string[] = []
    attachWindowOpen({ webContents: { setWindowOpenHandler: (h: typeof handler) => { handler = h } } }, (url) => { opened.push(url) })
    return { open: (url: string) => handler({ url }), opened }
  }

  it('denies a web link to the app, and opens it in the system browser', () => {
    const w = attach()
    expect(w.open('https://example.org/tides')).toEqual({ action: 'deny' })
    expect(w.opened).toEqual(['https://example.org/tides'])
  })

  it('opens a PDF in the app, and hands the system nothing', () => {
    const w = attach()
    expect(w.open('blob:http://localhost:5173/08db499a')).toMatchObject({ action: 'allow' })
    expect(w.opened).toEqual([])
  })
})
