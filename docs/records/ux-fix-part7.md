# UX fixes, Part 7: the guide

Part 7 of `ux-expert-fixes-plan.md`: what was left of the three *guide out of step* lists once Parts 1 to 6 had
fixed the app. Each was measured against the app at `fe138d9` (Part 6 merged) before the guide was changed — in a
production build, by a script driving it at 390, 800, 1100 and 1440 pixels, or in the code where the code is the
answer.

| Item | What the guide said | What the app does | Now |
|---|---|---|---|
| G1 | The backup chip sits beside the world's name in the top bar. | Measured: at 390 neither is in the bar; at 800 and 1100 the chip is an icon named *Backup: Not backed up*; at 1440 it has its words. | Says the chip needs room, and where the standing is on a phone (Settings → Cloud Sync). |
| G6 | A phone's top bar keeps the world name, search, Brief, Continuity and Help. | At 390: ☰, logo, the cursor and its steppers, undo, redo, search. Recent changes, Brief, Continuity Checker and Help are at the foot of the ☰ menu. The same below 1024. | Says so. |
| G2 | Pictures are a separate download behind their own button. | One **Download** per book; the card says *Pictures load from the web* or *Embedded images*. | Says so. |
| G3 | Covers are "the only pictures not on your own machine… 26 of the 33". | The guide's own opening says library pictures are links. The catalogue has 59 entries, all with covers: 57 on the Library's site, 2 elsewhere. | Covers come from the Library's site and, for a couple, elsewhere; no count. |
| G4 | "39 of the 46 on the shelf". | The tabs read 52 and 7. | "Most", no number. |
| G5 | "The library worlds carry no text from the books." | True of the 7 under *Structure only*; the 52 carry the whole text. | Says which. |
| G7 | "A wizard". | One dialog, with a section only for what the world has. | Says so. |
| G11 | *Edited 26 Aug 2026*. | True since Part 6 in every locale (`when.ts`). | Unchanged: it is right now. |
| Part 2, 3 | Cast Balance's presence strip. | `hidden md:flex`: none below 768. | A wide-screen view, said. |
| Part 2, 4 | Structure's dot on a track. | `hidden sm:block`: none below 640. | The same. |
| Part 2, 5 | History above the scene draft. | In Cards, above the draft on its card; on the Page, in the open chapter's **This scene** block. | Both said, with its count. |
| Part 2, 6 | Export's options. | *Include chapter titles*, *Only written scenes* and *Include world cover* were not described; the cover's format is handled since Part 5. | Each described, as the dialog has it. |
| Part 3, 1 | The layer and scale read from the breadcrumb. | `TopBar.tsx`: the layer from `lg` (1024), the scale from `xl` (1280); the layer's tooltip carries both. | Says the widths, and where to look below them. |
| Part 3, 4 | "Twelve sections"; *Database health*, *Folder and cloud sync*, *Export*. | Fourteen chips: World … Share, DB Health, Cloud Sync. | The fourteen listed by their names; headings and links follow the app. |
| Part 3, 6 | Region states without *rebuilt*. | `MapRegionStatus` has it. | Added. |
| Part 3, 7 | A relationship "can begin at a chosen scene". | The new-relationship dialog takes the time cursor and says so; **Started in** is on its panel afterwards. | Says both. |
| Part 3, 8 | The family tree's caption, of *Wuthering Heights*. | The Library's book has no family recorded: its tree opens on *No family recorded*. The picture's family was entered by `capture-guide-shots.mjs`. | A note under the picture says so. |

**The family itself is not recorded in the Library book.** The plan recommended recording it there, so that the
guide's example works. The Library is its own repository, which this work does not reach; the caption says what the
picture is instead, and recording the family is left to a change in the Library.

**Counts that drift.** Besides G4, one more measured figure is given its date rather than left to read as current:
*when the rule was added, 20 of the 31 books … had scenes after a 29 February*. The 1,700 linked images in *What
leaves your device* are left as they are: G3 named that paragraph as the correct one.

**Kept as a design note.** Part 2's item 7, the writer's Read with three rows of buttons above the book, joins D-5's
look at Read rather than being filed again here.

## Dates Part 6 missed

Measuring G6 turned up the dashboard's recently-edited list reading *Jul 31, 2026*, while Part 6's guide text says
every date is written one way. Six places still formatted by the browser's locale:

| Where | Was | Now |
|---|---|---|
| Recently edited, Recent changes, lore and scene history (`relativeTime`, past a week) | *Jul 31, 2026* | *31 Jul 2026* |
| A reply's date (`replyDate`) | *Nov 8* | *8 Nov*, and *8 Nov 2025* in another year |
| Today's sprints | *9:05 AM* | *09:05* |
| Writing Progress's dates | *Aug 9, 2026* | *9 Aug 2026* |
| Folder sync's *Saved —* | *6:10:22 PM* | *18:10* |
| The HTML export's footer | *11/23/2026* | *23 Nov 2026* |
| An unnamed draft | *Draft of 11/23/2026* | *Draft of 23 Nov 2026* |

All go through `src/lib/when.ts`, which gains `dayMonthSaid` and `clockSaid`. Tests: `when.test.ts`,
`relativeTime.test.ts`, `noteList.test.ts`, `bookDrafts.test.ts`, a new `htmlExportDate.test.ts`, and
`sprints.spec.ts` for the sprint's time. Folder sync's status line has no test of its own: it is `clockSaid`, which
`when.test.ts` holds.

## Mutants

7, in a worktree at `e4df8b5`, gated as before. All 7 killed: each date put back to the browser's locale —
`relativeTime`, `replyDate`, the draft's default name, the HTML footer, the sprint's time (on a production build) —
and `when.ts`'s clock and day-and-month formats in the US form.

## Checks at the commit shipped

- **Unit:** 384 files, 4,250 passed, 1 skipped, at `d286844`. `tsc -b` and `npm run lint` clean.
- **Browser, full suite** on a production build with the Library staged, at `d286844`: 1,185 passed, 1 failed, in
  23.7 minutes. The failure was Part 6's own `oneVoice.spec.ts`: its item test pressed **Undo** by name, and once
  there is something to undo the top bar's button is named *Undo* as well as the toast's, so the lookup found two —
  the first time the toast and the top bar's label had overlapped in a run. It now takes the toast's, the one with the
  word on it; 4 in 4 pass. The commit after `d286844` changes that spec and this record only.

