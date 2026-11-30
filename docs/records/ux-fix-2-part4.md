# Second UX fixes, Part 4: the phone

Part 4 of `ux-expert-fixes-plan-2.md`.

**Findings:** UX-4-1, UX-4-4, UX-4-5, UX-4-15, UX-5-4, UX-5-14, UX-5-15, UX-5-19, UX-6-16 and UX-6-18.

## Re-measured first

On a production build with touch emulation, at 390, 360 and 320 (a measuring script driving the app):

| What | 390 | 360 | 320 |
|---|---|---|---|
| Arc's **PNG** (x, width) | 316, 58 | 306, 58: past the screen | 306, 58: past the screen |
| Relationships: **Generate with AI** / **Factions** (x) | 155–286 / 292 | 155–286 / 262: overlapping | 155–286 / 222: overlapping |
| **Research** buttons on the Page | 0 | 0 | 0 |
| **Month 1 name** (width × height) | 26×28 | 26×28 | 26×28 |

Not re-measured: the family tree. This copy of *Wuthering Heights* has no family recorded, so the tree shows its empty
state. The mechanism is in the code as reported: a fixed `w-80 shrink-0` aside beside a `flex-1` tree, with no
breakpoint. The test seeds a family and measures the tree after the fix.

The rest were taken from the reports. Their files had not changed since: the floor switcher's named group, and the
touch-target sizes.

## What changed

| Finding | Now | Test |
|---|---|---|
| UX-4-1 | Under `md` the family tree takes most of the screen (`60vh`) and its panel goes below it. The pencil scrolls the family editor into view. | `phoneFit.spec.ts`: on a phone, tree ≥ 360 wide and the panel below; on a laptop, the panel beside it |
| UX-4-4 | A month's row wraps by its own width: the name grows from 12rem, and the length, checkbox and buttons go below it where they do not fit. Its two buttons are 44 on touch. | `phoneFit.spec.ts`: name ≥ 200 wide on a phone; one line on a laptop |
| UX-4-5 | Research is under *Book tools* on the Page, beside Notes. The panel already opened over the page at that width; only the button had been dropped. | `phoneFit.spec.ts`: absent until Book tools opens, then opens the panel; on a laptop, there without Book tools |
| UX-5-4 | The touch rule now matches a named group's `group-hover/<name>:opacity-*`, and its `pointer-events` half. The floor switcher's rename and delete show on `focus-within`, are 32 on touch, and its rows and **+** are 44. `SeriesCard`'s *Take out of the series*, the same mechanism, is matched by the same rule and is 44 on touch; no test opens a series on a touch screen, so that one rests on the rule the floor test holds. | `phoneFit.spec.ts`: drawn and 32 on touch, and a tap on the name switches floor; on a laptop, hidden until Tab reaches them |
| UX-5-15 | **New route** and **New region** put the map's drawer away. On a phone the route HUD puts the name and kind on one row (the kind as a select), leaves out the list of points, and says *tap*. The empty Routes and Regions panels say *Tap ‘New route’* on touch. | `phoneFit.spec.ts`: drawer away, HUD ≤ 190 tall, *tap*; on a laptop, *right-click* |
| UX-5-19 | Starting Read aloud from *Book tools* folds them away. | `phoneFit.spec.ts` |
| UX-6-16 | Arc's right-hand buttons wrap. Relationships' toolbar keeps clear of the Factions toggle (`maxWidth: calc(100% - 9rem)`) and wraps. | `phoneFit.spec.ts`, at 360 and 320 |
| UX-4-15, UX-5-14, UX-6-18 | A finger's size on touch: research card buttons, the Add research kinds, the family editor's buttons, the Read aloud bar, the route and region HUDs, the dashboard's suggestion and thread and motif buttons, calendar chips, prose-check fields, and the Help and Checker ✕. | `phoneFit.spec.ts` |

### Sizes that had to be pixels

The route HUD's ✕ measured 41.25 against a 44 asked for. The cause was not the size: the header's long text squeezed
the button in its flex row, and `shrink-0` fixed it.

On the way there I also switched the HUD's sizes to `[44px]`, since the chapter bar's comment warns that the reading
type moves the root font size. They are left in pixels.

The probe that found it measured the root at 16px, so rem was not what had shrunk the button.

### Where 44 would not fit

- **A research chip's ✕ is 32.** Chips wrap 6px apart, and a 44 overlay (`.pw-tap`) would reach the next chip.
- **A floor's rename and delete are 32.** At 44 each they would leave a floor's name no room in a 176px row. The row is
  44 tall.
- **A calendar chip is 32 tall.** It is a chip in a day cell, among others.

## Not in this part

- **The family editor beside the tree on a tablet.** At 768 it is still 320 wide beside the tree, as before.
- **Read aloud's** reason line on a phone is unchanged. It was a deliberate choice in `ux-fix-part3.md` (D-5).

## The guide

- **Map canvas:** **New route** and **New region**, the phone's drawing, with `159-route-phone.png`.
- **Floors:** where the pencil and trash show.
- **Family tree:** the panel below on a phone, with `158-family-phone.png`.
- **Research on the Page:** under Book tools.
- **On a phone:** the buttons that are a finger wide, and the chips that are 32.
- **Read aloud:** folding Book tools.
- **Months:** on a phone.

## Mutants

29 mutants were run in a worktree, each gated and run against `phoneFit.spec.ts`. All 29 were killed. All are
browser mutants, since every change here is a layout or a size.

**Family tree**
- always laid out as on a laptop;
- the editor not scrolled into view;
- *later* back to 24.

**Calendar**
- the month row not wrapping;
- its insert button back to 28.

**Page Research**
- not in Book tools;
- its close button back to 24.

**Read aloud**
- Book tools left open;
- *Previous sentence* back to 28.

**Research**
- the chip ✕ back to 12;
- Edit back to 28;
- the dialog's kinds back to 24.

**Routes**
- the drawer left open;
- the HUD never compact;
- the HUD saying *click*;
- its ✕ allowed to shrink;
- the sidebar saying *right-click* on touch.

**Help and the Checker:** each ✕ without its overlay.

**Narrow phones:** Arc's buttons not wrapping; Relationships' toolbar not kept clear.

**Floors**
- the named-group touch rule removed;
- no focus reveal;
- the rename button back to 16;
- the row back to 25.

**Dashboard, calendar and settings**
- the thread attach button;
- the suggestion's dismiss;
- the calendar chip;
- the prose-check field.

None failed to build, and none survived.

## Checks at the commit shipped

- **Unit:** 391 files, 4,312 passed, 1 skipped, at `d0a6d8b`. `tsc -b` and `npm run lint` are clean.
- **Browser, full suite,** on a production build with the Library staged, at `d0a6d8b`: **1,215 passed, none failed**,
  in 22.5 minutes.
