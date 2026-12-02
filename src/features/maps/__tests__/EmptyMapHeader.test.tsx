import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { EmptyMapHeader } from '../EmptyMapHeader'

describe('empty map header', () => {
  it('is a heading with its count, as every other screen has (UX-3-23)', () => {
    const html = renderToStaticMarkup(<EmptyMapHeader />)
    expect(html).toMatch(/<h1[^>]*>Maps<\/h1>/)
    expect(html).toContain('>0<')
  })

  it('offers no door: the body offers each one once, under one name', () => {
    // A reader never had them; a writer had each twice, under two names.
    const html = renderToStaticMarkup(<EmptyMapHeader />)
    expect(html).not.toContain('<button')
    expect(html).not.toContain('Generate with AI')
    expect(html).not.toContain('Upload Map')
  })
})
