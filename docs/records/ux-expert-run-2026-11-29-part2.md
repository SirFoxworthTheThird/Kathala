# UX expert run, 2026-11-29, part 2: map playback, levels, routes and scale; Read aloud

Commit `ae2ca4f`, against the production build already being served at `http://localhost:4202` (Library staged,
e2e seam on). Nothing was built or restarted. Finding ids are `UX-5-n`, since part 1 of this run used `UX-4-n`.

Scripts and screenshots are in
`/tmp/claude-0/-home-user-PlotWeave/0059390a-1dc2-55c6-9e96-a775864ab3c7/scratchpad/ux4b/`, written `S/` below.

## Before the findings: what this machine could and could not show

- **Alice's map art is not here.** The staged `dist/library/` holds only the `.pwk`/`.pwb` files and `index.json`,
  so `library/alice-in-wonderland/maps/wonderland.webp` is answered by the preview server's SPA fallback
  (`200 text/html`). Every Alice map was drawn bare, and the browser's broken-image glyph with *"Map: Wonderland"*
  was drawn in the canvas's top-left corner (`S/a01-alice-maps-1280.png`). This is **not** UX-3-25 coming back.
  The e2e build sets `VITE_LIBRARY_BASE_URL` to `'./'` (`vite.config.ts:39`), so the picture's address is
  relative, and `probeableAddress` (`src/lib/mapImageState.ts`) probes only `http(s)`. The map is therefore marked
  `ready` without ever being loaded. A normal web build resolves to `https://kathala-library.netlify.app/…`, which
  is probed. Where I needed a real picture I used **Start a blank map** and uploaded PNGs I generated.
- **Read aloud was driven with stubbed speech.** Headless Chromium has no voices. An init script
  (`S/stub.mjs`) replaced `window.speechSynthesis` and `SpeechSynthesisUtterance`. The stub offers two local voices
  (*Daniel*, *Samantha*) and one online voice (*Google UK English*, `localService: false`). Its `speak` queues
  each utterance, and a test step fires `onend`. It fires no `boundary` events, and the app does not use them
  (`ReadAloud.tsx` advances on `onend`). **Not verified**, because the stub cannot show it:
  - real voices and their timing;
  - what a real engine does on `cancel()` mid-word;
  - the online-only and no-speech-API messages, which I read in the code and did not render;
  - anything audible.
- **The floors in Alice were made by me.** No Library book has a level group. I added an *Upper floor* to
  *The White Rabbit's House* through **⋯ → Add level**. I then moved *Upstairs Bedroom* and *Chimney* onto it
  **by writing `mapLayerId` in the database**, because the app's own picker cannot do that (UX-5-6). The scripts
  are `S/floorsetup.mjs` and `S/f2.mjs`.

## What I covered

Laptop means 1280×800, mouse, `deviceScaleFactor: 1`. Phone means `iPhone 13` emulation (touch, `pointer: coarse`)
at 390×664, and at 360 and 320 wide where stated. SR means Playwright `ariaSnapshot()`. Paper means the world's
theme set to `theme-paper`. "Dark" means the default theme, since Jekyll ships with `theme-horror` and I measured
that too. Contrast is computed from the computed colours, with each layer's alpha blended down to an opaque
background, and with the element's opacity multiplied in.

