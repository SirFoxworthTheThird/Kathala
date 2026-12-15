import { useState, useEffect, useId, useRef } from 'react'
import { useOverlayFocus } from '@/lib/useOverlayFocus'
import { X, ChevronDown, ChevronRight } from 'lucide-react'
import { useAppStore } from '@/store'
import { useGate } from '@/db/hooks/ReadingGateContext'

// ── Section accordion ─────────────────────────────────────────────────────────

/**
 * `writerOnly` sections describe screens and tools that reading mode removes —
 * the Structure board, the AI generators, the continuity checker. Offering a
 * reader instructions for a Structure board their nav does not have is
 * worse than offering nothing: it reads as a missing feature rather than an
 * absent one.
 */
function Section({ title, writerOnly, readerOnly, children }: {
  title: string
  writerOnly?: boolean
  /**
   * The mirror of `writerOnly`, and it existed only in one direction. Twenty-nine
   * sections, five of them hidden while reading, and not one about reading — so
   * a reader wondering what the ✕ beside their place does had twenty-four wrong
   * answers to choose from and no right one.
   */
  readerOnly?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const gate = useGate()
  if (writerOnly && gate.active) return null
  if (readerOnly && !gate.active) return null
  return (
    <div className="border-b border-[hsl(var(--border))] last:border-0">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-semibold text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent))] transition-colors"
      >
        {title}
        {open
          ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[hsl(var(--muted-foreground))]" />
          : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[hsl(var(--muted-foreground))]" />
        }
      </button>
      {open && (
        <div className="px-5 pb-4 space-y-2.5 text-xs leading-relaxed text-[hsl(var(--muted-foreground))]">
          {children}
        </div>
      )}
    </div>
  )
}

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

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-[hsl(var(--ring)/0.3)] bg-[hsl(var(--accent))] px-3 py-2 text-[hsl(var(--foreground))]">
      <span className="font-semibold">Tip: </span>{children}
    </div>
  )
}

function KbdRow({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <div className="flex shrink-0 items-center gap-1">
        {keys.map((k, i) => (
          <span key={i}>
            <kbd className="rounded border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-1.5 py-0.5 font-mono text-[10px] text-[hsl(var(--foreground))]">{k}</kbd>
            {i < keys.length - 1 && <span className="mx-0.5 text-[hsl(var(--muted-foreground))]">+</span>}
          </span>
        ))}
      </div>
    </div>
  )
}

// ── Panel ─────────────────────────────────────────────────────────────────────

