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

To be filled in from the run.

## Checks at the commit shipped

To be filled in.