| Section | Laptop | Phone | Keyboard | SR snapshot | Paper | Notes |
|---|---|---|---|---|---|---|
| Playback: play, speed, stop, the map as a stage | ✓ Alice, writer and reader | ✓ 390/360/320, measured | ✓ Tab to Play (27 presses), Enter, Stop | ✓ bar controls | ✓ bar contrast | Pins gliding: watched in screenshots only, not measured. |
| Playback off the Map screen | ✓ Characters, Manuscript Page, reader's Read | — | ✓ top-bar steppers disabled | ✓ bar snapshot | — | |
| Journeys, trails (Show chips) | partly: state and contrast only | screenshot | — | ✓ | ✓ measured | Drawing of trails/journeys not re-measured; the last review verified them (`ux-review.md` §14). |
| Levels: Add level, floor switcher | ✓ blank world and Alice | ✓ touch, sizes, invisible controls | ✓ tab sequence, rename, delete confirm | ✓ | ✓ measured | Ground-floor delete and the switcher's **+** driven after the server restart (`S/f5.mjs`). |
| Characters moving between floors; floors in playback | ✓ Ch.4, measured every 2.5 s | — | — | — | — | Needed a database write to set up (above). "At the building's pin on the parent map" was not checked. |
| Routes: drawing, HUD, route panel, delete, Undo | ✓ blank map | ✓ 390 and 320 | ✓ New route, Escape | ✓ HUD and panel | ✓ HUD measured | Region drawing not driven. A long-press opening the context menu was simulated with a synthetic `contextmenu` event only. |
| Setting a scale; Measure | ✓ | — | partly: Escape | ✓ dialog | — | Recalibrate not driven; Clear scale is UX-3-5's and was not re-checked. |
| Read aloud | ✓ writer and reader (stub) | ✓ 390/360/320, reader and writer | ✓ Enter, Space, Tab, Stop | ✓ toolbar | ✓ highlight measured | See the stub caveat above. |
| Reading mode | ✓ playback stop, Read aloud moving the place | ✓ Read aloud row | — | — | — | Floor switcher read-only state not looked at. |

Not covered at all: AI Locations' `levels`, ghost pins and echo rings, region drawing, Export as PNG, Replace image.

---

## Findings

Ranked by what each costs the person using the app.

### UX-5-1 · high: Playback keeps running after you leave the map, and nothing outside Maps can stop it

*Maps, Press play (§18). It costs everyone, and readers most.*

- **Did.** Alice, writer, laptop. Pressed **Play story on the map**, then went to Characters by the rail
  (`S/p2.mjs`).
- **Expected.** The guide: *"The player — play, stop and the speed control — appears on the Map screen only…
  playing the story is a thing the map does."* So I expected leaving the map to stop it, or the screen I went to
  to offer a way to stop it.
- **Happened.** The cursor kept moving on Characters:
  - +12 s *Down the Well*;
  - +18 s *The Key and the Garden*;
  - +30 s *Shutting Up Like a Telescope*.

  The bar there offered only `Compare chapters`, `Clear the selected moment` and `Hide the chapter bar`. The top
  bar's *Previous moment*, *Next moment*, the pill and *View all chapters* were all `disabled`. Clicking a scene
  tick did not stop it either: it jumped to *Who Are You?* and kept playing from there (+9 s *A Recitation Gone
  Wrong*). After a hash navigation to the Manuscript it was still going (*One Side and the Other*). On a writer's
  Page the caret and scroll were left alone (`scrollTop` 138 throughout, and typing landed where it should), so
  for a writer this costs nothing worse than a frozen time cursor.
- **For a reader it moves their place through the book.** Alice in reading mode: play on the map, then open the
  book (`S/p3.mjs`). The reader's place went from *A Rabbit with a Watch* to *Down the Well*, *The Key and the
  Garden* and *Shutting Up Like a Telescope* in 24 s, while they sat on the first paragraph.
  - *Back to your place* appeared.
  - *In this scene* still said *A Rabbit with a Watch*.
  - The only control in the bar was *Clear where you have read to*.

  Left alone, playback walks to the last scene, about 8 s a scene at 1×. Reading mode reveals up to the place,
  so this reveals the book.
- **Evidence.** `S/p02-playing-on-characters.png`, `S/p04-reader-read-while-playing.png`.
- **Mechanism.**
  - The timer lives in `useTimelinePlayback` (`src/features/timeline/useTimelinePlayback.ts`), mounted by
    `ChapterTimelineBar`, which is on every screen.
  - `Controls` hides play, pause and stop off the map (`player = !!useMatch('/worlds/:worldId/maps')`,
    `TimelineControls.tsx`).
  - Nothing sets `isPlayingStory` false when the map unmounts.
  - `TimeCursor` disables its steppers while `isPlayingStory`.

