# Second UX fixes, Part 3: playback and the chapter bar

Part 3 of `ux-expert-fixes-plan-2.md`, under decision D-4.

**Findings:** UX-5-1, UX-5-2, UX-6-11 and UX-5-18.

## Re-measured first

All measured on *Dracula* at 1280×800 on a production build, then at phone widths, with a measuring script driving the app.

- **UX-5-1, writer.** I pressed Play on Maps and went to Characters. In 24 seconds the cursor walked on, from
  *Eastward by Rail* through *Warnings at Bistritz* and *The Carriage at Borgo Pass* to *Welcome to Castle
  Dracula*. Meanwhile the top bar's steppers were off.
- **UX-5-1, reader.** Playback started from the reader's place and carried on past it: *Warnings at Bistritz*,
  then *The Carriage at Borgo Pass*.
- **UX-6-11.** On Maps the scene steppers were covered at all three widths:
  - **390:** *Previous* and *Next scene* at x 347–391 were covered by *Later chapters* at x 353–397.
  - **360 and 320:** both steppers were at x 347–391, past the screen's edge, and still covered.
- **UX-5-2.** The mechanism was as reported: `scrollIntoView({ inline: 'nearest' })` on the active tick, under
  an `overflow: hidden` row wider than the phone.

## What changed

| Finding | Now | Test |
|---|---|---|
| UX-5-1 (D-4), writer | Leaving the map pauses playback where it reached (`leaveMapPlayback`, called as the map unmounts). The cursor stays, the top bar's steppers work, and **Play** on the map carries on from there. | `appStore.test.ts`; `playbackLeave.spec.ts` |
| UX-5-1 (D-4), reader | Playback holds the reader's place when it starts (`heldPlace`). It plays the map from the first scene up to that place and stops there. **Stop**, or leaving the map, puts the place back. A scene the reader chooses while paused becomes their place. | `playbackPlace.test.ts`; `appStore.test.ts`; `playbackLeave.spec.ts`; `readingPlayback.spec.ts` |
| UX-5-2 | The active tick is shown by scrolling its strip and nothing else (`revealInStrip`), so the bar's row is never scrolled and Pause stays where Play was. | `stripScroll.test.ts`; `playbackLeave.spec.ts`, at 390 and 320 |
| UX-6-11 | On a narrow screen on Maps, the player takes Compare's place; Compare is in the bar on every other screen. The scene panel gives up width down to its steppers before the row overflows. The strip's arrows show only where the strip is at least one arrow wide, so they never lie over the steppers. | `playbackLeave.spec.ts`, at 390 and 320 |
| UX-5-18 | The map has two polite live regions. One says the scene playback reaches (*Playing Ch. 3: …*) and where it stopped; the other says a measured distance. | `playbackLeave.spec.ts` |

### Where the row could still be scrolled

With the phone fix, the map's bar fits at 320 and up, so the row has nothing to scroll there. At 280, with Stop
showing, it is still wider than its box (the test asserts that it overflows), and that is where showing the tick
through its strip is what keeps Pause on screen. Whether the scene steppers are wholly on screen at 280 while
playing was not measured; the stepper tests run at 390 and 320.

### Measured after

On the same build:
- The writer's cursor stayed on its scene for the 24 seconds on Characters.
- The steppers sat at x 302–346 at 390 and 360, and at x 270–314 at 320, all uncovered.

### A test that asserted the old behaviour

`readingPlayback.spec.ts` was written for a fault in merged mode. Playback was fed the gated list, so it ended at
the cursor and never moved. Its first test asserted the fix by watching playback carry the reader *into* the chapter
the gate was holding back. That is now exactly what D-4 rules out, so the test asserts the opposite:

- the reader's playback starts at *Alpha one*, which needs the ungated merged sequence the original fix gave it;
- it walks up to *Beta one*, their place;
- it never reaches *Alpha two*.

Its control, with reading mode off, still carries a writer into chapter 3.

### The strip's arrows

First I hid the arrows below 120 pixels, then below 88. Both thresholds broke `manuscriptPhone.spec.ts`. That spec
asserts that the Cards screen's strip, at about 85 pixels, keeps its *Later chapters* arrow. Its claim is correct:

- each arrow is drawn inside the strip;
- so an arrow spills onto what is beside the strip only when the strip is narrower than the arrow.

The threshold is now one arrow, 44 pixels.

## Not in this part

- **The floor switch and the story-notes overlay** are not announced (UX-5-18 names them too). The scene is the
  moment the app is set to; the floor follows from it.
- **A reader closing the tab part-way through playback** keeps the earlier scene playback had reached. That moves
  their place back, not forward, so it reveals nothing.

## The guide

- *Press play*:
  - leaving the map pauses playback;
  - a reader's playback never moves their place;
  - what a screen reader hears.
- *Measure*: the distance is announced.
- *The chapter bar*:
  - on a phone, the map's bar gives Compare's place to the player;
  - a new screenshot, `157-map-bar-phone.png`.

## Mutants

16 mutants were run in a worktree, each gated and run against its own tests. All 16 were killed.

**Unit (7):**
- the reader's limit ignored;
- a reader's play started at their place;
- a pause not resumed;
- a step past the place;
- the strip scrolled the wrong way;
- leaving the map without putting the place back;
- leaving it without pausing.

**Browser (9):**
- the map not pausing as it closes;
- the hook's step, and its start, blind to reading mode;
- `scrollIntoView` back in place of `revealInStrip`;
- Compare kept on a phone's map;
- the scene panel fixed at its width;
- the strip's arrows always drawn;
- playback not announced;
- a measured distance not announced.

**One did not build at first.** The no-resume mutant left `limit` unread. It was rewritten so it compiles, then
killed.

**One survived, and it showed the layout fix had outgrown its test.** `scrollIntoView` restored survived the 320
and 390 tests. With the player taking Compare's place and the panel able to shrink, the map's bar now fits at 320
and up, so there is no overflowing row for `scrollIntoView` to scroll.

The row still overflows on a narrower screen. At 280 (a folded Galaxy Fold), once Stop shows beside Pause, the row
is wider than its box. A test there now checks two things:
- that the row really does overflow;
- that playing several scenes leaves its `scrollLeft` at 0, with Pause on screen.

Rerun against that test, the mutant was killed.

## Checks at the commit shipped

- **Unit:** 391 files, 4,312 passed, 1 skipped, at `383ed34`. `tsc -b` and `npm run lint` are clean. The only
  commit since then changes a spec.
- **Browser, full suite, first run at `383ed34`:** 1,199 passed and 3 failed.
  - **`blockedActions.spec.ts`** looked up `getByRole('status')` across the whole page on the map. The map's two
    new live regions made that three matches. The spec now names the route's own status line; this was the one
    failure this part caused.
  - **`oneVoice.spec.ts`** (a lore heading) and **`seriesScope.spec.ts`** (a checkbox) touch neither the map nor
    the bar. Both passed when rerun on their own.
- **Browser, full suite at `f15805a`**, on a production build with the Library staged: **1,202 passed, none
  failed**, in 24.2 minutes.
