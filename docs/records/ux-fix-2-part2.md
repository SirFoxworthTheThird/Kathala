# Second UX fixes, Part 2: folder sync

Part 2 of `ux-expert-fixes-plan-2.md`, under decision D-1.

**Findings:** UX-6-1, UX-6-2, UX-6-4, UX-6-5, UX-6-7, UX-6-8, UX-6-19 and UX-4-13, and the guide's G-1 to G-5.

## Re-measured first

- **UX-6-1.** The mechanism was as reported:
  - `handleChooseFolder` saved `{ lastSyncedAt: 0 }` and never read the folder;
  - so `resolveFolderSyncState` returned `never-synced`;
  - and `canAutoPush` let auto-save write over whatever was there.
- **Telling a folder's copy from this device's.** I needed to know whether that comparison could be made at all, so
  I measured it on *Jekyll and Hyde* and *Dracula*:
  - a world exported, imported and exported again came out identical, key order included;
  - so "the folder already holds what this device holds" can be decided by comparing the two files.
- **UX-6-2, UX-6-4, UX-6-5, UX-6-7 and UX-6-8.** The mechanism of each was as reported (`LoadPreviewDialog`,
  `handleApplyLoad('replace')`, `ConfirmDialog`'s default label, the chip's own poll, and `sameScalar`'s `===`).

## What changed

| Finding | Now | Test |
|---|---|---|
| UX-6-1, G-1 (D-1) | Choosing a folder reads it first (`bindFolder`). There are four outcomes:<br>• Empty: *Not saved yet*.<br>• This world's copy, the same as here: *Up to date*.<br>• This world's copy, different: *Newer copy in folder* with **Save over**, and auto-save writes a conflict copy, never over it.<br>• Another world's file, or one Kathala cannot read: nothing is bound, and the panel offers **Save beside it as "World (2).pwk"**. | `folderBinding.test.ts`; `folderSync.spec.ts` |
| UX-6-2 | The Load preview is the shared `Dialog`. It has a name, takes focus, keeps Tab inside and closes on Escape. Its list scrolls between a header and actions that stay on screen. | `folderSync.spec.ts`, at 1280×800 with eight conflicts |
| UX-6-8, G-4 | The preview compares values deeply, and leaves `version` out as it leaves `updatedAt` out. It shows values as words (`valueInWords`). Once this device has saved, it knows when the two copies last matched (`baseAt`), so a record only one copy has changed since is taken as that copy has it and is not offered as a conflict. Without that, the list is headed *Different in the two copies*. The note under Smart merge says what the choice above it takes. | `mergeFields.test.ts`; `valueWords.test.ts`; `folderBinding.test.ts`; `folderSync.spec.ts` |
| UX-6-4 | **Replace all** is now **Replace this device's copy…**. It asks first, saying how many chapters and scenes go and since when, and writes this device's copy to the folder first, as `World (this device before loading …).pwk`. | `folderBinding.test.ts`; `folderSync.spec.ts` |
| UX-6-5, G-5 | Disconnect's confirm button says **Disconnect**. | `folderSync.spec.ts` |
| UX-6-7, G-3 | The panel and the chip read one standing (`useFolderStanding`), on one poll. Every act announces itself: a save, a load, a disconnect, a folder chosen, access granted, and auto-save writing. The panel updates while it is open. It now has the *Backup paused* state, with **Grant access**. A refused permission says so and no longer disables Save and Load. | `folderSync.spec.ts` |
| UX-6-19, G-8 | The blurb now says auto-save writes on its own. Where the browser has no folder picker, it no longer promises a folder. After choosing a folder or disconnecting, focus lands on what is now there. The dashboard's export nudge goes once a copy has been exported. | `folderSync.spec.ts`; `suggestionRules.test.ts` |
| UX-4-13 | The guide names the one place to leave research files out, and says the world card's exports and the folder's own file always carry them. | — |

### When the two copies last matched

A `.pwk` holds what each copy says, not what each changed, so with no common ancestor every difference looked like
one both had made. What was missing was the time the copies last agreed, and the binding can keep it:

- **Where it is set.** `baseAt` is the start of this device's last write to the folder, or a load that left this
  device holding exactly the folder's copy.
- **How it is read.** A record this device has not written since then differs because the other copy changed it.
  One the other copy has not written since then differs because this one did.
- **What only one side changed is taken whole.** That includes set fields: a union would put back a tag the changed
  side took off.

Two places deliberately clear it:
- A folder adopted at binding has no base, because nobody knows when it last matched.
- So does a merge that kept work of this device's, because the folder is then behind, not level.

### A merge that kept work the folder lacks

`markPulled` used to record the merge's own journal seq. So a merge that kept local edits read *Up to date* while
the folder lacked them, until some later edit happened to save. Now:

- **The check.** After a merge, this device's copy is compared with the folder's file *as the merge read it*.
- **If they differ,** the binding records a version no journal has (`MERGED_UNSAVED`). The world then reads
  *Unsaved changes*, and auto-save writes the merge out.

Comparing with the raw text did not work, and the first browser run showed why: the import fills defaults in.
- A world's `wordTarget: null`.
- A record's `version: 1`.

This device then holds those defaults and exports them, so a merge that kept nothing still read as one that had.
The comparison now uses the file as the merge parsed it, and leaves out `updatedAt` and `version`. An integration
test holds both halves.

### The world's own record is merged

Smart merge used to take the folder's world record whole, so a name or calendar changed here was lost to any load.
- **Since Part 1,** those edits are on the journal and count as this device's work.
- **Now** the world record is merged field by field, as every other record is, and is shown in the preview when both
  copies changed it.

## Not in this part

- **Colours.** The amber state text is Part 5's, with the rest of Paper's contrast.
- **The adopted-folder label.** A folder holding a different copy reads *Newer copy in folder* even where the copy
  there is older. The plan accepted this: Load's preview then says what differs.
- **Change detection is per record, not per field.** A record both copies changed lists every field that differs.

## The guide

*Cloud Sync* was rewritten to follow the app:
- choosing a folder reads it first;
- what Load shows, and when it can tell who changed what;
- the replace confirm and the copy kept;
- the state table, in both the panel's words and the chip's, with *Not saved yet* and *Backup paused*;
- **Grant access**.

*Reconnect folder* and *Replace all* are gone. *Research → Backups* names the one place to leave research files out.

The screenshots:
- `43-settings-sync.png` is replaced: it used to show the collapsed settings with Help open, not the panel;
- `154-sync-load-preview.png`, `155-sync-beside.png` and `156-sync-replace.png` are new.

## Mutants

34 mutants, run in a worktree, each gated and run against its own tests. All 34 were killed: 21 unit and 13 browser.

**Unit (21):**
- binding:
  - the folder not read;
  - another world's file taken as this one's;
  - a different copy taken as the same;
  - an adopted file recorded as pushed;
  - a taken name offered beside;
- bookkeeping:
  - the base not recorded on a push;
  - a kept merge recorded as level;
  - the file compared raw;
- merge:
  - `changedBy` not consulted;
  - the world taken whole;
  - the world left out of the preview;
  - a one-sided incoming change merged as a conflict;
  - `===` in place of a deep comparison;
  - `version` offered as a conflict;
  - a local-only change called both;
- file comparison: `updatedAt` and `version` not ignored, and tables compared in their order;
- words: ids left in, and a single fact given its label;
- `numberedName` off by one;
- the export nudge ignoring an exported copy.

**Browser (13):**
- **Disconnect:** it says Delete again.
- **The chip:** it is not told of an act.
- **Focus:** it is not moved after choosing a folder.
- **The open panel:** it does not poll.
- **The base:** it is not passed to Load.
- **The dialog:** its list does not scroll, Escape is ignored, and the note is fixed to *more recent*.
- **Replace:** it no longer asks, and it no longer keeps this device's copy first.
- **Lost access:** Grant access is hidden, a refusal locks Save and Load, and lost access reads *Up to date*.

**Five did not build at first, and were rewritten:**
- a narrowed type (`held === null`);
- a `let` lint wants `const` once its loop goes;
- an id filter left unused;
- a function tested as a condition;
- an unused import.

Each was rewritten so it compiles, and each was then killed.

**One survived, and the test was wrong.** The Load preview's laptop test survived letting the whole dialog grow,
because four conflict rows fit in 800 pixels either way. So the test proved nothing about scrolling. It now gives
each of eight characters two differing values, asserts that the list is taller than the screen, and then that the
title and **Cancel** are both on it. Rerun against the stronger test, the mutant was killed.

## Checks at the commit shipped

- **Unit:** 389 files: 4,298 passed, 1 skipped, at `252ab82`. `tsc -b` and `npm run lint` are clean.
- **Browser, full suite:** run on a production build with the Library staged, at `252ab82`: **1,196 passed, none
  failed**, in 22.0 minutes.
