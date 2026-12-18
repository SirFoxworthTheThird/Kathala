import { useState, useEffect, useId, useMemo, useRef } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useOverlayFocus } from '@/lib/useOverlayFocus'
import { X, ChevronDown, ChevronRight, Search, ArrowRight } from 'lucide-react'
import { useAppStore } from '@/store'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { activeNavSegment } from '@/components/navItems'
import {
  filterHelpTopics,
  partitionHelpTopics,
  topicTitle,
  type HelpTopicId,
  type HelpTopicMeta,
} from '@/lib/helpTopics'

// ── Copy primitives ───────────────────────────────────────────────────────────

function WriterOnly({ children }: { children: React.ReactNode }) {
  const gate = useGate()
  return gate.active ? null : <>{children}</>
}

function ReaderOnly({ children }: { children: React.ReactNode }) {
  const gate = useGate()
  return gate.active ? <>{children}</> : null
}

function P({ children }: { children: React.ReactNode }) {
  return <p>{children}</p>
}

function B({ children }: { children: React.ReactNode }) {
  return <span className="font-semibold text-[hsl(var(--foreground))]">{children}</span>
}

function List({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-4 marker:text-[hsl(var(--muted-foreground))]">{children}</ul>
}

function Item({ children }: { children: React.ReactNode }) {
  return <li>{children}</li>
}

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-[hsl(var(--ring)/0.3)] bg-[hsl(var(--accent))] px-3 py-2 text-[hsl(var(--foreground))]">
      <span className="font-semibold">Tip: </span>{children}
    </div>
  )
}

function KbdRow({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <div className="flex shrink-0 items-center gap-1">
        {keys.map((k, i) => (
          <span key={i}>
            <kbd className="rounded border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-1.5 py-0.5 font-mono text-[11px] text-[hsl(var(--foreground))]">{k}</kbd>
            {i < keys.length - 1 && <span className="mx-0.5 text-[hsl(var(--muted-foreground))]">+</span>}
          </span>
        ))}
      </div>
    </div>
  )
}

// ── Topic content registry (compile-time complete over HelpTopicId) ───────────

