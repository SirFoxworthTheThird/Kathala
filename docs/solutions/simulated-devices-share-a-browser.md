---
title: Simulated devices in one test share every per-browser store — give each its own
tags: [sync, testing, IndexedDB]
learned-in: "#808"
---

**What happened.** `folderSyncRoundTrip.test.ts` plays two devices in one
process: each "device" is a `.pwk` image restored over the database, with its
journal carried beside it, since a `.pwk` leaves the journal out. #808 added a
second per-browser store, the folder-sync database's `ancestors`, and the
automatic look reads the binding back from the `bindings` store. Both are one
per browser, keyed by world id — and both devices have the same world id. So
device B's look read device A's binding, saw A's journal position, and
"pushed" where it should have pulled; and B's merge would have used A's
ancestor. The failures looked like sync bugs.

**The rule.** When a test simulates several devices in one process, list every
store the code under test reads that a real device would keep to itself —
the app database, the journal, the `pw-folder-sync` bindings and ancestors,
`localStorage` — and save and restore each per device in the harness (`on()`
here), not only the one the test was first written for.

**Next time.** A new per-browser store is added to the harness in the same
change that adds the store.
