import type { Page } from '@playwright/test'

/**
 * The contrast of every piece of text under a selector, as a person sees it.
 *
 * Measured in the browser, resolved: the colours are per-theme tokens and none
 * of it is checkable from the source. Two things a computed `color` does not
 * say, and both have hidden a failure here:
 *
 *  - **Opacity.** `opacity: 0.6` on a span leaves its `color` exactly as it
 *    was. The chapter bar's number was faded that way and measured 3.8:1 on
 *    Paper (UX-1-18), while `chapterBarContrast` — reading `color` alone —
 *    passed it. Each text's colour is blended into its ground by the product of
 *    its own and its ancestors' opacity.
 *  - **Notation.** `rgb()`, `color(srgb …)` and `oklab()` all turn up; a canvas
 *    normalises them, since `fillStyle` takes every CSS colour there is.
 *
 * And two about the ground:
 *
 *  - **A translucent ground is still a ground.** The Checker's warnings sit on
 *    `bg-amber-500/10` over the card. Skipping every ground under 0.99 alpha
 *    measured them against the card alone, which flatters a tinted badge; each
 *    translucent layer is composited, in order, over the first opaque one.
 *  - **A disabled control is exempt** (WCAG 1.4.3), and the app draws one at
 *    half strength on purpose. Text inside `:disabled` or `aria-disabled` is
 *    left out, so a sweep can say *every* text without excusing it by hand.
 */
export interface Ink {
  text: string
  color: string
  ground: string
  ratio: number
  px: number
  weight: number
}

export function inkUnder(page: Page, selector: string): Promise<Ink[]> {
  return page.evaluate((sel) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    function rgba(value: string): [number, number, number, number] {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = '#000'
      ctx.fillStyle = value
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
      const slash = /\/\s*([\d.]+%?)\s*\)/.exec(value)
      const four = value.match(/-?[\d.]+/g)
      let a = 1
      if (slash) a = slash[1].endsWith('%') ? Number(slash[1].slice(0, -1)) / 100 : Number(slash[1])
      else if (/^rgba/.test(value) && four && four.length >= 4) a = Number(four[3])
      if (value === 'transparent') a = 0
      return [r, g, b, a]
    }
    function ground(el: Element): [number, number, number] {
      const layers: Array<[number, number, number, number]> = []
      let base: [number, number, number] = [255, 255, 255]
      for (let n: Element | null = el; n; n = n.parentElement) {
        const [r, g, b, a] = rgba(getComputedStyle(n).backgroundColor)
        if (a > 0.99) { base = [r, g, b]; break }
        if (a > 0.01) layers.push([r, g, b, a])
      }
      for (const [r, g, b, a] of layers.reverse()) {
        base = [r * a + base[0] * (1 - a), g * a + base[1] * (1 - a), b * a + base[2] * (1 - a)].map(Math.round) as [number, number, number]
      }
      return base
    }
    function opacity(el: Element): number {
      let o = 1
      for (let n: Element | null = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity)
      return o
    }
    function lum([r, g, b]: number[]): number {
      const c = [r, g, b].map((v) => {
        v /= 255
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
      })
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    }
    const out: Array<{ text: string; color: string; ground: string; ratio: number; px: number; weight: number }> = []
    for (const root of Array.from(document.querySelectorAll(sel))) {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walk.nextNode())) {
        const text = (node.textContent ?? '').trim()
        const el = node.parentElement
        if (!text || !el) continue
        const cs = getComputedStyle(el)
        if (cs.visibility === 'hidden' || cs.display === 'none' || el.closest('[aria-hidden="true"], .sr-only')) continue
        if (el.closest(':disabled, [aria-disabled="true"]')) continue
        const box = el.getBoundingClientRect()
        if (box.width === 0 || box.height === 0) continue
        const [r, g, b, a] = rgba(cs.color)
        const bg = ground(el)
        const k = a * opacity(el)
        const seen = [r, g, b].map((v, i) => Math.round(v * k + bg[i] * (1 - k)))
        const [l1, l2] = [lum(seen), lum(bg)]
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        out.push({
          text, color: `rgb(${seen.join(', ')})`, ground: `rgb(${bg.join(', ')})`, ratio,
          px: parseFloat(cs.fontSize), weight: Number(cs.fontWeight) || 400,
        })
      }
    }
    return out
  }, selector)
}

