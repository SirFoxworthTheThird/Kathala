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
      let n: Element | null = el
      while (n) {
        const [r, g, b, a] = rgba(getComputedStyle(n).backgroundColor)
        if (a > 0.99) return [r, g, b]
        n = n.parentElement
      }
      return [255, 255, 255]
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
