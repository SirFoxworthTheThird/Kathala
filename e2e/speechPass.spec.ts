import { test, expect, type Page } from '@playwright/test'
import { resetDB } from './helpers/reset'
import { settle } from './helpers/settle'

/*
  Speech & Speech pass: multilingual quotation-dash dialogue (Portuguese),
  automatic cast-first attribution, speaker focus dimming, manual pinning that
  persists across reload, Character Speech tab (distinctive words + grouped
  lines), and strict Reading Mode spoiler gating.
*/

interface SeedIds {
  worldId: string
  joaoId: string
  mariaId: string
  pedroId: string
  event1Id: string
  event2Id: string
}

async function seedPortugueseBook(page: Page): Promise<SeedIds> {
  await resetDB(page)
  const ids = await page.evaluate(async () => {
    const db = (window as unknown as {
      __pwdb: {
        worlds: { add: (r: Record<string, unknown>) => Promise<unknown> }
        timelines: { add: (r: Record<string, unknown>) => Promise<unknown> }
        chapters: { add: (r: Record<string, unknown>) => Promise<unknown> }
        events: { add: (r: Record<string, unknown>) => Promise<unknown> }
        characters: { add: (r: Record<string, unknown>) => Promise<unknown> }
        sceneTexts: { add: (r: Record<string, unknown>) => Promise<unknown> }
      }
    }).__pwdb

    const now = Date.now()
    const worldId = 'w-speech-pt'
    const timelineId = 'tl-speech-pt'
    const ch1Id = 'ch-speech-1'
    const ch2Id = 'ch-speech-2'
    const event1Id = 'ev-speech-1'
    const event2Id = 'ev-speech-2'
    const joaoId = 'char-joao'
    const mariaId = 'char-maria'
    const pedroId = 'char-pedro'

    await db.worlds.add({
      id: worldId,
      name: 'O Porto Nevoento',
      description: 'Portuguese speech test world',
      coverImageId: null,
      theme: null,
      continuityStaleThreshold: 5,
      createdAt: now,
      updatedAt: now,
    })
    await db.timelines.add({
      id: timelineId,
      worldId,
      name: 'Principal',
      description: '',
      color: '#3b82f6',
      createdAt: now,
    })
    await db.chapters.add({
      id: ch1Id,
      worldId,
      timelineId,
      number: 1,
      title: 'O Cais',
      synopsis: '',
      notes: '',
      wordGoal: null,
      createdAt: now,
      updatedAt: now,
    })
    await db.chapters.add({
      id: ch2Id,
      worldId,
      timelineId,
      number: 2,
      title: 'A Taverna',
      synopsis: '',
      notes: '',
      wordGoal: null,
      createdAt: now,
      updatedAt: now,
    })

    for (const [id, name, color] of [
      [joaoId, 'João Silva', '#2563eb'],
      [mariaId, 'Maria Costa', '#db2777'],
      [pedroId, 'Pedro Alves', '#059669'],
    ] as const) {
      await db.characters.add({
        id,
        worldId,
        name,
        aliases: [],
        description: '',
        portraitImageId: null,
        tags: [],
        isAlive: true,
        color,
        createdAt: now,
        updatedAt: now,
      })
    }

    await db.events.add({
      id: event1Id,
      worldId,
      chapterId: ch1Id,
      timelineId,
      title: 'Manhã no cais',
      description: '',
      locationMarkerId: null,
      involvedCharacterIds: [joaoId, mariaId],
      mentionedCharacterIds: [],
      involvedItemIds: [],
      tags: [],
      sortOrder: 1,
      travelDays: null,
      inWorldTime: null,
      tension: null,
      structureBeat: null,
      threadIds: [],
      status: 'draft',
      povCharacterId: joaoId,
      isFlashback: false,
      createdAt: now,
      updatedAt: now,
    })
    await db.events.add({
      id: event2Id,
      worldId,
      chapterId: ch2Id,
      timelineId,
      title: 'Encontro na taverna',
      description: '',
      locationMarkerId: null,
      involvedCharacterIds: [joaoId, mariaId, pedroId],
      mentionedCharacterIds: [],
      involvedItemIds: [],
      tags: [],
      sortOrder: 1,
      travelDays: null,
      inWorldTime: null,
      tension: null,
      structureBeat: null,
      threadIds: [],
      status: 'draft',
      povCharacterId: joaoId,
      isFlashback: false,
      createdAt: now,
      updatedAt: now,
    })

    const scene1Prose = [
      'A neblina cobria o porto inteiro.',
      '— Pois, Maria, eu não sei o que dizer sobre este caminho escuro hoje — disse João.',
      '— Eu não quero esperar mais tempo aqui dentro desta sala fria — respondeu Maria.',
      '— Pois, Maria, vamos esperar que o vento passe antes de sair da casa.',
      '— O vento já está a acalmar lá fora perto do cais antigo.',
      '— Pois, Maria, o barco não parte com esta chuva forte no porto.',
      '— Podemos levar a lanterna e seguir pela estrada de pedra até ao muro.',
      '— Pois, Maria, amanhã de manhã vemos o que ficou intacto.',
      '— Vamos agora antes que a maré suba e cubra as pedras da ponte.',
    ].join('\n\n')

    const scene2Prose = [
      '— O segredo do mapa fica guardado aqui — avisou João.',
      '— Talvez amanhã — disse ele.',
    ].join('\n\n')

    await db.sceneTexts.add({
      id: 'st-1',
      worldId,
      eventId: event1Id,
      text: scene1Prose,
      wordCount: scene1Prose.split(/\s+/).length,
      updatedAt: now,
    })
    await db.sceneTexts.add({
      id: 'st-2',
      worldId,
      eventId: event2Id,
      text: scene2Prose,
      wordCount: scene2Prose.split(/\s+/).length,
      updatedAt: now,
    })

    return { worldId, joaoId, mariaId, pedroId, event1Id, event2Id }
  })

  return ids
}

