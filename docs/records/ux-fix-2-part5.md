# Second UX fixes, Part 5: Paper and contrast

Part 5 of `ux-expert-fixes-plan-2.md`, decisions D-5 and D-6.

**Findings:** UX-6-3, UX-4-3, UX-4-17, UX-5-9, UX-5-10, UX-6-9, UX-6-10, UX-6-13, UX-6-14, UX-6-15 and UX-6-17.

## Re-measured first

The run's own sweep was re-run at `4167837`, on a production build of *Dracula* at 1280×800. Every screen was
measured on Paper and again on Dark Slate. Each text was blended by its opacity into its ground, with tinted grounds
composited.

| | Paper | Dark Slate |
|---|---|---|
| Screens with text under AA, of 20 | 16 | 15 |
| Kinds of text under AA (by element and ratio) | 60 | 26 |
| The chapter bar's later chapters, 8.96px | 1.77 | 1.80 |
| The Arc's carried cells, 10px | 2.0–2.1 | 2.69 |
| The Arc's dead and carried cells | 1.38–1.41 | 1.58 |
| The roster's dead character, name | 2.48 | 3.20 |
| *deceased* | 1.90 | 2.85 |
| Lore's *From ch. 1* (indigo-300) | 1.62 | passes |
| Structure's *Act 1* | 2.49 | passes |
| Structure's *Act 2* | 3.82 | 4.31 |
| The map's *Journeys*, off | 2.07 | 2.64 |
| A pin's initials, 7px | 2.79 | 2.58 |
| A pressed tension level, 4 | 3.68 | 1.71 |
| The active calendar chip | passes | 3.26 |
| The Continuity Checker's warning titles (amber-300 on its tint) | 1.30 | not measured |
| The Checker's *53 warnings* | 1.45 | not measured |

Two disabled *Add* buttons are left out of the counts, as WCAG exempts them. The Checker was opened on Paper only.

A text field's outline measured 1.30 on Paper and 1.34 on Dark Slate, against a ground with no fill difference.

Every finding reproduced as reported. The sweep found more of the same kind beside them:
- Lore's category counts at 0.6;
- Structure's *dashes mark…* at 0.7;
- the Checker's group count at 0.7 of the muted ink;
- Leaflet's credit;
- a faction's name in its own colour in the Writer's Brief.

**A second fault was underneath Structure's acts.** The act ruler and the beat chips were drawn
`background: ${tint}59`. That is an hsl() string with a hex alpha appended, which is no colour at all, so neither
had ever drawn its wash.

**`text-destructive` draws nothing.** The theme has no `--color-destructive`, so its 17 uses inherit the ink around
them. That is why the run did not find them failing. They are left as they are.

## What changed

| Finding | Now | Test |
|---|---|---|
| UX-6-3 (D-5) | Paper points each hue's 200, 300 and 400 at its 800, in one block in `index.css`. That is 17 hues. See *800, not 700* below. The goal types were hex copies of the 400s and are now the palette's variables. A faction's name in the Brief, and on a relationship node, is in the ink; its colour is the dot and the wash. | `paperSweep.spec.ts`, every screen and five panels; `inkTokens.test.ts`, every hue mapped |
| UX-4-3 | Error messages use `--error-ink`, a light red on the dark themes and red-700 on Paper. Delete controls that used `--destructive` as ink take `--danger-ink`. | `paperSweep.spec.ts`, the Family refusal in every theme; `inkTokens.test.ts`, no `--destructive` ink and every red alert in `--error-ink` |
| UX-6-9 (D-6) | `@custom-variant dark` means every theme but Paper. The light half of each `dark:` pair is the 800. | `paperSweep.spec.ts`: the same pair under both OS settings on both themes; `inkTokens.test.ts` |
| UX-6-10 | A later chapter keeps its ink. What is to come is drawn by an empty rail and grey ticks. An empty chapter stays faded, as it cannot be chosen. | `paperSweep.spec.ts`, the bar by name |
| UX-6-13 | `--input` is the theme's muted ink, set once rather than per theme. 45 hand-made fields, and two shared class strings, outlined in `--border` take `--input`. | `paperSweep.spec.ts`, every field 3:1; `inkTokens.test.ts`, no field in `--border` |
| UX-6-14 | `.pw-ink-on`: black or white, chosen by the colour's luminance. It is used on the pressed tension level and the active calendar chip. | `paperSweep.spec.ts`, 5 levels × every theme |
| UX-5-9 | The Read aloud mark is 0.3 on the dark themes and stays 0.45 on Paper. | `readAloud.spec.ts`, every theme |
| UX-5-10, UX-6-15 | The Show chips, and the character and place toggles under them, carry `aria-pressed`. *Off* keeps the muted ink at full strength. | `paperSweep.spec.ts` |
| UX-4-17 | Not born yet is a dashed card, with the name in the muted ink. | `paperSweep.spec.ts`, both themes |
| UX-6-17 | See *Drawn up, not faded* below. | `arcRoster.spec.ts`, by ink; `paperSweep.spec.ts`, the Arc, the roster and an inactive goal |