### UX-5-2 · high: On a phone, the chapter bar scrolls its own Pause and Stop off the screen

*Press play (§18), On a phone. It costs phone users.*

- **Did.** Alice, writer, phone at 390, 360 and 320. Tapped Play, then read the Pause button's position every
  6 s (`S/p5.mjs`).
- **Expected.** Pause and Stop stay where Play was.
- **Happened.** For the first scene Pause sat at x=6. After the first scene change it was at:
  - **x=−46** at 390;
  - **−76** at 360;
  - **−116** at 320.

  The bar's row had been scrolled (`scrollLeft` 52/82/122, `scrollWidth` 486 in a 390/360/320 box). At 320 Pause,
  Stop and the speed control are all off the screen (`S/p08-phone-320-playing.png`). At 390, Pause is gone and
  Stop is at the edge (`S/p07-phone-playing-later.png`). The page itself does not scroll sideways
  (`documentElement.scrollWidth` equals the viewport), so no swipe brings them back.
- **Without playback too.** At 320, stepping the cursor six scenes moves **Play** to x=−72 (`S/p6.mjs`). The same
  steps on the Manuscript at 320 leave its bar alone, because that bar has no player and fits.
- **Mechanism.** `ChapterTimelineBar.tsx:226` calls
  `activeMarkerRef.current?.scrollIntoView({ inline: 'nearest' })` on every cursor change. `scrollIntoView`
  scrolls **every** scrollable ancestor, including an `overflow: hidden` one. The track row is `overflow: hidden`
  (`SingleTrack.tsx:51`) and, on Maps, wider than the phone: six 44px controls (`.tl-hit`) plus the 10rem scene
  panel. So the row itself is scrolled to bring the tick into view.
- **Costs.** The only way to stop on a 320 phone is *Clear the selected moment*, which also throws away the
  writer's moment.

### UX-5-3 · medium-high: In Read aloud, Space stops the reading instead of pausing it

*Reading the book, Read aloud. It costs everyone who uses the shortcut, mouse and keyboard alike.*

- **Did.** Jekyll and Hyde, writer, laptop, stubbed speech (`S/r1.mjs`, `S/r2.mjs`).
  1. Clicked **Read aloud**, then pressed Space.
  2. Separately, Tabbed to **Read aloud**, pressed Enter, then pressed Space.
- **Expected.** The guide: *"**Space** pauses and resumes, and does not scroll the page."*
- **Happened.** In both cases the toolbar vanished, `aria-pressed` on Read aloud went `false`, and the reading
  stopped. A press of Read aloud starts again from the scene on screen, not from the sentence you were on. Space
  did pause and resume only after I clicked into the prose first, which moved focus to `BODY`.
- **Mechanism.** Starting leaves focus on the Read aloud button, whether you click it or press Enter on it. The
  shortcut's handler (`ReadAloud.tsx`, the `onKey` effect) deliberately ignores Space when the target is a
  `BUTTON`, so the browser's own Space activates the focused button. That button's `onToggle` turns reading
  aloud off.
- **Reproduced:** three times across two scripts.

### UX-5-4 · medium: The floor switcher's rename and delete are invisible on touch, and still tappable; on a keyboard they take focus while invisible

*Levels (floors). It costs phone users and keyboard users.*

- **Did.** Gave a map a second floor. On the phone I read each control's effective opacity, then tapped 8px from
  the right end of the *Upper floor* row. On the laptop I Tabbed through the switcher (`S/f3.mjs`, `S/f4.mjs`).
- **Expected.** The guide: *"**rename** a floor (double-click it, or the pencil), or remove one with its trash
  icon."* The app's rule is that a hover reveal is drawn on touch, and that a visible control is a tappable one
  (`src/index.css`, HB-2d).
