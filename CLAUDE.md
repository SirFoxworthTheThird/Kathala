# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. It is also the rules for every other agent here — Codex and Antigravity are sent to it by [`AGENTS.md`](AGENTS.md), which describes how the agents share the work: plan → work → review → compound, with the skills in `.agents/skills/` (Claude Code reaches them through `.claude/skills/`) and the lessons in `docs/solutions/`. Keep a rule here only if every change must follow it; a lesson goes to `docs/solutions/` (`.agents/skills/compound/SKILL.md`).

## Commands

```bash
npm run dev              # Start Vite dev server (localhost:5173)
npm run electron:dev     # Run as Electron desktop app (Vite + Electron together)
npm run build            # TypeScript check + Vite build
npm run lint             # ESLint
npm run test             # Run all tests once (Vitest)
npm run test:watch       # Vitest in watch mode
npm run test:coverage    # Coverage report (v8)
```

Run a single test file:
```bash
npx vitest run src/db/hooks/__tests__/timeline.test.ts
```

`@` is aliased to `src/` in both Vite and TypeScript configs.

## Architecture

**Kathala** (package name: `kathala`) is a local-first story-tracking app. All data lives in IndexedDB via Dexie — no backend.

### The time-cursor pattern
The global event selector in `TopBar` drives everything. `activeEventId` (Zustand, persisted) acts as a "time cursor" — all character/item/location state is read relative to it. Never auto-compute state across events; always use explicit snapshot records.

### Data layer (`src/db/`)
- `database.ts` — single `KathalaDB` (Dexie) instance, versioned schema with migrations. Add new tables or fields as new `.version(N)` blocks with upgrade functions.
- **Never remove old `.version(N)` blocks** from `KathalaDB`. Dexie requires the full migration chain to remain present so that databases at any prior version can upgrade through each step.
- `db/hooks/` — one file per entity group. Each exports `useFoo(id)` hooks (built on `useLiveQuery`) and standalone async CRUD functions (`createFoo`, `updateFoo`, `deleteFoo`). Hooks are the only way components read data.
- Images are stored as Blobs in a separate `blobs` table (`BlobStore`) — never inline in entity records.
- **An act that writes several records is one transaction.** A page can close between any two awaits
  (a reload, a closed tab, a script ending its browser), and each `withJournal` is its own transaction,
  so an act built from several of them kept whichever half had landed: a join that had removed the
  second scene, with its prose, before writing the joined prose lost both. Wrap such an act in
  `inOneWrite` (`src/db/hooks/useSceneStructure.ts`). Its scope is an `async` function on purpose:
  Dexie follows native `await`s only inside a scope it can see is `async`, and given
  `() => someAsyncFn()` it let the transaction commit at the first awaited delete, which then threw
  `PrematureCommitError`. Nothing awaited inside may be anything but IndexedDB.
- **Anything the page owes is in durable storage before the first `await` that could outlive it**
  (next-plan.md, Part A). On the Page that means `localStorage`, written synchronously: unsaved prose,
  and what a split or join being written owed before it (`stashOwed` → `unsavedRescue`), header lines left and not yet written
  (`keptHeaderLines`), headings typed or pasted and not yet made (`owedHeadings`). Each is read on
  the next open. `e2e/closeAnywhere.spec.ts` closes the page part-way through each writing action and
  checks it; `CLOSE_ANYWHERE_RUNS=200` is the soak.