The same sweep needed these too:
- Lore's counts;
- Structure's acts, by `beatActInk`, half the act's colour and half the theme's ink, with the wash written as a
  `color-mix`;
- a pin's initials and its **+N** badge, in the pill's ink;
- Leaflet's credit, in the theme's card and ink;
- seven uses of a fraction of the muted ink, now the whole of it:
  - the Checker's count;
  - the nav rail's second tier and its *More*;
  - a chapter AI row;
  - *Describe your world…* in Settings;
  - a dashboard suggestion's dismiss;
  - a roster card's *Pick a moment*.

The Load preview's *Most recent / Keep mine / Use theirs* already carried `aria-pressed`, since Part 2.

### Drawn up, not faded

The Arc, the roster and the Goals tab made something recede with opacity, and the words faded with it. They now
recede by ink, which stays at AA:

- **The Arc.** A living character's cell that says something new is in the full ink. A carried or dead one is in the
  muted ink, with its clock.
- **The roster.** A dead character's portrait is greyed. The name stays muted and struck through.
- **The Goals tab.** A goal not held at the cursor is dashed and muted.

### 800, not 700

D-5 said 700. A coloured word usually sits on a tint of its own colour, at 10 or 20%. Measured on Paper's card, for
the 17 hues:

- At 700, ten of them fall under 4.5 on the 20% tint, at 4.08 to 4.45: orange, amber, yellow, lime, green, emerald,
  teal, cyan, pink and rose.
- At 800, every hue is 5.77 or more on the 20% tint, and 6.72 or more on the card.

The 500s and up are left alone. They are fills and tints as often as text, and a remap would darken every warning's
background.

### Black or white

No one ink suits a tension level in every theme. White was 1.7:1 on Dark Slate's yellow, and dark ink was 2.0:1 on
Cyberpunk's third level.

The class picks black or white from the colour's luminance, the Y of XYZ, at 0.179, which is where they read the same
(4.58:1). It is written with relative colour syntax. OKLCH lightness was tried first: it tracks luminance too loosely
on saturated yellows, and the best of five thresholds still left a level at 3.94.

The luminance rule's worst case over 17 themes × 5 levels is 4.59, on Romance's fifth level. Browsers without relative
colours keep white.

### The field outline

Measured against every ground a field sits on (card, background, popover, muted and secondary), in every theme:

- The muted ink at full strength is 4.67 or more. The lowest is on Paper's muted panel.
- 80% muted ink and 20% border is 3.41 there.
- 70% is 2.94 there.

80% would pass. The full ink was taken for the margin, and because it is a token every theme already has.

### The Read aloud mark

At 0.3 the text under the mark measured 6.53 on Dark Slate, 6.57 on Horror, 6.80 on Gothic, 6.86 on Cosy and 6.76 on
Noir. Paper keeps 0.45, at 12.04.

## The tests

- **`e2e/paperSweep.spec.ts`**:
  - every screen of *Dracula* (20 routes, the Goals tab included), on Paper and on Dark Slate, for text and field
    outlines;
  - five panels in both themes;
  - an error in every theme;
  - `dark:` under both OS settings;
  - each tension level in every theme;
  - the Show chips;
  - a child not born yet.

  Each sweep pairs its empty list of failures with a count of what it measured.
