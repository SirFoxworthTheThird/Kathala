import type { Character, DialogueStyle, SpeechPin, WorldEvent } from '@/types'
import { allNames } from '@/lib/characterNames'
import { extractDialogueSpans, type DialogueSpan } from '@/lib/dialogue'
import { placeNote } from '@/lib/noteAnchor'
import { plainScene, type PlainScene } from '@/lib/proseChecks/text'

/**
 * Cast-first, language-agnostic speaker attribution.
 *
 * Uses Kathala's scene cast (`involvedCharacterIds ∪ remoteCharacterIds`),
 * character names/aliases, and structural discourse signals (clause-adjacent
 * narration, explicit colon-introduced beats, multi-paragraph continuation,
 * two-person turn-taking) without relying on English dialogue verbs or
 * dictionaries.
 *
 * Precision is preferred over guessing: when a line has no direct clause-local
 * speaker signal (for example, pronoun-only tags in a 3+ person room), it stays
 * `unattributed` rather than risking a wrong name in **Speech patterns**.
 *
 * Explicit writer pins (`WorldEvent.speechPins`) anchored via `noteAnchor.ts`
 * always take precedence over automatic inference.
 */

export type AttributionSource =
  | 'pinned'
  | 'named'
  | 'continuation'
  | 'beat'
  | 'alternation'
  | 'unattributed'

export interface SpeechTurn {
  /** Stable key within the scene: `${eventId}:${paragraph}:${start}` */
  key: string
  eventId: string
  paragraph: number
  /** Inclusive start of the first spoken span in `plain.text`. */
  start: number
  /** Exclusive end of the last spoken span in `plain.text`. */
  end: number
  /** Every spoken span belonging to this turn (e.g. split around a mid-sentence tag). */
  spans: Array<{ start: number; end: number }>
  /** Combined spoken text of this turn. */
  spoken: string
  /** Resolved speaker character ID, or null if unattributed / excluded. */
  speakerId: string | null
  /** How the speaker was determined. */
  source: AttributionSource
  /** Present when a manual `SpeechPin` matched this turn. */
  pinId?: string
  /** True when the writer explicitly pinned this span as non-dialogue (`speakerId: null`). */
  excluded?: boolean
  /** True when the turn ended with an unclosed quote continuing into the next paragraph. */
  continuesToNext: boolean
}

export interface SceneSpeech {
  eventId: string
  plain: PlainScene
  /** Every extracted turn, including spans pinned as non-dialogue. */
  allTurns: SpeechTurn[]
  /** Active spoken turns (excluding spans pinned as non-dialogue). */
  turns: SpeechTurn[]
}

/** Multilingual honorifics, titles, articles, and descriptors excluded from standalone single-word name matching. */
const NON_NAME_PARTS = new Set([
  'mr', 'mrs', 'ms', 'miss', 'dr', 'st', 'sr', 'snr', 'sra', 'snra', 'srta', 'dra',
  'dom', 'dona', 'don', 'doña', 'dña', 'mme', 'mlle', 'monsieur', 'madame', 'mademoiselle',
  'senhor', 'senhora', 'señor', 'señora', 'señorita',
  'herr', 'frau', 'fräulein', 'frl', 'hrn', 'signor', 'signora', 'signorina', 'sig', 'sigg', 'sgr',
  'dott', 'dottore', 'dottoressa', 'avv', 'ing', 'lic', 'mgr', 'dhr', 'mevr', 'mej', 'mevrouw', 'mijnheer', 'meneer',
  'hra', 'rva', 'nti', 'sta', 'sto', 'ste', 'messrs', 'mons', 'mdme', 'exmo', 'exma', 'ilmo', 'ilma',
  'sir', 'lady', 'lord', 'king', 'queen', 'prince', 'princess',
  'duke', 'duchess', 'duc', 'count', 'countess', 'comte', 'comtesse', 'conde', 'condessa',
  'baron', 'baroness', 'marquis', 'marquise', 'viscount', 'earl',
  'captain', 'capt', 'capitaine', 'general', 'gen', 'général', 'gral', 'colonel', 'col',
  'major', 'maj', 'lieutenant', 'lt', 'lieut', 'leutnant', 'sergeant', 'sgt', 'serg', 'sergent',
  'adm', 'cmdr', 'cpl', 'pvt', 'tte', 'brig', 'oberst', 'kapitän',
  'professor', 'prof', 'professeur', 'doctor', 'doutor', 'doutora', 'docteur', 'doktor',
  'abbé', 'abb', 'padre', 'frei', 'maestro', 'rev', 'hon', 'esq', 'ksiądz',
  'father', 'mother', 'brother', 'sister', 'uncle', 'aunt',
  'master', 'mistress', 'inspector', 'insp', 'detective', 'det', 'supt', 'judge',
  'president', 'pres', 'governor', 'gov', 'chief', 'sen', 'rep', 'arq',
  'pani', 'panna', 'проф', 'акад', 'полк', 'лейт', 'свящ', 'тов', 'доктор', 'господин', 'госпожа',
  'the', 'and', 'for', 'from', 'with', 'van', 'von', 'del', 'dos', 'das', 'der', 'die', 'les', 'des', 'los', 'las',
  'first', 'second', 'third', 'old', 'young', 'little', 'great', 'big', 'good', 'poor', 'dear',
  'two', 'three', 'four', 'five', 'man', 'men', 'woman', 'women', 'boy', 'girl', 'child', 'people',
])

