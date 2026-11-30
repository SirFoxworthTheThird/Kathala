# UX expert run, 2026-11-29, part 1: Calendar & character ages, Family tree, Research

Build: commit `ae2ca4f`, production build served at `http://localhost:4201` by the session that started this
run (Library staged, e2e seam on). Nothing was rebuilt. Scripts and screenshots are in
`/tmp/claude-0/-home-user-PlotWeave/0059390a-1dc2-55c6-9e96-a775864ab3c7/scratchpad/ux4a/`. Below, "scratch/" means that
directory.

Sizes: laptop is 1280×800 or 1280×900. Phone is iPhone 13 emulation (390×664, touch, coarse pointer), narrowed to 360
and 320 where stated. Tablet checks were at 1024×768 and 768×1024. Themes: each Library world's own dark theme
(*Wuthering Heights* gothic, *Dracula* crimson). The app's default dark is the `:root` navy. Paper (`theme-paper`)
was set on the world. Contrast figures come from computed colours, composited through every ancestor's
background and the product of opacities (`contrastSweep` in `scratch/lib.mjs`).

Books used:

- *Wuthering Heights*. It has no family recorded, so I entered the Earnshaw/Linton family through the UI with
  `scratch/fam.mjs` (12 links) and reused the resulting relationships.
- *Dracula*: 84 scenes, 25 characters, a calendar.
- *Strange Case of Dr Jekyll and Mr Hyde*, with a synthetic six-generation family of 139 people added for the
  "many items" state.
- A blank world for the calendar's empty states.

*Middlemarch* is not in this Library.

---

## What I covered

| Section | Laptop | Phone (390/360/320) | Keyboard | SR snapshot | Dark / Paper | Notes |
|---|---|---|---|---|---|---|
| **31 Calendar & character ages**: the editor (enable, presets, months, named days, week, leap rules, eras, disable) | ✓ blank world, Dracula | ✓ all three widths | ✓ full Tab walk (91 stops) | ✓ | ✓ / ✓ (sweep: no failures) | Eras driven only to the point of adding *BC and AD*; e2e covers the arithmetic. |
| 31: pinned dates (scene panel, *A scene pinned to a date* setting) | ✓ Dracula | — not driven on a phone | ✓ typing into the fields | ✓ | own dark only | Calendar-view drag-to-pin **not re-checked** (part 3 covered it). |
| 31: birth date and age | ✓ (Mina, age 23 at Ch. 6) | — | partly | ✓ | own dark | |
| 31: Calendar view | spot-check only | — | — | — | — | Covered in the 2026-11-23 run. Not re-checked, apart from comparing the guide's picture. |
| **23 Family tree**: Family section, tree, fold/open/edit | ✓ WH, built by hand | ✓ 390/360/320; tablets 1024 and 768 | ✓ | ✓ | ✓ / ✓ | Large state: synthetic 139-person family. |
| 23: **Succession** (add, eldest first across the cursor, by hand, reorder, delete) | ✓ | sweep only (the aside is the whole screen at 320) | ✓ | ✓ | ✓ / ✓ | |
| 23: reading mode | ✓ WH at Ch. 5 | — | — | ✓ | own dark | |
| **21 Research**: screen, add file/PDF/link/clipping, refusals | ✓ Dracula | ✓ 390/360/320 | ✓ | ✓ | ✓ / ✓ | |
| 21: open (lightbox, PDF tab, link tab) | ✓ | — (popup behaviour on iOS not testable here) | ✓ | ✓ | own dark | |
| 21: attach (card filter, *Attach research you have…*, character/item/place panels), mood board | ✓ | ✓ character panel | ✓ | ✓ | own dark | Mood board drag not driven by touch, since Chromium touch emulation does not drive HTML5 drag-and-drop. |
| 21: on the Page | ✓ 1280 | ✗ **absent** at 900 and 390 (UX-4-5) | — | ✓ | own dark | |
| 21: delete / undo / file restored; delete a character → *Attached to nothing* → undo | ✓ | — | ✓ | ✓ | own dark | |
| 21: export without files → import → *File not in this copy* | ✓ | — | — | ✓ | own dark | The 200 MB default was not exercised. |