- **Happened.**
  - On the phone, **Rename this level** and **Delete this level** measure `16×16`, `opacity 0`,
    `pointer-events auto`. The tap opened **"Delete "Upper floor"? This removes the level's image and all
    locations on it. This cannot be undone."** (`S/f08-phone-after-tap.png`). The confirm saved the floor, but
    a press on the floor's own name opened a destructive dialog.
  - Rename cannot be reached on a phone at all: the pencil cannot be seen, and a double-tap is not a double-click.
  - On the laptop the tab sequence is `Add a level above (op=1) → Upper floor (op=1) → Rename this level (op=0) →
    Delete this level (op=0) → Ground floor …`. That is two invisible focus stops per floor.
- **Mechanism.** `FloorSwitcher.tsx:92` uses a *named* group, `opacity-0 … group-hover/floor:opacity-100`. The
  touch rule matches `[class*="group-hover:opacity-"]`, and `group-hover/floor:opacity-` does not contain that
  string, so the rule never applies. There is no `focus-within` reveal either. The same named-group shape is in
  `SeriesCard.tsx:166`; see *What I only suspect*.
- **Also:** the floor buttons are 106×25 and the **+** is 106×22 under a coarse pointer. Both are under the 44px
  the app asks for elsewhere.

### UX-5-5 · medium: The route panel throws away typed changes when it closes

*Working with the map canvas, routes. It costs everyone.*

- **Did.** Drew *The Salt Road* on a blank map and opened its panel. Typed notes, then closed the panel three
  ways (`S/rt1.mjs`):
  - with its ✕;
  - by clicking its row in the sidebar;
  - by Tab, then Escape.
- **Expected.** The panel to keep what was typed, or ask. `escapeCloses` (`src/lib/escapeCloses.ts`) is built on
  the premise that *"a panel's fields save as they lose focus"*.
- **Happened.** Reopened each time, Notes was `""` all three times. Nothing warned. The words survive only if
  *Save changes* is pressed. That button appears at the foot of the body only once something is edited, and Tab
  from Notes lands on it.
- **Mechanism.** `RouteDetailPanel` keeps name, type and notes in local state and writes only in `handleSave`
  (`RouteRegionDetailPanel.tsx`). The region panel uses the same `dirty` pattern for its non-moment fields. I read
  that in the code and did not drive it.
- **Also seen:** clicking the selected route's row toggles the panel shut. That is how the second path lost
  its text.

### UX-5-6 · medium: A place cannot be put on another floor

*Maps, "Putting one on a map"; Levels (floors). It costs writers using floors.*

- **Did.** Added *Upper floor* to *The White Rabbit's House*. Opened *Upstairs Bedroom* from the ground floor and
  opened **On the map** (`S/f1.mjs`).
- **Expected.** The guide: *"Open a place and **On the map** chooses which map it belongs to… This is also the only
  way to move a place from one map to another."*
- **Happened.** The options were:

  ```
  ["Not on a map yet","The Court of Hearts","The Duchess's House","The Rabbit-Hole and Long Hall",
   "The Queen of Hearts' Grounds","The White Rabbit's House","Wonderland"]
  ```

  There is one entry for the building, and it is the ground floor. The new floor is not offered. A place pinned
  on the wrong floor, or made before its floor existed, can only be re-made on the right one, which loses its
  scenes and its people's records.
- **Mechanism.** The picker filters with `isTreeVisible` (`LocationDetailPanel.tsx`; `src/lib/mapLevels.ts:35`),
  which keeps only a group's representative floor. Floors also share the building's `name` (`addMapLevel` copies
  `base.name`), so listing them as they are would show the same name twice.

### UX-5-7 · medium: Map Layers, the Show chips and the floor switcher are about 170 Tab presses from the top

*Maps, "The rows are real controls"; Levels. It costs keyboard users.*

- **Did.** Alice, writer, on a building with two floors. Put focus on `body` and pressed Tab until each control
  was reached (`S/k2.mjs`).
