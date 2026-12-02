# Fixing what the second UX expert run found: the plan

**Asked:** plan the fixes for the UX expert run of 29 November 2026. It reviewed the areas the first run never reached
(`ux-expert-fixes-plan.md`, *Not in this plan*), in three parts:
- `ux-expert-run-2026-11-29-part1.md`: the calendar and its editor, the family tree and succession, research;
- `ux-expert-run-2026-11-29-part2.md`: map playback, floors, routes, scale and Measure, and Read aloud;
- `ux-expert-run-2026-11-29-part3.md`: the Paper theme across the app, the phone and keyboard columns, and folder sync.

## What there is

- **57 findings:** UX-4-1 to 4-19, UX-5-1 to 5-19 and UX-6-1 to 6-19. Nine are high: UX-4-1 to 4-4, UX-5-1, 5-2 and
  UX-6-1 to 6-3. Each was reproduced by its reviewer and traced to code.
- **I confirmed five mechanisms myself** in the code at `12b48d1`:
  - UX-6-1: `CloudSyncPanel.tsx:75` binds a folder with `lastSyncedAt: 0` and no `lastSyncedSeq`, and
    `folderSyncState.ts:53` reads that as `'never-synced'`, which `canAutoPush` allows (line 75).
  - UX-6-6: `updateWorld` (`useWorlds.ts:75`) writes `db.worlds` directly, outside the journal.
  - UX-6-2: `LoadPreviewDialog.tsx:101` is a hand-made `fixed inset-0` overlay, not the shared `Dialog`.
  - UX-5-2: `ChapterTimelineBar.tsx:226` calls `scrollIntoView({ inline: 'nearest' })` on every cursor change.
  - UX-4-8: `ResearchView.tsx:60` and `FamilyTreeView.tsx:217,232` put the value into their `aria-label` by hand.
- **UX-4-8 is a regression from Part 6.** `SelectTrigger` now joins a static label to its value, and these callers
  had already done so, so a screen reader hears the value twice.
- **Two closed fixes held only narrowly:**
  - UX-2-10's `--warning` token passes, but the same fault is open in about 182 other palette colours on Paper
    (UX-6-3).
  - UX-3-10's join is UX-4-8.
- **22 places where the guide and the app disagree:** 9 in part 1, 10 in part 2 (one says the screenshot matches) and
  8 in part 3.
- **What the runs could not verify:**
  - Read aloud ran on stubbed speech.
  - Folder sync ran against an OPFS directory standing in for a real folder.
  - No Library book has floors.
  - *Middlemarch* is not in this Library.

  Each report's ledger marks what it did not reach.

**Shared causes.**
- **The world record is outside the journal.** That one fact is why a calendar cannot be undone (UX-4-2) and why a
  world setting never reaches the folder (UX-6-6).
- **Palette text colours are tuned for a dark ground**, and Paper overrides none of them (UX-6-3, UX-4-3, UX-5-9,
  UX-6-10).
- **One `scrollIntoView` and one timer that outlives its screen** are behind playback's two high findings.

So the parts are cut by cause where a cause is shared, and by screen otherwise.

## How each part is done

As for Parts 0 to 7 of the first plan:
1. **Re-measured first** at the commit the part starts from. A finding that no longer reproduces is closed as such.
2. **Tested** under `CLAUDE.md`'s rules: unit and `fake-indexeddb` integration tests where they reach, Playwright for
   layout, focus, touch and the folder (with the OPFS stand-in the run used, `scratchpad/ux4c/synclib.mjs`, moved
   into `e2e/helpers/`).
3. **Mutation-tested** in a worktree, each mutant gated on `tsc -b && eslint && echo MUTANT-OK && grep`.
4. **The guide**, and its screenshots, corrected in the same PR.
5. **A record** per part, `docs/records/ux-fix-2-<part>.md`.
6. **The full unit and e2e suites** on a production build, at the commit shipped.
7. **A PR into `development`,** merged when you say so.

Then `ux-review` runs again over the screens the part touched.

## Decisions

**Decided 30 November 2026: every recommendation below was taken.**

