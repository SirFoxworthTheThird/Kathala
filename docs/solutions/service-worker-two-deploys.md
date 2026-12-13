---
title: Check a service worker across two deploys
tags: [pwa, testing, review]
learned-in: "#781"
---

**What happened.** The installable offline app (#781) was first proposed with
a spec that installed one version and went offline; a two-deploy spec was
added before it merged. Most of the worker's behaviour — the
network-first page, pruning old caches, `skipWaiting` — was covered only by
unit tests that checked the generated source *contained* certain strings, so a
mutant that kept the strings and changed the behaviour passed. What a service
worker most often gets wrong is the *next* deploy: a returning user stuck on
the old version.

**How it was found.** By hand: build twice with a marker in the page (A and
B), serve A, visit, swap to B on the same port, reload, wait a few seconds,
reload, then go offline and reload. Read `document.documentElement.dataset`
and `caches.keys()` at each step. The worker passed: B on the first reload, A's
cache gone within seconds, B offline.

**Next time.** Test a service worker change with two builds, not one. Check
behaviour, not the text of the generated worker. And remember Playwright's
`page.route` does not see requests a service worker answers.
