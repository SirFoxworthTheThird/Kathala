---
title: Measure a text feature on the Library's books
tags: [library, testing, prose, review]
learned-in: "#786, #795"
---

**What happened.** The Speech pass passed its own tests, all on short invented
scenes. Run over the Library it found 359 lines of dialogue in *Os Maias*, a
212,000-word novel built on dialogue (its dashes are ASCII — see
[gutenberg-ascii-dash.md](gutenberg-ascii-dash.md)), and named the wrong speaker
for most sampled lines in *Dracula*. Neither showed up in any fixture.

**How it was found.** A throwaway Vitest file, in a spare worktree, that reads
each `.pwk` from the Library checkout, orders its scenes, runs the feature and
prints counts, timings and a fixed sample (every Nth result) to check by hand
against the novel:

```ts
const d = JSON.parse(readFileSync(`${LIB}/library/${book}.pwk`, 'utf8'))
const num = new Map(d.chapters.map((c) => [c.id, c.number]))
const prose = new Map(d.sceneTexts.map((s) => [s.eventId, s.text]))
const scenes = [...d.events]
  .sort((a, b) => num.get(a.chapterId) - num.get(b.chapterId) || a.sortOrder - b.sortOrder)
  .map((event) => ({ event, prose: prose.get(event.id) ?? '' }))
```

Books with prose are the entries with `"hasProse": true` in
`library/index.json`. Twelve evenly spaced samples per book were enough to see
the difference between about 3 of 12 right and about 11 of 12.

**Next time.** For anything that reads prose — extraction, attribution, checks
over text — run it over several Library books in more than one language before
calling it done, and put the measured numbers in the PR. Delete the probe
afterwards; keep the numbers.

**A count is not accuracy (#795).** An attribution change was reported as
"303 → 335 lines credited" on 11 books. Over all 52 books with prose it gained
773 lines, lost 52 and changed 19 — and read by hand, 69% of the gains were
right against 74% for lines that were already credited, about half the losses
had been wrong before, and one later commit quietly lost 17 right lines while
fixing one. So, for a change to a heuristic over text:

- Diff result by result against the version before (by a stable key, such as
  the turn's `key`), not totals: **gained**, **lost**, **changed**.
- Sample each class by hand, *and* a baseline of results that did not change.
  A gain at the baseline's accuracy is coverage; one well below it is noise.
- Diff each follow-up commit against the one before it too. A narrowing rule or
  a new guard can lose right results the totals never show — swap a mutated copy
  of the module in to find which rule did it.
- Time it, warm and alternating the order (a first run is cold), on the books
  with the largest casts: *Little Women* went from 0.2 s to 0.55 s per book
  before the matchers were compiled once per book.

