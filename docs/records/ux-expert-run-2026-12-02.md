# UX expert run, 2026-12-02: maps, family, research, the Page, the calendar

Commit `598cabe`, on branch `claude/professional-tool-positioning-ew5ohh`. Production build with the Library staged
(`KATHALA_LIBRARY=/home/user/kathala-library VITE_E2E=1 npm run build`), Alice's art copied into `dist/library`, served
by `vite preview` on port 4199. The build was made once, before the pass. The server was stopped once by its time limit
and restarted on the same `dist/`, with nothing rebuilt. Finding ids are `UX-7-n`.

Scripts and screenshots are in
`/tmp/claude-0/-home-user-PlotWeave/0059390a-1dc2-55c6-9e96-a775864ab3c7/scratchpad/ux7/`, written `S/` below. Most
scripts reuse a browser profile (`S/prof-*`), so the world each one opens is the one an earlier script left.

## Before the findings: what this machine could and could not show

- **The family was entered through the app.** *Wuthering Heights* has no family recorded. I entered 15 links through
  the Family section's Add forms on character pages (`S/famseed.mjs`, `S/f2.mjs`). That gave 11 people, an adoptive
  child, and two children born at Ch. 16 and Ch. 18.
- **The floor was made through the app.** I used **⋯ → Add level** on *The White Rabbit's House*, with a generated PNG
  (`S/m1.mjs`). *Upstairs Bedroom* was moved to the new floor with **On the map** (`S/m2.mjs`), not by writing the
  database as the last run had to.
- **The research files are generated.** Three PNGs, one small PDF, a clipping and a link (`S/r1.mjs`). To make a
  *File not in this copy*, I deleted one item's blob from the database (`S/r2.mjs`).
- **A script artifact, not a finding.** Typing into a Family picker within a few milliseconds of clicking it lost the
  first characters to the trigger, because the filter box mounts a frame later. Enter then chose the wrong person
  (`S/f3.mjs`). After a 150 ms pause, and when the list is opened by keyboard, the right person was chosen every time.
  No person types that fast, so it is not reported.
- **"Dark" means the world's default theme** (Dark Slate on a new world). Paper is `theme-paper` set on the world.
  Alice ships with its own theme (`theme-fantasy`). Contrast was computed from computed colours, each translucent layer
  blended down, with ancestor opacity multiplied in (`S/sweep.mjs`, `S/contrast.mjs`).

## What I covered

Laptop means 1280×800, with a mouse. Phone means iPhone 13 emulation (touch, `pointer: coarse`) at 390×664, and at 360
and 320 where stated. Keyboard means keyboard only, with focus read from `document.activeElement` after each key. SR
means Playwright `ariaSnapshot()`.

