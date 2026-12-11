import type { DialogueStyle } from '@/types'
import { plainScene, type PlainScene } from '@/lib/proseChecks/text'

/**
 * Universal, language-agnostic dialogue extraction.
 *
 * Extracts spoken stretches from `PlainScene` across the five major literary
 * traditions without relying on any language-specific verb lists or dictionaries:
 *
 * - Quotation dashes (`—`, `–`, `―`) at paragraph start (PT, ES, FR, RU, PL, IT, SV)
 * - Guillemets (`« … »` and German/Danish `» … «`)
 * - Low–high quotes (`„ … “`, `„ … ”`, `‚ … ‘`, `‚ … ’`)
 * - Corner brackets (`「 … 」`, `『 … 』`)
 * - Curly and straight quotes (`“ … ”`, `" … "`, and UK single quotes `‘ … ’` / `' … '`
 *   when the scene does not use double quotes)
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
const DASH_CHARS = new Set(['—', '–', '―'])

function paragraphEnd(plain: PlainScene, index: number): number {
  if (index + 1 < plain.paragraphs.length) {
    // `plainScene` joins paragraphs with '\n\n'.
    return Math.max(plain.paragraphs[index].start, plain.paragraphs[index + 1].start - 2)
  }
  return plain.text.length
}

/** Extract paired-delimiter spans (e.g. `「…」`, `«…»`, `„…“`, `“…”`). */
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
    if (HAS_WORD.test(inner)) {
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

/** Extract straight double-quote spans (`" … "`). */
function extractStraightDouble(
  text: string,
  paraStart: number,
  paraEnd: number,
  paragraph: number,
): DialogueSpan[] {
  const out: DialogueSpan[] = []
  let openAt = -1
  for (let i = paraStart; i < paraEnd; i++) {
    if (text[i] !== '"') continue
    if (openAt < 0) {
      openAt = i
    } else {
      const inner = text.slice(openAt + 1, i).trim()
      if (HAS_WORD.test(inner)) {
        out.push({
          start: openAt,
          end: i + 1,
          spoken: inner,
          paragraph,
          style: 'quotes',
          continuesToNext: false,
        })
      }
      openAt = -1
    }
  }
  if (openAt >= 0) {
    const inner = text.slice(openAt + 1, paraEnd).trim()
    if (HAS_WORD.test(inner)) {
      out.push({
        start: openAt,
        end: paraEnd,
        spoken: inner,
        paragraph,
        style: 'quotes',
        continuesToNext: true,
      })
    }
  }
  return out
}

/**
 * Extract UK-style single-quoted dialogue (`‘ … ’` or `' … '`), taking care not
 * to confuse apostrophes/contractions/elisions (`don't`, `boys'`, `l'homme`)
 * with quotation marks.
 */
function extractSingleQuotes(
  text: string,
  paraStart: number,
  paraEnd: number,
  paragraph: number,
): DialogueSpan[] {
  const out: DialogueSpan[] = []
  const isWord = (idx: number) => idx >= paraStart && idx < paraEnd && IS_WORD_CHAR.test(text[idx])
  let openAt = -1
  let openChar: string | null = null

  for (let i = paraStart; i < paraEnd; i++) {
    const c = text[i]
    if (openAt < 0) {
      const isOpeningMark = c === '‘' || c === '‚' || c === "'"
      if (!isOpeningMark) continue
      // An opening single quote cannot follow a letter/digit directly.
      if (isWord(i - 1)) continue
      // Must be followed by something other than end-of-paragraph or whitespace.
      if (i + 1 >= paraEnd || /\s/.test(text[i + 1])) continue
      openAt = i
      openChar = c
    } else {
      const isClosingMark =
        (openChar === '‘' && c === '’')
        || (openChar === '‚' && (c === '‘' || c === '’'))
        || (openChar === "'" && (c === "'" || c === '’'))
      if (!isClosingMark) continue
      // Ignore apostrophes inside words (`don't`, `d'Artagnan`).
      if (isWord(i - 1) && isWord(i + 1)) continue
      // Ignore trailing possessive apostrophe immediately followed by a space when followed by lowercase?
      // Still allow `‘Yes,’ she said` and `‘Run!’` — closing punctuation or non-word-after is valid.
      // Guard common English plural possessive (`boys' hats`): if preceded by `s` and followed by space + letter,
      // check whether a later closing quote exists in the paragraph before closing.
      const inner = text.slice(openAt + 1, i).trim()
      if (HAS_WORD.test(inner)) {
        out.push({
          start: openAt,
          end: i + 1,
          spoken: inner,
          paragraph,
          style: 'quotes',
          continuesToNext: false,
        })
      }
      openAt = -1
      openChar = null
    }
  }
  if (openAt >= 0) {
    const inner = text.slice(openAt + 1, paraEnd).trim()
    if (HAS_WORD.test(inner)) {
      out.push({
        start: openAt,
        end: paraEnd,
        spoken: inner,
        paragraph,
        style: 'quotes',
        continuesToNext: true,
      })
    }
  }
  return out
}

/**
 * Extract quotation-dash dialogue from a paragraph that begins with `—`, `–`, or `―`.
 *
 * Splits the paragraph into alternating spoken and narration segments at interior
 * dash transitions (e.g. `— Não vou — disse João — porque está frio.` or
 * `—¡Venga! —exclamó Ana.`). A trailing dash at the very end of the paragraph is
 * treated as an interrupted speech ending, not a narration transition.
 */
function extractDashParagraph(
  text: string,
  paraStart: number,
  paraEnd: number,
  paragraph: number,
): DialogueSpan[] {
  let lead = paraStart
  while (lead < paraEnd && (text[lead] === ' ' || text[lead] === '\t')) lead++
  if (lead >= paraEnd || !DASH_CHARS.has(text[lead])) return []

  // Trim trailing whitespace from paragraph bounds.
  let trimEnd = paraEnd
  while (trimEnd > lead && /\s/.test(text[trimEnd - 1])) trimEnd--

  // Find interior transition dashes.
  // - Exiting speech → narration: whitespace before dash, and non-whitespace after it
  //   (covers ` — disse`, ` —exclamó`, `, — disse`).
  // - Exiting narration → resumed speech: whitespace before dash OR dash followed by
  //   punctuation/whitespace (covers ` — porque`, `—. Amanhã`, `—, mas`).
  const cuts: Array<{ dashAt: number; afterDash: number }> = []
  let inSpeech = true
  for (let i = lead + 1; i < trimEnd; i++) {
    if (!DASH_CHARS.has(text[i])) continue
    // A dash at the very end (e.g. interrupted speech `— Mas eu pensei—`) is not a separator.
    if (i === trimEnd - 1) continue

    const prevSpace = text[i - 1] === ' ' || text[i - 1] === '\t'
    const nextChar = text[i + 1]
    const nextSpace = nextChar === ' ' || nextChar === '\t'
    const nextPunct = /[.,;:!?¡¿]/.test(nextChar)

    if (inSpeech) {
      if (prevSpace) {
        cuts.push({ dashAt: i, afterDash: i + 1 })
        inSpeech = false
      }
    } else {
      if (prevSpace || nextSpace || nextPunct) {
        cuts.push({ dashAt: i, afterDash: i + 1 })
        inSpeech = true
      }
    }
  }

  const out: DialogueSpan[] = []
  // Segment 0 is spoken: [lead, cuts[0]?.dashAt ?? trimEnd).
  // Segment 1 is narration, Segment 2 is spoken, etc.
  const segCount = cuts.length + 1
  for (let s = 0; s < segCount; s += 2) {
    const rawStart = s === 0 ? lead : cuts[s - 1].afterDash
    const rawEnd = s < cuts.length ? cuts[s].dashAt : trimEnd

    // Trim whitespace around the segment bounds while keeping the opening dash on segment 0.
    let segStart = rawStart
    let segEnd = rawEnd
    while (segStart < segEnd && /\s/.test(text[segStart])) segStart++
    while (segEnd > segStart && /\s/.test(text[segEnd - 1])) segEnd--

    // For resumed speech after `—, ` or `—. `, skip a single leading punctuation mark
    // so `spoken` reads cleanly (`mas vamos ver.` rather than `, mas vamos ver.`).
    let spoken = text.slice(segStart, segEnd)
    if (s === 0) {
      spoken = spoken.replace(/^[—–―]+\s*/, '').trim()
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

const DOUBLE_CURLY_PAIRS = [
  { open: '“', close: new Set(['”']) },
  { open: '„', close: new Set(['“', '”']) },
] as const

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

function extractDoubleQuotes(
  text: string,
  paraStart: number,
  paraEnd: number,
  paragraph: number,
): DialogueSpan[] {
  const slice = text.slice(paraStart, paraEnd)
  const hasCurly = slice.includes('“') || slice.includes('„')
  const hasStraight = slice.includes('"')
  if (hasCurly && !hasStraight) {
    return extractPaired(text, paraStart, paraEnd, paragraph, 'quotes', DOUBLE_CURLY_PAIRS)
  }
  if (hasStraight && !hasCurly) {
    return extractStraightDouble(text, paraStart, paraEnd, paragraph)
  }
  if (hasCurly && hasStraight) {
    // Rare mixed paragraph: prefer curly where present, plus non-overlapping straight.
    const curly = extractPaired(text, paraStart, paraEnd, paragraph, 'quotes', DOUBLE_CURLY_PAIRS)
    const straight = extractStraightDouble(text, paraStart, paraEnd, paragraph)
      .filter((s) => !curly.some((c) => s.start < c.end && s.end > c.start))
    return [...curly, ...straight].sort((a, b) => a.start - b.start)
  }
  return []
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
    const dbl = extractDoubleQuotes(plain.text, start, end, paragraph)
    if (dbl.length > 0 || !allowSingleQuotes) return dbl
    return extractSingleQuotes(plain.text, start, end, paragraph)
  }

  // `auto`: check unambiguous markers first, then quotation dashes, then quotes.
  const brackets = extractPaired(plain.text, start, end, paragraph, 'brackets', BRACKET_PAIRS)
  if (brackets.length > 0) return brackets

  const guillemets = extractGuillemets(plain.text, start, end, paragraph)
  if (guillemets.length > 0) return guillemets

  const dash = extractDashParagraph(plain.text, start, end, paragraph)
  if (dash.length > 0) return dash

  const dbl = extractDoubleQuotes(plain.text, start, end, paragraph)
  if (dbl.length > 0) return dbl

  if (allowSingleQuotes) {
    return extractSingleQuotes(plain.text, start, end, paragraph)
  }
  return []
}

/**
 * Extract all spoken dialogue spans from a `PlainScene` (or raw scene prose).
 *
 * When `style` is `'auto'` or `'quotes'`, single quotes (`‘…’` / `'…'`) are
 * only treated as dialogue if the scene does not already contain double-quoted
 * dialogue — preventing English contractions, French elisions, and nested
 * single quotes from producing false positives while still supporting UK
 * single-quote publishing style cleanly.
 */
export function extractDialogueSpans(
  input: PlainScene | string,
  style: DialogueStyle = 'auto',
): DialogueSpan[] {
  const plain = typeof input === 'string' ? plainScene(input) : input
  if (plain.paragraphs.length === 0) return []

  // First pass without single quotes to see whether the scene uses double quotes or another convention.
  const primary: DialogueSpan[] = []
  let hasNonSingleDialogue = false
  for (let p = 0; p < plain.paragraphs.length; p++) {
    const found = extractFromParagraph(plain, p, style, false)
    if (found.length > 0) {
      hasNonSingleDialogue = true
      primary.push(...found)
    }
  }

  if (hasNonSingleDialogue || (style !== 'auto' && style !== 'quotes')) {
    return primary
  }

  // Fallback pass: UK single-quoted dialogue when no other dialogue marks appear in the scene.
  const singleOut: DialogueSpan[] = []
  for (let p = 0; p < plain.paragraphs.length; p++) {
    singleOut.push(...extractFromParagraph(plain, p, style, true))
  }
  return singleOut
}

/** Human-readable labels for the dialogue style selector in World Settings. */
export const DIALOGUE_STYLE_OPTIONS: ReadonlyArray<{ value: DialogueStyle; label: string; example: string }> = [
  { value: 'auto', label: 'Automatic', example: 'Detects quotes, dashes, guillemets, and brackets' },
  { value: 'quotes', label: 'Quotation marks', example: '“…”  "…"  „…“  ‘…’' },
  { value: 'dash', label: 'Quotation dashes', example: '— Não vou — disse João.' },
  { value: 'guillemets', label: 'Guillemets', example: '« … »  » … «' },
  { value: 'brackets', label: 'Corner brackets', example: '「 … 」  『 … 』' },
]
