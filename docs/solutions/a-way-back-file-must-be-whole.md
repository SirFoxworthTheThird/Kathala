---
title: A file someone imports by hand to get back must hold everything — check each file a format change touches
tags: [sync, backup, import, format, pictures]
learned-in: "#807"
---

**What happened.** #807 moved folder sync to a new layout: the `.pwk` lists
each uploaded picture by hash, and the bytes live in `blobs/` beside it. The
first version wrote *every* file the runner writes in that layout, side copies
included. One of those side copies is the file written before **Replace this
device's copy**, and it is there for exactly one reason: so the person can
**Import World** it to undo the replace. Import World reads one file and cannot
see `blobs/`. So the pictures most likely to matter — the ones only this device
had, which the replace is about to remove — would not have come back. Every
test was green. It was found while writing the guide's sentence about that
copy, by asking what importing it would actually do.

**The rule.** When a change alters what a file holds, list every file written
in that format and ask, for each, *who reads it, and with what beside it?* A
file read by the same code that wrote it, with its folder around it, can lean on
that folder. A file a person carries elsewhere, or imports by hand, cannot: it
is a backup, and a backup is whole. Here the bound `.pwk` lists its pictures,
and the conflict copy and the copy kept before a replace stay inline.

**Two things that made the measuring harder than it looked.**

- **The Library's pictures are all links.** All 59 books have pictures, and
  every one is a `url`: 0 bytes inline. A measure of picture bytes on a Library
  book needs uploaded pictures added to it (random bytes of a stated size), or
  it measures nothing.
- **`fake-indexeddb` loses a Blob's bytes.** A stored Blob reads back as `{}`
  (`saveImageLocally.test.ts` says so too). Unit tests of anything that moves
  picture bytes through the store pass vacuously or fail for the wrong reason.
  Test the pure parts with real Blobs passed in, and the trip through the store
  in a Playwright spec, as `e2e/folderSyncPictures.spec.ts` does.

**Next time.** A format change's PR lists the files written in it and who reads
each, in the record, before the tests are written.