| Section | Laptop | Phone | Keyboard | SR snapshot | Paper / dark | Notes |
|---|---|---|---|---|---|---|
| **Family: the Add forms** | ✓ WH, 15 links | ✓ 390, sizes | ✓ open, filter, choose, Add, focus back | ✓ | ✓ both, no failures | *Never on stage* not toggled. |
| **Family: the tree** | ✓ Around / Whole family | ✓ 390 and 320, sizes, pencil scroll | ✓ 21 stops; pencil; editor Close; Escape | ✓ edges and nodes | ✓ both | No large family: the 101-person readable zoom was not re-tested. |
| **Family: succession** | ✓ add, eldest, by hand, rename, delete | partly: *Add a succession* size only | ✓ every control | ✓ | ✓ | The line's take-out and arrows were not measured on touch. |
| **Research: the screen** | ✓ empty, 6 items, refusal | ✓ 390 and 320, sizes | ✓ Add dialog, attach, Escape | ✓ | ✓ both | Search and the filters were not exercised. |
| **Research: beside a record** | ✓ Heathcliff | ✓ 390 | ✓ board arrows, lightbox, Take off, chip ✕, Edit | ✓ | ✓ both | The PDF opened in a tab with an empty URL; I did not settle what it showed. |
| **Research: a file not in this copy** | ✓ screen and record | — | ✓ | ✓ | — | |
| **Research on the Page** | ✓ | ✓ under Book tools | — | ✓ | — | |
| **The Page: binder, address, Back/Forward** | ✓ Jekyll, 13 steps | ✓ arrival at an address | ✓ binder Space, Ctrl+Alt+↓ | ✓ toolbar | — | Dracula not used: its repeated chapter titles defeat the at-top measure. |
| **Calendar editor** | ✓ blank world, Iliad | ✓ 414 / 390 / 360 / 320 | ✓ enable, preset, insert, remove, disable | ✓ | ✓ both, no failures | Eras not exercised. |
| **Leap years, days outside the months** | ✓ the Overlithe case | ✓ wraps at 320 | partly | ✓ | ✓ | |
| **Character ages** | partly: birth date behind Edit, Iliad | — | — | ✓ picker | — | The age in the Writer's Brief was not read. |
| **Maps: levels and the switcher** | ✓ add, switch, rename, delete-confirm | ✓ sizes at 390 / 360 / 320 | ✓ skip links, Enter, rename | ✓ | — | |
| **Maps: On the map, the crumb** | ✓ at 1024 / 1152 / 1280 / 1440 | — | — | ✓ | — | |
| **Maps: routes** | ✓ draw, panel, delete, Undo | ✓ HUD at 390 / 360 / 320 | ✓ panel, Escape, ✕ | ✓ | ✓ map in Paper | Drawing itself needs a pointer. |
| **Maps: regions** | ✓ draw, panel, row delete | ✓ HUD at 390 / 360 / 320 | partly | ✓ | ✓ | *At this moment* not exercised. |
| **Maps: scale and Measure** | ✓ set, measure, Escape, drawing clears | — | partly: Escape | ✓ live region | — | Recalibrate and Clear scale not driven. |
| **Reading mode** | ✓ WH: the tree empty, Research redirected | — | — | ✓ | — | A reader further into the book was not set up. |

Not covered: Generate locations with AI, Replace image, Export as PNG, playback (outside these sections),
*Whole family* at 100+ people, eras, the Calendar view.

---

## Regressions: the last round's fixes, where a person meets them

