import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Read from disk: Vitest's CSS handling hands a stylesheet imported `?raw` over empty.
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
const tailwindTheme = readFileSync(resolve(process.cwd(), 'node_modules/tailwindcss/theme.css'), 'utf8')

/**
 * Part 5 of the second UX plan (docs/records/ux-fix-2-part5.md): the colours a
 * piece of text or a field's outline is drawn in, held at the source, where a
 * new use is written. What each looks like on screen is measured in the browser
 * by `e2e/paperSweep.spec.ts`; these say the next use cannot slip past it
 * unseen, because a sweep only reads the screens it opens.
 */

const sources = import.meta.glob('../../**/*.tsx', {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>

/** Each `<input>`, `<textarea>` and `<select>` with its attributes, braces and arrows included. */
function fields(src: string): Array<{ tag: string; body: string }> {
  const out: Array<{ tag: string; body: string }> = []
  for (const m of src.matchAll(/<(input|textarea|select)\b/g)) {
    let i = (m.index ?? 0) + m[0].length
    let depth = 0
    let quote: string | null = null
    for (; i < src.length; i++) {
      const ch = src[i]
      if (quote) { if (ch === quote && src[i - 1] !== '\\') quote = null }
      // A comment inside the braces is skipped whole: an apostrophe in one ("the window's Escape") is not a string.
      else if (depth > 0 && ch === '/' && src[i + 1] === '/') i = src.indexOf('\n', i)
      else if (depth > 0 && ch === '/' && src[i + 1] === '*') i = src.indexOf('*/', i) + 1
      else if (ch === '"' || (depth > 0 && (ch === "'" || ch === '`'))) quote = ch
      else if (ch === '{') depth++
      else if (ch === '}') depth--
      else if (ch === '>' && depth === 0) break
    }
    out.push({ tag: m[1], body: src.slice((m.index ?? 0) + m[0].length, i) })
  }
  return out
}

const NOT_TEXT = /type="(checkbox|radio|range|file|color|hidden)"/

describe('a text field is outlined in the field token (UX-6-13)', () => {
  it('finds the fields, so the rule below is not looking at an empty set', () => {
    const all = Object.values(sources).flatMap(fields).filter((f) => !NOT_TEXT.test(f.body))
    expect(all.length).toBeGreaterThan(40)
    expect(all.filter((f) => f.body.includes('var(--input)')).length).toBeGreaterThan(40)
  })

  it('no field draws its outline in --border, which is 1.3 to 1.9:1 against the ground', () => {
    // --input is each theme's muted ink, 3:1 or more on every ground; --border is the hairline between panels.
    const offenders: string[] = []
    for (const [file, src] of Object.entries(sources)) {
      for (const f of fields(src)) {
        if (NOT_TEXT.test(f.body)) continue
        if (/(?<![a-z:-])border-\[hsl\(var\(--border\)\)\]/.test(f.body)) offenders.push(`${file}: <${f.tag}>`)
      }
    }
    expect(offenders).toEqual([])
  })
})

describe('an error message is drawn in an ink, not in a fill (UX-4-3)', () => {
  it('nothing uses --destructive as a text colour', () => {
    // --destructive is the delete button's dark red fill, made to carry light text: as ink it was 1.8:1 on Dark Slate.
    const offenders = Object.entries(sources)
      .filter(([, src]) => /(?<![a-z-])(hover:)?text-\[hsl\(var\(--destructive\)\)\]/.test(src))
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })

  it('every alert in red says so in --error-ink, and there are some', () => {
    const alerts = Object.values(sources).flatMap((src) => [...src.matchAll(/<p role="alert"[^>]*className="([^"]*)"/g)].map((m) => m[1]))
    const red = alerts.filter((c) => /error-ink|destructive|text-red/.test(c))
    expect(red.length).toBeGreaterThan(5)
    expect(red.filter((c) => !c.includes('var(--error-ink)'))).toEqual([])
  })
})

describe('Paper points every light palette shade at a dark one (D-5, UX-6-3)', () => {
  // The hues Tailwind ships, read from its own theme, so a hue added there is a hue this checks.
  const hues = [...new Set([...tailwindTheme.matchAll(/--color-([a-z]+)-400:/g)].map((m) => m[1]))]
    .filter((h) => !['slate', 'gray', 'zinc', 'neutral', 'stone', 'mauve', 'olive', 'mist', 'taupe'].includes(h))
  const paper = [...css.matchAll(/\.theme-paper\s*\{([^}]*)\}/g)].map((m) => m[1]).join('\n')

  it('reads the hues and Paper’s rules, so the rule below is not looking at nothing', () => {
    expect(hues.length).toBeGreaterThanOrEqual(17)
    expect(paper).toContain('--warning')
  })

  it('maps 200, 300 and 400 of each hue to its 800', () => {
    const missing: string[] = []
    for (const h of hues) {
      for (const s of [200, 300, 400]) {
        if (!paper.includes(`--color-${h}-${s}: var(--color-${h}-800);`)) missing.push(`${h}-${s}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('does not remap the 500s and up, which are fills and tints as often as text', () => {
    expect(paper).not.toMatch(/--color-[a-z]+-(500|600|700|800|900):/)
  })
})

describe('dark: means the app’s theme, not the computer’s (D-6, UX-6-9)', () => {
  it('is redefined as every theme but Paper', () => {
    expect(css).toMatch(/@custom-variant dark \(&:where\(html:not\(\.theme-paper\) \*\)\);/)
  })
})