Not applicable:

- Research in reading mode: the screen redirects to the dashboard, which I confirmed.
- Loading states: these screens draw from IndexedDB, and I saw no spinner or skeleton in any of them.

---

## Findings

Ranked by what they cost the person.

### UX-4-1: high: The family tree is unusable on a phone. The tree gets 70px at 390, 40px at 360, and nothing at 320

- **Who it costs:** phone users. On a phone the screen is, in effect, only the Succession panel.
- **Screen:** Family (rail). Guide *Family tree* → "**Family** in the rail draws it."
- **What I did:** I opened WH's family (11 people at Ch. 20) on iPhone 13 emulation, then narrowed to 360 and 320
  (`scratch/f8.mjs`).
- **Expected:** a tree I can pan and read, with the succession below it or in a drawer.
- **What happened:** the bounding boxes of `region "Family tree"` and `aside "Beside the tree"` were:

  | Viewport | Tree | Aside |
  |---|---|---|
  | 390 | **70×371** | 320 wide |
  | 360 | **40×447** | 320 wide |
  | 320 | **0** wide | the whole screen |

  At 390 the tree is a column of specks (`scratch/fam-phone390.png`). At 320 there is no tree at all
  (`scratch/fam-w320.png`). On a tablet it is fine: 652px at 1024, 448px at 768.
- **Mechanism:** `FamilyTreeView.tsx`, `<aside … className="flex w-80 shrink-0 …">` beside a `flex-1` tree. There is no
  breakpoint: the aside is a fixed 320px at every width. The pencil's family editor also opens in that aside, so on
  a phone the editor is the only part that works.

### UX-4-2: high: *Disable calendar* destroys a hand-built calendar in one click, with no confirmation and no undo; *Remove month* and every other calendar edit are unundoable too

- **Who it costs:** everyone with a calendar, especially a fantasy calendar built by hand.
- **Screen:** World settings → Calendar. Guide *Calendar & character ages*.
- **What I did:** on a blank world I applied *Twelve months of thirty*. I renamed month 1 *Thawmonth*, set the suffix
  *AC* and the start year 998, then pressed the trash on entry 3 (`scratch/c2.mjs`, twice across runs).
  - Ctrl+Z gave the toast *"Nothing to undo"*, and the calendar kept 12 entries.
  - I pressed **Disable calendar**. There was no dialog (`dialog` count 0, `alertdialog` count 0).
  - `world.calendar` was `null`. Ctrl+Z again said *"Nothing to undo"*.
  - The operations journal for the world was `[]`.
- **What happened:** the months, names, suffix, start year, week, leap rule and eras are all gone. *Enable
  calendar* brings back Earth's, not the writer's. Every date shown across the app changes at once: chips, the brief,
  pins and birth dates.
  - The button is a grey text link at the bottom of the section, one Tab after *Add an era*
    (`scratch/cal-focus-removeweek.png`).
  - *Remove the leap rule*, *Remove the week* and *Remove the eras* are the same kind of control and also cannot be
    undone. The guide says a leap-rule change "moves every date after the first leap day".
- **Mechanism:**
  - `CalendarEditor.tsx` → `updateWorld(world.id, { calendar: null })`.
  - Every other calendar edit goes through `updateWorldCalendar`.
  - Both write `db.worlds` directly (`useWorlds.ts:75,100`). The world record is outside the journal, so the
    toolbar's undo has nothing to undo.

### UX-4-3: high in the dark themes: error messages are drawn in the *destructive button* colour, measured at 1.8–2.5:1

- **Who it costs:** everyone on a dark theme, which is the default, and everyone with low vision. The message is the
  one sentence that says why an act was refused.
- **Screens:** the Family section's refusal, the Add research dialog's refusals, and Research's *"has no file in this
  copy"*. Each is a `role="alert"`.
- **What I did:** I triggered the guide's own example refusal by adding Hareton as Mr Earnshaw's parent, and the
  research refusals (`scratch/k2.mjs`, `k1.mjs`). I measured the alert's computed colour against its composited
  background.