| Fix | Held? | Evidence |
|---|---|---|
| UX-4-1, the family tree on a phone | **Held.** Tree 390×398 at 390, 320×360 at 320; the panel below; the pencil scrolls it into view. | `S/f5.mjs`, `S/r4.mjs` |
| UX-4-4, the month rows on a phone | **Half held.** The name is 276 wide at 390 and 206 at 320. The rest of the row does not wrap: see **UX-7-1**. | `S/c4.mjs`, `S/c5.mjs` |
| UX-4-5, Research on the Page on a phone | **Held.** Absent until Book tools opens, then opens the scene's panel. | `S/pg5.mjs` |
| UX-5-4, floor buttons on touch | **Held.** Rows 44 tall, rename and delete 32×32, all drawn. | `S/m7.mjs` |
| UX-5-15, drawing a route on a phone | **Held for routes**: drawer away, compact HUD, *tap*. **Not done for regions**: see **UX-7-3**. | `S/m7.mjs`, `S/m8.mjs` |
| UX-4-15 / UX-5-14, finger-size targets | **Held where they were applied** (research card buttons 44, chip ✕ 32, Family rows' arrows and ✕ 44, dialog kinds 44). Not applied to the tree, the succession card, or the region HUD: see **UX-7-2** and **UX-7-3**. | `S/r3.mjs`, `S/f5.mjs` |
| Part 5, contrast | **Held** on the Family, Research and Calendar screens in Paper and dark: 34 to 62 texts per screen, no failures. A map sidebar line fails: see **UX-7-6**. | `S/sw1.mjs`, `S/sw2.mjs`, `S/sw4.mjs` |
| UX-4-9 / UX-6-12, the lightbox | **Held.** Focus on *Close image*; Escape back to the tile. | `S/r2.mjs` |
| UX-4-11, focus drops | **Held for every act it listed.** Add forms in and back, *Enable calendar* to *Start year*, *Add succession* back, Take off to the next card, mood board arrows. Acts it did not list still drop: see **UX-7-4**. | `S/f1.mjs`, `S/s1.mjs`, `S/c2.mjs`, `S/r2.mjs` |
| UX-5-7, skip links on Maps | **Held.** Tab → *Skip to main content* → Enter → Tab → *Skip to the map's controls* → Enter. **Map tools** is then 10 Tabs away. | `S/m1a.mjs` |
| UX-5-8, the upload area | **Held.** Add Level opens with focus on *Click to upload map image*. | `S/m1.mjs` |
| UX-5-13, names | **Held.** *Kind of route* with pressed state, *Colour: blue* pressed, *Levels* group, *Rename Upper floor*. A side effect: see **UX-7-12**. | `S/m3.mjs`, `S/m7.mjs` |
| UX-4-16, *adoptive parent of* | **Held.** `img "Mr Earnshaw, adoptive parent of Heathcliff"`. | `S/x1.mjs` |
| UX-4-18, Take off says so | **Held** for the **Take off** button: *Took "The moors above Gimmerton" off Heathcliff · Undo*. Not for the chip's ✕: see **UX-7-5**. | `S/r2.mjs` |
| UX-5-5, no Save on the route panel | **Held.** Notes kept, *Trail* written at once, emptied name kept the old one. | `S/m4.mjs` |
| UX-5-6, On the map offers floors | **Held.** The options read *The White Rabbit's House · Ground floor* and *· Upper floor*, and the place moved. | `S/m2.mjs` |
| UX-5-16, which floor is open | **Held in the switcher and in Map Layers.** In the top bar, held only at 1280 and wider: see **UX-7-7**. | `S/m6.mjs` |
| UX-5-12, the measurement | **Held.** Escape clears it; New route clears it; the live region said *Distance 20 km*. | `S/m5.mjs` |
| UX-5-17, delete wording | **Held.** *Delete "Ladder path"? Undo brings it back.* Ctrl+Z brought it back. | `S/m4.mjs`, `S/m9.mjs` |
| UX-4-10, *Chosen by hand* | **Held.** The line started as *Hindley, Hareton, Catherine, Cathy, Heathcliff, Linton Heathcliff*. | `S/s1.mjs` |
| UX-4-14, pickers filter | **Held** for child, *Born in*, founder and *Attach to…*. | `S/f1.mjs`, `S/s1.mjs`, `S/r2.mjs` |
| UX-4-19, the succession pencil | **Held.** Focus goes in and back; an empty name is refused with why. | `S/s1.mjs` |
| UX-4-19, *Choose the file…* | **Works on the Research screen**, but silently and losing focus, and is not offered beside a record: see **UX-7-4** and **UX-7-9**. | `S/r2.mjs` |
| UX-4-19, Add research's last kind | **Held within one visit of one screen**: see *The guide out of step*. | `S/r1.mjs`, `S/r4.mjs` |
| UX-4-19, the leap entry's 0 | **Held.** 0 kept, *Counts as 1 day until the leap rule adds to it.*; the note went once the entry was chosen. | `S/c2.mjs`, `S/c3.mjs` |
| UX-4-19, no Earth preset | **Held.** Two presets offered. | `S/c1.mjs` |
| UX-P0-2, the Page follows the address | **Held** in all 13 steps: the binder, Back, Forward, a typed chapter, Characters and Back, a typed whole-book address, and a chapter the caret moved to. | `S/pg1.mjs` |
| Part 8, the three screenshots | **Held.** `30-calendar.png` is the editor; `29-map-levels.png` shows the switcher, the row and the crumb. That shot is 1440 wide, which is why its crumb fits (UX-7-7). | read |

---

## Findings

Ranked by what each costs the person using the app.

### UX-7-1 · medium-high on phones: the calendar's month rows push Settings sideways; at 360 and 320, no entry can be removed or added without a sideways scroll

*Calendar & character ages, Months. It costs phone users. It is the unfinished half of UX-4-4.*

- **Did.** Blank world, phone emulation at 414, 390, 360 and 320. **Enable calendar**, then **Months** (`S/c4.mjs`,
  `S/c5.mjs`).
- **Expected.** The guide: *"On a phone each month's name has a line of its own, with its length and buttons below
  it."*
- **Happened.** The name has its own line. The second line does not wrap and is always 372px wide. Its **+** sits at
  x 317–361 and its trash at x 369–413, at every width:

  | Width | Trash visible | A tap at the trash's centre lands on it | `main` scrollWidth / clientWidth |
  |---|---|---|---|
  | 414 | 44 of 44 px | yes | 414 / 414 |
  | 390 | 21 of 44 px | yes, at the visible edge | 413 / 390 |
  | 360 | 0 | no | 413 / 360 |
  | 320 | 0, and **+** off too | no | 413 / 320 |

  So the whole Settings page scrolls sideways once Months is open. At 360 and 320, *Insert a named day* (at 320) and
  *Remove month* (at both) are reachable only by swiping the page sideways, with nothing to show they are there. At 390
  the trash is cut in half (`S/c4-phone-390-months.png`, `S/c4-phone-320-months.png`).
- **Mechanism.** `CalendarEditor.tsx` around line 221. The second line is
  `<div className="flex shrink-0 items-center gap-2 pl-8">`. That is `pl-8`, an 80px length, *days*, the
  *outside the months* label, and two 44px buttons, all in one non-wrapping, non-shrinking group. UX-4-4's fix made
  the row wrap between the name and this group, not within the group. The Part 4 test holds the name's width (≥ 200),
  which passes.
- **Who.** Phone users building a calendar: the intercalary days the guide's Shire example needs are added with the
  **+** that is off-screen.

### UX-7-2 · medium on phones: the family tree's own buttons are 8px, and the succession card's are 24

*Family tree: the tree, succession. It costs phone users.*

- **Did.** WH with the family entered, phone at 390, *Around Hindley Earnshaw* (`S/f5.mjs`).
- **Happened.** Measured on touch:
  - each card's pencil (*Edit … family*) is **8×8**;
  - each fold (*Fold …'s descendants*) is **8×8**;
  - a name button is 89×**14**;
  - zoom in, zoom out and fit view are 26×27;
  - in the editor below: *Close* 24×24, *Add a parent / partner / child* 28 tall, *From this scene…* 24 tall,
    *Add a succession* 28 tall.

  The tree is drawn at its fitted zoom, so a 14px button at zoom 1 is 8px on screen. The guide says "the pencil opens
  their Family… the pencil scrolls down to it", and that is a target smaller than a fingertip's tenth.
- **The succession card.** Its pencil, trash, line arrows and take-out ✕ are `h-6 w-6` with no `pointer-coarse:`
  size (`SuccessionPanel.tsx` lines 85, 88, 140–142). I measured them at 24×24 on the laptop (`S/s1.mjs`). I did not
  re-measure them on touch, because the succession was deleted by then. The class list gives them no other size.
- **Mechanism.** `FamilyTreeView.tsx` `PersonNode`: the pencil and fold are bare `<button>`s around a `h-3 w-3` icon,
  inside React Flow's scaled viewport. UX-4-15's touch sizes were applied to `FamilySection`'s rows (now 44), not to
  the tree or the succession card.
- **Who.** Phone users. The pencil is the only way to edit someone's family from the tree.

### UX-7-3 · medium on phones: drawing a region. Its ✕ is under the floor switcher, and the bar is the old, large one

*Maps: Working with the map canvas, regions. It costs phone users. UX-5-15 was done for routes only.*

- **Did.** Alice, *The White Rabbit's House* (two floors), phone at 390, 360 and 320. Map panels → **New region**,
  then taps on the map (`S/m7.mjs`, `S/m8.mjs`).
- **Happened.**
  - **The ✕ is covered.** The floor switcher (now 44px rows, x 234–382, y 249–399 at 390) overlaps the region bar,
    whose top is y 373. A tap at the centre of *Stop drawing the region* lands on the *Levels* group, at all three
    widths. Only its lower 20px is uncovered. The route bar starts at y 402 and is clear.
  - **Not compact.** The region bar is 288×211 at 390, a third of the screen's height. One of my four taps on the map
    landed on it.
  - **It says "click".** *Drawing region — click map to place vertices*, where the route bar says *tap the map to add
    points*.
  - **Sizes.** Eight colour swatches at **16×16** and adjacent; *Save region* 88×**23**; the name field 26 tall.
    UX-5-14 gave the route bar's Save `pointer-coarse:min-h-[44px]`.
- **Evidence.** `S/m7-phone-region-hud.png`, `S/m8-360-region.png`.
- **Mechanism.** `DrawHuds.tsx`: the route HUD has a `compact` branch and touch wording, and the region HUD has
  neither. `FloorSwitcher.tsx` is vertically centred on the map (`top-1/2`), which on a 664px phone reaches into the
  bottom third where both bars sit.
- **Who.** Phone users drawing a region on a map with floors.

### UX-7-4 · medium for keyboard and screen-reader users: focus still drops to `<body>` after these acts

*Family, Research, Calendar, Maps. UX-4-11 fixed the acts it listed. These are the ones it did not list.*

- **Did.** Pressed each with Enter, from the keyboard, on a laptop, then read `document.activeElement`.
- **Happened.** `BODY` after each of these:

  | Act | Screen | Script |
  |---|---|---|
  | The family editor's **Close** (beside the tree) | Family | `S/f4.mjs` |
  | **Delete succession**, once confirmed | Family | `S/s1.mjs` |
  | A research chip's **✕** (*Take grange off the world*) | Research beside a record | `S/r2.mjs` |
  | **Save** in a research card's Edit | Research | `S/r2.mjs` |
  | **Choose the file…**, once a file is given | Research | `S/r2.mjs` |
  | A calendar preset (*Twelve months of thirty*) | Calendar | `S/c1.mjs` |
  | **Remove month** on the last entry | Calendar | `S/c3.mjs` |
  | **Disable calendar**, once confirmed | Calendar | `S/c3.mjs` |
  | **Save route** in the drawing bar | Maps | `S/m3.mjs` |
  | **Save region** in the drawing bar | Maps | `S/m9.mjs` |
  | The route panel's **✕** (*Close route panel*) | Maps | `S/m4.mjs` |
  | **Delete** a route from its panel, and a region from its row, once confirmed | Maps | `S/m4.mjs`, `S/m9.mjs` |

- **Mechanism.** The same as UX-4-11: the focused control unmounts and nothing moves focus. `keepFocus`
  (`src/lib/keepFocus.ts`) exists and was applied act by act:
  - *Enable calendar* has it, and the presets beside it (`CalendarEditor.tsx`, `CALENDAR_PRESETS.map`) do not.
  - Research's **Take off** has it, and the chip's ✕ (`ResearchCard.tsx`, `CHIP_X` buttons) does not.
- **Who.** Keyboard and screen-reader users. Each restarts them at the top of the page. On Maps, that is behind the
  chapter bar's scene buttons (`ux-fix-2-part6.md`, *Things found on the way*).

### UX-7-5 · low-medium: two ways to take research off, one that says so and one that does not; giving a file back is silent too

*Research. It costs everyone a little, and screen-reader users most.*

- **Did.** Heathcliff's Research section: **Take off** on one card, then the **✕** on another card's *The world* chip
  (`S/r2.mjs`).
- **Happened.**
  - **Take off** toasted *Took "The moors above Gimmerton" off Heathcliff · Undo* and moved focus to the next card.
  - The chip's ✕ took *grange* off the world with no toast, no announcement and focus on `<body>`.
  - On the Research screen, a chip's ✕ is the only way to take an item off a record, and it is always the silent one.
  - **Choose the file…** gave the file back (*File not in this copy* went) with no toast and no announcement. The guide
    says *Undo takes the file off again*, but there is no Undo in sight.
- **Mechanism.** `ResearchCard.tsx`: the chip ✕ calls `detachResearch` directly (line ~167); `takeOff` wraps the same
  call with `pushToast` and `keepFocus`. `Thumb`'s `giveResearchFile` toasts only on error.
- **Who.** Everyone who uses the chips. A screen-reader user hears nothing at all.

### UX-7-6 · low-medium: the map sidebar's *where it is* lines are 1.8–3.3:1 in every theme

*Maps, the sidebar's Items section (SB-3's "every row states where it stands"). It costs everyone, in every theme.*

- **Did.** Alice, Maps, a scene chosen, Items open. Swept the sidebar in Paper, Dark Slate and Alice's own theme
  (`S/sw4.mjs`).
- **Happened.**

  | Text (10px) | Paper | Dark Slate | Alice (`theme-fantasy`) |
  |---|---|---|---|
  | *Not placed* | **1.77** | **2.15** | **2.23** |
  | A place name (*Riverbank above Wonderland*) | 2.47 | 3.22 | 3.32 |

  With no scene chosen, every Characters row is at `opacity-60`. Their names, 12px, are **3.86:1** on Paper. They still
  open the character's panel.
- **Evidence.** `S/sw4-theme-paper-items.png`.
- **Mechanism.** `MapSidebar.tsx` line ~910:
  `<p className={… locationName ? 'opacity-60' : 'italic opacity-40'}>`. Line ~622 adds `opacity-60` on the
  Characters row with no `activeEventId`. Part 5 replaced fading by opacity with the muted ink elsewhere, and these two
  were not in its sweep, which chose a scene and kept Items closed.
- **Who.** Everyone reading the map's sidebar, worst on Paper. It is the line the sidebar exists to answer.

### UX-7-7 · low-medium: below 1280px the top bar never says which floor is open

*Maps, Levels: "the top bar, which reads Castle · First floor". It costs laptop users on common screen sizes.*

- **Did.** Alice, *The White Rabbit's House*, each floor, at 1024, 1152, 1280 and 1440 wide. Read the crumb's text,
  its width and whether it overflows (`S/m6.mjs`).
- **Happened.**

  | Width | Crumb width | Floor visible? |
  |---|---|---|
  | 1024, 1152 | 160 (capped) | No: *The White Rabbit's Hous…* |
  | 1280, Ground floor (scale set) | 232 of 234 needed | Cut: *…· Ground fl…* |
  | 1280, Upper floor | 226 | Yes |
  | 1440 | 234 | Yes |

  At 1152 there are about 250px of empty bar beside the cut name (`S/m6-crumb-1152.png`). The floor is the part UX-5-16
  added, and it is the part the ellipsis takes. It is still in the switcher's highlight and the Map Layers row.
- **Mechanism.** `TopBar.tsx` line ~184: `max-w-[160px] truncate … xl:max-w-[280px]` on `[data-map-crumb]`. Its
  `title` holds the full text, which a keyboard or touch user cannot hover.
- **Who.** Laptop users below 1280. The guide's picture (`29-map-levels.png`) was taken at 1440.

### UX-7-8 · low-medium for keyboard and screen-reader users: the tree's pencil opens the editor where they cannot hear it or reach it

*Family tree: "the pencil opens their Family beside the tree". It costs keyboard and screen-reader users.*

- **Did.** Laptop. Focused *Edit Hindley Earnshaw's family* and pressed Enter (`S/f4.mjs`).
- **Happened.**
  - Focus stayed on the pencil. Nothing was announced.
  - The editor was **10 Tabs** away, past every remaining person in the tree. In a large family it is a whole tree
    away.
  - **Escape** did not close it, and did not close the succession's edit form either (`S/s1.mjs`).
  - Its **Close** drops focus to `<body>` (UX-7-4).
- **Mechanism.** `FamilyTreeView.tsx`: `onEdit: () => setEditing(n.id)`. The only effect on `editing` scrolls the aside
  on a phone; nothing focuses it.
- **Who.** Keyboard and screen-reader users.

### UX-7-9 · low: a picture that is not in this copy cannot be given back where it is used

*Research: "an item whose file is in neither says File not in this copy, with Choose the file… beside it".*

- **Did.** Removed *crag*'s file, then opened Heathcliff's Research section (`S/r2.mjs`).
- **Happened.**
  - On the mood board its tile is a blank grey card.
  - Pressing it shows *"crag" has no file in this copy of the book: it was backed up without its research files.*,
    with no way forward and no mention of the Research screen.
  - Its card below shows neither *File not in this copy* nor **Choose the file…** (0 of each).
  - Only the Research screen offers them.
- **Evidence.** `S/r2-missing-open.png`, `S/r2-missing-screen.png`.
- **Mechanism.** `ResearchCard.tsx`: `{!(here && item.kind === 'file' && isImage(item.mimeType)) && <Thumb …/>}`.
  Beside a record, an image's `Thumb` is left out because the board shows it, and `Thumb` is where the missing state
  and its button live.
- **Who.** Writers restoring a copy made without its files.

### UX-7-10 · low: a mood board caption over a light picture is under 4.5:1

*Research, the mood board.*

- 10px white on `bg-black/50` over the picture (`ResearchPanel.tsx` `BoardTile`). Composited over the picture's own
  colour:
  - over white, 3.98:1;
  - over my cream test image (`#f4f1e8`), 4.38:1.
- Reference pictures of skies, snow and paper are the common case.
- **Computed, not swept:** the sweep composites onto the tile's ground, not the image (`S/r2-tile-focus.png` shows the
  caption on the cream tile).

