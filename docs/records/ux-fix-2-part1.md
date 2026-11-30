# Second UX fixes, Part 1: the world on the journal

Part 1 of `ux-expert-fixes-plan-2.md`. **Findings:** UX-6-6, UX-4-2, UX-4-6 and UX-4-7, under decisions D-2 and D-3.

## Re-measured first

- **UX-6-6 and UX-4-2.** `updateWorld` and `updateWorldCalendar` wrote `db.worlds` directly (`useWorlds.ts:75,100`),
  and `'world'` was not an `OperationEntity`. Folder sync compares journal sequence numbers (`syncVersion`, from
  `latestSeq`), so a world setting never moved it. Undo had nothing to take back.
- **UX-4-6.** `TimeField` printed *"Sets this scene's day, and the scenes after it count on from it"* to every book;
  it was never given `World.pinsSetClock`.
- **UX-4-7.** Part 0 measured it. Typing *1893* wrote the pin five times, through year 0, 1, 18 and 189, each an
  operation. The field could not be emptied: it read *01893*.

## What changed

| Finding | Now | Test |
|---|---|---|
| UX-6-6, UX-4-2 (D-2) | `'world'` is on the journal. `changeWorld` reads the world and writes it, with its operation, in one transaction. Undo covers the name, description, cover, theme, calendar, targets, chapter headings, prose checks and accepted spellings, and each moves the version sync compares. Reading mode and *earlier books read* stay off it: they are a reader's choices. | `worldJournal.test.ts`; `worldJournal.spec.ts` |
| UX-4-2 (D-3) | **Disable calendar** asks, naming what goes (`calendarSummary`: *12 months, a week of 7 days, a leap rule and 2 eras*), and Undo brings it back whole. | `calendar.test.ts`; `worldJournal.spec.ts` |
| UX-4-6 | The line under a pin says the book's rule, on a scene card and on the Page's scene panel. | `worldJournal.spec.ts` |
| UX-4-7 | Day and Year (`CommitNumberInput`, `typedNumber`) hold what is typed, empty included, and write once on blur or Enter. Escape puts back what was there, and a field left empty writes nothing. | `typedNumber.test.ts`; `worldJournal.spec.ts` |

### The calendar is one field, so a burst has to be named

The first cut coalesced every world write, as typing in chapter notes does. The integration test caught what that
does to a calendar:
- Enabling it, renaming a month and disabling it all change the one `calendar` field, inside the five-second window.
- So they became one operation, whose before-image was *no calendar*.
- Undo after *Disable calendar* restored nothing.

The other coalescing writers coalesce a text field that no act also writes, so they never met this.

An operation can now carry a `coalesceKey`, and a coalescing write extends only an operation with the same key:
- A field being typed names its burst: a month's name, a weekday's name, the suffix, the start year, the word target.
- An act names none, so typing never folds into an act, and an act never folds into typing.

Every writer that names no key coalesces exactly as before.

### Specs that typed a date

Nine places in six specs `fill`ed a Day, Year or Start year and expected the write at once. Each now presses
**Enter**, as a person leaving the field does. `leapYears.spec.ts` disabled the calendar in one click, and now
confirms.

## Not in this part

- **Leap and era numbers.** `CalendarLeapYears` and `CalendarEras` edit through the same journalled write. Their
  number fields do not name a burst, so each keystroke there is its own undo step. They are short numbers, and
  folding them in is left for Part 6's look at typing and focus.
- **Direct world writes outside these hooks:**
  - a series' structure (`useSeries.ts`);
  - a sequel (`useSequel.ts`);
  - an import (`exportImport.ts`);
  - a reader's notes record (`useReaderNotes.ts`).

  Each is a bulk or structural act, not a setting edited, and was left as it was. Whether each reaches a synced
  folder is Part 2's to check, with the rest of sync.

## The guide

*Undo, redo & recent changes* lists the world's own settings among what Undo covers, and says which are a reader's
and are not. *Calendar & character ages* says every calendar change can be undone, and what **Disable calendar**
asks, with a new screenshot, `153-calendar-disable.png`. The pinned date says when its fields are written and what
the line under it means.

## Mutants

17, in a worktree, each gated and run against its own tests. All 17 were killed.

- **Unit (10):**
  - `calendar` or `theme` made quiet, and the quiet set emptied of *earlier books*;
  - every world write coalesced;
  - the coalesce key not stored, and ignored;
  - the version not bumped;
  - the prose checks written around the journal;
  - `calendarSummary` without the week;
  - `typedNumber` reading an empty field.
- **Browser (7):**
  - **Disable calendar** without its confirm;
  - the pin's line unconditional, and the rule not passed from the card or from the Page;
  - the date written on every keystroke;
  - Escape not putting it back;
  - the theme kept off the journal.
- **Two did not build at first:**
  - `db` used without its import;
  - `pinsSetClock || true`, which lint refuses as a constant condition.

  Both were rewritten to compile and were killed.

## Checks at the commit shipped

- **Unit:** 386 files, 4,263 passed, 1 skipped, at `2186022`. `tsc -b` and `npm run lint` clean.
- **Browser, full suite** on a production build with the Library staged, at `2186022`: **1,190 passed, none failed**,
  in 22.6 minutes.
