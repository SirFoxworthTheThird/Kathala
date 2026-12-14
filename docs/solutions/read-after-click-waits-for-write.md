---
title: A click returns before its write commits — wait for the change, then read it whole
tags: [testing, e2e, undo, indexeddb]
learned-in: "the flaky-tests fix (sectionAIUndo)"
---

**What happened.** `sectionAIUndo.spec.ts` clicked Undo, called `settle`, then
counted lore pages and lore categories in two separate reads. About one run in
five under load (3 of 16 with four workers) it saw 2 pages and 0 categories,
which looks like an undo that took back half an import. It was not: undo is one
transaction, and the journal dumped at that moment showed it whole with no pages
left. The click had returned before the undo committed (it reads the journal
first, then writes), `settle` saw a still screen, and the two counts fell on
either side of the commit.

**How it was found.** A throwaway copy of the spec that, on a wrong count,
dumped `db.operations` and the remaining pages. Every failing run had a complete
undo in the journal and no pages in the table.

**Next time.**

- After a click that writes, do not read the database once. `settle` watches
  text, and a write can land after the screen has stopped changing.
- Read related tables in one read transaction, so the pair cannot straddle a
  write.
- Do not just poll for the expected answer when the test is about atomicity:
  that waits straight through a half-done write. Poll until the reading
  *changes*, keep that reading, and assert it is the whole result
  (`firstMoved` in `sectionAIUndo.spec.ts`).