### UX-7-11 · low: long names in the tree are cut with no way to read them, and the tree opens on whoever sorts first

*Family tree.*

- *Catherine 'Cathy' Linton* is cut to *Catherine 'Cathy' L…*. It was 1 of 11 names cut in WH (`S/f4.mjs`). The name
  button has no `title`.
- With no `?focus`, the tree opens *Around* the alphabetically first person. In WH that is Cathy, who at Ch. 1 is
  *not born yet* (`S/f2-tree-laptop.png`). The mechanism is `inFamily[0]` in `FamilyTreeView.tsx`.

### UX-7-12 · low for screen-reader users: two colours called pink, and colour spelled two ways in one panel

*Maps, the region panel.*

- The region panel's swatches include `#e879f9` and `#f472b6`, and `colorName` calls both *pink*. The snapshot lists
  `button "Colour: pink"` twice (`S/m9.mjs`).
- The same panel's label reads **Fill color** above swatches named **Colour: …**. The custom swatch's `title` is
  *Custom color* and its name is *Custom colour*.
- The drawing bar's group is named `"Color:"`, colon included.

### UX-7-13 · low: the Page says *Saving…* on arrival when nothing was typed

*Writing on one page.*

- Opening chapter 2's address on a phone and on a laptop: `data-save-state` read *saving* from about 1.4 s to 1.9 s,
  then *saved* (`S/pg4.mjs`).