export function HelpPanel() {
  const { helpOpen, setHelpOpen } = useAppStore()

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

  if (!helpOpen) return null

  return (
    // Above the map (UX-3-4): Leaflet's panes are near 400 and its floating controls near 1000, so at
    // z-40 the toolbar and pills drew over Help and took its clicks. The Brief, Search and the Checker sit at 3000.
    <div className="fixed inset-0 z-[3000] flex justify-end" onClick={() => setHelpOpen(false)}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex h-full w-full max-w-sm flex-col border-l border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-5 py-4">
          <h2 id={titleId} className="font-semibold text-[hsl(var(--foreground))]">Help</h2>
          <button
            onClick={() => setHelpOpen(false)}
            aria-label="Close help"
            // On a phone, with no Escape key, this is how you leave Help: a 44px target, as every dialog's ✕ is (UX-6-18).
            className="pw-tap rounded-sm p-1 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto divide-y divide-[hsl(var(--border))]">

          <Section title="Reading a book" readerOnly>
            <P>This world is a companion to a book you are reading. It shows you only what the story has introduced by the point you have reached, so you can look something up without being told what happens next.</P>
            <P><B>Your place</B> is the chapter and scene named in the top bar. Set it with <B>Read to here</B> on a chapter row: open <B>Book</B> in the navigation and switch it to <B>Cards</B> — the notice on the dashboard links straight there — and nudge it a scene at a time with the <B>‹</B> and <B>›</B> arrows beside it. Looking at something does not move it: opening a scene, a search result or a character's history shows it to you and leaves your place alone.</P>
            <P>On <B>Book → Read</B>, use <B>Contents</B> to jump between chapters you have reached, adjust font and size with the typography controls, listen with <B>Read aloud</B>, or leave <B>Notes for the author</B> when beta-reading a manuscript.</P>
            <P>Open <B>In this scene</B> beside the prose to see who is present in the scene on screen without leaving the page. Turn on <B>Speech</B> in the reader row to underline each speaker's dialogue in a distinct colour; <B>In this scene</B> then frames each speaking character's portrait in their matching colour.</P>
            <P>The <B>✕</B> beside your place drops back to the whole world — every character, place and subplot, including the ones you have not met. It asks first, because that is not usually what you want in the middle of a book. There is one in the chapter bar along the bottom too, and it does the same thing and asks the same question.</P>
            <P><B>What is hidden</B> is counted for you on the dashboard, so you can tell the difference between a world with nothing in it and a world holding things back. A chapter you have not reached does not open, and its summary stays closed, though its title stays visible because that is printed on your own contents page. Revealed identities stay separate until you reach the scene that joins them.</P>
            <P><B>Knowledge</B> is the screen worth knowing about: it answers who else knows a given secret, and by which chapter they learned it — a question the book itself cannot answer without a re-read.</P>
            <P>To use this world as a writer instead — to edit it, or to see all of it at once — turn reading mode off in <B>World settings</B>.</P>
          </Section>

          <Section title="Getting started">
            <P>The world selector is your shelf. Open ready-made books from the <B>Library</B> (alongside your shelf on desktop or via the Library button), create a blank world, <B>Import Manuscript</B> from Markdown, plain text, or Word (<code>.docx</code>), <B>Generate World from AI</B> from a synopsis, or import a Kathala <code>.pwk</code> backup (plus its optional <code>.pwb</code> images file).</P>
            <WriterOnly>
              <P>A blank world opens a short setup guide for creating a timeline and opening scene, adding a main character, and placing them at the story's starting point. Every optional step can be skipped.</P>
              <P>Use a world's menu to export it, <B>Start a sequel</B>, or link books into a <B>Series</B>. A series shares one world bible (characters, places, items, factions, lore, research, and custom fields) across volumes, with its own series cover and cross-book reading order.</P>
            </WriterOnly>
            <P>All data stays locally in your browser with no account required. You can also install Kathala from your browser's install option to run it offline like a desktop or mobile app.</P>
          </Section>

          <Section title="Navigation & Story tools">
            <P>On desktop, the left navigation rail shows your everyday screens (<B>Dashboard</B>, <ReaderOnly><B>Book</B></ReaderOnly><WriterOnly><B>Manuscript</B></WriterOnly>, <B>Characters</B>, <B>Maps</B>) and expands on hover; click the pin at the bottom of the rail to keep labels open. On phones and narrow windows, use the <B>☰</B> menu in the top bar.</P>
            <P>Additional screens live under the collapsible <B>Story tools</B> section. Pin any individual Story tool so it stays visible even when the group is collapsed.</P>
          </Section>

          <Section title="Dashboard & story planning" writerOnly>
            <P>The <B>Dashboard</B> summarises your project and links to its timeline, cast, maps, relationships, items, snapshot coverage, continuity results, recent scenes, revisions, and writing progress.</P>
            <P><B>Cast Balance</B> shows how evenly characters appear. <B>Plot Threads</B> tracks which scenes advance each storyline, while <B>Motifs &amp; Themes</B> tracks recurring symbols and ideas. Create threads and motifs on the Dashboard, then attach them to scenes.</P>
            <P><B>Writing Progress</B> records daily word counts and <B>Sprints</B> (started from the Page or Focus mode) and compares your manuscript with the word target and optional deadline set in World Settings.</P>
          </Section>

          <Section title="Core concept: the time cursor">
            <P>Kathala is built around one idea: <B>every entity has a state that changes over time</B>. Time is measured in scenes, grouped into chapters.</P>
            <P>The scene selector beside the world name and the <B>timeline bar</B> at the bottom are two views of the same time cursor. Choose a scene in either one and the app shows character locations, item custody and placements, relationship states, and other time-aware data at exactly that moment.</P>
            <P>Changing the active scene never modifies your data. It only changes what you're looking at.</P>
            <Tip>Set the time cursor before opening a character or the map to see their state at that moment in the story.</Tip>
          </Section>

          <Section title="Snapshots" writerOnly>
            <P>State changes are stored as <B>snapshot records</B> — explicit saves for a character, item, location, or relationship at a specific scene.</P>
            <P>When no snapshot exists yet for an entity at the current scene, Kathala looks back and shows the <B>last known state</B> — the most recent snapshot before the cursor. This is the delta model: you only record what changes.</P>
            <P>Use <B>Save State</B> while a scene is active to create or update a snapshot. Character and item History views show the saved record across story time.</P>
            <Tip>A new chapter starts from the ending state of the preceding chapter on the same timeline, so you only need to record later changes.</Tip>
          </Section>

          <Section title="Manuscript: chapters & scenes">
            <P>A <B>chapter</B> is a named container (e.g. "Chapter 3"). Inside it are <B>scenes</B> — individual moments like "The ambush" or "Arrival at the city".</P>
            <P>Scenes are the true time unit. Move through them with the timeline bar; the chapter segments group them visually. Switch between <B>Narrative</B> reading order and <B>Chronological</B> in-world order to see flashbacks and flash-forwards in sequence.</P>
            <WriterOnly>
              <P>You can <B>multi-select scenes</B> with checkboxes or Shift+click, then bulk-move, bulk-delete, or bulk-tag them. Drag chapters and scenes in the binder to reorder them.</P>
              <P>Switch the Manuscript from <B>Cards</B> to <B>Page</B> to write the whole book as one document: each chapter a <B>#</B> heading, each scene a <B>##</B> heading, its prose beneath. What you type is saved to the scene it sits under. Type <B>## </B> and a title on a line of its own to split a scene there, or <B># </B> and a title to start a chapter; under a chapter heading, <B>## </B> and a title gives it a scene. Delete a heading's whole line to join it to the one before. <B>Ctrl+Z</B> takes back your typing, then what you made or joined. Open <B>Focus mode</B> for distraction-free drafting, or start a timed <B>Sprint</B>.</P>
              <P><B>Read</B> sets the same book for reading and review, with Export, Find &amp; replace, Notes, Drafts, <B>Prose pass</B>, <B>Speech pass</B>, <B>Read aloud</B>, and word goals beside it.</P>
              <P>Create additional timelines for frame narratives or alternate histories. Linked two-timeline worlds display two stacked tracks in the bottom cursor; click either track to make it active.</P>
            </WriterOnly>
            <P>The <B>Compare chapters</B> tool in the timeline bar shows what changed between two story points.</P>
          </Section>

          <Section title="Prose pass & Speech pass" writerOnly>
            <P><B>Prose pass</B> (on <B>Manuscript → Read</B>) underlines craft and spoiler findings in your prose — echoes, passive voice, weak verbs, filter words, adverbs, clichés, and mentions of characters or lore before they are introduced. Dismiss intentional choices, turn any finding into a prose note, or tune sensitivity in <B>World settings → Prose checks</B>.</P>
            <P><B>Speech pass</B> (beside Prose pass on Read) extracts spoken lines across quotation marks, quotation dashes (<code>—</code>, <code>–</code>, <code>―</code>, and ASCII <code>--</code>), guillemets (<code>«…»</code>, <code>»…«</code>), and corner brackets (<code>「…」</code>, <code>『…』</code>), attributing speakers from each scene's cast and narration without English-only rules.</P>
            <P>Click any spoken line in Speech pass to filter by speaker, pin the right speaker, or mark a sign or epigraph as <B>Not dialogue</B>. Pins stay anchored across prose edits and travel in <code>.pwk</code> backups. If your book mixes punctuation styles, pick one under <B>World settings → Prose checks → Dialogue punctuation</B>.</P>
          </Section>

          <Section title="Notes, edits, revisions & drafts" writerOnly>
            <P><B>Notes on the prose</B> — select any passage on <B>Manuscript → Read</B> to attach an anchored note, reply to it, or import <B>beta-reader notes</B> sent back from reading mode. Notes follow their words across scene splits and joins.</P>
            <P><B>Bring in edits</B> — import an edited Word (<code>.docx</code>) copy of your manuscript to review tracked changes, untracked edits, and comments scene by scene, accepting or rejecting each change individually.</P>
            <P><B>Revisions</B> — track a checklist of revision tasks on the Dashboard and inside each chapter, linked to chapters, scenes, characters, prose notes, or continuity findings.</P>
            <P><B>Drafts</B> — save named snapshots of the manuscript (e.g. "First draft") and compare what changed scene by scene against your current text.</P>
          </Section>

          <Section title="Find, replace & export" writerOnly>
            <P>On the Manuscript's Page and Read, use <B>Find &amp; Replace</B> across every scene, or export the book as Markdown, HTML, plain text, Word (<code>.docx</code>), or EPUB. A scene's revision <B>History</B> is on its card.</P>
          </Section>

          <Section title="Structure board" writerOnly>
            <P><B>Structure</B> (under Story tools) maps your scenes onto story-beat templates across acts so you can spot missing turns or out-of-order beats.</P>
            <P>The <B>How the book divides</B> bar compares your actual chapter spans across Acts 1, 2, and 3 against the conventional 25 / 50 / 25 split.</P>
          </Section>

          <Section title="Characters">
            <P>Each character page offers up to nine tabs: <B>Overview</B>, <B>Current State</B>, <B>History</B>, <B>Appearances</B>, <B>Speech</B>, <B>Goals</B>, <B>Relationships</B>, <B>Lore</B>, and <B>Factions</B>. <ReaderOnly>While reading, tabs with nothing recorded yet stay hidden.</ReaderOnly></P>
            <P><B>Current State</B> shows the character's location, alive status, carried items, travel mode, and notes at the active scene.<WriterOnly> Hit <B>Save State</B> to create or update the snapshot.</WriterOnly></P>
            <P><B>Appearances</B> collects scenes where the character is present, mentioned, or used as POV. <B>Speech</B> collects their attributed spoken lines<WriterOnly> along with verbal patterns and distinctive words across the book</WriterOnly><ReaderOnly> from scenes you have reached</ReaderOnly>. <B>Goals</B> tracks their goals and motivations over story time, while <B>Lore</B> and <B>Factions</B> show linked reference pages and time-aware memberships.</P>
            <WriterOnly>
              <P>Use the portrait menu to upload an image or link one by URL, and choose a colour for Arc cells, maps, and speech highlights. When a world calendar is enabled, Overview can also store a birth date so Writer's Brief can show the character's age. You can also record <B>revealed identities</B> (an alias that merges with the true character at a chosen reveal scene).</P>
              <P><B>Generate with AI</B> adds or updates characters by name, so you can build the cast in batches without duplicates.</P>
            </WriterOnly>
            <P>The <B>Arc</B> view (in Story tools) visualises every character's location journey across the timeline as a colour-coded grid.</P>
          </Section>

          <Section title="Relationships">
            <P>The <B>Relations</B> screen (under Story tools) has two tabs: <B>Network</B> and <B>Family tree</B>.</P>
            <P><B>Network</B> shows relationships between characters (allies, rivals, family…) with sentiment, strength, and per-scene snapshot changes as an interactive graph. Drag nodes to rearrange, use <B>Focus on one character</B> (with depth control) to keep large casts readable, or toggle the <B>Factions overlay</B>.</P>
            <P><B>Family tree</B> draws parent and partner lineages across generations from family relationships.</P>
            <WriterOnly>
              <P>Relationships can be <B>bidirectional</B> or directed, and <B>Generate with AI</B> can add relationships and their scene-based changes in bulk for existing characters.</P>
            </WriterOnly>
          </Section>

          <Section title="Items">
            <P>Items live under <B>Story tools → Items</B>. Each item can have a description, tags, and an image.</P>
            <P>Track both <B>custody</B> (who holds or carries an item from a scene onward, including hand-offs between characters and <B>collective items</B> held by several people) and <B>map placements</B> (where an item sits at a specific scene).</P>
            <P>The <B>History</B> tab on an item shows its condition and notes across scenes using the same delta model as characters, and <B>Related Lore</B> lists linked lore pages.</P>
            <WriterOnly>
              <P>Items that travel between timelines are tracked as <B>cross-timeline artifacts</B> — link them from the Timeline Relationships panel. <B>Generate with AI</B> adds or updates a batch of items by name without creating duplicates.</P>
            </WriterOnly>
          </Section>

          <Section title="Custom fields" writerOnly>
            <P>Define your own typed fields in <B>World settings → Custom fields</B> for <B>characters</B>, <B>places</B>, and <B>items</B> — text, long text, numbers (with optional units), single or multiple choices, yes/no, links to other entities, or dates.</P>
            <P>A field can be <B>fixed</B> (one value per entity) or <B>over time</B> (recorded at a scene and resolved at the time cursor, just like snapshots).</P>
          </Section>

          <Section title="Maps">
            <P>Maps display location markers, character pins, <B>routes</B> (roads, rivers, trails, sea routes, borders), <B>regions</B> (filled polygons with per-scene status), and free-text <B>annotations</B>.</P>
            <P>Location markers can link to a <B>sub-map</B> (another map layer) — click the ⤵ badge to drill in, and use the back button to return up the hierarchy.</P>
            <P>The <B>filter bar</B> toggles journey trails, character labels, sub-map links, and label-density mode. Use the character filter to focus on one character at a time.</P>
            <WriterOnly>
              <P>Upload any image as a map layer (or start a map without a picture and add one later). Click the canvas to place markers, drag characters onto locations, click the T button to add annotations, or use <B>Replace image</B> to swap the background while optionally scaling existing coordinates.</P>
              <Tip>Right-click the map canvas for quick actions: add location, add label, start a route or region from that point.</Tip>
            </WriterOnly>
          </Section>

          <Section title="Map scale & measurement">
            <P><WriterOnly>Calibrate a map by clicking the <B>ruler icon</B> and selecting two known points, then entering the real-world distance (km, miles, leagues…). </WriterOnly>On calibrated maps, use the <B>measure tool</B> (ruler) to draw a line between any two points and read off the distance.<WriterOnly> Travel-time checks in the Continuity checker also use this scale together with the travel modes in <B>World Settings</B>.</WriterOnly></P>
          </Section>

          <Section title="Map levels">
            <P>Maps can have multiple <B>levels</B> for floors of the same place (such as a dungeon, ground floor, upper floor, and tower). The floor switcher changes levels while preserving pan and zoom so aligned rooms stay in view.</P>
            <P>Every floor is a full map with its own locations, routes, and regions, and levels can sit inside sub-maps. Parent maps still show characters at the building's marker.</P>
          </Section>

          <Section title="Map AI tools" writerOnly>
            <P><B>AI Locations</B> creates or extends a nested tree of places, sub-maps, and optional floor levels. Existing places are matched by name, so re-running it adds detail without duplicates.</P>
            <P><B>AI Moves</B> takes a passage of travel narrative, extracts character-to-location assignments per scene, and previews them before applying. It only references existing characters and locations.</P>
          </Section>

          <Section title="Character film strip">
            <P>Click a character pin on the map to open the <B>film strip</B> — a horizontal bar at the bottom showing every location that character visited, in order.</P>
            <P>Click any stop in the film strip to jump to that scene in the timeline. Useful for quickly reviewing a character's journey without leaving the map.</P>
          </Section>

          <Section title="Playback">
            <P>Hit the <B>▶ Play</B> button in the timeline bar to animate character movement across the map scene by scene.</P>
            <P>Characters move along route geometry when a matching route exists between their previous and current location. Otherwise they travel in a straight line.</P>
            <P>When a character crosses into a sub-map, the camera zooms out, switches layers, then zooms back in on the new map.</P>
            <P>During playback a <B>story notes overlay</B> shows the chapter title, synopsis, and character status notes for the current scene.</P>
            <P>Speed can be set to Slow, Normal, or Fast. Playback always navigates to the Maps view.</P>
          </Section>

          <Section title="Chapter AI" writerOnly>
            <P>Use <B>Generate with AI</B> from the Manuscript or open a chapter to generate or update it. Paste a passage of prose and the AI proposes scenes, character snapshots, relationship updates, and dramatic-tension ratings — with a review step before anything is saved.</P>
            <P>The AI uses your world's existing characters, locations, and items as context, so it only references things that actually exist.</P>
            <Tip>The review step lets you accept, adjust, or discard each suggested snapshot individually before committing.</Tip>
          </Section>

          <Section title="Arc view">
            <P>The <B>Arc</B> screen (under Story tools) shows a grid across story time. Choose <B>Characters</B> or <B>Factions</B> for rows and <B>Chapters</B> or <B>Scenes</B> for columns.</P>
            <P>Character cells show status, location, notes, and inherited state; faction cells show active membership. Click a column to move the time cursor and hover for details.</P>
            <P>The <B>inventory sparkline</B> in each row shows how many items that character holds over time.</P>
            <P>Use search and timeline filters to focus the grid. Factions, Goals, scene Status, and POV overlays add extra colour cues.</P>
            <P>Click <B>Export</B> (download icon) to save the arc grid as a PNG image.</P>
          </Section>

          <Section title="Research" writerOnly>
            <P><B>Research</B> (under Story tools) keeps your reference material alongside what it informs: uploaded <B>Files</B> (images and PDFs, stored locally), web <B>Links</B> (nothing is fetched from them), and pasted text <B>Clippings</B> with their source and notes.</P>
            <P>Attach any research item to the whole world or to specific scenes, places, characters, or items so it stays one click away while writing.</P>
          </Section>

          <Section title="World settings" writerOnly>
            <P><B>Themes</B> — each world can have its own visual theme (Fantasy, Sci-Fi, Horror, Cyberpunk, and more), set in World Settings → Theme. Overrides the global app default just for that world.</P>
            <P><B>Travel modes</B> — define movement types (on foot, horse, sailing…) with a speed in scale-units per in-world day for travel-time validation on calibrated maps.</P>
            <P>Settings also holds the world name and cover, <B>Reading mode</B>, manuscript word target and deadline, <B>Prose checks</B> (and <B>Dialogue punctuation</B>), <B>Custom fields</B>, continuity sensitivity, calendar, export tools, database health, and folder sync.</P>
          </Section>

          <Section title="Timeline relationships" writerOnly>
            <P>Multiple timelines can be <B>linked</B> — useful for frame narratives, alternate histories, or embedded stories-within-stories.</P>
            <P>Relationship types: <B>Frame narrative</B> (outer/inner story), <B>Historical echo</B> (scenes repeat across eras), <B>Embedded fiction</B> (story-within-story), <B>Alternate timeline</B> (diverging branch).</P>
            <P>Add character, location, or document anchors. Frame narratives can also pair inner and outer scenes with <B>sync points</B> so playback keeps the framing moment aligned.</P>
            <P>On the map, frame-narrative links render <B>ghost pins</B> showing where characters are in the outer timeline. Historical echo links render <B>echo rings</B> at shared locations.</P>
            <P><B>Cross-timeline artifacts</B> track items that move between timelines — find them in the Timeline Relationships panel.</P>
          </Section>

          <Section title="Continuity checker" writerOnly>
            <P>The <B>Continuity</B> button (shield icon) runs a set of checks across your world and flags potential problems.</P>
            <P>Checks include characters alive after dying or present while dead (unless explicitly marked revived), appearances before a first snapshot, impossible travel, destroyed locations and regions, item custody or handoff problems, invalid relationship or faction timing, and unavailable POV characters.</P>
            <P>Click any issue to navigate to it. Intentional findings can be <B>suppressed</B> with a reason, reviewed later, and restored. You can also run <B>Audit with AI</B> on a chapter or the whole world for prose-level continuity feedback.</P>
          </Section>

          <Section title="Writer's Brief" writerOnly>
            <P>The <B>Brief</B> panel (scroll icon) is a live summary of the active scene: its chapter and in-world date, nearby scenes, present characters and their states, active relationships, item custody and placements, and relevant lore.</P>
            <P>Carried-forward character states are labelled. If the world has a calendar and a character has a birth date, the brief also shows their age at the selected scene.</P>
            <P>The <B>Lore</B> section in the brief shows pages that are linked to any character present at the current scene, plus any page whose <B>revealed at</B> scene matches the current one (marked <B>NEW</B>). Click a lore card to open it.</P>
            <P>It updates automatically as you move through scenes. Use it as a quick reference while writing.</P>
          </Section>

          <Section title="Undo, redo & Recent changes" writerOnly>
            <P>Use the <B>Undo</B> and <B>Redo</B> buttons in the top bar (or <B>Ctrl+Z</B> and <B>Ctrl+Shift+Z</B> / <B>Ctrl+Y</B>) to step backward and forward through edits across your world.</P>
            <P>Open <B>Recent changes</B> (clock icon in the top bar) to inspect the history of recorded edits and jump back to an earlier point.</P>
          </Section>

          <Section title="Factions">
            <P>The <B>Factions</B> screen (under Story tools) groups characters by allegiance, organisation, or affiliation.</P>
            <P>Each faction lists its <B>members</B> (with roles, start and end scenes, and notes), <B>faction-to-faction stances</B> (allied, hostile…), and <B>Territories</B> (map regions and location markers assigned to that faction).</P>
            <P>Faction membership also appears on each character's <B>Factions</B> tab, and the <B>Factions overlay</B> colours character nodes in the Relationship Graph and cells in the Arc View.</P>
            <WriterOnly>
              <P>Assign an <B>owning faction</B> from any map region or location side panel, and use <B>Generate with AI</B> to add or update factions and merge memberships for existing characters.</P>
              <Tip>Set start and end scenes on memberships to track shifting allegiances without losing the historical record.</Tip>
            </WriterOnly>
          </Section>

          <Section title="Lore">
            <P>The <B>Lore</B> section (under Story tools) is a wiki-style reference for your world — magic systems, history, languages, and background organised into colour-coded <B>categories</B>.</P>
            <P>Pages can be linked to characters, items, and locations so they appear on those detail pages<WriterOnly> and in the <B>Writer's Brief</B></WriterOnly>.</P>
            <WriterOnly>
              <P>Each page has a <B>markdown editor</B> with preview toggle, tags, <B>Revealed at</B> (clock icon — pick the scene when this lore is revealed so the <B>Revealed</B> filter hides unrevealed pages at the cursor), and <B>Link entities</B> (chain icon). <B>Generate with AI</B> adds or updates pages and creates categories automatically.</P>
              <Tip>Use the Revealed filter while writing to see only what your characters know so far — keeps you from accidentally referencing unrevealed lore.</Tip>
            </WriterOnly>
          </Section>

          <Section title="Knowledge">
            <P>The <B>Knowledge</B> tracker (under Story tools) records facts, when the reader learns them, and which characters discover them at which scenes — useful for mysteries, secrets, and dramatic irony.</P>
            <WriterOnly>
              <P>After one character learns a fact, <B>Might also know</B> suggests characters who later shared a scene with someone who knew it. Accept only the reveals that actually happened.</P>
              <P><B>Generate with AI</B> can add facts and reveals in bulk, matching character names and scene titles that already exist.</P>
            </WriterOnly>
          </Section>

          <Section title="Calendar & character ages">
            <P>When a world calendar is enabled, in-world day numbers appear as named months, dates, years, and an optional era suffix. The <B>Calendar</B> view (under Story tools) lays scenes onto month grids.</P>
            <WriterOnly>
              <P>Configure the calendar in <B>World Settings</B>. Click a scene on the calendar to open it, or drag it to another day to pin its in-world date for fixed dates, flashbacks, or flash-forwards.</P>
              <P>Add a birth date in a character's Overview tab to calculate their age at the active scene in Writer's Brief.</P>
            </WriterOnly>
          </Section>

          <Section title="Search">
            <P>Press <B>Ctrl+K</B> (or <B>⌘K</B> on Mac) to search characters, factions, items, locations, chapters, scenes, timelines, relationships, routes, regions, and lore pages.</P>
            <P>Selecting a result navigates to that entity. Scenes set the time cursor, and locations focus their map marker.</P>
          </Section>

          <Section title="Database health" writerOnly>
            <P>World Settings can <B>Scan for orphans</B>: old snapshots, memberships, or map references whose parent no longer exists, often left by older imports or deleted data.</P>
            <P><B>Clean up</B> removes only the orphaned records listed by the scan; valid world data is left untouched.</P>
          </Section>

          <Section title="Folder sync & export" writerOnly>
            <P><B>Cloud Sync</B> (in World Settings) keeps your world in a folder on your computer, as a <code>.pwk</code> file, and saves to it on its own as you write. A folder that already holds the world is read first, never written over.</P>
            <P><B>Load</B> brings in the folder’s copy: <B>Smart merge</B> combines the two value by value, and <B>Replace this device’s copy</B> takes the folder’s whole, after writing this device’s beside it.</P>
            <P><B>Export as HTML</B> generates a self-contained, shareable snapshot of your world — characters, timeline, locations, items, and relationships — readable in any browser with no app required.</P>
            <P>The world-card menu exports a complete <code>.pwk</code>, or split data and images into <code>.pwk</code> + <code>.pwb</code> files. Import both files together when restoring a split backup.</P>
          </Section>

          <Section title="Keyboard shortcuts">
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
          </Section>

        </div>
      </div>
    </div>
  )
}
