---
title: The old view is still on screen just after the address changes
tags: [testing, e2e, focus, accessibility, routing]
learned-in: "the family tree flake fix"
---

**What happened.** `familyTree.spec.ts` clicked **Network**, waited for the
address to read `/relationships`, then focused the Network tab and pressed
ArrowRight. It failed about half the time on `development`. Tracing the page
every 25 ms showed why: for a frame after the address changed, the outgoing
Family tree view was still drawn, so the test focused *its* Network tab, which
was then removed. Focus fell to the page, and the key press went nowhere.

The same gap was a real bug: the tab bar moved focus to the destination tab
only after an arrow key, so a click — or a screen reader activating the other
tab — left focus on the page once the old view was gone.

**How it was found.** Repeating the test (`--repeat-each=8`) on the PR and on
`development`, then a throwaway `page.evaluate` loop that logged the `h1`, the
number of tab lists, and `document.activeElement` every 25 ms right after the
click.

**Next time.**

- After a navigation, `toHaveURL` says the address changed, not that the new
  view is drawn. Wait for something only the new view has — its heading, the
  selected tab's `aria-selected` — before acting on the page.
- Do not have a test do what the app should: assert focus *arrived*
  (`toBeFocused`) instead of calling `focus()` yourself. A `focus()` succeeds
  on a doomed element, and hides a missing focus move.
- When a view is replaced by navigation, decide where focus goes. If the
  control that caused it lives in both views, send it to the new copy.