### Operation journal (`src/lib/operations.ts`, `src/db/hooks/useOperations.ts`)
Journalled mutations write the record **and** an `Operation` describing the change in one Dexie
transaction, so the journal can never disagree with the store. This is the local-first foundation
(issue #115) — it is what makes the store replayable rather than only current, and it underpins undo
and durable backup. It is entirely local: no network work is required for a mutation to be committed.

- Wrap a mutation in `withJournal([tables], { … })` rather than writing the table directly. Pass the
  entity's existing cascade logic as `apply` so it stays where it lives.
- Journalled records carry an optional `version`, incremented per write. **Read it as `?? 1`** —
  records predating v52, and older `.pwk` imports, have none.
- Deletes also write a `Tombstone`, so a deletion is recorded rather than inferred from absence.
- `OperationEntity` (`src/types/operation.ts`) lists the entity groups on the seam — read it
  there rather than a count here, which went stale: the world's entities, plus the per-event
  records (characterSnapshot, itemPlacement, itemCustody, locationSnapshot, itemSnapshot,
  relationshipSnapshot, mapRegionSnapshot). Snapshots are only written by a direct
  user edit — chapter-to-chapter inheritance is resolved at read time, so there is no bulk
  snapshot write.
- **A partial journal is worse than none.** If a path writes a journalled table directly — whole-world AI
  generation, world import, manuscript import — it must call `markJournalDiscontinuity(worldId)`,
  which resets the journal rather than leaving one that claims to be complete and isn't. Bulk
  operations that are ordinary user edits (`bulkDeleteEvents`, `bulkAddTag`, `moveEventOnBoard`,
  `applyChapterAIImport`, and the section AI importers in `src/lib/sectionImport.ts`) instead route
  through journalled single writes inside a `journalGroup`.
- **Operations** are device-local history and stay out of `.pwk`/`.pwb`. **Tombstones do travel**:
  they are world state, and without them a merge on the other device treats a deleted record as
  merely absent and resurrects it. `markJournalDiscontinuity` therefore clears operations only.
- Merge (`applyWorldImport('merge')`) unions records by id, so deletions are applied afterwards from
  the tombstone set (`src/lib/mergeTombstones.ts`). A record edited *after* its deletion is kept —
  keeping is recoverable, discarding later work is not — and its stale tombstone is dropped.

**A resolved snapshot is not a record at this scene.** `useBestSnapshots`,
`resolveSnapshot` and `useResolvedCharacterSnapshot` return each character's
*last known* state at or before the cursor — a record whose `eventId` is often an
**earlier** scene. Spreading one into `upsertSnapshot` carries that `eventId`,
and the write lands on the earlier scene, rewriting an assertion about a moment
the writer was not editing. That mistake has been made four times, in four
places, and cost data every time: the checker's move fix, the Current State
item hand-off, the map panel's inventory transfer, and the location panel's
`id` collision. Each fix was one word.

In app code this is now a signature, not only a rule: a person's state is
written by `sayPerson`, whose scene is its own argument (Part B3, below). The
spread survives in `upsertSnapshot`, which tests and bulk writers still use, so
the rule stays for them:
`src/lib/__tests__/snapshotWriteScenes.test.ts` requires every `upsertSnapshot`
call that spreads to name its `eventId` — including the call sites that would
have inherited it correctly, because a uniform rule is the only kind the
dangerous case cannot hide inside. Drop the identity fields (`id`, `sortKey`,
`createdAt`, `updatedAt`) when you spread, too: `upsertSnapshot` assigns the id
after the spread, but a stray one is still a lie about which row you mean.

### State (`src/store/index.ts`)
Single Zustand store (`useAppStore`) with slices for: active world/event/map, map drill-down history stack, playback, and UI panel open/close state. What is persisted (localStorage key: `kathala-ui`) is exactly what `partialize` in `src/store/index.ts` returns — read it there rather than from a list here, which went stale: at last count `activeWorldId`, `activeEventId`, `eventByWorld`, `openingByWorld`, `sidebarOpen`, `navPinned`, `binderOpen`, `layoutByWorld`, `tabByWorld`, `barScope`, `barCollapsed`, `searchWholeWord`, `theme` and `readingType`.

### Snapshot model
State is stored as explicit snapshot records — not computed. **Every snapshot keys on `eventId`, i.e. per scene, not per chapter** (check the interfaces in `src/types/`; this file said chapter for a long time and the code never did):
- `CharacterSnapshot` — location, alive status, travel mode, notes per (character × scene), **each said only where it changes** (below). Stored as `PersonRecord`; it holds no inventory: see item custody below
- `ItemPlacement` — where an item was put per (item × scene)
- `ItemCustody` — who has an item from a scene on, and where it was put (below)
- `LocationSnapshot` — status/notes per (location × scene)
- `ItemSnapshot` — condition/notes per (item × scene)
- `RelationshipSnapshot` — relationship state per (relationship × scene)
- `MapRegionSnapshot` — region state per (region × scene)

**Item custody is statements, not inventories** (`docs/records/part-b1-custody.md`). A `CharacterSnapshot` holds a whole inventory copied from the person's last record, so a copy used to outvote a hand-off made since (writer run 11, W-3), and `staleCopies` rewrote later records to keep up. Since v61 the `itemCustody` table says each change once, at its scene: one row per unique item per scene (`custodyId`) — `holderId` who has it from here, `placeId` where it was put, both for carried at a place, neither for out of everybody's hands — and, for a collective item (`Item.isCollective`), one row per person with `has`. Read with `custodyAt` (`src/lib/custody.ts`): the last statement in the scene's era, else a placement carried from another era. A copy says nothing.

- **Writes are intents, through `src/db/hooks/useCustody.ts`** (`sayCustody`, `giveTo`, `takeFrom`, `sayInventory`, `keepHolding`), never inferred from a record — inferring would make every copy a statement again. `upsertSnapshot` takes an `inventoryItemIds` and does not store it; v62 took it out of every record.
- **Reads go through custody.** `withHoldings`/`useHoldings` overlay it on states resolved at the cursor; `useRecordsWithCustody` gives each record custody's inventory at its own scene. A new reader of `inventoryItemIds` reads a copy.
- A bulk write of whole-state records (chapter AI import, the sequel) calls `rederiveCustodyAt` for its scenes, then `sparseAt`; an import without custody derives it (`ensureCustody`); a world reaching the store with records and no custody is derived once (`useCustodyBackfill`).

**A person's state is sparse statements** (`docs/records/part-b2-person-state.md`). A record used to hold a person's whole state, copied from their last for every field nobody touched, so a correction at an earlier scene stopped at the next record (W-2, F2). Since v62 a record says only what its scene says, in five facets — `alive`, `place` (marker and map together), `travel`, `status`, `carrying` (inventory notes) — and a field not said is **absent** (`undefined`), never `null`: `null` is the place "nowhere", and is said. `src/lib/personState.ts` is the model.

- **Reads.** `personAt` / `peopleAt` read each facet from the last record that says it, in the era; the state is anchored at the last record, whose `eventId`, `id` and `revived` it carries. `wholeRecords` gives each record whole at its own scene, for anything that walks records — and the hooks (`useCharacterSnapshots`, `useWorldSnapshots`, `useEventSnapshots`, `useWholeAt`) already return them whole. **A raw `db.characterSnapshots` read is a `PersonRecord`**: a missing `isAlive` is not "dead", a missing place is not "nowhere". Read it through `wholeRecords` or the resolvers.
- **One write: `sayPerson(worldId, characterId, eventId, said, options)`** (Part B3). `said` is only what the act says (`PersonSaid`), and the scene is its own argument, so a resolved state cannot carry an earlier scene into it. It stores, via `toSay`, the facets that differ from the whole state before the scene, those the scene already says, and those named in `says` — for an act that is a statement even where it repeats (the header placing its cast, the quick form, a fate). `upsertSnapshot` takes a whole state and calls it, for tests and bulk writers; **app code does not call it**, and writes the table directly only in the files `src/lib/__tests__/personWrites.test.ts` lists, each with its reason.
- **`sparseWorld` / `sparseRecords`** make whole records sparse — the v62 migration, an import of a file before v19 (`ensureSparse`), `sparseAt` — keeping a place repeated at a scene set there with the person in its cast (`isHeaderPlace`). They compare against the whole state before, so they are safe on records already sparse. **A file the app builds in memory is never "before v19"**: code that assembles whole records into a file of the current version (the AI world spec, `expandWorldSpec`) derives custody and calls `sparseWorld` itself, or the import keeps them whole — #799.
- A scene join merges a person's two records facet by facet (`joinedOnto`), the later scene's word winning.

**One resolver** (Part B3, `src/lib/stateAt.ts`). What is true at a scene — every kind: people, custody, item conditions, places, relationships, map regions — is read by `stateAt(world, sceneId, story)`, and one entity by `personAtScene` / `itemAtScene` / `placeAtScene` / `personRecordAt`; a write's state before by `recordBefore`. Each kind's carry rule is chosen once, in `CARRIES` (a person's and a relationship's stay in their era; a place's, a region's and an item's carry across eras, an item's unless `Item.staysInEra`). `src/lib/__tests__/oneResolver.test.ts` holds it: `stateEngine`'s lookups are imported only by `stateAt` and the two models it is built on (`personState`, `custody`), and `personAt`/`peopleAt` only by `stateAt`.

**Nothing is copied forward when a scene or chapter is created.** This is a delta/last-known model: a snapshot is written only by a direct user edit, and state at the cursor is resolved at read time by looking back to the most recent prior snapshot in global order (`sortKey` = `chapter.number + event.sortOrder / 1_000_000`, computed by `src/lib/sortKey.ts`). Do not confuse it with the `chapter.number * 10_000 + sortOrder` comparator that several views build in memory to sort a list they already hold: that one only has to be monotonic and is never compared against a stored key. `createEvent` performs no inheritance — see the note on it in `src/db/hooks/useTimeline.ts`, and the operation-journal section below, which depends on there being no bulk snapshot write.

### Map system (`src/features/maps/`)
Uses Leaflet with `CRS.Simple` (pixel coordinates) for custom/fantasy image maps. Sub-maps are supported via `LinkedMapLayerId` on location markers; the map drill-down history is tracked as `mapLayerHistory: string[]` in Zustand. `LeafletMapCanvas.tsx` is the main map renderer. Map layers have optional `scalePixelsPerUnit` / `scaleUnit` for distance calculations.

### Features directory (`src/features/`)
Each feature folder is self-contained. Notable features:
- `characters/tabs/` — `CurrentStateTab`, `HistoryTab`, `RelationshipsTab`, `OverviewTab`
- `timeline/` — `TimelineScreen` (the binder frame), `TimelineView` (the book, open at a chapter or not), `ChapterRow`, `ChapterPanel`, `EventCard`
- `relationships/` — `RelationshipGraphView` (ReactFlow)
- `search/` — `SearchPalette`
- `diff/` — `ChapterDiffModal` (compare chapters)
- `continuity/` — `ContinuityChecker`
- `arc/` — `CharacterArcView`
- `brief/` — `WritersBriefPanel`

### Testing
Tests use Vitest + jsdom + `@testing-library/jest-dom`. Dexie is tested against `fake-indexeddb`. Tests live in `src/db/hooks/__tests__/` and `src/lib/__tests__/`. Coverage is scoped to `src/lib/**`, `src/store/**`, and `src/db/hooks/**`.

Playwright e2e tests live in `e2e/*.spec.ts` (run with `npm run test:e2e`) and drive the real app in Chromium, resetting IndexedDB per test via `e2e/helpers/reset.ts`. They run against a **production build** (`vite build` + `vite preview`), four files at a time; use `npm run test:e2e:dev` to run against the dev server instead, which is slower but keeps hot reload while you are writing a spec. The dev server was costing roughly two-thirds of the suite's runtime, because each of the ~83 database resets is a full document load and Vite re-transformed the app for every one.

The specs are type-checked by `tsc -b`, via `tsconfig.e2e.json`. Playwright itself
strips types with esbuild and never checks them, so before that project existed a
type error in a spec failed neither the build nor the run — it surfaced as a
puzzling runtime failure minutes into a suite, or not at all, since a spec
asserting on `undefined` still passes. Screenshots a spec saves go to
`testInfo.outputPath` (the `shot` helper in `e2e/helpers/`), never to a tracked
directory: two specs once wrote the same filenames into `screenshots/validation/`,
so a green run left the working tree dirty and those images rode along in
unrelated commits.

**Testing rule:** every new behaviour needs a test. Prefer a Vitest unit test (pure logic in `src/lib/**`) or an integration test (real CRUD hooks against `fake-indexeddb`, as in `src/db/hooks/__tests__/`). When behaviour genuinely can't be exercised that way — because it depends on the browser/DOM (caret handling, autocomplete dropdowns, focus/blur timing, drag, canvas/Leaflet) or on a full multi-view user flow — add a Playwright e2e test in `e2e/` instead. Do not leave such behaviour untested with a note that it "needs a manual check"; write the e2e test.

**A test that never fails protects nothing.** Several tests in this repo were
written, passed on the first run, and turned out to assert nothing at all: a
`toHaveCount(0)` that was already 0 for an unrelated reason, an absence checked
on a screen where the control never renders anyway, a count captured before its
live query resolved and then compared against itself. Each looked like coverage
and was worth less than no test, because it also stopped anyone looking again.

Two habits, both cheap:

- **Break it on purpose.** Before trusting a test that guards a fix, remove the
  fix and watch the test go red. If it still passes, the test is wrong — fix the
  test before restoring the code. The suite runs in about nine minutes; a single
  spec runs in under one.
- **Pair an absence with a presence.** A test asserting something is *hidden*
  should assert it is *shown* under the opposite condition, in the same test.
  Vacuity cannot satisfy both halves. `e2e/readingMode.spec.ts` does this for
  the settings sections and the reveal-all confirm.

**A mutation run that fails to build proves nothing, and it fails in the shape
of success.** Break the fix, and the suite prints failures — except the failures
may be `Process from config.webServer was not able to start`, because the mutant
did not compile. "2 failed" then means the tests never ran. It has happened
repeatedly here: `false &&` on a used binding, a now-unused import, a
`FolderInput ? …` that tripped `no-constant-condition`. So gate the run:

```
npx tsc -b && npx eslint <files> && echo MUTANT-OK && grep -n <the mutation>
```

Chained on `&&`, never `;` — an `echo` after a semicolon prints whatever
happened. The `grep` is the other half: confirm the mutation actually landed in
the file, since a `replace` whose target string has drifted silently changes
nothing and the green run then reads as a surviving mutant.

**Match the whole name a control is currently showing.** A wizard step indicator
renders *every* step's label at once — "Step 1 of 4: Begin your story", "Step 2
of 4: Add a character" — and marks only the current one `(current)`. So
`getByLabel(/Step 2 of 4/)` matches from the moment the wizard appears, at step
1. A spec built on it waited for nothing, reloaded into the middle of step 1's
writes, and would have passed on a guide that had restarted from the beginning —
the one thing it existed to detect. Vacuous in both directions, and it passed on
the first run. When a set of labels is rendered together, assert on what
distinguishes the live one.

**Do not describe behaviour that is not there yet.** A comment or doc block
saying a function is bounded, gated, or retried is a claim, and reviewers read
it as one. Journal pruning carried a paragraph about a hard ceiling before the
ceiling existed; the test caught it, but the comment would have outlived a
weaker test. Write the claim after the code earns it.

Two specific ways that goes wrong, both caught here more than once:

- **A measurement you have not taken is not a measurement.** A comment reading
  *"a 882-word scene rendered a 118px box"* was invented to sound concrete —
  the word count came from a review, the pixels from nowhere. If a number is
  worth writing down it is worth measuring, and the test is usually the right
  place to keep it, since a number in a test goes red when it stops being true.
- **Check the branch is reachable before you write it.** A reading-mode empty
  state was written for the Manuscript screen, which reading mode redirects away
  from; a "no picker possible" fallback was written for the Items section, which
  is only offered when items exist. Both were unreachable, and both read as
  behaviour to anyone reviewing them. Before adding a case for a state, find the
  code that produces that state.

**Verify at the commit you are shipping.** Long runs get overtaken: a suite
started before the last three commits reports on none of them. Re-run at the
tip before saying it passes, and read what the tools already wrote — Playwright
saves a page snapshot to `test-results/…/error-context.md` that usually
identifies the failure faster than reasoning about the error message does.

**Nothing the suite reads may change while it runs.** The e2e run serves `dist/`
from disk and reads the spec files from disk, so an `npm run build` or a spec
edit part-way through does not queue up for the next run — it lands in the one
already going, and every test after that point is reporting on a mixture of two
states. It happened twice in one sitting: a rebuild produced two "failures" whose
only symptom was `__pwdb` being undefined, and a spec edit produced one whose
only symptom was a field the built app did not have yet. Both looked exactly like
real regressions and neither was. If you have to change something under a run,
stop the run — its result is no longer about any commit.

**Scope a locator to what it is about.** A page-wide `getByText('First Scene')`
or `getByRole('button', { name: /The gate opens/ })` is a bug waiting for a
second match, and the app's own chrome supplies them: the time-cursor pill
carries the active scene's title, the chapter bar carries every scene's title,
and a per-row menu is named after its row. Four specs broke this way in one
sitting — `calendar`, `corkboard`, `structure`, `imageLightbox` — and every one
of them was ambiguous *before* the change that exposed it, passing only because
nothing else happened to match yet. A failure that appears under one ordering
and not another is this, not a flake. Reach through `page.getByRole('main')`,
through the dialog, through the row — or pass `exact: true` where the name
really is the whole name.

On the Timeline `main` is not narrow enough on its own. The binder is the
page's frame; it sits inside `main` and repeats chapter titles, and the scene
titles of every chapter opened in it, as `treeitem`s *ahead of* the list and the
cards — so `main.getByText(title)` finds two, and a `.first()` quietly takes the
binder's row. It also keeps what was opened, so a scene title visited earlier in
a spec is still there later. And an open chapter's title is in `main` twice more:
on its row, and in its panel's title field. Eleven specs broke on the binder
across two changes. Reach a scene card or a chapter row through its button:
`main.getByRole('button', { name, exact: true })`, and the panel through
`getByRole('region', { name: 'Chapter N' })`.

There is no chapter screen: `/timeline/:chapterId` is the book open at that
chapter (`TimelineView`), its row expanded and its `ChapterPanel` beside the list.
Both the binder column and the panel's two positions — beside the list when wide,
under the row when narrow — are rendered only where they are shown, with
`useMediaQuery`, rather than hidden with CSS. A hidden copy is invisible to a
person and still the first match for a lookup, which then finds it hidden.

The same trap works in reverse, from the app side: **giving a control a name
another screen already uses** makes every unscoped lookup ambiguous *across a
navigation*, which shows up as an intermittent rather than a strict-mode error.
Renaming the first-run guide's step-1 button to "Create timeline" collided with
the Timeline screen's own "Create Timeline" — `getByRole` matches names
case-insensitively — and two specs began clicking the wizard while a navigation
was still settling. Before naming a button, grep for the name.

**An associated `<label>` replaces a button's accessible name, it does not add
to it.** `<Field>` mints an id, puts it on the label's `htmlFor` and on the
control — right for an `<input>`, whose content is not a name source, and a
regression for a `<SelectTrigger>`, whose content is the value it is showing.
Wrapping the location picker in a `Field` made it announce "Current Location"
where it had announced "Château d'If": the field gained a name and the answer
disappeared with it. Ten specs failed by looking those triggers up by their
value, and they were right to — it is also a WCAG 2.5.3 failure, since the
visible text was no longer in the accessible name and voice control could not
ask for what was on screen.

So a select names itself by *both*: `aria-labelledby="<labelId> <triggerId>"`,
the self-reference splicing its own content back in, giving "Current Location
Château d'If". `SelectTrigger` does this for any trigger inside a `Field` and
stands back where the caller named the trigger itself. The same rule kills the
reflex to "fix" an unnamed control with an `aria-label`: one that does not
contain the visible text replaces correct text with different text.

A label over something that is not a single control — a read-only value, a row
of buttons — is `<FieldName>` (the same text as a `<span>`) or a `role="group"`
with `aria-labelledby`. A `<label>` that names nothing is worse than a heading
that names nothing: it promises a screen reader a control and does not produce
one. `src/lib/__tests__/labelAssociation.test.ts` holds the source rule; the
DOM half is `e2e/fieldLabels.spec.ts`, because source scanning cannot tell
whether an id actually reaches a control — a mutant that stops `useFieldId`
reading the context passes the scan and fails the specs.

### Documentation
The illustrated user guide lives at `docs/GUIDE.md`, with screenshots in `docs/images/` (numbered, e.g. `24-manuscript.png`). `README.md` links to it.

**Documentation rule:** every user-facing feature added or changed must update `docs/GUIDE.md` in the same PR. If it's a new feature, add (or extend) the relevant section and its table-of-contents entry; if it changes existing behaviour, update the affected section so the guide never describes something that no longer matches the app. When the change alters what a screen looks like or introduces a new screen/dialog, refresh or add a screenshot (drive the dev server with Playwright, capture to `docs/images/NN-name.png` at `deviceScaleFactor: 2`, and reference it from the section) — match the guide's existing voice and screenshot style. Purely internal changes (refactors, tests, tooling, non-visual bug fixes with no behaviour change) don't need a guide edit.

### Electron
The app is also packaged as an Electron desktop app. Entry point: `electron/main.cjs`. Use `npm run electron:dev` during development or `npm run electron:make` to build distributables via electron-forge.
