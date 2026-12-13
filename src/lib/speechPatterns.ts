import type { Character } from '@/types'
import { allNames } from '@/lib/characterNames'
import type { SpeechTurn } from '@/lib/speech'

/**
 * Self-relative, language-agnostic speech pattern analysis.
 *
 * Every metric is computed strictly against the book's own cast — no English
 * stopword lists, no English corpus baseline, and no language-specific rules.
 * Word and sentence boundaries use `Intl.Segmenter` so CJK, Cyrillic, Arabic,
 * and accented Latin scripts all work out of the box.
 */

export interface DistinctiveWord {
  word: string
  count: number
  /** How many times more often this speaker uses the word compared to the rest of the cast. */
  lift: number
}

export interface SimilarSpeaker {
  characterId: string
  sharedScenes: number
  /** 0–1 similarity score across turn length, sentence length, and punctuation cadence. */
  similarity: number
}

export interface CharacterSpeechProfile {
  characterId: string
  lineCount: number
  wordCount: number
  wordsPerTurn: number
  wordsPerSentence: number
  /** Fraction of spoken turns containing a question mark (`?`, `？`, `¿`). */
  questionShare: number
  /** Fraction of spoken turns containing an exclamation mark (`!`, `！`, `¡`). */
  exclamationShare: number
  /** Fraction of spoken turns ending in an ellipsis or dash (`…`, `...`, `—`, `–`). */
  interruptionShare: number
  /** Share (0–1) of all attributed spoken words in scenes where this character speaks. */
  sceneShare: number
  /** Words this speaker uses disproportionately compared to the rest of the cast. */
  distinctiveWords: DistinctiveWord[]
  /** Co-scene speakers with a notably similar spoken rhythm (only when both have ≥ 150 words). */
  similarSpeakers: SimilarSpeaker[]
}

export interface CastSpeechAverages {
  speakers: number
  wordsPerTurn: number
  wordsPerSentence: number
  questionShare: number
  exclamationShare: number
}

export interface BookSpeechPatterns {
  byCharacter: Map<string, CharacterSpeechProfile>
  castAverage: CastSpeechAverages
}

const HAS_LETTER_OR_NUM = /[\p{L}\p{N}]/u
const PURE_NUMBER = /^\p{N}+$/u
const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const QUESTION_MARK = /[?？¿]/
const EXCLAMATION_MARK = /[!！¡]/
const TRAILING_INTERRUPTION = /(?:…|\.\.\.|[—–―])\s*$/

const FALLBACK_WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu
const FALLBACK_SENTENCE = /[^.!?。！？…]+[.!?。！？…]*/gu

type WordSegmenter = { segment(input: string): Iterable<{ segment: string; isWordLike?: boolean }> }
type SentenceSegmenter = { segment(input: string): Iterable<{ segment: string }> }

let wordSegmenter: WordSegmenter | null | undefined
let sentenceSegmenter: SentenceSegmenter | null | undefined

function getWordSegmenter(): WordSegmenter | null {
  if (wordSegmenter !== undefined) return wordSegmenter
  try {
    const IntlAny = Intl as unknown as { Segmenter?: new (loc?: string, opts?: { granularity: string }) => WordSegmenter }
    wordSegmenter = IntlAny.Segmenter ? new IntlAny.Segmenter(undefined, { granularity: 'word' }) : null
  } catch {
    wordSegmenter = null
  }
  return wordSegmenter
}

function getSentenceSegmenter(): SentenceSegmenter | null {
  if (sentenceSegmenter !== undefined) return sentenceSegmenter
  try {
    const IntlAny = Intl as unknown as { Segmenter?: new (loc?: string, opts?: { granularity: string }) => SentenceSegmenter }
    sentenceSegmenter = IntlAny.Segmenter ? new IntlAny.Segmenter(undefined, { granularity: 'sentence' }) : null
  } catch {
    sentenceSegmenter = null
  }
  return sentenceSegmenter
}

/** Language-agnostic word tokenization using `Intl.Segmenter` with Unicode regex fallback. */
export function segmentWords(text: string): string[] {
  const seg = getWordSegmenter()
  if (seg) {
    const out: string[] = []
    for (const part of seg.segment(text)) {
      if (part.isWordLike) out.push(part.segment)
    }
    return out
  }
  return text.match(FALLBACK_WORD) ?? []
}

