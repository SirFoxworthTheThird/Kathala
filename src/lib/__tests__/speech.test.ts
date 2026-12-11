import { describe, expect, it } from 'vitest'
import type { Character, SpeechPin, WorldEvent } from '@/types'
import { extractDialogueSpans } from '@/lib/dialogue'
import { anchorFrom } from '@/lib/noteAnchor'
import { plainScene } from '@/lib/proseChecks/text'
import { attributeBookSpeech, attributeSceneSpeech } from '@/lib/speech'
import { computeBookSpeechPatterns, segmentWords } from '@/lib/speechPatterns'

function makeChar(id: string, name: string, extra: Partial<Character> = {}): Character {
  return {
    id,
    worldId: 'w1',
    name,
    aliases: [],
    description: '',
    portraitImageId: null,
    tags: [],
    isAlive: true,
    color: null,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }
}

function makeEvent(
  id: string,
  involvedCharacterIds: string[],
  extra: Partial<Pick<WorldEvent, 'remoteCharacterIds' | 'speechPins' | 'chapterId' | 'title' | 'sortOrder'>> = {},
) {
  return {
    id,
    chapterId: extra.chapterId ?? 'ch1',
    title: extra.title ?? 'Scene',
    sortOrder: extra.sortOrder ?? 1,
    involvedCharacterIds,
    remoteCharacterIds: extra.remoteCharacterIds,
    speechPins: extra.speechPins,
  }
}

describe('extractDialogueSpans (multilingual)', () => {
  it('extracts English curly and straight double quotes without tripping on apostrophes', () => {
    const prose = `“Don’t go,” said Anna. “It’s d’Artagnan’s horse.”\n\n"I won't," Bram replied.`
    const spans = extractDialogueSpans(prose)
    expect(spans.map((s) => s.spoken)).toEqual([
      'Don’t go,',
      'It’s d’Artagnan’s horse.',
      "I won't,",
    ])
    expect(spans.every((s) => s.style === 'quotes')).toBe(true)
  })

  it('supports UK single-quote style when a scene uses no double quotes, and ignores nested single quotes when double quotes are present', () => {
    const uk = `‘Not today,’ said Alice.\n\n‘We don’t have time,’ she added.`
    expect(extractDialogueSpans(uk).map((s) => s.spoken)).toEqual([
      'Not today,',
      'We don’t have time,',
    ])

    const nested = `“He called it ‘folly,’ Anna,” Bram said.`
    expect(extractDialogueSpans(nested).map((s) => s.spoken)).toEqual([
      'He called it ‘folly,’ Anna,',
    ])
  })

  it('extracts Portuguese and Spanish quotation-dash dialogue including mid-sentence tags and trailing interruptions', () => {
    const prose = [
      '— Não vou amanhã.',
      '— Não vou — disse João.',
      '— Não vou — disse João — porque está frio.',
      '— Não sei — disse ele —, mas vamos ver.',
      '—¡Venga! —exclamó Ana.',
      '— Mas eu pensei—',
    ].join('\n\n')

    const spans = extractDialogueSpans(prose)
    expect(spans.map((s) => ({ p: s.paragraph, spoken: s.spoken }))).toEqual([
      { p: 0, spoken: 'Não vou amanhã.' },
      { p: 1, spoken: 'Não vou' },
      { p: 2, spoken: 'Não vou' },
      { p: 2, spoken: 'porque está frio.' },
      { p: 3, spoken: 'Não sei' },
      { p: 3, spoken: 'mas vamos ver.' },
      { p: 4, spoken: '¡Venga!' },
      { p: 5, spoken: 'Mas eu pensei—' },
    ])
    expect(spans.every((s) => s.style === 'dash')).toBe(true)
  })

  it('does not confuse mid-sentence narration em-dashes, dividers, or verse blocks with dialogue', () => {
    const prose = [
      'He paused — no, stopped completely — and stared at the door.',
      '— — —',
      '  First line of a song\n  Second line of a song',
    ].join('\n\n')
    expect(extractDialogueSpans(prose)).toEqual([])
  })

  it('extracts French guillemets, German reverse guillemets, German low-high quotes, and Japanese corner brackets', () => {
    expect(extractDialogueSpans('« Bonjour, mon ami », dit-il.').map((s) => s.spoken)).toEqual(['Bonjour, mon ami'])
    expect(extractDialogueSpans('»Komm mit«, sagte Anna.').map((s) => s.spoken)).toEqual(['Komm mit'])
    expect(extractDialogueSpans('„Komm mit“, sagte Anna.').map((s) => s.spoken)).toEqual(['Komm mit'])
    expect(extractDialogueSpans('「今日は『特別』だ」と太郎は言った。').map((s) => s.spoken)).toEqual(['今日は『特別』だ'])
  })

  it('marks unclosed multi-paragraph speeches with continuesToNext', () => {
    const prose = `“First paragraph of a long speech.\n\n“Second paragraph finishes it.”`
    const spans = extractDialogueSpans(prose)
    expect(spans).toHaveLength(2)
    expect(spans[0].continuesToNext).toBe(true)
    expect(spans[1].continuesToNext).toBe(false)
  })

  it('respects explicit dialogueStyle override', () => {
    const prose = `— Não vou — disse João.\n\n“A quoted sign.”`
    expect(extractDialogueSpans(prose, 'dash').map((s) => s.spoken)).toEqual(['Não vou'])
    expect(extractDialogueSpans(prose, 'quotes').map((s) => s.spoken)).toEqual(['A quoted sign.'])
  })
})