/**
 * Unambiguous multilingual title/honorific abbreviations that may appear in
 * lowercase (e.g. Portuguese `o sr. Silva`, `o snr. Maia`, `o dr. Guedes`) or
 * contain vowels (not caught by the consonant-only contraction rule).
 * Kept free of ordinary words that commonly end a sentence in prose.
 */
const CASE_INSENSITIVE_TITLE_ABBRS = new Set([
  // English / international
  'mr', 'mrs', 'ms', 'dr', 'st', 'prof', 'capt', 'cmdr', 'sgt', 'cpl', 'pvt',
  'esq', 'insp', 'supt', 'messrs', 'lieut', 'brig', 'serg',
  // Portuguese / Spanish
  'sr', 'snr', 'sra', 'snra', 'srta', 'dra', 'dña', 'sta', 'sto', 'ste',
  'exmo', 'exma', 'ilmo', 'ilma', 'gral', 'tte', 'arq', 'lic', 'ud', 'uds',
  // French
  'mme', 'mlle', 'mm', 'mdme', 'mons', 'mgr', 'cdt',
  // Italian
  'sig', 'sigg', 'sgr', 'dott', 'avv', 'cav', 'comm',
  // German / Dutch / Nordic / Finnish / Slavic
  'hr', 'hrn', 'fr', 'frl', 'dhr', 'mevr', 'mej', 'mw',
  'hra', 'rva', 'nti', 'frk', 'ks', 'inž', 'mudr', 'judr',
  // Cyrillic / Greek
  'проф', 'акад', 'полк', 'лейт', 'свящ', 'тов', 'δρ', 'καθ', 'κα',
])

/**
 * Title abbreviations treated as abbreviations only when capitalized, because
 * their lowercase spelling collides with ordinary prose words (`cap.`, `col.`,
 * `gen.`, `rev.`, `hon.`, `doc.`, `ex.`, `ing.`, etc.).
 */
const CAPITALIZED_TITLE_ABBRS = new Set([
  'col', 'gen', 'maj', 'adm', 'rev', 'hon', 'det', 'doc', 'dir',
  'gov', 'sen', 'rep', 'pres', 'ing', 'cap', 'abb', 'ex', 'mag', 'cand', 'fru',
  'ген', 'кап',
])

/** Leading articles that mark an epithet (`"The Bloofer Lady"`, `"The Count"`) rather than a personal name to split. */
const LEADING_ARTICLE = /^(?:the|a|an|o|os|as|el|la|los|las|le|les|der|die|das|il|lo|gli)\s+/iu

const CJK_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const HAS_UPPER = /\p{Lu}/u
const HAS_WORD = /[\p{L}\p{N}]/u
const SENTENCE_END = /[.!?。！？]/
const COLON_INTRO = /[:：]\s*(?:--|—|–|―)?\s*$/
const VOWEL_RE = /[aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüýÿāăąēĕėęěĩīĭįıōŏőœũūŭůűųơưαεηιουωάέήίόύώϊϋΐΰаеёиоуыэюяіїєў]/iu
const UPPER_START_RE = /^\p{Lu}/u
const TITLE_CASE_SHORT_RE = /^\p{Lu}\p{Ll}{1,4}$/u
const LOWER_OR_ORDINAL_RE = /^[\p{Ll}\p{Lo}]/u
const SINGLE_LETTER_RE = /^\p{L}$/u
const TRAILING_TOKEN_RE = /(?:^|[^\p{L}\p{N}])(\p{L}+)$/u
/** Lowercase nobiliary particles that follow a short Title-Case title abbreviation (`Mev. van Dijk`, `Bar. von Weber`, `Vte. de Villefort`). */
const NOBILIARY_PARTICLE_RE = /^(?:de|da|do|dos|das|del|della|dello|degli|delle|di|du|des|van|von|der|den|ten|ter|op|la|le|el|al|af|av|zu|zum|zur)(?:\s+(?:\p{Lu}|$)|\s*$)/u

interface NamePattern {
  characterId: string
  regex: RegExp
  length: number
  /** Off-cast full name that claims its span so a shorter in-cast surname cannot steal it. */
  blocker?: boolean
}

interface CompiledNameEntry {
  clean: string
  source: string
  flags: string
  regex: RegExp
  length: number
  isCjk: boolean
  foldedTokens: string[]
}

