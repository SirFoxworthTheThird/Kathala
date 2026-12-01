# Second UX fixes, Part 8: the guide

Part 8 of `ux-expert-fixes-plan-2.md`.

**What it covers:**
- the three screenshots that showed the wrong thing;
- what remained of the two runs' *guide out of step* lists (`ux-expert-run-2026-11-29-part1.md` and `-part2.md`) after
  Parts 0 to 7;
- the first plan's leftover of the Library's *Wuthering Heights* family.

## Re-measured first

Each item was checked against the guide and the app at `8604916`, the merge of Part 7.

| Item | Then | Closed by |
|---|---|---|
| `30-calendar.png`, under the calendar editor | The Calendar *view* of *The Iliad*. The recipe went to `/calendar`. | this part |
| `29-map-levels.png`, under Levels | Alice's Queen of Hearts' Grounds, with no floors. No Library book has a level group, and the recipe never built one. | this part |
| `40-map-tools.png`, *Map editing tools* | Playback. The recipe pressed *Play story on the map*. | this part |
| A birth date "on the Overview tab" | It is behind **Edit** on that tab. | this part |
| The family tree's **Open** | No control shows the word. The person's name is the button. | this part |
| The *Earth* calendar preset | Gone from the app. | Part 7 |
| "The line beside the heading tells you how long the year is" | The length is at the top right of the editor. Beside **Months** it counts entries. | this part |
| **New route** not in the guide | The guide names **New route** and **New region**. | Part 4 |
| The breadcrumb on a floor | The app now says the floor. The Levels section says so, and the breadcrumb paragraph did not. | Part 7, and this part |
| The phone's Read aloud reason | "The button is greyed out and says why" holds on a laptop. On a phone's reader row the reason is a screen reader's only. That was deliberate in `ux-fix-part3.md` (D-5), and the guide now says so. | this part |
| Research order (D-8) | The guide said "in your own order", and nothing but a mood board orders research. | this part |
| *Space pauses and resumes*, renaming a floor on touch, playback when leaving Maps, *the only way to move a place* on floors, Research beside Notes, the `.pwk` research files | Each already matched the app. | Parts 3 to 7 |

## What changed

**Screenshots,** each retaken by its recipe in `scripts/capture-guide-shots.mjs`, at `deviceScaleFactor: 2`.
- **`30-calendar.png`:** World settings, reached by the index's **Calendar** chip, with **Months** open. It shows the
  start year, the suffix, the year's length at the top right, and the months.
- **`29-map-levels.png`:** the recipe's `seed` makes Alice's White Rabbit's House a level group, as **Add level**
  would. It adds an Upper floor on the same picture and moves the Upstairs Bedroom up to it. It uses fixed ids, so a
  second run puts rather than adds. The shot is the Upper floor:
  - the switcher, with Upper floor highlighted;
  - the house's row current in Map Layers;
  - the top bar reading *The White Rabbit's House · Upper floor*.
- **`40-map-tools.png`:** the map's **⋯** menu open: Scale, This map (Add level, Replace image, Export as PNG), and AI.

Each picture's alt text now says what it shows, where it said *Map levels*, *Calendar editor* and *Map editing
tools*.

**Text:**
- **Character ages:** a birth date is "behind **Edit** on the Overview tab".
- **The family tree:** "a person's **name** goes to their page", where it said **Open**.
- **Months:** the year's length is "the top right of the editor", and the line beside **Months** counts its entries.
- **Read aloud:** where the reason is shown, in words and as a tooltip, and that a phone's reader row leaves it to a
  screen reader.
- **Research (D-8):** in the order it was kept, newest last. Moving a picture on a mood board is the one way to change
  it.
- **The map's breadcrumb:** on a building with floors, it also says which floor.

### Things found on the way

- **The recipe script launched a Chromium this machine does not have** (`chromium-1194`). `SHOT_CHROMIUM` already
  overrides it, and the shots were taken with `SHOT_CHROMIUM=/opt/pw-browsers/chromium`.
- **The staged Library carries each book's `.pwk` and not its art.** Alice's maps photographed as broken images until
  `the-iliad` and `alice-in-wonderland` were copied into `dist/library`, as the script's header says to.

## Not done

- **The Library's *Wuthering Heights* family.** The plan's condition was "if the Library takes the change". The
  Library is its own repository, outside this one, and this part changes only this repository. The guide's family
  shot still says, under it, that its family was entered for the picture.

## Checks

- **Unit:** 397 files; 4,357 passed, 1 skipped. Among them, the guide's link and progress tests (`docLinks`, `guideProgress`), 18 passed. `tsc -b` and `npm run lint` are clean.
- This part changes no app code. Its diff is `docs/` and the recipe script, so the browser suite's last full run, at
  `1c6665e`, is on the same app.
