---
name: ship-change
description: Make a change to Kathala the way this project ships one — re-measure the problem first, implement, write tests that fail without the change, run mutants, update the guide and its screenshots, write a record, run every suite at the commit you ship, and open a pull request into development that another agent or the owner validates. Use for any feature, fix or plan part, and when asked to implement, fix, build or ship something.
---

# Ship a change

Read `CLAUDE.md` in full before the first edit. It holds the rules every change
here is held to; this skill is the order to apply them in.

## 0. Before planning

Search the lessons other agents left: `grep -ril <keyword> docs/solutions/`.
Read any that touch what you are about to change. They exist because the same
mistake was made before.

## 1. Re-measure first

Do not trust the report you were handed — including your own earlier one.
Reproduce each item at the current `development`, and write down what you see:
the screen, the number, the failing line. Drop what is already fixed; note what
turned out different. Measuring is also how you find that the planned fix is
wrong: `docs/solutions/checker-agrees-with-resolver.md` is a plan that changed
after one measurement on a real book.

If a measurement changes the plan in a way the owner did not agree to, stop and
ask before building the new plan.

## 2. Implement

- Branch from `origin/development`. Keep the change to what was asked.
- The data-layer rules in `CLAUDE.md` are not optional: one transaction per
  act, journalled writes, `sayPerson` for a person's state, a resolved snapshot
  is not a record at this scene, never remove a `.version(N)` block.
- Do not describe behaviour that is not there yet — in comments or the guide.

## 3. Test it

- Every new behaviour gets a test: unit for logic in `src/lib/**`, integration
  against `fake-indexeddb` for hooks, a Playwright spec only for what needs the
  browser. Pair an absence with a presence.
- **Break it on purpose.** Run mutants on your own change
  (`.agents/skills/validate-pr/SKILL.md`, step 5) and fix any test that lets
  one survive.

## 4. The guide

A user-facing change updates `docs/GUIDE.md` in the same PR; a new or changed
screen gets a screenshot at `deviceScaleFactor: 2` from a Library book
(`scripts/capture-guide-shots.mjs` holds the recipes).

## 5. Record it

For planned work, a record in `docs/records/`: what was re-measured, what
changed, what was found on the way, what was not done and why, and the checks.

## 6. Verify at the commit you ship

Type check, lint, the unit suite on its own, then the full browser suite — at
the final commit, with nothing edited during the run. A run started before your
last commit reports on none of it.

## 7. Open the pull request

Into `development`, using `.github/PULL_REQUEST_TEMPLATE.md`: say which agent
made it, what was validated at which commit, and what it taught (the *Compound*
section). Then stop: another agent or the owner validates it, and only the owner
merges.

## 8. Compound

When it merges — or as soon as you learn something the next change should know
— follow `.agents/skills/compound/SKILL.md`.
