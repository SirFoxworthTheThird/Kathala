import type { DialogueStyle } from '@/types'
import { plainScene, type PlainScene } from '@/lib/proseChecks/text'

/**
 * Universal, language-agnostic dialogue extraction.
 *
 * Extracts spoken stretches from `PlainScene` across the five major literary
 * traditions without relying on any language-specific verb lists or dictionaries:
 *
 * - Quotation dashes (`—`, `–`, `―`, and Project Gutenberg ASCII `--`) at
 *   paragraph start (PT, ES, FR, RU, PL, IT, SV)
 * - Guillemets (`« … »` and German/Danish `» … «`)
 * - Low–high quotes (`„ … “`, `„ … ”`, `‚ … ‘`, `‚ … ’`)
 * - Corner brackets (`「 … 」`, `『 … 』`)
 * - Curly, straight, and UK single quotes (`“ … ”`, `" … "`, `‘ … ’`, `' … '`),
 *   scanning outer delimiters left-to-right so nested double quotes inside UK
 *   single quotes (`‘He said "hello" to me,’`) stay intact.
 */

export type DetectedDialogueStyle = Exclude<DialogueStyle, 'auto'>

export interface DialogueSpan {
  /** Inclusive start offset in `plain.text` (includes opening quote/dash). */
  start: number
  /** Exclusive end offset in `plain.text` (includes closing quote if any). */
  end: number
  /** Spoken words inside the punctuation, trimmed. */
  spoken: string
  /** Paragraph index in `plain.paragraphs`. */
  paragraph: number
  /** Which convention matched this stretch. */
  style: DetectedDialogueStyle
  /** True when the quote was left open at paragraph end (same speaker continues next paragraph). */
  continuesToNext: boolean
}

const HAS_WORD = /[\p{L}\p{N}]/u
const IS_WORD_CHAR = /[\p{L}\p{N}]/u
const WORD_MATCH = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu
const SPEECH_PUNCT = /[.!?。！？…,;:—–―]/
const DASH_CHARS = new Set(['—', '–', '―'])
const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u

function paragraphEnd(plain: PlainScene, index: number): number {
  if (index + 1 < plain.paragraphs.length) {
    // `plainScene` joins paragraphs with '\n\n'.
    return Math.max(plain.paragraphs[index].start, plain.paragraphs[index + 1].start - 2)
  }
  return plain.text.length
}

/**
 * Drop inline scare quotes / quoted terms inside narration (e.g. `mere
 * “modernity” cannot kill`): a non-dash span surrounded by narration with only
 * one Latin/Cyrillic word and no sentence/clause punctuation is not speech.
 * Standalone single-word replies (`“No!”`, `“Yes,”`, or an entire paragraph
 * `“Run”`) and CJK utterances are kept.
 */
function isScareQuote(
  text: string,
  paraStart: number,
  paraEnd: number,
  spanStart: number,
  spanEnd: number,
  spoken: string,
): boolean {
  if (SPEECH_PUNCT.test(spoken)) return false
  if (CJK_CHAR.test(spoken)) return false
  const words = spoken.match(WORD_MATCH) ?? []
  if (words.length >= 2) return false
  // Keep standalone single-word paragraphs (no narration outside the quote).
  const before = text.slice(paraStart, spanStart).trim()
  const after = text.slice(spanEnd, paraEnd).trim()
  return HAS_WORD.test(before) || HAS_WORD.test(after)
}

/** Extract paired-delimiter spans (e.g. `「…」`, `«…»`). */
function extractPaired(
  text: string,
  paraStart: number,
  paraEnd: number,
  paragraph: number,
  style: DetectedDialogueStyle,
  pairs: ReadonlyArray<{ open: string; close: ReadonlySet<string> }>,
): DialogueSpan[] {
  const out: DialogueSpan[] = []
  let i = paraStart
  while (i < paraEnd) {
    const ch = text[i]
    const pair = pairs.find((p) => p.open === ch)
    if (!pair) { i++; continue }

    const spanStart = i
    let depth = 1
    i++
    let closedAt = -1
    while (i < paraEnd) {
      const c = text[i]
      if (pair.close.has(c)) {
        depth--
        if (depth === 0) {
          closedAt = i + 1
          i++
          break
        }
      } else if (c === pair.open) {
        depth++
      }
      i++
    }

    const end = closedAt >= 0 ? closedAt : paraEnd
    const inner = text.slice(spanStart + 1, closedAt >= 0 ? closedAt - 1 : paraEnd).trim()
    if (HAS_WORD.test(inner) && !isScareQuote(text, paraStart, paraEnd, spanStart, end, inner)) {
      out.push({
        start: spanStart,
        end,
        spoken: inner,
        paragraph,
        style,
        continuesToNext: closedAt < 0,
      })
    }
  }
  return out
}