/** The texts under AA: 4.5:1, or 3:1 for large text (24px, or 18.66px at 700). */
export function belowAA(inks: Ink[]): string[] {
  return inks
    .filter((n) => n.ratio < (n.px >= 24 || (n.px >= 18.66 && n.weight >= 700) ? 3 : 4.5))
    .map((n) => `${JSON.stringify(n.text)} ${n.px}px/${n.weight} ${n.color} on ${n.ground} = ${n.ratio.toFixed(2)}`)
}

/** Put the page on a theme, as a world's own theme would, and let its 0.2s transitions finish. */
export async function onTheme(page: Page, theme: string) {
  await page.evaluate((t) => {
    const r = document.documentElement
    for (const n of Array.from(r.classList)) if (n.startsWith('theme-')) r.classList.remove(n)
    if (t) r.classList.add(t)
  }, theme)
  await page.waitForTimeout(800)
}

/**
 * Each text field's outline against the ground around it, for WCAG 1.4.11: a
 * field is a component, and where nothing but its border marks it out, the
 * border needs 3:1. Inputs, text areas and select triggers, as a person sees
 * them: the border colour composited over the ground the field sits on.
 */
export interface Outline { name: string; border: string; ground: string; ratio: number }

export function fieldOutlines(page: Page, selector = 'body'): Promise<Outline[]> {
  return page.evaluate((sel) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    function rgba(value: string): [number, number, number, number] {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = 'rgba(0,0,0,0)'
      ctx.fillStyle = value
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
      return [r, g, b, a / 255]
    }
    function ground(el: Element | null): [number, number, number] {
      const layers: Array<[number, number, number, number]> = []
      let base: [number, number, number] = [255, 255, 255]
      for (let n = el; n; n = n.parentElement) {
        const [r, g, b, a] = rgba(getComputedStyle(n).backgroundColor)
        if (a > 0.99) { base = [r, g, b]; break }
        if (a > 0.01) layers.push([r, g, b, a])
      }
      for (const [r, g, b, a] of layers.reverse()) {
        base = [r * a + base[0] * (1 - a), g * a + base[1] * (1 - a), b * a + base[2] * (1 - a)].map(Math.round) as [number, number, number]
      }
      return base
    }
    function lum([r, g, b]: number[]): number {
      const c = [r, g, b].map((v) => {
        v /= 255
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
      })
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    }
    const out: Array<{ name: string; border: string; ground: string; ratio: number }> = []
    const fields = Array.from(document.querySelectorAll(`${sel} input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]), ${sel} textarea, ${sel} select, ${sel} button[role="combobox"]`))
    for (const f of fields) {
      const cs = getComputedStyle(f)
      const box = f.getBoundingClientRect()
      if (box.width === 0 || box.height === 0 || cs.visibility === 'hidden' || (f as HTMLInputElement).disabled) continue
      if (parseFloat(cs.borderTopWidth) === 0 || cs.borderTopStyle === 'none') continue
      const bg = ground(f.parentElement)
      const [r, g, b, a] = rgba(cs.borderTopColor)
      const seen = [r, g, b].map((v, i) => Math.round(v * a + bg[i] * (1 - a)))
      const [l1, l2] = [lum(seen), lum(bg)]
      out.push({
        name: f.getAttribute('aria-label') ?? f.getAttribute('placeholder') ?? (f.textContent ?? '').trim().slice(0, 30) ?? f.tagName,
        border: `rgb(${seen.join(', ')})`, ground: `rgb(${bg.join(', ')})`,
        ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
      })
    }
    return out
  }, selector)
}

/**
 * Every theme the stylesheet defines, read from it rather than listed here, so a
 * theme added later is measured without anyone remembering to add it. '' is the
 * default, Dark Slate, which is `:root` and has no class.
 */
export async function allThemes(page: Page): Promise<string[]> {
  const found = await page.evaluate(() => {
    const names = new Set<string>()
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList
      try { rules = sheet.cssRules } catch { continue }
      const walk = (list: CSSRuleList) => {
        for (const rule of Array.from(list)) {
          if ('selectorText' in rule) for (const m of String((rule as CSSStyleRule).selectorText).matchAll(/\.theme-([a-z]+)\b/g)) names.add(`theme-${m[1]}`)
          if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules)
        }
      }
      walk(rules)
    }
    return [...names].sort()
  })
  return ['', ...found]
}

/** WCAG's contrast ratio of two sRGB colours, given as `rgb(…)` strings or channel arrays. */
export function ratioOf(a: number[], b: number[]): number {
  const lum = ([r, g, bl]: number[]) => {
    const c = [r, g, bl].map((v) => {
      v /= 255
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const [l1, l2] = [lum(a), lum(b)]
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}
