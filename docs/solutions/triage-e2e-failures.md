---
title: Classify a browser-suite failure before calling it a regression
tags: [testing, e2e, review]
learned-in: "#776, #786, #787"
---

**What happened.** Across a run of reviews, a full browser suite rarely came
back with zero failures, and most failures were not the PR's: some were flakes
that passed on repeat, some came from load (a unit run sharing the machine),
and twice `development` itself was broken by earlier merges (#784 broke
`manuscriptImport.spec.ts`, #785 broke `relationshipGraphScale.spec.ts`), so
every PR after them showed the same two red tests.

**How it was found.** Repeating each failing test, on the PR and on
`origin/development`:

```bash
npx playwright test e2e/<spec>.spec.ts:<line> --repeat-each=8 --workers=4 --retries=0 --trace off
```

and, when it failed on both, running it at each first-parent merge
(`git log --first-parent origin/development`) until it passed — the merge after
that one broke it.

**Next time.**

- Passes on repeat: a flake. Say so, with the count.
- Fails on the PR, passes on development: the PR's. A finding.
- Fails on both: development is broken. Name the merge that broke it, and fix
  it in its own PR rather than in whatever PR noticed.
- Never run the unit suite or anything heavy beside a browser run, and never
  edit the tree it is reading — both produce failures that are not real.
