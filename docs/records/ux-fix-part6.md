# UX fixes, Part 6: names, contrast and consistency

Part 6 of `ux-expert-fixes-plan.md`: controls a screen reader could not name, or named alike down a list; text under
AA on Paper and elsewhere; and the app saying one thing several ways. Each mechanism the review named was found in
the code before it was fixed.

## Names

| Finding | What it said | Now | Test |
|---|---|---|---|
| UX-1-12 | Nine chapter rows' *View from here* read alike; two world cards' *Delete* and *Export* too. | *View from here: chapter 3*; *Delete The Ferry*. | `sayWhich.spec.ts` |
| UX-1-13 | The binder said *1 scenes*. | *1 scene*, *2 scenes*, said to a screen reader after the number. | `sayWhich.spec.ts` |
| UX-3-8 | Map markers, the filter chevrons, ten faction swatches and the tag removers had no name. | Markers by their place (or the people there), the map picture by its layer, chevrons by what they open with `aria-expanded`, swatches by a colour word (`colorName`) with `aria-pressed`, in a named group. Lore's and map labels' swatches the same. | `colorName.test.ts`; `sayWhich.spec.ts`, `oneVoice.spec.ts` |
| UX-3-9 | Graph edges were *Edge from 3kq… to 9fz…*; 40 Tab stops that did nothing. | Edges named by their people; `nodesFocusable`/`edgesFocusable` off on both graphs. | `sayWhich.spec.ts`, `familyTree.spec.ts` |
| UX-3-20 | The Arc grid had no row headers and the page no heading. | `rowheader` for the first column, `columnheader` for the corner, an `h1`. | `sayWhich.spec.ts` |
| UX-3-10 | A trigger named by a plain `aria-label` said its field and never its answer. | `SelectTrigger` joins a static label to its value the way it joins a `Field`'s; a caller who writes `aria-labelledby` must end it with the trigger's own id. *+ learned it* says whose row; *1 linked* says *entities*. | `labelAssociation.test.ts`; `sayWhich.spec.ts` |
| UX-2-25 | The character's *Arc colour* label reached no control; goal boxes were named by their placeholder; the Arc filter said *characters* over threads. | *Colour*, naming the swatch; each goal box by its kind; *Filter threads…*. | `sayWhich.spec.ts` |
| UX-2-20 | A revision task was named by its whole paragraph, three times. | Its first words (`brief`), once each for group, tick and delete. | `brief.test.ts`; `revisionTasks.spec.ts` |
| UX-2-21 | A diff's changes were colour alone. | `ins` and `del`, with *added:* and *removed:* for a screen reader. | `bookDrafts.spec.ts` |
| UX-2-28 | *Send to the author* said nothing; empty cells read *dot*; *Stopped here* started off a phone's screen. | It says the file's name and what to do next; *none*; *Stopped here* second. | `betaReaders.spec.ts` |
| UX-1-17 (D-6) | *Turn off reading mode, toggle button, pressed*. | One name, pressed or not: *Use reading mode*. | `readingModeToggle.spec.ts` and 21 specs that turn it |

**D-6, one word different.** D-6 recommended the bare name *Reading mode*. That is already the name of the settings
section's own header button, which folds the section: the first run of the specs found two buttons answering to it.
CLAUDE.md is plain about giving a control a name another already has, so the toggle is *Use reading mode*: it keeps
one name both ways, and *pressed* reads as "on" with it.

**An sr-only suffix reads with a space before it.** The first cut named a chapter row's button with a visible
*View from here* and an sr-only *: chapter 1*. Chrome computed *View from here : chapter 1*: the span is drawn
apart, so the name gets a space. The row and *+ learned it* take an `aria-label` that starts with the visible words
instead, which keeps voice control able to say what is on screen.

## Contrast

| Finding | Before (from the review) | Now | Test |
|---|---|---|---|
| UX-2-10 | Dashboard warnings 2.10:1 on Paper (amber-500). | A `--warning` token, amber-700 on Paper; every amber-500 text in the app uses it. | `paperInk.spec.ts` |
| UX-1-18 | *Describe your world…* 2.69:1, 2.03:1 on Paper; the chapter bar's number 3.8:1 on Paper. | Muted ink, not half of it; the number in the label's ink. | `paperInk.spec.ts`, `chapterBarContrast.spec.ts` |
| UX-2-26 | Tab counts 3.70:1 at 10px (opacity 0.7). | The tab's own ink at 11px; a zero by weight, not fade. | `paperInk.spec.ts` |
| UX-3-6 | The relationship canvas navy under every theme; outline buttons 1.24:1 on it in Paper; white zoom buttons. | The theme's background, card and ink; sentiment colours darker on Paper; React Flow's controls and attribution themed. | `paperInk.spec.ts` |

