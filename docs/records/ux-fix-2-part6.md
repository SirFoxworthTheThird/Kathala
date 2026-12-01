# Second UX fixes, Part 6: keyboard, focus and screen readers

Part 6 of `ux-expert-fixes-plan-2.md`.

**Findings:** UX-4-9, UX-4-11, UX-4-12, UX-4-16, UX-4-18, UX-5-3, UX-5-7, UX-5-8, UX-5-11, UX-5-13 and UX-6-12.

## Re-measured first

Measured on a production build of `f588d1f` by a script driving the app at 1280×800, keyboard only:

| What | Then |
|---|---|
| Writer's Brief, opened by Enter | focus stayed on its button. Tab went *Continuity Checker → Help → Dashboard*, the page behind. Escape left focus on *Dashboard* |
| Recent changes | the same: focus on its button, Tab on the top bar, Escape on *Continuity Checker* |
| Compare chapters | the same, and not in the report: it also says `aria-modal` and never took focus |
| Search, Continuity Checker | took focus and held it; Escape left it on `<body>` |
| Read aloud, then Space | the reading stopped, the bar went, *Read aloud* `aria-pressed=false`: started by click and by Enter alike |
| Dracula's Map, from the top | the Show chips at Tab 218 and **Map tools** at 223. The only landmarks were the rail's `nav` and `main` |
| **⋯ → Add level**, Tab ×8 | URL field → *Level name* → Cancel → Close → round again. The picture area was never reached |

Confirmed in the code, and held by the tests below, which fail without each fix (*Mutants*):
- the family tree's `${PARENT_WORDS[…].toLowerCase()} parent of`, *adoptive parent parent of*;
- research's bare **Take off**, with no toast;
- the lightbox's keydown listener with no focus handling;
- the mood board's `overflow-hidden` tile;
- the drop zone's `div onClick`;
- the route kinds without `aria-pressed`;
- the region swatches without names;
- the focus drops: each a control that unmounts or is disabled with focus on it, and nothing moving focus.

The route HUD's **✕** already had a name, *Stop drawing the route*, from Part 4.

## What changed

| Finding | Now | Test |
|---|---|---|
| UX-4-9, UX-6-12 | The lightbox, the Brief, Recent changes and Compare chapters use `useOverlayFocus`, as Help and the Library do: focus moves in, Tab stays in, and focus goes back to the opener on close. Search and the Checker had a trap only; they now give focus back too. The lightbox's **✕** shows a ring. | `keyboardFocus.spec.ts`: five overlays and the picture, each opened by Enter, four Tabs inside, Escape back to the opener |
| UX-4-11, UX-5-11 | `keepFocus` (`src/lib/keepFocus.ts`) waits for the pressed control to go, then moves focus on, unless something else has taken it. Where each act sends it is under *Where focus goes* below. | `keyboardFocus.spec.ts`, `floorRename.spec.ts`, `readAloud.spec.ts`; `keepFocus.test.ts` |
| UX-5-3 | Starting Read aloud puts focus on **Pause**. Space on the **Read aloud** toggle pauses rather than pressing it. | `readAloud.spec.ts`: by click and by Enter, Space pauses and resumes, and Space on the toggle pauses |
| UX-5-7 | **Skip to main content** is the first stop on every screen. On the Map, **Skip to the map's controls** is the first stop in `main`. The sidebar is `complementary` *Map panels*, and the controls band is a `region` *Map controls*. | `keyboardFocus.spec.ts`: Tab, Enter, Tab, Enter, then **Map tools** in under 20 |
| UX-5-8 | The picture area in Upload Map, Add Level and Replace image is a `button`, with the file input beside it. | `keyboardFocus.spec.ts`: reached by Tab; Enter clicks the input; a file set there is taken |
| UX-5-13 | The route kinds, in the HUD and the panel, carry `aria-pressed`, and the HUD's row is a group, *Kind of route*. Region swatches, in the HUD and the panel, are *Colour: green*, pressed or not. The HUD's undo is *Undo the last point*. The levels are a group, *Levels*, with *Rename Ground floor* and *Delete Ground floor*. | `keyboardFocus.spec.ts`, `floorRename.spec.ts` |
| UX-4-16 | *adoptive parent of*, *step-parent of*, *parent of*: said once. | `keyboardFocus.spec.ts`, with no *parent parent* on the tree |
| UX-4-18 | Research's **Take off** is named *Take off “Tide tables” from Mira*, keeping its visible words first. It says *Took “Tide tables” off Mira*, with an Undo through the book open. | `keyboardFocus.spec.ts` |
| UX-4-12 | Each mood board tile has **←** and **→**, shown on hover, on focus and always on touch. A tile's Open, and the Add dialog's kinds, draw their ring inside themselves, where the clip cannot hide it. | `keyboardFocus.spec.ts`: moved both ways by Enter; the ring is `inset` |

### Where focus goes