/** Language-agnostic sentence segmentation using `Intl.Segmenter` with punctuation fallback. */
export function segmentSentences(text: string): string[] {
  const seg = getSentenceSegmenter()
  if (seg) {
    const out: string[] = []
    for (const part of seg.segment(text)) {
      const trimmed = part.segment.trim()
      if (trimmed && HAS_LETTER_OR_NUM.test(trimmed)) out.push(trimmed)
    }
    return out
  }
  return (text.match(FALLBACK_SENTENCE) ?? [])
    .map((s) => s.trim())
    .filter((s) => HAS_LETTER_OR_NUM.test(s))
}

function normalizeWordKey(word: string): string {
  return word.toLowerCase().replace(/['’]s$/, '')
}

/** Collect every word appearing in any cast member's names/aliases so addressing people isn't flagged as a verbal tic. */
function castNameWords(characters: readonly Character[]): Set<string> {
  const out = new Set<string>()
  for (const ch of characters) {
    for (const name of allNames(ch)) {
      for (const w of segmentWords(name)) {
        const k = normalizeWordKey(w)
        if (k) out.add(k)
      }
    }
  }
  return out
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

/** Minimum spoken words each character must have before flagging similar rhythm. */
const SIMILARITY_MIN_WORDS = 150
/** Minimum cadence similarity (0–1) to surface a similar-rhythm note. */
const SIMILARITY_THRESHOLD = 0.88
/** Minimum occurrences of a word by a speaker to consider it a distinctive habit. */
const DISTINCTIVE_MIN_COUNT = 3
/** Minimum lift over the rest of the cast to qualify as distinctive. */
const DISTINCTIVE_MIN_LIFT = 2.0
/** Maximum number of distinctive words returned per speaker. */
const DISTINCTIVE_MAX = 5

/**
 * Compute self-relative speech patterns for every character who speaks in `turns`.
 */
export function computeBookSpeechPatterns(
  turns: readonly SpeechTurn[],
  characters: readonly Character[],
): BookSpeechPatterns {
  const nameWords = castNameWords(characters)

  interface Accum {
    lineCount: number
    wordCount: number
    sentenceCount: number
    questions: number
    exclamations: number
    interruptions: number
    scenes: Set<string>
    words: Map<string, number>
  }

  const byChar = new Map<string, Accum>()
  const sceneAttributedWords = new Map<string, number>()
  const globalWordCounts = new Map<string, number>()
  let globalAttributedWords = 0

  for (const turn of turns) {
    if (turn.excluded || !turn.speakerId) continue
    const words = segmentWords(turn.spoken)
    if (words.length === 0) continue
    const sentences = segmentSentences(turn.spoken)

    let acc = byChar.get(turn.speakerId)
    if (!acc) {
      acc = {
        lineCount: 0,
        wordCount: 0,
        sentenceCount: 0,
        questions: 0,
        exclamations: 0,
        interruptions: 0,
        scenes: new Set(),
        words: new Map(),
      }
      byChar.set(turn.speakerId, acc)
    }

    acc.lineCount++
    acc.wordCount += words.length
    acc.sentenceCount += Math.max(1, sentences.length)
    if (QUESTION_MARK.test(turn.spoken)) acc.questions++
    if (EXCLAMATION_MARK.test(turn.spoken)) acc.exclamations++
    if (TRAILING_INTERRUPTION.test(turn.spoken)) acc.interruptions++
    acc.scenes.add(turn.eventId)

    sceneAttributedWords.set(turn.eventId, (sceneAttributedWords.get(turn.eventId) ?? 0) + words.length)
    globalAttributedWords += words.length

    for (const raw of words) {
      if (PURE_NUMBER.test(raw)) continue
      const key = normalizeWordKey(raw)
      if (!key) continue
      // Skip 1-letter Latin/Cyrillic fragments (`a`, `I`, `e`, `o`, `y`), but keep CJK ideographs.
      if (key.length < 2 && !CJK_CHAR.test(key)) continue
      acc.words.set(key, (acc.words.get(key) ?? 0) + 1)
      globalWordCounts.set(key, (globalWordCounts.get(key) ?? 0) + 1)
    }
  }

  // First pass: build base profiles + distinctive words.
  const profiles = new Map<string, CharacterSpeechProfile>()
  for (const [characterId, acc] of byChar) {
    let sceneWordsTotal = 0
    for (const sc of acc.scenes) sceneWordsTotal += sceneAttributedWords.get(sc) ?? 0

    const otherWords = globalAttributedWords - acc.wordCount
    const distinctiveWords: DistinctiveWord[] = []
    if (acc.wordCount >= 20 && otherWords >= 20) {
      const scored: Array<DistinctiveWord & { score: number }> = []
      for (const [word, count] of acc.words) {
        if (count < DISTINCTIVE_MIN_COUNT) continue
        if (nameWords.has(word)) continue
        const otherCount = (globalWordCounts.get(word) ?? count) - count
        // Symmetric Laplace smoothing keeps lift = 1.0 when both sides use a
        // word at the same rate (even on short samples) while preventing /0.
        const myRate = (count + 0.5) / (acc.wordCount + 25)
        const otherRate = (otherCount + 0.5) / (otherWords + 25)
        const lift = myRate / otherRate
        if (lift >= DISTINCTIVE_MIN_LIFT) {
          scored.push({
            word,
            count,
            lift: round1(lift),
            score: lift * Math.log2(count + 1),
          })
        }
      }
      scored.sort((a, b) => b.score - a.score || b.count - a.count || a.word.localeCompare(b.word))
      for (const item of scored.slice(0, DISTINCTIVE_MAX)) {
        distinctiveWords.push({ word: item.word, count: item.count, lift: item.lift })
      }
    }

    profiles.set(characterId, {
      characterId,
      lineCount: acc.lineCount,
      wordCount: acc.wordCount,
      wordsPerTurn: round1(acc.wordCount / acc.lineCount),
      wordsPerSentence: round1(acc.wordCount / Math.max(1, acc.sentenceCount)),
      questionShare: acc.questions / acc.lineCount,
      exclamationShare: acc.exclamations / acc.lineCount,
      interruptionShare: acc.interruptions / acc.lineCount,
      sceneShare: sceneWordsTotal > 0 ? acc.wordCount / sceneWordsTotal : 0,
      distinctiveWords,
      similarSpeakers: [],
    })
  }

  // Second pass: co-scene cadence similarity between substantial speakers.
  const eligible = [...profiles.values()].filter((p) => p.wordCount >= SIMILARITY_MIN_WORDS)
  for (let i = 0; i < eligible.length; i++) {
    const a = eligible[i]
    const scenesA = byChar.get(a.characterId)!.scenes
    for (let j = i + 1; j < eligible.length; j++) {
      const b = eligible[j]
      const scenesB = byChar.get(b.characterId)!.scenes
      let sharedScenes = 0
      for (const sc of scenesA) if (scenesB.has(sc)) sharedScenes++
      if (sharedScenes === 0) continue

      const dTurn = Math.abs(a.wordsPerTurn - b.wordsPerTurn) / 25
      const dSent = Math.abs(a.wordsPerSentence - b.wordsPerSentence) / 20
      const dQ = Math.abs(a.questionShare - b.questionShare)
      const dE = Math.abs(a.exclamationShare - b.exclamationShare)
      const dI = Math.abs(a.interruptionShare - b.interruptionShare)
      const dist = Math.sqrt((dTurn * dTurn + dSent * dSent + dQ * dQ + dE * dE + dI * dI) / 5)
      const similarity = Math.max(0, 1 - dist)
      if (similarity >= SIMILARITY_THRESHOLD) {
        const rounded = Math.round(similarity * 100) / 100
        a.similarSpeakers.push({ characterId: b.characterId, sharedScenes, similarity: rounded })
        b.similarSpeakers.push({ characterId: a.characterId, sharedScenes, similarity: rounded })
      }
    }
  }
  for (const p of profiles.values()) {
    p.similarSpeakers.sort((a, b) => b.similarity - a.similarity || b.sharedScenes - a.sharedScenes)
    if (p.similarSpeakers.length > 2) p.similarSpeakers.length = 2
  }

  // Cast-wide averages across all attributed speakers.
  const allProfiles = [...profiles.values()]
  const count = allProfiles.length
  const castAverage: CastSpeechAverages = count === 0
    ? { speakers: 0, wordsPerTurn: 0, wordsPerSentence: 0, questionShare: 0, exclamationShare: 0 }
    : {
      speakers: count,
      wordsPerTurn: round1(allProfiles.reduce((s, p) => s + p.wordsPerTurn, 0) / count),
      wordsPerSentence: round1(allProfiles.reduce((s, p) => s + p.wordsPerSentence, 0) / count),
      questionShare: allProfiles.reduce((s, p) => s + p.questionShare, 0) / count,
      exclamationShare: allProfiles.reduce((s, p) => s + p.exclamationShare, 0) / count,
    }

  return { byCharacter: profiles, castAverage }
}
