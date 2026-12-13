# AGENTS.md

Instructions for any coding agent working on Kathala — Claude Code, OpenAI
Codex, Google Antigravity, or another — and for the people working with them.

Kathala is a local-first story-tracking app (React, Dexie/IndexedDB, Zustand,
Vite; also packaged with Electron). All data lives in the browser; there is no
backend.

## Read first

**[`CLAUDE.md`](CLAUDE.md) is the project's rules for every agent**, not only
Claude — the name is historical, and tests and records cite it. Read it in full
before you change anything: the data-layer rules (one transaction per act, the
operation journal, `sayPerson`, the snapshot model), the testing rules (break
it on purpose, pair an absence with a presence, scope a locator), and the
documentation rule. Its *Commands* section has the build and test commands.

## How work moves: plan → work → review → compound

Each step has a skill in [`.agents/skills/`](.agents/skills/) — the folder
Codex and Antigravity read skills from. Claude Code reads the same skills
through the pointers in `.claude/skills/`.

| Step | Skill | What it is for |
|---|---|---|
| Plan and work | [`ship-change`](.agents/skills/ship-change/SKILL.md) | Re-measure, implement, test, mutants, guide, record, verify, open the PR |
| Review | [`validate-pr`](.agents/skills/validate-pr/SKILL.md) | Check a PR at its head, merged onto `development`, and report |
| Compound | [`compound`](.agents/skills/compound/SKILL.md) | Write down what the work taught, where the next change will find it |

Before planning, search the lessons earlier work left:
`grep -ril <keyword> docs/solutions/` ([index](docs/solutions/README.md)).

## Working alongside other agents

- **One author, a different reviewer.** The agent that wrote a PR does not
  validate it. Another agent — or the owner — runs `validate-pr` on it.
- **The owner merges.** No agent merges a PR, posts on GitHub or pushes to
  someone else's branch unless the owner asks for that in the conversation.
- **Branch from `development` and open PRs into it.** `main` takes releases
  from `development`. Use the PR template, and say which agent made the change.
- **Report at a commit.** Every claim that something passed names the commit it
  passed at. A run started before the last commit reports on none of it.
- **Leave the tree as you found it.** Run mutants and probes in a git worktree;
  never leave a mutated file, a throwaway spec or a stray screenshot behind.
- **One browser suite at a time per machine.** The e2e run serves a build on a
  fixed port and reads files from disk; two runs, or an edit during one, give
  failures that are not real ([lesson](docs/solutions/triage-e2e-failures.md)).

## Tools any agent can run

- `node scripts/agents/mutate.mjs <mutants.json> --root <worktree>` — run
  mutants one at a time, gated on the type check and lint, each against its
  own tests. The format is in the `validate-pr` skill.
- The review personas in [`.claude/agents/`](.claude/agents/) (`ux-review`,
  `writer-review`, `reader-review`, `editor-review`) are written as briefs; any
  agent can follow one when asked for that kind of pass.
