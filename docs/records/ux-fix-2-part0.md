# Second UX fixes, Part 0: the regression, and three questions settled

Part 0 of `ux-expert-fixes-plan-2.md`.

## UX-4-8: a trigger said its answer twice

Part 6 taught `SelectTrigger` to join a plain `aria-label` to its chosen value (UX-3-10). Four callers had already
written the value into their label, and one value already began with its label's words:

| Trigger | Was | Now |
|---|---|---|
| Research, kind | *Kind: Every kind Every kind* | *Kind Every kind* |
| Research, attached to | *Attached to Attached to anything* | *Attached to anything* |
| Family tree, around | *Around: Catherine Catherine* | *Around Catherine* |
| Family tree, how far | *Generations each way: 3 3 generations each way* | *3 generations each way* (no label: what it shows is the whole name) |
| Succession, rule | *Rule for the Heights: Eldest first Eldest first* | *Rule for the Heights Eldest first* |

- The callers give a fixed label.
- `joinedName` (`src/lib/selectLabel.ts`) gives the value alone where it already starts with the label's words.
- `labelAssociation.test.ts` gains a rule that no trigger's `aria-label` writes `label: ${value}`.

**The source rule had a hole, and a mutant found it.** The trigger scan read each tag up to its first `>`, and an
arrow's `=>` inside an attribute ended it there. So the real offender's label, ``Kind: ${KINDS.find((k) => …)}``,
was never read, and putting it back passed the new rule. The scan now reads past `=>`, with a test of its own.

**Tests:**
- `selectLabel.test.tsx` covers `joinedName`.
- `labelAssociation.test.ts` adds the rule, and the scan's test.
- `sayWhich.spec.ts`, *A trigger says its field and its answer once each*, reads the five names in the browser.

## The suspicions that change a fix

| Question | How | Answer | Goes to |
|---|---|---|---|
| Does the desktop app open a research PDF? | Ran the app under Xvfb on an electron-mode build, with `shell.openExternal` recorded. Added a PDF and pressed its title. | **No.** The app hands the system `blob:http://localhost:5173/…`, an address that exists only inside the app, and opens no window of its own. | Part 7, as a new finding, **UX-P0-1** |
| Does the Page follow a chapter address it did not make? | *Dracula*, on the Page at chapter 1. Changed the address to chapter 11, then Back, then Forward; then a binder click on chapter 14. | **No, except from the binder.** The address changed three times and the Page stayed on *Eastward by Rail*, chapter 1. The binder click brought *Mina Harker's Journal* to the top, as `pageView.spec.ts` already holds. Back, Forward and any link to a chapter are what a person meets. | Part 7, as a new finding, **UX-P0-2** |
| In a *Sets the clock* book, does typing a year move the scenes after the pin? | A world with `pinsSetClock`, three scenes, the middle one pinned. Typed *1893* over *2026* in its Year, one key at a time. | **Yes, five times.** Each keystroke wrote the pin and added an operation. The pin went through year 0, 1, 18 and 189 to 1893, and the scenes after it count from it. The field read *01893*: it cannot be emptied. | Part 1, with UX-4-7: the year is written on blur or Enter, not per key |

## Mutants

7, in a worktree.

- **Unit:** the dedupe off; the Kind label back in its old form.
- **Browser:**
  - the dedupe off;
  - each of the four labels put back;
  - the generations trigger given its label again.

**On the first run:**
- the two dedupe mutants did not build: `&& false` is refused by lint;
- the old Kind label survived the source rule, which is the hole above.

Both dedupe mutants were rewritten to compile, the scan was fixed, and all 7 were killed.

## Checks at the commit shipped

- **Unit:** 384 files, 4,253 passed, 1 skipped, at `6fab389`. `tsc -b` and `npm run lint` clean.
- **Browser, full suite** on a production build with the Library staged, at `6fab389`: 1,185 passed, 2 failed, in
  23.8 minutes. Both were specs looking the triggers up by the names this part removes:
  - `familyTree.spec.ts`: `/^Generations each way/`;
  - `research.spec.ts`: *Kind: Every kind*, *Kind: Images* and *Kind: Links*.

  They read the new names now, and both files pass: 6 tests. The commit after `6fab389` changes those two specs and
  this record only.