interface PreparedBookContext {
  knownNameTokens: ReadonlySet<string>
  compiledByRaw: Map<string, CompiledNameEntry>
  namesByCharId: Map<string, string[]>
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function foldPart(s: string): string {
  return s.replace(/\.+$/, '').trim().toLowerCase()
}

function extractNameParts(full: string): string[] {
  return full.split(/\s+/).map((p) => p.replace(/^[“"‘']|[”"’'.]+$/g, '').trim()).filter(Boolean)
}

/**
 * Language-agnostic check for whether `token` is a title/honorific abbreviation:
 * - Any known multilingual title abbreviation (case-insensitive for unambiguous
 *   forms like `sr`, `snr`, `mr`, `dott`, `mme`; capitalized-only for forms
 *   that collide with ordinary words like `Col`, `Gen`, `Rev`, `Hon`, `Cap`), OR
 * - Any Title-Case 2–5 letter consonant-only contraction (`Mr`, `Mrs`, `Dr`,
 *   `Hr`, `Frl`, `Ks`, `Płk`, `Kpt`, `Mjr`, `Св`, `Др`, …), covering
 *   contraction-style title abbreviations in any Latin/Cyrillic/Greek language
 *   without enumerating every language's titles.
 */
function isTitleAbbreviation(token: string, knownNameTokens?: ReadonlySet<string>): boolean {
  if (!token) return false
  const lower = token.toLowerCase()
  if (CASE_INSENSITIVE_TITLE_ABBRS.has(lower)) return true
  if (UPPER_START_RE.test(token)) {
    if (CAPITALIZED_TITLE_ABBRS.has(lower)) return true
    if (TITLE_CASE_SHORT_RE.test(token) && !VOWEL_RE.test(token) && !knownNameTokens?.has(lower)) {
      return true
    }
  }
  return false
}

/**
 * Collect lowercase non-title personal name tokens from `characters` (e.g. `ng`,
 * `anna`, `mary`) so complete character names followed by a full stop (`said Ng. Mary laughed.`,
 * `He met Anna. van Dijk said:`) are never mistaken for consonant-only or short title abbreviations.
 */
function collectCharacterNameTokens(characters: readonly Character[]): Set<string> {
  const out = new Set<string>()
  for (const ch of characters) {
    for (const full of allNames(ch)) {
      const trimmed = full.trim()
      if (!trimmed || LEADING_ARTICLE.test(trimmed)) continue
      const rawTokens = trimmed.split(/\s+/).filter(Boolean)
      for (let i = 0; i < rawTokens.length; i++) {
        const raw = rawTokens[i]
        const isFinal = i === rawTokens.length - 1
        // Period-terminated non-final tokens (`Mr.`, `D.`, `Płk.`, `Ks.`) are abbreviations, not full names.
        if (raw.endsWith('.') && !isFinal) continue
        const clean = raw.replace(/^[“"‘']|[”"’'.]+$/g, '').trim()
        if (!clean || clean.includes('.')) continue
        const lower = clean.toLowerCase()
        if (NON_NAME_PARTS.has(lower) || CASE_INSENSITIVE_TITLE_ABBRS.has(lower)) continue
        if (!isFinal && (SINGLE_LETTER_RE.test(clean) || isTitleAbbreviation(clean))) continue
        out.add(lower)
      }
    }
  }
  return out
}

/**
 * Return true when `text[dotIndex]` (a `.`) is an abbreviation period rather
 * than a sentence-ending full stop, using language-agnostic structural cues
 * plus multilingual title abbreviations.
 */
function isAbbreviationDot(
  text: string,
  dotIndex: number,
  knownNameTokens?: ReadonlySet<string>,
): boolean {
  if (text[dotIndex] !== '.') return false

  const before = text.slice(0, dotIndex)
  const tokenMatch = TRAILING_TOKEN_RE.exec(before)
  if (!tokenMatch) return false
  const token = tokenMatch[1]

  const after = text.slice(dotIndex + 1)
  // Internal abbreviation period immediately followed by a lowercase or ordinal
  // letter with no space (`Sr.ª`, `Dr.ª`, `Eng.º`, `Ex.mo`, `Sig.ra`, `Dott.ssa`, `M.me`).
  if (after.length > 0 && LOWER_OR_ORDINAL_RE.test(after)) return true

  // Short Title-Case abbreviation (not a known character name) followed by whitespace
  // and a lowercase nobiliary particle (`Mev. van Dijk`, `Bar. von Weber`, `Vte. de Villefort`).
  // Rejects lowercase sentence-ending words (`Anna sat. d’Artagnan said:`) and ordinary
  // names (`He met Anna. van Dijk said:`).
  if (
    token.length >= 2
    && token.length <= 4
    && UPPER_START_RE.test(token)
    && !knownNameTokens?.has(token.toLowerCase())
  ) {
    const afterSpace = after.replace(/^\s+/, '')
    if (afterSpace.length > 0 && afterSpace.length < after.length && NOBILIARY_PARTICLE_RE.test(afterSpace)) {
      return true
    }
  }

  // Single-letter initial or title (`D. Afonso`, `M. Morrel`, `A. Silva`, `J. K.`,
  // `p. Kowalski`, `v. s.^a`), excluding English `"I."`, known single-letter character
  // names, and lowercase single vowels (`a.`, `e.`, `é.`, `o.`, `y.`, `я.`) which can end a sentence.
  if (SINGLE_LETTER_RE.test(token)) {
    if (token === 'I' || knownNameTokens?.has(token.toLowerCase())) return false
    if (UPPER_START_RE.test(token)) return true
    return !VOWEL_RE.test(token)
  }

  return isTitleAbbreviation(token, knownNameTokens)
}

/** True when `text` contains a real sentence terminator (ignoring abbreviation dots). */
function hasSentenceBreak(text: string, knownNameTokens?: ReadonlySet<string>): boolean {
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (!SENTENCE_END.test(ch)) continue
    if (ch === '.' && isAbbreviationDot(text, i, knownNameTokens)) continue
    return true
  }
  return false
}

function flexLeadCase(escapedBase: string, rawBase: string): string {
  const first = rawBase[0]
  if (!first) return escapedBase
  const lower = first.toLowerCase()
  const upper = first.toUpperCase()
  if (lower === upper) return escapedBase
  return `[${escapeRegExp(upper)}${escapeRegExp(lower)}]${escapedBase.slice(first.length)}`
}

function buildNameRegex(clean: string): { source: string; flags: string; isCjk: boolean } {
  const isCjk = CJK_SCRIPT.test(clean)
  if (isCjk) {
    return { source: escapeRegExp(clean), flags: 'gu', isCjk }
  }
  // Match cased proper names case-sensitively so `"Long"` / `"March"` / `"The Count"`
  // cannot match lowercase words in narration.
  const caseSensitive = HAS_UPPER.test(clean)
  const flags = caseSensitive ? 'gu' : 'giu'
  const tokens = clean.split(/\s+/).filter(Boolean)

  if (tokens.length <= 1) {
    const escaped = escapeRegExp(clean)
    return { source: `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, flags, isCjk }
  }

  // For multi-word names, allow optional trailing `.` on non-final abbreviated
  // tokens (stored with `.`, single-letter initials, or title abbreviations)
  // and flexible whitespace (`\s+`, covering non-breaking spaces such as
  // `M.\u00A0de\u00A0Villefort`), while keeping ordinary given names exact so
  // `"João Silva"` never bridges `"Disse João. Silva entrou."`.
  const compiledTokens = tokens.map((tok, idx) => {
    const isFinal = idx === tokens.length - 1
    if (isFinal) return escapeRegExp(tok)

    const hadDot = tok.endsWith('.') && tok.length > 1 && !tok.endsWith('..')
    const base = hadDot ? tok.slice(0, -1) : tok
    const isSingleInitial = SINGLE_LETTER_RE.test(base)
    const isAbbr = isTitleAbbreviation(base)

    if (hadDot || isSingleInitial || isAbbr) {
      let piece = escapeRegExp(base)
      if (caseSensitive && base.length >= 2 && CASE_INSENSITIVE_TITLE_ABBRS.has(base.toLowerCase())) {
        piece = flexLeadCase(piece, base)
      }
      return `${piece}\\.?`
    }
    return escapeRegExp(tok)
  })

  const body = compiledTokens.join('\\s+')
  return { source: `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, flags, isCjk }
}

function getCompiledName(raw: string, cache?: Map<string, CompiledNameEntry>): CompiledNameEntry | null {
  const clean = raw.trim()
  if (!clean) return null
  const hit = cache?.get(clean)
  if (hit) return hit
  const { source, flags, isCjk } = buildNameRegex(clean)
  const entry: CompiledNameEntry = {
    clean,
    source,
    flags,
    regex: new RegExp(source, flags),
    length: clean.length,
    isCjk,
    foldedTokens: isCjk ? [] : extractNameParts(clean).map(foldPart).filter(Boolean),
  }
  cache?.set(clean, entry)
  return entry
}

function prepareBookContext(characters: readonly Character[]): PreparedBookContext {
  const knownNameTokens = collectCharacterNameTokens(characters)
  const compiledByRaw = new Map<string, CompiledNameEntry>()
  const namesByCharId = new Map<string, string[]>()
  for (const ch of characters) {
    const names = allNames(ch).filter((n) => n.trim().length > 0)
    namesByCharId.set(ch.id, names)
    for (const n of names) getCompiledName(n, compiledByRaw)
  }
  return { knownNameTokens, compiledByRaw, namesByCharId }
}

/**
 * Compile boundary-safe matchers for the candidate characters.
 *
 * - Full names and aliases always match; capitalized proper names match
 *   case-sensitively so names like `"March"`, `"Long"`, or `"The Count"` never
 *   match lowercase prose words (`march`, `long`, `the`).
 * - Single-word parts (e.g. `"João"` from `"João Silva"`, `"Dantès"` from
 *   `"Edmond Dantès"`) are extracted only from personal names (never from
 *   article-headed epithets like `"The Bloofer Lady"`), and only when they
 *   uniquely identify one character in `candidates` and are not honorifics/articles.
 */
function compileMatchers(
  candidates: readonly Character[],
  offCast: readonly Character[] = [],
  prepared?: PreparedBookContext,
): NamePattern[] {
  const fullByChar = new Map<string, string[]>()
  const partOwners = new Map<string, Set<string>>()

  const isStandalonePartEligible = (part: string): boolean => {
    // Skip internal-dot abbreviations (`Dr.ª`, `Sr.ª`, `Ex.mo`, `Sig.ra`, `Dott.ssa`).
    if (part.includes('.')) return false
    const key = foldPart(part)
    const minLen = CJK_SCRIPT.test(part) ? 2 : 3
    if (key.length < minLen || NON_NAME_PARTS.has(key) || isTitleAbbreviation(part)) return false
    return true
  }

  for (const ch of candidates) {
    const names = prepared?.namesByCharId.get(ch.id) ?? allNames(ch).filter((n) => n.trim().length > 0)
    fullByChar.set(ch.id, names)
    for (const full of names) {
      if (LEADING_ARTICLE.test(full.trim())) continue
      const parts = extractNameParts(full)
      if (parts.length <= 1) continue
      for (const part of parts) {
        if (!isStandalonePartEligible(part)) continue
        const key = foldPart(part)
        let owners = partOwners.get(key)
        if (!owners) { owners = new Set(); partOwners.set(key, owners) }
        owners.add(ch.id)
      }
    }
  }

  const patterns: NamePattern[] = []
  const seen = new Set<string>()
  const inCastTokens = new Set<string>()
  const inCastCjk: string[] = []
  const cache = prepared?.compiledByRaw

  const add = (characterId: string, raw: string, blocker = false): CompiledNameEntry | null => {
    const entry = getCompiledName(raw, cache)
    if (!entry) return null
    const dedupe = `${blocker ? 'B' : characterId}\0${entry.source}\0${entry.flags}`
    if (seen.has(dedupe)) return entry
    seen.add(dedupe)

    patterns.push({ characterId, regex: entry.regex, length: entry.length, blocker })
    if (!blocker) {
      if (entry.isCjk) inCastCjk.push(entry.clean)
      else for (const tok of entry.foldedTokens) inCastTokens.add(tok)
    }
    return entry
  }

  for (const [id, names] of fullByChar) {
    for (const n of names) add(id, n)
  }
  // Add unique single-word parts only when unambiguous across `candidates`.
  for (const ch of candidates) {
    for (const full of fullByChar.get(ch.id) ?? []) {
      if (LEADING_ARTICLE.test(full.trim())) continue
      const parts = extractNameParts(full)
      if (parts.length <= 1) continue
      for (const part of parts) {
        if (!isStandalonePartEligible(part)) continue
        const owners = partOwners.get(foldPart(part))
        if (owners && owners.size === 1 && owners.has(ch.id)) {
          add(ch.id, part)
        }
      }
    }
  }
  // Register off-cast characters' full names/aliases as span blockers ONLY when
  // they overlap an in-cast token (or CJK substring), so e.g. `"Mrs. Bennet"`
  // (out of cast) blocks in-cast `"Jane Bennet"`'s shorter surname `"Bennet"`
  // without compiling or running dozens of unrelated off-cast regexes per scene.
  for (const ch of offCast) {
    const names = prepared?.namesByCharId.get(ch.id) ?? allNames(ch)
    for (const full of names) {
      const entry = getCompiledName(full, cache)
      if (!entry) continue
      const overlaps = entry.isCjk
        ? inCastCjk.some((c) => entry.clean.includes(c))
        : entry.foldedTokens.some((t) => inCastTokens.has(t))
      if (overlaps) add(ch.id, full, true)
    }
  }

  // Longest matches first so `"Mr. Heathcliff"` claims its span before `"Heathcliff"`,
  // and on equal length in-cast matches win over off-cast blockers.
  return patterns.sort((a, b) => b.length - a.length || Number(Boolean(a.blocker)) - Number(Boolean(b.blocker)))
}

interface Mention {
  characterId: string
  start: number
  end: number
}

function findMentions(
  text: string,
  patterns: readonly NamePattern[],
  baseOffset = 0,
  includeBlockers = false,
): Mention[] {
  if (!text || patterns.length === 0) return []
  const hits: Mention[] = []
  const claimed: Array<[number, number]> = []

  for (const p of patterns) {
    p.regex.lastIndex = 0
    for (const m of text.matchAll(p.regex)) {
      const start = m.index
      const end = start + m[0].length
      if (claimed.some(([a, b]) => start < b && end > a)) continue
      claimed.push([start, end])
      if (!p.blocker || includeBlockers) {
        hits.push({ characterId: p.characterId, start: baseOffset + start, end: baseOffset + end })
      }
    }
  }
  return hits.sort((a, b) => a.start - b.start)
}

function paragraphBounds(plain: PlainScene, index: number): { start: number; end: number } {
  const start = plain.paragraphs[index].start
  const end = index + 1 < plain.paragraphs.length
    ? Math.max(start, plain.paragraphs[index + 1].start - 2)
    : plain.text.length
  return { start, end }
}

/** Non-spoken slices of a paragraph, excluding every dialogue span inside it. */
function narrationSlices(
  plain: PlainScene,
  paragraph: number,
  spans: readonly DialogueSpan[],
): Array<{ start: number; end: number; text: string }> {
  const { start, end } = paragraphBounds(plain, paragraph)
  const sorted = [...spans].sort((a, b) => a.start - b.start)
  const out: Array<{ start: number; end: number; text: string }> = []
  let cursor = start
  for (const s of sorted) {
    if (s.start > cursor) {
      out.push({ start: cursor, end: s.start, text: plain.text.slice(cursor, s.start) })
    }
    cursor = Math.max(cursor, s.end)
  }
  if (cursor < end) {
    out.push({ start: cursor, end, text: plain.text.slice(cursor, end) })
  }
  return out
}

/** The last sentence of a narration stretch (everything after the final `.!?。！？`, ignoring abbreviation dots). */
function trailingSentence(
  text: string,
  knownNameTokens?: ReadonlySet<string>,
): { text: string; offset: number } {
  const trimmed = text.trimEnd()
  let lastBreak = -1
  for (let i = trimmed.length - 1; i >= 0; i--) {
    if (SENTENCE_END.test(trimmed[i]) && i < trimmed.length - 1) {
      if (trimmed[i] === '.' && isAbbreviationDot(trimmed, i, knownNameTokens)) {
        continue
      }
      lastBreak = i
      break
    }
  }
  const offset = lastBreak >= 0 ? lastBreak + 1 : 0
  return { text: trimmed.slice(offset), offset }
}

/**
 * Resolve a speaker from a paragraph's non-spoken narration with high precision:
 *
 * 1. **Direct clause-adjacent tag (`named`):** a single character mentioned
 *    within 55 chars of a spoken span with no sentence break between them,
 *    excluding any trailing `:` sentence that introduces the *next* paragraph.
 * 2. **Same-paragraph leading action beat (`beat`):** ONLY when there is no
 *    trailing narration after the quote and no direct tag, and a short
 *    immediately preceding sentence in the same paragraph names one character
 *    who is not addressed inside the spoken line.
 */
function pickFromNarration(
  plainText: string,
  paraBounds: { start: number; end: number },
  spans: readonly { start: number; end: number }[],
  mentions: readonly Mention[],
  spokenMentionIds: ReadonlySet<string>,
  knownNameTokens?: ReadonlySet<string>,
): { speakerId: string; source: 'named' | 'beat' } | null {
  if (mentions.length === 0) return null

  const lastSpan = spans[spans.length - 1]
  const afterLast = plainText.slice(lastSpan.end, paraBounds.end)
  // A trailing sentence ending in `:` / `:--` introduces the *next* paragraph's speech,
  // not the already-closed quote before it (e.g. `Coming close to Arthur, he said:--`).
  const trailingColonStart = COLON_INTRO.test(afterLast)
    ? lastSpan.end + trailingSentence(afterLast, knownNameTokens).offset
    : Infinity

  const direct = new Set<string>()
  for (const m of mentions) {
    if (m.start >= trailingColonStart) continue
    const isAdjacent = spans.some((s) => {
      if (m.start >= s.end) {
        const between = plainText.slice(s.end, m.start)
        return between.length <= 55 && !hasSentenceBreak(between, knownNameTokens)
      }
      if (m.end <= s.start) {
        const between = plainText.slice(m.end, s.start)
        return between.length <= 55 && !hasSentenceBreak(between, knownNameTokens)
      }
      return false
    })
    if (isAdjacent) direct.add(m.characterId)
  }

  if (direct.size === 1) {
    return { speakerId: [...direct][0], source: 'named' }
  }
  if (direct.size >= 2) return null

  // If the quote already has its own mid-sentence or trailing narration/tag
  // (e.g. `“...,” said she. “...”` or `“...?” I said.`), never reach back across
  // a sentence break to grab an earlier character in the paragraph.
  const firstSpan = spans[0]
  const hasNarrationAfterFirst = (() => {
    let cursor = firstSpan.end
    for (let i = 1; i < spans.length; i++) {
      if (spans[i].start > cursor && HAS_WORD.test(plainText.slice(cursor, spans[i].start))) return true
      cursor = Math.max(cursor, spans[i].end)
    }
    return HAS_WORD.test(plainText.slice(cursor, paraBounds.end))
  })()
  if (hasNarrationAfterFirst) return null

  // Short same-paragraph action beat immediately before the opening quote
  // (e.g. `João fechou a porta. “Não vou.”`).
  const beforeFirst = plainText.slice(paraBounds.start, firstSpan.start)
  if (!HAS_WORD.test(beforeFirst)) return null
  const leadSentence = trailingSentence(beforeFirst, knownNameTokens)
  if (leadSentence.text.trim().length > 90) return null
  const sentenceStart = paraBounds.start + leadSentence.offset
  const beatMentions = mentions.filter((m) => m.start >= sentenceStart && m.end <= firstSpan.start)
  const uniqueBeat = [...new Set(beatMentions.map((m) => m.characterId))]
  if (uniqueBeat.length === 1 && !spokenMentionIds.has(uniqueBeat[0])) {
    return { speakerId: uniqueBeat[0], source: 'beat' }
  }
  return null
}

interface PlacedPin {
  pin: SpeechPin
  from: number
  to: number
}

function resolvePins(
  eventId: string,
  plainText: string,
  pins: readonly SpeechPin[] | undefined,
): PlacedPin[] {
  if (!pins || pins.length === 0) return []
  const scene = [{ eventId, text: plainText }]
  const out: PlacedPin[] = []
  for (const pin of pins) {
    const at = placeNote({ eventId, quote: pin.quote, prefix: pin.prefix, suffix: pin.suffix }, scene)
    if (at && at.eventId === eventId) {
      out.push({ pin, from: at.from, to: at.to })
    }
  }
  return out
}

export interface AttributeSceneInput {
  event: Pick<WorldEvent, 'id' | 'involvedCharacterIds' | 'remoteCharacterIds' | 'speechPins'>
  prose: string
  characters: readonly Character[]
  dialogueStyle?: DialogueStyle
  /** Optional identity mapper (used in Reading Mode when two records merge after a reveal). */
  identityOf?: (characterId: string) => string
}

function attributeSceneSpeechWithContext(
  {
    event,
    prose,
    characters,
    dialogueStyle = 'auto',
    identityOf,
  }: AttributeSceneInput,
  prepared?: PreparedBookContext,
): SceneSpeech {
  const plain = plainScene(prose)
  const spans = extractDialogueSpans(plain, dialogueStyle)
  if (spans.length === 0) {
    return { eventId: event.id, plain, allTurns: [], turns: [] }
  }

  const charById = new Map(characters.map((c) => [c.id, c]))
  const mapId = (id: string) => (identityOf ? identityOf(id) : id)

  // Eligible cast: on-stage + remote characters recorded on this scene.
  // Keep both raw ids and their revealed-identity heads so scenes work whether
  // `characters` is pre-grouped (`useCharacters` in reading mode) or ungrouped.
  const rawCast = [...event.involvedCharacterIds, ...(event.remoteCharacterIds ?? [])]
  const castIds = [...new Set([...rawCast, ...rawCast.map(mapId)])]
  const explicitCast = castIds.map((id) => charById.get(id)).filter((c): c is Character => !!c)

  // Fallback when a scene has no cast recorded yet: allow same-paragraph name
  // matching against on-stage world characters (without enabling 2-person alternation).
  const hasExplicitCast = explicitCast.length > 0
  const matchPool = hasExplicitCast
    ? explicitCast
    : characters.filter((c) => !c.offStage)
  const matchPoolIds = new Set(matchPool.map((c) => mapId(c.id)))
  const offCast = hasExplicitCast
    ? characters.filter((c) => !matchPoolIds.has(mapId(c.id)))
    : []

  const knownNameTokens = prepared?.knownNameTokens ?? collectCharacterNameTokens(characters)
  const matchers = compileMatchers(matchPool, offCast, prepared)
  const placedPins = resolvePins(event.id, plain.text, event.speechPins)

  // Group spans by paragraph.
  const spansByParagraph = new Map<number, DialogueSpan[]>()
  for (const sp of spans) {
    let list = spansByParagraph.get(sp.paragraph)
    if (!list) { list = []; spansByParagraph.set(sp.paragraph, list) }
    list.push(sp)
  }

  interface DraftTurn {
    paragraph: number
    bounds: { start: number; end: number }
    spans: DialogueSpan[]
    narrationMentions: Mention[]
    hasOwnNarration: boolean
  }
  const drafts: DraftTurn[] = []

  const sortedParagraphs = [...spansByParagraph.keys()].sort((a, b) => a - b)
  for (const p of sortedParagraphs) {
    const pSpans = spansByParagraph.get(p)!
    const bounds = paragraphBounds(plain, p)
    const slices = narrationSlices(plain, p, pSpans)
    const hasOwnNarration = slices.some((sl) => HAS_WORD.test(sl.text))
    const sliceMentions = slices.map((sl) => ({
      slice: sl,
      mentions: findMentions(sl.text, matchers, sl.start),
    }))
    const allMentions = sliceMentions.flatMap((x) => x.mentions)
    const uniqueMentioned = new Set(allMentions.map((m) => m.characterId))

    if (pSpans.length === 1 || uniqueMentioned.size <= 1) {
      drafts.push({ paragraph: p, bounds, spans: pSpans, narrationMentions: allMentions, hasOwnNarration })
    } else {
      const perSpan = pSpans.map((sp, idx) => {
        const prevEnd = idx > 0 ? pSpans[idx - 1].end : bounds.start
        const nextStart = idx + 1 < pSpans.length ? pSpans[idx + 1].start : bounds.end
        const local = allMentions.filter((m) => m.start >= prevEnd && m.end <= nextStart)
        const localBounds = { start: prevEnd, end: nextStart }
        return { sp, local, localBounds }
      })
      const distinctLocalSpeakers = new Set(
        perSpan
          .map((x) => pickFromNarration(plain.text, x.localBounds, [x.sp], x.local, new Set(), knownNameTokens)?.speakerId)
          .filter((id): id is string => !!id),
      )
      if (distinctLocalSpeakers.size >= 2) {
        for (const { sp, local, localBounds } of perSpan) {
          const localHasNarration = HAS_WORD.test(plain.text.slice(localBounds.start, sp.start))
            || HAS_WORD.test(plain.text.slice(sp.end, localBounds.end))
          drafts.push({ paragraph: p, bounds: localBounds, spans: [sp], narrationMentions: local, hasOwnNarration: localHasNarration })
        }
      } else {
        drafts.push({ paragraph: p, bounds, spans: pSpans, narrationMentions: allMentions, hasOwnNarration })
      }
    }
  }

  /**
   * Check whether the preceding paragraph ends with an explicit colon speech
   * introduction (`:` / `：` / `:--` / `:—`) naming a single eligible character
   * in its final sentence (e.g. `João encostou-se à porta e disse:`).
   */
  const colonBeatCache = new Map<number, string | null>()
  const precedingColonBeat = (p: number): string | null => {
    if (p < 0 || p >= plain.paragraphs.length) return null
    if (plain.paragraphs[p].verse) return null
    if (colonBeatCache.has(p)) return colonBeatCache.get(p)!

    const { start, end } = paragraphBounds(plain, p)
    // If paragraph `p` had dialogue, inspect only the trailing narration after its last quote.
    const pSpans = spansByParagraph.get(p)
    const sliceStart = pSpans && pSpans.length > 0 ? pSpans[pSpans.length - 1].end : start
    const tail = plain.text.slice(sliceStart, end)
    if (!COLON_INTRO.test(tail)) {
      colonBeatCache.set(p, null)
      return null
    }
    const last = trailingSentence(tail, knownNameTokens)
    const mentions = findMentions(last.text, matchers, sliceStart + last.offset)
    const unique = [...new Set(mentions.map((m) => m.characterId))]
    const result = unique.length === 1 ? unique[0] : null
    colonBeatCache.set(p, result)
    return result
  }

  const narrationParagraphHasNames = (p: number): boolean => {
    if (p < 0 || p >= plain.paragraphs.length || spansByParagraph.has(p) || plain.paragraphs[p].verse) return false
    const { start, end } = paragraphBounds(plain, p)
    // Keep off-cast blocker mentions visible so an intervening narration beat naming
    // an off-cast relative (`Mrs Bennet entered.`) still halts two-person alternation.
    return findMentions(plain.text.slice(start, end), matchers, start, true).length > 0
  }

  const allTurns: SpeechTurn[] = []
  let prevActive: SpeechTurn | null = null
  const uniqueCastIds = [...new Set(explicitCast.map((c) => mapId(c.id)))]
  const twoPersonIds = hasExplicitCast && uniqueCastIds.length === 2
    ? [uniqueCastIds[0], uniqueCastIds[1]] as const
    : null

  for (const draft of drafts) {
    const start = draft.spans[0].start
    const end = draft.spans[draft.spans.length - 1].end
    const spoken = draft.spans.map((s) => s.spoken).join(' ').replace(/\s+/g, ' ').trim()
    const continuesToNext = draft.spans[draft.spans.length - 1].continuesToNext
    const key = `${event.id}:${draft.paragraph}:${start}`
    const turnSpans = draft.spans.map((s) => ({ start: s.start, end: s.end }))

    // 1. Explicit manual pin takes precedence.
    const matchedPin = placedPins.find((pp) => pp.from < end && pp.to > start)
    if (matchedPin) {
      if (matchedPin.pin.speakerId === null) {
        allTurns.push({
          key,
          eventId: event.id,
          paragraph: draft.paragraph,
          start,
          end,
          spans: turnSpans,
          spoken,
          speakerId: null,
          source: 'pinned',
          pinId: matchedPin.pin.id,
          excluded: true,
          continuesToNext,
        })
        continue
      }
      const mapped = mapId(matchedPin.pin.speakerId)
      if (charById.has(matchedPin.pin.speakerId) || charById.has(mapped)) {
        const turn: SpeechTurn = {
          key,
          eventId: event.id,
          paragraph: draft.paragraph,
          start,
          end,
          spans: turnSpans,
          spoken,
          speakerId: mapped,
          source: 'pinned',
          pinId: matchedPin.pin.id,
          continuesToNext,
        }
        allTurns.push(turn)
        prevActive = turn
        continue
      }
    }

    let speakerId: string | null = null
    let source: AttributionSource = 'unattributed'
    const spokenMentionIds = new Set(findMentions(spoken, matchers).map((m) => m.characterId))

    // 2. Multi-paragraph speech continuation (unclosed quote on previous paragraph).
    if (
      prevActive
      && prevActive.continuesToNext
      && prevActive.speakerId
      && draft.paragraph === prevActive.paragraph + 1
    ) {
      speakerId = prevActive.speakerId
      source = 'continuation'
    }

    // 3. Same-paragraph narration match (direct clause-adjacent tag, or short leading beat).
    if (!speakerId) {
      const picked = pickFromNarration(plain.text, draft.bounds, turnSpans, draft.narrationMentions, spokenMentionIds, knownNameTokens)
      if (picked) {
        speakerId = mapId(picked.speakerId)
        source = picked.source
      }
    }

    // 4. Preceding colon-introduced beat — ONLY when this dialogue paragraph has no
    // narration of its own and the previous paragraph explicitly introduced speech with `:`.
    if (!speakerId && !draft.hasOwnNarration) {
      const beat = precedingColonBeat(draft.paragraph - 1)
      if (beat && !spokenMentionIds.has(beat)) {
        speakerId = mapId(beat)
        source = 'beat'
      }
    }

    // 5. Two-person scene turn-taking alternation (only across adjacent dialogue
    // paragraphs or a single unnamed narration beat in between).
    if (
      !speakerId
      && twoPersonIds
      && prevActive?.speakerId
      && (twoPersonIds[0] === prevActive.speakerId || twoPersonIds[1] === prevActive.speakerId)
    ) {
      const gap = draft.paragraph - prevActive.paragraph
      const canAlternate = gap === 1
        || (gap === 2 && !spansByParagraph.has(draft.paragraph - 1) && !narrationParagraphHasNames(draft.paragraph - 1))
      if (canAlternate) {
        speakerId = prevActive.speakerId === twoPersonIds[0] ? twoPersonIds[1] : twoPersonIds[0]
        source = 'alternation'
      }
    }

    const turn: SpeechTurn = {
      key,
      eventId: event.id,
      paragraph: draft.paragraph,
      start,
      end,
      spans: turnSpans,
      spoken,
      speakerId,
      source,
      continuesToNext,
    }
    allTurns.push(turn)
    prevActive = turn
  }

  return {
    eventId: event.id,
    plain,
    allTurns,
    turns: allTurns.filter((t) => !t.excluded),
  }
}

/**
 * Extract and attribute every spoken turn in a single scene.
 */
export function attributeSceneSpeech(input: AttributeSceneInput): SceneSpeech {
  return attributeSceneSpeechWithContext(input)
}

export interface BookSpeechScene {
  event: Pick<WorldEvent, 'id' | 'chapterId' | 'title' | 'sortOrder' | 'involvedCharacterIds' | 'remoteCharacterIds' | 'speechPins'>
  prose: string
}

/**
 * Attribute every written scene in a book, returning a map by `eventId` and a
 * flat ordered list of active turns across the book.
 */
export function attributeBookSpeech(
  scenes: readonly BookSpeechScene[],
  characters: readonly Character[],
  dialogueStyle: DialogueStyle = 'auto',
  identityOf?: (characterId: string) => string,
): { byScene: Map<string, SceneSpeech>; allTurns: SpeechTurn[] } {
  const prepared = prepareBookContext(characters)
  const byScene = new Map<string, SceneSpeech>()
  const allTurns: SpeechTurn[] = []
  for (const s of scenes) {
    if (!s.prose.trim()) continue
    const result = attributeSceneSpeechWithContext(
      {
        event: s.event,
        prose: s.prose,
        characters,
        dialogueStyle,
        identityOf,
      },
      prepared,
    )
    byScene.set(s.event.id, result)
    allTurns.push(...result.turns)
  }
  return { byScene, allTurns }
}