| Theme | Text | Background | Ratio |
|---|---|---|---|
| Default (navy `:root`) | rgb(129,29,29) | rgb(15,23,40) | **1.81** |
| Gothic (WH) | rgb(147,47,67) | rgb(16,14,20) | **2.48** |
| Crimson (Dracula), dialog | rgb(161,18,18) | rgb(25,20,21) | **2.27** |
| Paper | rgb(174,41,41) | rgb(248,245,241) | 6.15 ✓ |

  Screenshot: `scratch/k-refusal-default-root.png`. The sentence is plainly hard to read there.
- **Mechanism:**
  - `text-[hsl(var(--destructive))]` uses `--destructive`, which every dark theme defines as a dark red
    *background* (`index.css:34`, `0 63% 31%`) meant to carry `--destructive-foreground`.
  - It is used as text colour 14 times in 12 files (`grep -rn "text-\[hsl(var(--destructive))\]" src`): the
    research dialog and card, `FamilySection`, `SuccessionPanel` and others.
  - The 17 `text-destructive` uses are mostly icons; I did not measure those.

### UX-4-4: high on a phone: the calendar's month rows cannot be read or renamed below 1024px. The name field is 26px wide at 390

- **Who it costs:** phone users setting up a calendar.
- **Screen:** World settings → Calendar → **Months**.
- **What I did:** I applied *Twelve months of thirty* and opened Months on an iPhone 13, then at 360 and 320
  (`scratch/c4.mjs`).
- **What happened:**
  - `Month 1 name` is **26×28px** at every width. The row's content is 342px wide inside a 308px row at 390,
    278px at 360 and 238px at 320, so it overflows.
  - The `+` (insert a named day) and trash buttons are squeezed to **12px** wide. The checkbox is 13×13.
  - The names cannot be seen. `scratch/cal-phone-months-390.png` shows empty boxes beside "30 days ☐ outside the
    months".
- **Mechanism:** `CalendarEditor.tsx`, a single `flex items-center gap-2` row. The name input is `flex-1`, but its
  siblings are `w-20` (days), `w-8` ("days"), a `shrink-0` label, and two `h-7 w-7` buttons. Nothing wraps.

### UX-4-5: medium: Research beside the Page does not exist below 1024px

- **Who it costs:** tablet and phone writers.
- **Screen:** Manuscript → Page. Guide *Research*: "On the Page, **Research** beside **Notes** opens the scene the caret
  is in."
- **What I did:** I opened Dracula's Page at 1280, at 900×1100 and on a phone (`scratch/r7.mjs`, `r8.mjs`).
- **What happened:**
  - At 1280 the Research button is there and the panel works (`scratch/page-laptop-research.png`).
  - At 900 and 390 a `Research` button count is **0**. *Book tools* holds Notes and Sprint, but not Research
    (`scratch/page-phone-tools.png`).
- **Mechanism:** `DraftBook.tsx:2406` renders `{!focusSlot && researchButton}`. Below `WIDE` (`min-width: 1024px`),
  `TimelineView` passes a `focusSlot`. The Notes button is portalled into `notesSlot`, but Research has no portal, so
  it is dropped.

### UX-4-6: medium: The scene panel tells a book that keeps its own dates the opposite of what a pin does there

- **Who it costs:** writers of books set to *Keeps its own date*. That includes every book written before the choice
  existed, and every Library book I checked (Dracula).
- **Screen:** the scene panel → **More about this scene** → Pinned date. Guide *Calendar view* → "What that does to
  the scenes after it is the book's choice".
- **What I did:** In Dracula's World settings, *A scene pinned to a date* is checked at **Keeps its own date**
  (snapshot in `scratch/c6.mjs` output). I opened a pinned scene's panel (`scratch/c5.mjs`).
- **What happened:** under the picker it reads *"Sets this scene's day, and the scenes after it count on from it."*
  That is the *Sets the clock* rule.
