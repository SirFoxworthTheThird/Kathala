---
name: validate-pr
description: Validate a pull request on Kathala the way this project does before it merges — merged onto current development, the type check, lint, the unit suite alone, the full browser suite, every failure classified as this PR's or not, mutants against the PR's own tests, a before-and-after look in the browser where a screen changes, and a review written up for the owner. Use when asked to review, validate, re-review or check a PR.
---

# Validate a pull request

You are checking someone else's work — often another agent's — for the owner,
who decides what merges. Read `CLAUDE.md` first if you have not this session:
the rules there are the ones you are checking against.

**Never merge, and never post a comment, unless the owner asks in this
conversation.** Your output is a report and a drafted comment.

## 1. Read it

- `gh api repos/<owner>/<repo>/pulls/<n>` for the title, head SHA, base and
  body; `…/pulls/<n>/files` for what it touches. Note the head SHA: everything
  you say is about that commit.
- Read the diff in full. For each claim in the PR body, find the code that
  makes it true. A claim with no code behind it is a finding.
- Ask of every new rule in the code: *what does the rest of the app do in the
  same situation?* A checker that disagrees with the resolver it checks, or a
  test that encodes behaviour the app does not have, is the most expensive kind
  of bug here (`docs/solutions/checker-agrees-with-resolver.md`).

## 2. Build it where it will land

```bash
git fetch origin development pull/<n>/head:pr<n>
git worktree add --detach ../wt<n> pr<n>          # never your own checkout
cd ../wt<n> && npm ci                              # or link node_modules
git merge --no-edit origin/development             # if the PR is behind
npx tsc -b && npm run lint
```

## 3. Run the suites — one at a time

- **Unit:** `npx vitest run`. Run it **on its own**, never beside a browser run:
  under load, timing-sensitive tests fail for no reason of the PR's.
- **Browser:** `npx playwright test --trace off --retries=0 --reporter=line`
  (with `KATHALA_LIBRARY=<path to the Library checkout>` where specs need the
  Library). Never two Playwright runs at once — they share a port. Do not edit
  anything in the worktree while it runs: the suite reads files from disk
  (`CLAUDE.md`, "Nothing the suite reads may change while it runs").

## 4. Classify every failure

A red test is not yet a finding. For each one
(`docs/solutions/triage-e2e-failures.md`):

1. Repeat it on the PR: `npx playwright test <spec>:<line> --repeat-each=8 --workers=4 --retries=0`.
2. If it fails again, run the same on a worktree of `origin/development`.
3. It is **the PR's** only if it fails on the PR and passes on development.
   Fails on both: development is broken — find which merge broke it by running
   the spec at each first-parent merge (`git log --first-parent origin/development`).
   Passes on repeat: a flake; say so with the count.

Read `test-results/<test>/error-context.md` before reasoning about an error.

## 5. Mutants

Every fix should have a test that fails without it. Write the mutants as a JSON
array, kept outside the repo:

```json
[
  {
    "name": "no-flashback-skip",
    "file": "src/lib/continuity/computeIssues.ts",
    "edits": [{ "old": "if (ev?.isFlashback) continue\n", "new": "" }],
    "kind": "unit",
    "tests": ["src/lib/__tests__/computeIssues.test.ts"]
  }
]
```

- `edits` apply in order; each `old` must occur exactly once (or pass
  `"all": true`). A mutation that changes nothing is refused, not run.
- `kind` is `unit` (Vitest) or `e2e` (Playwright, with an optional `grep`).
- Keep the mutant lint-clean: `x && false` on a used binding, a now-unused
  import, or a constant condition fails the gate. Prefer a condition that can
  never hold (`&& id === ''`) over deleting a line that leaves a name unused.

Run them **in a worktree, after the browser suite has finished**:

```bash
node scripts/agents/mutate.mjs mutants.json --root ../wt<n> [--kind unit] [--log results.jsonl]
```

Verdicts: `KILLED` (the tests guard it), `SURVIVED` (nothing does — a finding),
`BUILD-FAIL` and `NO-TARGET` (the mutant never ran — fix the mutant and run it
again; neither proves anything). A survivor that another guard covers is worth
saying too: the PR's test does not pin the rule it claims to.

## 6. Look at it

Where the PR changes a screen, build both and look:

- the PR and `origin/development`, in two worktrees, at 1440, 1024 and 390 px;
- real data — download a Library book through the e2e seam
  (`e2e/helpers/library.ts`), not only the PR's own fixture;
- for logic over books (attribution, checks, extraction), run it over the
  Library's `.pwk` files in a throwaway test and measure
  (`docs/solutions/measure-on-library-books.md`).

Put throwaway specs and probes in the worktree, run them, delete them. Never in
the tree a suite is running from.

## 7. Write it up

Draft the comment as a file outside the repo, then report to the owner:

- **Summary first**: does it work, should it merge, the one thing that must
  change if any.
- **Checks**: type check, lint, unit count, browser count, and each failure with
  its classification and evidence.
- **Findings**, most important first: each with the evidence (the command, the
  numbers, the line), and what would fix it.
- **Mutants** as a table: name, test, verdict.
- **The guide**: user-facing changes need `docs/GUIDE.md` and, for a new or
  changed screen, a screenshot.

Say what you measured and what you did not. Clean up the worktrees.

## 8. Re-review

On a new head: read only what changed since the commit you reviewed
(`git diff <old>..<new>`), re-run everything in 2–6 at the new head, re-run the
mutants that survived, and say which findings are fixed, which are not, and
anything new.
