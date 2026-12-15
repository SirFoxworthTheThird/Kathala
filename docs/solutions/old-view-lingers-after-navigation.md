---
title: The old view is still on screen just after the address changes
tags: [testing, e2e, focus, accessibility, routing]
learned-in: "the family tree flake fix; the flaky-tests fix (worlds, oneVoice)"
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

**It came back twice more.** `worlds.spec.ts` clicked `getByText('Kathala')`
just after creating a world: the address had changed, the selector was still
drawn, and its heading and the Library column's notes also say "Kathala", so the
lookup failed strict mode (3 runs in 8). `oneVoice.spec.ts` stepped through item
pages with `page.goto` — a change of hash, not a page load — and asked
`isVisible` which kind of page it was on. `isVisible` does not wait, so it read
the previous item's page (3 runs in 16 under load). The second shape is now a
check: `src/lib/__tests__/e2eWaits.test.ts` fails any spec that passes a
`timeout` to `isVisible` or `isHidden`, since Playwright ignores it.

- `page.goto` to another hash of the same app returns with the old view still
  drawn. Wait for something only the destination has — for a page that can
  open two ways, `expect(a.or(b)).toBeVisible()` — before asking which.
- Reach a control by a name only the destination gives it (the top bar's
  "Go to world list"), not by text the page you are leaving may also show.

