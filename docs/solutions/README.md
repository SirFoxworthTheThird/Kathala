# Lessons

What a piece of work taught, written down so the next change — by any agent or
person — starts from it. How and when to add one is in
[`.agents/skills/compound/SKILL.md`](../../.agents/skills/compound/SKILL.md).

Search before you plan: `grep -ril <keyword> docs/solutions/`.

Rules every change must follow live in [`CLAUDE.md`](../../CLAUDE.md); these
are the lessons that are not, or not yet, rules.

## Index

- [A checker must read state the way the app does](checker-agrees-with-resolver.md) — continuity, state, eras
- [Measure a text feature on the Library's books](measure-on-library-books.md) — Library, testing, prose
- [Project Gutenberg text writes its dashes in ASCII](gutenberg-ascii-dash.md) — Library, prose, dialogue
- [Check a service worker across two deploys](service-worker-two-deploys.md) — PWA, testing
- [Classify a browser-suite failure before calling it a regression](triage-e2e-failures.md) — testing, e2e, review
- [The old view is still on screen just after the address changes](old-view-lingers-after-navigation.md) — testing, e2e, focus, routing
- [A click returns before its write commits — wait for the change, then read it whole](read-after-click-waits-for-write.md) — testing, e2e, undo, IndexedDB
- [An AI prompt is an interface to the model — test its example against its parser](ai-prompts-drift-from-the-model.md) — AI, import, testing, person state
- [Time whole-book prose passes on a large cast, and re-measure review heuristics on the Library](recheck-prose-heuristics-and-big-casts.md) — Library, prose, performance, review
- [A file someone imports by hand to get back must hold everything](a-way-back-file-must-be-whole.md) — sync, backup, import, format, pictures
- [Simulated devices in one test share every per-browser store — give each its own](simulated-devices-share-a-browser.md) — sync, testing, IndexedDB
- [A fake service must refuse what the real one refuses, or the tests pass on a client that cannot work](a-fake-must-refuse-what-the-service-refuses.md) — sync, testing, fakes, dropbox
- [A response Playwright fulfils is not held to CORS — test a cross-origin service with a real server](routed-responses-skip-cors.md) — testing, e2e, cors, sync, webdav
