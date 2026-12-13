import { useMemo, useRef, useState } from 'react'
import { bibleOf } from '@/db/database'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Upload, Link2, Trash2 } from 'lucide-react'
import { useCharacter, useCharacters, deleteCharacter } from '@/db/hooks/useCharacters'
import { identityLinks } from '@/lib/characterIdentity'
import { updateCharacter } from '@/db/hooks/useCharacters'
import { storeBlob } from '@/db/hooks/useBlobs'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { NotReachedYet } from '@/components/NotReachedYet'
import { LinkImageButton } from '@/components/LinkImageButton'
import { PortraitImage } from '@/components/PortraitImage'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger, TabsContent, TabCount } from '@/components/ui/tabs'
import { useGoalsForCharacter } from '@/db/hooks/useCharacterGoals'
import { useCharacterRelationships } from '@/db/hooks/useRelationships'
import { useMembershipsForCharacter } from '@/db/hooks/useFactions'
import { useLorePagesForEntity } from '@/db/hooks/useLore'
import { useCharacterSnapshots } from '@/db/hooks/useSnapshots'
import { useWorldEvents, useWorldChapters } from '@/db/hooks/useTimeline'
import { computeCharacterAppearances } from '@/lib/characterAppearances'
import { changeAt } from '@/lib/characterNames'
import { sortKeysByEvent } from '@/lib/spoilers'
import { useActiveEventId } from '@/store'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { OnlyInThisBook, useDeleteWords } from '@/features/worlds'
import { OverviewTab } from './tabs/OverviewTab'
import { CurrentStateTab } from './tabs/CurrentStateTab'
import { HistoryTab } from './tabs/HistoryTab'
import { AppearancesTab } from './tabs/AppearancesTab'
import { SpeechTab } from './tabs/SpeechTab'
import { RelationshipsTab } from './tabs/RelationshipsTab'
import { RelatedLoreSection } from '@/features/lore'
import { FactionsTab } from './tabs/FactionsTab'
import { GoalsTab } from './tabs/GoalsTab'
import { useBookSpeech } from '@/db/hooks/useSpeech'
import { Menu, MenuItem } from '@/components/ui/menu'