Each is measured in the browser as a person sees it: the text's colour blended into the ground behind it by the
product of its own and its ancestors' opacity (`e2e/helpers/ink.ts`), and each check is paired with a count, so an
empty screen cannot pass. The specs assert AA; they do not record a ratio, and none is given here.

**`chapterBarContrast` could not see this.** It read `color`, which opacity leaves alone, so the number faded to 0.6
passed it. It now also measures with `inkUnder`, and the mutant that puts the fade back fails it.

**Two more found by measuring.** React Flow's attribution link was #999 on Paper's cream, 2.64:1 as the spec measured
it, and its controls kept their own white because React Flow's stylesheet loads after the app's. Both are themed;
the CSS is scoped under `.react-flow` to outrank it.

## Consistency

- **Dates (UX-2-27).** One form, `src/lib/when.ts`: the day first, the month named, the clock 24-hour, the form a
  sent draft's name already carries. Drafts, Beta readers, the world card, a backup's preview and folder sync use it.
- **Deleting (D-8, UX-3-22).** A confirm says *Undo brings it back* where it does — a character, an item, a place, a
  lore page, a faction, a fact. Each of those deletes is journalled with its cascade, and undo restores the cascade
  (`useOperations.ts`, `captureCascade`); `oneVoice.spec.ts` deletes an item and brings it back. A map still says
  *cannot be undone*. The relationship, faction and fact panels end in the map panels' quiet weight
  (`QUIET_DANGER`), in a `--danger-ink` token Paper darkens; *Delete permanently* is *Delete relationship*.
  Not changed: the chapter, bulk-scene and world deletes. Whether undoing a chapter's delete brings its scenes' prose
  back was not checked here, so their words were left as they were rather than promising it.
- **The empty Maps screen (UX-3-23).** The header is the screen header every roster has, with no actions. The body
  offers *Add a place*, *Upload Map*, *Start a blank map*, *Generate locations with AI* — each once. A place with no
  map starts as no type (*Custom*, unnamed) rather than *City*, and its button says *Add a place*, as its title does.
- **Audit with AI (UX-3-24).** `BlockingReason` beside each button: *Needs a key.*, *a model*, *Needs the reply pasted
  above.*
- **The setup guide (UX-1-19).** *Rename any of the three whenever you like, in the Manuscript.*
- **Cosmetics (UX-1-20, UX-3-27).** The step indicator is a four-column grid, one row at 1280 and 390, its connectors
  between the dots; the world list's lone rule is gone; a world card's actions float over its corner, so a long
  title wraps around the text only; the Import dialog's buttons have room above them; faction cards are columns from
  the top, so a row's titles share a line; a select's value truncates before its chevron; a page not reached yet is
  headed *Item*, not *item*. Each is measured in `oneVoice.spec.ts` or `onboardingSteps.spec.ts`.

**Not done: Story time's lane height.** A lane is as tall as the most scenes it has on one day: *Dracula*'s are
six scenes on one day in one lane, stacked at one x. Making a lane shorter means drawing a same-day cluster
differently — one block with a count, say — which is a design change to Story time, not a cosmetic one. It is left
for a decision.

## The guide

`docs/GUIDE.md` says each where it describes the screen: the empty Maps doors and a place's first type; *Generate
locations with AI*; *Use reading mode*; *Send to the author*; the reactions map's order and *none*; the panels'
quiet delete and *Undo brings it back*; Audit's reasons; the character's *Colour*; the Arc filter; drafts' dates
and the diff's marks; Paper's warnings, deletes and graph; and, under Keyboard, screen readers and touch, rows that
say which they are, named colours and pictures, the graphs out of the Tab order and the Arc grid's headers.

Four screenshots were taken again at `deviceScaleFactor: 2`: `13-factions` and `38-onboarding` by
`scripts/capture-guide-shots.mjs`; `81-places-without-a-map` and `124-reactions-map`, which that script has no recipe
for, from the same seeded worlds the old images show.

## A spec overwritten, and put back

