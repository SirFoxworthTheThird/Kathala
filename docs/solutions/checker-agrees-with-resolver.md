---
title: A checker must read state the way the app does
tags: [continuity, state, eras, series]
learned-in: "#776, #779"
---

**What happened.** #776 taught the Continuity Checker to stay quiet about a
character "alive again after dying" when the return was in a flashback, or
dated earlier than the death. But the app reads a person's state from the last
record in book order within the era (`stateAt`), skipping neither. So the app
went on showing the character alive in later chapters, and the warning that
said so was gone. Its follow-up then limited a death at the end of the book
before to the era of the next book's first scene, which the resolver does not
do either (`useOpening` puts the opening before every era).

**How it was found.** By asking the resolver, not the checker: build the case
in a throwaway test, read `personAtScene` at a later scene on both branches,
and compare with the checker's findings. The fix for the second case was chosen
by measuring the Library: *The Wise Man's Fear* is a frame and the tale inside
it, two eras, and both carry on from *The Name of the Wind*. Moving the resolver
would have broken it; moving the checker did not.

**Next time.** Before a checker stays quiet about something, show what the app
displays in that situation. If the checker and the screens disagree, change the
rule in one place for both — and measure a real book before choosing which.
