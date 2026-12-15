---
title: An AI prompt is an interface to the model — test its example against its parser, and its import against the store
tags: [ai, import, testing, person-state]
learned-in: "the Generate with AI audit"
---

**What happened.** The Generate with AI prompts were written once and then left
while the model grew. Family links, reveals, later names, stances between
factions, collective items, spoiler words and custom fields all arrived, and no
prompt could say any of them. Worse, the whole-world import kept writing each
character's record whole — place, life, notes, a copied inventory — long after
Part B2 made records say only what their scene changes. It wrote the current file
version, so `ensureSparse`, which keys on a version before 19, never ran on it.
In a world built that way, a place the writer set at an earlier scene vanished
at the next imported record, because that record said "nowhere".

**How it was found.** Each prompt's example JSON was parsed with its own parser,
and each flow was imported into `fake-indexeddb` and read back through the
resolver: a three-scene world, a place set at scene one, read at scene three.

**Next time.**

- A field added to the model is a question for every AI flow that writes that
  entity. `src/lib/__tests__/aiPrompts.test.ts` fails if a prompt shows a key
  its parser drops; it cannot tell you a prompt is missing a key, so check the
  prompts when you add a field.
- A path that builds records whole must make them sparse itself
  (`sparseWorld`, after `deriveWorldCustody`). Do not rely on the import's
  version check: a file the app writes today is never "old".
- An AI that is asked for changes only will leave fields out. Its import must
  read a missing field as "not said", never as empty — `saidBy` in
  `useChapterAIImport.ts`.