describe('attributeSceneSpeech (cast-first, language-agnostic)', () => {
  it('attributes Portuguese dash dialogue via cast names and excludes vocatives inside speech', () => {
    const joao = makeChar('c1', 'João Silva')
    const maria = makeChar('c2', 'Maria Costa')
    const prose = [
      '— Maria, vem cá! — chamou João.',
      '— Já vou — respondeu Maria — mas espera um segundo.',
      '— Não temos tempo.',
      '— Então vai andando.',
    ].join('\n\n')

    const res = attributeSceneSpeech({
      event: makeEvent('e1', [joao.id, maria.id]),
      prose,
      characters: [joao, maria],
    })

    expect(res.turns.map((t) => ({ speaker: t.speakerId, source: t.source, spoken: t.spoken }))).toEqual([
      { speaker: 'c1', source: 'named', spoken: 'Maria, vem cá!' },
      { speaker: 'c2', source: 'named', spoken: 'Já vou mas espera um segundo.' },
      { speaker: 'c1', source: 'alternation', spoken: 'Não temos tempo.' },
      { speaker: 'c2', source: 'alternation', spoken: 'Então vai andando.' },
    ])
  })

  it('attributes Japanese dialogue without spaces between name and particle', () => {
    const taro = makeChar('c1', '太郎')
    const hanako = makeChar('c2', '花子')
    const prose = '「行こう」と太郎は言った。\n\n「待って」と花子が答えた。'

    const res = attributeSceneSpeech({
      event: makeEvent('e1', [taro.id, hanako.id]),
      prose,
      characters: [taro, hanako],
    })
    expect(res.turns.map((t) => t.speakerId)).toEqual(['c1', 'c2'])
  })

  it('matches aliases and name changes, and refuses ambiguous shared surnames', () => {
    const strider = makeChar('c1', 'Aragorn', { aliases: ['Strider'] })
    const cathy = makeChar('c2', 'Catherine Earnshaw')
    const hindley = makeChar('c3', 'Hindley Earnshaw')

    const res1 = attributeSceneSpeech({
      event: makeEvent('e1', [strider.id]),
      prose: '“Stay close,” Strider whispered.',
      characters: [strider],
    })
    expect(res1.turns[0].speakerId).toBe('c1')

    const res2 = attributeSceneSpeech({
      event: makeEvent('e2', [cathy.id, hindley.id]),
      prose: '“Leave me alone,” Earnshaw snapped.\n\n“Never,” Catherine replied.',
      characters: [cathy, hindley],
    })
    expect(res2.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: null, source: 'unattributed' },
      { speaker: 'c2', source: 'named' },
    ])
  })

  it('leaves pronoun-only lines in a 3-person room honestly unattributed, and does not auto-claim solo-cast bare lines', () => {
    const a = makeChar('c1', 'Ana')
    const b = makeChar('c2', 'Bruno')
    const c = makeChar('c3', 'Carla')
    const prose = [
      '— Vamos? — perguntou Ana.',
      '— Talvez — disse ele.',
    ].join('\n\n')

    const res = attributeSceneSpeech({
      event: makeEvent('e1', [a.id, b.id, c.id]),
      prose,
      characters: [a, b, c],
    })
    expect(res.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: 'c1', source: 'named' },
      { speaker: null, source: 'unattributed' },
    ])

    // Solo cast: unnamed bare line stays unattributed in case a second speaker was not added to cast yet.
    const solo = attributeSceneSpeech({
      event: makeEvent('e2', [a.id]),
      prose: '— Quem está aí?',
      characters: [a],
    })
    expect(solo.turns[0].speakerId).toBeNull()
  })

  it('carries preceding narration beats and multi-paragraph continuations', () => {
    const a = makeChar('c1', 'João')
    const b = makeChar('c2', 'Maria')
    const prose = [
      'João encostou-se à porta.',
      '“Primeira parte do discurso.',
      '“Segunda parte do discurso.”',
    ].join('\n\n')

    const res = attributeSceneSpeech({
      event: makeEvent('e1', [a.id, b.id]),
      prose,
      characters: [a, b],
    })
    expect(res.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: 'c1', source: 'beat' },
      { speaker: 'c1', source: 'continuation' },
    ])
  })

  it('honours manual SpeechPins across prose edits and supports marking spans as non-dialogue', () => {
    const a = makeChar('c1', 'Ana')
    const b = makeChar('c2', 'Bruno')
    const c = makeChar('c3', 'Carla')
    const original = [
      'The sign read “No entry.”',
      '“Maybe tomorrow,” he murmured.',
    ].join('\n\n')
    const plain = plainScene(original)
    const spans = extractDialogueSpans(plain)

    const excludeAnchor = anchorFrom('e1', plain.text, spans[0].start, spans[0].end)!
    const speakerAnchor = anchorFrom('e1', plain.text, spans[1].start, spans[1].end)!
    const pins: SpeechPin[] = [
      { id: 'p1', quote: excludeAnchor.quote, prefix: excludeAnchor.prefix, suffix: excludeAnchor.suffix, speakerId: null },
      { id: 'p2', quote: speakerAnchor.quote, prefix: speakerAnchor.prefix, suffix: speakerAnchor.suffix, speakerId: b.id },
    ]

    // Insert a brand-new opening paragraph before the pinned lines: anchors must still place!
    const edited = `A brand new opening paragraph shifts every offset.\n\n${original}`
    const res = attributeSceneSpeech({
      event: makeEvent('e1', [a.id, b.id, c.id], { speechPins: pins }),
      prose: edited,
      characters: [a, b, c],
    })

    expect(res.allTurns).toHaveLength(2)
    expect(res.allTurns[0].excluded).toBe(true)
    expect(res.turns).toHaveLength(1)
    expect(res.turns[0].speakerId).toBe('c2')
    expect(res.turns[0].source).toBe('pinned')
  })

  it('merges revealed identities via identityOf in Reading Mode', () => {
    const jekyll = makeChar('c1', 'Jekyll')
    const hyde = makeChar('c2', 'Hyde')
    const res = attributeSceneSpeech({
      event: makeEvent('e1', [jekyll.id, hyde.id]),
      prose: '“Step aside,” Hyde hissed.',
      characters: [jekyll, hyde],
      identityOf: (id) => (id === 'c2' ? 'c1' : id),
    })
    expect(res.turns[0].speakerId).toBe('c1')
  })
})