test('Speech pass attributes Portuguese dash dialogue, focuses speakers, pins ambiguous lines across reload, and populates the Character Speech tab', async ({ page }) => {
  test.setTimeout(120_000)
  const { worldId, joaoId, pedroId, event1Id, event2Id } = await seedPortugueseBook(page)

  // Open Read view and activate Speech pass.
  await page.goto(`/#/worlds/${worldId}/manuscript?view=read`, { waitUntil: 'load' })
  await settle(page)

  const speechPassBtn = page.getByRole('button', { name: 'Speech pass', exact: true })
  await speechPassBtn.click()
  await expect(speechPassBtn).toHaveAttribute('aria-pressed', 'true')

  const card = page.getByRole('complementary', { name: 'Speech pass' })
  await expect(card).toBeVisible()
  await expect(card.getByRole('list', { name: 'Spoken lines in this scene' })).toBeVisible()

  // Scene 1: João and Maria are both automatically attributed via dash dialogue + alternation.
  const main = page.getByRole('main')
  await expect(main.locator(`[data-scene-event-id="${event1Id}"] mark[data-speech-speaker="${joaoId}"]`)).toHaveCount(4)

  // Focus on João Silva: non-João paragraphs dim on the page, and Clear restores them.
  const joaoChip = card.getByRole('group', { name: 'Focus on speakers' }).getByRole('button', { name: /João Silva/ })
  await joaoChip.click()
  await expect(joaoChip).toHaveAttribute('aria-pressed', 'true')
  await expect(main.locator(`[data-scene-event-id="${event1Id}"] p[data-speech-dimmed]`)).toHaveCount(5)
  await card.getByRole('button', { name: 'Clear' }).click()
  await expect(main.locator(`[data-scene-event-id="${event1Id}"] p[data-speech-dimmed]`)).toHaveCount(0)

  // Scene 1 rollup notes that Scene 2 has 1 unattributed line; clicking Next unattributed scene jumps straight to it.
  await expect(card.getByText('1 unattributed line in 1 other scene.')).toBeVisible()
  await card.getByRole('button', { name: 'Next unattributed scene' }).click()

  const pinSelect = card.getByRole('combobox', { name: /Speaker for "Talvez amanhã"/ })
  await expect(pinSelect).toBeVisible({ timeout: 10_000 })
  await expect(pinSelect).toHaveValue('__unattributed__')

  // Pin the unattributed line to Pedro Alves.
  await pinSelect.selectOption(pedroId)
  await expect(pinSelect).toHaveValue(pedroId)
  await expect(main.locator(`[data-scene-event-id="${event2Id}"] mark[data-speech-speaker="${pedroId}"][data-speech-source="pinned"]`)).toHaveCount(1)

  // Reload and confirm the manual pin persisted on the manuscript page and no unattributed lines remain.
  await page.reload({ waitUntil: 'load' })
  await settle(page)
  await page.getByRole('button', { name: 'Speech pass', exact: true }).click()
  await expect(main.locator(`[data-scene-event-id="${event2Id}"] mark[data-speech-speaker="${pedroId}"][data-speech-source="pinned"]`)).toHaveCount(1)
  await expect(page.getByRole('complementary', { name: 'Speech pass' }).getByText(/unattributed line/)).toHaveCount(0)

  // Open Pedro Alves → Speech tab and confirm the pinned line is there.
  await page.goto(`/#/worlds/${worldId}/characters/${pedroId}?tab=speech`, { waitUntil: 'load' })
  await settle(page)
  await expect(page.getByRole('tab', { name: /^Speech/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('“Talvez amanhã”')).toBeVisible()

  // Open João Silva → Speech tab and verify self-relative distinctive words ("pois") without vocative ("maria").
  await page.goto(`/#/worlds/${worldId}/characters/${joaoId}?tab=speech`, { waitUntil: 'load' })
  await settle(page)
  const howTheySpeak = page.getByRole('region', { name: 'How they speak' })
  await expect(howTheySpeak).toBeVisible()
  await expect(howTheySpeak).toContainText('pois')
  await expect(howTheySpeak).not.toContainText('maria')
})

test('Reading Mode Speech tab hides unread scenes and craft diagnostics', async ({ page }) => {
  test.setTimeout(120_000)
  const { worldId, joaoId, event1Id } = await seedPortugueseBook(page)

  // Enable Reading Mode with the reading cursor stopped at Chapter 1 (Scene 1).
  await page.evaluate(async ({ wId, ev1 }) => {
    const db = (window as unknown as {
      __pwdb: { worlds: { update: (id: string, changes: Record<string, unknown>) => Promise<number> } }
    }).__pwdb
    await db.worlds.update(wId, { readingMode: true })
    const raw = localStorage.getItem('kathala-ui')
    const parsed = raw ? JSON.parse(raw) : { state: {}, version: 0 }
    parsed.state = {
      ...(parsed.state ?? {}),
      activeWorldId: wId,
      activeEventId: ev1,
      eventByWorld: { ...(parsed.state?.eventByWorld ?? {}), [wId]: ev1 },
    }
    localStorage.setItem('kathala-ui', JSON.stringify(parsed))
  }, { wId: worldId, ev1: event1Id })

  await page.goto(`/#/worlds/${worldId}/characters/${joaoId}?tab=speech`, { waitUntil: 'load' })
  await settle(page)

  // Reader sees "Spoken so far" and Chapter 1 dialogue, but NOT the writer craft card or Chapter 2's spoiler line.
  await expect(page.getByRole('heading', { name: /Spoken so far/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'How they speak' })).toHaveCount(0)
  await expect(page.getByText(/Pois, Maria, eu não sei/)).toBeVisible()
  await expect(page.getByText(/O segredo do mapa/)).toHaveCount(0)
})

test('Reading Mode offers read-only Speech highlights without pinning controls, and In this scene frames portraits in each character’s speech colour', async ({ page }) => {
  test.setTimeout(120_000)
  const { worldId, joaoId, mariaId, event1Id, event2Id } = await seedPortugueseBook(page)

  // Enable Reading Mode parked at Chapter 1 (Scene 1).
  await page.evaluate(async ({ wId, ev1 }) => {
    const db = (window as unknown as {
      __pwdb: { worlds: { update: (id: string, changes: Record<string, unknown>) => Promise<number> } }
    }).__pwdb
    await db.worlds.update(wId, { readingMode: true })
    const raw = localStorage.getItem('kathala-ui')
    const parsed = raw ? JSON.parse(raw) : { state: {}, version: 0 }
    parsed.state = {
      ...(parsed.state ?? {}),
      activeWorldId: wId,
      activeEventId: ev1,
      eventByWorld: { ...(parsed.state?.eventByWorld ?? {}), [wId]: ev1 },
    }
    localStorage.setItem('kathala-ui', JSON.stringify(parsed))
  }, { wId: worldId, ev1: event1Id })

  await page.goto(`/#/worlds/${worldId}/manuscript`, { waitUntil: 'load' })
  await settle(page)

  // Writer's "Speech pass" editor button is absent; the reader's read-only "Speech" toggle is present.
  await expect(page.getByRole('button', { name: 'Speech pass', exact: true })).toHaveCount(0)
  const speechBtn = page.getByRole('button', { name: 'Speech', exact: true })
  await expect(speechBtn).toBeVisible()
  await expect(speechBtn).toHaveAttribute('aria-pressed', 'false')

  // "In this scene" keeps portraits unframed while Speech is off.
  const scenePanel = page.getByRole('complementary', { name: 'In this scene' })
  await expect(scenePanel).toBeVisible()
  const joaoRow = scenePanel.getByRole('listitem').filter({ hasText: 'João Silva' })
  const mariaRow = scenePanel.getByRole('listitem').filter({ hasText: 'Maria Costa' })
  await expect(joaoRow).toBeVisible()
  await expect(mariaRow).toBeVisible()
  await expect(scenePanel.locator('[data-speech-color]')).toHaveCount(0)

  // Toggle Speech on: reached Chapter 1 lines underline in matching speaker colours,
  // "In this scene" stays open and frames speaking characters' portraits in those exact colours,
  // and no pinning/assignment controls appear.
  await speechBtn.click()
  await expect(speechBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(scenePanel).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Speech pass' })).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: /Speaker for/ })).toHaveCount(0)

  const joaoFrame = joaoRow.locator('[data-speech-color="#2563eb"]')
  const mariaFrame = mariaRow.locator('[data-speech-color="#db2777"]')
  await expect(joaoFrame).toBeVisible()
  await expect(mariaFrame).toBeVisible()
  const joaoBorder = await joaoFrame.evaluate((el) => getComputedStyle(el).borderTopColor)
  const mariaBorder = await mariaFrame.evaluate((el) => getComputedStyle(el).borderTopColor)
  expect(joaoBorder).toBe('rgb(37, 99, 235)')
  expect(mariaBorder).toBe('rgb(219, 39, 119)')

  const main = page.getByRole('main')
  const joaoMarks = main.locator(`[data-scene-event-id="${event1Id}"] mark[data-speech-speaker="${joaoId}"]`)
  const mariaMarks = main.locator(`[data-scene-event-id="${event1Id}"] mark[data-speech-speaker="${mariaId}"]`)
  await expect(joaoMarks).toHaveCount(4)
  await expect(mariaMarks).toHaveCount(4)
  await expect(joaoMarks.first()).toHaveAttribute('title', 'João Silva')
  await expect(mariaMarks.first()).toHaveAttribute('title', 'Maria Costa')
  const joaoUnderline = await joaoMarks.first().evaluate((el) => getComputedStyle(el).textDecorationColor)
  const mariaUnderline = await mariaMarks.first().evaluate((el) => getComputedStyle(el).textDecorationColor)
  expect(joaoUnderline).toBe(joaoBorder)
  expect(mariaUnderline).toBe(mariaBorder)

  // Reading mode never draws writer unattributed prompts or highlights unread Chapter 2 ahead of the cursor.
  await expect(main.locator('mark[data-speech-unattributed]')).toHaveCount(0)
  await expect(main.locator(`[data-scene-event-id="${event2Id}"] mark[data-speech-speaker]`)).toHaveCount(0)

  // Advance the reading cursor to Chapter 2 (which contains an attributed João line
  // and an unattributed line "Talvez amanhã"): once reached, João's line lights up
  // while the unattributed line still stays unmarked prose (no writer prompt).
  await page.evaluate(({ wId, ev2 }) => {
    const raw = localStorage.getItem('kathala-ui')
    const parsed = raw ? JSON.parse(raw) : { state: {}, version: 0 }
    parsed.state = {
      ...(parsed.state ?? {}),
      activeWorldId: wId,
      activeEventId: ev2,
      eventByWorld: { ...(parsed.state?.eventByWorld ?? {}), [wId]: ev2 },
    }
    localStorage.setItem('kathala-ui', JSON.stringify(parsed))
  }, { wId: worldId, ev2: event2Id })
  await page.reload({ waitUntil: 'load' })
  await settle(page)

  const speechBtnAfter = page.getByRole('button', { name: 'Speech', exact: true })
  await speechBtnAfter.click()
  await expect(speechBtnAfter).toHaveAttribute('aria-pressed', 'true')
  await expect(main.locator(`[data-scene-event-id="${event2Id}"] mark[data-speech-speaker="${joaoId}"]`)).toHaveCount(1)
  await expect(main.locator(`[data-scene-event-id="${event2Id}"]`)).toContainText('Talvez amanhã')
  await expect(main.locator('mark[data-speech-unattributed]')).toHaveCount(0)

  // Toggle Speech back off: both underlines and portrait frames clear cleanly.
  await speechBtnAfter.click()
  await expect(speechBtnAfter).toHaveAttribute('aria-pressed', 'false')
  await expect(main.locator('mark[data-speech-speaker]')).toHaveCount(0)
  await expect(scenePanel.locator('[data-speech-color]')).toHaveCount(0)
})

test('Reading Mode Speech merges revealed identities, separates muted cast colours, and notes scenes with no named speakers', async ({ page }) => {
  test.setTimeout(120_000)
  await resetDB(page)

  const ids = await page.evaluate(async () => {
    const db = (window as unknown as {
      __pwdb: {
        worlds: { add: (r: Record<string, unknown>) => Promise<unknown> }
        timelines: { add: (r: Record<string, unknown>) => Promise<unknown> }
        chapters: { add: (r: Record<string, unknown>) => Promise<unknown> }
        events: { add: (r: Record<string, unknown>) => Promise<unknown> }
        characters: { add: (r: Record<string, unknown>) => Promise<unknown> }
        sceneTexts: { add: (r: Record<string, unknown>) => Promise<unknown> }
      }
    }).__pwdb

    const now = Date.now()
    const worldId = 'w-speech-reader-edge'
    const timelineId = 'tl-edge'
    const ch1Id = 'ch-edge-1'
    const ch2Id = 'ch-edge-2'
    const ev1Id = 'ev-edge-1'
    const ev2Id = 'ev-edge-2'
    const elizabethId = 'char-elizabeth'
    const janeId = 'char-jane'
    const lydiaId = 'char-lydia'
    const jekyllId = 'char-jekyll'
    const hydeId = 'char-hyde'

    await db.worlds.add({
      id: worldId,
      name: 'Drawing Room & Fog',
      description: 'Reader speech edge cases',
      coverImageId: null,
      theme: null,
      readingMode: true,
      continuityStaleThreshold: 5,
      createdAt: now,
      updatedAt: now,
    })
    await db.timelines.add({
      id: timelineId,
      worldId,
      name: 'Main',
      description: '',
      color: '#3b82f6',
      createdAt: now,
    })
    await db.chapters.add({
      id: ch1Id, worldId, timelineId, number: 1, title: 'The Drawing Room',
      synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now,
    })
    await db.chapters.add({
      id: ch2Id, worldId, timelineId, number: 2, title: 'The Confession',
      synopsis: '', notes: '', wordGoal: null, createdAt: now, updatedAt: now,
    })

    // Three muted dusty-pink characters (like Pride and Prejudice Bennets) plus a Jekyll/Hyde revealedAs pair.
    for (const char of [
      { id: elizabethId, name: 'Elizabeth Bennet', color: '#8f6d78', aliases: [] as string[] },
      { id: janeId, name: 'Jane Bennet', color: '#9a7a82', aliases: [] as string[] },
      { id: lydiaId, name: 'Lydia Bennet', color: '#b36c76', aliases: [] as string[] },
      { id: jekyllId, name: 'Dr Henry Jekyll', color: '#2563eb', aliases: [] as string[] },
      {
        id: hydeId,
        name: 'Edward Hyde',
        color: '#dc2626',
        aliases: ['Hyde'],
        revealedAs: { characterId: jekyllId, eventId: ev2Id },
      },
    ]) {
      await db.characters.add({
        ...char,
        worldId,
        description: '',
        portraitImageId: null,
        tags: [],
        isAlive: true,
        createdAt: now,
        updatedAt: now,
      })
    }

    // Scene 1: 3-person room with ONLY unattributed dialogue -> Speech shows quiet notice and 0 frames.
    const scene1Prose = [
      '"Have you heard that Netherfield Park is let at last?"',
      '"Indeed I have not."',
    ].join('\n\n')

    // Scene 2: Three muted Bennets speak by name + Hyde speaks by name + a bare line pinned to hydeId
    // (resolveCast maps involvedCharacterIds, so the pin is the real case where SpeechPass needs gate.identityOf).
    const scene2Prose = [
      '"We must call upon him," said Elizabeth Bennet.',
      '"He seems very agreeable," replied Jane Bennet.',
      '"I mean to dance every set!" cried Lydia Bennet.',
      '"Keep away from my door," snapped Edward Hyde.',
      '"Step back from the lantern."',
    ].join('\n\n')

    await db.events.add({
      id: ev1Id, worldId, chapterId: ch1Id, timelineId, title: 'Morning tea', description: '',
      locationMarkerId: null, involvedCharacterIds: [elizabethId, janeId, lydiaId, jekyllId],
      mentionedCharacterIds: [], involvedItemIds: [], tags: [], sortOrder: 1,
      travelDays: null, inWorldTime: null, tension: null, structureBeat: null, threadIds: [],
      status: 'draft', povCharacterId: elizabethId, isFlashback: false, createdAt: now, updatedAt: now,
    })
    await db.events.add({
      id: ev2Id, worldId, chapterId: ch2Id, timelineId, title: 'The letter', description: '',
      locationMarkerId: null, involvedCharacterIds: [elizabethId, janeId, lydiaId, hydeId],
      mentionedCharacterIds: [], involvedItemIds: [], tags: [], sortOrder: 1,
      travelDays: null, inWorldTime: null, tension: null, structureBeat: null, threadIds: [],
      speechPins: [{
        id: 'pin-hyde-lantern',
        quote: '"Step back from the lantern."',
        prefix: 'snapped Edward Hyde.\n\n',
        suffix: '',
        speakerId: hydeId,
      }],
      status: 'draft', povCharacterId: elizabethId, isFlashback: false, createdAt: now, updatedAt: now,
    })
    await db.sceneTexts.add({
      id: 'st-edge-1', worldId, eventId: ev1Id, text: scene1Prose,
      wordCount: scene1Prose.split(/\s+/).length, updatedAt: now,
    })
    await db.sceneTexts.add({
      id: 'st-edge-2', worldId, eventId: ev2Id, text: scene2Prose,
      wordCount: scene2Prose.split(/\s+/).length, updatedAt: now,
    })

    // Start parked at Chapter 1.
    const raw = localStorage.getItem('kathala-ui')
    const parsed = raw ? JSON.parse(raw) : { state: {}, version: 0 }
    parsed.state = {
      ...(parsed.state ?? {}),
      activeWorldId: worldId,
      activeEventId: ev1Id,
      eventByWorld: { ...(parsed.state?.eventByWorld ?? {}), [worldId]: ev1Id },
    }
    localStorage.setItem('kathala-ui', JSON.stringify(parsed))

    return { worldId, ev1Id, ev2Id, elizabethId, janeId, lydiaId, jekyllId }
  })

  await page.goto(`/#/worlds/${ids.worldId}/manuscript`, { waitUntil: 'load' })
  await settle(page)

  // On Scene 1 (all unattributed dialogue), turning Speech on displays a quiet notice instead of doing nothing silently.
  await page.getByRole('button', { name: 'Speech', exact: true }).click()
  const scenePanel = page.getByRole('complementary', { name: 'In this scene' })
  await expect(scenePanel.getByRole('status')).toHaveText('No speakers named in this scene.')
  await expect(scenePanel.locator('[data-speech-color]')).toHaveCount(0)

  // Advance cursor to Chapter 2 where the reveal happens and all 3 muted Bennets + Hyde speak.
  await page.evaluate(({ wId, ev2 }) => {
    const raw = localStorage.getItem('kathala-ui')
    const parsed = raw ? JSON.parse(raw) : { state: {}, version: 0 }
    parsed.state = {
      ...(parsed.state ?? {}),
      activeWorldId: wId,
      activeEventId: ev2,
      eventByWorld: { ...(parsed.state?.eventByWorld ?? {}), [wId]: ev2 },
    }
    localStorage.setItem('kathala-ui', JSON.stringify(parsed))
  }, { wId: ids.worldId, ev2: ids.ev2Id })
  await page.reload({ waitUntil: 'load' })
  await settle(page)

  await page.getByRole('button', { name: 'Speech', exact: true }).click()
  const main = page.getByRole('main')

  // 1. Revealed identity: both Hyde's named line and the bare line pinned to hydeId
  //    are credited to Dr Henry Jekyll via gate.identityOf.
  const jekyllMarks = main.locator(`[data-scene-event-id="${ids.ev2Id}"] mark[data-speech-speaker="${ids.jekyllId}"]`)
  await expect(jekyllMarks).toHaveCount(2)
  await expect(jekyllMarks.first()).toHaveAttribute('title', 'Dr Henry Jekyll')
  await expect(jekyllMarks.nth(1)).toHaveAttribute('title', 'Dr Henry Jekyll')

  // 2. Categorical speech palette: all 3 dusty-pink Bennets get 3 distinct high-contrast palette colours
  //    (not their muted raw charColors), and each underline matches her portrait frame in "In this scene".
  const rawMutedColors = new Set(['rgb(143, 109, 120)', 'rgb(154, 122, 130)', 'rgb(179, 108, 118)'])
  const bennetPairs: Array<[string, string]> = [
    [ids.elizabethId, 'Elizabeth Bennet'],
    [ids.janeId, 'Jane Bennet'],
    [ids.lydiaId, 'Lydia Bennet'],
  ]
  const bennetColors: string[] = []
  for (const [id, name] of bennetPairs) {
    const underline = await main
      .locator(`[data-scene-event-id="${ids.ev2Id}"] mark[data-speech-speaker="${id}"]`)
      .first()
      .evaluate((el) => getComputedStyle(el).textDecorationColor)
    expect(rawMutedColors.has(underline), `${name} underline should use categorical palette, not muted ${underline}`).toBe(false)
    bennetColors.push(underline)

    const row = scenePanel.getByRole('listitem').filter({ hasText: name })
    const frame = row.locator('[data-speech-color]')
    await expect(frame).toBeVisible()
    const borderColor = await frame.evaluate((el) => getComputedStyle(el).borderTopColor)
    expect(underline).toBe(borderColor)
  }
  expect(new Set(bennetColors).size).toBe(3)
})
