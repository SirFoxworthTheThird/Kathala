import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { BookOpen } from 'lucide-react'

const mockGate = { active: false }
vi.mock('@/db/hooks/ReadingGateContext', () => ({
  useGate: () => mockGate,
}))

import { EmptyState } from '../EmptyState'
import { PREVIEW_KINDS, ScreenMiniPreview } from '../ScreenMiniPreview'

beforeEach(() => {
  mockGate.active = false
})

describe('ScreenMiniPreview & EmptyState', () => {
  it('renders every secondary screen preview as an inert, language-agnostic decorative SVG', () => {
    for (const kind of PREVIEW_KINDS) {
      const html = renderToStaticMarkup(<ScreenMiniPreview kind={kind} />)
      expect(html, kind).toMatch(new RegExp(`<div[^>]*aria-hidden="true"[^>]*data-empty-preview="${kind}"`))
      expect(html, kind).toContain('pointer-events-none')
      expect(html, kind).toContain('<svg')
      // Decorative only: no interactive controls and no hardcoded prose text nodes inside the SVG.
      expect(html, kind).not.toMatch(/<(button|a|input|text)\b/i)
    }
  })

  it('shows the preview while authoring, drops it in Reading Mode, and falls back to the icon when omitted', () => {
    const withPreview = renderToStaticMarkup(
      <EmptyState
        icon={BookOpen}
        preview={<ScreenMiniPreview kind="arc" />}
        title="Nothing to visualize"
        description="Add characters and scenes first."
        action={<button type="button">Go to Manuscript</button>}
      />,
    )
    expect(withPreview).toContain('data-empty-preview="arc"')
    expect(withPreview).toContain('Go to Manuscript')
    expect(withPreview).not.toContain('rounded-full bg-[hsl(var(--muted))] p-4')

    mockGate.active = true
    const readingMode = renderToStaticMarkup(
      <EmptyState
        icon={BookOpen}
        preview={<ScreenMiniPreview kind="arc" />}
        title="Nothing to visualize"
        action={<button type="button">Go to Manuscript</button>}
      />,
    )
    expect(readingMode).not.toContain('data-empty-preview="arc"')
    expect(readingMode).not.toContain('Go to Manuscript')
    expect(readingMode).toContain('rounded-full bg-[hsl(var(--muted))] p-4')

    mockGate.active = false
    const plain = renderToStaticMarkup(
      <EmptyState icon={BookOpen} title="No matches" description="Try a different search." />,
    )
    expect(plain).not.toContain('data-empty-preview=')
    expect(plain).toContain('rounded-full bg-[hsl(var(--muted))] p-4')
  })
})