/**
 * Find the closing index (exclusive) for a single-quote span opening at `openAt`,
 * ignoring apostrophes/contractions inside words (`don't`, `d'Artagnan`).
 * Returns `-1` if unclosed in the paragraph.
 */
function findSingleClose(
  text: string,
  openAt: number,
  paraStart: number,
  paraEnd: number,
): number {
  const openChar = text[openAt]
  const isWord = (idx: number) => idx >= paraStart && idx < paraEnd && IS_WORD_CHAR.test(text[idx])
  for (let i = openAt + 1; i < paraEnd; i++) {
    const c = text[i]
    const matches =
      (openChar === '‘' && c === '’')
      || (openChar === '‚' && (c === '‘' || c === '’'))
      || (openChar === "'" && (c === "'" || c === '’'))
    if (!matches) continue
    // Apostrophe inside a word (`don't`, `l'homme`).
    if (isWord(i - 1) && isWord(i + 1)) continue
    return i + 1
  }
  return -1
}

/**
 * Extract quotation-mark spans from a paragraph by scanning outer delimiters
 * left-to-right.
 *
 * Scanning left-to-right ensures that:
 * - In double-quoted prose (`“He called it ‘folly,’ Anna,”`), `“` opens first
 *   and absorbs nested single quotes cleanly.
 * - In UK single-quoted prose (`‘He said "hello" to me,’ Alice said.`), `‘`
 *   opens first and absorbs nested double quotes cleanly instead of treating
 *   `"hello"` as the outer quote.
 */
function extractQuotesFromParagraph(
  text: string,
  paraStart: number,
  paraEnd: number,
  paragraph: number,
  allowSingle: boolean,
): { spans: DialogueSpan[]; usedDouble: boolean; usedSingle: boolean } {
  const out: DialogueSpan[] = []
  let usedDouble = false
  let usedSingle = false
  const isWord = (idx: number) => idx >= paraStart && idx < paraEnd && IS_WORD_CHAR.test(text[idx])

  let i = paraStart
  while (i < paraEnd) {
    const c = text[i]

    // 1. Curly double / low-high double quote (`“…”`, `„…“`, `„…”`).
    if (c === '“' || c === '„') {
      const spanStart = i
      const closeSet = c === '“' ? new Set(['”']) : new Set(['“', '”'])
      let depth = 1
      i++
      let closedAt = -1
      while (i < paraEnd) {
        if (closeSet.has(text[i])) {
          depth--
          if (depth === 0) { closedAt = i + 1; i++; break }
        } else if (text[i] === c) {
          depth++
        }
        i++
      }
      const end = closedAt >= 0 ? closedAt : paraEnd
      const inner = text.slice(spanStart + 1, closedAt >= 0 ? closedAt - 1 : paraEnd).trim()
      if (HAS_WORD.test(inner) && !isScareQuote(text, paraStart, paraEnd, spanStart, end, inner)) {
        usedDouble = true
        out.push({ start: spanStart, end, spoken: inner, paragraph, style: 'quotes', continuesToNext: closedAt < 0 })
      }
      continue
    }

    // 2. Straight double quote (`"…"`).
    if (c === '"') {
      const spanStart = i
      i++
      let closedAt = -1
      while (i < paraEnd) {
        if (text[i] === '"') { closedAt = i + 1; i++; break }
        i++
      }
      const end = closedAt >= 0 ? closedAt : paraEnd
      const inner = text.slice(spanStart + 1, closedAt >= 0 ? closedAt - 1 : paraEnd).trim()
      if (HAS_WORD.test(inner) && !isScareQuote(text, paraStart, paraEnd, spanStart, end, inner)) {
        usedDouble = true
        out.push({ start: spanStart, end, spoken: inner, paragraph, style: 'quotes', continuesToNext: closedAt < 0 })
      }
      continue
    }

    // 3. Outer single quote (`‘…’`, `‚…‘`, `'…'`), when enabled.
    if (allowSingle && (c === '‘' || c === '‚' || c === "'")) {
      const precededByWord = isWord(i - 1)
      const followedBySpace = i + 1 >= paraEnd || /\s/.test(text[i + 1])
      if (!precededByWord && !followedBySpace) {
        const closedAt = findSingleClose(text, i, paraStart, paraEnd)
        const atParaStart = text.slice(paraStart, i).trim().length === 0
        // An unclosed leading contraction (`'twas`, `'em`) inside narration must
        // not swallow the rest of the paragraph; only accept unclosed single quotes
        // at paragraph start with ≥ 3 words (multi-paragraph UK speech).
        const candidateEnd = closedAt >= 0 ? closedAt : paraEnd
        const inner = text.slice(i + 1, closedAt >= 0 ? closedAt - 1 : paraEnd).trim()
        const wordCount = (inner.match(WORD_MATCH) ?? []).length
        const valid = closedAt >= 0 || (atParaStart && wordCount >= 3)
        if (valid && HAS_WORD.test(inner) && !isScareQuote(text, paraStart, paraEnd, i, candidateEnd, inner)) {
          usedSingle = true
          out.push({
            start: i,
            end: candidateEnd,
            spoken: inner,
            paragraph,
            style: 'quotes',
            continuesToNext: closedAt < 0,
          })
          i = candidateEnd
          continue
        }
      }
    }

    i++
  }

  return { spans: out, usedDouble, usedSingle }
}