| After | Focus goes to |
|---|---|
| **Take off** in Family | the next ✕ along, else the previous, else **Add a parent** |
| **Take … out of** a hand-ordered line | the next ✕ along, else the previous, else **Add to the line…** |
| Research's **Take off** | the next card's **Take off**, else the previous card's, else **Add research** |
| A research delete, once confirmed | the next card's delete, else the previous card's, else **Add research** |
| An order arrow that reaches the end of its list (children, a hand-ordered line, the mood board) | the other arrow on the same row |
| Opening **Add a child**, **Add a parent**, **Add a partner** or **Add a succession** | the form |
| **Cancel** or **Add** in one of those forms | the button that opened it |
| **Enable calendar** | the calendar's first field |
| **Stop**, in the chapter bar | **Play** |
| **Stop**, in the Read aloud bar | **Read aloud** |
| Enter or Escape in a level's rename | the level. A click elsewhere keeps its own target |

### Things found on the way

- **The chapter bar is ahead of `main` in the page.** Its scene buttons are Tab stops before any screen's content.
  That is why the skip is app-wide: one inside the Map's screen came after the chapter bar on Dracula, and was not
  reached within 40 presses. Moving the bar after `main` in the page order would suit every screen. It was left
  alone, as a wider change than this part.
- **Naming each level's buttons after the level made the level's name ambiguous.** `getByRole('button', { name: 'First
  floor' })` then also matched *Rename First floor* and *Delete First floor*. This is the trap `CLAUDE.md` describes.
  The specs that look a level up by name now pass `exact: true`, in `floorRename`, `generateLevels` and `phoneFit`.
- **A research item's world is not always the book's.** In a series it is the series'. The first Undo for
  **Take off** used it, and `bibleReads.test.ts`'s rule caught it. The Undo goes through the book open, as the top
  bar's does.
- **Playwright's `filechooser` event** missed the picker in two runs of four under load, while the input had been
  clicked. The test reads the input's click instead.

## The guide

- **Read aloud:** starting on **Pause**; Space on the toggle; **Stop** giving focus back.
- **Research:** the mood board's arrows, with `161-mood-board-keyboard.png`, and **Take off** saying it did.
- **Keyboard, screen readers and touch:**
  - the overlays that hold the keyboard;
  - *What you act on keeps your place*;
  - *Skip ahead*;
  - route kinds, region colours and the levels' buttons named.

## Mutants

42 mutants were run in a worktree, each gated on `tsc -b`, eslint and a grep for the mutation. **All 42 were
killed**, the last six on a second run.

**The second run.**
- **One survived the first run:** the upload area taken out of the Tab order (`tabIndex={-1}`). The test had reached
  it by pressing Tab from wherever the dialog put focus, and a dialog puts focus on its first button as it opens,
  which a button out of the Tab order still gets. The test was vacuous on the one thing it was for. It now focuses
  the URL field and presses Shift+Tab, which lands on the upload area only if Tab can reach it. It passed on the
  fixed code, then killed the mutant.
- **Five failed to build:** four left `keepFocus` imported and unused, and one left an empty block. Each was
  rewritten to keep the call and send focus nowhere, and each was then killed.

**Unit (3), against `keepFocus.test.ts`**
- focus never moved;
- moved even when something else had taken it;
- the next row only, never the previous.

**Overlays (7)**
- each of the Brief, Recent changes, Compare chapters and the lightbox without its focus;
- Search and the Checker back to a trap only;
- the lightbox's ✕ without its ring.

**Research (7)**
- the mood board's move doing nothing;
- the move losing focus;
- the tile's ring drawn outside the clip;
- **Take off** unnamed;
- **Take off** silent;
- **Take off** losing focus;
- a delete losing focus.

**Family, succession, calendar (9)**
- *adoptive parent parent of*;
- an Add form not taking focus;
- an Add form not giving it back;
- a child's arrow losing focus;
- a child's ✕ losing focus;
- a line's arrow losing focus;
- a line's take-out losing focus;
- the succession form not taking focus;
- **Enable calendar** losing focus.

**The map (11)**
- no skip to main content;
- no skip to the map's controls;
- the skip never shown;
- the sidebar no landmark;
- the upload area out of the Tab order;
- the HUD's kinds without their state;
- the panel's kinds without their state;
- the HUD's undo unnamed;
- the HUD's swatches unnamed;
- the panel's swatches named by hex;
- Stop losing focus.

**Read aloud (3)**
- not starting on Pause;
- Space on the toggle pressing it;
- Stop losing focus.

**Levels (2)**
- the rename not giving focus back;
- the buttons back to *Rename this level*.

## Checks at the commit shipped

- **Unit:** 393 files, 4,329 passed, 1 skipped, at `c5dbaf8`. `tsc -b` and `npm run lint` are clean.
- **Browser, full suite,** on a production build with the Library staged, at `c5dbaf8`: **1,239 passed and 1 failed**,
  in 23.3 minutes.
  - The failure was `readingFollows.spec.ts`'s first test, waiting 15 seconds for a scroll to move the reader's place.
  - Nothing in this part touches scrolling or the reading cursor.
  - It passed in every earlier full run, and 28 of 28 run alone under load (`--repeat-each=4 --workers=4`).
  - It is left as found.