- No scene text was written in that time (its newest `updatedAt` unchanged; `S/pg3.mjs`).
- A writer who opens the Page to read and closes it at once is told it was saving.
- **Mechanism.** `oweSave()` sets `unsaved` (`DraftBook.tsx` line ~767). Something on arrival calls it, and the save
  that follows finds nothing to write. I did not trace which change on arrival it is.

### UX-7-14 · low: in a route or region panel, Escape inside a field does nothing; Enter in the drawing bar's name does not save

*Maps.*

- With the caret in the route panel's Notes, Escape twice left the panel open and focus in the field (`S/m4.mjs`). The
  notes were kept on blur, so nothing was lost.
- The guide's *"by its ✕, by its row, by Escape"* holds only with focus outside the fields.
- In the drawing bar, Enter in *Route name…* did nothing. Save is a separate stop (`S/m3.mjs`).

### UX-7-15 · low: the Add research dialog's buttons sit on its note field

*Research.* At 1280 and at 320 (`S/r1-add-dialog.png`, `S/r4-add-320.png`), the footer's buttons start at the pixel
where the *Research note* field ends. There is no gap between them.

---

## The guide out of step

1. **"Add research… opens on the kind you used last."** Measured (`S/r4.mjs`): after a Link on the Research screen,
   the same screen reopened on Link. A character page's dialog opened on **File**, and so did the Research screen after
   going away and back. The memory is per dialog instance and per visit. **The guide overstates it**; either the app
   keeps the last kind for the world, or the guide says "while you stay on the screen".
