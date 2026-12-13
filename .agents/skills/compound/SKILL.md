---
name: compound
description: Turn what a piece of work taught into something the next change starts from — a short lesson in docs/solutions/, or, rarely, a rule in CLAUDE.md, or a check that makes the mistake impossible. Use after a PR merges, after a review finds something, after a failure whose cause took real digging, and when asked to "compound", "write down what we learned" or "capture the lesson".
---

# Compound what you learned

The point of a lesson is that the next agent — Claude, Codex, Antigravity or a
person — does not pay for it again. Write it for someone who has never seen
this conversation.

## Is it worth keeping?

Keep it if any of these is true:

- it cost more than a few minutes to find, and the cause was not obvious;
- a reviewer caught it, so the author's process did not;
- it is true of this codebase or its data, not of programming in general;
- a test passed when it should not have.

Do not keep: what the diff already says, what a code comment already says, or
general advice.

## Where it goes — strongest first

1. **A check** — a test, a lint rule, a type — if the mistake can be made
   impossible. That outlasts any document. (`labelAssociation.test.ts` and
   `snapshotWriteScenes.test.ts` are lessons written as tests.)
2. **`CLAUDE.md`** — only for a rule every change must follow, every time.
   It is read in full at the start of every session by every agent, so each
   line has a cost. Prefer tightening an existing section to adding one.
3. **`docs/solutions/<slug>.md`** — everything else: what happened, how it was
   found, what to do next time. This is the usual place.

## Writing a lesson

Copy the shape of the existing files in `docs/solutions/`:

```markdown
---
title: One line, stated as the lesson
tags: [area, area]
learned-in: "#123"
---

**What happened.** Two or three sentences with the concrete case.

**How it was found.** The command, the measurement, the review.

**Next time.** What to do or check — specific enough to act on.
```

Then add a line for it to the index in `docs/solutions/README.md`.

Keep it short. A lesson nobody finishes reading teaches nothing. Put numbers in
only if you measured them.

## In the pull request

The PR template's *Compound* section names what was learned and where it was
written down, or says "nothing new" — which is a fine answer.