export default function CharacterDetailView() {
  const { worldId, characterId } = useParams<{ worldId: string; characterId: string }>()
  const navigate = useNavigate()
  const character = useCharacter(characterId ?? null)
  /*
    The tab lives in the query string so somewhere else can send you to it.
    The Arc grid and the chapter-detail cast rows both point at a character's
    Current State for a particular scene, and "go to the character, then find
    the tab" is two of the six-to-eight clicks that recording one state used to
    cost. `replace` so a run of these does not fill the back button.
  */
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') ?? 'overview'
  const selectTab = (next: string) => {
    const params = new URLSearchParams(searchParams)
    if (next === 'overview') params.delete('tab')
    else params.set('tab', next)
    setSearchParams(params, { replace: true })
  }

  const gate = useGate()
  const [confirmOpen, setConfirmOpen] = useState(false)
  // In a series, the delete says which books it takes them from (issue #698, part 4).
  const deleteWords = useDeleteWords(worldId, character, 'character', 'This removes the character and all their snapshots. Undo brings them back.')
  const [portraitLinkOpen, setPortraitLinkOpen] = useState(false)
  const portraitFileRef = useRef<HTMLInputElement>(null)

  // CH-3: each count comes from the same hook the tab itself reads, so the
  // number on the tab and the list behind it cannot disagree.
  const goals = useGoalsForCharacter(characterId ?? null)
  const relationships = useCharacterRelationships(characterId ?? null)
  const memberships = useMembershipsForCharacter(characterId ?? null)
  const lorePages = useLorePagesForEntity(worldId ?? null, characterId ?? null)
  const snapshots = useCharacterSnapshots(characterId ?? null)


  const worldEvents = useWorldEvents(character?.worldId ?? null)
  const worldChapters = useWorldChapters(character?.worldId ?? null)
  const appearances = computeCharacterAppearances({
    characterId: characterId ?? '',
    events: worldEvents,
    chapters: worldChapters,
  })
  const appearanceCount = appearances.present.length + appearances.mentioned.length + appearances.remote.length
  const bookSpeech = useBookSpeech(worldId ?? character?.worldId ?? null)
  const speechCount = useMemo(
    () => (characterId ? bookSpeech.allTurns.filter((t) => t.speakerId === characterId).length : 0),
    [bookSpeech.allTurns, characterId],
  )

  /*
    What the book calls them at the time cursor, where that is not their own
    name — a writer sees *Aragorn* everywhere, and is told that at Bree he is
    still *Strider*. A reader is already shown the name in effect (`gate.names`).
  */
  const activeEventId = useActiveEventId()
  const calledHere = useMemo(() => {
    if (gate.active || !character?.nameChanges?.length || !activeEventId) return null
    const keys = sortKeysByEvent(worldEvents, new Map(worldChapters.map((c) => [c.id, c.number])))
    const cursor = keys.get(activeEventId)
    if (cursor === undefined) return null
    const change = changeAt(character, cursor, (id) => keys.get(id))
    const name = change?.name.trim()
    if (!change || !name || name === character.name) return null
    // From the chapter the name changes in — not the cursor's, which moved the line with it.
    const chapterId = worldEvents.find((e) => e.id === change.eventId)?.chapterId
    const number = worldChapters.find((c) => c.id === chapterId)?.number
    return { name, from: number === undefined ? null : `Ch. ${number}` }
  }, [gate.active, character, activeEventId, worldEvents, worldChapters])

  /*
    Who else they are — Hyde, revealed to be Jekyll; Jekyll, who is also Hyde.
    Read from the roster as this person is shown it: a reader's has no link they
    have not reached, and nobody they have not met, so before the reveal there
    is nothing here at all. A writer is told where the reveal is.
  */
  const roster = useCharacters(character?.worldId ?? null)
  const links = useMemo(() => identityLinks(roster, characterId ?? ''), [roster, characterId])
  const shownAs = gate.identityOf(characterId ?? '')
  // A reader's roster is grouped (Part 2b): who else this person is comes with them, not from the roster.
  const alsoShown = roster.find((c) => c.id === characterId)?.alsoAs ?? []
  const revealAt = (eventId: string | undefined) => {
    if (gate.active || !eventId) return null
    const chapterId = worldEvents.find((e) => e.id === eventId)?.chapterId
    const number = worldChapters.find((c) => c.id === chapterId)?.number
    return number === undefined ? null : `Ch. ${number}`
  }

  /*
    An empty tab is an answer to a writer and a dead end to a reader.

    CH-3 draws a count of 0 rather than leaving the tab off, because for the
    person writing the book *none* is a finding — nobody has given this
    character a goal yet. A reader cannot act on that: a blind reader run opened
    Mr Swales and found four tabs reading Goals 0, Relationships 0, Lore 0,
    Factions 0, one click each to a panel explaining how to fill it in — one of
    them advising them to "type @ in a scene's draft", on a screen where there
    are no scene drafts.

    So while reading, a tab with nothing behind it is not offered. Overview and
    Current State always are: they answer "who is this again", which is the
    whole reason the page is open.
  */
  const tabCounts: Record<string, number> = {
    history: snapshots.length,
    appearances: appearanceCount,
    speech: speechCount,
    goals: goals.length,
    relationships: relationships.length,
    lore: lorePages.length,
    factions: memberships.length,
  }
  /*
    Named, rather than left to a lookup that answers 0 for anything it has not
    heard of. `state` was never a key in `tabCounts`, so `hasTab('state')` was
    `(undefined ?? 0) > 0` — false for every reader — and `activeTab` snapped
    back to overview. The tab rendered and did nothing: a blind reader run
    clicked Current State on Mercédès four times and stayed on Overview.

    That is the exact opposite of what the note above promises, and the promise
    was the older of the two. A set that says which tabs are unconditional keeps
    them unconditional; a missing count still hides a tab a reader cannot use,
    which is the safe direction for the rest.
  */
  const ALWAYS_OFFERED = new Set(['overview', 'state'])
  const hasTab = (name: string) =>
    ALWAYS_OFFERED.has(name) || !gate.active || (tabCounts[name] ?? 0) > 0
  /*
    A tab can be addressed by URL, and a reader arriving at `?tab=goals` on a
    character with none would otherwise land on a panel with no way back to it.
    Falling back is what the tab strip already shows them.
  */
  const activeTab = hasTab(tab) ? tab : 'overview'

  if (!character) {
    return (
      <div className="flex h-full items-center justify-center text-[hsl(var(--muted-foreground))]">
        Character not found.
      </div>
    )
  }

  /*
    Part 2b: past a reveal the reader has reached, Hyde is Jekyll — so Hyde's
    address, from an old link or a bookmark, opens the one page there is. The
    tab is kept, so a link to Hyde's History lands on the person's History.
  */
  if (shownAs !== character.id) {
    return <Navigate to={{ pathname: `/worlds/${worldId}/characters/${shownAs}`, search: searchParams.toString() ? `?${searchParams}` : '' }} replace />
  }

  // Listed nowhere while unmet, but the page behind the listing rendered in
  // full for anyone who arrived by URL or by an older link.
  if (gate.active && !gate.isRevealed(character.id)) {
    return <NotReachedYet what="character" />
  }

  async function handlePortraitUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !worldId) return
    const blob = await storeBlob(bibleOf(worldId), file)
    await updateCharacter(character!.id, { portraitImageId: blob.id })
  }

  async function handleDelete() {
    await deleteCharacter(character!.id)
    navigate(`/worlds/${worldId}/characters`)
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3">
        <Button variant="ghost" size="icon" aria-label="Back to characters" className="h-8 w-8" onClick={() => navigate(`/worlds/${worldId}/characters`)}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Button>

        {/* Portrait */}
        <div className="relative">
          <PortraitImage
            imageId={character.portraitImageId}
            alt={character.name}
            className="h-12 w-12 rounded-full object-cover"
            fallbackClassName="h-12 w-12 rounded-full"
            zoomable
          />
          {/*
            CH-5: two 12px icons sat 2px apart in a pill on the bottom edge of a
            48px avatar. Enlarging them in place was not available — `.pw-tap`
            only works on well-spaced standalone controls, since two adjacent
            ones would give overlapping 44px hit areas — so the pair is the
            problem, not their size. One menu trigger instead, the same one the
            review settled on for TL-3, EV-5, CH-4 and LORE-1, which carries
            `.pw-tap` and a name of its own.
          */}
          {!gate.active && (
            <div className="absolute -bottom-1.5 -right-1.5 rounded-full bg-[hsl(var(--accent))]">
              {/*
                Dense: no 44px overlay. Centred on a 24px button at the avatar's
                corner, it covered the 48px portrait's middle, so a tap on the
                portrait opened this menu and never the picture (UX-2-9). The
                portrait is the large target here, and the menu its corner.
              */}
              <Menu
                label={`Portrait for ${character.name}`}
                triggerClassName="h-6 w-6 rounded-full"
                dense
              >
                <MenuItem icon={Upload} label="Upload an image" onClick={() => portraitFileRef.current?.click()} />
                <MenuItem icon={Link2} label="Link by URL" onClick={() => setPortraitLinkOpen(true)} />
              </Menu>
              <input
                ref={portraitFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                aria-label="Upload portrait image"
                onChange={handlePortraitUpload}
              />
              {worldId && (
                <LinkImageButton
                  worldId={bibleOf(worldId)}
                  onLinked={(blobId) => updateCharacter(character!.id, { portraitImageId: blobId })}
                  controlledOpen={portraitLinkOpen}
                  onOpenChange={setPortraitLinkOpen}
                />
              )}
            </div>
          )}
        </div>

        <div>
          {/* The identity block: portrait, name, aliases, and nothing repeated
              below (CH-2). The aliases were a bare list under the name, which
              reads as a second name rather than as other names. */}
          <h2 className="text-base font-semibold text-[hsl(var(--foreground))]">{character.name}</h2>
          {!gate.active && <div className="mt-1"><OnlyInThisBook bookId={worldId} entity={character} kind="character" /></div>}
          {links.revealedAs && (
            <p className="text-xs text-[hsl(var(--foreground))]">
              Revealed to be{' '}
              <Link to={`/worlds/${worldId}/characters/${links.revealedAs.id}`} className="font-medium underline underline-offset-2">
                {links.revealedAs.name}
              </Link>
              {revealAt(character.revealedAs?.eventId) && ` at ${revealAt(character.revealedAs?.eventId)}`}
            </p>
          )}
          {alsoShown.length > 0 && (
            <p className="text-xs text-[hsl(var(--foreground))]">
              Also {alsoShown.map((a) => a.name).join(', ')}
            </p>
          )}
          {links.alsoAs.length > 0 && (
            <p className="text-xs text-[hsl(var(--foreground))]">
              Also{' '}
              {links.alsoAs.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ', '}
                  <Link to={`/worlds/${worldId}/characters/${c.id}`} className="font-medium underline underline-offset-2">{c.name}</Link>
                  {revealAt(c.revealedAs?.eventId) && ` (revealed at ${revealAt(c.revealedAs?.eventId)})`}
                </span>
              ))}
            </p>
          )}
          {calledHere && (
            <p className="text-xs text-[hsl(var(--foreground))]">
              Called <span className="font-medium">{calledHere.name}</span>{calledHere.from && ` from ${calledHere.from}`}
            </p>
          )}
          {character.aliases.length > 0 && (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              Also known as {character.aliases.join(', ')}
            </p>
          )}
        </div>

        {/* CH-4: delete was the only icon in this header, top right, drawn like
            any other — the most destructive act on the screen with nothing
            implying weight. See `src/components/ui/menu.tsx`. */}
        {!gate.active && (
          <Menu label={`More actions for ${character.name}`} className="ml-auto" triggerClassName="h-8 w-8">
            <MenuItem icon={Trash2} label="Delete character" danger onClick={() => setConfirmOpen(true)} />
          </Menu>
        )}
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${character.name}"?`}
        description={deleteWords}
        onConfirm={handleDelete}
      />

      {/* Tabs */}
      <div className="flex-1 overflow-auto p-4">
        <Tabs value={activeTab} onValueChange={selectTab}>
          <TabsList className="mb-4">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="state">Current State</TabsTrigger>
            {hasTab('history') && <TabsTrigger value="history">History<TabCount n={snapshots.length} /></TabsTrigger>}
            {/*
              Scenes on stage, and the mentions said apart: one number for both
              read "37 appearances" for a man who is never on stage (writer run 8).
            */}
            {hasTab('appearances') && (
              <TabsTrigger value="appearances">
                Appearances<TabCount n={appearances.present.length} />
                {appearances.remote.length > 0 && (
                  <span className="ml-1 text-[11px] font-normal tabular-nums">· {appearances.remote.length} on the phone</span>
                )}
                {appearances.mentioned.length > 0 && (
                  <span className="ml-1 text-[11px] font-normal tabular-nums">· {appearances.mentioned.length} mentioned</span>
                )}
              </TabsTrigger>
            )}
            {hasTab('speech') && <TabsTrigger value="speech">Speech<TabCount n={speechCount} /></TabsTrigger>}
            {hasTab('goals') && <TabsTrigger value="goals">Goals<TabCount n={goals.length} /></TabsTrigger>}
            {hasTab('relationships') && <TabsTrigger value="relationships">Relationships<TabCount n={relationships.length} /></TabsTrigger>}
            {hasTab('lore') && <TabsTrigger value="lore">Lore<TabCount n={lorePages.length} /></TabsTrigger>}
            {hasTab('factions') && <TabsTrigger value="factions">Factions<TabCount n={memberships.length} /></TabsTrigger>}
          </TabsList>
          <TabsContent value="overview">
            <OverviewTab character={character} />
          </TabsContent>
          <TabsContent value="state">
            <CurrentStateTab character={character} />
          </TabsContent>
          <TabsContent value="history">
            <HistoryTab character={character} />
          </TabsContent>
          <TabsContent value="appearances">
            <AppearancesTab character={character} />
          </TabsContent>
          <TabsContent value="speech">
            <SpeechTab character={character} bookSpeech={bookSpeech} />
          </TabsContent>
          <TabsContent value="goals">
            <GoalsTab character={character} />
          </TabsContent>
          <TabsContent value="relationships">
            <RelationshipsTab character={character} />
          </TabsContent>
          <TabsContent value="lore">
            <RelatedLoreSection worldId={worldId ?? ''} entityId={character.id} entityName={character.name} />
          </TabsContent>
          <TabsContent value="factions">
            <FactionsTab character={character} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