2. **"…and the top bar, which reads *Castle · First floor*"** holds from 1280 wide (UX-7-7). The breadcrumb paragraph's
   "the layer's name from about 1024" is true, and the floor is the part cut. **The app is wrong**: it has the room.
3. **"On a phone each month's name has a line of its own, with its length and buttons below it."** The buttons are
   below it, and off the screen at 360 and 320 (UX-7-1). **The app is wrong.**
4. **"File not in this copy, with Choose the file… beside it."** Only on the Research screen (UX-7-9). **The app is
   wrong**, or the guide should say where.
5. **Routes and regions: "whatever you were typing when the panel closes — by its ✕, by its row, by Escape — is kept
   too."** Escape does not close the panel from inside a field (UX-7-14). **Both**: the guide can say "Escape, from
   outside a field", or the panel can take Escape from a field.
6. **"On a phone… the route's bar along the bottom is kept small… it counts the points."** It is true of routes and
   reads as if it were true of drawing generally. The region bar is full size and says *click* (UX-7-3). **The app is
   behind the guide's intent.**
7. **"A writer's map is left exactly where they left it."** Within a session, yes: Characters and back returned to
   *The White Rabbit's House · Upper floor*. After a reload it opened on *Wonderland* (`S/m2.mjs`). The active map is
   not in `partialize`. **The guide should say "while the app is open"**, or the map should persist.