/** Check whether `text` at `idx` starts a quotation dash token (`—`, `–`, `―`, or ASCII `--`). */
function dashTokenLength(text: string, idx: number, end: number, allowAsciiDouble: boolean): number {
  if (idx >= end) return 0
  if (DASH_CHARS.has(text[idx])) return 1
  if (allowAsciiDouble && text[idx] === '-' && idx + 1 < end && text[idx + 1] === '-') {
    // Consume `--` (or `---` if present as a single dash token).
    let len = 2
    while (idx + len < end && text[idx + len] === '-') len++
    return len
  }
  return 0
}

/**
 * Extract quotation-dash dialogue from a paragraph that begins with `—`, `–`,
 * `―`, or Project Gutenberg ASCII `--`.
 *
 * Splits the paragraph into alternating spoken and narration segments at interior
 * dash transitions (e.g. `— Não vou — disse João — porque está frio.` or
 * `—¡Venga! —exclamó Ana.` or `--Não vou -- disse João.`). A trailing dash at
 * the very end of the paragraph is treated as an interrupted speech ending, not
 * a narration transition. Mid-sentence `--` in non-dash narration paragraphs is
 * never touched.
 */
function extractDashParagraph(
  text: string,
  paraStart: number,
  paraEnd: number,
  paragraph: number,
): DialogueSpan[] {
  let lead = paraStart
  while (lead < paraEnd && (text[lead] === ' ' || text[lead] === '\t')) lead++
  const openLen = dashTokenLength(text, lead, paraEnd, true)
  if (openLen === 0) return []
  const openedWithAscii = openLen >= 2

  // Trim trailing whitespace from paragraph bounds.
  let trimEnd = paraEnd
  while (trimEnd > lead && /\s/.test(text[trimEnd - 1])) trimEnd--

  // Find interior transition dashes.
  // - Exiting speech → narration: whitespace before dash, and non-whitespace after it.
  // - Exiting narration → resumed speech: whitespace before dash OR dash followed by
  //   punctuation/whitespace.
  const cuts: Array<{ dashAt: number; afterDash: number }> = []
  let inSpeech = true
  for (let i = lead + openLen; i < trimEnd; ) {
    const len = dashTokenLength(text, i, trimEnd, openedWithAscii)
    if (len === 0) { i++; continue }
    // A dash at the very end (e.g. interrupted speech `— Mas eu pensei—`) is not a separator.
    if (i + len >= trimEnd) break

    const prevSpace = text[i - 1] === ' ' || text[i - 1] === '\t'
    const nextChar = text[i + len]
    const nextSpace = nextChar === ' ' || nextChar === '\t'
    const nextPunct = /[.,;:!?¡¿]/.test(nextChar)

    if (inSpeech) {
      if (prevSpace) {
        cuts.push({ dashAt: i, afterDash: i + len })
        inSpeech = false
      }
    } else {
      if (prevSpace || nextSpace || nextPunct) {
        cuts.push({ dashAt: i, afterDash: i + len })
        inSpeech = true
      }
    }
    i += len
  }

  const out: DialogueSpan[] = []
  const segCount = cuts.length + 1
  for (let s = 0; s < segCount; s += 2) {
    const rawStart = s === 0 ? lead : cuts[s - 1].afterDash
    const rawEnd = s < cuts.length ? cuts[s].dashAt : trimEnd

    let segStart = rawStart
    let segEnd = rawEnd
    while (segStart < segEnd && /\s/.test(text[segStart])) segStart++
    while (segEnd > segStart && /\s/.test(text[segEnd - 1])) segEnd--

    let spoken = text.slice(segStart, segEnd)
    if (s === 0) {
      spoken = spoken.replace(/^(?:[—–―]+|--+)\s*/, '').trim()
    } else {
      spoken = spoken.replace(/^[,;.]+\s*/, '').trim()
    }

    if (HAS_WORD.test(spoken)) {
      out.push({
        start: segStart,
        end: segEnd,
        spoken,
        paragraph,
        style: 'dash',
        continuesToNext: false,
      })
    }
  }
  return out
}

const BRACKET_PAIRS = [
  { open: '「', close: new Set(['」']) },
  { open: '『', close: new Set(['』']) },
] as const