- **Mechanism:** `SceneFields.tsx` → `TimeField` prints this paragraph unconditionally. It is never given
  `world.pinsSetClock`.

### UX-4-7: medium: The date picker's Day and Year fields cannot be emptied, so typing produces a different date from the one typed

- **Who it costs:** everyone pinning a scene or entering a birth date by keyboard.
- **Screen:** Pinned date (scene panel), the birth date (Overview → Edit), and *When the story begins*. All three are
  the same `InWorldDatePicker`.
- **What I did:** on Dracula's pinned scene I put the caret after the day (5) and pressed Backspace, then typed 7
  (`scratch/c6.mjs`). For the year (1893) I pressed Backspace four times and typed 1894.
- **What happened:**
  - Backspace on "5" gives **"1"**. Typing 7 then gives **17**.
  - The year goes 189 → 18 → 1 → **0**, and typing 1894 gives "**0**1894".
  - Selecting all and typing works (23 → 23).
  - Every keystroke is written to the scene's pin as it lands: day 1, then day 17, then year 189 AD, and so on.
- **Mechanism:** `InWorldDatePicker.tsx`'s Day `onChange` does `Math.floor(Number(v) || 1)`, clamped. `YearField`'s
  does `Math.floor(Number(v) || 0)`. An empty field is never allowed to exist.

### UX-4-8: medium: A closed fix did not hold. UX-3-10's select-name join now says the value twice on seven triggers

- **Who it costs:** screen-reader and voice-control users.
- **What I did:** I took accessibility snapshots of Research and Family (`scratch/r1.mjs`, `f5.mjs`, `f7.mjs`, `f8.mjs`).
  Each was seen in at least two runs.
- **What happened:**
  - `button "Kind: Every kind Every kind"` (Research)
  - `button "Around: Catherine ‘Cathy’ Linton Catherine ‘Cathy’ Linton"` (Family tree)
  - `button "Generations each way: 3 3 generations each way"`
  - `button "Rule for the Heights: Eldest first Eldest first"`
  - `button "Attached to Attached to anything"` (label plus value, as UX-3-10 asked for, but it reads as a stutter)
- **Mechanism:**
  - The UX-3-10 fix (`select.tsx`, `SelectTrigger`) appends the chosen label to any plain `aria-label`.
  - These callers had already put the value into their `aria-label` by hand (`ResearchView.tsx:60`,
    `FamilyTreeView.tsx:217,232`, `SuccessionPanel.tsx:65`), so it is now there twice.
  - `labelAssociation.test.ts` checks that the value is present, not that it appears once.

### UX-4-9: medium: A research picture opens in a modal that never takes focus; Tab walks the page behind it

- **Who it costs:** keyboard and screen-reader users. This applies to every `ImageLightbox`, portraits included.
- **What I did:** I focused *Open whitby-abbey*, pressed Enter, then pressed Tab three times (`scratch/r12.mjs`, and
  once on the Research screen in `r2.mjs`).
- **What happened:**
  - The dialog `"whitby-abbey"` (`aria-modal="true"`) opened, but focus stayed on the button behind it.
  - Tab went to *Open carfax*, *Open whitby-abbey* and *Take whitby-abbey off the world*, scrolling the page under the
    overlay (`scratch/lightbox-tab.png`).
  - *Close image* has `focus:outline-none` and no replacement, so it has no visible focus.
  - Escape does close it, and focus returns to the trigger.
- **Mechanism:** `ImageLightbox.tsx` adds a keydown listener but no initial focus and no trap. Its comment says it is
  "kept in step with `ui/dialog.tsx`". It is not, for focus.

### UX-4-10: medium: Switching a succession to *Chosen by hand* throws the line away. It reads "Held by no one living" until the writer rebuilds it name by name

- **Who it costs:** writers using succession.
- **What I did:** I added *the Heights* from Mr Earnshaw, eldest first. At Ch. 20 it was held by Hareton, with heirs
  Cathy, Heathcliff and Linton. I changed **Rule** to *Chosen by hand* (`scratch/f7.mjs`, `succ-byhand.png`).