describe('computeBookSpeechPatterns (self-relative, multilingual)', () => {
  it('surfaces distinctive Portuguese verbal habits without any stopword list and ignores cast names', () => {
    const joao = makeChar('c1', 'João')
    const maria = makeChar('c2', 'Maria')

    const joaoLines = [
      '— Pois, Maria, eu não sei o que dizer sobre este caminho escuro hoje.',
      '— Pois, Maria, vamos esperar que o vento passe antes de sair da casa.',
      '— Pois, Maria, o barco não parte com esta chuva forte no porto.',
      '— Pois, Maria, tu sabes bem que o mar não perdoa descuidos.',
      '— Pois, Maria, amanhã de manhã vemos o que ficou intacto.',
    ]
    const mariaLines = [
      '— Eu não quero esperar mais tempo aqui dentro desta sala fria.',
      '— O vento já está a acalmar lá fora perto do cais antigo.',
      '— Podemos levar a lanterna e seguir pela estrada de pedra até ao muro.',
      '— Não tenhas medo que eu conheço cada curva daquele caminho desde criança.',
      '— Vamos agora antes que a maré suba e cubra as pedras da ponte.',
    ]

    const prose = [
      ...joaoLines.map((l) => `${l} — disse João.`),
      ...mariaLines.map((l) => `${l} — respondeu Maria.`),
    ].join('\n\n')

    const { allTurns } = attributeBookSpeech(
      [{ event: makeEvent('e1', [joao.id, maria.id]), prose }],
      [joao, maria],
    )
    const patterns = computeBookSpeechPatterns(allTurns, [joao, maria])
    const joaoProfile = patterns.byCharacter.get('c1')!

    expect(joaoProfile.lineCount).toBe(5)
    expect(joaoProfile.distinctiveWords.map((d) => d.word)).toContain('pois')
    // Vocative character name "maria" must never appear as a verbal tic.
    expect(joaoProfile.distinctiveWords.map((d) => d.word)).not.toContain('maria')
    // Common Portuguese function word "que" used by both must not dominate.
    expect(joaoProfile.distinctiveWords.map((d) => d.word)).not.toContain('que')
  })

  it('measures question/exclamation rates and segments Japanese words accurately', () => {
    const taro = makeChar('c1', '太郎')
    const hanako = makeChar('c2', '花子')
    const prose = [
      '「本当に大丈夫ですか？」と太郎は聞いた。',
      '「もちろん大丈夫！」と花子は答えた。',
      '「でも雨が強いよ…」と太郎は呟いた。',
    ].join('\n\n')

    expect(segmentWords('本当に大丈夫ですか').length).toBeGreaterThan(1)

    const { allTurns } = attributeBookSpeech(
      [{ event: makeEvent('e1', [taro.id, hanako.id]), prose }],
      [taro, hanako],
    )
    const patterns = computeBookSpeechPatterns(allTurns, [taro, hanako])
    const taroProfile = patterns.byCharacter.get('c1')!
    const hanakoProfile = patterns.byCharacter.get('c2')!

    expect(taroProfile.questionShare).toBe(0.5)
    expect(taroProfile.interruptionShare).toBe(0.5)
    expect(hanakoProfile.exclamationShare).toBe(1)
    expect(taroProfile.sceneShare + hanakoProfile.sceneShare).toBeCloseTo(1, 5)
  })
})