`e2e/controlNames.spec.ts` already existed — the property check that every visible control has a name. Part 6's
name checks were first written to that path, which replaced it, and the first commit carried the replacement. The
next commit put it back from the commit before and moved Part 6's checks to `sayWhich.spec.ts`; both pass.

## Mutants

70 mutants in a worktree at `3192109`, one at a time, each gated by `tsc -b`, `eslint` on its file and a check that
the change landed, and each run against only its own tests. All 70 were killed. One more, at `b9647ab`, after the
trigger's name was rebuilt (below): the value left out of the composed name. Killed.

- **Unit (9).** `colorName`'s pink band and its grey threshold; `brief` cutting mid-word, and without its ellipsis;
  dates in the US form, and on a 12-hour clock; a caller's `aria-labelledby` without the trigger's own id (the source
  rule); the empty Maps header without its count, and with a door back in it.
- **Browser (61), on a production build with the Library staged.** Every row name above put back to the shared one
  (chapter rows, world cards, the binder's plural); a marker's or a group's title dropped; a chevron's `aria-expanded`;
  a graph edge named by React Flow again, and its nodes focusable, on both graphs; a swatch named by its hex, unpressed,
  or its row not a group, on factions, lore and map labels; the Arc's row headers, heading and filter; a trigger's
  value not joined; the lore title, its *entities*, the fact title and *+ learned it* unnamed; the character's colour
  label pointing nowhere, and the goal box unnamed; *Send to the author* silent, *dot* for none, *Stopped here* last,
  the US date in Beta readers and Drafts, the diff without `ins`/`del`, a task named by its whole text; the toggle's
  changing words; amber-500 on Paper, faded tab counts, the faded prompt and chapter number; the navy canvas, the
  controls and attribution unthemed; a filled delete, the danger ink too light on Paper, the fact panel's delete
  destructive again, *permanently* back in the item, faction and fact confirms, *Delete permanently*; *Add Map*,
  *City* for an unmapped place, *Add Location* under *Add a place*, the map picture unnamed; Audit's two reasons
  gone; *Timeline screen*; the wrapping step indicator, the lone rule, the card actions in the row, the Import gap,
  centred faction cards, an untruncated select value, a lower-case heading.
- **Four did not build at first.** Each left a binding unused (`nameOf`, `colorName` twice, `value`), which `tsc`
  refuses. They were rewritten to keep the binding and still break the behaviour, and were killed; none is counted
  twice.
- **Killed for the reason meant.** A killed mutant's output is not kept, so two were run again by hand and read: the
  faded chapter number fails `chapterBarContrast` with *"1" 8.96px/700 … = 3.80*, the review's own figure, and the
  card actions back in the row fail `oneVoice` with the title on 3 lines.
- **Not mutated.** The icon-only uses of the warning token (`RouteError`, `DbHealthPanel`, three item-page icons):
  the token's Paper value is held by the dashboard mutant. The audit's *a model* reason is neither mutated nor
  shown by a spec: no spec chooses an assistant that needs a model chosen. It is one more entry in the same
  `BlockingReason` list the key's mutant covers.

## Checks at the commit shipped

- **Unit:** 383 files, 4,247 passed, 1 skipped, at `b9647ab`. `tsc -b` and `npm run lint` clean.
- **Browser, full suite** on a production build with the Library staged.
  - **At `3f57764`: 1,177 passed, 9 failed.** Eight were specs looking a control up by the name this part replaced:
    *Read to here* without its chapter, a goal box by its placeholder (one of them a kind the app does not know, now
    named by its own word), the lore title by *Untitled*, the Arc's cells counted from a name cell that is now a
    row header, and an earlier draft's text without *removed:*. They read the new names.
  - **The ninth was this part's fault.** The first `SelectTrigger` named itself from a hidden span holding the
    label, so *Reader learns at* was in the page twice and `knowledge.spec` and `spoilerWords.spec` found two. The
    label and the value are now composed into the trigger's own `aria-label`, with no copy in the page.
  - **At `b9647ab`: 1,185 passed, 1 failed** in 22.2 minutes: `dashboardTiles.spec.ts`, *the Maps tile counts the
    maps a reader can open*. It read the tile's number and the map list's length each once, at once, and either can
    still be 0 then; run alone it failed 2 in 4. **It does the same on `development`**: the unchanged spec, on a
    build of `origin/development`, failed 2 in 4 with the list read as 0. It now polls both, taking the list's count
    from the poll itself, since a second read after it once found the list empty; 10 in 10 pass. That commit changes
    the spec and this record only.