- **What happened:** the panel read *Held by no one living*, with an empty `list "Line of the Heights"`. The guide's
  advice, "*Eldest son first* isn't offered … order such a line by hand", means starting from nothing. The writer has
  to re-add every heir, one by one, through *Add to the line…*.
- **Mechanism:** `SuccessionPanel.tsx`'s rule change writes only `{ rule }`. `successionLine` for `byHand` reads
  `s.line`, which was never filled from the eldest-first line.

### UX-4-11: medium for keyboard users: focus drops to `<body>` after most acts on these three screens

- **Who it costs:** keyboard and screen-reader users. Each case restarts them at the top of the page.
- **What happened:** `document.activeElement` was `BODY` after each of these:

  | Act | Screen | Script |
  |---|---|---|
  | **Add a succession** | Family | `f7.mjs` |
  | **Add succession** | Family | `f7.mjs` |
  | **Add a child**, and its **Cancel** | Family | `f9.mjs` |
  | **Enable calendar** | Calendar | `c3.mjs` |
  | an order arrow that reaches the end of the list (children; a hand-ordered line) | Family | `f9.mjs`, `f12b.mjs` |
  | **Take off** | Family and Research | `f9.mjs`, `r3.mjs` |
  | deleting a research item | Research | `r5.mjs` |

- **Mechanism:** in each case the focused control unmounts or becomes `disabled`, and nothing moves focus.
  - Counter-example: the Add research dialog returns focus to *Add research*, which works.

### UX-4-12: low-medium: The mood board can be reordered only by dragging, and its tiles show no focus

- **Who it costs:** keyboard users and probably touch users.
- **Guide:** "drag one onto another to change their order, which is the same order the Research screen shows." That
  holds by mouse (`scratch/r13.mjs`).
- **What happened:**
  - A tile is a `button "Open …"` with no move control and no key handler.
  - Its focus outline is clipped: computed `outline` is present, but the `<li>` is `overflow-hidden`.
    `scratch/moodboard-focus.png` shows no visible ring.
  - The *Kind of research* toggle in the Add dialog is clipped the same way (`scratch/dlg-kind-focus.png`). Only a
    sliver shows.
  - Order is the only order the Research screen has (guide: "in your own order"), so links, PDFs and clippings cannot
    be reordered at all.
- **Mechanism:** `ResearchPanel.tsx` → `BoardTile`.

### UX-4-13: low-medium: The research-file choice exists only on the Cloud Sync panel; other exports always carry the files

- **Who it costs:** writers with large research libraries.
- **Measured:** World settings → Cloud Sync shows *Include research files (55 KB)*. Unticked, it gave a `.pwk` that
  imported with *File not in this copy* on each file (`scratch/r10.mjs`, `r11.mjs`, `res-file-not-in-copy.png`).
- **From code:**
  - The world card's export and *Export split* call `exportWorld(worldId)` with no options (`WorldCard.tsx:125,170`).
  - Folder sync calls `serializeWorldForSync(worldId)` (`cloudSyncHelpers.ts:10`).
  - So above 200 MB those paths write the files, with no warning. That is the case D-3 exists for (research-plan:
    a 530 MB backup "past what a browser reads back").
- **Not reproduced:** I did not build a 200 MB world, so the failure on reopening is not reproduced.

### UX-4-14: low: The Family section's pickers have no filter: "Born in" is 85 unfilterable options in Dracula

- **What I did:** opened *Add a child* in Dracula (`scratch/f13.mjs`).
- **What happened:** *Born in* / *From* has 85 options, *Ch. 1 — …* through *Ch. 27 — …*. There is no filter box, and
  typeahead cannot reach a title because every option starts "Ch.".
- **Context:** UX-3-12 gave Research's *Attach to…* a filter for this reason (it held: typing "Mina" narrowed 186 to
  12). The Family pickers were not included, and nor were *Attach research you have…* or *Add to the line…*.

### UX-4-15: low: Small touch targets

All measured on iPhone 13 emulation, coarse pointer (`scratch/r6.mjs`, `f11.mjs`):