- **Happened.**
  - **Map tools** was reached at Tab 169, and the floor switcher at 170.
  - Ahead of them, in DOM order, come:
    - the top bar and the rail;
    - the chapter bar's 54 scene buttons;
    - the six Map Layers rows with their deletes;
    - the character search;
    - two stops per character (24 characters).
  - Alice is a small cast. With Dracula's it grows by two stops a character.

  There is no skip link and no landmark around the canvas controls. Their DOM order is after the sidebar's, so
  the order is not sensible either: the canvas's own commands come last.
- **Mechanism.** `MapExplorerView` renders the sidebar before the canvas, and the floating clusters are absolutely
  placed after it.

### UX-5-8 · medium: The upload area in Upload Map, Add Level and Replace image cannot be reached by keyboard

*Maps (upload), Levels (Add level), Replace image. It costs keyboard users.*

- **Did.** Opened **⋯ → Add level** and pressed Tab eight times (`S/m1.mjs`).
- **Happened.** The stops were `https://…/map.jpg` input → `Level name` → `Cancel` → `Close`, and round again.
  *"Click to upload map image"* is never reached, so a keyboard user can only link a picture by URL, never upload
  one. The SR snapshot shows it as two paragraphs, not as a control.
- **Mechanism.** `UploadMapDialog.tsx`: the drop zone is a `div` with `onClick` that clicks a hidden
  `<input type="file" className="hidden">`. One component, three dialogs.
- **Not in the backlog:** a search for *Click to upload*, *dropzone* and *upload/keyboard* in `ux-review.md`, the
  2026-11-23 runs and the fix records finds only WRUN-10, which is about the URL field.

### UX-5-9 · medium: The sentence being read aloud is marked at 4.2:1 on the dark themes

*Read aloud. It costs readers with low vision, on dark themes.*