const TOPIC_BODY: Record<HelpTopicId, () => React.ReactNode> = {
  'reading-a-book': () => (
    <>
      <P>This world is a companion to a book you are reading. It shows only what the story has introduced by the point you have reached, so you can look anything up without spoilers.</P>
      <List>
        <Item><B>Your place</B> is the chapter and scene named in the top bar. Set it with <B>Read to here</B> on a chapter row under <B>Book → Cards</B> (the dashboard notice links straight there), or step one scene at a time with <B>‹</B> and <B>›</B>. Opening a scene, search result, or character history never moves your place.</Item>
        <Item><B>Book → Read</B> gives you <B>Contents</B> to jump between reached chapters, typography controls (font and size), <B>Read aloud</B>, and <B>Notes for the author</B> when beta-reading a manuscript.</Item>
        <Item><B>In this scene &amp; Speech</B> — open <B>In this scene</B> beside the prose to see who is present without leaving the page. Turn on <B>Speech</B> in the reader row to underline each speaker's dialogue in a distinct colour; <B>In this scene</B> frames each speaking character's portrait in their matching colour.</Item>
        <Item><B>What is hidden</B> is counted on the dashboard. Unreached chapters stay closed (their titles stay visible like a table of contents), and revealed identities stay separate until the reveal scene.</Item>
        <Item><B>Knowledge</B> shows who knows a given secret and by which chapter they learned it — a question the book itself cannot answer without a re-read.</Item>
      </List>
      <P>The <B>✕</B> beside your place (and in the bottom chapter bar) drops back to the whole world — every character, place, and subplot. It asks first so you do not spoil yourself by accident. To edit the world as a writer instead, turn reading mode off in <B>World settings</B>.</P>
    </>
  ),

  'getting-started': () => (
    <>
      <P>The world selector is your shelf. Everything stays locally in your browser with no account required.</P>
      <List>
        <Item><B>Library</B> — open ready-made books alongside your shelf on desktop or via the Library button.</Item>
        <Item><B>Create or import</B> — start a blank world, <B>Import Manuscript</B> from Markdown, plain text, or Word (<code>.docx</code>), <B>Generate World from AI</B> from a synopsis, or restore a <code>.pwk</code> backup (with its optional <code>.pwb</code> images file).</Item>
        <WriterOnly>
          <Item><B>Setup guide</B> — a blank world opens a short, skippable guide to create your timeline, opening scene, and first character.</Item>
          <Item><B>Series &amp; sequels</B> — use a world's menu to <B>Start a sequel</B> or link books into a <B>Series</B> sharing one world bible (characters, places, items, factions, lore, research, and custom fields), with its own series cover and cross-book reading order.</Item>
        </WriterOnly>
        <Item><B>Offline install</B> — install Kathala from your browser's install option to run it offline like a desktop or mobile app.</Item>
      </List>
    </>
  ),

  'navigation': () => (
    <>
      <P>On desktop, the left navigation rail shows your everyday screens (<B>Dashboard</B>, <ReaderOnly><B>Book</B></ReaderOnly><WriterOnly><B>Manuscript</B></WriterOnly>, <B>Characters</B>, <B>Maps</B>) and expands on hover. Click the pin at the bottom of the rail to keep labels open. On phones and narrow windows, use the <B>☰</B> menu in the top bar.</P>
      <P>Additional screens live under the collapsible <B>Story tools</B> section. Pin any individual Story tool so it stays visible even when the group is collapsed.</P>
    </>
  ),

  'dashboard': () => (
    <>
      <P>The <B>Dashboard</B> summarises your project and links to its timeline, cast, maps, relationships, items, snapshot coverage, continuity results, recent scenes, revisions, and writing progress.</P>
      <List>
        <Item><B>Cast Balance</B> shows how evenly characters appear across the story.</Item>
        <Item><B>Plot Threads &amp; Motifs</B> — create threads and recurring motifs on the Dashboard, then attach them to scenes.</Item>
        <Item><B>Writing Progress</B> records daily word counts and <B>Sprints</B> (started from the Page or Focus mode) against your word target and optional deadline in World Settings.</Item>
      </List>
    </>
  ),

  'time-cursor': () => (
    <>
      <P>Kathala is built around one idea: <B>every entity has a state that changes over time</B>. Time is measured in scenes, grouped into chapters.</P>
      <P>The scene selector beside the world name and the <B>timeline bar</B> at the bottom are two views of the same time cursor. Choosing a scene updates character locations, item custody and placements, relationship states, and other time-aware data to that exact moment — without ever modifying your data.</P>
      <Tip>Set the time cursor before opening a character or the map to see their state at that moment in the story.</Tip>
    </>
  ),

  'snapshots': () => (
    <>
      <P>State changes are stored as <B>snapshot records</B> — explicit saves for a character, item, location, or relationship at a specific scene.</P>
      <P>When no snapshot exists at the current scene, Kathala looks back and shows the <B>last known state</B>. This is the delta model: you only record what changes.</P>
      <P>Use <B>Save State</B> while a scene is active to create or update a snapshot. Character and item History views show the saved record across story time.</P>
      <Tip>A new chapter starts from the ending state of the preceding chapter on the same timeline, so you only need to record later changes.</Tip>
    </>
  ),

  'manuscript': () => (
    <>
      <P>Chapters hold <B>scenes</B> — the true unit of story time. Move through them with the timeline bar, or switch between <B>Narrative</B> reading order and <B>Chronological</B> in-world order to inspect flashbacks and flash-forwards.</P>
      <WriterOnly>
        <List>
          <Item><B>Cards</B> — multi-select scenes (checkboxes or Shift+click) to bulk-move, bulk-delete, or bulk-tag, and drag chapters or scenes in the binder to reorder.</Item>
          <Item><B>Page</B> — write the whole book as one document: <code>#</code> for chapters, <code>##</code> for scenes. Type a heading on its own line to split a scene or start a chapter; delete a heading line to join it to the one before. <B>Ctrl+Z</B> undoes typing, splits, and joins. Launch <B>Focus mode</B> or a timed <B>Sprint</B> right from the Page.</Item>
          <Item><B>Read</B> — review your book with Export, Find &amp; replace, Notes, Drafts, <B>Prose pass</B>, <B>Speech pass</B>, <B>Read aloud</B>, and word goals.</Item>
          <Item><B>Multiple timelines</B> — add timelines for frame narratives or alternate histories; linked timelines display stacked tracks in the bottom bar.</Item>
        </List>
      </WriterOnly>
      <P>Use <B>Compare chapters</B> in the timeline bar to see what changed between any two story points.</P>
    </>
  ),

  'prose-speech': () => (
    <>
      <List>
        <Item><B>Prose pass</B> (on <B>Manuscript → Read</B>) underlines craft and spoiler findings — echoes, passive voice, weak verbs, filter words, adverbs, clichés, and mentions of characters or lore before they are introduced. Dismiss intentional choices, turn any finding into a prose note, or tune sensitivity in <B>World settings → Prose checks</B>.</Item>
        <Item><B>Speech pass</B> (beside Prose pass on Read) extracts spoken lines across quotation marks, quotation dashes (<code>—</code>, <code>–</code>, <code>―</code>, and ASCII <code>--</code>), guillemets (<code>«…»</code>, <code>»…«</code>), and corner brackets (<code>「…」</code>, <code>『…』</code>), attributing speakers from each scene's cast and narration without English-only rules.</Item>
        <Item><B>Pinning &amp; tuning</B> — click any spoken line to filter by speaker, pin the right speaker, or mark a sign or epigraph as <B>Not dialogue</B>. Pins stay anchored across edits and travel in <code>.pwk</code> backups. If your book mixes punctuation styles, pick one under <B>World settings → Prose checks → Dialogue punctuation</B>.</Item>
      </List>
    </>
  ),

  'notes-revisions': () => (
    <>
      <List>
        <Item><B>Notes on the prose</B> — select any passage on <B>Manuscript → Read</B> to attach an anchored note, reply to it, or import <B>beta-reader notes</B> sent back from reading mode. Notes follow their words across scene splits and joins.</Item>
        <Item><B>Bring in edits</B> — import an edited Word (<code>.docx</code>) copy of your manuscript to review tracked changes, untracked edits, and comments scene by scene, accepting or rejecting each change individually.</Item>
        <Item><B>Revisions</B> — track a checklist of revision tasks on the Dashboard and inside each chapter, linked to chapters, scenes, characters, prose notes, or continuity findings.</Item>
        <Item><B>Drafts</B> — save named snapshots of the manuscript (e.g. "First draft") and compare what changed scene by scene against your current text.</Item>
      </List>
    </>
  ),

  'find-export': () => (
    <>
      <P>On the Manuscript's Page and Read, use <B>Find &amp; Replace</B> across every scene, or export the book as Markdown, HTML, plain text, Word (<code>.docx</code>), EPUB, or PDF (<B>Reading copy</B>, <B>Print interior</B>, or <B>Submission</B> layouts). A scene's revision <B>History</B> is on its card.</P>
    </>
  ),

  'structure': () => (
    <>
      <P><B>Structure</B> (under Story tools) maps your scenes onto story-beat templates across acts so you can spot missing turns or out-of-order beats.</P>
      <P>The <B>How the book divides</B> bar compares your actual chapter spans across Acts 1, 2, and 3 against the conventional 25 / 50 / 25 split.</P>
    </>
  ),

  'writers-brief': () => (
    <>
      <P>The <B>Brief</B> panel (scroll icon in the top bar) is a live summary of the active scene: chapter, in-world date, nearby scenes, present characters and their states, active relationships, item custody and placements, and relevant lore.</P>
      <List>
        <Item>Carried-forward character states are labelled, and when a world calendar and birth date are set, the brief shows each character's age at the active scene.</Item>
        <Item><B>Lore</B> lists pages linked to present characters plus any page whose <B>revealed at</B> scene matches the current one (marked <B>NEW</B>). Click a card to open it.</Item>
      </List>
    </>
  ),

  'undo-recent': () => (
    <>
      <P>Use the <B>Undo</B> and <B>Redo</B> buttons in the top bar (or <B>Ctrl+Z</B> and <B>Ctrl+Shift+Z</B> / <B>Ctrl+Y</B>) to step backward and forward through edits across your world.</P>
      <P>Open <B>Recent changes</B> (clock icon in the top bar) to inspect the history of recorded edits and jump back to an earlier point.</P>
    </>
  ),

  'characters': () => (
    <>
      <P>Each character page offers up to nine tabs: <B>Overview</B>, <B>Current State</B>, <B>History</B>, <B>Appearances</B>, <B>Speech</B>, <B>Goals</B>, <B>Relationships</B>, <B>Lore</B>, and <B>Factions</B>. <ReaderOnly>While reading, tabs with nothing recorded yet stay hidden.</ReaderOnly></P>
      <List>
        <Item><B>Current State</B> shows location, alive status, carried items, travel mode, and notes at the active scene.<WriterOnly> Hit <B>Save State</B> to create or update the snapshot.</WriterOnly></Item>
        <Item><B>Appearances &amp; Speech</B> — <B>Appearances</B> collects scenes where they are present, mentioned, or POV; <B>Speech</B> gathers their attributed spoken lines<WriterOnly> along with verbal patterns and distinctive words across the book</WriterOnly><ReaderOnly> from scenes you have reached</ReaderOnly>.</Item>
        <Item><B>Goals, Lore &amp; Factions</B> track motivations over story time, linked reference pages, and time-aware memberships.</Item>
        <WriterOnly>
          <Item><B>Portraits, colours &amp; aliases</B> — upload or link a portrait, pick a colour for Arc cells, maps, and speech highlights, set a birth date (when a calendar is enabled), or record <B>revealed identities</B> that merge at a chosen reveal scene.</Item>
          <Item><B>Generate with AI</B> adds or updates characters by name in batches without duplicates.</Item>
        </WriterOnly>
      </List>
      <P>The <B>Arc</B> view (in Story tools) visualises every character's location journey across the timeline as a colour-coded grid.</P>
    </>
  ),

  'relationships': () => (
    <>
      <P>The <B>Relations</B> screen (under Story tools) has two tabs: <B>Network</B> and <B>Family tree</B>.</P>
      <List>
        <Item><B>Network</B> displays relationships (allies, rivals, family…) with sentiment, strength, and per-scene snapshot changes. Drag nodes, use <B>Focus on one character</B> (with depth control) for large casts, or toggle the <B>Factions overlay</B>.</Item>
        <Item><B>Family tree</B> draws parent and partner lineages across generations from family relationships.</Item>
        <WriterOnly>
          <Item>Relationships can be <B>bidirectional</B> or directed, and <B>Generate with AI</B> adds relationships and scene-based changes in bulk for existing characters.</Item>
        </WriterOnly>
      </List>
    </>
  ),

  'items': () => (
    <>
      <P>Items live under <B>Story tools → Items</B>. Each item can have a description, tags, and an image.</P>
      <List>
        <Item><B>Custody &amp; placements</B> — track who holds or carries an item from a scene onward (including hand-offs and <B>collective items</B> held by several people) alongside where it sits on a map.</Item>
        <Item><B>History &amp; Lore</B> — follow condition and notes across scenes using the same delta model as characters, and view linked lore pages.</Item>
        <WriterOnly>
          <Item><B>Cross-timeline &amp; AI</B> — link items that cross timelines in the Timeline Relationships panel, or use <B>Generate with AI</B> to add or update items by name.</Item>
        </WriterOnly>
      </List>
    </>
  ),

  'factions': () => (
    <>
      <P>The <B>Factions</B> screen (under Story tools) groups characters by allegiance, organisation, or affiliation.</P>
      <List>
        <Item>Each faction lists its <B>members</B> (with roles, start and end scenes, and notes), <B>faction-to-faction stances</B> (allied, hostile…), and <B>Territories</B> (map regions and locations).</Item>
        <Item>Memberships appear on each character's <B>Factions</B> tab, and the <B>Factions overlay</B> colours nodes in the Relationship Graph and cells in Arc View.</Item>
        <WriterOnly>
          <Item>Assign an <B>owning faction</B> from any map region or location panel, or use <B>Generate with AI</B> to add or merge factions and memberships.</Item>
        </WriterOnly>
      </List>
      <WriterOnly>
        <Tip>Set start and end scenes on memberships to track shifting allegiances without losing the historical record.</Tip>
      </WriterOnly>
    </>
  ),

  'lore': () => (
    <>
      <P>The <B>Lore</B> section (under Story tools) is a wiki-style reference for your world — magic systems, history, languages, and background organised into colour-coded <B>categories</B>.</P>
      <P>Pages can be linked to characters, items, and locations so they appear on those detail pages<WriterOnly> and in the <B>Writer's Brief</B></WriterOnly>.</P>
      <WriterOnly>
        <P>Each page has a <B>markdown editor</B> with preview toggle, tags, <B>Revealed at</B> (clock icon — pick the scene when this lore is revealed so the <B>Revealed</B> filter hides unrevealed pages at the cursor), and <B>Link entities</B> (chain icon). <B>Generate with AI</B> adds or updates pages and creates categories automatically.</P>
        <Tip>Use the Revealed filter while writing to see only what your characters know so far — keeps you from accidentally referencing unrevealed lore.</Tip>
      </WriterOnly>
    </>
  ),

  'knowledge': () => (
    <>
      <P>The <B>Knowledge</B> tracker (under Story tools) records facts, when the reader learns them, and which characters discover them at which scenes — useful for mysteries, secrets, and dramatic irony.</P>
      <WriterOnly>
        <P>After one character learns a fact, <B>Might also know</B> suggests characters who later shared a scene with someone who knew it. Accept only the reveals that actually happened.</P>
        <P><B>Generate with AI</B> can add facts and reveals in bulk, matching character names and scene titles that already exist.</P>
      </WriterOnly>
    </>
  ),

  'custom-fields': () => (
    <>
      <P>Define your own typed fields in <B>World settings → Custom fields</B> for <B>characters</B>, <B>places</B>, and <B>items</B> — text, long text, numbers (with optional units), single or multiple choices, yes/no, links to other entities, or dates.</P>
      <P>A field can be <B>fixed</B> (one value per entity) or <B>over time</B> (recorded at a scene and resolved at the time cursor, just like snapshots).</P>
    </>
  ),

  'research': () => (
    <>
      <P><B>Research</B> (under Story tools) keeps reference material alongside what it informs: uploaded <B>Files</B> (images and PDFs, stored locally), web <B>Links</B> (nothing is fetched from them), and pasted text <B>Clippings</B> with their source and notes.</P>
      <P>Attach any research item to the whole world or to specific scenes, places, characters, or items so it stays one click away while writing.</P>
    </>
  ),

  'maps': () => (
    <>
      <P>Maps display location markers, character pins, <B>routes</B> (roads, rivers, trails, sea routes, borders), <B>regions</B> (filled polygons with per-scene status), and free-text <B>annotations</B>.</P>
      <List>
        <Item><B>Sub-maps</B> — location markers can link to another map layer; click the ⤵ badge to drill in and the back button to return.</Item>
        <Item><B>Filter bar</B> — toggle journey trails, character labels, sub-map links, label-density mode, or focus on one character.</Item>
        <WriterOnly>
          <Item><B>Editing</B> — upload any image (or start without one), click to place markers, drag characters onto locations, click <B>T</B> for annotations, or use <B>Replace image</B> to swap the background while optionally scaling coordinates.</Item>
        </WriterOnly>
      </List>
      <WriterOnly>
        <Tip>Right-click the map canvas for quick actions: add location, add label, start a route or region from that point.</Tip>
      </WriterOnly>
    </>
  ),

  'map-scale': () => (
    <>
      <P><WriterOnly>Calibrate a map by clicking the <B>ruler icon</B> and selecting two known points, then entering the real-world distance (km, miles, leagues…). </WriterOnly>On calibrated maps, use the <B>measure tool</B> (ruler) to draw a line between any two points and read off the distance.<WriterOnly> Travel-time checks in the Continuity checker also use this scale together with the travel modes in <B>World Settings</B>.</WriterOnly></P>
    </>
  ),

  'map-levels': () => (
    <>
      <P>Maps can have multiple <B>levels</B> for floors of the same place (such as a dungeon, ground floor, upper floor, and tower). The floor switcher changes levels while preserving pan and zoom so aligned rooms stay in view.</P>
      <P>Every floor is a full map with its own locations, routes, and regions, and levels can sit inside sub-maps. Parent maps still show characters at the building's marker.</P>
    </>
  ),

  'film-strip': () => (
    <>
      <P>Click a character pin on the map to open the <B>film strip</B> — a horizontal bar at the bottom showing every location that character visited, in order.</P>
      <P>Click any stop in the film strip to jump to that scene in the timeline without leaving the map.</P>
    </>
  ),

  'playback': () => (
    <>
      <P>Hit <B>▶ Play</B> in the timeline bar to animate character movement across the map scene by scene. Characters follow matching route geometry when available, or move in a straight line otherwise.</P>
      <P>When a character crosses into a sub-map, the camera zooms out, switches layers, and zooms back in. A <B>story notes overlay</B> shows the chapter title, synopsis, and character status notes at Slow, Normal, or Fast speed.</P>
    </>
  ),

  'arc-view': () => (
    <>
      <P>The <B>Arc</B> screen (under Story tools) shows a grid across story time: <B>Characters</B> or <B>Factions</B> as rows, and <B>Chapters</B> or <B>Scenes</B> as columns.</P>
      <P>Character cells show status, location, notes, and inherited state; the <B>inventory sparkline</B> tracks carried items over time. Use search, timeline filters, and Factions, Goals, scene Status, or POV overlays — or export the grid as a PNG.</P>
    </>
  ),

  'calendar': () => (
    <>
      <P>When a world calendar is enabled, in-world day numbers appear as named months, dates, years, and an optional era suffix. The <B>Calendar</B> view (under Story tools) lays scenes onto month grids.</P>
      <WriterOnly>
        <P>Configure the calendar in <B>World Settings</B>. Click a scene on the calendar to open it, or drag it to another day to pin its in-world date for fixed dates, flashbacks, or flash-forwards. Add a birth date in a character's Overview tab to calculate their age in Writer's Brief.</P>
      </WriterOnly>
    </>
  ),

  'timeline-links': () => (
    <>
      <P>Link multiple timelines for <B>Frame narratives</B> (outer/inner story), <B>Historical echoes</B> (scenes repeating across eras), <B>Embedded fiction</B>, or <B>Alternate timelines</B>.</P>
      <P>Add character, location, or document anchors, pair inner and outer scenes with <B>sync points</B> for playback, and track <B>cross-timeline artifacts</B>. On the map, frame narratives render <B>ghost pins</B> and historical echoes render <B>echo rings</B>.</P>
    </>
  ),

  'continuity': () => (
    <>
      <P>The <B>Continuity</B> button (shield icon in the top bar) checks your world for timeline and state contradictions.</P>
      <List>
        <Item>Flags characters alive after dying or present while dead (unless marked revived), appearances before a first snapshot, impossible travel, destroyed locations or regions, item custody or handoff issues, invalid relationship or faction timing, and unavailable POV characters.</Item>
        <Item>Click any issue to jump straight to it, or <B>suppress</B> intentional findings with a reason and restore them later.</Item>
        <Item>Run <B>Audit with AI</B> on a chapter or the whole world for prose-level continuity feedback.</Item>
      </List>
    </>
  ),

  'chapter-ai': () => (
    <>
      <P>Use <B>Generate with AI</B> from the Manuscript or open a chapter to generate or update it. Paste prose and the AI proposes scenes, character snapshots, relationship updates, and dramatic-tension ratings — using your existing characters, locations, and items as context.</P>
      <Tip>The review step lets you accept, adjust, or discard each suggested snapshot individually before committing.</Tip>
    </>
  ),

  'map-ai': () => (
    <>
      <List>
        <Item><B>AI Locations</B> creates or extends a nested tree of places, sub-maps, and optional floor levels. Existing places are matched by name without duplicates.</Item>
        <Item><B>AI Moves</B> extracts character-to-location assignments per scene from travel prose and previews them before applying, referencing only existing characters and locations.</Item>
      </List>
    </>
  ),

  'search': () => (
    <>
      <P>Press <B>Ctrl+K</B> (or <B>⌘K</B> on Mac) to search characters, factions, items, locations, chapters, scenes, timelines, relationships, routes, regions, and lore pages.</P>
      <P>Selecting a result navigates directly to it: scenes move the time cursor, and locations focus their map marker.</P>
    </>
  ),

  'world-settings': () => (
    <>
      <List>
        <Item><B>Themes</B> — override the global theme per world (Fantasy, Sci-Fi, Horror, Cyberpunk, and more).</Item>
        <Item><B>Travel modes</B> — define movement speeds (on foot, horse, sailing…) in scale-units per in-world day for calibrated map travel-time checks.</Item>
        <Item><B>Everything else</B> — world name and cover, <B>Reading mode</B>, manuscript word target and deadline, <B>Prose checks</B> (and <B>Dialogue punctuation</B>), <B>Custom fields</B>, continuity sensitivity, calendar, export tools, database health, and folder sync.</Item>
      </List>
    </>
  ),

  'folder-sync': () => (
    <>
      <List>
        <Item><B>Cloud Sync</B> (in World Settings) binds your world to a folder as a <code>.pwk</code> file and saves automatically as you write. An existing file in the folder is read first, never overwritten.</Item>
        <Item>On a phone, or any device without the folder picker: <B>Dropbox</B> or <B>OneDrive</B>, where this copy of Kathala is set up for them, or <B>a WebDAV server of your own</B> — one that lets Kathala's address in (CORS), which most hosted services do not, so <B>Test connection</B> first. OneDrive is for personal Microsoft accounts, and Microsoft keeps it connected for about a day at a time. <B>Open from Dropbox</B>, <B>Open from OneDrive</B> and <B>Open from a WebDAV server</B> on the world list bring a world kept there onto a new device.</Item>
        <Item><B>Load</B> brings in the folder's copy via <B>Smart merge</B> (value by value) or <B>Replace this device's copy</B> (backing up this device's copy beside it first).</Item>
        <Item><B>Export</B> — <B>Export as HTML</B> creates a self-contained shareable site; the world-card menu exports a single <code>.pwk</code> or split <code>.pwk</code> + <code>.pwb</code> backup.</Item>
      </List>
    </>
  ),

  'db-health': () => (
    <>
      <P>Settings, on its <B>Repair</B> page, can <B>Look for broken records</B>: old snapshots, memberships, or map references whose parent no longer exists, often left by older imports or deleted data.</P>
      <P><B>Clean up</B> removes only the orphaned records listed by the scan; valid world data is left untouched.</P>
    </>
  ),

  'shortcuts': () => (
    <div className="space-y-2">
      <KbdRow keys={['Ctrl', 'K']} label="Open search (⌘K on Mac)" />
      <WriterOnly>
        <KbdRow keys={['Ctrl', 'Z']} label="Undo outside a text field (⌘Z on Mac)" />
        <KbdRow keys={['Ctrl', 'Shift', 'Z']} label="Redo (or Ctrl+Y / ⇧⌘Z on Mac)" />
        <KbdRow keys={['Shift', 'Click']} label="Range-select scenes in timeline" />
        <KbdRow keys={['Ctrl', 'Alt', '↓']} label="Next scene, from inside a scene's draft (⌘⌥↓ on Mac)" />
        <KbdRow keys={['Ctrl', 'Alt', '↑']} label="Previous scene, from inside a scene's draft" />
        <KbdRow keys={['Ctrl', 'Enter']} label="New scene after this one, from inside its draft" />
        <KbdRow keys={['Ctrl', 'Shift', 'Enter']} label="Split the scene at the caret, from inside its draft" />
        <KbdRow keys={['Ctrl', 'F']} label="Search the whole book, on the Manuscript's Page (⌘F on Mac)" />
        <KbdRow keys={['Alt', '↑ ↓']} label="Move a chapter or scene, in the binder" />
      </WriterOnly>
      <KbdRow keys={['Esc']} label="Close panel or dialog" />
      <KbdRow keys={['↑', '↓']} label="Navigate search results" />
      <KbdRow keys={['Enter']} label="Confirm selection in search" />
      <WriterOnly>
        <KbdRow keys={['Enter']} label="Save inline edits (name, description fields)" />
        <KbdRow keys={['Esc']} label="Cancel inline edits" />
      </WriterOnly>
    </div>
  ),
}

// ── Accordion item ────────────────────────────────────────────────────────────

function TopicRow({
  topic,
  open,
  onToggle,
  readingMode,
  activeSegment,
  onJump,
}: {
  topic: HelpTopicMeta
  open: boolean
  onToggle: () => void
  readingMode: boolean
  activeSegment: string | null
  onJump: (route: string) => void
}) {
  const canJump = topic.route !== undefined && topic.route !== activeSegment
  const jumpLabel = readingMode && topic.readerRouteLabel ? topic.readerRouteLabel : topic.routeLabel

  return (
    <div className="border-b border-[hsl(var(--border))] last:border-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-5 py-3 text-left text-sm font-semibold text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent))] transition-colors"
      >
        <span>{topicTitle(topic, readingMode)}</span>
        {open
          ? <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[hsl(var(--muted-foreground))]" />
          : <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[hsl(var(--muted-foreground))]" />
        }
      </button>
      {open && (
        <div className="px-5 pb-4 pt-0.5 space-y-2.5 text-[13px] leading-relaxed text-[hsl(var(--muted-foreground))]">
          {TOPIC_BODY[topic.id]()}
          {canJump && jumpLabel && topic.route !== undefined && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onJump(topic.route!)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-2.5 py-1 text-xs font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent))] transition-colors"
              >
                <span>{jumpLabel}</span>
                <ArrowRight aria-hidden="true" className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Panel ─────────────────────────────────────────────────────────────────────

export function HelpPanel() {
  const { helpOpen, setHelpOpen } = useAppStore()
  const gate = useGate()
  const location = useLocation()
  const navigate = useNavigate()
  const { worldId } = useParams<{ worldId: string }>()

  const activeSegment = activeNavSegment(location.pathname)
  const [query, setQuery] = useState('')
  const [toggled, setToggled] = useState<Partial<Record<HelpTopicId, boolean>>>({})

  // Reset search and manual expansions when closed or when screen/mode changes
  // so reopening Help always leads cleanly with the current screen's topic.
  useEffect(() => {
    if (!helpOpen) {
      setQuery('')
      setToggled({})
    }
  }, [helpOpen])

  useEffect(() => {
    setToggled({})
  }, [activeSegment, gate.active])

  // Escape closes this like every other overlay. It is a hand-rolled panel
  // rather than the shared Dialog, which is why it never had a handler — and
  // because it covers the screen, the missing one left the page unclickable
  // for anyone who expected the key to work.
  useEffect(() => {
    if (!helpOpen) return
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setHelpOpen(false) }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [helpOpen, setHelpOpen])

  // A dialog, as the Brief is (UX-3-14): focus stayed on the Help button, and Tab walked the nav rail under it.
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useOverlayFocus(panelRef, helpOpen)

  const trimmedQuery = query.trim()
  const isSearching = trimmedQuery.length > 0

  const partitioned = useMemo(
    () => partitionHelpTopics(activeSegment, gate.active),
    [activeSegment, gate.active],
  )
  const searchResults = useMemo(
    () => (isSearching ? filterHelpTopics(trimmedQuery, gate.active) : []),
    [isSearching, trimmedQuery, gate.active],
  )

  if (!helpOpen) return null

  const defaultOpenId = partitioned.context[0]?.id ?? null

  const isTopicOpen = (id: HelpTopicId) => {
    const manual = toggled[id]
    if (manual !== undefined) return manual
    return isSearching ? true : id === defaultOpenId
  }

  const toggleTopic = (id: HelpTopicId) => {
    setToggled((prev) => {
      const current = prev[id] ?? (isSearching ? true : id === defaultOpenId)
      return { ...prev, [id]: !current }
    })
  }

  const handleJump = (route: string) => {
    if (!worldId) return
    navigate(route ? `/worlds/${worldId}/${route}` : `/worlds/${worldId}`)
    setHelpOpen(false)
  }

  return (
    // Above the map (UX-3-4): Leaflet's panes are near 400 and its floating controls near 1000, so at
    // z-40 the toolbar and pills drew over Help and took its clicks. The Brief, Search and the Checker sit at 3000.
    <div className="fixed inset-0 z-[3000] flex justify-end" onClick={() => setHelpOpen(false)}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex h-full w-full max-w-md flex-col border-l border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + pinned search */}
        <header className="border-b border-[hsl(var(--border))] px-5 py-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 id={titleId} className="font-semibold text-[hsl(var(--foreground))]">Help</h2>
              {gate.active && (
                <span className="rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-2 py-0.5 text-[11px] font-medium text-[hsl(var(--foreground))]">
                  Reading mode
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              aria-label="Close help"
              // On a phone, with no Escape key, this is how you leave Help: a 44px target, as every dialog's ✕ is (UX-6-18).
              className="pw-tap rounded-sm p-1 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[hsl(var(--muted-foreground))]"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setToggled({})
              }}
              aria-label="Search help"
              placeholder="Search topics, features, shortcuts…"
              className="w-full rounded-md border border-[hsl(var(--input))] bg-[hsl(var(--background))] py-1.5 pl-8 pr-8 text-[13px] text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:border-[hsl(var(--ring))] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setToggled({})
                }}
                aria-label="Clear help search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </header>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto">
          {isSearching ? (
            searchResults.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-3">
                <p className="text-[13px] text-[hsl(var(--muted-foreground))]">
                  No help topics match “{trimmedQuery}”.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    setToggled({})
                  }}
                  className="rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-1.5 text-xs font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent))] transition-colors"
                >
                  Clear search
                </button>
              </div>
            ) : (
              <div>
                <div className="border-b border-[hsl(var(--border))] px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                  {searchResults.length} {searchResults.length === 1 ? 'topic' : 'topics'}
                </div>
                {searchResults.map((topic) => (
                  <TopicRow
                    key={topic.id}
                    topic={topic}
                    open={isTopicOpen(topic.id)}
                    onToggle={() => toggleTopic(topic.id)}
                    readingMode={gate.active}
                    activeSegment={activeSegment}
                    onJump={handleJump}
                  />
                ))}
              </div>
            )
          ) : (
            <div>
              {partitioned.context.length > 0 && (
                <section aria-label="On this screen" className="border-b border-[hsl(var(--border))] border-l-2 border-l-[hsl(var(--ring))]">
                  <div className="px-5 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                    On this screen
                  </div>
                  {partitioned.context.map((topic) => (
                    <TopicRow
                      key={topic.id}
                      topic={topic}
                      open={isTopicOpen(topic.id)}
                      onToggle={() => toggleTopic(topic.id)}
                      readingMode={gate.active}
                      activeSegment={activeSegment}
                      onJump={handleJump}
                    />
                  ))}
                </section>
              )}

              {partitioned.groups.map((group) => (
                <section key={group.id} aria-label={group.label} className="border-b border-[hsl(var(--border))] last:border-0">
                  <div className="px-5 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                    {group.label}
                  </div>
                  {group.topics.map((topic) => (
                    <TopicRow
                      key={topic.id}
                      topic={topic}
                      open={isTopicOpen(topic.id)}
                      onToggle={() => toggleTopic(topic.id)}
                      readingMode={gate.active}
                      activeSegment={activeSegment}
                      onJump={handleJump}
                    />
                  ))}
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