8. **`29-map-levels.png`** was taken 1440 wide (2880 at 2×). It shows a crumb that a 1024–1279 window does not
   (UX-7-7). **The picture is accurate for its width**; it is worth knowing why it looks better than most laptops.

---

## What I only suspect

- **Deleting a floor cannot be undone, while deleting each place on it can.** The confirm says *"This removes the
  level's image and all locations on it. This cannot be undone."* (`S/x1.mjs`). I did not confirm it, so I do not know
  whether Undo brings it back despite the words. If it does not, a floor holding ten places is the one delete here that
  loses places for good. *Settles it:* delete a floor with a place on it, then Ctrl+Z.
- **The clipping search fix (UX-4-19).** Searching *Gimmerton* listed two places first. My script did not reach the
  research result, so I neither confirmed nor refuted it.
- **The 101-person readable zoom (UX-4-19).** Not re-tested; WH has 11 people.
- **The region bar's ✕ at its uncovered edge.** I hit-tested the centre only. A tap in its lower 20px probably works.
- **The research PDF in the browser.** A popup opened with an empty URL. I did not check what it showed.
- **A character's age in the Writer's Brief.** The birth date picker works behind **Edit** with the Iliad's months
  (`S/ag1.mjs`). I did not set a date and read the age.

---

## What worked