- Research chip **×** (*Take … off the world*, *… off Mr Swales*): **12×12**, below WCAG 2.5.8's 24px. These are
  the class UX-3-26 fixed elsewhere.
- Research card title (*Open …*): 20px tall.
- Edit and Delete: 28×28.
- Family order arrows and **×**: 24×24, adjacent with no gap. "later" sits beside "take off". Take off does have an
  undo toast.
- The Add research dialog's File / Link / Clipping toggles: 24px tall.

### UX-4-16: low: The family tree reads an adopted child's line as "adoptive parent parent of"

- **Snapshot:** `img "Mr Earnshaw, adoptive parent parent of Heathcliff"` (`f6.mjs`, `f10.mjs`). A step-parent would
  read "step-parent parent of".
- **Mechanism:** `FamilyTreeView.tsx` builds `${PARENT_WORDS[e.parent].toLowerCase()} parent of`. `PARENT_WORDS` is
  already "Adoptive parent".

### UX-4-17: low: The not-yet-born fade puts its own words under 3:1

- **What happens:** "not born yet" (10px) measures:
  - **2.64:1** in the gothic and default themes;
  - **2.08:1** in Paper.
- The faded names measure 4.3:1 dark and **3.06:1** in Paper (`k1.mjs`).
- **Why it is only low:** the fade is the design the guide describes. But the state is carried by text, and that
  text is the faintest thing on screen.
- **Mechanism:** `PersonNode`, `opacity-50` on the whole card, applied on top of `--muted-foreground`.

### UX-4-18: low: Taking research off is silent, and its button does not say what it takes off

- In a record's panel, every card has a bare `button "Take off"`. There were three in Mina's panel, none naming its
  item.
- Pressing it gives no toast. The undo is only in the toolbar or Ctrl+Z (`r3.mjs`).
- Comparison: taking a child off in Family toasts *"Deleted relationship · Undo"*. That is also unnamed, and it says
  *relationship* where the writer did *take off*.

### UX-4-19: low: Smaller gaps, each confirmed once

- **A succession cannot be renamed, nor its founder changed.** The card has only Delete. `updateSuccession` supports
  both, but nothing calls it for them.
- **An item imported without its file has no way to be given it back.** *File not in this copy* is a dead end short of
  delete and re-add, which loses its attachments.
- **The Add research dialog remembers the last kind but focuses *File*.** After adding a clipping, the next opening
  shows Clipping pressed with focus on the File toggle (`r12.mjs`).
- **A leap entry's days snap from 0 to 1 silently** if typed before the entry is chosen as the leap entry. Chosen
  first, 0 is kept. That is the Overlithe case the guide describes (`c9.mjs`).
- **The *Earth* preset is *Enable calendar* again.** Both call `defaultCalendar`, so there are two buttons for one act.
- **A large family is a field of specks.** 139 people in *Whole family* fit at zoom **0.053**, and *Around them* at
  three generations is about 40 unreadable cards (`scratch/bigfam-*.png`). The Relationships graph solved the same
  problem for readers by opening at a readable zoom. The Family tree did not.
- **A search result repeats a clipping's title and snippet in its name:**
  `button "The harbour of Whitby … The harbour of Whitby …"`.

---

## The guide out of step

1. **The picture *Calendar editor* (`images/30-calendar.png`) is not the editor.** It is the Calendar *view* of
   *The Iliad*. **The guide is wrong.** The editor's picture would be the World settings section.
2. **"On the Page, Research beside Notes…"** is true only at 1024px and wider (UX-4-5). **The app is wrong.**
3. **"Research in the rail lists everything kept, in your own order"** has no way to set that order on the Research
   screen. Only images can be ordered, by dragging on a mood board. **Both:** either the screen gets ordering or the
   guide says where order comes from.
4. **"Give a character an optional birth date on the Overview tab"**: it is behind **Edit** on the Overview tab.
   **The guide is incomplete.** It would cost two words.
5. **Family tree: "Open goes to their page".** No control shows the word *Open*: the name is the button (its
   accessible name is *Open …*). **The guide is wrong** about what is on screen.