- **`e2e/helpers/ink.ts`** changed in three ways:
  - It composites translucent grounds. It used to skip them, so it measured the Checker's titles against the card
    rather than their tint.
  - It skips text in a disabled control, which WCAG exempts. The two *Add* buttons left on the dashboard and the Page
    are disabled until something is typed.
  - It adds `fieldOutlines`, `allThemes`, which reads the themes from the stylesheet, and `ratioOf`.

  `paperInk`, `chapterBarContrast` and `oneVoice` pass with it.
- **`e2e/readAloud.spec.ts`**: the mark in every theme, with a mark actually drawn.
- **`e2e/arcRoster.spec.ts`**: ARC-2 now asserts the carried cell is in the muted ink at full opacity, and the
  authored one in the full ink.
- **`src/lib/__tests__/inkTokens.test.ts`**: the source rules.

## The guide

- **The chapter bar:** what a chapter's rail says, and that later titles read.
- **Paper:** coloured words take a darker shade, with `160-paper-checker.png`.
- **The Show chips:** on and off.
- **The family tree:** not born yet is dashed.
- **The Arc:** carried cells in the lighter ink.
- **Goals:** inactive ones dashed.

The plan has Part 8 refresh the screenshots this part changes the look of, such as `11-arc.png`.

## Mutants

32 mutants were run in a worktree, each gated on `tsc -b`, eslint and a grep for the mutation. All 32 were killed
and none failed to build.

**Unit (6), against `inkTokens.test.ts`**
- amber-400 remapped to 700;
- lime left out of the remap;
- the daily goal field outlined in `--border`;
- the Family refusal in `--destructive`;
- the succession refusal in `text-red-600`;
- the `dark:` variant removed.

**Browser (26)**
- **Paper's palette:** amber left out of the remap; remapped to 700, not 800. The second was caught by the Checker's
  titles on their tint, which is the case *800, not 700* is about.
- **Ink tokens:** the refusal in `--destructive`; the `dark:` variant removed.
- **Opacity put back:** the chapter bar's 0.42; the roster's 0.6; Lore's counts at 0.6; the Checker's count at 0.7 of
  the muted ink.
- **Field outlines:** `--input` set back to `--border`; one raw field in `--border`.
- **Black or white:** the tension level white; the ink chosen by OKLCH lightness, which drew white at 3.81:1 on
  level 1.
- **The Show chips:** *Journeys* without `aria-pressed`; off drawn at half strength.
- **Not born yet:** faded; outlined solid.
- **The Arc:** carried cells faded; every living cell in the full ink.
- **Colour as ink:** Structure's acts in the act colour; a pin's initials in the ring colour; the active calendar chip
  white; Leaflet's credit unstyled; *Want* as `#60a5fa`; the Brief's faction name in its own colour.
- **Read aloud:** the mark at 0.45; no mark at all.

Four were re-run with their output kept, to see that each failed on its own assertion and not on a timeout:
`e-remap-700`, `e-ink-on-oklch`, `e-arc-all-stated` and `e-attribution`. Each did.

## Checks at the commit shipped

- **Unit:** 392 files, 4,322 passed, 1 skipped, at `096a107`. `tsc -b` and `npm run lint` are clean.
- **Browser, full suite,** on a production build with the Library staged.
  - **At `096a107`:** 1,228 passed and 2 failed. The two failures were this part's sweep, once per theme: its
    inactive-goal check trusted the cursor to be at the first scene, and earlier screens in the same test had moved
    it. The check now puts the cursor there itself. The sweep then passed in both themes twice running.
  - **At `becd385`, which carries that fix:** 1,229 passed and 1 failed, in 23.0 minutes. The failure was
    `customFields.spec.ts`'s first test, which had passed at `096a107`. Its snapshot shows the *Race* value not yet
    stored when the page changed. Nothing in this part touches that path, and the spec passed 12 of 12 run alone
    (`--repeat-each=4`). It is left as found.
