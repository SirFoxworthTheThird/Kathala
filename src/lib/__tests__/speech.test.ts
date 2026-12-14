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

  it('supports UK single quotes even when they contain nested double quotes, and keeps nested single quotes inside double quotes intact', () => {
    const uk = `‘He said "hello" to me,’ Alice said.\n\n‘Really?’ Bob asked.`
    expect(extractDialogueSpans(uk, 'auto').map((s) => s.spoken)).toEqual([
      'He said "hello" to me,',
      'Really?',
    ])
    expect(extractDialogueSpans(uk, 'quotes').map((s) => s.spoken)).toEqual([
      'He said "hello" to me,',
      'Really?',
    ])

    const nested = `“He called it ‘folly,’ Anna,” Bram said.`
    expect(extractDialogueSpans(nested).map((s) => s.spoken)).toEqual([
      'He called it ‘folly,’ Anna,',
    ])
  })

  it('extracts Portuguese, Spanish, en-dash, horizontal-bar, and Gutenberg ASCII -- quotation dashes', () => {
    const prose = [
      '— Não vou amanhã.',
      '— Não vou — disse João.',
      '— Não vou — disse João — porque está frio.',
      '— Não sei — disse ele —, mas vamos ver.',
      '—¡Venga! —exclamó Ana.',
      '— Mas eu pensei—',
      '– Vamos já – disse Pedro.',
      '― Está bem.',
      '--Ainda teem um pedaço de pão, disse Villaça sorrindo.',
      '--Quantos são os inimigos da alma?',
      '--Não vou -- disse João.',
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
      { p: 6, spoken: 'Vamos já' },
      { p: 7, spoken: 'Está bem.' },
      { p: 8, spoken: 'Ainda teem um pedaço de pão, disse Villaça sorrindo.' },
      { p: 9, spoken: 'Quantos são os inimigos da alma?' },
      { p: 10, spoken: 'Não vou' },
    ])
    expect(spans.every((s) => s.style === 'dash')).toBe(true)
  })

  it('does not confuse mid-sentence narration dashes, ASCII --, dividers, scare quotes, or verse blocks with dialogue', () => {
    const prose = [
      'He paused — no, stopped completely — and stared at the door.',
      '3 May. Bistritz.--Left Munich at 8:35 P.M. and arrived late.',
      '— — —',
      'The old centuries had powers which mere “modernity” cannot kill.',
      '  First line of a song\n  Second line of a song',
    ].join('\n\n')
    expect(extractDialogueSpans(prose)).toEqual([])

    // Single-word replies with punctuation or standing alone are still dialogue.
    const validShort = '“No!” he cried.\n\n“Yes,” she said.\n\n“Run”'
    expect(extractDialogueSpans(validShort).map((s) => s.spoken)).toEqual(['No!', 'Yes,', 'Run'])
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

  it('matches aliases and name changes, refuses ambiguous shared surnames, and never splits article-headed epithets', () => {
    const strider = makeChar('c1', 'Aragorn', { aliases: ['Strider'] })
    const cathy = makeChar('c2', 'Catherine Earnshaw')
    const hindley = makeChar('c3', 'Hindley Earnshaw')
    const lucy = makeChar('c4', 'Lucy Westenra', { aliases: ['The Bloofer Lady'] })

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

    // "The Bloofer Lady" must never match the common word "the" in narration.
    const res3 = attributeSceneSpeech({
      event: makeEvent('e3', [lucy.id, cathy.id, hindley.id]),
      prose: '“And how is our patient?” the doctor asked.',
      characters: [lucy, cathy, hindley],
    })
    expect(res3.turns[0].speakerId).toBeNull()
  })

  it('avoids false attributions from distant sentences, trailing colon intros, and non-colon preceding paragraphs', () => {
    const elizabeth = makeChar('c1', 'Elizabeth Bennet')
    const gardiner = makeChar('c2', 'Mrs Gardiner')
    const arthur = makeChar('c3', 'Arthur Holmwood')
    const vanHelsing = makeChar('c4', 'Professor Abraham Van Helsing')
    const heathcliff = makeChar('c5', 'Heathcliff')
    const lockwood = makeChar('c6', 'Mr Lockwood')

    // Pride & Prejudice: Elizabeth in earlier sentence, quote has its own "said she." tag.
    const pp = attributeSceneSpeech({
      event: makeEvent('e1', [elizabeth.id, gardiner.id]),
      prose: 'When alone with Elizabeth afterwards, she spoke more on the subject. “It seems likely to have been a desirable match for Jane,” said she. “I am sorry it went off.”',
      characters: [elizabeth, gardiner],
    })
    expect(pp.turns[0].speakerId).toBeNull()

    // Dracula: trailing colon intro names Arthur for the NEXT speech; distant listener Van Helsing is in a later sentence.
    const drac = attributeSceneSpeech({
      event: makeEvent('e2', [arthur.id, vanHelsing.id, elizabeth.id]),
      prose: [
        '“Come now, my friends; we can do no more.” Coming close to Arthur, he said:--',
        '“I don’t care for the pale people.” His voice faded. Van Helsing stood up instinctively.',
      ].join('\n\n'),
      characters: [arthur, vanHelsing, elizabeth],
    })
    expect(drac.turns.map((t) => t.speakerId)).toEqual([null, null])

    // Wuthering Heights: "Mr. Heathcliff?" I said. must not steal Heathcliff from the previous paragraph.
    const wh = attributeSceneSpeech({
      event: makeEvent('e3', [heathcliff.id, lockwood.id]),
      prose: 'Mr. Heathcliff and I are a suitable pair.\n\n“Mr. Heathcliff?” I said.',
      characters: [heathcliff, lockwood],
    })
    expect(wh.turns[0].speakerId).toBeNull()
  })

  it('leaves pronoun-only lines in a 3-person room honestly unattributed, does not auto-claim solo-cast bare lines, and stops two-person alternation across wide gaps', () => {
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

    // Two-person turn-taking does not leap across multiple intervening narration paragraphs.
    const wideGap = attributeSceneSpeech({
      event: makeEvent('e3', [a.id, b.id]),
      prose: [
        '— Olá — disse Ana.',
        'A chuva caiu sobre o telhado.',
        'O relógio bateu nove horas.',
        '— Quem vai abrir a porta?',
      ].join('\n\n'),
      characters: [a, b],
    })
    expect(wideGap.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: 'c1', source: 'named' },
      { speaker: null, source: 'unattributed' },
    ])
  })

  it('carries preceding colon-introduced beats and multi-paragraph continuations, without letting a beat override a paragraph with its own tag', () => {
    const a = makeChar('c1', 'João')
    const b = makeChar('c2', 'Maria')
    const prose = [
      'João encostou-se à porta e disse:',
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

    // A paragraph that names its own speaker wins over any preceding colon beat.
    const override = attributeSceneSpeech({
      event: makeEvent('e2', [a.id, b.id]),
      prose: 'João encostou-se à porta e disse:\n\n“Não,” respondeu Maria.',
      characters: [a, b],
    })
    expect(override.turns[0]).toMatchObject({ speakerId: 'c2', source: 'named' })
  })

  it('honours manual SpeechPins across prose edits, supports non-dialogue marks, and ignores pins pointing to deleted characters', () => {
    const a = makeChar('c1', 'Ana')
    const b = makeChar('c2', 'Bruno')
    const c = makeChar('c3', 'Carla')
    const original = [
      'The sign read “No entry.”',
      '“Maybe tomorrow,” he murmured.',
      '“Stay alert,” Ana whispered.',
    ].join('\n\n')
    const plain = plainScene(original)
    const spans = extractDialogueSpans(plain)

    const excludeAnchor = anchorFrom('e1', plain.text, spans[0].start, spans[0].end)!
    const speakerAnchor = anchorFrom('e1', plain.text, spans[1].start, spans[1].end)!
    const deletedAnchor = anchorFrom('e1', plain.text, spans[2].start, spans[2].end)!
    const pins: SpeechPin[] = [
      { id: 'p1', quote: excludeAnchor.quote, prefix: excludeAnchor.prefix, suffix: excludeAnchor.suffix, speakerId: null },
      { id: 'p2', quote: speakerAnchor.quote, prefix: speakerAnchor.prefix, suffix: speakerAnchor.suffix, speakerId: b.id },
      { id: 'p3', quote: deletedAnchor.quote, prefix: deletedAnchor.prefix, suffix: deletedAnchor.suffix, speakerId: 'deleted-char-id' },
    ]

    // Insert a brand-new opening paragraph before the pinned lines: anchors must still place!
    const edited = `A brand new opening paragraph shifts every offset.\n\n${original}`
    const res = attributeSceneSpeech({
      event: makeEvent('e1', [a.id, b.id, c.id], { speechPins: pins }),
      prose: edited,
      characters: [a, b, c],
    })

    expect(res.allTurns).toHaveLength(3)
    expect(res.allTurns[0].excluded).toBe(true)
    expect(res.turns).toHaveLength(2)
    expect(res.turns[0]).toMatchObject({ speakerId: 'c2', source: 'pinned' })
    // Pin pointing to a deleted character falls back to automatic attribution ("Ana").
    expect(res.turns[1]).toMatchObject({ speakerId: 'c1', source: 'named' })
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

  it('maps scene involvedCharacterIds through identityOf after a revealed identity merges', () => {
    // Once Hyde is revealed to be Jekyll, the gated roster carries only Jekyll (with Hyde as an alias),
    // while earlier scenes still list Hyde's id in involvedCharacterIds.
    const jekyll = makeChar('jekyll', 'Dr Henry Jekyll', { aliases: ['Edward Hyde', 'Hyde'] })
    const utterson = makeChar('utterson', 'Gabriel Utterson')
    const prose = [
      '“Keep out of my way,” snapped Hyde.',
      '“I only wished to speak,” replied Utterson.',
    ].join('\n\n')

    const res = attributeSceneSpeech({
      event: makeEvent('e1', ['hyde', 'utterson']),
      prose,
      characters: [jekyll, utterson],
      identityOf: (id) => (id === 'hyde' ? 'jekyll' : id),
    })

    expect(res.turns.map((t) => t.speakerId)).toEqual(['jekyll', 'utterson'])
  })
})

describe('multilingual abbreviated titles and sentence breaks', () => {
  it('matches multi-word titled names with or without periods, lowercase prose titles, and non-breaking spaces without bridging ordinary given names', () => {
    const mrBennet = makeChar('mr-b', 'Mr Bennet')
    const mrsBennet = makeChar('mrs-b', 'Mrs Bennet')
    const srSilva = makeChar('sr-s', 'Sr. Silva')
    const sraSilva = makeChar('sra-s', 'Sra Silva')
    const dAfonso = makeChar('d-a', 'D. Afonso')
    const villefort = makeChar('vil', 'M. de Villefort')
    const marek = makeChar('mar', 'Ks. Marek')
    const arbitrary = makeChar('arb', 'Tzt. Sato')
    const joaoSilva = makeChar('js', 'João Silva')
    const joaoCosta = makeChar('jc', 'João Costa')
    const pedroSilva = makeChar('ps', 'Pedro Silva')

    // English: stored without period, prose has period and non-breaking space;
    // proper name stays case-sensitive (`mr. bennet` must not match).
    const elizabeth = makeChar('eliz', 'Elizabeth Bennet')
    const en = attributeSceneSpeech({
      event: makeEvent('e1', [mrBennet.id, mrsBennet.id, elizabeth.id]),
      prose: [
        '“No more have I,” said Mr. Bennet; “and I am glad.”',
        'The girls stared at their father. Mrs.\u00A0Bennet said only, “Nonsense!”',
        '“Indeed,” said mr. bennet.',
      ].join('\n\n'),
      characters: [mrBennet, mrsBennet, elizabeth],
    })
    expect(en.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: 'mr-b', source: 'named' },
      { speaker: 'mrs-b', source: 'named' },
      { speaker: null, source: 'unattributed' },
    ])

    // Portuguese: lowercase `o sr. Silva` / `a sra. Silva` match `Sr. Silva` / `Sra Silva`
    // even when surname `Silva` is shared; `D. Afonso` matches with or without period.
    const pt = attributeSceneSpeech({
      event: makeEvent('e2', [srSilva.id, sraSilva.id, dAfonso.id]),
      prose: [
        '— Não sei — disse o sr. Silva.',
        '— Pois eu sei — respondeu a sra. Silva.',
        '— Vamos já — ordenou D Afonso.',
        '— Exacto — concordou sr. silva.',
      ].join('\n\n'),
      characters: [srSilva, sraSilva, dAfonso],
    })
    expect(pt.turns.map((t) => t.speakerId)).toEqual(['sr-s', 'sra-s', 'd-a', null])

    // French non-breaking spaces + arbitrary/Polish period-terminated titles matching without period.
    const intl = attributeSceneSpeech({
      event: makeEvent('e3', [villefort.id, marek.id, arbitrary.id]),
      prose: [
        '« C’est clair », dit M.\u00A0de\u00A0Villefort.',
        '— Dobrze — powiedział Ks Marek.',
        '“Agreed,” said Tzt Sato.',
      ].join('\n\n'),
      characters: [villefort, marek, arbitrary],
    })
    expect(intl.turns.map((t) => t.speakerId)).toEqual(['vil', 'mar', 'arb'])

    // Ordinary multi-word personal name MUST NOT match across a sentence-ending period.
    // All three characters share both first and last name tokens so only the full name can match.
    const noBridge = attributeSceneSpeech({
      event: makeEvent('e4', [joaoSilva.id, joaoCosta.id, pedroSilva.id]),
      prose: [
        '“Não,” disse João. Silva entrou na sala.',
        '“Sim,” disse João Silva.',
      ].join('\n\n'),
      characters: [joaoSilva, joaoCosta, pedroSilva],
    })
    expect(noBridge.turns.map((t) => t.speakerId)).toEqual([null, 'js'])
  })

  it('ignores abbreviation periods in clause-adjacent narration across scripts and languages while keeping real sentence breaks intact', () => {
    const seward = makeChar('sew', 'John Seward')
    const villaca = makeChar('vil', 'Vilaça')
    const ana = makeChar('ana', 'Ana Martins')
    const villefort = makeChar('gvil', 'Gérard de Villefort')
    const rossi = makeChar('ros', 'Marco Rossi')
    const kowalski = makeChar('kow', 'Jan Kowalski')
    const nikolai = makeChar('nik', 'Николай Петров')
    const mary = makeChar('mar', 'Mary')
    const mariaRu = makeChar('mru', 'Мария')
    const vanDijk = makeChar('vd', 'Willem van Dijk')

    // Positive cases across English, Portuguese, French, Italian, Polish, Dutch, Russian:
    // - `Dr.` (English), `snr.` (Portuguese lowercase), `Eng.º` (unlisted prefix + internal ordinal dot),
    //   `M. de` (single-letter + lowercase particle), `Dott.` (Italian),
    //   `Płk.` (unlisted Polish Title-Case consonant-only contraction),
    //   `p.` (Polish lowercase single-letter consonant),
    //   `Св.` (unlisted Cyrillic Title-Case consonant-only contraction),
    //   `Cap.` (capitalized-only title abbr), `Mev. van` (unlisted vowel-containing abbr + lowercase particle).
    const positive = attributeSceneSpeech({
      event: makeEvent('e1', [seward.id, villaca.id, ana.id, villefort.id, rossi.id, kowalski.id, nikolai.id, vanDijk.id]),
      prose: [
        '“Calm down,” said Dr. Seward.',
        '— Muito bem — respondeu o snr. Vilaça.',
        '— Entendido — disse o Eng.º Martins.',
        '« C’est parfait ! », dit M. de Villefort.',
        '«Va bene», disse il Dott. Rossi.',
        '— Naprzód — rozkazał Płk. Kowalski.',
        '— Zgoda — odparł p. Kowalski.',
        '«Мы идём!», — произнёс Св. Николай.',
        '«Va bene così», disse Cap. Rossi.',
        '„Goed,“ zei Mev. van Dijk.',
      ].join('\n\n'),
      characters: [seward, villaca, ana, villefort, rossi, kowalski, nikolai, vanDijk],
    })
    expect(positive.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: 'sew', source: 'named' },
      { speaker: 'vil', source: 'named' },
      { speaker: 'ana', source: 'named' },
      { speaker: 'gvil', source: 'named' },
      { speaker: 'ros', source: 'named' },
      { speaker: 'kow', source: 'named' },
      { speaker: 'kow', source: 'named' },
      { speaker: 'nik', source: 'named' },
      { speaker: 'ros', source: 'named' },
      { speaker: 'vd', source: 'named' },
    ])

    // Negative guards: every one of these periods IS a real sentence break and must NOT credit the next sentence's character.
    const guards = attributeSceneSpeech({
      event: makeEvent('e2', [mary.id, mariaRu.id, rossi.id]),
      prose: [
        '“No,” said I. Mary laughed.',
        '«Нет, не надо», — сказал я. Мария засмеялась.',
        '“Wait,” said Dr... Mary entered.',
        '“No,” he pulled off his cap. Mary laughed.',
        '“No,” he switched off BBC. Mary laughed.',
        '“No,” he asked why. Mary laughed.',
        '“No,” said he. Mary laughed.',
      ].join('\n\n'),
      characters: [mary, mariaRu, rossi],
    })
    expect(guards.turns.map((t) => t.speakerId)).toEqual([null, null, null, null, null, null, null])
  })

  it('preserves multilingual title abbreviations inside colon-introduced trailing sentences', () => {
    const srSilva = makeChar('sr-s', 'Sr. Silva')
    const sraSilva = makeChar('sra-s', 'Sra. Silva')
    const plkKowalski = makeChar('plk-k', 'Płk. Kowalski')
    const annaKowalski = makeChar('anna-k', 'Anna Kowalski')

    // Shared surnames (`Silva`, `Kowalski`) mean the title BEFORE the abbreviation dot is
    // required to identify the speaker; breaking the sentence at `sr.` or `Płk.` would lose it.
    const res = attributeSceneSpeech({
      event: makeEvent('e1', [srSilva.id, sraSilva.id, plkKowalski.id, annaKowalski.id]),
      prose: [
        'A sala calou-se. O sr. Silva pousou a chávena e disse:',
        '— Amanhã partimos cedo.',
        'Anna stepped back. Płk. Kowalski rose and said:',
        '— Czas ruszać.',
      ].join('\n\n'),
      characters: [srSilva, sraSilva, plkKowalski, annaKowalski],
    })
    expect(res.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: 'sr-s', source: 'beat' },
      { speaker: 'plk-k', source: 'beat' },
    ])
  })

  it('blocks off-cast full names from being stolen by a relative in the scene cast and never extracts abbreviation tokens as standalone names', () => {
    const jane = makeChar('jane', 'Jane Bennet')
    const bingley = makeChar('bing', 'Charles Bingley')
    const mrsBennet = makeChar('mrs-b', 'Mrs Bennet')
    const draAna = makeChar('dra', 'Dr.ª Ana')
    const dottRossi = makeChar('dott', 'Dott. Rossi')

    // Mrs Bennet is NOT in this scene's cast: `"said Mrs. Bennet"` must stay unattributed
    // instead of letting in-cast `Jane Bennet`'s standalone surname `"Bennet"` steal it.
    const offCast = attributeSceneSpeech({
      event: makeEvent('e1', [jane.id, bingley.id]),
      prose: '“This was a lucky idea of mine!” said Mrs. Bennet.',
      characters: [jane, bingley, mrsBennet],
    })
    expect(offCast.turns[0].speakerId).toBeNull()

    // Pair absence with presence: once Mrs Bennet IS in the cast, the same line attributes to her.
    const inCast = attributeSceneSpeech({
      event: makeEvent('e2', [jane.id, bingley.id, mrsBennet.id]),
      prose: '“This was a lucky idea of mine!” said Mrs. Bennet.',
      characters: [jane, bingley, mrsBennet],
    })
    expect(inCast.turns[0]).toMatchObject({ speakerId: 'mrs-b', source: 'named' })

    // Internal-dot / title abbreviations (`Dr.ª`, `Dott.`) are never extracted as standalone character names.
    const noTitleOnly = attributeSceneSpeech({
      event: makeEvent('e3', [draAna.id, dottRossi.id]),
      prose: [
        '— Bom dia — disse a Dr.ª.',
        '«Buongiorno a tutti», disse il Dott.',
      ].join('\n\n'),
      characters: [draAna, dottRossi],
    })
    expect(noTitleOnly.turns.map((t) => t.speakerId)).toEqual([null, null])

    // Equal-length tie-break: when an in-cast character and an off-cast character share
    // an alias of the same length, the in-cast character wins over the off-cast blocker.
    const inCastCount = makeChar('edmond', 'Edmond Dantès', { aliases: ['The Count'] })
    const offCastCount = makeChar('morcerf', 'Fernand Mondego', { aliases: ['The Count'] })
    const tie = attributeSceneSpeech({
      event: makeEvent('e4', [inCastCount.id, jane.id]),
      prose: '“Wait,” said The Count.',
      characters: [inCastCount, offCastCount, jane],
    })
    expect(tie.turns[0]).toMatchObject({ speakerId: 'edmond', source: 'named' })

    // Alternation guard: an intervening narration paragraph naming an off-cast relative
    // (`Mrs Bennet entered.`) still halts two-person alternation, while an unnamed beat lets it proceed.
    const halted = attributeSceneSpeech({
      event: makeEvent('e5', [jane.id, bingley.id]),
      prose: [
        '“Hello,” said Jane.',
        'Mrs Bennet entered.',
        '“Goodbye.”',
      ].join('\n\n'),
      characters: [jane, bingley, mrsBennet],
    })
    expect(halted.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: 'jane', source: 'named' },
      { speaker: null, source: 'unattributed' },
    ])

    const proceeds = attributeSceneSpeech({
      event: makeEvent('e6', [jane.id, bingley.id]),
      prose: [
        '“Hello,” said Jane.',
        'The clock struck nine.',
        '“Goodbye.”',
      ].join('\n\n'),
      characters: [jane, bingley, mrsBennet],
    })
    expect(proceeds.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: 'jane', source: 'named' },
      { speaker: 'bing', source: 'alternation' },
    ])
  })

  it('handles vowel initials while preserving sentence boundaries after consonant-only character names and before lowercase-starting names', () => {
    const ng = makeChar('ng', 'Ng')
    const weiNg = makeChar('wng', 'Wei Ng')
    const anna = makeChar('anna', 'Anna')
    const mary = makeChar('mary', 'Mary')
    const bob = makeChar('bob', 'Bob')
    const dartagnan = makeChar('dart', 'd’Artagnan')
    const vanDijk = makeChar('vd', 'Willem van Dijk')
    const silva = makeChar('sil', 'António Silva')

    // Capital single-letter vowel initial (`A.` ≠ `I`) is an initial, not a sentence break.
    const vowelInitial = attributeSceneSpeech({
      event: makeEvent('e0', [silva.id, mary.id, bob.id]),
      prose: '“Indeed,” said A. Silva.',
      characters: [silva, mary, bob],
    })
    expect(vowelInitial.turns[0]).toMatchObject({ speakerId: 'sil', source: 'named' })

    // Consonant-only complete character names (`Ng`, `Wei Ng`) still end a sentence cleanly.
    const ngSolo = attributeSceneSpeech({
      event: makeEvent('e1', [ng.id, mary.id, bob.id]),
      prose: '“No,” said Ng. Mary laughed.',
      characters: [ng, mary, bob],
    })
    expect(ngSolo.turns[0]).toMatchObject({ speakerId: 'ng', source: 'named' })

    const ngFull = attributeSceneSpeech({
      event: makeEvent('e2', [weiNg.id, mary.id, bob.id]),
      prose: '“No,” said Wei Ng. Mary laughed.',
      characters: [weiNg, mary, bob],
    })
    expect(ngFull.turns[0]).toMatchObject({ speakerId: 'wng', source: 'named' })

    // Lowercase-starting character names (`d’Artagnan`, `van Dijk`) after an ordinary word,
    // a capitalized place name (`Rome.`), or another character's name still break at the full stop.
    const lowerStart = attributeSceneSpeech({
      event: makeEvent('e3', [anna.id, dartagnan.id, bob.id]),
      prose: [
        'Anna sat. d’Artagnan said:',
        '“En garde!”',
        'He met Anna. d’Artagnan said:',
        '“Once more!”',
        'Anna left Rome. d’Artagnan said:',
        '“Follow me!”',
      ].join('\n\n'),
      characters: [anna, dartagnan, bob],
    })
    expect(lowerStart.turns.map((t) => ({ speaker: t.speakerId, source: t.source }))).toEqual([
      { speaker: 'dart', source: 'beat' },
      { speaker: 'dart', source: 'beat' },
      { speaker: 'dart', source: 'beat' },
    ])

    const afterKnownName = attributeSceneSpeech({
      event: makeEvent('e4', [anna.id, vanDijk.id, bob.id]),
      prose: [
        'He met Anna. van Dijk said:',
        '“Goed, laten we gaan.”',
      ].join('\n\n'),
      characters: [anna, vanDijk, bob],
    })
    expect(afterKnownName.turns[0]).toMatchObject({ speakerId: 'vd', source: 'beat' })
  })
})