6. **"Chosen by hand is a list you order"** does not say the list starts empty (UX-4-10). **The app is the
   problem.**
7. **"the buttons beside it start you from … *Four seasons* … or *Twelve months of thirty*"**: the app also offers
   *Earth*, which is *Enable calendar* again. **The app is the problem** (a redundant button).
8. **"A .pwk copy carries research and its files. Include research files…"** is true of the Cloud Sync panel's copy
   only (UX-4-13). **The app is wrong**, or the guide should name the panel.
9. **"The line beside the heading tells you how long the year is"**: the year's length is at the top right of the
   editor. Beside **Months** it says only "12 entries". This is a quibble, but someone following the guide looks in
   the wrong place.

---

## What I only suspect

- **Desktop app: opening a research PDF probably does nothing.**
  - Mechanism: `useOpenResearch` calls `window.open(blobUrl)`.
  - `electron/main.cjs:47` routes every `window.open` to `shell.openExternal(url)` and denies it.
  - A `blob:` URL exists only inside the renderer, so the OS has nothing to open.
  - Opening a link should be fine.
  - *Settles it:* run `npm run electron:dev`, add a PDF, press its title.
- **iPhone Safari may block the PDF tab.** `open()` awaits IndexedDB (`getBlobUrl`) *before* `window.open`. Safari is
  strict about popups opened after an async gap. *Settles it:* a real iPhone.
- **The mood board cannot be reordered on a phone at all.** HTML5 drag-and-drop is not driven by touch in most mobile
  browsers, and Chromium's emulation would not drive it. *Settles it:* a real phone.
- **UX-4-7's per-keystroke year writes may also move scenes.** In a *Sets the clock* book, every scene after the pin
  probably jumps through the years 189, 18, 1 and 0 while the writer types, and each step probably lands in the undo
  history. I measured the field values, not the scenes after them.
- **A PDF's tab and download carry no file name.** The tab title read `about:blank`, and a save would name the file
  after the blob's UUID, though `fileName` is stored. I did not perform the download.
- **The 200 MB case (UX-4-13)** is not reproduced. Above 200 MB, an export from the world card would make a file
  that may not reopen.

---

## What worked

- **Research's core path holds:**
  - Refusals say exactly what and why: *"notes.txt" is not an image or a PDF…*, *"huge.png" is 21 MB…*.
  - Deleting confirms with focus on Cancel. Escape returns focus to the trash button.
  - The toast is named (*Deleted research item "carfax" · Undo*), and its Undo brings back the **bytes**: 3,987 of
    them, with the thumbnail and the lightbox drawing again (`r5.mjs`).
  - Deleting Mr Swales left his research *Attached to nothing*, and Ctrl+Z put the attachment back.
  - A copy made without files imports with *File not in this copy*, and the open explains itself.
  - Search finds a clipping by its source.
  - The UX-3-12 filter on *Attach to…* held: "Mina" narrows 186 options to 12.
  - Reading mode redirects the screen away.
- **Succession is right across the story.** At Ch. 5, 8, 17, 30 and 34 the holder and heirs were what *eldest first*
  should give: an adopted son in the line, the unborn passed over, a death moving everyone up. In reading mode only
  the people met appear.
- **The family section's partner-over-time model works:** *from Ch. 32*, then *Betrothed* at Ch. 33, then *Married* at
  Ch. 34. *Never on stage* lists the character apart on Characters.
- **UX-3-9 held:**
  - Tree edges are named by their people.
  - There are no dead Tab stops in the graph: 21 stops from the header to *Add a succession*.
  - Each node button has a visible ring.
- **The calendar editor at a desk:**
  - All 91 Tab stops have a visible focus indicator.
  - The contrast sweep found **no failures** in any of three themes.
  - Leap years and eras wrap cleanly down to 320.
  - The Overlithe case works.
  - Ages are right: Mina, born 14 June 1870, is 23 at Ch. 6.
- **Paper** reads well on all three screens. Its error red reaches 6.15:1, which the dark themes' does not
  (UX-4-3).