- **D-1: binding a folder that already holds this world (UX-6-1).**
  - **Recommended:** choosing a folder reads its file first.
    - If the file is this world, the binding starts in the state the comparison gives — usually *Newer copy in folder*
      or *Both changed* — and auto-save waits until that is settled by **Load**, **Save over** or a merge.
    - If the file is another world, the panel says so and offers to write beside it under another name.
    - Only an empty folder starts as *Not saved yet*.
  - **The alternative:** always ask on binding ("The folder already has a copy from 2 hours ago — load it, or replace
    it?"). It is simpler, but asks a question the comparison could answer.
- **D-2: put the world record on the journal (UX-6-6, UX-4-2).**
  - **Recommended:** `'world'` becomes an `OperationEntity`, and `updateWorld` and `updateWorldCalendar` go through
    `withJournal`. Then:
    - Undo covers renaming the world, its theme, its calendar and its targets.
    - Sync sees them, because it compares journal sequence numbers.
    - It needs a Dexie version only if `operations` needs an index it does not have. Records predating it read
      `version ?? 1`, as every journalled table does.
  - **The alternative:** give sync a separate *world changed at* stamp and leave undo out. It is smaller, but leaves
    UX-4-2 to a confirm alone.
- **D-3: what *Disable calendar* does (UX-4-2).**
  - **Recommended:** with D-2 it is undoable. It also asks first, naming what goes (*12 months, a week of 7 days, a
    leap rule and 2 eras*), because every date in the book changes at once.
  - *Remove month*, *Remove the week*, *Remove the leap rule* and *Remove the eras* stay one click, since Undo brings
    them back.
- **D-4: playback when you leave Maps (UX-5-1).**
  - **Recommended:** leaving Maps pauses playback where it reached. The cursor stays on that scene, the top bar's
    steppers work again, and **Play** on the map resumes.
  - In reading mode, playback never moves the reader's place: it plays the map up to where they have read and stops
    there, as the guide promises reading mode never reveals.
  - **The alternative:** keep playing, with a small player in the chapter bar on every screen. That is more capable,
    and more to build and explain.
- **D-5: how Paper gets its colours (UX-6-3, UX-4-3, UX-5-9).**
  - **Recommended:** one block in `index.css`, under `.theme-paper`, that remaps the palette's light text shades
    (`text-{hue}-200/300/400`) to the same hue's 700. This needs no change to 60 files, and catches the next use too.
  - Error text gets its own `--error-ink` token, as `--warning` and `--danger-ink` did, since the destructive
    button's colour is a fill, not an ink.
  - A contrast sweep of every screen on Paper joins the e2e suite, using `e2e/helpers/ink.ts`.
  - **The alternative:** replace each class with a token. That is more explicit and a 60-file diff, and the next new
    `text-red-400` is unguarded.
- **D-6: Tailwind's `dark:` variant (UX-6-9).**
  - **Recommended:** redefine it to mean *every theme but Paper* (`@custom-variant dark`), so the 17 uses follow the
    app's theme, as the guide says, and not the computer's setting.
- **D-7: *Chosen by hand* succession (UX-4-10).**
  - **Recommended:** switching to it starts the line as *Eldest first* had it, for the writer to reorder, rather than
    empty.
- **D-8: research order (part 1's guide item 3).**
  - **Recommended:** the guide says what the order is (the order things were kept, newest last). Ordering research by
    hand is a feature nobody has asked for.

## Parts

Each finding is in exactly one part.

### Part 0: the regression, and the suspicions that change a fix

- **UX-4-8.** The callers drop the value from their static labels, since `SelectTrigger` adds it now.
  `labelAssociation.test.ts` gains the rule that a trigger's `aria-label` does not contain its own value. The DOM half
  is a spec reading the seven triggers' names.
- **Settle before Parts 2 and 6:**
  - In a *Sets the clock* book, does each keystroke in the date picker's Year move the scenes after the pin (UX-4-7)?
  - Does the Page follow a chapter address reached by a hash change, or a binder click (part 3's suspicion)?
  - Does the desktop app open a research PDF? `shell.openExternal` is given a `blob:` URL.

### Part 1: the world on the journal (D-2, D-3)

**Findings:** UX-6-6, UX-4-2, UX-4-6, UX-4-7.
- `'world'` journalled; undo for its name, description, cover, theme, targets and calendar.
- *Disable calendar* confirms and undoes.
- The scene panel says what a pin does in a book that keeps its own dates (UX-4-6).
- The date picker's Day and Year can be emptied while typing, and write on blur or Enter, not on each keystroke
  (UX-4-7). Part 0 measured the cost: typing *1893* wrote the pin five times, through year 0, 1, 18 and 189, each an undo
  step, and in a *Sets the clock* book every scene after it moved with it.

### Part 2: folder sync (D-1)

**Findings:** UX-6-1, UX-6-2, UX-6-4, UX-6-5, UX-6-7, UX-6-8, UX-6-19, UX-4-13.
- **Binding** reads the folder first, per D-1.
- **The Load preview:**
  - it becomes the shared `Dialog`: it scrolls, takes focus, keeps Tab inside, closes on Escape, and **Cancel** is
    always on screen;
  - it compares values deeply;
  - it calls a change one-sided where it is;
  - it leaves `version` out, and shows objects as words, not `[object Object]`.
- **Replace all** asks, saying what it replaces, and writes this device's copy to a conflict file first, so it can be
  undone by loading that file.
- **Disconnect's** button says *Disconnect*.
- **The panel and the chip** read one state:
  - the panel updates while open;
  - it gains the *lost access* state, with a re-grant control;
  - a refused permission does not lock Save and Load until a reload;
  - Save, Load and Disconnect tell the chip at once rather than at its next 20-second poll.
- **The panel's own text** stops saying Kathala only writes when told to (UX-6-19, part 3's G-8).
- ***Include research files*** is offered wherever a `.pwk` is made, or the guide names the one place (UX-4-13).
- **The guide's Cloud Sync section** uses the app's state names, lists *Not saved yet*, and drops *Reconnect folder*
  (G-1 to G-5).

### Part 3: playback and the chapter bar (D-4)

**Findings:** UX-5-1, UX-5-2, UX-6-11, UX-5-18.
- **Playback** pauses on leaving Maps, and never moves a reader's place.
- **The chapter bar** keeps its own controls on screen:
  - the active tick is scrolled into view within the track only, not by `scrollIntoView` on the row;
  - on Maps on a phone, the scene steppers are not covered.
- **Playback and measurements** are announced through a polite live region (UX-5-18).

### Part 4: the phone

**Findings:** UX-4-1, UX-4-4, UX-4-5, UX-4-15, UX-5-4, UX-5-14, UX-5-15, UX-5-19, UX-6-16, UX-6-18.
- **The family tree's panel** becomes a sheet below the tree under `md`, as the chapter panel did.
- **The calendar's month rows** stack on a phone, so the name field and its buttons each get a row.
- **Research beside the Page** is under *Book tools* on a phone, as Notes is.
- **Hover-revealed controls** under `group-hover/<name>:` are matched by the touch rule (the floor switcher;
  `SeriesCard.tsx:166` is the same mechanism and is checked here).
- **Touch targets:** the research chip ×, the Read aloud bar, the floor switcher, the route HUD, and the rest the
  reports list.
- **Drawing a route on a phone** closes the drawer and keeps the HUD compact.
- **Read aloud from a writer's *Book tools*** folds the tools away.
- **The narrow-phone clipping:** Arc's PNG button, and Relationships' *Generate with AI*.

### Part 5: Paper and contrast (D-5, D-6)

**Findings:** UX-6-3, UX-4-3, UX-4-17, UX-5-9, UX-5-10, UX-6-9, UX-6-10, UX-6-13, UX-6-14, UX-6-15, UX-6-17.
- **The palette remap on Paper,** and `--error-ink`.
- **`dark:`** follows the theme.
- **The Read aloud highlight** reaches 4.5:1 on the dark themes.
- **The chapter bar's later chapters** reach AA in every theme.
- **Text-field borders** reach 3:1.
- **The tension pill** gets dark ink on yellow.
- **The map's Show chips** say whether they are on (`aria-pressed`), and *off* is drawn as off, not as disabled
  (UX-5-10 and UX-6-15 are one fault).
- **The not-yet-born fade, and the Arc's and roster's de-emphasis,** reach AA.
- **A Paper sweep** joins the suite.

### Part 6: keyboard, focus and screen readers

**Findings:** UX-4-9, UX-4-11, UX-4-12, UX-4-16, UX-4-18, UX-5-3, UX-5-7, UX-5-8, UX-5-11, UX-5-13, UX-6-12.
- **Overlays that take focus:**
  - the image lightbox (UX-4-9);
  - the Writer's Brief and Recent changes, which call themselves modal (UX-6-12): either they take focus and hold
    it, or they stop claiming to be modal.
- **Focus kept, not dropped to `<body>`,** after:
  - opening and closing add forms;
  - *Enable calendar*;
  - *Take off*;
  - deleting research;
  - Stop;
  - a floor rename (UX-4-11, UX-5-11).
- **Read aloud:** Space pauses (UX-5-3).
- **The map's own controls** within reach: a skip link or landmark to Map Layers and the Show chips (UX-5-7).
- **Upload areas** that a keyboard can reach (UX-5-8).
- **Choices announced:**
  - the route type says which is chosen, and the route HUD's ✕ has a name (UX-5-13);
  - *adoptive parent of* said once (UX-4-16);
  - *Take off* names what it takes off, and says it did (UX-4-18).
- **The mood board** can be reordered by keyboard, with its focus visible (UX-4-12).

### Part 7: maps, family and research behaviours

**Findings:** UX-5-5, UX-5-6, UX-5-12, UX-5-16, UX-5-17, UX-4-10, UX-4-14, UX-4-19. And two found by Part 0 (`ux-fix-2-part0.md`):
UX-P0-1, the desktop app cannot open a research PDF; UX-P0-2, the Page ignores a chapter address it did not make
(Back, Forward, a link).
- **The route panel** keeps what was typed when it closes (UX-5-5).
- **A place can be put on another floor** from **On the map** (UX-5-6).
- **Measure's result** goes with Escape and does not cover the route HUD (UX-5-12).
- **An upper floor** says which floor you are on, in Map Layers and the breadcrumb (UX-5-16).
- **Route and region deletes** say *Undo brings it back* (UX-5-17, D-8 of the first plan).
- **Chosen by hand** starts from the eldest-first line (D-7).
- **Family's long pickers** get the filter every scene picker has (UX-4-14).
- **UX-4-19's smaller gaps,** each placed when re-measured.

### Part 8: the guide

- **Screenshots that show the wrong thing:**
  - `30-calendar.png` shows the Calendar view, not the editor;
  - `29-map-levels.png` shows no levels: it needs a recipe that builds a level group;
  - `40-map-tools.png` shows playback.
- **The rest of part 1's and part 2's lists not closed by a part above:**
  - the birth date behind **Edit**;
  - *Open* on a tree card being its name;
  - *Earth* among the calendar presets, or the preset removed as redundant;
  - where the year's length is shown;
  - **New route**;
  - the breadcrumb on a floor;
  - the phone's Read aloud reason;
  - research order (D-8).
- **Also from the first plan's leftovers:** the Library's *Wuthering Heights* family, if the Library takes the change.

## Order

- **Part 0 first:** UX-4-8 is a regression, and is small.
- **Then Part 1, then Part 2.** Sync depends on the world being journalled, and the two data-loss findings are there.
- **Part 3 next,** for the two high playback findings.
- **Parts 4 to 7 in any order.** Part 5 touches shared CSS, so it goes before Part 8 refreshes screenshots.
- **Part 8 last.**

## Not in this plan

What the run could not verify, and would need a real device or a real voice:
- real speech engines, including Safari's `cancel()` then `speak()`;
- the File System Access picker and permission across a browser restart, and Dropbox or OneDrive's own conflict
  files;
- a real long-press on Leaflet;
- iOS Safari's popup rule for a research PDF;
- touch drag on the mood board.

These want a person with the devices, not another headless run.