- **The Page and the address.** All 13 steps of binder, typed address, Back, Forward, another screen and back put the
  right chapter's heading at the top, and the time cursor with it (`S/pg1.mjs`). On the binder, Space goes to the
  scene with the caret at its start, and Ctrl+Alt+↓ walks scenes across chapters.
- **The Family Add forms** are a model keyboard form:
  - focus goes in on open;
  - the selects are named by label *and* value (*Child Hareton Earnshaw*);
  - the filters narrow at once;
  - the refusals say exactly why (*Mr Earnshaw and Catherine Earnshaw are already family, as partners.*);
  - focus comes back to the button that opened them.
- **Succession**: adding, the eldest-first line through an adoptive son, *Chosen by hand* starting from it, renaming
  with a refusal for an empty name, and a delete that confirms with focus on Cancel and offers Undo.
- **The tree for a screen reader**: every edge is a named picture (*Mr Earnshaw, adoptive parent of Heathcliff*).
  There are 21 Tab stops from the header to *Add a succession*, each with a visible ring.
- **Research's core**: refusals name the file and why; the lightbox takes and returns focus; the mood board's arrows
  keep focus; **Take off** says so, with Undo.
- **The calendar editor at a desk**: the Overlithe case, the leap rule's own explanation, the disable confirm counting
  what goes (*11 months, 1 named day, a week of 7 days and a leap rule*), and no contrast failures in Paper or dark.
- **Maps for the keyboard**: two skips take **Map tools** from about 220 Tabs to 10. The upload area is a button,
  the floors rename by Enter and give focus back, and a measurement is announced and goes with Escape.
- **Floors**: *On the map* lists every floor by building and floor, and moving a place between floors needs no
  database write any more.