- **Measured** (`S/r3.mjs`, 15px prose). `::highlight(read-aloud)` is `hsl(48 96% 60% / 0.45)` over the page,
  with the text left in its own colour.

  | Theme | Text | Marked background | Contrast | Unmarked |
  |---|---|---|---|---|
  | Default dark | `225,231,239` | `121,108,47` | **4.22:1** | 14.39 |
  | Horror (Jekyll's own) | `224,219,210` | `120,101,31` | **4.12:1** | 14.25 |
  | Paper | `44,38,33` | `249,230,157` | 12.01 | 13.77 |

  15px text needs 4.5:1. `S/r05-highlight-default.png`.
- **Mechanism.** `src/index.css`, `::highlight(read-aloud)`, with one colour for every theme and `color: inherit`.

### UX-5-10 · medium: The Show chips do not say whether they are on, and "off" looks disabled

*Maps, Show chips. It costs screen-reader users and low-vision users.*

- **Measured** (`S/c1.mjs`).
  - *Characters, Trails, Labels, Journeys, Locations* all have `aria-pressed = null`. Each is announced as a plain
    button whose press toggles something you are not told about.
  - An off chip has `opacity-50` on muted text (`MapFilterBar.tsx:67`), which measures **2.64:1** in dark and
    **2.08:1** in Paper at 10px.
  - It is a live control, not a disabled one. *Journeys* sits in that state by default, and the last review
    measured it working (`ux-review.md`, §14).
- **Not filed before.** UX-3-8 named the chevrons and nothing about the chips' state.

### UX-5-11 · medium-low: Stop, and finishing a floor rename, drop keyboard focus to the page

*Press play; Read aloud; Levels. It costs keyboard and screen-reader users.*

- **Measured** (`S/p4.mjs`, `S/r2.mjs`, `S/f3.mjs`). After each of these, `document.activeElement` was `BODY`:
  - **Stop** in the chapter bar, writer and reader alike;
  - **Stop** in the Read aloud bar;
  - Enter in **Rename level**;
  - Escape in **Rename level**.

  In each case the focused control is unmounted: Stop only renders while playing, the Read aloud bar unmounts,
  and the rename input is replaced. Pause to Resume in Read aloud keeps focus, because React reuses the button.
  The floor-delete confirm returns focus to its trash button correctly.

### UX-5-12 · medium-low: The measure result outlives Escape and covers the route HUD's Undo and Save

*Setting a map's scale, Measure. It costs everyone.*

- **Did.** Measured 41 km, pressed Escape, then started **New route** and placed four points (`S/rt1.mjs`).
- **Happened.** After Escape the result card *"41 km (706 px) ✕"* was still visible, with its line and *41 km*
  tooltip on the canvas. Both cards sit bottom-centre, and the result is above (`z-[600]` against `z-[580]`), so
  it covered the HUD's **Undo** and the left of **Save route** (`S/rt04-route-hud.png`). Only its ✕ removes it.
- **Mechanism.** The Escape handler in `MapExplorerView.tsx` that clears `measureResult` is attached only while
  `canvasClickMode` is true, and a finished measurement has left that mode.

### UX-5-13 · medium-low: The route type and drawing controls do not tell a screen reader what is chosen

*Routes. It costs screen-reader users.*

- **Measured** (`S/rt1.mjs` snapshots).
  - In the route HUD and in the route panel, *Road, River, Trail, Sea route, Border, Custom* are plain buttons
    with no `aria-pressed`, so the chosen type is not announced. The panel names the row as a group
    (`group "Type"`), and the HUD does not.
  - The HUD's ✕ is `button` with **no name** (`DrawHuds.tsx`, the `onCancel` button). Its **Undo** is named
    "Undo", the same as the top bar's, for a different act.
  - The region HUD's eight colour swatches have no names either (code only, `DrawHuds.tsx`). UX-3-8 named the
    faction, lore and label swatches, and these were not among them.
  - On the floor switcher, every pencil is *Rename this level* and every trash *Delete this level*, without the
    floor's name. The switcher has no group name.

### UX-5-14 · medium-low: Touch targets in the new controls are 14–32px

*Read aloud, Levels, Routes. It costs phone users.*

Measured under `pointer: coarse` (`S/r4.mjs`, `S/f4.mjs`, `S/rt2.mjs`):

- **Read aloud bar.** Previous and Next sentence are 32×28, Pause 71×28, Stop 60×28, the selects 28 tall. The
  reader row's own Read aloud button is 44×44, because that row has `pointer-coarse:min-h-11`; the bar beside it
  does not.
- **Floor switcher.** Rows are 106×25, the **+** is 106×22, and pencil and trash are 16×16.
- **Route HUD.** The ✕ is 14×14, the type pills are 21 tall, Undo is 59×21, Save route 91×23.

The guide says header buttons and the chapter bar are 44 on touch, and the chapter bar is, measured: Play, speed,
Compare, Clear and Hide are each 44×44.

### UX-5-15 · low: Drawing a route on a phone

*Routes, phone. It costs phone users.*

- **The drawer stays open.** **New route** is in the map-panels drawer, and the drawer stays open after it is
  pressed. You close it before you can place a point (`S/rt07-phone-390-new-route.png`).
- **The HUD takes 225px of the canvas.** At 390 it sits at y 359–584, 41% of the canvas, centred where you are
  drawing. Of three taps, one landed on it and was not a point (`2 points`, `S/rt08-phone-390-drawing.png`).
- **The words assume a mouse.** The empty Routes section says *"or right-click the map"*. The guide describes
  only right-click. A phone has neither.

### UX-5-16 · low: On an upper floor, nothing says which map you are on

*Levels; Maps (breadcrumb). It costs everyone.*

- **Measured** (`S/k3.mjs`). On the ground floor, *The White Rabbit's House* row in Map Layers is
  `aria-current="true"` with background `rgb(58,66,46)`. On the Upper floor, no row is current and its background
  is transparent (`S/f04-playing-upper.png`).
- The breadcrumb says *The White Rabbit's House* on either floor. Which floor you are on is told only by the
  switcher's highlight.

### UX-5-17 · low: Route and region deletes say "cannot be undone", and Undo brings them back

*Maps, "Deleting a map asks first…". It costs everyone, through needless fear and an inconsistent promise.*

- **Did.** Deleted *The Salt Road* from its panel, then pressed the top bar's Undo (`S/rt1.mjs`).
- **Happened.** The confirm read *"Delete "The Salt Road"? This cannot be undone."* No toast followed. The top
  bar then offered *"Undo: Deleted route "The Salt Road" (Ctrl+Z)"*, and pressing it restored the route.
- **Mechanism.** `deleteMapRoute` and `deleteMapRegion` go through `journalDelete` (`useMapRoutes.ts:46`,
  `useMapRegions.ts:44`). The confirm text in `RouteRegionDetailPanel.tsx` and `MapSidebar.tsx` predates that.
  The guide's own rule is that a delete Undo can reverse says *"Undo brings it back"* and offers it in a toast.

### UX-5-18 · low: Nothing is announced as playback or a measurement goes

*Press play; Measure. It costs screen-reader users.*

- The scene changing under playback, the floor switching and the story-notes overlay are not in any live region.
  The only `role="status"` in `MapExplorerView` is the *Loading maps* placeholder.
- The measure result (*41 km (706 px)*) is not in a live region either: `result live? false`.

Playback is a visual feature, but the scene it reached is the moment the whole app is now set to.

### UX-5-19 · low: On a phone, starting Read aloud from Book tools leaves the book covered

*Read aloud; On a phone. It costs phone writers.*

- **Did.** Phone at 390, writer: **⋯ Book tools**, then **Read aloud** (`S/r5.mjs`).
- **Happened.** Book tools stayed open (`aria-expanded` true). The Read aloud bar landed at y 518–635 with the
  prose below the fold, so the sentence being spoken was not on screen (`S/r06-phone-writer-390.png`). Closing
  Book tools fixes it (`S/r07-phone-writer-closed-tools.png`). Readers are not affected, since their Read aloud
  is in the always-visible row.

---

## The guide out of step

1. **The guide is wrong: *"![Map levels](images/29-map-levels.png)"* shows no levels.** The shot is Alice's
   Wonderland with playback paused and no floor switcher. No Library book has floors, and the recipe in
   `scripts/capture-guide-shots.mjs` (`29-map-levels`) only clicks *The Queen of Hearts' Grounds*. It needs a
   world with a level group.
2. **The guide is wrong: *"![Map editing tools](images/40-map-tools.png)"* shows playback,** not editing tools.
   Its recipe presses *Play story on the map*.
3. **The app is wrong: *"Space pauses and resumes"*** (UX-5-3).
4. **The app is wrong, or the guide should say so: *"On the map… the only way to move a place from one map to
   another"*** is not true for floors (UX-5-6).
5. **The app is wrong on touch: *"rename a floor (double-click it, or the pencil)"*** (UX-5-4).
6. **The app goes further than the guide: *"The player… appears on the Map screen only."*** True of the player,
   but the playing does not stop there (UX-5-1). The guide should say what happens when you leave, once the app
   decides.
7. **The guide is incomplete: drawing routes is described only as *Right-click the canvas*.** The sidebar's
   **New route**, the only way on a phone, is not mentioned.
8. **The guide is incomplete: the breadcrumb is *"Which layer is open"*.** On a floor it gives the building, not
   the floor (UX-5-16).
9. **The guide overstates the phone case: *"the button is greyed out and says why"*.** On a phone reader's row the
   reason is only in the tooltip and the button's description (`[&_#read-aloud-reason]:sr-only`). That was a
   deliberate choice in `ux-fix-part3.md` (D-5) and I am not re-filing it. The sentence is true on a laptop and,
   by sight, not on a phone.
10. **The screenshot matches: `148-read-aloud.png`** shows the app as I found it.

## What I only suspect

- **`SeriesCard.tsx:166` has UX-5-4's mechanism:** `opacity-0 … group-hover/book:opacity-100`, which the touch rule
  does not match. I did not open a series on a touch device. *Would settle it:* phone emulation, a series with a
  book, and the effective opacity of that control.
- **Playback ignores `prefers-reduced-motion`.** `grep` finds no reduced-motion handling in `src/features/maps`, the
  timeline controls or `playbackTiming`. Under `reducedMotion: 'reduce'` I sampled the canvas wrapper every 50 ms
  for 14 s and never caught the `scale(0.88)` layer transition. That window may simply have missed it, because
  the scene-following effect switches layers without the transition. *Would settle it:* a layer switch driven
  by `usePlaybackQueue`, and a recording of pin `transition` styles.
- **A real long-press on a phone may open the right-click menu.** I dispatched a synthetic `contextmenu` and the
  menu appeared, with items 158–165 wide and 32 tall. Whether a finger's long-press on Leaflet produces that
  event on iOS Safari and Android Chrome is untested.
- **A self-hosted fork with a relative Library address gets the broken-image glyph** instead of *"could not be
  loaded"*, by the mechanism in the preamble (`probeableAddress` skips non-`http(s)`). *Would settle it:* probe
  same-origin relative URLs too, and watch the banner on this build.
- **Real speech engines.** I did not test whether `cancel()` followed immediately by `speak()` (every Next, Previous
  and Resume does this) behaves on Safari and on Chrome with OS voices, where it has historically dropped the
  next utterance.

## What worked

- **Playback follows the story across maps and floors.** It went Wonderland → *The Rabbit-Hole and Long Hall* at
  *Down the Well*. On my two-floor house it went Ground → **Upper** at *An Arm out of the Window* and back to
  Ground at *Pebbles Become Cakes*, measured every 2.5 s (`S/f2.mjs`). A writer's map was left where it was until
  play was pressed, as the guide says.
- **Stop does what the guide says for each person.** For a writer it cleared to *All chapters*; for a reader it
  left the place where playback had carried it.
- **The chapter bar on touch is 44×44,** every control (Play, speed, Compare, Clear, Hide), and its speed button is
  named by purpose and value (*Playback speed: 1×*).
- **Set map scale.** It says *"Click the first point on the map"*, then *"Now click the second point"*, then the
  dialog says what the scale would make the whole map (*234 km across*) as you type. The unit select is named
  *"Unit km"*, value included, which is the rule in `CLAUDE.md`. Measure armed only once a scale existed, and
  measured 41 km.
- **The route HUD says why Save is dead,** *"Needs a name and two points."*, as a `status`. Escape in it cancels the
  drawing and returns focus to *New route*. Delete is journalled and Undo restores the route.
- **Read aloud does its main job.**
  - It starts at the scene on screen, announcing *"Chapter 1. Story of the Door."*, and marks the heading, then
    each sentence.
  - The page follows: after 40 sentences the mark was at y 439–504 of 800.
  - Resuming restarts the sentence.
  - A reader's place followed the reading into the next scene (*A Cheque from a Respectable Name*).
  - Speech was cancelled on going to Page, and on going to Maps.
  - The online voice was not offered.
  - Voice and Speed are native selects that announce their values (`combobox "Voice": option "Daniel (en-GB)"
    [selected]`).
  - The bar is a named `toolbar`, and its sentence counter is not a live region, as the guide promises.
  - Nothing overflows at 390, 360 or 320.
  - In Paper the mark is 12:1.
- **Deleting the ground floor keeps the building reachable,** as the guide says. With *Tower*, *Upper floor* and
  *Ground floor*, I deleted Ground. The parent pin *The White Rabbit's House* was re-pointed from *Ground floor*
  to *Upper floor*, and opening the building from Map Layers landed on *Upper floor* (`S/f5.mjs`,
  `S/f10-after-ground-delete.png`). The switcher's **+** opens the same *Add Level* dialog as the ⋯ menu, and a
  third floor was stacked on top. Its confirm says *cannot be undone*, and this one is true: adding and deleting
  floors write the table directly (`ux-fix-part4.md`).
- **The floor switcher's text contrast holds:** 5.5–6.6:1 in dark, 4.9–5.5:1 in Paper, measured over both black and
  white beneath its 95% card. Its delete confirm is keyboard-complete: focus starts on Cancel, and Escape returns
  focus to the trash button.