const GUILLEMET_STANDARD = [{ open: '«', close: new Set(['»']) }] as const
const GUILLEMET_REVERSED = [{ open: '»', close: new Set(['«']) }] as const

function extractGuillemets(
  text: string,
  paraStart: number,
  paraEnd: number,
  paragraph: number,
): DialogueSpan[] {
  const slice = text.slice(paraStart, paraEnd)
  const left = slice.indexOf('«')
  const right = slice.indexOf('»')
  if (left < 0 && right < 0) return []
  // German/Danish/Czech reverse guillemets open with » and close with «.
  const pairs = right >= 0 && (left < 0 || right < left) ? GUILLEMET_REVERSED : GUILLEMET_STANDARD
  return extractPaired(text, paraStart, paraEnd, paragraph, 'guillemets', pairs)
}

function extractFromParagraph(
  plain: PlainScene,
  paragraph: number,
  style: DialogueStyle,
  allowSingleQuotes: boolean,
): DialogueSpan[] {
  const para = plain.paragraphs[paragraph]
  if (!para || para.verse) return []
  const start = para.start
  const end = paragraphEnd(plain, paragraph)
  if (end <= start) return []

  if (style === 'brackets') {
    return extractPaired(plain.text, start, end, paragraph, 'brackets', BRACKET_PAIRS)
  }
  if (style === 'guillemets') {
    return extractGuillemets(plain.text, start, end, paragraph)
  }
  if (style === 'dash') {
    return extractDashParagraph(plain.text, start, end, paragraph)
  }
  if (style === 'quotes') {
    return extractQuotesFromParagraph(plain.text, start, end, paragraph, allowSingleQuotes).spans
  }

  // `auto`: check unambiguous markers first, then quotation dashes, then quotes.
  const brackets = extractPaired(plain.text, start, end, paragraph, 'brackets', BRACKET_PAIRS)
  if (brackets.length > 0) return brackets

  const dash = extractDashParagraph(plain.text, start, end, paragraph)
  if (dash.length > 0) return dash

  const guillemets = extractGuillemets(plain.text, start, end, paragraph)
  if (guillemets.length > 0) return guillemets

  return extractQuotesFromParagraph(plain.text, start, end, paragraph, allowSingleQuotes).spans
}

/**
 * Determine whether single quotes (`‘…’` / `'…'`) are used as the outer
 * quotation delimiter in this scene.
 *
 * Scanning with single quotes enabled first lets outer UK single quotes absorb
 * nested double quotes (`‘He said "hello" to me,’`), so nested double quotes
 * never trick the detector into hiding UK dialogue. Conversely, in a
 * double-quoted scene (`“Hello,” she said.`), `usedDouble > 0 && usedSingle === 0`
 * keeps standalone single quotes/contractions out of narration paragraphs.
 */
function sceneUsesOuterSingleQuotes(plain: PlainScene, style: DialogueStyle): boolean {
  if (style !== 'auto' && style !== 'quotes') return false
  let singleOuter = 0
  let doubleOuter = 0
  for (let p = 0; p < plain.paragraphs.length; p++) {
    const para = plain.paragraphs[p]
    if (!para || para.verse) continue
    const start = para.start
    const end = paragraphEnd(plain, p)
    if (end <= start) continue
    const res = extractQuotesFromParagraph(plain.text, start, end, p, true)
    if (res.usedSingle) singleOuter++
    if (res.usedDouble) doubleOuter++
  }
  return singleOuter > 0 && singleOuter >= doubleOuter
}

/**
 * Extract all spoken dialogue spans from a `PlainScene` (or raw scene prose).
 */
export function extractDialogueSpans(
  input: PlainScene | string,
  style: DialogueStyle = 'auto',
): DialogueSpan[] {
  const plain = typeof input === 'string' ? plainScene(input) : input
  if (plain.paragraphs.length === 0) return []

  const allowSingle = sceneUsesOuterSingleQuotes(plain, style)
  const out: DialogueSpan[] = []
  for (let p = 0; p < plain.paragraphs.length; p++) {
    out.push(...extractFromParagraph(plain, p, style, allowSingle))
  }
  return out
}

/** Human-readable labels for the dialogue style selector in World Settings. */
export const DIALOGUE_STYLE_OPTIONS: ReadonlyArray<{ value: DialogueStyle; label: string; example: string }> = [
  { value: 'auto', label: 'Automatic', example: 'Detects quotes, dashes, guillemets, and brackets' },
  { value: 'quotes', label: 'Quotation marks', example: '“…”  "…"  „…“  ‘…’' },
  { value: 'dash', label: 'Quotation dashes', example: '— Não vou — disse João.  /  --Ainda teem...' },
  { value: 'guillemets', label: 'Guillemets', example: '« … »  » … «' },
  { value: 'brackets', label: 'Corner brackets', example: '「 … 」  『 … 』' },
]
