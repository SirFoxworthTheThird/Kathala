import { describe, it, expect } from 'vitest'

/**
 * N10, from a blind writer run: the app's most-used editing form — Character →
 * Current State — was measured live in the DOM, and every control in it had
 * `id: null`, `aria-label: null`, `aria-labelledby: null` and no wrapping
 * `<label>`. A screen reader announced the location picker as an unnamed
 * collapsed button. The Add Location dialog was the same, to the point where
 * clicking "Name (required)" did not focus the field beside it.
 *
 * The count across the source was 84 `<Label>` without `htmlFor` in 15 files —
 * concentrated in the editing panels, and *not* app-wide: the Timeline screen
 * measured 117 controls with none unnamed.
 *
 * A `<label>` that names nothing is worse than a heading that names nothing: it
 * tells a screen reader a control is coming and then does not produce one. So
 * the rule is that a `<Label>` must say what it labels — either by taking a
 * `htmlFor` of its own, or by being a `<Field>`, which mints the id and puts it
 * on the control for you. Where the thing being named is not a single control —
 * a read-only value, a row of buttons — `<FieldName>` renders the same text
 * without claiming to be a label.
 *
 * The DOM half of this is `e2e/fieldLabels.spec.ts`; source scanning cannot
 * tell whether an id actually reaches a control.
 */

const sources = import.meta.glob('../../**/*.tsx', {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>

/** Opening `<Label …>` tags, with their attributes. */
function labelTags(src: string): string[] {
  return [...src.matchAll(/<Label(\s[^>]*?)?>/g)].map((m) => m[1] ?? '')
}

describe('a Label says what it labels', () => {
  it('finds the Labels, so the rule below is not looking at an empty set', () => {
    // Vacuity guard: if the glob or the regex broke, every file would pass.
    const total = Object.values(sources).reduce((n, src) => n + labelTags(src).length, 0)
    expect(total).toBeGreaterThan(10)
  })

  it('has no Label without an htmlFor left anywhere', () => {
    const offenders: string[] = []
    for (const [path, src] of Object.entries(sources)) {
      for (const attrs of labelTags(src)) {
        if (!/\bhtmlFor\b/.test(attrs)) offenders.push(`${path}: <Label${attrs}>`)
      }
    }
    expect(offenders).toEqual([])
  })
})

/**
 * A select trigger shows its answer, so its name has to carry it (CLAUDE.md, on
 * `<Field>`; UX-3-10). `SelectTrigger` joins a `<Field>`'s label, or a plain
 * static `aria-label`, to its own content by itself. A caller who writes the
 * `aria-labelledby` has taken that over, and must splice the value back in the
 * same way: by naming the trigger's own id last in the list. Without it,
 * "From" stayed "From" whichever scene was picked.
 */
function triggerTags(src: string): string[] {
  // An arrow's `=>` inside an attribute is not the tag's end: reading to the first `>` lost every
  // attribute after one, and a label like `Kind: ${KINDS.find((k) => …)}` was never read (UX-4-8).
  return [...src.matchAll(/<SelectTrigger(\s(?:=>|[^>])*?)?>/g)].map((m) => m[1] ?? '')
}

/** An attribute's value as written: `"a b"`, or the inside of `{`a b`}` / `{"a b"}`. */
function written(attrs: string, name: string): string | undefined {
  const m = attrs.match(new RegExp(`\\b${name}=(?:"([^"]*)"|\\{\`([^\`]*)\`\\}|\\{'([^']*)'\\})`))
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined
}

describe('a select trigger is named by its field and its value', () => {
  it('finds triggers whose callers name them, so the rule is not looking at an empty set', () => {
    const named = Object.values(sources).flatMap(triggerTags).filter((a) => /aria-labelledby=/.test(a))
    expect(named.length).toBeGreaterThan(1)
  })

  it('names its own id last wherever a caller writes the aria-labelledby', () => {
    const offenders: string[] = []
    for (const [path, src] of Object.entries(sources)) {
      for (const attrs of triggerTags(src)) {
        const by = written(attrs, 'aria-labelledby')
        if (!/aria-labelledby=/.test(attrs)) continue
        const id = written(attrs, 'id')
        const ids = by?.trim().split(/\s+/) ?? []
        if (!id || ids.length < 2 || ids[ids.length - 1] !== id) offenders.push(`${path}: <SelectTrigger${attrs}>`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('never writes its own answer into its label: SelectTrigger adds it, and twice is a stutter (UX-4-8)', () => {
    // "Kind: ${kind}", "Around: ${name}": the label-then-value form, which read "Kind: Every kind Every kind".
    const offenders: string[] = []
    for (const [path, src] of Object.entries(sources)) {
      for (const attrs of triggerTags(src)) {
        const label = written(attrs, 'aria-label')
        if (label !== undefined && /:\s*\$\{/.test(label)) offenders.push(`${path}: aria-label=${label}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('reads an attribute as written, so the rule above can tell a self-reference from none', () => {
    expect(triggerTags('<SelectTrigger aria-label={`Kind: ${K.find((k) => k.v === v)!.label}`}>')[0]).toContain('Kind: ${')
    expect(written(' id="p" aria-labelledby="l p"', 'aria-labelledby')).toBe('l p')
    expect(written(' id={`${g}-p`} aria-labelledby={`${g}-l ${g}-p`}', 'id')).toBe('${g}-p')
    expect(written(' aria-label="x"', 'aria-labelledby')).toBeUndefined()
  })
})
